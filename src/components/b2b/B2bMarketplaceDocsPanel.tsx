import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  AppLanguage,
  B2bBusinessConnection,
  B2bDataMode,
  B2bMarketplaceDocCategory,
  B2bMarketplaceDocFileKind,
  B2bMarketplaceDocument,
  UserProfile
} from '../../types/domain';
import { b2bText } from '../../lib/b2bCommerceConnectionsEngine';
import {
  createB2bMarketplaceDocument,
  describeMarketplaceDocCategory,
  formatIstTimestampBadge,
  listVisibleMarketplaceDocsForRetailer,
  loadLocalB2bMarketplaceDocsStore,
  prepareMarketplaceFileUpload,
  saveLocalB2bMarketplaceDocsStore,
  type B2bLocalMarketplaceDocsStore
} from '../../lib/b2bMarketplaceDocsEngine';
import type { B2bCloudBannerState } from '../../lib/b2bConcurrencyControlEngine';
import { executeStrictB2bCloudWrite } from '../../lib/b2bLiveCommitGuard';
import { B2bCloudSyncStatusBanner } from './B2bCloudSyncStatusBanner';

interface Props {
  role: 'DISTRIBUTOR' | 'RETAILER';
  user: UserProfile;
  businessName?: string;
  connections: readonly B2bBusinessConnection[];
  lang: AppLanguage;
  demoMode?: boolean;
  docsOverride?: readonly B2bMarketplaceDocument[];
  onNotify?: (msg: string) => void;
}

export const B2bMarketplaceDocsPanel: React.FC<Props> = ({
  role,
  user,
  businessName,
  connections,
  lang,
  demoMode = false,
  docsOverride,
  onNotify
}) => {
  const dataMode: B2bDataMode = demoMode ? 'DEMO_SANDBOX' : 'LIVE';
  const [store, setStore] = useState<B2bLocalMarketplaceDocsStore>(() =>
    docsOverride ? { documents: [...docsOverride] } : loadLocalB2bMarketplaceDocsStore(dataMode)
  );
  const [category, setCategory] = useState<B2bMarketplaceDocCategory>('CATALOGUE');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<'ALL_RETAILERS' | 'RETAILER_SPECIFIC'>('ALL_RETAILERS');
  const [targetRetailerId, setTargetRetailerId] = useState('');
  const [stagedFile, setStagedFile] = useState<{
    fileName: string;
    fileKind: B2bMarketplaceDocFileKind;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState<B2bMarketplaceDocCategory | 'ALL'>('ALL');
  const [filterDist, setFilterDist] = useState<string>('ALL');
  const [previewDoc, setPreviewDoc] = useState<B2bMarketplaceDocument | null>(null);
  const [retryCloudAction, setRetryCloudAction] = useState<(() => void) | null>(null);
  const [cloudBanner, setCloudBanner] = useState<B2bCloudBannerState>(() => ({
    status: demoMode ? 'DEMO_SANDBOX' : 'IDLE',
    messageEn: demoMode ? 'Marketplace files stored in isolated Demo Sandbox.' : 'Pic / PDF / Excel library synced live via Firebase.',
    messageHinglish: demoMode ? 'फ़ाइलें डेमो सैंडबॉक्स में सुरक्षित हैं।' : 'फ़ोटो / PDF / Excel लाइब्रेरी लाइव क्लाउड से जुड़ी है।'
  }));

  const activeConnectedRetailers = useMemo(
    () => connections.filter((c) => c.distributorTenantId === user.tenantId && c.status === 'ACTIVE'),
    [connections, user.tenantId]
  );

  const activeConnectedDistributorIds = useMemo(
    () =>
      role === 'DISTRIBUTOR'
        ? [user.tenantId]
        : connections
            .filter((c) => c.retailerTenantId === user.tenantId && c.status === 'ACTIVE')
            .map((c) => c.distributorTenantId),
    [role, user.tenantId, connections]
  );
  const distIdsKey = activeConnectedDistributorIds.join('|');

  useEffect(() => {
    if (docsOverride) {
      setStore({ documents: [...docsOverride] });
      return;
    }
    if (dataMode !== 'LIVE' || activeConnectedDistributorIds.length === 0) return;
    let active = true;
    let unsub: (() => void) | null = null;
    void import('../../lib/storageB2bCommerceService').then((mod) => {
      if (!active) return;
      unsub = mod.subscribeB2bMarketplaceDocsForDistributors(activeConnectedDistributorIds, user.tenantId, (rows) => {
        setStore({ documents: rows });
        saveLocalB2bMarketplaceDocsStore(dataMode, { documents: rows });
      }, role);
    });
    return () => { active = false; unsub?.(); };
  }, [dataMode, distIdsKey, user.tenantId, docsOverride, role]);

  const persistStore = (next: B2bLocalMarketplaceDocsStore) => {
    setStore(next);
    saveLocalB2bMarketplaceDocsStore(dataMode, next);
  };

  const visibleDocs = useMemo(() => {
    if (role === 'DISTRIBUTOR') {
      return store.documents
        .filter((d) => d.active && d.distributorTenantId === user.tenantId)
        .filter((d) => filterCat === 'ALL' || d.category === filterCat)
        .sort((a, b) => (b.publishedAtIst || '').localeCompare(a.publishedAtIst || ''));
    }
    return listVisibleMarketplaceDocsForRetailer({
      retailerTenantId: user.tenantId,
      connections,
      documents: store.documents,
      categoryFilter: filterCat,
      distributorFilter: filterDist
    });
  }, [role, store.documents, user.tenantId, connections, filterCat, filterDist]);

  const handleFilePick = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const prep = await prepareMarketplaceFileUpload(file);
      if (!prep.ok) {
        setErrorMsg(prep.error);
        setStagedFile(null);
        return;
      }
      setStagedFile({
        fileName: file.name,
        fileKind: prep.fileKind,
        mimeType: prep.mimeType,
        sizeBytes: prep.sizeBytes,
        dataUrl: prep.dataUrl
      });
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60));
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePublishDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!stagedFile) {
      setErrorMsg(b2bText(lang, 'Select a Photo, PDF, or Excel file first.', 'पहले फ़ोटो, PDF या Excel फ़ाइल चुनें।'));
      return;
    }
    const targetConn = activeConnectedRetailers.find((c) => c.retailerTenantId === targetRetailerId);
    const res = createB2bMarketplaceDocument({
      distributorTenantId: user.tenantId,
      distributorBusinessName: businessName || user.displayName || 'Distributor',
      category,
      title,
      description,
      fileName: stagedFile.fileName,
      fileKind: stagedFile.fileKind,
      mimeType: stagedFile.mimeType,
      sizeBytes: stagedFile.sizeBytes,
      dataUrl: stagedFile.dataUrl,
      scope,
      targetRetailerTenantId: scope === 'RETAILER_SPECIFIC' ? targetRetailerId : undefined,
      targetRetailerName: targetConn?.retailerBusinessName,
      publishedBy: user.displayName,
      dataMode
    });
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    if (dataMode === 'LIVE') {
      const cloudRes = await executeStrictB2bCloudWrite({
        dataMode,
        actionLabelEn: `Publish ${res.document.title}`,
        actionLabelHinglish: `${res.document.title} प्रकाशन`,
        onBannerChange: setCloudBanner,
        onRegisterRetry: (fn) => setRetryCloudAction(() => fn),
        runCloudWrite: async () => (await import('../../lib/storageB2bCommerceService')).saveB2bMarketplaceDocInFirestore(res.document)
      });
      if (!cloudRes.ok) { setErrorMsg(cloudRes.error); return; }
    }
    persistStore({ documents: [res.document, ...store.documents.filter((d) => d.id !== res.document.id)] });
    setTitle('');
    setDescription('');
    setStagedFile(null);
    onNotify?.(
      b2bText(
        lang,
        `Published ${res.document.fileKind} "${res.document.title}" (${formatIstTimestampBadge(res.document.publishedAtIst)}).`,
        `${res.document.fileKind} "${res.document.title}" प्रकाशित हो गया (${formatIstTimestampBadge(res.document.publishedAtIst)})।`
      )
    );
  };

  const handleDeleteDoc = async (docItem: B2bMarketplaceDocument) => {
    setErrorMsg(null);
    if (dataMode === 'LIVE') {
      const cloudRes = await executeStrictB2bCloudWrite({
        dataMode,
        actionLabelEn: `Delete ${docItem.title}`,
        actionLabelHinglish: `${docItem.title} हटाएँ`,
        onBannerChange: setCloudBanner,
        onRegisterRetry: (fn) => setRetryCloudAction(() => fn),
        retryCallback: () => { void handleDeleteDoc(docItem); },
        runCloudWrite: async () => (await import('../../lib/storageB2bCommerceService')).deleteB2bMarketplaceDocInFirestore(docItem)
      });
      if (!cloudRes.ok) { setErrorMsg(cloudRes.error); return; }
    }
    persistStore({ documents: store.documents.filter((d) => d.id !== docItem.id) });
    if (previewDoc?.id === docItem.id) setPreviewDoc(null);
    onNotify?.(b2bText(lang, `Deleted "${docItem.title}" from B2B Marketplace.`, `"${docItem.title}" B2B मार्केटप्लेस से हटा दिया गया।`));
  };

  const FileBadgeIcon: React.FC<{ kind: B2bMarketplaceDocFileKind }> = ({ kind }) =>
    kind === 'IMAGE' ? (
      <ImageIcon className="h-4 w-4 text-emerald-700 shrink-0" />
    ) : kind === 'EXCEL' ? (
      <FileSpreadsheet className="h-4 w-4 text-teal-700 shrink-0" />
    ) : (
      <FileText className="h-4 w-4 text-rose-700 shrink-0" />
    );

  return (
    <div data-testid="b2b-marketplace-docs-panel" className="min-w-0 max-w-full rounded-2xl border-2 border-cyan-200 bg-white p-4 shadow-sm space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-extrabold text-slate-900">
            {role === 'DISTRIBUTOR'
              ? b2bText(lang, 'Upload Product Catalogue, Price List & Schemes (Pics / PDF / Excel)', 'प्रोडक्ट कैटलॉग, प्राइस लिस्ट व स्कीम अपलोड करें (फ़ोटो / PDF / Excel)')
              : b2bText(lang, 'Distributor Catalogues, Price Lists & Schemes (Pics / PDF / Excel)', 'डिस्ट्रीब्यूटर कैटलॉग, प्राइस लिस्ट व स्कीम (फ़ोटो / PDF / Excel)')}
          </h4>
          <p className="text-[11px] text-slate-500">
            {role === 'DISTRIBUTOR'
              ? b2bText(lang, 'Published files appear instantly to connected retailers with exact IST date & time stamp. Photos are auto-compressed free.', 'प्रकाशित फ़ाइलें जुड़े रिटेलर को तुरंत IST तारीख़ व समय के साथ दिखती हैं।')
              : b2bText(lang, 'Latest circulars, rate sheets & scheme offers from all connected distributors with exact IST date & time stamp.', 'सभी जुड़े डिस्ट्रीब्यूटर के नवीनतम कैटलॉग, रेट शीट व स्कीम — तारीख़ व समय के साथ।')}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'CATALOGUE', 'PRICE_LIST', 'SCHEME'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              data-testid={`b2b-mktdoc-filter-${cat}`}
              onClick={() => setFilterCat(cat)}
              className={`min-h-[36px] rounded-xl border px-2.5 py-1 text-[11px] font-extrabold ${
                filterCat === cat ? 'border-cyan-700 bg-cyan-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {cat === 'ALL' ? b2bText(lang, 'All', 'सभी') : describeMarketplaceDocCategory(cat, lang)}
            </button>
          ))}
        </div>
      </div>

      {role === 'DISTRIBUTOR' && (
        <B2bCloudSyncStatusBanner dataMode={dataMode} syncState={cloudBanner} lang={lang} onRetry={retryCloudAction ?? undefined} />
      )}

      {errorMsg && (
        <p role="alert" data-testid="b2b-mktdoc-error" className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-900 break-words whitespace-normal">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </p>
      )}

      {role === 'DISTRIBUTOR' && (
        <form onSubmit={(e) => void handlePublishDoc(e)} className="rounded-xl border border-cyan-200 bg-cyan-50/40 p-3 space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              data-testid="b2b-mktdoc-cat-select"
              value={category}
              onChange={(e) => setCategory(e.target.value as B2bMarketplaceDocCategory)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-bold"
            >
              <option value="CATALOGUE">{describeMarketplaceDocCategory('CATALOGUE', lang)}</option>
              <option value="PRICE_LIST">{describeMarketplaceDocCategory('PRICE_LIST', lang)}</option>
              <option value="SCHEME">{describeMarketplaceDocCategory('SCHEME', lang)}</option>
            </select>
            <input
              type="text"
              data-testid="b2b-mktdoc-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={b2bText(lang, 'Title (e.g. Jan 2027 FMCG Rate Sheet)', 'शीर्षक (जैसे जनवरी रेट शीट)')}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 sm:col-span-2"
              required
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'ALL_RETAILERS' | 'RETAILER_SPECIFIC')}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-bold"
            >
              <option value="ALL_RETAILERS">{b2bText(lang, 'Visible to All Connected Retailers', 'सभी जुड़े रिटेलर को दिखेगा')}</option>
              <option value="RETAILER_SPECIFIC">{b2bText(lang, 'Specific Retailer Only', 'केवल चुने हुए रिटेलर को')}</option>
            </select>
            {scope === 'RETAILER_SPECIFIC' ? (
              <select
                value={targetRetailerId}
                onChange={(e) => setTargetRetailerId(e.target.value)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 font-bold"
              >
                <option value="">{b2bText(lang, 'Choose Retailer...', 'रिटेलर चुनें...')}</option>
                {activeConnectedRetailers.map((c) => (
                  <option key={c.id} value={c.retailerTenantId}>{c.retailerBusinessName}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={b2bText(lang, 'Short note / validity (optional)', 'संक्षिप्त विवरण (वैकल्पिक)')}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3"
              />
            )}
            <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-cyan-500 bg-white px-3 font-extrabold text-cyan-900 hover:bg-cyan-50">
              <Upload className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {uploading
                  ? b2bText(lang, 'Processing...', 'तैयार हो रहा है...')
                  : stagedFile
                    ? `${stagedFile.fileName} (${Math.round(stagedFile.sizeBytes / 1024)} KB)`
                    : b2bText(lang, 'Pick Photo / PDF / Excel', 'फ़ोटो / PDF / Excel चुनें')}
              </span>
              <input
                type="file"
                accept="image/*,.pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                data-testid="b2b-mktdoc-file-input"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  void handleFilePick(f);
                }}
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              data-testid="b2b-mktdoc-publish-btn"
              disabled={!stagedFile || uploading}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-cyan-700 px-5 py-2 font-extrabold text-white disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>{b2bText(lang, 'Publish to Connected Retailers', 'जुड़े रिटेलर को प्रकाशित करें')}</span>
            </button>
          </div>
        </form>
      )}

      {role === 'RETAILER' && connections.filter((c) => c.retailerTenantId === user.tenantId && c.status === 'ACTIVE').length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-600">{b2bText(lang, 'Distributor:', 'डिस्ट्रीब्यूटर:')}</span>
          <select
            data-testid="b2b-mktdoc-dist-filter"
            value={filterDist}
            onChange={(e) => setFilterDist(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-bold"
          >
            <option value="ALL">{b2bText(lang, 'All Connected Distributors', 'सभी जुड़े डिस्ट्रीब्यूटर')}</option>
            {connections
              .filter((c) => c.retailerTenantId === user.tenantId && c.status === 'ACTIVE')
              .map((c) => (
                <option key={c.id} value={c.distributorTenantId}>{c.distributorBusinessName}</option>
              ))}
          </select>
        </div>
      )}

      {visibleDocs.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">
          {role === 'DISTRIBUTOR'
            ? b2bText(lang, 'No Pic, PDF or Excel catalogues/price lists uploaded yet. Upload your first file above!', 'अभी कोई फ़ोटो, PDF या Excel फ़ाइल अपलोड नहीं हुई है।')
            : b2bText(lang, 'No Pic, PDF or Excel catalogues or schemes published by your connected distributors yet.', 'आपके जुड़े डिस्ट्रीब्यूटर ने अभी कोई फ़ोटो, PDF या Excel फ़ाइल प्रकाशित नहीं की है।')}
        </p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {visibleDocs.map((docItem) => (
            <div key={docItem.id} data-testid={`b2b-mktdoc-card-${docItem.id}`} className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex items-start gap-2.5 min-w-0">
                {docItem.fileKind === 'IMAGE' ? (
                  <img src={docItem.dataUrl} alt={docItem.title} className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 object-cover" />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
                    <FileBadgeIcon kind={docItem.fileKind} />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1 break-words">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-black text-cyan-950">
                      {describeMarketplaceDocCategory(docItem.category, lang)}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-800">
                      {docItem.fileKind}
                    </span>
                    {docItem.scope === 'RETAILER_SPECIFIC' && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-950">
                        {docItem.targetRetailerName || 'VIP'}
                      </span>
                    )}
                  </div>
                  <p className="font-extrabold text-slate-900">{docItem.title}</p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {docItem.distributorBusinessName} • {docItem.fileName} ({Math.max(1, Math.round(docItem.sizeBytes / 1024))} KB)
                  </p>
                  <p data-testid={`b2b-mktdoc-ts-${docItem.id}`} className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-800">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>{formatIstTimestampBadge(docItem.publishedAtIst)}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200 pt-2">
                {docItem.fileKind === 'IMAGE' && (
                  <button
                    type="button"
                    data-testid={`b2b-mktdoc-view-${docItem.id}`}
                    onClick={() => setPreviewDoc(docItem)}
                    className="min-h-[38px] rounded-xl border border-indigo-200 bg-indigo-50 px-3 font-bold text-indigo-900"
                  >
                    {b2bText(lang, 'Preview', 'देखें')}
                  </button>
                )}
                <a
                  href={docItem.dataUrl}
                  download={docItem.fileName}
                  data-testid={`b2b-mktdoc-download-${docItem.id}`}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{b2bText(lang, 'Download', 'डाउनलोड')}</span>
                </a>
                {role === 'DISTRIBUTOR' && (
                  <button
                    type="button"
                    data-testid={`b2b-mktdoc-delete-${docItem.id}`}
                    onClick={() => void handleDeleteDoc(docItem)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 font-bold text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{b2bText(lang, 'Delete', 'हटाएँ')}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-extrabold text-slate-900">{previewDoc.title}</p>
                <p className="text-[11px] text-slate-500">{previewDoc.distributorBusinessName} • {formatIstTimestampBadge(previewDoc.publishedAtIst)}</p>
              </div>
              <button type="button" onClick={() => setPreviewDoc(null)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <img src={previewDoc.dataUrl} alt={previewDoc.title} className="max-h-[70vh] w-auto mx-auto rounded-xl border border-slate-200" />
          </div>
        </div>
      )}
    </div>
  );
};
