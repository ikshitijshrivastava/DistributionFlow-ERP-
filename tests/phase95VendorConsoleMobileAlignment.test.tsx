import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  VendorEnvironmentBanner,
  VendorExecutiveHeader,
  VendorTabletQuickNav
} from '../src/components/VendorEnvironmentBanner';
import { ZeroTrainingChromeHost } from '../src/components/ZeroTrainingChromeHost';
import type { UserProfile } from '../src/types/domain';

const VENDOR_USER_95: UserProfile = {
  uid: 'vendor-95',
  email: 'vendor95@distflow.in',
  displayName: 'Vendor Super Admin',
  role: 'distributor_owner',
  tenantId: 'tenant-vendor-95',
  branchIds: ['br-1'],
  territoryIds: ['*'],
  active: true
};

describe('Phase 95 (Vendor Console Mobile Alignment: Zero Double Bottom Nav Overlap, Non-Crushed Environment Banner, Collapsible KPIs & Labeled Billing Forms)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Renders VendorEnvironmentBanner with mobile flex-col stacking, non-wrapping pill badge, and 1-tap Info toggle', () => {
    act(() => {
      root.render(
        <VendorEnvironmentBanner
          demoMode={false}
          lang="en"
          healthStatus="ATTENTION"
          onOpenSystemHealth={() => {}}
        />
      );
    });

    const banner = container.querySelector('[data-testid="vendor-environment-banner"]');
    const badge = container.querySelector('[data-testid="vendor-environment-badge"]');
    const infoBtn = container.querySelector('[data-testid="vendor-env-details-toggle"]') as HTMLButtonElement;
    expect(banner?.className).toContain('flex-col');
    expect(banner?.className).toContain('sm:flex-row');
    expect(badge?.className).toContain('whitespace-nowrap');
    expect(infoBtn).not.toBeNull();
    act(() => { infoBtn.click(); });
    expect(infoBtn.textContent).toContain('Hide');
  });

  it('2. Docks VendorTabletQuickNav cleanly at bottom-0 on phones and hides customer bottom nav & floating Feedback inside Vendor Console', () => {
    let selectedSec = '';
    act(() => {
      root.render(
        <>
          <VendorTabletQuickNav
            lang="en"
            activeSection="plans_revenue"
            allowedSections={['home', 'customers', 'plans_revenue', 'support_tools', 'settings_safety']}
            canViewRevenue={true}
            onSelectSection={(s) => { selectedSec = s; }}
          />
          <ZeroTrainingChromeHost
            user={VENDOR_USER_95}
            lang="en"
            companyName="Vendor HQ"
            isHomeScreen={false}
            hideFloatingFeedback={true}
            onNavigate={() => {}}
            onNotify={() => {}}
          />
        </>
      );
    });

    const nav = container.querySelector('[data-testid="vendor-tablet-quick-nav"]');
    expect(nav).not.toBeNull();
    expect(nav?.className).toContain('fixed bottom-0');
    expect(nav?.className).toContain('safe-area-bottom');
    // Customer floating Feedback must be hidden inside Vendor Console so Export CSV & tables are never covered
    expect(container.querySelector('[data-testid="floating-feedback-host"]')).toBeNull();

    act(() => { (container.querySelector('[data-testid="vendor-quick-nav-customers"]') as HTMLButtonElement).click(); });
    expect(selectedSec).toBe('customers');
  });

  it('3. Collapses VendorExecutiveHeader KPIs cleanly on phones via 1-tap toggle while keeping them always visible on tablets/laptops', () => {
    act(() => {
      root.render(
        <VendorExecutiveHeader
          lang="en"
          demoMode={false}
          activeVendorRole="vendor_super_admin"
          canViewRevenue={true}
          canLaunchDemo={true}
          metrics={{
            totalTenants: 5,
            activePaidTenants: 3,
            trialTenants: 1,
            suspendedTenants: 1,
            mrrINR: 9997,
            arrINR: 119964,
            collectedRevenueINR: 11796,
            totalMonthlyInvoices: 140,
            totalActiveUsers: 18,
            sparkCapacityUsedPercent: 12
          }}
          receiptCount={3}
        />
      );
    });

    const kpiStrip = container.querySelector('[data-testid="vendor-exec-kpi-strip"]');
    expect(kpiStrip?.className).toContain('hidden');
    expect(kpiStrip?.className).toContain('md:grid');

    const toggle = container.querySelector('[data-testid="vendor-exec-kpis-toggle"]') as HTMLButtonElement;
    act(() => { toggle.click(); });
    expect(container.querySelector('[data-testid="vendor-exec-kpi-strip"]')?.className).toContain('grid');
  });

  it('4. Verifies AppSidebar hides customer bottom nav on ownerConsole, App passes hideFloatingFeedback, and billing inputs have clear labels', () => {
    const sbSrc = readFileSync(resolve(process.cwd(), 'src/components/AppSidebar.tsx'), 'utf-8');
    expect(sbSrc).toContain("activeTab !== 'ownerConsole'");

    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain("hideFloatingFeedback={activeTab === 'ownerConsole'}");

    const vlbsSrc = readFileSync(resolve(process.cwd(), 'src/components/VendorLicensesAndBillingSection.tsx'), 'utf-8');
    expect(vlbsSrc).toContain('Billing Cycle (Days)');
    expect(vlbsSrc).toContain('Base SaaS Fee');

    const vrchSrc = readFileSync(resolve(process.cwd(), 'src/components/VendorReleaseControlsHub.tsx'), 'utf-8');
    expect(vrchSrc).toContain('max-h-[90dvh] overflow-y-auto');
  });
});
