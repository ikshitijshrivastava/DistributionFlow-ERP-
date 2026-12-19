import packageJson from '../../package.json';
import { AppLanguage, PlatformCommercialConfig, SaasFeatureFlag, SubscriptionPlanId } from '../types/domain';
import { getIstDateIso } from './istDate';

export interface AppVersionInfo {
  version: string;
  majorMinor: string;
  buildDate: string;
  buildId: string;
  shortTag: string;
  fullLabel: string;
  exportFooter: string;
}

function resolveVersion(): string {
  if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) {
    return __APP_VERSION__.trim();
  }
  return packageJson.version || '0.0.0';
}

function resolveBuildDate(): string {
  if (typeof __APP_BUILD_DATE__ === 'string' && __APP_BUILD_DATE__.trim()) {
    return __APP_BUILD_DATE__.trim();
  }
  return getIstDateIso();
}

function resolveBuildId(buildDate: string): string {
  if (typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.trim()) {
    return __APP_BUILD_ID__.trim();
  }
  return `b${buildDate.replace(/-/g, '').slice(2)}`;
}

const rawVersion = resolveVersion();
const numericPart = rawVersion.split('-')[0] || rawVersion;
const parts = numericPart.split('.');
const majorMinor = parts.length >= 2 ? `v${parts[0]}.${parts[1]}` : `v${numericPart}`;
const resolvedDate = resolveBuildDate();
const resolvedId = resolveBuildId(resolvedDate);

export const APP_VERSION_INFO: AppVersionInfo = {
  version: rawVersion,
  majorMinor,
  buildDate: resolvedDate,
  buildId: resolvedId,
  shortTag: `${majorMinor} (${resolvedId})`,
  fullLabel: `v${rawVersion} • ${resolvedDate} • #${resolvedId}`,
  exportFooter: `DistributionFlow-ERP v${rawVersion} (${resolvedDate} • #${resolvedId})`
};

export function isVersionNewer(
  candidateVersion: string | undefined,
  currentVersion: string = APP_VERSION_INFO.version
): boolean {
  if (!candidateVersion || !candidateVersion.trim()) return false;
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const c = parse(candidateVersion);
  const cur = parse(currentVersion);
  const len = Math.max(c.length, cur.length, 3);
  for (let i = 0; i < len; i++) {
    const a = c[i] ?? 0;
    const b = cur[i] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

const WHATS_NEW_SEEN_KEY = 'distflow_whats_new_seen_version_v1';

export interface WhatsNewReleaseNotes {
  version: string;
  enabled: boolean;
  titleEn: string;
  titleHinglish: string;
  highlightsEn: string[];
  highlightsHinglish: string[];
}

export const DEFAULT_WHATS_NEW: WhatsNewReleaseNotes = {
  version: APP_VERSION_INFO.version,
  enabled: true,
  titleEn: `What's New in ${APP_VERSION_INFO.majorMinor}`,
  titleHinglish: `${APP_VERSION_INFO.majorMinor} में क्या नया है`,
  highlightsEn: [
    'Phone Back button & swipe-back now take you cleanly to the previous screen or close open popups instead of exiting the app.',
    'Single automatic version & build ID now appears across Login, Sidebar, More menu, Help, PDF bills, and CSV exports.',
    'Vendor module switches and 80% / 100% plan quota alerts now enforce across menus, reports, and database rules, with a 1-tap "Ask vendor to enable" button.',
    'New "Copy Diagnostics" button in Help lets you share version, plan, modules, and sync status with zero personal data.'
  ],
  highlightsHinglish: [
    'फ़ोन का Back बटन या swipe अब ऐप से बाहर निकालने के बजाय पिछली स्क्रीन पर ले जाता है और खुले popup बंद करता है।',
    'Login, Sidebar, More मेन्यू, Help, PDF bills और CSV exports पर एक ही ऑटोमैटिक Version व Build ID दिखता है।',
    'Vendor के बंद मॉड्यूल पर Lock और "Vendor से चालू करवाएँ" बटन दिखेगा, साथ ही 80% व 100% कोटा अलर्ट मिलेगा।',
    'Help में नया "Copy Diagnostics" बटन — बिना किसी निजी या customer डेटा के तुरंत तकनीकी जानकारी कॉपी करें।'
  ]
};

export function resolveEffectiveWhatsNew(
  platformConfig?: PlatformCommercialConfig | null
): WhatsNewReleaseNotes {
  const custom = platformConfig?.whatsNew;
  if (!custom) return DEFAULT_WHATS_NEW;
  return {
    version: custom.version?.trim() || APP_VERSION_INFO.version,
    enabled: custom.enabled !== false,
    titleEn: custom.titleEn?.trim() || DEFAULT_WHATS_NEW.titleEn,
    titleHinglish: custom.titleHinglish?.trim() || DEFAULT_WHATS_NEW.titleHinglish,
    highlightsEn:
      Array.isArray(custom.highlightsEn) && custom.highlightsEn.length > 0
        ? custom.highlightsEn
        : DEFAULT_WHATS_NEW.highlightsEn,
    highlightsHinglish:
      Array.isArray(custom.highlightsHinglish) && custom.highlightsHinglish.length > 0
        ? custom.highlightsHinglish
        : DEFAULT_WHATS_NEW.highlightsHinglish
  };
}

export function hasSeenWhatsNewForVersion(version: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(WHATS_NEW_SEEN_KEY) === version;
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(version: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(WHATS_NEW_SEEN_KEY, version);
  } catch {
    // ignore storage errors
  }
}

export interface DiagnosticsSnapshotInput {
  planId: SubscriptionPlanId | 'DEMO';
  planStatus: string;
  enabledModules: SaasFeatureFlag[];
  lockedModules: SaasFeatureFlag[];
  lastSyncAtIso?: string | null;
  offlineQueueSize: number;
  isOnline: boolean;
  lang: AppLanguage;
}

/**
 * Generates privacy-safe support diagnostics with strictly ZERO personal/customer data
 * (no emails, no phones, no GSTINs, no company names, no user names).
 */
export function buildPrivacySafeDiagnostics(input: DiagnosticsSnapshotInput): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari'
    : 'Browser';
  const os =
    /Android/i.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
    : /Windows/i.test(ua) ? 'Windows'
    : /Mac OS/i.test(ua) ? 'macOS'
    : /Linux/i.test(ua) ? 'Linux'
    : 'Device';
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';

  return [
    'DistributionFlow-ERP Diagnostics (No Personal Data)',
    `App Version: ${APP_VERSION_INFO.version}`,
    `Build Date: ${APP_VERSION_INFO.buildDate}`,
    `Build ID: ${APP_VERSION_INFO.buildId}`,
    `Plan: ${input.planId} (${input.planStatus})`,
    `Enabled Modules (${input.enabledModules.length}): ${input.enabledModules.join(', ') || 'None'}`,
    `Locked Modules (${input.lockedModules.length}): ${input.lockedModules.join(', ') || 'None'}`,
    `Last Sync: ${input.lastSyncAtIso || 'Local / Not synced yet'}`,
    `Network: ${input.isOnline ? 'Online' : 'Offline'}`,
    `Offline Queue Size: ${Math.max(0, Math.floor(input.offlineQueueSize))}`,
    `Language: ${input.lang}`,
    `Client: ${browser} on ${os} (${viewport})`
  ].join('\n');
}

export function isDemoBuildEnabled(override?: boolean): boolean {
  if (typeof override === 'boolean') return override;
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search || '');
    if (params.get('demo') === '1' || params.get('practice') === '1') return true;
  }
  const env = (import.meta as unknown as { env?: Record<string, string | boolean | undefined> }).env;
  if (env?.VITE_DEMO_BUILD === 'false') return false;
  if (env?.VITE_DEMO_BUILD === 'true' || env?.VITE_PRACTICE_BUILD === 'true') return true;
  if (typeof __APP_DEMO_BUILD__ === 'boolean') return __APP_DEMO_BUILD__;
  return Boolean(env?.DEV || env?.MODE === 'test');
}
