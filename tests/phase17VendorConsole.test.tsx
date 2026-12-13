import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  computeSalesPipelineMetrics,
  computeSupportSlaMetrics,
  DEMO_VENDOR_LEADS,
  DEMO_VENDOR_TEAM,
  DEMO_VENDOR_TICKETS,
  getAllowedVendorTabs,
  hasVendorPermission,
  isVendorPortalUrl
} from '../src/lib/vendorConsoleEngine';
import { DEFAULT_PLATFORM_CONFIG } from '../src/lib/ownerConsoleEngine';
import { AuthProvider } from '../src/context/AuthContext';
import { LoginScreen } from '../src/components/LoginScreen';
import { OwnerConsolePanel } from '../src/components/OwnerConsolePanel';
import { DEMO_ORGANISATIONS } from '../src/data/demoData';
import { UserProfile, VendorRole } from '../src/types/domain';

const vendorUser: UserProfile = {
  uid: 'v-01',
  email: 'vendor@distributionflow.in',
  displayName: 'Vendor Staff',
  role: 'distributor_owner',
  tenantId: 'vendor-parent-org',
  branchIds: [],
  territoryIds: [],
  active: true
};

describe('Phase 17: Multi-Role Parent Company Vendor Console & Strict One-Way Demo Isolation', () => {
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

  it('hides ALL Parent Company Vendor buttons on normal public LoginScreen and reveals Vendor Portal ONLY on ?portal=vendor', () => {
    expect(isVendorPortalUrl('', '')).toBe(false);
    expect(isVendorPortalUrl('?portal=vendor', '')).toBe(true);
    expect(isVendorPortalUrl('', '#vendor')).toBe(true);

    // Public default URL renders ONLY Distributor Demo — ZERO mention of Parent Company / Vendor Console
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen />
        </AuthProvider>
      );
    });
    expect(container.textContent).toContain('Explore Distributor Demo Workspace');
    expect(container.textContent).not.toContain('Parent Company');
    expect(container.textContent).not.toContain('Vendor Console');
    expect(container.textContent).not.toContain('Software Vendor');

    // Verify App.tsx Profile Popover has ZERO "Preview Parent Company (Vendor) Console" button
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).not.toContain('Preview Parent Company (Vendor) Console');
    expect(appSrc).toContain('vendorOriginSession');
  });

  it('enforces strict role permissions across all 5 Parent Company Vendor roles (Super-Admin, Commercial, Sales, Finance, Support)', () => {
    // Super-Admin gets all 8 vendor modules
    expect(getAllowedVendorTabs('vendor_super_admin')).toHaveLength(8);
    expect(hasVendorPermission('vendor_super_admin', 'manage_vendor_team')).toBe(true);

    // Commercial manages plans, keys, tenants & revenue, but NOT Vendor Team or Global Controls
    expect(hasVendorPermission('vendor_commercial', 'edit_plan_catalog')).toBe(true);
    expect(hasVendorPermission('vendor_commercial', 'mint_license_keys')).toBe(true);
    expect(hasVendorPermission('vendor_commercial', 'manage_vendor_team')).toBe(false);
    expect(hasVendorPermission('vendor_commercial', 'manage_platform_config')).toBe(false);

    // Vendor Sales manages CRM, views Quote Calculator & launches Customer Demo — NO suspend, NO mint keys, NO Revenue Ledger
    expect(hasVendorPermission('vendor_sales', 'manage_sales_crm')).toBe(true);
    expect(hasVendorPermission('vendor_sales', 'launch_distributor_demo')).toBe(true);
    expect(hasVendorPermission('vendor_sales', 'suspend_tenants')).toBe(false);
    expect(hasVendorPermission('vendor_sales', 'mint_license_keys')).toBe(false);
    expect(hasVendorPermission('vendor_sales', 'view_revenue')).toBe(false);

    // Vendor Finance manages Revenue & GST Ledger and audits License Keys — NO suspend, NO plan editing
    expect(hasVendorPermission('vendor_finance', 'manage_revenue')).toBe(true);
    expect(hasVendorPermission('vendor_finance', 'view_license_keys')).toBe(true);
    expect(hasVendorPermission('vendor_finance', 'mint_license_keys')).toBe(false);
    expect(hasVendorPermission('vendor_finance', 'suspend_tenants')).toBe(false);

    // Vendor Support manages Support Desk, +7d trial grace & Customer Demo — NO revenue, NO keys, NO suspend
    expect(hasVendorPermission('vendor_support', 'manage_support_tickets')).toBe(true);
    expect(hasVendorPermission('vendor_support', 'extend_trial_grace')).toBe(true);
    expect(hasVendorPermission('vendor_support', 'launch_distributor_demo')).toBe(true);
    expect(hasVendorPermission('vendor_support', 'view_revenue')).toBe(false);
    expect(hasVendorPermission('vendor_support', 'suspend_tenants')).toBe(false);
  });

  it('renders role-scoped Vendor Console UI cleanly for Vendor Sales vs Vendor Finance vs Vendor Super-Admin', () => {
    const renderConsole = (role: VendorRole) => {
      act(() => {
        root.render(
          <OwnerConsolePanel
            user={vendorUser}
            isSuperAdmin={true}
            vendorRole={role}
            demoMode={true}
            organisations={DEMO_ORGANISATIONS}
            licenseKeys={[]}
            saasBillingInvoices={[]}
            platformConfig={DEFAULT_PLATFORM_CONFIG}
            vendorLeads={DEMO_VENDOR_LEADS}
            vendorTickets={DEMO_VENDOR_TICKETS}
            vendorTeam={DEMO_VENDOR_TEAM}
            onLaunchCustomerDemo={() => {}}
            onUpdateTenant={async () => {}}
            onCreateLicenseKey={async () => {}}
            onRevokeLicenseKey={async () => {}}
            onRecordSaasBilling={async () => {}}
            onSavePlatformConfig={async () => {}}
            onSaveVendorLead={async () => {}}
            onSaveVendorTicket={async () => {}}
            onSaveVendorMember={async () => {}}
            onNotify={() => {}}
          />
        );
      });
    };

    // Vendor Sales sees Sales CRM & Launch Distributor Demo, NEVER Revenue Ledger or Vendor Team
    renderConsole('vendor_sales');
    expect(container.textContent).toContain('Sales CRM & Leads');
    expect(container.textContent).toContain('Launch Distributor Demo (Pitch)');
    expect(container.textContent).not.toContain('Revenue & GST Ledger');
    expect(container.textContent).not.toContain('Vendor Team & Roles');
    expect(container.textContent).not.toContain('Monthly Recurring (MRR)');

    // Vendor Finance sees Revenue & GST Ledger & MRR, NEVER Launch Distributor Demo or Sales CRM
    renderConsole('vendor_finance');
    expect(container.textContent).toContain('Revenue & GST Ledger');
    expect(container.textContent).toContain('Monthly Recurring (MRR)');
    expect(container.textContent).not.toContain('Sales CRM & Leads');
    expect(container.textContent).not.toContain('Launch Distributor Demo (Pitch)');

    // Vendor Super-Admin sees everything including Vendor Team & Global Controls
    renderConsole('vendor_super_admin');
    expect(container.textContent).toContain('Vendor Team & Roles');
    expect(container.textContent).toContain('Global Controls & UPI');
  });

  it('computes Vendor Sales CRM Pipeline & Support SLA metrics and verifies Phase 17 Firestore rules', () => {
    const pipe = computeSalesPipelineMetrics([
      ...DEMO_VENDOR_LEADS,
      { ...DEMO_VENDOR_LEADS[0], id: 'vlead-won', stage: 'WON', estimatedAnnualValueINR: 40000 }
    ]);
    expect(pipe.openLeads).toBe(3);
    expect(pipe.wonLeads).toBe(1);
    expect(pipe.wonAnnualINR).toBe(40000);
    expect(pipe.conversionRatePercent).toBe(100);
    expect(pipe.weightedPipelineAnnualINR).toBeGreaterThan(50000);

    const sla = computeSupportSlaMetrics(DEMO_VENDOR_TICKETS);
    expect(sla.openCount).toBe(1);
    expect(sla.inProgressCount).toBe(1);
    expect(sla.criticalOpenCount).toBe(1);

    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain('function vendorMemberRole()');
    expect(rulesText).toContain('function hasVendorRole(roles)');
    expect(rulesText).toContain('match /vendor_leads/{leadId}');
    expect(rulesText).toContain('match /vendor_tickets/{ticketId}');
    expect(rulesText).toContain('match /vendor_team/{memberId}');
  });
});
