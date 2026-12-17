import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  loadSavedLanguage,
  PRIMARY_LANGUAGE_CHOICES,
  saveLanguage,
  t
} from '../src/lib/i18n';
import {
  getGroupChipForLang,
  getGroupSubtitleForLang,
  getGroupTitleForLang,
  getScreenMicroHelp,
  NAV_GROUP_META
} from '../src/lib/navigationMeta';
import {
  FLOATING_NEW_BILL_TABS,
  FloatingNewBillButton,
  shouldShowFloatingNewBill
} from '../src/components/FloatingNewBillButton';
import { LanguageSettingsCard } from '../src/components/LanguageSettingsCard';
import { AppTopHeader } from '../src/components/AppTopHeader';
import { AppSidebar, SidebarGroup } from '../src/components/AppSidebar';
import { StepBillingWizard } from '../src/components/StepBillingWizard';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { DEMO_BATCHES, DEMO_BRANCHES, DEMO_PRODUCTS, DEMO_RETAILERS } from '../src/data/demoData';
import { AppLanguage, UserProfile, UserRole } from '../src/types/domain';
import { AppTabId } from '../src/lib/helpIndex';
import { FileText, IndianRupee, LayoutDashboard, Package } from 'lucide-react';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}-p30`,
    email: `${role}@p30.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-p30',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 30: Floating "+ New Bill" Phone FAB, 3-Choice Language Setting (English / हिंदी / Hinglish) & Modular Line-Count Split', () => {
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

  it('shows the phone-only floating "+ New Bill" button on Home, Billing & Collections above the bottom bar and safe area', () => {
    expect(FLOATING_NEW_BILL_TABS).toEqual(['dashboard', 'billing', 'collections']);

    const owner = makeUser('distributor_owner');
    const deliveryExec = makeUser('delivery_exec');
    const allAllowed = new Set<AppTabId>(['dashboard', 'billing', 'collections', 'inventory', 'masters']);

    expect(shouldShowFloatingNewBill({ activeTab: 'dashboard', allowedTabsSet: allAllowed, user: owner })).toBe(true);
    expect(shouldShowFloatingNewBill({ activeTab: 'billing', allowedTabsSet: allAllowed, user: owner })).toBe(true);
    expect(shouldShowFloatingNewBill({ activeTab: 'collections', allowedTabsSet: allAllowed, user: owner })).toBe(true);
    expect(shouldShowFloatingNewBill({ activeTab: 'inventory', allowedTabsSet: allAllowed, user: owner })).toBe(false);
    expect(shouldShowFloatingNewBill({ activeTab: 'dashboard', allowedTabsSet: allAllowed, user: deliveryExec })).toBe(false);

    // Render on Home, Billing & Collections in English, हिंदी, and Hinglish
    const clicks: number[] = [];
    for (const [tab, lang, expectedText] of [
      ['dashboard', 'en', 'New Bill'],
      ['billing', 'hi', 'नया बिल'],
      ['collections', 'hinglish', 'Naya Bill']
    ] as Array<[AppTabId, AppLanguage, string]>) {
      act(() => {
        root.render(
          <FloatingNewBillButton
            activeTab={tab}
            allowedTabsSet={allAllowed}
            user={owner}
            lang={lang}
            onStartNewBill={() => { clicks.push(1); }}
          />
        );
      });
      const btn = container.querySelector('[data-testid="floating-new-bill-btn"]') as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
      expect(btn?.className).toContain('md:hidden');
      expect(btn?.className).toContain('fab-safe-bottom');
      expect(btn?.className).toContain('min-h-[48px]');
      expect(btn?.textContent).toContain(expectedText);
      act(() => { btn?.click(); });
    }
    expect(clicks).toHaveLength(3);

    // Hidden on Inventory tab
    act(() => {
      root.render(
        <FloatingNewBillButton
          activeTab="inventory"
          allowedTabsSet={allAllowed}
          user={owner}
          lang="en"
          onStartNewBill={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="floating-new-bill-btn"]')).toBeNull();
  });

  it('supports 3 language choices (English, हिंदी, Hinglish) across Settings, Header, Bottom Bar, Navigation Groups & Step Billing', () => {
    expect(PRIMARY_LANGUAGE_CHOICES.map((c) => c.code)).toEqual(['en', 'hi', 'hinglish']);
    expect(PRIMARY_LANGUAGE_CHOICES.map((c) => c.label)).toEqual(['English', 'हिंदी', 'Hinglish']);

    // Persistence works for all 3 choices
    saveLanguage('hinglish');
    expect(loadSavedLanguage()).toBe('hinglish');
    saveLanguage('hi');
    expect(loadSavedLanguage()).toBe('hi');
    saveLanguage('en');
    expect(loadSavedLanguage()).toBe('en');

    // Every key in EN is translated in HI and Hinglish
    expect(t('en', 'billing')).toBe('GST Billing & Returns');
    expect(t('hi', 'billing')).toBe('GST बिलिंग और रिटर्न');
    expect(t('hinglish', 'billing')).toBe('GST Bill & Returns');
    expect(t('hinglish', 'qaCreateBill')).toBe('Naya GST Bill Banao');
    expect(t('hinglish', 'ledger')).toBe('Party Khata');
    expect(t('hinglish', 'collections')).toBe('Vasooli & Udhaar');

    // Navigation metadata translates cleanly in all 3 languages
    expect(getGroupTitleForLang(NAV_GROUP_META.sales, 'hinglish')).toBe('Bikri & Billing');
    expect(getGroupSubtitleForLang(NAV_GROUP_META.money, 'hinglish')).toContain('Day Close');
    expect(getGroupChipForLang(NAV_GROUP_META.sales, 'hinglish')).toBe('Bikri');
    expect(getScreenMicroHelp('collections', 'hinglish')).toContain('Vasooli');

    // LanguageSettingsCard switches cleanly between English, हिंदी, and Hinglish
    const chosenLangs: AppLanguage[] = [];
    act(() => {
      root.render(
        <LanguageSettingsCard
          lang="en"
          onChangeLang={(next) => { chosenLangs.push(next); }}
        />
      );
    });
    expect(container.querySelector('[data-testid="settings-lang-choice-en"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="settings-lang-choice-hi"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="settings-lang-choice-hinglish"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="settings-lang-choice-hinglish"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="settings-lang-choice-hi"]') as HTMLButtonElement).click();
    });
    expect(chosenLangs).toEqual(['hinglish', 'hi']);

    // AppTopHeader Profile switcher shows English, हिंदी, Hinglish
    const headerLangs: AppLanguage[] = [];
    act(() => {
      root.render(
        <AppTopHeader
          user={makeUser('distributor_owner')}
          lang="hinglish"
          activeCompanyTitle="Apex Distributors"
          stateCode="29"
          demoMode={true}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={true}
          syncStatus="DEMO_LOCAL"
          dailyReads={{ date: '2026-12-17', reads: 10, limit: 50000, percentUsed: 0, status: 'SAFE' }}
          alertsCount={0}
          profileMenuOpen={true}
          setProfileMenuOpen={() => {}}
          onOpenMobileMenu={() => {}}
          onOpenGlobalSearch={() => {}}
          onOpenAlerts={() => {}}
          onReturnToVendor={() => {}}
          onSwitchDemoRole={() => {}}
          onChangeLang={(l) => { headerLangs.push(l); }}
          onOpenHelp={() => {}}
          onRequestLogout={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="header-lang-en"]')?.textContent).toBe('English');
    expect(container.querySelector('[data-testid="header-lang-hi"]')?.textContent).toBe('हिंदी');
    expect(container.querySelector('[data-testid="header-lang-hinglish"]')?.textContent).toBe('Hinglish');
    act(() => {
      (container.querySelector('[data-testid="header-lang-hinglish"]') as HTMLButtonElement).click();
    });
    expect(headerLangs).toEqual(['hinglish']);

    // AppSidebar bottom bar renders localized Hinglish tabs (Home, Bill, Stock, Vasooli, Aur)
    const groups: SidebarGroup[] = [
      {
        id: 'sales',
        title: 'Bikri & Billing',
        items: [
          ['dashboard', t('hinglish', 'dashboard'), LayoutDashboard],
          ['billing', t('hinglish', 'billing'), FileText],
          ['inventory', t('hinglish', 'inventory'), Package],
          ['collections', t('hinglish', 'collections'), IndianRupee]
        ]
      }
    ];
    act(() => {
      root.render(
        <AppSidebar
          user={makeUser('distributor_owner')}
          lang="hinglish"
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
        />
      );
    });
    const navLabels = Array.from(
      container.querySelectorAll('[data-testid="mobile-bottom-nav"] button')
    ).map((b) => (b.textContent ?? '').trim());
    expect(navLabels).toEqual(['Home', 'Bill', 'Stock', 'Vasooli', 'Aur']);

    // StepBillingWizard renders Hinglish step headers
    act(() => {
      root.render(
        <StepBillingWizard
          user={makeUser('distributor_owner')}
          lang="hinglish"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={[]}
          invoices={[]}
          estimates={[]}
          onCompleteQuickSale={async () => null}
          onSaveEstimate={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('1. Party Chuno');
  });

  it('keeps both src/App.tsx and src/components/GstBillingPanel.tsx cleanly under 1,200 lines via modular feature splits', () => {
    const appLines = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8').split('\n').length;
    const gstLines = readFileSync(resolve(process.cwd(), 'src/components/GstBillingPanel.tsx'), 'utf-8').split('\n').length;
    expect(appLines).toBeLessThan(1200);
    expect(gstLines).toBeLessThan(1200);

    for (const rel of [
      'src/features/appHandlerContext.ts',
      'src/features/billingAndPaymentsHandlers.ts',
      'src/features/inventoryAndMastersHandlers.ts',
      'src/features/adminAndGovernanceHandlers.ts',
      'src/components/RecentInvoicesSidebar.tsx',
      'src/components/FloatingNewBillButton.tsx',
      'src/components/LanguageSettingsCard.tsx'
    ]) {
      expect(existsSync(resolve(process.cwd(), rel))).toBe(true);
    }
  });
});
