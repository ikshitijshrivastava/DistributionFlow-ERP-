export interface ProductionSiteTarget {
  siteId: string;
  projectName: string;
  baseUrl: string;
  expectedManifestNameSubstr: string;
  requireOfflineCashierManifest: boolean;
}

export interface SingleSiteVerificationResult {
  siteId: string;
  projectName: string;
  baseUrl: string;
  status: 'PASS' | 'FAIL';
  ok: boolean;
  attemptsUsed: number;
  verifiedAtIso: string;
  checks: Record<string, unknown>;
  errors: string[];
}

export interface DualSiteVerificationReport {
  schema: string;
  overallStatus: 'PASS' | 'FAIL';
  allPassed: boolean;
  verifiedAtIso: string;
  sitesChecked: number;
  sitesPassed: number;
  sitesFailed: number;
  sites: SingleSiteVerificationResult[];
}

export const DEFAULT_PRODUCTION_SITES: ProductionSiteTarget[];

export function verifySingleSite(
  site: ProductionSiteTarget,
  options?: { fetchFn?: typeof fetch; maxAttempts?: number; retryDelayMs?: number }
): Promise<SingleSiteVerificationResult>;

export function verifyAllProductionSites(
  sites?: ProductionSiteTarget[],
  options?: { fetchFn?: typeof fetch; maxAttempts?: number; retryDelayMs?: number }
): Promise<DualSiteVerificationReport>;

export function formatLiveVerificationMarkdown(report: DualSiteVerificationReport): string;
