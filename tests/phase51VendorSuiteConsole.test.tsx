import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildDefaultPlanCatalog,
  bumpPlanVersionOnEdit,
  cloneCustomPlan,
  DEFAULT_ADDON_PACKS,
  DEMO_VENDOR_CHANGE_LOGS,
  resolveCustomerEffectivePrice
} from '../src/lib/vendorUpgradeEngine';
import {
  applyInstantKillSwitch,
  applyProductReleaseChannel,
  applySuiteSwitchWithDates,
  approveCustomerModuleRequest,
  buildEffectiveAccessPreview,
  buildSuiteSubscriptionInvoice,
  canVendorPerformSuiteAction,
  computeCustomerProductHealth,
  computeSuiteUpsellOpportunities,
  declineCustomerModuleRequest,
  evaluateSuiteQuotas,
  getCatalogueSummaryStats,
  grantOneTapCrossProductTrial,
  SUITE_QUOTA_DEFS
} from '../src/lib/vendorSuiteEngine';
import { computeEntitlementsFromLegacyTenant } from '../src/lib/entitlementsEngine';
import { DEFAULT_PLATFORM_CONFIG } from '../src/lib/ownerConsoleEngine';
import { VendorSuiteCataloguePanel } from '../src/components/VendorSuiteCataloguePanel';
import { VendorSuiteControlsPanel } from '../src/components/VendorSuiteControlsPanel';
import { VendorPlanDesignerPro } from '../src/components/VendorPlanDesignerPro';
import { VendorDocumentPreviewModal } from '../src/components/VendorDocumentPreviewModal';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  TenantOrganisation,
  UserProfile,
  VendorChangeLog,
  VendorSupportTicket
} from '../src/types/domain';

function makeVendorUser(): UserProfile {
  return {
    uid: 'vendor-super-51',
    email: 'founder@distributionflow.in',
    displayName: 'Suite Founder',
    role: 'distributor_owner',
    tenantId: 'vendor-parent-org',
    branchIds: [],
    territoryIds: [],
    active: true
  };
}

function makeSuiteOrgs(): TenantOrganisation[] {
  const distOrgBase: TenantOrganisation = {
    tenantId: 't-dist-51',
    companyName: 'Kaveri FMCG Distributors',
    gstin: '29AABCK1111R1Z5',
    stateCode: '29',
    ownerEmail: 'kaveri@dist.in',
    planId: 'GROWTH',
    status: 'ACTIVE',
    licenseExpiresAt: '2027-06-30',
    activeUsersCount: 6,
    warehousesCount: 2,
    monthlyInvoicesCount: 420,
    createdAt: '2026-10-01',
    customerType: 'DISTRIBUTOR',
    appVersion: '51.0.0-vendor-suite-console',
    lastSyncAt: '2026-12-19T09:30:00+05:30',
    lockedPlanVersion: 1,
    lockedMonthlyPriceINR: 3499
  };

  const retailOrgBase: TenantOrganisation = {
    tenantId: 't-retail-51',
    companyName: 'Annapurna Supermart',
    gstin: '29AABCA2222R1Z3',
    stateCode: '29',
    ownerEmail: 'anna@retail.in',
    planId: 'STARTER',
    customPlanId: 'RF_SMALL',
    status: 'ACTIVE',
    licenseExpiresAt: '2027-06-30',
    activeUsersCount: 4,
    warehousesCount: 1,
    monthlyInvoicesCount: 950,
    createdAt: '2026-11-01',
    customerType: 'RETAILER',
    appVersion: '50.0.2-suite-foundation',
    lastSyncAt: '2026-12-19T08:45:00+05:30',
    suiteUsage: {
      retailBillsThisMonth: 1850,
      scannedPurchaseBillsThisMonth: 85,
      bankStatementImportsThisMonth: 3,
      unsyncedBillsCount: 2,
      outletsUsed: 1,
      tillsUsed: 2,
      retailUsersUsed: 4,
      deliveryBoysUsed: 1,
      savedOffersUsed: 12,
      loyaltyCustomersUsed: 420,
      tillVersions: [
        { tillId: 'till-1', label: 'Counter 1', appVersion: '51.0.0', lastSyncAt: '2026-12-19T09:00:00+05:30', unsyncedBills: 0 },
        { tillId: 'till-2', label: 'Counter 2', appVersion: '50.0.2', lastSyncAt: '2026-12-19T08:15:00+05:30', unsyncedBills: 2 }
      ]
    }
  };

  return [
    { ...distOrgBase, entitlements: computeEntitlementsFromLegacyTenant(distOrgBase, undefined, '2026-12-19') },
    { ...retailOrgBase, entitlements: computeEntitlementsFromLegacyTenant(retailOrgBase, undefined, '2026-12-19') }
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

describe('Phase 51: Suite Vendor Console Upgrade (Catalogue, Seeded RetailFlow & Bundle Plans, 9 New Quotas, Switch Tree, Effective Preview, Requests, Upsell, Usage/Health, Role Limits & Product-Line Billing)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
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

  it('seeds RetailFlow Micro/Small/Standard/Chain, Combined Bundles & Extra Outlets/Tills/Scan Add-On Packs with plan versioning & grandfathering + 9 Unlimited/Zero quotas', () => {
    const stats = getCatalogueSummaryStats();
    expect(stats.productCount).toBe(2);
    expect(stats.moduleCount).toBe(33);
    expect(stats.featureCount).toBeGreaterThanOrEqual(33);

    const catalog = buildDefaultPlanCatalog();
    const ids = catalog.map((p) => p.planId);
    for (const needed of [
      'TRIAL', 'STARTER', 'GROWTH', 'ENTERPRISE',
      'RF_MICRO', 'RF_SMALL', 'RF_STANDARD', 'RF_CHAIN',
      'SUITE_GROWTH_BUNDLE', 'SUITE_ENTERPRISE_BUNDLE'
    ]) {
      expect(ids).toContain(needed);
    }

    const addonIds = DEFAULT_ADDON_PACKS.map((a) => a.id);
    expect(addonIds).toContain('addon-extra-outlets');
    expect(addonIds).toContain('addon-extra-tills');
    expect(addonIds).toContain('addon-scan-pack');

    const rfMicro = catalog.find((p) => p.planId === 'RF_MICRO')!;
    const cloned = cloneCustomPlan(rfMicro, 'RF_KIRANA_SPECIAL', 'RetailFlow Kirana Special', 'Founder');
    expect(cloned.planId).toBe('RF_KIRANA_SPECIAL');
    expect(cloned.planVersion).toBe(1);

    const growthV2 = bumpPlanVersionOnEdit(catalog.find((p) => p.planId === 'GROWTH')!, { monthlyPriceINR: 3999 }, 'Founder');
    expect(growthV2.planVersion).toBe(2);
    const orgs = makeSuiteOrgs();
    const effPrice = resolveCustomerEffectivePrice(orgs[0], [growthV2]);
    expect(effPrice.monthlyINR).toBe(3499);
    expect(effPrice.isGrandfathered).toBe(true);

    expect(SUITE_QUOTA_DEFS).toHaveLength(9);
    const evaluatedSmall = evaluateSuiteQuotas(orgs[1], 'en', catalog);
    expect(evaluatedSmall).toHaveLength(9);
    expect(evaluatedSmall.find((q) => q.key === 'maxRetailBillsPerMonth')?.status).toBe('WARN_80');
    expect(evaluatedSmall.find((q) => q.key === 'maxTills')?.status).toBe('LIMIT_100');

    const chainOrg = { ...orgs[1], customPlanId: 'RF_CHAIN', entitlements: undefined };
    const evaluatedChain = evaluateSuiteQuotas(chainOrg, 'en', catalog);
    expect(evaluatedChain.find((q) => q.key === 'maxRetailBillsPerMonth')?.status).toBe('UNLIMITED');
    expect(evaluatedChain.find((q) => q.key === 'maxScannedPurchaseBillsPerMonth')?.status).toBe('UNLIMITED');

    const microOrg = { ...orgs[1], customPlanId: 'RF_MICRO', entitlements: undefined };
    const evaluatedMicro = evaluateSuiteQuotas(microOrg, 'en', catalog);
    expect(evaluatedMicro.find((q) => q.key === 'maxDeliveryBoys')?.status).toBe('OFF');
    expect(evaluatedMicro.find((q) => q.key === 'maxDeliveryBoys')?.allowed).toBe(false);
  });

  it('enforces per-customer switch tree (dependency checks, start/expiry dates, mandatory reason, kill switch, per-product release channels) & vendor role limits', () => {
    const [distOrg, retailOrg] = makeSuiteOrgs();

    expect(canVendorPerformSuiteAction('vendor_support', 'EDIT_PLANS_AND_PRICES').allowed).toBe(false);
    expect(canVendorPerformSuiteAction('vendor_support', 'KILL_SWITCH_MODULE').allowed).toBe(false);
    expect(canVendorPerformSuiteAction('vendor_support', 'GRANT_SHORT_TRIAL', 14).allowed).toBe(true);
    expect(canVendorPerformSuiteAction('vendor_support', 'GRANT_SHORT_TRIAL', 30).allowed).toBe(false);
    expect(canVendorPerformSuiteAction('vendor_finance', 'MANAGE_BILLING_INVOICES').allowed).toBe(true);
    expect(canVendorPerformSuiteAction('vendor_finance', 'TOGGLE_CUSTOMER_MODULES').allowed).toBe(false);

    const shortReasonRes = applySuiteSwitchWithDates({
      org: distOrg,
      flag: 'PRODUCT_RETAILFLOW',
      enabled: true,
      reason: 'ok',
      actorUid: 'v1',
      actorName: 'Founder',
      actorRole: 'vendor_super_admin'
    });
    expect(shortReasonRes.ok).toBe(false);

    const missingPrereqRes = applySuiteSwitchWithDates({
      org: distOrg,
      flag: 'RETAIL_BANK_RECON',
      enabled: true,
      reason: 'Enable bank recon directly',
      actorUid: 'v1',
      actorName: 'Founder',
      actorRole: 'vendor_super_admin'
    });
    expect(missingPrereqRes.ok).toBe(false);

    const trialRes = applySuiteSwitchWithDates({
      org: distOrg,
      flag: 'PRODUCT_RETAILFLOW',
      enabled: true,
      startDate: '2026-12-19',
      expiryDate: '2027-01-31',
      reason: 'Trial RetailFlow until 31 Jan',
      actorUid: 'v1',
      actorName: 'Founder',
      actorRole: 'vendor_super_admin',
      asOfDate: '2026-12-19'
    });
    expect(trialRes.ok).toBe(true);
    if (trialRes.ok) {
      expect(trialRes.updatedOrg.featureOverrideStarts?.PRODUCT_RETAILFLOW).toBe('2026-12-19');
      expect(trialRes.updatedOrg.featureOverrideExpiries?.PRODUCT_RETAILFLOW).toBe('2027-01-31');
      expect(trialRes.updatedOrg.entitlements?.products.PRODUCT_RETAILFLOW).toBe(true);
      expect(trialRes.changeLog.targetType).toBe('TRIAL_GRANT');
    }

    const killRes = applyInstantKillSwitch({
      org: retailOrg,
      moduleId: 'RETAIL_CORE_BILLING',
      reason: 'Emergency billing patch rollback',
      actorUid: 'v1',
      actorName: 'Founder',
      actorRole: 'vendor_super_admin'
    });
    expect(killRes.ok).toBe(true);
    if (killRes.ok) {
      expect(killRes.updatedOrg.entitlements?.modules.RETAIL_CORE_BILLING).toBe(false);
      expect(killRes.cascadedOff).toContain('RETAIL_PAYMENTS_KHATA');
    }

    const chRes = applyProductReleaseChannel({
      org: retailOrg,
      productId: 'RETAILFLOW',
      channel: 'EARLY_ACCESS',
      reason: 'Pilot shop for RetailFlow Early Access',
      actorUid: 'v1',
      actorName: 'Founder',
      actorRole: 'vendor_commercial'
    });
    expect(chRes.ok).toBe(true);
    if (chRes.ok) {
      expect(chRes.updatedOrg.productReleaseChannels?.RETAILFLOW).toBe('EARLY_ACCESS');
    }
  });

  it('builds Effective Access Preview (Phone & Tablet), Upsell opportunities + 1-tap trial, Requests Approve/Decline, Usage/Health per till & Product-Line Subscription Invoices', () => {
    const orgs = makeSuiteOrgs();
    const [distOrg] = orgs;

    const phonePreview = buildEffectiveAccessPreview({
      org: distOrg,
      role: 'distributor_owner',
      viewport: 'PHONE',
      lang: 'en',
      planCatalog: buildDefaultPlanCatalog()
    });
    expect(phonePreview.enabledProducts).toEqual(['DISTRIBUTIONFLOW']);
    expect(phonePreview.lockedProducts).toEqual(['RETAILFLOW']);
    expect(phonePreview.blockedTabs.some((t) => t.id === 'retail')).toBe(true);

    const opps = computeSuiteUpsellOpportunities(orgs);
    expect(opps).toHaveLength(2);
    expect(opps.find((o) => o.tenantId === 't-dist-51')?.targetProduct).toBe('RETAILFLOW');
    expect(opps.find((o) => o.tenantId === 't-retail-51')?.targetProduct).toBe('DISTRIBUTIONFLOW');

    const granted = grantOneTapCrossProductTrial({
      org: distOrg,
      targetProduct: 'RETAILFLOW',
      trialDays: 14,
      actorUid: 'v-sup',
      actorName: 'Support Agent',
      actorRole: 'vendor_support',
      asOfDate: '2026-12-19'
    });
    expect(granted.ok).toBe(true);
    if (granted.ok) {
      expect(granted.expiryDate).toBe('2027-01-02');
      expect(granted.updatedOrg.entitlements?.products.PRODUCT_RETAILFLOW).toBe(true);
      expect(granted.updatedOrg.entitlements?.modules.RETAIL_CORE_BILLING).toBe(true);
      expect(granted.changeLog.targetType).toBe('UPSELL_TRIAL');
    }

    const reqTicket: VendorSupportTicket = {
      id: 'vtkt-rf-1',
      ticketNumber: 'SUP/26-27/501',
      tenantId: 't-dist-51',
      companyName: distOrg.companyName,
      reporterName: 'Kaveri Owner',
      category: 'LICENSE_QUOTA',
      priority: 'HIGH',
      status: 'OPEN',
      subject: 'Enable locked module: RetailFlow (PRODUCT_RETAILFLOW)',
      assignedTo: 'Support Desk',
      requestType: 'MODULE_ENABLE_REQUEST',
      requestedFeature: 'PRODUCT_RETAILFLOW',
      requestedModuleTitle: 'RetailFlow',
      approvalStatus: 'PENDING',
      createdAt: '2026-12-19T09:00:00+05:30',
      updatedAt: '2026-12-19T09:00:00+05:30'
    };
    const approved = approveCustomerModuleRequest({
      org: distOrg,
      ticket: reqTicket,
      expiryDate: '2027-01-02',
      replyNote: 'Activated 14-day RetailFlow trial for your shop',
      actorUid: 'v-sup',
      actorName: 'Support Agent',
      actorRole: 'vendor_support',
      asOfDate: '2026-12-19'
    });
    expect(approved.ok).toBe(true);
    if (approved.ok) {
      expect(approved.updatedTicket.approvalStatus).toBe('APPROVED');
      expect(approved.updatedOrg.entitlements?.products.PRODUCT_RETAILFLOW).toBe(true);
    }

    const declined = declineCustomerModuleRequest({
      ticket: reqTicket,
      replyNote: 'Please upgrade to Growth Bundle for multi-outlet support.',
      actorUid: 'v-comm',
      actorName: 'Commercial Head',
      actorRole: 'vendor_commercial'
    });
    expect(declined.ok).toBe(true);
    if (declined.ok) {
      expect(declined.updatedTicket.approvalStatus).toBe('DECLINED');
    }

    const health = computeCustomerProductHealth(orgs, 'en', buildDefaultPlanCatalog());
    const retailHealth = health.find((h) => h.tenantId === 't-retail-51')!;
    expect(retailHealth.retailBillsThisMonth).toBe(1850);
    expect(retailHealth.scansUsedThisMonth).toBe(85);
    expect(retailHealth.unsyncedBillsCount).toBe(2);
    expect(retailHealth.tillVersions).toHaveLength(2);
    expect(retailHealth.healthStatus).toBe('CRITICAL');

    const subInv = buildSuiteSubscriptionInvoice({
      invoiceNumber: 'DF-SUB/0501',
      tenantId: 't-dist-51',
      companyName: distOrg.companyName,
      planId: 'GROWTH',
      billingCycleDays: 365,
      paymentMode: 'UPI',
      referenceNo: 'UTR-51001',
      productLines: [
        { productId: 'DISTRIBUTIONFLOW', label: 'DistributionFlow Growth (Annual)', quantity: 1, unitPriceINR: 34990, lineTotalINR: 34990 },
        { productId: 'RETAILFLOW', label: 'RetailFlow Standard Add-On (Annual)', quantity: 1, unitPriceINR: 10000, lineTotalINR: 10000 }
      ]
    });
    expect(subInv.baseAmountINR).toBe(44990);
    expect(subInv.gstAmountINR).toBe(8098.2);
    expect(subInv.totalAmountINR).toBe(53088.2);
    expect(subInv.productLines).toHaveLength(2);
  });

  it('renders Product Catalogue, Suite Controls Hub, Plan Designer Suite Quotas & Product-Line Invoice Preview in Devanagari Hinglish at 375/390/768px (zero Roman Hindi)', () => {
    const vendorUser = makeVendorUser();
    const orgs = makeSuiteOrgs();
    const catalog = buildDefaultPlanCatalog();
    const logs: VendorChangeLog[] = [...DEMO_VENDOR_CHANGE_LOGS];
    const subInv = buildSuiteSubscriptionInvoice({
      invoiceNumber: 'DF-SUB/0502',
      tenantId: 't-dist-51',
      companyName: orgs[0].companyName,
      planId: 'GROWTH',
      billingCycleDays: 365,
      paymentMode: 'UPI',
      referenceNo: 'UTR-51002',
      productLines: [
        { productId: 'DISTRIBUTIONFLOW', label: 'DistributionFlow Growth', quantity: 1, unitPriceINR: 34990, lineTotalINR: 34990 },
        { productId: 'RETAILFLOW', label: 'RetailFlow Small', quantity: 1, unitPriceINR: 9990, lineTotalINR: 9990 }
      ]
    });

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <VendorSuiteCataloguePanel lang="hinglish" />
            <VendorSuiteControlsPanel
              user={vendorUser}
              vendorRole="vendor_super_admin"
              lang="hinglish"
              organisations={orgs}
              planCatalog={catalog}
              vendorTickets={[]}
              changeLogs={logs}
              onUpdateTenant={async () => {}}
              onSaveVendorTicket={async () => {}}
              onRecordChangeLog={() => {}}
              onNotify={() => {}}
            />
            <VendorPlanDesignerPro
              user={vendorUser}
              vendorRole="vendor_super_admin"
              lang="hinglish"
              canEdit={true}
              plans={catalog}
              addons={DEFAULT_ADDON_PACKS}
              onSaveCatalog={() => {}}
              onNotify={() => {}}
            />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="vendor-suite-catalogue-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="vendor-suite-controls-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="effective-access-preview-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="plan-designer-suite-section"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    act(() => {
      (container.querySelector('[data-testid="preview-viewport-TABLET"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="preview-device-frame"]')?.textContent).toContain('TABLET');

    act(() => {
      root.render(
        <VendorDocumentPreviewModal
          doc={{ kind: 'saas_invoice', invoice: subInv }}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          onClose={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="sub-inv-product-line-0"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sub-inv-product-line-1"]')).not.toBeNull();

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain("'UPSELL_TRIAL'");
    expect(rulesSrc).toContain("'TRIAL_GRANT'");
    expect(rulesSrc).toContain('productLines');
  });
});
