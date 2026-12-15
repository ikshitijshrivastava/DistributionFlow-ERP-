export const SPARK_DAILY_READ_LIMIT = 50000;
export const DEFAULT_HISTORY_WINDOW_DAYS = 90;
export const HISTORY_WINDOW_STEPS: Array<number | null> = [90, 180, 365, null];

const READS_STORAGE_PREFIX = 'distflow_spark_reads_v1_';
const readListeners = new Set<() => void>();
const memoryReadStore = new Map<string, number>();

export interface DailyReadsSnapshot {
  date: string;
  reads: number;
  limit: number;
  percentUsed: number;
  status: 'SAFE' | 'MODERATE' | 'HIGH';
}

export function getTodayIsoDate(referenceDate?: string): string {
  if (referenceDate && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)) {
    return referenceDate.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

/**
 * Computes YYYY-MM-DD cutoff date for date-limited Firestore queries (default: last 90 days).
 * Returns null when windowDays is null (all history).
 */
export function computeHistoryCutoffDate(
  windowDays: number | null,
  referenceDate?: string
): string | null {
  if (windowDays === null || windowDays <= 0) return null;
  const baseStr = getTodayIsoDate(referenceDate);
  const baseMs = new Date(`${baseStr}T00:00:00Z`).getTime();
  const cutoffMs = baseMs - windowDays * 24 * 60 * 60 * 1000;
  return new Date(cutoffMs).toISOString().slice(0, 10);
}

/**
 * Computes ISO-8601 timestamp cutoff for createdAt fields (stock_movements, audit_logs).
 */
export function computeHistoryCutoffIso(
  windowDays: number | null,
  referenceDate?: string
): string | null {
  const dateStr = computeHistoryCutoffDate(windowDays, referenceDate);
  return dateStr ? `${dateStr}T00:00:00.000Z` : null;
}

/**
 * Advances the history window step-by-step: 90d -> 180d -> 365d -> All history (null).
 */
export function getNextHistoryWindow(currentDays: number | null): number | null {
  if (currentDays === null) return null;
  const idx = HISTORY_WINDOW_STEPS.findIndex((s) => s === currentDays);
  if (idx === -1) return 180;
  return HISTORY_WINDOW_STEPS[Math.min(idx + 1, HISTORY_WINDOW_STEPS.length - 1)] ?? null;
}

export function formatHistoryWindowLabel(windowDays: number | null): string {
  if (windowDays === null) return 'All History';
  return `Last ${windowDays} Days`;
}

export function formatLoadOlderButtonLabel(windowDays: number | null): string | null {
  const next = getNextHistoryWindow(windowDays);
  if (windowDays === null) return null;
  if (next === null) return 'Load Older (All History)';
  return `Load Older (${next}d)`;
}

function getStorageKey(tenantId: string, date: string): string {
  return `${READS_STORAGE_PREFIX}${tenantId || 'default'}_${date}`;
}

function readStoredCount(key: string): number {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
      }
    }
  } catch {
    // Fallback to in-memory counter
  }
  return memoryReadStore.get(key) ?? 0;
}

function writeStoredCount(key: string, value: number): void {
  const safeVal = Math.max(0, Math.floor(value));
  memoryReadStore.set(key, safeVal);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, String(safeVal));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function recordFirestoreReads(
  tenantId: string,
  count: number,
  referenceDate?: string
): number {
  const delta = Math.max(0, Math.floor(count));
  const date = getTodayIsoDate(referenceDate);
  const key = getStorageKey(tenantId, date);
  const current = readStoredCount(key);
  if (delta === 0) return current;
  const next = current + delta;
  writeStoredCount(key, next);
  readListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore listener errors
    }
  });
  return next;
}

export function getDailyFirestoreReads(
  tenantId: string,
  referenceDate?: string
): DailyReadsSnapshot {
  const date = getTodayIsoDate(referenceDate);
  const key = getStorageKey(tenantId, date);
  const reads = readStoredCount(key);
  const percentUsed = Math.min(100, Number(((reads / SPARK_DAILY_READ_LIMIT) * 100).toFixed(1)));
  const status: DailyReadsSnapshot['status'] =
    percentUsed >= 80 ? 'HIGH' : percentUsed >= 50 ? 'MODERATE' : 'SAFE';
  return {
    date,
    reads,
    limit: SPARK_DAILY_READ_LIMIT,
    percentUsed,
    status
  };
}

export function subscribeDailyReads(listener: () => void): () => void {
  readListeners.add(listener);
  return () => {
    readListeners.delete(listener);
  };
}

export function resetDailyReadsStore(): void {
  memoryReadStore.clear();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(READS_STORAGE_PREFIX)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // Ignore
  }
}
