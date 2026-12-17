import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getScreenMicroHelp,
  inferGroupIdFromTitle,
  NAV_GROUP_META
} from '../src/lib/navigationMeta';
import { AppSidebar, SidebarGroup } from '../src/components/AppSidebar';
import { AppTopHeader } from '../src/components/AppTopHeader';
import { GstBillingPanel } from '../src/components/GstBillingPanel';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS,
  DEMO_SCHEMES
} from '../src/data/demoData';
import { AppTabId } from '../src/lib/helpIndex';
import { UserProfile } from '../src/types/domain';
import {
  FileText, LayoutDashboard, Package, Settings, ShieldAlert, ShoppingCart
} from 'lucide-react';

function makeOwner(): UserProfile {
  return {
    uid: 'u-owner-p27',
    email: 'owner@p27.in',
    displayName: 'Anand Owner',
    role: 'distributor_owner',
    tenantId: 'tenant-p27-mob',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));
}

describe('Phase 27: Mobile-First UI Rectification, Group Header vs Subgroup Hierarchy & Zero-KT Billing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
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

  it('clearly differentiates colored Group Headers vs Subgroups with plain-English micro-subtitles and Category Jump Chips on mobile', () => {
    expect(inferGroupIdFromTitle('Daily Sales & Billing')).toBe('sales');
    expect(inferGroupIdFromTitle('Purchase & Stock')).toBe('stock');
    expect(inferGroupIdFromTitle('Money & Accounts')).toBe('money');
    expect(inferGroupIdFromTitle('Setup, Controls & Help')).toBe('setup');
    expect(getScreenMicroHelp('billing', 'en')).toContain('PDF');
    expect(getScreenMicroHelp('billing', 'hi')).toContain('GST');
    expect(NAV_GROUP_META.sales.accentBar).toContain('border-l-indigo');
    expect(NAV_GROUP_META.stock.accentBar).toContain('border-l-emerald');

    const groupedNav: SidebarGroup[] = [
      {
        id: 'sales',
        title: 'Daily Sales & Billing',
        subtitle: 'Bills, Quick Sale & orders',
        items: [
          ['dashboard', 'Dashboard', LayoutDashboard],
          ['billing', 'GST Billing & Returns', FileText]
        ]
      },
      {
        id: 'stock',
        title: 'Purchase & Stock',
        subtitle: 'Quick buy bills & FEFO stock',
        items: [
          ['procurement', 'Purchase & GRN', ShoppingCart],
          ['inventory', 'FEFO Stock', Package]
        ]
      },
      {
        id: 'setup',
        title: 'Setup, Controls & Help',
        subtitle: 'Parties, items & exceptions',
        items: [
          ['exceptions', 'Exceptions Register', ShieldAlert],
          ['settings', 'Company & GST', Settings]
        ]
      }
    ];
    const allowed = new Set<AppTabId>(['dashboard', 'billing', 'procurement', 'inventory', 'exceptions', 'settings']);
    const langSwitched: string[] = [];

    for (const width of [360, 390, 768]) {
      setViewport(width);
      act(() => {
        root.render(
          <AppSidebar
            user={makeOwner()}
            lang="en"
            activeTab="dashboard"
            setActiveTab={() => {}}
            sidebarCollapsed={false}
            setSidebarCollapsed={() => {}}
            mobileMenuOpen={false}
            setMobileMenuOpen={() => {}}
            displayedSidebarGroups={groupedNav}
            allSidebarGroups={groupedNav}
            allowedTabsSet={allowed}
            unresolvedExceptionsCount={3}
            advancedHiddenCount={4}
            simpleMode={false}
            canToggleSimpleMode={true}
            onToggleSimpleMode={() => {}}
            onChangeLang={(l) => { langSwitched.push(l); }}
          />
        );
      });

      // Desktop/Tablet sidebar has visually distinct colored Group Header bars
      expect(container.querySelector('[data-testid="sidebar-group-header-sales"]')?.className).toContain('border-l-4');
      expect(container.querySelector('[data-testid="sidebar-group-header-stock"]')?.className).toContain('bg-emerald-50');

      // Open Mobile "More" screen -> verify distinct Group sections, Category Jump Chips, and 1-line subtitles!
      act(() => {
        (container.querySelector('[data-testid="mobile-bottom-more-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="mobile-more-category-chips"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="mobile-more-group-sales"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="mobile-more-group-stock"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="mobile-more-group-setup"]')).not.toBeNull();
      expect(container.textContent).toContain('GST bills, Quick Sale, PDF & WhatsApp');

      // Filter by "Stock" chip -> shows only Purchase & Stock group!
      act(() => {
        (container.querySelector('[data-testid="mobile-cat-chip-stock"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="mobile-more-group-stock"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="mobile-more-group-sales"]')).toBeNull();

      // Close More screen before next width iteration
      act(() => {
        (container.querySelector('button[aria-label="Close All Screens Grid"]') as HTMLButtonElement).click();
      });
    }

    // Verify 1-tap Hinglish toggle inside Mobile Menu works
    act(() => {
      (container.querySelector('[data-testid="mobile-bottom-more-btn"]') as HTMLButtonElement).click();
    });
    const hiBtn = container.querySelector('[data-testid="mobile-lang-hinglish"]') as HTMLButtonElement | null;
    act(() => { hiBtn?.click(); });
    expect(langSwitched).toContain('hinglish');
  });

  it('renders clean compact AppTopHeader on phones with zero search overlap and renders labeled Qty/Discount + Mobile Cart Cards on GstBillingPanel', () => {
    setViewport(375);

    // 1. AppTopHeader uses compact search icon button on mobile (< md) so Company Name + Bell + Profile never clip!
    const reads = { date: '2026-12-17', reads: 100, limit: 50000, percentUsed: 0.2, status: 'SAFE' as const };
    act(() => {
      root.render(
        <AppTopHeader
          user={makeOwner()}
          lang="en"
          activeCompanyTitle="FlowSoftwares Distributors"
          stateCode="29"
          demoMode={true}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={true}
          syncStatus="DEMO_LOCAL"
          dailyReads={reads}
          alertsCount={2}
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
        />
      );
    });
    expect(container.querySelector('[data-testid="mobile-header-search-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="app-top-header"]')?.textContent).toContain('FlowSoftwares Distributors');

    // 2. GstBillingPanel renders labeled Quantity & Discount %, Mobile Stacked Cart Cards, and NO "+ +" duplicate plus sign!
    act(() => {
      root.render(
        <GstBillingPanel
          user={makeOwner()}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={DEMO_SCHEMES}
          invoices={[]}
          creditNotes={[]}
          onCreateInvoice={async () => null}
          onCreateCreditNote={async () => true}
          onQuickCreateRetailer={() => {}}
          onQuickCreateProduct={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).not.toContain('+ +');
    expect(container.textContent).toContain('Select Item');
    expect(container.textContent).toContain('Quantity');
    expect(container.textContent).toContain('Discount %');
    expect(container.querySelector('[data-testid="mobile-invoice-cart-cards"]')).not.toBeNull();
    expect(container.textContent).toContain('Intra-State (CGST + SGST)');

    // 3. Verify CSS enforces strict select max-width: 100% and App.tsx clamps viewport width
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('max-width: 100vw');
    expect(css).toContain('text-overflow: ellipsis');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('max-w-[100vw] overflow-x-clip');
  });
});
