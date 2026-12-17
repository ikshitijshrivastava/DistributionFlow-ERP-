import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildDemoPracticeUser,
  buildDeterministicDemoDataset,
  DEMO_FIXED_DATE,
  DEMO_PRACTICE_TENANT_ID,
  parseDemoUrlParams
} from '../src/lib/demoRecordingEngine';
import { PRIMARY_LANGUAGE_CHOICES, t } from '../src/lib/i18n';
import { DemoSampleRibbon } from '../src/components/DemoSampleRibbon';
import { RecordingModeOverlay } from '../src/components/RecordingModeOverlay';
import { LanguageSettingsCard } from '../src/components/LanguageSettingsCard';
import { AppTopHeader } from '../src/components/AppTopHeader';
import { AppSidebar, SidebarGroup } from '../src/components/AppSidebar';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { AppTabId } from '../src/lib/helpIndex';
import { FileText, IndianRupee, LayoutDashboard, Package } from 'lucide-react';

const AuthProbe: React.FC = () => {
  const { user, demoMode, urlDemoMode, loading } = useAuth();
  return (
    <div data-testid="auth-probe">
      {loading ? 'LOADING' : user ? `${user.tenantId}|${user.role}|demo=${demoMode}|urlDemo=${urlDemoMode}` : 'SIGNED_OUT'}
    </div>
  );
};

describe('Phase 31: URL Demo Mode (?demo=1), Fixed Deterministic Dataset, Recording Mode (?rec=1), Stable TestIDs & 2-Choice Devanagari Hinglish', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    delete document.documentElement.dataset.recordingMode;
    window.history.replaceState({}, '', '/');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    delete document.documentElement.dataset.recordingMode;
    window.history.replaceState({}, '', '/');
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('parses /?demo=1&lang=en, /?demo=1&lang=hinglish, and ?rec=1 URL parameters cleanly', () => {
    expect(parseDemoUrlParams('?demo=1&lang=en')).toEqual({
      demoMode: true,
      recordingMode: false,
      lang: 'en',
      role: 'distributor_owner'
    });
    expect(parseDemoUrlParams('?demo=1&lang=hinglish&rec=1')).toEqual({
      demoMode: true,
      recordingMode: true,
      lang: 'hinglish',
      role: 'distributor_owner'
    });
    expect(parseDemoUrlParams('?demo=true&rec=true&role=owner_accountant')).toEqual({
      demoMode: true,
      recordingMode: true,
      lang: null,
      role: 'owner_accountant'
    });
    expect(parseDemoUrlParams('')).toEqual({
      demoMode: false,
      recordingMode: false,
      lang: null,
      role: 'distributor_owner'
    });
  });

  it('builds a 100% deterministic Practice Demo dataset with exact required entities, fixed dates, and fixed invoice numbers', () => {
    const run1 = buildDeterministicDemoDataset();
    const run2 = buildDeterministicDemoDataset();

    // Identical on every single load
    expect(run1).toEqual(run2);
    expect(run1.tenantId).toBe(DEMO_PRACTICE_TENANT_ID);
    expect(run1.tenantId.startsWith('practice_')).toBe(true);
    expect(run1.fixedDate).toBe(DEMO_FIXED_DATE);

    // Exact entity counts required
    expect(run1.products).toHaveLength(25);
    expect(run1.batches).toHaveLength(25);
    expect(run1.batches.every((b) => Boolean(b.batchNumber) && Boolean(b.expiryDate))).toBe(true);
    expect(run1.retailers).toHaveLength(15);
    expect(run1.principals).toHaveLength(4);
    expect(run1.invoices.length).toBeGreaterThanOrEqual(4);
    expect(run1.invoices.map((i) => i.invoiceNumber)).toEqual([
      'DEMO/26-27/001',
      'DEMO/26-27/002',
      'DEMO/26-27/003',
      'DEMO/26-27/004'
    ]);

    // Two cheques (Post-Dated + Deposited)
    const cheques = run1.payments.filter((p) => p.mode === 'CHEQUE');
    expect(cheques).toHaveLength(2);
    expect(cheques.map((c) => c.chequeStatus)).toEqual(['POST_DATED', 'DEPOSITED']);

    // Open unresolved exceptions
    const openExceptions = run1.exceptions.filter((e) => !e.resolved);
    expect(openExceptions.length).toBeGreaterThanOrEqual(3);

    // Exactly one zero-stock item
    const zeroStockBatches = run1.batches.filter((b) => b.qtyAvailable === 0);
    expect(zeroStockBatches).toHaveLength(1);

    // At least one customer near credit limit (>= 90% utilization)
    const nearLimit = run1.retailers.filter(
      (r) => r.creditLimit > 0 && r.outstandingBalance / r.creditLimit >= 0.9
    );
    expect(nearLimit.length).toBeGreaterThanOrEqual(1);
    expect(nearLimit[0].name).toBe('Sri Lakshmi Super Mart');
  });

  it('auto-opens Demo Mode in the Practice tenant with NO login when URL has /?demo=1&lang=hinglish and renders DEMO – sample data ribbon', () => {
    window.history.replaceState({}, '', '/?demo=1&lang=hinglish');
    act(() => {
      root.render(
        <AuthProvider>
          <AuthProbe />
        </AuthProvider>
      );
    });
    expect(container.querySelector('[data-testid="auth-probe"]')?.textContent).toBe(
      `${DEMO_PRACTICE_TENANT_ID}|distributor_owner|demo=true|urlDemo=true`
    );

    // DemoSampleRibbon displays "DEMO – sample data" in both English and Hinglish
    act(() => {
      root.render(<DemoSampleRibbon visible={true} lang="en" />);
    });
    expect(container.querySelector('[data-testid="demo-sample-ribbon"]')?.textContent).toContain('DEMO – sample data');

    act(() => {
      root.render(<DemoSampleRibbon visible={true} lang="hinglish" />);
    });
    expect(container.querySelector('[data-testid="demo-sample-ribbon"]')?.textContent).toContain('DEMO – sample data');
    expect(container.querySelector('[data-testid="demo-sample-ribbon"]')?.textContent).toContain('सैंपल डेटा');
  });

  it('activates recording-friendly mode (?rec=1): sets data-recording-mode="1", enforces >= 16px CSS, hides transient banners, and renders tap circle on click', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain("[data-recording-mode='1'] [data-recording-hide='true']");
    expect(css).toContain('font-size: max(16px, 1em) !important');
    expect(css).toContain('.recording-tap-circle');

    act(() => {
      root.render(
        <div>
          <RecordingModeOverlay active={true} />
          <button type="button" data-testid="tap-target">Tap Me</button>
        </div>
      );
    });
    expect(document.documentElement.dataset.recordingMode).toBe('1');

    // Trigger pointer/click -> tap circle indicator appears at click coordinates!
    act(() => {
      window.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 180, clientY: 320 }));
    });
    const indicator = container.querySelector('[data-testid="recording-tap-indicator"]') as HTMLElement | null;
    expect(indicator).not.toBeNull();
    expect(indicator?.className).toContain('rounded-full');
  });

  it('restricts the language setting to strictly 2 choices (English & Devanagari Hinglish) and provides stable data-testid selectors across menus and controls', () => {
    // Strictly 2 choices in PRIMARY_LANGUAGE_CHOICES
    expect(PRIMARY_LANGUAGE_CHOICES).toHaveLength(2);
    expect(PRIMARY_LANGUAGE_CHOICES.map((c) => c.code)).toEqual(['en', 'hinglish']);

    // Hinglish translations contain Devanagari script mixed with common English words
    const hinglishBill = t('hinglish', 'qaCreateBill');
    expect(/[\u0900-\u097F]/.test(hinglishBill)).toBe(true);
    expect(hinglishBill).toContain('GST Bill');
    const hinglishLedger = t('hinglish', 'ledger');
    expect(/[\u0900-\u097F]/.test(hinglishLedger)).toBe(true);
    expect(hinglishLedger).toContain('Party');

    // LanguageSettingsCard shows exactly 2 choice buttons
    act(() => {
      root.render(<LanguageSettingsCard lang="en" onChangeLang={() => {}} />);
    });
    expect(container.querySelectorAll('[data-testid^="settings-lang-choice-"]')).toHaveLength(2);

    // AppTopHeader shows exactly 2 language choices + stable header testids
    const demoUser = buildDemoPracticeUser('distributor_owner');
    act(() => {
      root.render(
        <AppTopHeader
          user={demoUser}
          lang="hinglish"
          activeCompanyTitle="Apex FMCG Distributors (Demo)"
          stateCode="29"
          demoMode={true}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={true}
          syncStatus="DEMO_LOCAL"
          dailyReads={{ date: DEMO_FIXED_DATE, reads: 0, limit: 50000, percentUsed: 0, status: 'SAFE' }}
          alertsCount={1}
          profileMenuOpen={true}
          setProfileMenuOpen={() => {}}
          onOpenMobileMenu={() => {}}
          onOpenGlobalSearch={() => {}}
          onOpenAlerts={() => {}}
          onReturnToVendor={() => {}}
          onSwitchDemoRole={() => {}}
          onChangeLang={() => {}}
          onOpenHelp={() => {}}
          onRequestLogout={() => {}}
        />
      );
    });
    expect(container.querySelectorAll('[data-testid^="header-lang-"]')).toHaveLength(2);
    expect(container.querySelector('[data-testid="header-search-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="header-alerts-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="header-profile-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="header-signout-btn"]')).not.toBeNull();

    // AppSidebar renders stable sidebar-nav-* & bottom-nav-* testids
    const groups: SidebarGroup[] = [
      {
        id: 'sales',
        title: 'Sales',
        items: [
          ['dashboard', t('en', 'dashboard'), LayoutDashboard],
          ['billing', t('en', 'billing'), FileText],
          ['inventory', t('en', 'inventory'), Package],
          ['collections', t('en', 'collections'), IndianRupee]
        ]
      }
    ];
    act(() => {
      root.render(
        <AppSidebar
          user={demoUser}
          lang="en"
          activeTab="dashboard"
          setActiveTab={() => {}}
          sidebarCollapsed={false}
          setSidebarCollapsed={() => {}}
          mobileMenuOpen={false}
          setMobileMenuOpen={() => {}}
          displayedSidebarGroups={groups}
          allSidebarGroups={groups}
          allowedTabsSet={new Set<AppTabId>(['dashboard', 'billing', 'inventory', 'collections'])}
          advancedHiddenCount={0}
          simpleMode={true}
          canToggleSimpleMode={true}
          onToggleSimpleMode={() => {}}
          onChangeLang={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="sidebar-nav-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sidebar-nav-billing"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="bottom-nav-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="bottom-nav-billing"]')).not.toBeNull();

    // README documents automated demo recording URLs & ?rec=1
    const readme = readFileSync(resolve(process.cwd(), 'README.md'), 'utf-8');
    expect(readme).toContain('/?demo=1&lang=en&rec=1');
    expect(readme).toContain('/?demo=1&lang=hinglish&rec=1');
    expect(readme).toContain('DEMO – sample data');
  });
});
