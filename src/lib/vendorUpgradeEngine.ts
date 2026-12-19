import {
  AddonPackDefinition,
  AppLanguage,
  CustomPlanRecord,
  PlatformCommercialConfig,
  ReleaseChannel,
  SaasFeatureFlag,
  TenantOrganisation,
  VendorChangeLog,
  VendorChangeTargetType,
  VendorRole,
  VendorSupportTicket
} from '../types/domain';
import { SAAS_PLANS } from './saasEngine';
import { buildCsvReport } from './principalBiEngine';
import { generateDocumentId } from './idGenerator';
import { APP_VERSION_INFO, isVersionNewer } from './appVersion';
import { hasEffectiveFeature } from './ownerConsoleEngine';

export function vText(lang: AppLanguage, en: string, hinglish: string): string {
  return lang === 'hinglish' || lang === 'hi' ? hinglish : en;
}

export function formatQuotaLimit(limit: number, lang: AppLanguage): string {
  if (limit < 0) return vText(lang, 'Unlimited', 'असीमित (Unlimited)');
  if (limit === 0) return vText(lang, '0 (Off)', '0 (बंद)');
  return String(limit);
}

export function buildDefaultPlanCatalog(): CustomPlanRecord[] {
  const now = '2026-12-01T00:00:00.000Z';
  return (['TRIAL', 'STARTER', 'GROWTH', 'ENTERPRISE'] as const).map((id) => {
    const p = SAAS_PLANS[id];
    return {
      planId: id,
      basePlanId: id,
      name: p.name,
      monthlyPriceINR: p.monthlyPriceINR,
      yearlyPriceINR: p.yearlyPriceINR ?? Math.round(p.monthlyPriceINR * 10),
      durationDiscounts: p.durationDiscounts ?? { d90: 5, d180: 10, d365: 17 },
      maxUsers: p.maxUsers,
      maxConcurrentScreens: p.maxConcurrentScreens,
      maxWarehouses: p.maxWarehouses,
      maxMonthlyInvoices: p.maxMonthlyInvoices,
      maxSavedReports: p.maxSavedReports ?? 25,
      maxScheduledReports: p.maxScheduledReports ?? 10,
      maxReportExportsPerMonth: p.maxReportExportsPerMonth ?? 250,
      maxFieldStaffUsers: p.maxFieldStaffUsers ?? 10,
      extraUserPriceINR: p.extraUserPriceINR ?? 99,
      extraScreenPriceINR: p.extraScreenPriceINR ?? 199,
      features: [...p.features],
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      planVersion: 1,
      updatedAt: now,
      updatedBy: 'System Default'
    };
  });
}

export const DEFAULT_ADDON_PACKS: AddonPackDefinition[] = [
  {
    id: 'addon-adv-reports',
    name: 'Advanced Reports & Builder Pack',
    description: 'Unlocks Reports Hub, Custom Report Builder, Scheduled Reminders & 500 monthly exports.',
    category: 'REPORTS',
    priceMonthlyINR: 499,
    priceYearlyINR: 4990,
    active: true,
    grantedFeatures: ['REPORTS_HUB', 'REPORT_CHARTS', 'CUSTOM_REPORT_BUILDER', 'REPORT_SCHEDULING_SHARING'],
    quotaBoost: { savedReports: 50, scheduledReports: 15, reportExportsPerMonth: 500 }
  },
  {
    id: 'addon-extra-users-5',
    name: 'Extra 5 Users Pack',
    description: 'Adds 5 extra staff logins + 5 Field Force (FOS) seats to any active plan.',
    category: 'USERS',
    priceMonthlyINR: 599,
    priceYearlyINR: 5990,
    active: true,
    quotaBoost: { users: 5, fieldStaffUsers: 5 }
  },
  {
    id: 'addon-extra-warehouse',
    name: 'Extra Warehouse / Depot Pack',
    description: 'Adds 1 extra branch/godown warehouse with full FEFO stock transfer support.',
    category: 'WAREHOUSES',
    priceMonthlyINR: 799,
    priceYearlyINR: 7990,
    active: true,
    quotaBoost: { warehouses: 1 }
  }
];

export function resolvePlanCatalog(cfg?: PlatformCommercialConfig | null): CustomPlanRecord[] {
  if (cfg?.planCatalog && cfg.planCatalog.length > 0) return cfg.planCatalog;
  return buildDefaultPlanCatalog();
}

export function resolveAddonPacks(cfg?: PlatformCommercialConfig | null): AddonPackDefinition[] {
  if (cfg?.addonPacks && cfg.addonPacks.length > 0) return cfg.addonPacks;
  return DEFAULT_ADDON_PACKS;
}

export function cloneCustomPlan(
  source: CustomPlanRecord,
  newPlanId: string,
  newName: string,
  actorName: string
): CustomPlanRecord {
  const cleanId = newPlanId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
  return {
    ...source,
    planId: cleanId || `PLAN_${Date.now()}`,
    name: newName.trim() || `${source.name} (Copy)`,
    features: [...source.features],
    durationDiscounts: { ...source.durationDiscounts },
    status: 'ACTIVE',
    planVersion: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName
  };
}

export function bumpPlanVersionOnEdit(
  prev: CustomPlanRecord,
  patch: Partial<CustomPlanRecord>,
  actorName: string
): CustomPlanRecord {
  const priceOrQuotaChanged =
    (patch.monthlyPriceINR !== undefined && patch.monthlyPriceINR !== prev.monthlyPriceINR) ||
    (patch.yearlyPriceINR !== undefined && patch.yearlyPriceINR !== prev.yearlyPriceINR) ||
    (patch.maxUsers !== undefined && patch.maxUsers !== prev.maxUsers) ||
    (patch.maxWarehouses !== undefined && patch.maxWarehouses !== prev.maxWarehouses);

  return {
    ...prev,
    ...patch,
    planVersion: priceOrQuotaChanged ? prev.planVersion + 1 : prev.planVersion,
    updatedAt: new Date().toISOString(),
    updatedBy: actorName
  };
}

export function resolveCustomerEffectivePrice(
  org: TenantOrganisation,
  catalog: CustomPlanRecord[]
): { monthlyINR: number; yearlyINR: number; versionLabel: string; isGrandfathered: boolean } {
  const matched =
    catalog.find((p) => p.planId === org.customPlanId) ||
    catalog.find((p) => p.planId === org.planId) ||
    catalog[0];
  const currentMonthly = matched?.monthlyPriceINR ?? 0;
  const currentYearly = matched?.yearlyPriceINR ?? 0;
  const currentVer = matched?.planVersion ?? 1;

  const isGrandfathered =
    (typeof org.lockedMonthlyPriceINR === 'number' && org.lockedMonthlyPriceINR !== currentMonthly) ||
    (typeof org.lockedPlanVersion === 'number' && org.lockedPlanVersion < currentVer);

  return {
    monthlyINR: typeof org.lockedMonthlyPriceINR === 'number' ? org.lockedMonthlyPriceINR : currentMonthly,
    yearlyINR: typeof org.lockedYearlyPriceINR === 'number' ? org.lockedYearlyPriceINR : currentYearly,
    versionLabel: `v${org.lockedPlanVersion ?? currentVer}`,
    isGrandfathered
  };
}

export interface BulkChangeRequest {
  tenantIds: string[];
  moduleFlag?: SaasFeatureFlag;
  moduleEnabled?: boolean;
  expiryDate?: string;
  releaseChannel?: ReleaseChannel;
  reason: string;
}

export interface BulkChangePreviewRow {
  tenantId: string;
  companyName: string;
  changeSummary: string;
  oldValue: string;
  newValue: string;
}

export function previewBulkTenantChanges(
  organisations: TenantOrganisation[],
  req: BulkChangeRequest
): BulkChangePreviewRow[] {
  const selectedSet = new Set(req.tenantIds);
  const rows: BulkChangePreviewRow[] = [];

  for (const org of organisations) {
    if (!selectedSet.has(org.tenantId)) continue;
    if (req.moduleFlag && typeof req.moduleEnabled === 'boolean') {
      const before = hasEffectiveFeature(org, req.moduleFlag);
      const after = req.moduleEnabled;
      rows.push({
        tenantId: org.tenantId,
        companyName: org.companyName,
        changeSummary: `${req.moduleFlag}${req.expiryDate ? ` (until ${req.expiryDate})` : ''}`,
        oldValue: before ? 'ON' : 'OFF',
        newValue: after ? 'ON' : 'OFF'
      });
    }
    if (req.releaseChannel) {
      rows.push({
        tenantId: org.tenantId,
        companyName: org.companyName,
        changeSummary: 'Release Channel',
        oldValue: org.releaseChannel ?? 'STABLE',
        newValue: req.releaseChannel
      });
    }
  }
  return rows;
}

export function applyTenantModuleOverride(
  org: TenantOrganisation,
  flag: SaasFeatureFlag,
  enabled: boolean,
  reason: string,
  expiryDate?: string
): TenantOrganisation {
  const nextOverrides: Partial<Record<SaasFeatureFlag, boolean>> = {
    ...(org.featureOverrides ?? {}),
    [flag]: enabled
  };
  const nextExpiries: Partial<Record<SaasFeatureFlag, string>> = {
    ...(org.featureOverrideExpiries ?? {})
  };
  if (expiryDate && expiryDate.trim()) {
    nextExpiries[flag] = expiryDate.trim().slice(0, 10);
  } else {
    delete nextExpiries[flag];
  }
  const nextReasons: Partial<Record<SaasFeatureFlag, string>> = {
    ...(org.featureOverrideReasons ?? {}),
    [flag]: reason.trim()
  };

  return {
    ...org,
    featureOverrides: nextOverrides,
    featureOverrideExpiries: nextExpiries,
    featureOverrideReasons: nextReasons,
    lastOverrideReason: reason.trim()
  };
}

export function createVendorChangeLog(input: {
  actorUid: string;
  actorName: string;
  actorRole: VendorRole;
  targetType: VendorChangeTargetType;
  targetId: string;
  targetName: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  expiryDate?: string;
}): VendorChangeLog {
  return {
    id: generateDocumentId('vchg'),
    actorUid: input.actorUid,
    actorName: input.actorName,
    actorRole: input.actorRole,
    timestamp: new Date().toISOString(),
    targetType: input.targetType,
    targetId: input.targetId,
    targetName: input.targetName,
    field: input.field,
    oldValue: input.oldValue,
    newValue: input.newValue,
    reason: input.reason.trim(),
    ...(input.expiryDate ? { expiryDate: input.expiryDate } : {})
  };
}

export function buildVendorChangeHistoryCsv(logs: VendorChangeLog[]): string {
  return buildCsvReport(
    ['Timestamp', 'Who', 'Role', 'Category', 'Target', 'Field', 'Old Value', 'New Value', 'Expiry', 'Reason'],
    logs.map((l) => [
      l.timestamp,
      l.actorName,
      l.actorRole,
      l.targetType,
      l.targetName,
      l.field,
      l.oldValue,
      l.newValue,
      l.expiryDate ?? '-',
      l.reason
    ])
  );
}

export function extractModuleEnableRequests(tickets: VendorSupportTicket[]): VendorSupportTicket[] {
  return tickets.filter(
    (t) =>
      t.requestType === 'MODULE_ENABLE_REQUEST' ||
      Boolean(t.requestedFeature) ||
      t.subject.toLowerCase().startsWith('enable locked module:')
  );
}

export function isTenantAppOutdated(
  org: TenantOrganisation,
  latestVersion: string = APP_VERSION_INFO.version
): boolean {
  if (!org.appVersion) return true;
  return isVersionNewer(latestVersion, org.appVersion);
}

export const DEMO_VENDOR_CHANGE_LOGS: VendorChangeLog[] = [
  {
    id: 'vchg-demo-01',
    actorUid: 'vendor-super-demo',
    actorName: 'Founder (Vendor Super-Admin)',
    actorRole: 'vendor_super_admin',
    timestamp: '2026-12-18T10:15:00.000Z',
    targetType: 'TENANT_MODULE',
    targetId: 'tenant-sharma-blr',
    targetName: 'Sharma FMCG Distributors (Bengaluru)',
    field: 'CUSTOM_REPORT_BUILDER',
    oldValue: 'OFF',
    newValue: 'ON',
    expiryDate: '2027-01-15',
    reason: '30-day complimentary trial requested by owner on WhatsApp'
  },
  {
    id: 'vchg-demo-02',
    actorUid: 'vendor-commercial-demo',
    actorName: 'Priya Commercial Head',
    actorRole: 'vendor_commercial',
    timestamp: '2026-12-17T14:40:00.000Z',
    targetType: 'PLAN',
    targetId: 'GROWTH',
    targetName: 'Growth Multi-Branch',
    field: 'planVersion',
    oldValue: 'v1 (₹3,499/mo)',
    newValue: 'v2 (₹3,499/mo + Report Exports)',
    reason: 'Added monthly report export quota to v2 catalog; existing tenants grandfathered'
  }
];
