import type {
  AppLanguage,
  B2bBusinessConnection,
  B2bDataMode,
  B2bMarketplaceDocCategory,
  B2bMarketplaceDocFileKind,
  B2bMarketplaceDocument
} from '../types/domain';
import { getIstDateTimeIso } from './istDate';
import { generateDocumentId } from './idGenerator';

const LIVE_MKT_DOCS_KEY = 'distflow_b2b_marketplace_docs_live_v85';
const DEMO_MKT_DOCS_KEY = 'distflow_b2b_marketplace_docs_demo_v85';

/** Keeps each published Pic/PDF/Excel safely inside Firebase Spark free 1 MB Firestore document cap. */
export const MAX_MARKETPLACE_IMAGE_DATAURL_BYTES = 240 * 1024;
export const MAX_MARKETPLACE_FILE_DATAURL_BYTES = 480 * 1024;

export interface B2bLocalMarketplaceDocsStore {
  documents: B2bMarketplaceDocument[];
}

const memLive: B2bLocalMarketplaceDocsStore = { documents: [] };
const memDemo: B2bLocalMarketplaceDocsStore = { documents: [] };

export function loadLocalB2bMarketplaceDocsStore(mode: B2bDataMode): B2bLocalMarketplaceDocsStore {
  const key = mode === 'LIVE' ? LIVE_MKT_DOCS_KEY : DEMO_MKT_DOCS_KEY;
  const fallback = mode === 'LIVE' ? memLive : memDemo;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { documents: [...fallback.documents] };
    const raw = window.localStorage.getItem(key);
    if (!raw) return { documents: [...fallback.documents] };
    const parsed = JSON.parse(raw) as Partial<B2bLocalMarketplaceDocsStore>;
    return {
      documents: Array.isArray(parsed.documents)
        ? parsed.documents.filter((d) => d.dataMode === mode)
        : []
    };
  } catch {
    return { documents: [...fallback.documents] };
  }
}

export function saveLocalB2bMarketplaceDocsStore(mode: B2bDataMode, next: B2bLocalMarketplaceDocsStore): void {
  const filtered: B2bLocalMarketplaceDocsStore = {
    documents: next.documents.filter((d) => d.dataMode === mode)
  };
  if (mode === 'LIVE') memLive.documents = [...filtered.documents];
  else memDemo.documents = [...filtered.documents];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(mode === 'LIVE' ? LIVE_MKT_DOCS_KEY : DEMO_MKT_DOCS_KEY, JSON.stringify(filtered));
    }
  } catch {
    // Ignore localStorage quota overflow on large attachments (cloud remains source of truth)
  }
}

export function clearLocalB2bMarketplaceDocsStore(mode: B2bDataMode | 'ALL' = 'ALL'): void {
  if (mode === 'ALL' || mode === 'LIVE') {
    memLive.documents = [];
    try { window.localStorage.removeItem(LIVE_MKT_DOCS_KEY); } catch { /* ignore */ }
  }
  if (mode === 'ALL' || mode === 'DEMO_SANDBOX') {
    memDemo.documents = [];
    try { window.localStorage.removeItem(DEMO_MKT_DOCS_KEY); } catch { /* ignore */ }
  }
}

export function detectMarketplaceFileKind(fileName: string, mimeType: string): B2bMarketplaceDocFileKind | null {
  const lowerName = (fileName || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();
  if (lowerMime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/.test(lowerName)) return 'IMAGE';
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'PDF';
  if (
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    lowerMime === 'text/csv' ||
    /\.(xlsx|xls|csv)$/.test(lowerName)
  ) {
    return 'EXCEL';
  }
  return null;
}

export function formatIstTimestampBadge(iso: string): string {
  if (!iso) return 'IST';
  const clean = iso.replace('T', ' ').slice(0, 16);
  return `${clean} IST`;
}

export function describeMarketplaceDocCategory(cat: B2bMarketplaceDocCategory, lang: AppLanguage = 'en'): string {
  const isHi = lang === 'hinglish' || lang === 'hi';
  if (cat === 'CATALOGUE') return isHi ? 'प्रोडक्ट कैटलॉग' : 'Product Catalogue';
  if (cat === 'PRICE_LIST') return isHi ? 'प्राइस लिस्ट' : 'Price List';
  return isHi ? 'ट्रेड स्कीम / ऑफ़र' : 'Trade Scheme / Offer';
}

export async function prepareMarketplaceFileUpload(file: File): Promise<
  | { ok: true; fileKind: B2bMarketplaceDocFileKind; mimeType: string; sizeBytes: number; dataUrl: string }
  | { ok: false; error: string }
> {
  if (!file) return { ok: false, error: 'Please select a file (Photo, PDF, or Excel/CSV).' };
  const fileKind = detectMarketplaceFileKind(file.name, file.type);
  if (!fileKind) {
    return { ok: false, error: 'Supported formats: Photos (JPG/PNG/WebP), PDF (.pdf), or Excel/CSV (.xlsx, .xls, .csv).' };
  }

  const readAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read file from device.'));
      reader.readAsDataURL(blob);
    });

  if (fileKind === 'PDF' || fileKind === 'EXCEL') {
    if (file.size > 340 * 1024) {
      return {
        ok: false,
        error: `${fileKind} file must be under 340 KB for 100% free Firebase Spark storage (or upload a photo/compressed copy).`
      };
    }
    const dataUrl = await readAsDataUrl(file);
    if (dataUrl.length > MAX_MARKETPLACE_FILE_DATAURL_BYTES) {
      return { ok: false, error: `${fileKind} exceeds free cloud document size limit (480 KB encoded).` };
    }
    const fallbackMime =
      fileKind === 'PDF'
        ? 'application/pdf'
        : file.name.toLowerCase().endsWith('.csv')
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return { ok: true, fileKind, mimeType: file.type || fallbackMime, sizeBytes: dataUrl.length, dataUrl };
  }

  // IMAGE: compress on canvas so tablet/phone photos fit cleanly in Spark Firestore
  try {
    const rawDataUrl = await readAsDataUrl(file);
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      if (rawDataUrl.length > MAX_MARKETPLACE_IMAGE_DATAURL_BYTES) {
        return { ok: false, error: 'Image is too large for free-tier cloud storage.' };
      }
      return { ok: true, fileKind: 'IMAGE', mimeType: file.type || 'image/jpeg', sizeBytes: rawDataUrl.length, dataUrl: rawDataUrl };
    }
    const compressed = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxEdge = 1100;
          const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) { resolve(rawDataUrl); return; }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let out = canvas.toDataURL('image/jpeg', 0.72);
          if (out.length > MAX_MARKETPLACE_IMAGE_DATAURL_BYTES) out = canvas.toDataURL('image/jpeg', 0.48);
          resolve(out);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });
    if (compressed.length > MAX_MARKETPLACE_IMAGE_DATAURL_BYTES) {
      return { ok: false, error: 'Compressed image still exceeds 240 KB — please crop closer and re-upload.' };
    }
    return { ok: true, fileKind: 'IMAGE', mimeType: 'image/jpeg', sizeBytes: compressed.length, dataUrl: compressed };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to process photo.' };
  }
}

export function createB2bMarketplaceDocument(input: {
  distributorTenantId: string;
  distributorBusinessName: string;
  category: B2bMarketplaceDocCategory;
  title: string;
  description?: string;
  fileName: string;
  fileKind: B2bMarketplaceDocFileKind;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  scope?: 'ALL_RETAILERS' | 'RETAILER_SPECIFIC';
  targetRetailerTenantId?: string;
  targetRetailerName?: string;
  publishedBy: string;
  dataMode?: B2bDataMode;
  timestampIst?: string;
}): { ok: true; document: B2bMarketplaceDocument } | { ok: false; error: string } {
  const title = (input.title || '').trim();
  if (title.length < 2) return { ok: false, error: 'Document title is required (min 2 characters).' };
  if (!input.dataUrl) return { ok: false, error: 'Attach a Photo, PDF, or Excel file before publishing.' };
  const scope = input.scope ?? 'ALL_RETAILERS';
  if (scope === 'RETAILER_SPECIFIC' && !input.targetRetailerTenantId?.trim()) {
    return { ok: false, error: 'Select the specific retailer for a private document.' };
  }
  const nowIst = input.timestampIst || getIstDateTimeIso();
  return {
    ok: true,
    document: {
      id: generateDocumentId('b2bdoc'),
      distributorTenantId: input.distributorTenantId,
      distributorBusinessName: input.distributorBusinessName,
      category: input.category,
      title,
      description: input.description?.trim() || undefined,
      fileName: input.fileName,
      fileKind: input.fileKind,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      dataUrl: input.dataUrl,
      scope,
      audienceKey:
        scope === 'RETAILER_SPECIFIC'
          ? `${input.distributorTenantId}::${input.targetRetailerTenantId!.trim()}`
          : `${input.distributorTenantId}::ALL`,
      targetRetailerTenantId: scope === 'RETAILER_SPECIFIC' ? input.targetRetailerTenantId?.trim() : undefined,
      targetRetailerName: scope === 'RETAILER_SPECIFIC' ? input.targetRetailerName?.trim() : undefined,
      publishedAtIst: nowIst,
      updatedAtIst: nowIst,
      publishedBy: input.publishedBy || 'Owner',
      active: true,
      dataMode: input.dataMode ?? 'LIVE'
    }
  };
}

/**
 * Strictly filters uploaded marketplace documents (Pics, PDFs, Excel) visible to a given Retailer
 * across ALL their ACTIVE connected distributors, sorted newest-first by IST timestamp.
 */
export function listVisibleMarketplaceDocsForRetailer(input: {
  retailerTenantId: string;
  connections: readonly B2bBusinessConnection[];
  documents: readonly B2bMarketplaceDocument[];
  categoryFilter?: B2bMarketplaceDocCategory | 'ALL';
  distributorFilter?: string | 'ALL';
}): B2bMarketplaceDocument[] {
  const activeDistIds = new Set(
    input.connections
      .filter((c) => c.retailerTenantId === input.retailerTenantId && c.status === 'ACTIVE')
      .map((c) => c.distributorTenantId)
  );
  return input.documents
    .filter((docItem) => {
      if (!docItem.active) return false;
      if (!activeDistIds.has(docItem.distributorTenantId)) return false;
      if (docItem.scope === 'RETAILER_SPECIFIC' && docItem.targetRetailerTenantId !== input.retailerTenantId) return false;
      if (input.categoryFilter && input.categoryFilter !== 'ALL' && docItem.category !== input.categoryFilter) return false;
      if (input.distributorFilter && input.distributorFilter !== 'ALL' && docItem.distributorTenantId !== input.distributorFilter) return false;
      return true;
    })
    .sort((a, b) => (b.publishedAtIst || '').localeCompare(a.publishedAtIst || ''));
}
