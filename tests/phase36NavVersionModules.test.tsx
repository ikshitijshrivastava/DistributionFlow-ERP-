import React, { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  APP_VERSION_INFO,
  buildPrivacySafeDiagnostics,
  DEFAULT_WHATS_NEW,
  hasSeenWhatsNewForVersion,
  isVersionNewer,
  markWhatsNewSeen,
  resolveEffectiveWhatsNew
} from '../src/lib/appVersion';
import { buildCsvReport } from '../src/lib/principalBiEngine';
import { clearDraft, hasAnyUnsavedDraft, saveDraft } from '../src/lib/draftPersistenceEngine';
import { buildEntitledNavigationGroups } from '../src/lib/appNavigationBuilder';
import { evaluateTenantAccess } from '../src/lib/ownerConsoleEngine';
import { isReportLockedForTenant } from '../src/lib/reports/reportsEngine';
import { buildDemoPracticeUser, buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import { useAppHistoryNavigation } from '../src/hooks/useAppHistoryNavigation';
import { ScreenNavigationBar } from '../src/components/ScreenNavigationBar';
import { AppUpdateNoticeBar } from '../src/components/AppUpdateNoticeBar';
import { WhatsNewModal } from '../src/components/WhatsNewModal';
import { LockedModuleGate, QuotaWarningsBanner } from '../src/components/LockedModuleGate';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { AppSidebar } from '../src/components/AppSidebar';
import { ReportsHubPanel } from '../src/components/reports/ReportsHubPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { AppTabId } from '../src/lib/helpIndex';
import { SaasFeatureFlag, TenantOrganisation } from '../src/types/domain';
import { ReportDataset } from '../src/lib/reports/reportTypes';

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width
  });
  window.dispatchEvent(new Event('resize'));
}

function makeOrgWithOverrides(overrides: Partial<Record<SaasFeatureFlag, boolean>>): TenantOrganisation {
  return {
    tenantId: 'tenant-p36',
    companyName: 'Test FMCG Traders',
    gstin: '29AABCU9603R1ZM',
    stateCode: '29',
    ownerEmail: 'owner@test.in',
    planId: 'GROWTH',
    status: 'ACTIVE',
    activeUsersCount: 2,
    warehousesCount: 1,
    monthlyInvoicesCount: 10,
    featureOverrides: overrides,
    createdAt: '2026-12-01T00:00:00Z'
  };
}

function HistoryNavHarness({
  lockedTabs
}: {
  lockedTabs: Partial<Record<AppTabId, SaasFeatureFlag>>;
}) {
  const [activeTab, setActiveTab] = useState<AppTabId>('dashboard');
  const [dialogOpen, setDialogOpen] = useState(false);

  const nav = useAppHistoryNavigation({
    activeTab,
    homeTab: 'dashboard',
    setActiveTab,
    hasOpenOverlay: dialogOpen,
    onCloseTopOverlay: () => setDialogOpen(false),
    resolveAllowedTab: (req) => req
  });

  return (
    <div>
      <ScreenNavigationBar
        lang="hinglish"
        activeTab={activeTab}
        homeTab="dashboard"
        screenTitle={activeTab}
        groupTitle="Sales"
        isHome={nav.isHome}
        exitPromptVisible={nav.exitPromptVisible}
        onBack={nav.goBack}
        onGoHome={() => nav.navigateToTab('dashboard')}
        onOpenGoTo={() => setDialogOpen(true)}
      />
      <div data-testid="active-tab-probe">{activeTab}</div>
      <div data-testid="dialog-open-probe">{dialogOpen ? 'OPEN' : 'CLOSED'}</div>
      <button type="button" data-testid="go-billing-btn" onClick={() => nav.navigateToTab('billing')}>Billing</button>
      <button type="button" data-testid="go-sfa-btn" onClick={() => nav.navigateToTab('sfa')}>SFA</button>
      <button type="button" data-testid="open-dialog-btn" onClick={() => setDialogOpen(true)}>Dialog</button>
      <button type="button" data-testid="trigger-back-btn" onClick={() => nav.goBack()}>Back</button>
      {lockedTabs[activeTab] ? (
        <LockedModuleGate
          feature={lockedTabs[activeTab]!}
          moduleTitle={activeTab}
          lang="hinglish"
          onAskVendorToEnable={() => {}}
          onGoBack={nav.goBack}
        />
      ) : (
        <div data-testid={`unlocked-screen-${activeTab}`}>Unlocked {activeTab}</div>
      )}
    </div>
  );
}

describe('Phase 36: Back Navigation, Single-Source Versioning, Draft-Safe Update Notice, Strict Module Enforcement, Quotas, What\'s New & Diagnostics', () => {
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

  it('reads version from package.json as a single source of truth, appends it to CSV/PDF exports, and removes hand-typed version strings', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8'));
    expect(APP_VERSION_INFO.version).toBe(pkg.version);
    expect(APP_VERSION_INFO.buildDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(APP_VERSION_INFO.buildId.length).toBeGreaterThanOrEqual(4);
    expect(APP_VERSION_INFO.exportFooter).toContain(pkg.version);

    expect(isVersionNewer('37.0.0', '36.0.0-nav-version-modules')).toBe(true);
    expect(isVersionNewer('36.0.0', '36.0.0-nav-version-modules')).toBe(false);
    expect(isVersionNewer('35.0.2', '36.0.0-nav-version-modules')).toBe(false);

    // Every CSV export includes the version footer automatically!
    const csv = buildCsvReport(['Item', 'Qty'], [['Soap', 10]]);
    expect(csv).toContain(APP_VERSION_INFO.exportFooter);

    // Verify no hardcoded `v35.0` or `v36.0` remains in LoginScreen or AppSidebar
    const loginSrc = readFileSync(resolve(process.cwd(), 'src/components/LoginScreen.tsx'), 'utf-8');
    const sidebarSrc = readFileSync(resolve(process.cwd(), 'src/components/AppSidebar.tsx'), 'utf-8');
    const invPdfSrc = readFileSync(resolve(process.cwd(), 'src/lib/invoicePdfGenerator.ts'), 'utf-8');
    const repPdfSrc = readFileSync(resolve(process.cwd(), 'src/lib/reports/reportExportEngine.ts'), 'utf-8');
    expect(loginSrc).toContain('APP_VERSION_INFO');
    expect(loginSrc).not.toMatch(/v3[0-9]\.\d/);
    expect(sidebarSrc).toContain('APP_VERSION_INFO');
    expect(sidebarSrc).not.toMatch(/v3[0-9]\.\d/);
    expect(invPdfSrc).toContain('APP_VERSION_INFO.exportFooter');
    expect(repPdfSrc).toContain('APP_VERSION_INFO.exportFooter');
  });

  it('supports browser-history Back navigation, closes open dialogs on Back, shows Back header on non-Home screens, and shows "Press back again to exit" on Home', () => {
    act(() => {
      root.render(<HistoryNavHarness lockedTabs={{}} />);
    });

    // On Home: phone Back header is NOT rendered!
    expect(container.querySelector('[data-testid="phone-back-header"]')).toBeNull();
    expect(container.querySelector('[data-testid="tablet-breadcrumb-bar"]')).not.toBeNull();

    // Navigate to Billing -> phone Back header appears!
    act(() => {
      (container.querySelector('[data-testid="go-billing-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="active-tab-probe"]')?.textContent).toBe('billing');
    expect(container.querySelector('[data-testid="phone-back-header"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="phone-back-btn"]')?.className).toContain('min-h-[44px]');

    // Open dialog -> press Back -> dialog closes WITHOUT leaving Billing!
    act(() => {
      (container.querySelector('[data-testid="open-dialog-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="dialog-open-probe"]')?.textContent).toBe('OPEN');
    act(() => {
      (container.querySelector('[data-testid="trigger-back-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="dialog-open-probe"]')?.textContent).toBe('CLOSED');
    expect(container.querySelector('[data-testid="active-tab-probe"]')?.textContent).toBe('billing');

    // Press Back from Billing -> returns to Home!
    act(() => {
      (container.querySelector('[data-testid="trigger-back-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="active-tab-probe"]')?.textContent).toBe('dashboard');

    // Press Back on Home -> shows "Press back again to exit" (Devanagari Hinglish)!
    act(() => {
      (container.querySelector('[data-testid="trigger-back-btn"]') as HTMLButtonElement).click();
    });
    const exitToast = container.querySelector('[data-testid="press-back-again-toast"]');
    expect(exitToast).not.toBeNull();
    expect(hasDevanagariScript(exitToast?.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(exitToast?.textContent || '')).toBe(false);
  });

  it('blocks switched-off modules across menus, direct hash routes, buttons & Reports Hub, keeping them visible with a Lock icon and "Ask vendor to enable"', () => {
    const owner = buildDemoPracticeUser('distributor_owner');
    const orgLockedSfa = makeOrgWithOverrides({ SFA_MOBILE: false, CUSTOM_REPORT_BUILDER: false });

    // 1. Navigation builder keeps SFA visible in sidebarGroups, marks it in lockedTabsMap, and excludes it from allowedTabsSet!
    const nav = buildEntitledNavigationGroups({
      user: owner,
      lang: 'hinglish',
      isSuperAdmin: false,
      currentTenantOrg: orgLockedSfa
    });
    expect(nav.lockedTabsMap.sfa).toBe('SFA_MOBILE');
    expect(nav.allowedTabsSet.has('sfa')).toBe(false);
    expect(nav.sidebarGroups.some((g) => g.items.some(([id]) => id === 'sfa'))).toBe(true);

    // 2. Direct hash navigation to `#sfa` CANNOT open the SFA screen — shows LockedModuleGate instead!
    window.history.replaceState({}, '', '/#sfa');
    act(() => {
      root.render(<HistoryNavHarness lockedTabs={nav.lockedTabsMap} />);
    });
    expect(container.querySelector('[data-testid="unlocked-screen-sfa"]')).toBeNull();
    expect(container.querySelector('[data-testid="locked-module-gate-SFA_MOBILE"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="ask-vendor-enable-btn"]')).not.toBeNull();

    // 3. Reports Hub locks FOS reports when SFA_MOBILE is switched off AND locks Custom Report Builder when CUSTOM_REPORT_BUILDER is off!
    expect(isReportLockedForTenant('fos_daily_scorecard', orgLockedSfa, false)).toBe('SFA_MOBILE');
    expect(isReportLockedForTenant('owner_morning_brief', orgLockedSfa, false)).toBeNull();

    const det = buildDeterministicDemoDataset();
    const ds: ReportDataset = {
      companySettings: det.companySettings,
      user: owner,
      teamMembers: [owner],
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
    const enableReqs: string[] = [];
    act(() => {
      root.render(
        <ReportsHubPanel
          dataset={ds}
          lang="hinglish"
          companyName={det.companySettings.legalName}
          currentTenantOrg={orgLockedSfa}
          initialReportId="fos_daily_scorecard"
          onAskVendorToEnable={(feat) => { enableReqs.push(feat); }}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });
    // Locked FOS report shows LockedModuleGate, NEVER the report charts/data!
    expect(container.querySelector('[data-testid="locked-module-gate-SFA_MOBILE"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-lock-fos_daily_scorecard"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="ask-vendor-enable-btn"]') as HTMLButtonElement).click();
    });
    expect(enableReqs).toEqual(['SFA_MOBILE']);

    // 4. Quota Warnings at 80% and 100% across Users, Warehouses, Invoices, Saved Reports & Scheduled Reports
    const quotaOrg: TenantOrganisation = {
      ...makeOrgWithOverrides({}),
      customMaxUsers: 10,
      customMaxWarehouses: 5,
      customMaxMonthlyInvoices: 100,
      customMaxSavedReports: 10,
      customMaxScheduledReports: 5
    };
    const decision = evaluateTenantAccess(quotaOrg, {
      activeUsers: 8,         // 80% -> WARNING_80
      warehouses: 5,          // 100% -> LIMIT_100
      monthlyInvoices: 85,    // 85% -> WARNING_80
      savedReports: 10,       // 100% -> LIMIT_100
      scheduledReports: 4     // 80% -> WARNING_80
    });
    expect(decision.quotaWarnings).toHaveLength(5);
    expect(decision.canAddWarehouse).toBe(false);
    expect(decision.canAddSavedReport).toBe(false);
    expect(decision.canAddScheduledReport).toBe(true);

    act(() => {
      root.render(<QuotaWarningsBanner warnings={decision.quotaWarnings} lang="hinglish" onOpenPlans={() => {}} />);
    });
    expect(container.querySelector('[data-testid="quota-warning-chip-users"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="quota-warning-chip-warehouses"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="quota-warning-chip-invoices"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="quota-warning-chip-savedReports"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="quota-warning-chip-scheduledReports"]')).not.toBeNull();
  });

  it('shows draft-safe Update Notice, vendor-controlled What\'s New in Devanagari Hinglish, PII-free Diagnostics, and renders cleanly at 375, 390 & 768px', () => {
    // 1. Draft-safe Update Notice: hidden while an unsaved draft exists, shown once cleared!
    saveDraft('tenant-p36', 'step_billing', { step: 2 });
    expect(hasAnyUnsavedDraft('tenant-p36')).toBe(true);
    act(() => {
      root.render(
        <AppUpdateNoticeBar
          tenantId="tenant-p36"
          lang="hinglish"
          forceUpdateAvailable={true}
        />
      );
    });
    expect(container.querySelector('[data-testid="app-update-notice-bar"]')).toBeNull();

    clearDraft('tenant-p36', 'step_billing');
    expect(hasAnyUnsavedDraft('tenant-p36')).toBe(false);
    act(() => {
      root.render(
        <AppUpdateNoticeBar
          tenantId="tenant-p36"
          lang="hinglish"
          forceUpdateAvailable={true}
        />
      );
    });
    expect(container.querySelector('[data-testid="app-update-notice-bar"]')).not.toBeNull();

    // 2. Vendor-controlled What's New popup (EN + Devanagari Hinglish, zero Roman Hindi, seen-once tracking)
    const release = resolveEffectiveWhatsNew(null);
    expect(hasDevanagariScript(release.titleHinglish)).toBe(true);
    expect(hasRomanHindiWords(release.titleHinglish)).toBe(false);
    for (const h of DEFAULT_WHATS_NEW.highlightsHinglish) {
      expect(hasDevanagariScript(h)).toBe(true);
      expect(hasRomanHindiWords(h)).toBe(false);
    }
    expect(hasSeenWhatsNewForVersion(release.version)).toBe(false);
    let dismissed = false;
    act(() => {
      root.render(
        <WhatsNewModal
          isOpen={true}
          lang="hinglish"
          release={release}
          onDismiss={() => {
            markWhatsNewSeen(release.version);
            dismissed = true;
          }}
        />
      );
    });
    expect(container.querySelector('[data-testid="whats-new-modal"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="whats-new-got-it-btn"]') as HTMLButtonElement).click();
    });
    expect(dismissed).toBe(true);
    expect(hasSeenWhatsNewForVersion(release.version)).toBe(true);

    // 3. Privacy-safe Diagnostics (zero personal/customer data!)
    const diagText = buildPrivacySafeDiagnostics({
      planId: 'GROWTH',
      planStatus: 'ACTIVE',
      enabledModules: ['GST_BILLING', 'REPORTS_HUB'],
      lockedModules: ['SAP_ADAPTER'],
      lastSyncAtIso: '2026-12-19T05:00:00Z',
      offlineQueueSize: 2,
      isOnline: true,
      lang: 'hinglish'
    });
    expect(diagText).toContain(APP_VERSION_INFO.version);
    expect(diagText).toContain('Plan: GROWTH');
    expect(diagText).toContain('Offline Queue Size: 2');
    expect(diagText).not.toMatch(/@|[6-9]\d{9}|[0-9]{2}[A-Z]{5}[0-9]{4}/);

    // 4. Responsive check across 375px, 390px and 768px widths (AppSidebar with Lock + HelpCenterPanel with Diagnostics)
    const owner = buildDemoPracticeUser('distributor_owner');
    const orgLocked = makeOrgWithOverrides({ SFA_MOBILE: false });
    const nav = buildEntitledNavigationGroups({
      user: owner,
      lang: 'hinglish',
      isSuperAdmin: false,
      currentTenantOrg: orgLocked
    });

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <AppSidebar
              user={owner}
              lang="hinglish"
              activeTab="dashboard"
              setActiveTab={() => {}}
              sidebarCollapsed={false}
              setSidebarCollapsed={() => {}}
              mobileMenuOpen={false}
              setMobileMenuOpen={() => {}}
              displayedSidebarGroups={nav.sidebarGroups}
              allSidebarGroups={nav.sidebarGroups}
              allowedTabsSet={nav.allowedTabsSet}
              lockedTabsMap={nav.lockedTabsMap}
              advancedHiddenCount={0}
              simpleMode={false}
              canToggleSimpleMode={true}
              onToggleSimpleMode={() => {}}
            />
            <HelpCenterPanel
              onGoToTab={() => {}}
              diagnosticsInput={{
                planId: 'GROWTH',
                planStatus: 'ACTIVE',
                enabledModules: ['GST_BILLING'],
                lockedModules: ['SFA_MOBILE'],
                offlineQueueSize: 0,
                isOnline: true,
                lang: 'hinglish'
              }}
            />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="sidebar-version-badge"]')?.textContent).toContain(APP_VERSION_INFO.majorMinor);
      expect(container.querySelector('[data-testid="sidebar-lock-sfa"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="help-version-badge"]')?.textContent).toContain(APP_VERSION_INFO.version);
      expect(container.querySelector('[data-testid="help-copy-diagnostics-btn"]')?.className).toContain('min-h-[44px]');
    }

    // Verify firestore.rules enforces isFeatureEnabled at DB layer
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('function isFeatureEnabled(tenantId, flag)');
    expect(rulesSrc).toContain("isFeatureEnabled(tenantId, 'SFA_MOBILE')");
    expect(rulesSrc).toContain("isFeatureEnabled(tenantId, 'STOCK_AUDIT')");
    expect(rulesSrc).toContain("isFeatureEnabled(tenantId, 'CUSTOM_REPORT_BUILDER')");
  });
});
