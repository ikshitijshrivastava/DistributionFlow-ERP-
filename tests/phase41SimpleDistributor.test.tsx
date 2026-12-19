import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  BUSINESS_PROFILES,
  BusinessProfileConfig,
  getAllowedTabsForBusinessProfile,
  getFriendlyScreenName,
  loadBusinessProfileConfig,
  saveBusinessProfileConfig,
  shouldPromptBusinessProfileOnFirstRun
} from '../src/lib/businessProfilePreset';
import { buildEntitledNavigationGroups, buildSevenGroupMoreMenu } from '../src/lib/appNavigationBuilder';
import {
  filterHowDoIGuides,
  getHowDoIGuideText,
  HOW_DO_I_GUIDES
} from '../src/lib/howDoIGuides';
import { BusinessProfileModal } from '../src/components/BusinessProfileModal';
import { AppSidebar } from '../src/components/AppSidebar';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { CustomReportBuilder } from '../src/components/reports/CustomReportBuilder';
import { ScreenEmptyStateGuide } from '../src/components/ScreenEmptyStateGuide';
import { EmptyStateCard } from '../src/components/EmptyStateCard';
import { WhatsNewModal } from '../src/components/WhatsNewModal';
import {
  APP_VERSION_INFO,
  DEFAULT_WHATS_NEW,
  getReleaseNotesForVersion,
  RELEASE_NOTES_HISTORY,
  resolveEffectiveWhatsNew
} from '../src/lib/appVersion';
import { DEFAULT_PLATFORM_CONFIG } from '../src/lib/ownerConsoleEngine';
import { createBlankCustomReport } from '../src/lib/reports/customReportEngine';
import { buildDemoPracticeUser, buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { AppTabId } from '../src/lib/helpIndex';
import { ReportDataset } from '../src/lib/reports/reportTypes';

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width
  });
  window.dispatchEvent(new Event('resize'));
}

function makeReportDataset(): ReportDataset {
  const det = buildDeterministicDemoDataset();
  const owner = buildDemoPracticeUser('distributor_owner');
  return {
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
}

describe('Phase 41: Reduced Complexity for 5-Person Distributors (First-Run Choice, 7-Group Iconic More Menu, 20 "How do I...?" Guides, 3-Step Phone Report Builder & Universal Empty States)', () => {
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

  it('supports First-Run Business Size choice (Small shop, Distributor with field staff, Multi-branch) + 1-tap Show everything', () => {
    expect(BUSINESS_PROFILES).toHaveLength(3);
    expect(BUSINESS_PROFILES.map((p) => p.titleEn)).toEqual([
      'Small shop',
      'Distributor with field staff',
      'Multi-branch'
    ]);

    // First-run prompt triggers for Owner until chosen, NEVER during demo recording or for Vendor Admin
    expect(
      shouldPromptBusinessProfileOnFirstRun({
        tenantId: 't-p41',
        role: 'distributor_owner',
        isSuperAdmin: false,
        recordingMode: false
      })
    ).toBe(true);
    expect(
      shouldPromptBusinessProfileOnFirstRun({
        tenantId: 't-p41',
        role: 'distributor_owner',
        isSuperAdmin: false,
        recordingMode: true
      })
    ).toBe(false);

    // Small shop hides field/accounting/principal screens; Show everything returns null (all screens visible)
    const smallCfg: BusinessProfileConfig = { profile: 'SMALL_SHOP', showEverything: false, chosenByUser: true };
    const smallTabs = getAllowedTabsForBusinessProfile(smallCfg)!;
    expect(smallTabs.has('billing')).toBe(true);
    expect(smallTabs.has('inventory')).toBe(true);
    expect(smallTabs.has('sfa')).toBe(false);
    expect(smallTabs.has('principal')).toBe(false);

    const fieldCfg: BusinessProfileConfig = { profile: 'DISTRIBUTOR_FIELD', showEverything: false, chosenByUser: true };
    const fieldTabs = getAllowedTabsForBusinessProfile(fieldCfg)!;
    expect(fieldTabs.has('sfa')).toBe(true);
    expect(fieldTabs.has('delivery')).toBe(true);
    expect(fieldTabs.has('accounting')).toBe(false);

    expect(getAllowedTabsForBusinessProfile({ profile: 'SMALL_SHOP', showEverything: true, chosenByUser: true })).toBeNull();
    expect(getAllowedTabsForBusinessProfile({ profile: 'MULTI_BRANCH', showEverything: false, chosenByUser: true })).toBeNull();

    saveBusinessProfileConfig('t-p41', smallCfg);
    expect(loadBusinessProfileConfig('t-p41')).toEqual(smallCfg);
    expect(
      shouldPromptBusinessProfileOnFirstRun({
        tenantId: 't-p41',
        role: 'distributor_owner',
        isSuperAdmin: false,
        recordingMode: false
      })
    ).toBe(false);

    // Render BusinessProfileModal in Devanagari Hinglish (zero Roman Hindi!) & test 1-tap selection + Show everything
    let chosen: string = '';
    let showedAll = false;
    act(() => {
      root.render(
        <BusinessProfileModal
          isOpen={true}
          lang="hinglish"
          currentConfig={fieldCfg}
          onSelectProfile={(p) => { chosen = p; }}
          onShowEverything={() => { showedAll = true; }}
          onClose={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="business-profile-modal"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => {
      (container.querySelector('[data-testid="business-profile-option-SMALL_SHOP"]') as HTMLButtonElement).click();
    });
    expect(chosen).toBe('SMALL_SHOP');

    act(() => {
      (container.querySelector('[data-testid="business-profile-show-everything-btn"]') as HTMLButtonElement).click();
    });
    expect(showedAll).toBe(true);
  });

  it('groups the More menu under all 7 iconic groups (Sell, Buy, Stock, Money, Field, Reports, Settings) with friendly renamed screens and 1-tap Show everything', () => {
    const owner = buildDemoPracticeUser('distributor_owner');
    const nav = buildEntitledNavigationGroups({
      user: owner,
      lang: 'en',
      isSuperAdmin: false,
      currentTenantOrg: null
    });
    const fullSeven = buildSevenGroupMoreMenu({
      user: owner,
      lang: 'en',
      isSuperAdmin: false,
      currentTenantOrg: null,
      businessProfile: { profile: 'MULTI_BRANCH', showEverything: false, chosenByUser: true }
    });
    expect(fullSeven.moreMenuGroups.map((g) => g.title)).toEqual([
      'Sell',
      'Buy',
      'Stock',
      'Money',
      'Field',
      'Reports',
      'Settings'
    ]);
    expect(getFriendlyScreenName('procurement', 'en')).toBe('Buy Bills & GRN');
    expect(getFriendlyScreenName('sfa', 'en')).toBe('Field Visits & Beats');
    expect(getFriendlyScreenName('masters', 'en')).toBe('Customers & Items');

    // Small Shop preset hides extra screens and exposes hiddenByProfileCount > 0!
    const smallSeven = buildSevenGroupMoreMenu({
      user: owner,
      lang: 'hinglish',
      isSuperAdmin: false,
      currentTenantOrg: null,
      businessProfile: { profile: 'SMALL_SHOP', showEverything: false, chosenByUser: true }
    });
    expect(smallSeven.hiddenByProfileCount).toBeGreaterThan(0);

    // Render AppSidebar at 375px, open More menu, verify 7-group icons & Show everything button
    setViewportWidth(375);
    let showedAllClicked = false;
    act(() => {
      root.render(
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
          moreMenuGroups={fullSeven.moreMenuGroups}
          businessProfile={{ profile: 'SMALL_SHOP', showEverything: false, chosenByUser: true }}
          hiddenByProfileCount={smallSeven.hiddenByProfileCount}
          onOpenBusinessProfile={() => {}}
          onShowEverything={() => { showedAllClicked = true; }}
          allowedTabsSet={nav.allowedTabsSet}
          advancedHiddenCount={0}
          simpleMode={false}
          canToggleSimpleMode={true}
          onToggleSimpleMode={() => {}}
        />
      );
    });

    act(() => {
      (container.querySelector('[data-testid="mobile-bottom-more-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="mobile-more-grid"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-sales"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-buy"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-stock"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-money"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-field"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-reports"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-more-group-setup"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="mobile-show-everything-btn"]') as HTMLButtonElement).click();
    });
    expect(showedAllClicked).toBe(true);
  });

  it('ships 20 searchable "How do I...?" guided tasks in English & Devanagari Hinglish (zero Roman Hindi) inside HelpCenterPanel', () => {
    expect(HOW_DO_I_GUIDES).toHaveLength(20);
    for (const g of HOW_DO_I_GUIDES) {
      const en = getHowDoIGuideText(g, 'en');
      const hi = getHowDoIGuideText(g, 'hinglish');
      expect(en.steps.length).toBeGreaterThanOrEqual(3);
      expect(hi.steps.length).toBeGreaterThanOrEqual(3);
      expect(hasDevanagariScript(hi.question)).toBe(true);
      expect(hasRomanHindiWords(hi.question)).toBe(false);
      for (const st of hi.steps) {
        expect(hasDevanagariScript(st)).toBe(true);
        expect(hasRomanHindiWords(st)).toBe(false);
      }
    }

    expect(filterHowDoIGuides('WhatsApp', 'ALL').length).toBeGreaterThanOrEqual(2);
    expect(filterHowDoIGuides('Day Close', 'Money')).toHaveLength(1);

    let jumpedTab: AppTabId | null = null;
    act(() => {
      root.render(
        <HelpCenterPanel
          lang="hinglish"
          onGoToTab={(tab) => { jumpedTab = tab; }}
        />
      );
    });
    expect(container.querySelector('[data-testid="how-do-i-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="how-do-i-steps-hdi-01-quick-bill"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="how-do-i-open-hdi-01-quick-bill"]') as HTMLButtonElement).click();
    });
    expect(jumpedTab).toBe('billing');
  });

  it('renders Report Builder as a simple 3-step wizard on phones (375px & 390px) and keeps the 5-tab Advanced Editor on tablets (768px)', () => {
    const ds = makeReportDataset();
    const draft = createBlankCustomReport(ds.user, 'SALES');
    let savedCount = 0;

    for (const phoneW of [375, 390]) {
      setViewportWidth(phoneW);
      act(() => {
        root.render(
          <CustomReportBuilder
            dataset={ds}
            lang="hinglish"
            companyName={ds.companySettings.legalName}
            darkMode={false}
            initialDraft={draft}
            onSaveReport={() => { savedCount += 1; }}
            onBack={() => {}}
            onNavigateTab={() => {}}
            onNotify={() => {}}
          />
        );
      });
      expect(container.querySelector('[data-testid="phone-report-wizard"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="phone-wizard-step-1"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="builder-step-FORMULAS"]')).toBeNull();
    }

    // Walk through all 3 phone wizard steps -> Save!
    act(() => {
      (container.querySelector('[data-testid="phone-wizard-next-1"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="phone-wizard-step-2"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="phone-wizard-next-2"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="phone-wizard-step-3"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="phone-wizard-save-btn"]') as HTMLButtonElement).click();
    });
    expect(savedCount).toBe(1);

    // At 768px (tablet) -> automatically shows the full 5-tab Advanced Editor!
    setViewportWidth(768);
    act(() => {
      root.render(
        <CustomReportBuilder
          dataset={ds}
          lang="hinglish"
          companyName={ds.companySettings.legalName}
          darkMode={false}
          initialDraft={draft}
          onSaveReport={() => {}}
          onBack={() => {}}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="phone-report-wizard"]')).toBeNull();
    expect(container.querySelector('[data-testid="builder-step-FORMULAS"]')).not.toBeNull();
  });

  it('shows a clear bilingual empty-state message with ONE >=48px action button on every screen when data is empty', () => {
    const zeroCounts = {
      invoices: 0, salesOrders: 0, schemes: 0, purchaseOrders: 0, purchaseInvoices: 0,
      batches: 0, stockAdjustments: 0, payments: 0, dayCloses: 0, retailers: 0,
      products: 0, expenses: 0, journals: 0, visits: 0, deliveries: 0,
      principals: 0, claims: 0, exceptions: 0, teamMembers: 1, invites: 0, auditLogs: 0
    };

    const tabsWithEmptyStates: AppTabId[] = [
      'dashboard', 'orders', 'schemes', 'procurement', 'inventory', 'stockAudit',
      'collections', 'dayClose', 'ledger', 'payables', 'cashbook', 'accounting',
      'sfa', 'delivery', 'principal', 'erp', 'masters', 'exceptions', 'team', 'audit'
    ];

    let actionClicks = 0;
    for (const tab of tabsWithEmptyStates) {
      act(() => {
        root.render(
          <ScreenEmptyStateGuide
            activeTab={tab}
            lang="hinglish"
            counts={zeroCounts}
            onNavigateTab={() => { actionClicks += 1; }}
            onQuickAddRetailer={() => { actionClicks += 1; }}
            onQuickAddProduct={() => { actionClicks += 1; }}
            onQuickAddPrincipal={() => { actionClicks += 1; }}
            onQuickAddPO={() => { actionClicks += 1; }}
            onLoadSampleData={() => { actionClicks += 1; }}
          />
        );
      });
      const card = container.querySelector(`[data-testid="empty-state-${tab}"]`);
      const btn = container.querySelector(`[data-testid="empty-state-${tab}-action"]`) as HTMLButtonElement | null;
      expect(card).not.toBeNull();
      expect(btn).not.toBeNull();
      expect(btn?.className).toContain('min-h-[48px]');
      expect(hasDevanagariScript(card?.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(card?.textContent || '')).toBe(false);
    }

    // Standalone EmptyStateCard works & triggers action
    let standaloneClicked = false;
    act(() => {
      root.render(
        <EmptyStateCard
          title="No items yet"
          description="Add your first item"
          actionLabel="Add Item"
          onAction={() => { standaloneClicked = true; }}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="empty-state-card-action"]') as HTMLButtonElement).click();
    });
    expect(standaloneClicked).toBe(true);
    expect(actionClicks).toBe(0);
  });

  it('updates What\'s New automatically to current build highlights and ignores stale older-version cloud whatsNew overrides', () => {
    // 1. Default What's New dynamically matches current APP_VERSION_INFO (never stale v36 bullets!)
    expect(DEFAULT_WHATS_NEW.version).toBe(APP_VERSION_INFO.version);
    expect(DEFAULT_WHATS_NEW.titleEn).toContain(APP_VERSION_INFO.majorMinor);
    expect(DEFAULT_WHATS_NEW.highlightsEn.length).toBeGreaterThanOrEqual(3);
    expect(DEFAULT_WHATS_NEW.highlightsEn.join(' ')).not.toContain('Phone Back button & swipe-back');

    // v41 release history entry specifically documents Phase 41 features
    const v41Notes = getReleaseNotesForVersion('41.0.0');
    expect(v41Notes.titleEn).toContain('v41.0');
    expect(v41Notes.highlightsEn.join(' ')).toContain('Small shop');
    expect(v41Notes.highlightsEn.join(' ')).toContain('How do I');
    expect(v41Notes.highlightsEn.join(' ')).toContain('3-step wizard');

    // Every Hinglish bullet across ALL release history entries uses Devanagari only (zero Roman Hindi!)
    for (const rel of RELEASE_NOTES_HISTORY) {
      expect(hasDevanagariScript(rel.titleHinglish)).toBe(true);
      expect(hasRomanHindiWords(rel.titleHinglish)).toBe(false);
      for (const h of rel.highlightsHinglish) {
        expect(hasDevanagariScript(h)).toBe(true);
        expect(hasRomanHindiWords(h)).toBe(false);
      }
    }

    // 2. Stale cloud platformConfig.whatsNew saved from v36 MUST be ignored in favor of current build notes!
    const staleResolved = resolveEffectiveWhatsNew({
      ...DEFAULT_PLATFORM_CONFIG,
      whatsNew: {
        version: '36.0.1-nav-version-modules',
        enabled: true,
        titleEn: "What's New in v36.0",
        titleHinglish: 'v36.0 में क्या नया है',
        highlightsEn: ['Old stale v36 bullet'],
        highlightsHinglish: ['पुराना v36 बुलेट']
      }
    });
    expect(staleResolved.version).toBe(APP_VERSION_INFO.version);
    expect(staleResolved.titleEn).toContain(APP_VERSION_INFO.majorMinor);
    expect(staleResolved.highlightsEn.join(' ')).not.toContain('Old stale v36 bullet');

    // 3. Fresh vendor-published notes for the current version ARE honored!
    const freshResolved = resolveEffectiveWhatsNew({
      ...DEFAULT_PLATFORM_CONFIG,
      whatsNew: {
        version: APP_VERSION_INFO.version,
        enabled: true,
        titleEn: 'Custom Current Vendor Note',
        titleHinglish: 'कस्टम वर्तमान संदेश',
        highlightsEn: ['Vendor custom highlight'],
        highlightsHinglish: ['कस्टम हाइलाइट']
      }
    });
    expect(freshResolved.titleEn).toBe('Custom Current Vendor Note');
    expect(freshResolved.highlightsEn).toEqual(['Vendor custom highlight']);

    // 4. Render WhatsNewModal in Hinglish and test expandable Earlier Updates toggle
    act(() => {
      root.render(
        <WhatsNewModal
          isOpen={true}
          lang="hinglish"
          release={staleResolved}
          onDismiss={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="whats-new-title"]')?.textContent).toContain(APP_VERSION_INFO.majorMinor);
    expect(container.querySelector('[data-testid="whats-new-earlier-list"]')).toBeNull();
    act(() => {
      (container.querySelector('[data-testid="whats-new-earlier-toggle"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="whats-new-earlier-list"]')).not.toBeNull();
  });
});
