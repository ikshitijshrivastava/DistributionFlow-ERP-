import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  ALL_FEATURE_FLAGS,
  DEFAULT_PLATFORM_CONFIG,
  evaluateTenantAccess,
  hasEffectiveFeature
} from '../src/lib/ownerConsoleEngine';
import {
  applyTenantModuleOverride,
  buildDefaultPlanCatalog,
  buildVendorChangeHistoryCsv,
  bumpPlanVersionOnEdit,
  cloneCustomPlan,
  DEFAULT_ADDON_PACKS,
  DEMO_VENDOR_CHANGE_LOGS,
  extractModuleEnableRequests,
  formatQuotaLimit,
  isTenantAppOutdated,
  previewBulkTenantChanges,
  resolveCustomerEffectivePrice
} from '../src/lib/vendorUpgradeEngine';
import { APP_VERSION_INFO, isDemoBuildEnabled } from '../src/lib/appVersion';
import { VendorPlanDesignerPro } from '../src/components/VendorPlanDesignerPro';
import { VendorReleaseControlsHub } from '../src/components/VendorReleaseControlsHub';
import { LoginScreen } from '../src/components/LoginScreen';
import { AuthProvider } from '../src/context/AuthContext';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import {
  AddonPackDefinition,
  CustomPlanRecord,
  TenantOrganisation,
  UserProfile,
  VendorChangeLog,
  VendorSupportTicket
} from '../src/types/domain';

function makeVendorUser(): UserProfile {
  return {
    uid: 'vendor-super-37',
    email: 'founder@distributionflow.in',
    displayName: 'Founder Admin',
    role: 'distributor_owner',
    tenantId: 'vendor-parent-org',
    branchIds: ['*'],
    territoryIds: ['*'],
    active: true
  };
}

function makeSampleOrgs(): TenantOrganisation[] {
  return [
    {
      tenantId: 't-alpha',
      companyName: 'Alpha FMCG Distributors',
      gstin: '29AABCA1234R1Z5',
      stateCode: '29',
      ownerEmail: 'alpha@fmcg.in',
      planId: 'GROWTH',
      status: 'ACTIVE',
      activeUsersCount: 5,
      warehousesCount: 2,
      monthlyInvoicesCount: 120,
      lockedPlanVersion: 1,
      lockedMonthlyPriceINR: 3499,
      releaseChannel: 'STABLE',
      appVersion: '35.0.2-custom-report-builder',
      lastActiveAt: '2026-12-18T11:00:00Z',
      lastSyncAt: '2026-12-18T10:55:00Z',
      createdAt: '2026-06-01T00:00:00Z'
    },
    {
      tenantId: 't-beta',
      companyName: 'Beta Wholesale Traders',
      gstin: '27AABCB5678R1Z2',
      stateCode: '27',
      ownerEmail: 'beta@fmcg.in',
      planId: 'STARTER',
      status: 'ACTIVE',
      activeUsersCount: 3,
      warehousesCount: 1,
      monthlyInvoicesCount: 40,
      releaseChannel: 'BETA',
      appVersion: APP_VERSION_INFO.version,
      lastActiveAt: '2026-12-19T09:00:00Z',
      lastSyncAt: '2026-12-19T08:59:00Z',
      createdAt: '2026-09-01T00:00:00Z'
    }
  ];
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width
  });
  window.dispatchEvent(new Event('resize'));
}

describe('Phase 37: Upgraded Vendor Console (Versioned Plan Designer, Add-ons, Unlimited/0 Quotas, Release Controls, Kill Switch, Bulk Preview, Requests Queue, Change History, Vendor Login & Support Preview)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('supports Plan Designer create/clone/rename/hide/retire, plan versioning (grandfathering existing customer price), new modules & Unlimited (-1) / Explicit Zero (0) quotas', () => {
    const flagIds = ALL_FEATURE_FLAGS.map((f) => f.id);
    for (const needed of [
      'REPORTS_HUB',
      'REPORT_CHARTS',
      'CUSTOM_REPORT_BUILDER',
      'REPORT_SCHEDULING_SHARING',
      'FIELD_FORCE',
      'CLAIMS_MANAGEMENT',
      'DEMO_STUDIO',
      'VOICE_SEARCH'
    ] as const) {
      expect(flagIds).toContain(needed);
    }

    const catalog = buildDefaultPlanCatalog();
    const growth = catalog.find((p) => p.planId === 'GROWTH')!;
    const cloned = cloneCustomPlan(growth, 'FMCG_SUPER_2027', 'Super FMCG 2027', 'Founder');
    expect(cloned.planId).toBe('FMCG_SUPER_2027');
    expect(cloned.planVersion).toBe(1);

    const growthV2 = bumpPlanVersionOnEdit(growth, { monthlyPriceINR: 3999 }, 'Founder');
    expect(growthV2.planVersion).toBe(2);

    const orgs = makeSampleOrgs();
    const alphaPrice = resolveCustomerEffectivePrice(orgs[0], [growthV2]);
    expect(alphaPrice.monthlyINR).toBe(3499);
    expect(alphaPrice.isGrandfathered).toBe(true);

    expect(formatQuotaLimit(-1, 'en')).toBe('Unlimited');
    expect(formatQuotaLimit(0, 'en')).toBe('0 (Off)');
    const unlimitedOrg: TenantOrganisation = {
      ...orgs[0],
      customMaxSavedReports: -1,
      customMaxReportExportsPerMonth: -1,
      customMaxFieldStaffUsers: 0
    };
    const dec = evaluateTenantAccess(unlimitedOrg, {
      activeUsers: 5,
      warehouses: 1,
      monthlyInvoices: 10,
      savedReports: 999,
      reportExportsThisMonth: 5000,
      fieldStaffUsers: 1
    });
    expect(dec.canAddSavedReport).toBe(true);
    expect(dec.canExportReport).toBe(true);
    expect(dec.canAddFieldStaff).toBe(false);
    expect(dec.usagePercent.savedReports).toBe(0);
    expect(dec.usagePercent.fieldStaff).toBe(100);
  });

  it('honors per-customer override expiry dates, kill switch, bulk preview, outdated version detection & Change History CSV export', () => {
    const orgs = makeSampleOrgs();
    const trialOrg = applyTenantModuleOverride(orgs[1], 'SAP_ADAPTER', true, 'Trial until 15 Jan', '2027-01-15');
    expect(hasEffectiveFeature(trialOrg, 'SAP_ADAPTER', '2027-01-10')).toBe(true);
    expect(hasEffectiveFeature(trialOrg, 'SAP_ADAPTER', '2027-01-20')).toBe(false);

    const killed = applyTenantModuleOverride(orgs[0], 'SFA_MOBILE', false, 'Emergency disable requested by owner');
    expect(hasEffectiveFeature(killed, 'SFA_MOBILE', '2026-12-19')).toBe(false);

    const preview = previewBulkTenantChanges(orgs, {
      tenantIds: ['t-alpha', 't-beta'],
      moduleFlag: 'VOICE_SEARCH',
      moduleEnabled: false,
      releaseChannel: 'EARLY_ACCESS',
      reason: 'Hold voice search for early access cohort'
    });
    expect(preview).toHaveLength(4);
    expect(preview[0].newValue).toBe('OFF');

    expect(isTenantAppOutdated(orgs[0], APP_VERSION_INFO.version)).toBe(true);
    expect(isTenantAppOutdated(orgs[1], APP_VERSION_INFO.version)).toBe(false);

    const csv = buildVendorChangeHistoryCsv(DEMO_VENDOR_CHANGE_LOGS);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('CUSTOM_REPORT_BUILDER');
    expect(csv).toContain(APP_VERSION_INFO.exportFooter);
  });

  it('hides Demo buttons on Vendor Login in production builds and shows them ONLY on Demo/Practice builds alongside the App Version', () => {
    expect(isDemoBuildEnabled(false)).toBe(false);
    expect(isDemoBuildEnabled(true)).toBe(true);

    window.history.replaceState({}, '', '/?portal=vendor');
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen demoBuildOverride={false} />
        </AuthProvider>
      );
    });
    expect(container.querySelector('[data-testid="login-version-badge"]')?.textContent).toContain(APP_VERSION_INFO.version);
    expect(container.querySelector('[data-testid="vendor-demo-buttons-box"]')).toBeNull();
    expect(container.textContent).not.toContain('Explore Vendor Console Demo');

    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen demoBuildOverride={true} />
        </AuthProvider>
      );
    });
    expect(container.querySelector('[data-testid="vendor-demo-buttons-box"]')).not.toBeNull();
  });

  it('renders VendorPlanDesignerPro and VendorReleaseControlsHub cleanly at 375/390/768px in Devanagari Hinglish (zero Roman Hindi), handles requests queue & Read-Only Support Preview consent', async () => {
    const vendorUser = makeVendorUser();
    let plans: CustomPlanRecord[] = buildDefaultPlanCatalog();
    let addons: AddonPackDefinition[] = [...DEFAULT_ADDON_PACKS];
    const loggedChanges: VendorChangeLog[] = [...DEMO_VENDOR_CHANGE_LOGS];
    const orgs = makeSampleOrgs();
    const updatedOrgs: TenantOrganisation[] = [];
    const updatedTickets: VendorSupportTicket[] = [];

    const reqTicket: VendorSupportTicket = {
      id: 'vtkt-mod-01',
      ticketNumber: 'SUP/26-27/099',
      tenantId: 't-beta',
      companyName: 'Beta Wholesale Traders',
      reporterName: 'Beta Owner',
      category: 'LICENSE_QUOTA',
      priority: 'HIGH',
      status: 'OPEN',
      subject: 'Enable locked module: Claims Management (CLAIMS_MANAGEMENT)',
      assignedTo: 'Support Desk',
      requestType: 'MODULE_ENABLE_REQUEST',
      requestedFeature: 'CLAIMS_MANAGEMENT',
      requestedModuleTitle: 'Claims Management',
      approvalStatus: 'PENDING',
      createdAt: '2026-12-19T08:00:00Z',
      updatedAt: '2026-12-19T08:00:00Z'
    };
    expect(extractModuleEnableRequests([reqTicket])).toHaveLength(1);

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <VendorPlanDesignerPro
              user={vendorUser}
              vendorRole="vendor_super_admin"
              lang="hinglish"
              canEdit={true}
              plans={plans}
              addons={addons}
              onSaveCatalog={(np, na, log) => {
                plans = np;
                addons = na;
                if (log) loggedChanges.unshift(log);
              }}
              onNotify={() => {}}
            />
            <VendorReleaseControlsHub
              user={vendorUser}
              vendorRole="vendor_super_admin"
              lang="hinglish"
              canManageReleases={true}
              organisations={orgs}
              planCatalog={plans}
              platformConfig={DEFAULT_PLATFORM_CONFIG}
              vendorTickets={[reqTicket]}
              changeLogs={loggedChanges}
              onUpdateTenant={async (o) => { updatedOrgs.push(o); }}
              onSavePlatformConfig={async () => {}}
              onSaveVendorTicket={async (tk) => { updatedTickets.push(tk); }}
              onRecordChangeLog={(lg) => { loggedChanges.unshift(lg); }}
              onNotify={() => {}}
            />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="vendor-plan-designer-pro"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="vendor-release-controls-hub"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    act(() => {
      (container.querySelector('[data-testid="filter-outdated-versions-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="health-org-row-t-alpha"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="health-org-row-t-beta"]')).toBeNull();

    act(() => {
      (container.querySelector('[data-testid="preview-as-customer-btn-t-alpha"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="support-preview-consent-modal"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="release-hub-tab-REQUESTS"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="module-request-row-vtkt-mod-01"]')).not.toBeNull();
    await act(async () => {
      (container.querySelector('[data-testid="approve-req-btn-vtkt-mod-01"]') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(updatedTickets[0]?.approvalStatus).toBe('APPROVED');
    expect(updatedOrgs.some((o) => o.tenantId === 't-beta' && o.featureOverrides?.CLAIMS_MANAGEMENT === true)).toBe(true);
    expect(loggedChanges.some((c) => c.targetType === 'MODULE_REQUEST' && c.newValue === 'APPROVED')).toBe(true);

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /vendor_change_logs/{logId}');
    expect(rulesSrc).toContain('VOICE_SEARCH');
    expect(rulesSrc).toContain('FIELD_FORCE');
    expect(rulesSrc).toContain('CLAIMS_MANAGEMENT');
  });
});
