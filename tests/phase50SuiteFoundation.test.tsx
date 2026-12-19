import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  ALL_SUITE_MODULE_IDS,
  CUSTOMER_TYPE_LABELS,
  DISTRIBUTION_MODULE_IDS,
  getMasterSwitchForProduct,
  getProductForModule,
  getSuiteSwitchLabel,
  getTransitivePrerequisites,
  MODULE_CATALOG_BY_ID,
  PRODUCT_CATALOGUE,
  PRODUCT_MASTER_SWITCHES,
  RETAIL_MODULE_IDS
} from '../src/lib/productCatalogue';
import {
  buildEntitlementsForLicenseKey,
  buildEntitlementsMigrationPlan,
  canEnableModuleWithPrerequisites,
  computeEntitlementsFromLegacyTenant,
  getEnabledProductsForTenant,
  getPartyKind,
  isFlagEntitled,
  normalizeEntitlementsInvariants,
  resolveProductCardStatuses,
  rollbackTenantEntitlements,
  skuSupportsChannel,
  toggleSwitchInEntitlements
} from '../src/lib/entitlementsEngine';
import { buildEntitledNavigationGroups, buildSevenGroupMoreMenu } from '../src/lib/appNavigationBuilder';
import { hasEffectiveFeature } from '../src/lib/ownerConsoleEngine';
import { TAB_FEATURE_REQUIREMENT } from '../src/lib/rbac';
import { APP_VERSION_INFO, buildPrivacySafeDiagnostics } from '../src/lib/appVersion';
import { SuiteHomePanel } from '../src/components/SuiteHomePanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { LockedModuleGate } from '../src/components/LockedModuleGate';
import { AppTopHeader } from '../src/components/AppTopHeader';
import { ReportsHubPanel } from '../src/components/reports/ReportsHubPanel';
import { buildDemoPracticeUser, buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  CustomerType,
  SaasFeatureFlag,
  SubscriptionPlanId,
  SuiteModuleId,
  TenantOrganisation
} from '../src/types/domain';
import type { AppTabId } from '../src/lib/helpIndex';
import type { ReportDataset } from '../src/lib/reports/reportTypes';

function makeTenant(overrides: Partial<TenantOrganisation> = {}): TenantOrganisation {
  return {
    tenantId: 't-suite-50',
    companyName: 'Apex Suite Enterprises',
    gstin: '29AABCA1234R1Z5',
    stateCode: '29',
    ownerEmail: 'owner@apexsuite.in',
    planId: 'GROWTH',
    status: 'ACTIVE',
    trialEndsAt: '2026-12-31',
    licenseExpiresAt: '2027-06-30',
    activeUsersCount: 3,
    warehousesCount: 1,
    monthlyInvoicesCount: 40,
    createdAt: '2026-12-01',
    customerType: 'DISTRIBUTOR',
    ...overrides
  };
}

/**
 * Pure mirror of firestore.rules `isFeatureEnabled(tenantId, flag)` for deterministic
 * cross-layer contract verification across every combination of plan, product, module & override.
 */
function simulateFirestoreRuleFeatureCheck(org: TenantOrganisation, flag: SaasFeatureFlag): boolean {
  const ent = org.entitlements;
  const isRetail = flag.startsWith('RETAIL_');
  const prodSwitch = isRetail ? 'PRODUCT_RETAILFLOW' : 'PRODUCT_DISTRIBUTIONFLOW';

  const prodEnabled = (sw: 'PRODUCT_DISTRIBUTIONFLOW' | 'PRODUCT_RETAILFLOW'): boolean => {
    if (ent && ent.schemaVersion === 1) {
      return Boolean(ent.products && ent.products[sw] === true);
    }
    const ov = org.featureOverrides?.[sw];
    if (typeof ov === 'boolean') return ov;
    return sw === 'PRODUCT_DISTRIBUTIONFLOW';
  };

  if (flag === 'PRODUCT_DISTRIBUTIONFLOW' || flag === 'PRODUCT_RETAILFLOW') {
    return prodEnabled(flag);
  }
  if (!prodEnabled(prodSwitch)) return false;
  if (ent && ent.schemaVersion === 1) {
    return Boolean(ent.modules && ent.modules[flag] === true);
  }
  const ov = org.featureOverrides?.[flag];
  if (typeof ov === 'boolean') return ov;
  return !isRetail;
}

describe('Phase 50: Multi-Product Suite Foundation (Product Catalogue, Resolved Entitlements, Zero-Hardcoded Rules, Suite Home, Customer Types, Shared Core & Contract Suite)', () => {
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

  it('defines a single Product Catalogue with DistributionFlow (20 switches), RetailFlow (13 switches), master switches, prerequisites & Devanagari Hinglish labels', () => {
    expect(PRODUCT_CATALOGUE).toHaveLength(2);
    expect(PRODUCT_MASTER_SWITCHES).toEqual(['PRODUCT_DISTRIBUTIONFLOW', 'PRODUCT_RETAILFLOW']);
    expect(DISTRIBUTION_MODULE_IDS).toHaveLength(20);
    expect(RETAIL_MODULE_IDS).toHaveLength(13);
    expect(ALL_SUITE_MODULE_IDS).toHaveLength(33);

    // Every product and module has English + pure Devanagari Hinglish labels (zero Roman Hindi!)
    for (const prod of PRODUCT_CATALOGUE) {
      expect(hasDevanagariScript(prod.nameHinglish)).toBe(true);
      expect(hasRomanHindiWords(prod.nameHinglish)).toBe(false);
      expect(hasDevanagariScript(prod.taglineHinglish)).toBe(true);
      expect(hasRomanHindiWords(prod.taglineHinglish)).toBe(false);
      for (const mod of prod.modules) {
        expect(hasDevanagariScript(mod.labelHinglish)).toBe(true);
        expect(hasRomanHindiWords(mod.labelHinglish)).toBe(false);
        expect(hasDevanagariScript(mod.descriptionHinglish)).toBe(true);
        expect(hasRomanHindiWords(mod.descriptionHinglish)).toBe(false);
        expect(mod.features.length).toBeGreaterThanOrEqual(1);
        expect(getSuiteSwitchLabel(mod.id, 'en')).toBe(mod.labelEn);
        // No module can list a prerequisite from a different product or itself
        for (const p of mod.prerequisites) {
          expect(p).not.toBe(mod.id);
          expect(getProductForModule(p)).toBe(mod.productId);
        }
      }
    }

    // Transitive prerequisite check: RETAIL_BANK_RECON -> RETAIL_DAY_CLOSE -> RETAIL_PAYMENTS_KHATA -> RETAIL_CORE_BILLING
    const bankPrereqs = getTransitivePrerequisites('RETAIL_BANK_RECON');
    expect(bankPrereqs).toContain('RETAIL_DAY_CLOSE');
    expect(bankPrereqs).toContain('RETAIL_PAYMENTS_KHATA');
    expect(bankPrereqs).toContain('RETAIL_CORE_BILLING');

    // Customer type labels cover all 3 types cleanly
    expect(Object.keys(CUSTOMER_TYPE_LABELS)).toEqual(['DISTRIBUTOR', 'RETAILER', 'BOTH']);
  });

  it('enforces product-off disables all child modules, blocks enabling modules without prerequisites, and cascades OFF to dependents', () => {
    const baseOrg = makeTenant({ customerType: 'BOTH' });
    const ent = computeEntitlementsFromLegacyTenant(baseOrg, undefined, '2026-12-19');

    // 1. Turning PRODUCT_RETAILFLOW OFF disables ALL 13 RetailFlow modules automatically
    const offRes = toggleSwitchInEntitlements(ent, 'PRODUCT_RETAILFLOW', false);
    expect(offRes.ok).toBe(true);
    if (offRes.ok) {
      expect(offRes.entitlements.products.PRODUCT_RETAILFLOW).toBe(false);
      for (const rm of RETAIL_MODULE_IDS) {
        expect(offRes.entitlements.modules[rm]).toBe(false);
      }
      // Attempting to turn on RETAIL_CORE_BILLING while PRODUCT_RETAILFLOW is OFF -> BLOCKED!
      const blockedProd = canEnableModuleWithPrerequisites(offRes.entitlements, 'RETAIL_CORE_BILLING', 'hinglish');
      expect(blockedProd.ok).toBe(false);
      expect(blockedProd.missingProductSwitch).toBe('PRODUCT_RETAILFLOW');
    }

    // 2. Turning RETAIL_CORE_BILLING OFF cascades OFF to RETAIL_PAYMENTS_KHATA, RETAIL_DAY_CLOSE, RETAIL_BANK_RECON, etc.
    const coreOff = toggleSwitchInEntitlements(ent, 'RETAIL_CORE_BILLING', false);
    expect(coreOff.ok).toBe(true);
    if (coreOff.ok) {
      expect(coreOff.entitlements.modules.RETAIL_CORE_BILLING).toBe(false);
      expect(coreOff.entitlements.modules.RETAIL_PAYMENTS_KHATA).toBe(false);
      expect(coreOff.entitlements.modules.RETAIL_DAY_CLOSE).toBe(false);
      expect(coreOff.entitlements.modules.RETAIL_BANK_RECON).toBe(false);

      // Trying to turn on RETAIL_BANK_RECON while prerequisites are OFF -> BLOCKED!
      const tryEnableBank = toggleSwitchInEntitlements(coreOff.entitlements, 'RETAIL_BANK_RECON', true);
      expect(tryEnableBank.ok).toBe(false);
    }

    // 3. Even if a raw corrupt map has a module ON with its product OFF, normalizeEntitlementsInvariants forces it OFF!
    const normalized = normalizeEntitlementsInvariants({
      ...ent,
      products: { PRODUCT_DISTRIBUTIONFLOW: false, PRODUCT_RETAILFLOW: false },
      modules: { ...ent.modules, GST_BILLING: true, RETAIL_CORE_BILLING: true }
    });
    expect(normalized.modules.GST_BILLING).toBe(false);
    expect(normalized.modules.RETAIL_CORE_BILLING).toBe(false);
  });

  it('CONTRACT TEST: every combination of plan, customerType, product, module & override agrees 100% across screens, navigation, direct links & firestore.rules', () => {
    const owner = buildDemoPracticeUser('distributor_owner');
    const plans: SubscriptionPlanId[] = ['TRIAL', 'STARTER', 'GROWTH', 'ENTERPRISE'];
    const customerTypes: CustomerType[] = ['DISTRIBUTOR', 'RETAILER', 'BOTH'];
    const overrideVariants: Array<Partial<Record<SaasFeatureFlag, boolean>>> = [
      {},
      { PRODUCT_DISTRIBUTIONFLOW: false },
      { PRODUCT_RETAILFLOW: false },
      { GST_BILLING: false, FEFO_INVENTORY: false, SFA_MOBILE: false },
      { REPORTS_HUB: false, STOCK_AUDIT: false, DELIVERY_POD: false },
      { RETAIL_CORE_BILLING: false, RETAIL_BANK_RECON: true }
    ];

    const gatedTabs = Object.entries(TAB_FEATURE_REQUIREMENT) as Array<[AppTabId, SaasFeatureFlag]>;
    let combinationsChecked = 0;

    for (const planId of plans) {
      for (const customerType of customerTypes) {
        for (const featureOverrides of overrideVariants) {
          const rawOrg = makeTenant({ planId, customerType, featureOverrides });
          const resolvedEnt = computeEntitlementsFromLegacyTenant(rawOrg, undefined, '2026-12-19');
          const migratedOrg: TenantOrganisation = { ...rawOrg, entitlements: resolvedEnt };

          // 1. Verify EVERY single one of the 35 flags agrees between hasEffectiveFeature, isFlagEntitled & Firestore Rules!
          for (const flag of [...PRODUCT_MASTER_SWITCHES, ...ALL_SUITE_MODULE_IDS] as SaasFeatureFlag[]) {
            const clientEngine = isFlagEntitled(migratedOrg, flag, '2026-12-19');
            const ownerEngine = hasEffectiveFeature(migratedOrg, flag, '2026-12-19');
            const rulesDecision = simulateFirestoreRuleFeatureCheck(migratedOrg, flag);
            expect(ownerEngine).toBe(clientEngine);
            expect(rulesDecision).toBe(clientEngine);

            // Invariant: if module is enabled, its parent product & ALL prerequisites MUST also be enabled!
            if (clientEngine && flag !== 'PRODUCT_DISTRIBUTIONFLOW' && flag !== 'PRODUCT_RETAILFLOW') {
              const prodSw = getMasterSwitchForProduct(getProductForModule(flag as SuiteModuleId));
              expect(isFlagEntitled(migratedOrg, prodSw, '2026-12-19')).toBe(true);
              for (const prereq of MODULE_CATALOG_BY_ID[flag as SuiteModuleId].prerequisites) {
                expect(isFlagEntitled(migratedOrg, prereq, '2026-12-19')).toBe(true);
              }
            }
          }

          // 2. Verify Navigation (`buildEntitledNavigationGroups` + `buildSevenGroupMoreMenu`) & Direct-Link Locking agree 100%!
          const nav = buildEntitledNavigationGroups({
            user: owner,
            lang: 'en',
            isSuperAdmin: false,
            currentTenantOrg: migratedOrg
          });
          const more = buildSevenGroupMoreMenu({
            user: owner,
            lang: 'en',
            isSuperAdmin: false,
            currentTenantOrg: migratedOrg,
            businessProfile: { profile: 'MULTI_BRANCH', showEverything: true, chosenByUser: true }
          });
          expect(more.moreMenuGroups.length).toBeGreaterThan(0);

          for (const [tabId, reqFlag] of gatedTabs) {
            const expectedAllowed = isFlagEntitled(migratedOrg, reqFlag, '2026-12-19');
            const directLinkLocked = Boolean(nav.lockedTabsMap[tabId]);
            expect(!directLinkLocked).toBe(expectedAllowed);
          }

          combinationsChecked += 1;
        }
      }
    }

    expect(combinationsChecked).toBe(plans.length * customerTypes.length * overrideVariants.length);

    // Verify firestore.rules has REMOVED hardcoded planHasDefaultFeature & reads ONLY tenant.entitlements!
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).not.toContain('planHasDefaultFeature');
    expect(rulesSrc).toContain('function hasResolvedEntitlements(tenantId)');
    expect(rulesSrc).toContain('function isProductEnabled(tenantId, prodSwitch)');
    expect(rulesSrc).toContain('function validLicenseEntitlementsCopy(');
    expect(rulesSrc).toContain('match /retail_bills/{billId}');
    expect(rulesSrc).toContain('match /retail_distributor_links/{linkId}');
  });

  it('migrates legacy tenants cleanly to entitlements, supports 1-step rollback, and embeds exact entitlements into license keys', () => {
    const legacyStarter = makeTenant({ tenantId: 't-leg-1', planId: 'STARTER', featureOverrides: { SAP_ADAPTER: true } });
    const legacyTrial = makeTenant({ tenantId: 't-leg-2', planId: 'TRIAL', customerType: 'RETAILER' });

    const migration = buildEntitlementsMigrationPlan([legacyStarter, legacyTrial], undefined, '2026-12-19');
    expect(migration.newlyMigratedCount).toBe(2);
    expect(migration.alreadyMigratedCount).toBe(0);
    expect(migration.migratedTenants[0].entitlements?.modules.SAP_ADAPTER).toBe(true);
    expect(migration.migratedTenants[0].entitlements?.products.PRODUCT_DISTRIBUTIONFLOW).toBe(true);
    expect(migration.migratedTenants[1].entitlements?.products.PRODUCT_RETAILFLOW).toBe(true);
    expect(migration.migratedTenants[1].entitlements?.products.PRODUCT_DISTRIBUTIONFLOW).toBe(false);

    // Rollback strips entitlements while preserving planId & featureOverrides!
    const rolledBack = rollbackTenantEntitlements(migration.migratedTenants[0]);
    expect(rolledBack.entitlements).toBeUndefined();
    expect(rolledBack.planId).toBe('STARTER');
    expect(isFlagEntitled(rolledBack, 'SAP_ADAPTER', '2026-12-19')).toBe(true);

    // License key entitlements builder enforces invariants & matches customerType
    const licEnt = buildEntitlementsForLicenseKey({
      planId: 'GROWTH',
      durationDays: 90,
      customerType: 'BOTH',
      asOfDate: '2026-12-19'
    });
    expect(licEnt.products.PRODUCT_DISTRIBUTIONFLOW).toBe(true);
    expect(licEnt.products.PRODUCT_RETAILFLOW).toBe(true);
    expect(licEnt.modules.RETAIL_CORE_BILLING).toBe(true);
    expect(licEnt.quotas.maxUsers).toBe(35);
  });

  it('renders SuiteHomePanel, Product Switcher, RetailFlowWorkspacePanel, Switch-Off Export, Reports Product Filter, Shared Core & Diagnostics', async () => {
    // 1. Single-product tenant sees only DistributionFlow enabled (RetailFlow LOCKED with Ask Vendor button)
    const distOnlyOrg = makeTenant({ customerType: 'DISTRIBUTOR', status: 'TRIAL', planId: 'TRIAL', trialEndsAt: '2026-12-29' });
    expect(getEnabledProductsForTenant(distOnlyOrg, '2026-12-19')).toEqual(['DISTRIBUTIONFLOW']);
    const statuses = resolveProductCardStatuses(distOnlyOrg, '2026-12-19');
    expect(statuses.find((s) => s.productId === 'DISTRIBUTIONFLOW')?.state).toBe('TRIAL');
    expect(statuses.find((s) => s.productId === 'DISTRIBUTIONFLOW')?.daysLeft).toBe(10);
    expect(statuses.find((s) => s.productId === 'RETAILFLOW')?.state).toBe('LOCKED');

    let requestedFeature: SaasFeatureFlag | null = null;
    let openedProduct: string | null = null;
    act(() => {
      root.render(
        <SuiteHomePanel
          lang="hinglish"
          companyName={distOnlyOrg.companyName}
          currentTenantOrg={distOnlyOrg}
          activeProduct="DISTRIBUTIONFLOW"
          onSelectProduct={(pid) => { openedProduct = pid; }}
          onAskVendorToEnable={(feat) => { requestedFeature = feat; }}
        />
      );
    });
    expect(container.querySelector('[data-testid="suite-home-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    await act(async () => {
      (container.querySelector('[data-testid="suite-product-ask-vendor-RETAILFLOW"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(requestedFeature).toBe('PRODUCT_RETAILFLOW');

    act(() => {
      (container.querySelector('[data-testid="suite-product-open-DISTRIBUTIONFLOW"]') as HTMLButtonElement).click();
    });
    expect(openedProduct).toBe('DISTRIBUTIONFLOW');

    // 2. Multi-product tenant gets Header Product Switcher & RetailFlowWorkspacePanel!
    const bothOrg = makeTenant({ customerType: 'BOTH' });
    const enabledBoth = getEnabledProductsForTenant(bothOrg, '2026-12-19');
    expect(enabledBoth).toEqual(['DISTRIBUTIONFLOW', 'RETAILFLOW']);

    let switchedTo: string | null = null;
    act(() => {
      root.render(
        <AppTopHeader
          user={buildDemoPracticeUser('distributor_owner')}
          lang="en"
          activeCompanyTitle="Apex Suite"
          stateCode="29"
          demoMode={true}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={true}
          syncStatus="DEMO_LOCAL"
          dailyReads={{ date: '2026-12-19', reads: 100, limit: 50000, percentUsed: 0.2, status: 'SAFE' }}
          alertsCount={0}
          profileMenuOpen={false}
          setProfileMenuOpen={() => {}}
          onOpenMobileMenu={() => {}}
          onOpenGlobalSearch={() => {}}
          onOpenAlerts={() => {}}
          onReturnToVendor={() => {}}
          onSwitchDemoRole={() => {}}
          onChangeLang={() => {}}
          onOpenHelp={() => {}}
          onRequestLogout={() => {}}
          activeProduct="DISTRIBUTIONFLOW"
          enabledProducts={enabledBoth}
          onSwitchProduct={(pid) => { switchedTo = pid; }}
          onOpenSuiteHome={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="header-product-switcher"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="header-switch-product-RETAILFLOW"]') as HTMLButtonElement).click();
    });
    expect(switchedTo).toBe('RETAILFLOW');

    // 3. RetailFlowWorkspacePanel renders all 13 modules & Export Data button
    let exportedData = false;
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Apex Suite"
          currentTenantOrg={bothOrg}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onExportData={() => { exportedData = true; }}
        />
      );
    });
    expect(container.querySelector('[data-testid="retail-module-card-RETAIL_CORE_BILLING"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-module-card-RETAIL_DISTRIBUTOR_LINK"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="retailflow-export-data-btn"]') as HTMLButtonElement).click();
    });
    expect(exportedData).toBe(true);

    // 4. LockedModuleGate exposes 1-tap Export Existing Data button (Switch-off: keep data, allow export!)
    let lockedExported = false;
    act(() => {
      root.render(
        <LockedModuleGate
          feature="SFA_MOBILE"
          moduleTitle="Field Sales"
          lang="hinglish"
          onAskVendorToEnable={() => {}}
          onExportExistingData={() => { lockedExported = true; }}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="locked-module-export-data-btn"]') as HTMLButtonElement).click();
    });
    expect(lockedExported).toBe(true);

    // 5. ReportsHubPanel renders Product Filter (All / DistributionFlow / RetailFlow)
    const det = buildDeterministicDemoDataset();
    const repDs: ReportDataset = {
      companySettings: det.companySettings,
      user: buildDemoPracticeUser('distributor_owner'),
      teamMembers: [buildDemoPracticeUser('distributor_owner')],
      principals: det.principals,
      retailers: det.retailers,
      products: det.products,
      batches: det.batches,
      schemes: det.schemes,
      purchaseOrders: det.purchaseOrders,
      purchaseInvoices: det.purchaseInvoices,
      salesOrders: det.salesOrders,
      invoices: det.invoices,
      creditNotes: [],
      payments: det.payments,
      beats: det.beats,
      attendance: det.attendance,
      visits: det.visits,
      targets: det.targets,
      deliveries: det.deliveries,
      claims: det.claims,
      exceptions: det.exceptions,
      dayCloses: det.dayCloses,
      stockMovements: [],
      stockAdjustments: det.stockAdjustments
    };
    act(() => {
      root.render(
        <ReportsHubPanel
          dataset={repDs}
          lang="en"
          companyName="Apex Suite"
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="reports-product-filter-bar"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="reports-product-filter-RETAILFLOW"]')).not.toBeNull();

    // 6. Shared Core helpers + Product & Version in Diagnostics
    expect(skuSupportsChannel({ channels: ['distribution', 'retail'] }, 'retail')).toBe(true);
    expect(skuSupportsChannel({}, 'distribution')).toBe(true);
    expect(skuSupportsChannel({}, 'retail')).toBe(false);
    expect(getPartyKind({ partyKind: 'consumer' })).toBe('consumer');
    expect(getPartyKind({})).toBe('retailer');

    const diag = buildPrivacySafeDiagnostics({
      activeProduct: 'RETAILFLOW',
      enabledProducts: ['DISTRIBUTIONFLOW', 'RETAILFLOW'],
      planId: 'GROWTH',
      planStatus: 'ACTIVE',
      enabledModules: ['GST_BILLING', 'RETAIL_CORE_BILLING'],
      lockedModules: ['SAP_ADAPTER'],
      offlineQueueSize: 0,
      isOnline: true,
      lang: 'en'
    });
    expect(diag).toContain('Active Product: RetailFlow');
    expect(diag).toContain('Enabled Products: DISTRIBUTIONFLOW, RETAILFLOW');
    expect(diag).toContain(`App Version: ${APP_VERSION_INFO.version}`);
  });
});
