import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildVendorAuditHistoryCsv,
  buildVendorEnvironmentMeta,
  computeVendorSystemHealth,
  filterVendorAuditHistory,
  SENSITIVE_ACTION_QUICK_REASONS,
  validateSafeConfirmationInput
} from '../src/lib/vendorSystemHealthEngine';
import { DEFAULT_PLATFORM_CONFIG } from '../src/lib/ownerConsoleEngine';
import { OwnerConsolePanel } from '../src/components/OwnerConsolePanel';
import { VendorEnvironmentBanner, VendorTabletQuickNav } from '../src/components/VendorEnvironmentBanner';
import {
  buildSuspendConfirmRequest,
  VendorSafeConfirmModal
} from '../src/components/VendorSafeConfirmModal';
import { VendorSystemHealthAndAuditPanel } from '../src/components/VendorSystemHealthAndAuditPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  TenantOrganisation,
  UserProfile,
  VendorChangeLog,
  VendorSupportTicket
} from '../src/types/domain';

const VENDOR_ADMIN: UserProfile = {
  uid: 'v-admin-67',
  email: 'admin@flowsoftwares.in',
  displayName: 'Vendor Admin',
  role: 'distributor_owner',
  tenantId: 'vendor-parent-org',
  branchIds: [],
  territoryIds: [],
  active: true
};

function makeOrgs(): TenantOrganisation[] {
  return [
    {
      tenantId: 't-shop-1',
      companyName: 'Annapurna Kirana Mart',
      gstin: '29AABCU9603R1ZJ',
      stateCode: '29',
      ownerEmail: 'owner@annapurna.in',
      ownerPhone: '9845011111',
      planId: 'GROWTH',
      status: 'ACTIVE',
      licenseExpiresAt: '2027-02-20',
      activeUsersCount: 4,
      warehousesCount: 1,
      monthlyInvoicesCount: 150,
      appVersion: '67.0.0-vendor-console-admin-ux',
      lastActiveAt: '2026-12-22T11:00:00+05:30',
      customerType: 'RETAILER',
      createdAt: '2026-06-01T10:00:00+05:30',
      fairUseUsage: { dateIso: '2026-12-22', readsToday: 8000, writesToday: 2500 }
    },
    {
      tenantId: 't-shop-2',
      companyName: 'Shree Ganesh Agencies',
      gstin: '27AADCG1234F1Z5',
      stateCode: '27',
      ownerEmail: 'ganesh@agencies.in',
      ownerPhone: '9822022222',
      planId: 'TRIAL',
      status: 'TRIAL',
      trialEndsAt: '2026-12-26',
      activeUsersCount: 2,
      warehousesCount: 1,
      monthlyInvoicesCount: 10,
      appVersion: '58.0.0',
      lastActiveAt: '2026-12-20T10:00:00+05:30',
      syncErrorCount: 3,
      unsyncedBillsCount: 7,
      customerType: 'DISTRIBUTOR',
      createdAt: '2026-12-01T10:00:00+05:30',
      fairUseUsage: { dateIso: '2026-12-22', readsToday: 30000, writesToday: 8000 }
    }
  ];
}

function makeLogs(): VendorChangeLog[] {
  return [
    {
      id: 'vcl-67-1',
      actorUid: 'v-admin-67',
      actorName: 'Vendor Admin',
      actorRole: 'vendor_super_admin',
      timestamp: '2026-12-22T14:00:00+05:30',
      targetType: 'TENANT_STATUS',
      targetId: 't-shop-2',
      targetName: 'Shree Ganesh Agencies',
      field: 'status',
      oldValue: 'ACTIVE',
      newValue: 'SUSPENDED',
      reason: 'Subscription payment overdue after reminder'
    },
    {
      id: 'vcl-67-2',
      actorUid: 'v-admin-67',
      actorName: 'Vendor Admin',
      actorRole: 'vendor_super_admin',
      timestamp: '2026-12-22T15:00:00+05:30',
      targetType: 'MAINTENANCE',
      targetId: 'global-platform-config',
      targetName: 'Platform Config',
      field: 'platformConfig',
      oldValue: 'maint=false',
      newValue: 'maint=true',
      reason: 'Scheduled commercial or platform maintenance update'
    }
  ];
}

function makeTickets(): VendorSupportTicket[] {
  return [
    {
      id: 'vt-67-1',
      ticketNumber: 'TKT-6701',
      tenantId: 't-shop-2',
      companyName: 'Shree Ganesh Agencies',
      reporterName: 'Ganesh',
      category: 'BILLING_SYNC',
      priority: 'CRITICAL',
      status: 'OPEN',
      subject: 'Sync retry needed',
      assignedTo: 'Support Desk',
      createdAt: '2026-12-22T10:00:00+05:30',
      updatedAt: '2026-12-22T10:00:00+05:30'
    }
  ];
}

describe('Phase 67: No-Code Tablet Vendor Console Polish (Live vs Demo Banner, System Health Overview, Safe Confirmations w/ Quick Reasons, Searchable Audit History & Tablet Usability)', () => {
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
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Clearly distinguishes Live Production Data from Demonstration Data in both English and Devanagari Hinglish', () => {
    const demoMeta = buildVendorEnvironmentMeta(true);
    const liveMeta = buildVendorEnvironmentMeta(false);

    expect(demoMeta.mode).toBe('DEMO');
    expect(demoMeta.badgeEn).toContain('DEMO DATA');
    expect(hasDevanagariScript(demoMeta.badgeHinglish)).toBe(true);
    expect(hasRomanHindiWords(demoMeta.descriptionHinglish)).toBe(false);

    expect(liveMeta.mode).toBe('LIVE');
    expect(liveMeta.badgeEn).toContain('LIVE PRODUCTION');
    expect(hasDevanagariScript(liveMeta.badgeHinglish)).toBe(true);
    expect(hasRomanHindiWords(liveMeta.descriptionHinglish)).toBe(false);

    act(() => {
      root.render(<VendorEnvironmentBanner demoMode={true} lang="hinglish" healthStatus="ATTENTION" />);
    });
    expect(container.querySelector('[data-testid="vendor-environment-banner"]')?.getAttribute('data-env-mode')).toBe('DEMO');
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => {
      root.render(<VendorEnvironmentBanner demoMode={false} lang="en" healthStatus="HEALTHY" />);
    });
    expect(container.querySelector('[data-testid="vendor-environment-banner"]')?.getAttribute('data-env-mode')).toBe('LIVE');
    expect(container.textContent).toContain('LIVE PRODUCTION');
  });

  it('2. Computes System Health metrics (Spark quota, sync errors, unsynced bills, version drift & maintenance) and filters/exports Audit History', () => {
    const orgs = makeOrgs();
    const health = computeVendorSystemHealth({
      organisations: orgs,
      platformConfig: { ...DEFAULT_PLATFORM_CONFIG, latestAppVersion: '67.0.0-vendor-console-admin-ux' },
      tickets: makeTickets(),
      todayIso: '2026-12-22'
    });

    expect(health.sparkReadsToday).toBe(38000);
    expect(health.sparkReadPercent).toBe(76);
    expect(health.sparkStatus).toBe('WARNING_70');
    expect(health.totalSyncErrors).toBe(3);
    expect(health.totalUnsyncedBills).toBe(7);
    expect(health.outdatedTenantsCount).toBe(1);
    expect(health.openCriticalTicketsCount).toBe(1);
    expect(health.overallStatus).toBe('ATTENTION');

    const logs = makeLogs();
    expect(filterVendorAuditHistory(logs, { category: 'CUSTOMERS' })).toHaveLength(1);
    expect(filterVendorAuditHistory(logs, { category: 'PLATFORM' })).toHaveLength(1);
    expect(filterVendorAuditHistory(logs, { query: 'Ganesh' })).toHaveLength(1);

    const csv = buildVendorAuditHistoryCsv(logs);
    expect(csv).toContain('Timestamp (IST),Actor,Role,Category');
    expect(csv).toContain('Shree Ganesh Agencies');
  });

  it('3. Enforces Safe Confirmations with 1-tap quick reasons, double-check checkbox for high-risk actions, and audit callback', async () => {
    expect(validateSafeConfirmationInput({ reason: 'ok', requireDoubleCheck: true, doubleChecked: true }).ok).toBe(false);
    expect(validateSafeConfirmationInput({ reason: 'Valid reason here', requireDoubleCheck: true, doubleChecked: false }).ok).toBe(false);
    expect(validateSafeConfirmationInput({ reason: 'Valid reason here', requireDoubleCheck: true, doubleChecked: true }).ok).toBe(true);
    expect(SENSITIVE_ACTION_QUICK_REASONS.length).toBeGreaterThanOrEqual(4);

    const org = makeOrgs()[0];
    let executedStatus = '';
    let auditedReason = '';
    const req = buildSuspendConfirmRequest(org, (nextOrg) => {
      executedStatus = nextOrg.status;
    });

    act(() => {
      root.render(
        <VendorSafeConfirmModal
          request={req}
          demoMode={false}
          lang="hinglish"
          onClose={() => {}}
          onCompleted={(r) => { auditedReason = r; }}
        />
      );
    });

    expect(container.querySelector('[data-testid="safe-confirm-env-badge"]')?.textContent).toContain('लाइव');
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Submitting without reason/checkbox -> shows alert, does NOT execute!
    await act(async () => {
      (container.querySelector('[data-testid="safe-confirm-submit-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="safe-confirm-error"]')).not.toBeNull();
    expect(executedStatus).toBe('');

    // Tap 1-tap Quick Reason chip + double-check checkbox -> executes & logs audit reason!
    act(() => {
      (container.querySelector('[data-testid="safe-confirm-quick-reason-payment_overdue"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="safe-confirm-double-check"]') as HTMLInputElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="safe-confirm-submit-btn"]') as HTMLButtonElement).click();
    });
    expect(executedStatus).toBe('SUSPENDED');
    expect(auditedReason.length).toBeGreaterThanOrEqual(5);
  });

  it('4. Renders polished OwnerConsolePanel with Live/Demo Banner, collapsed Advanced Customer Controls, System Health & Audit History, Tablet Quick Nav, guide doc & lazy chunk isolation', () => {
    const orgs = makeOrgs();
    const logs = makeLogs();
    const tickets = makeTickets();

    act(() => {
      root.render(
        <OwnerConsolePanel
          user={VENDOR_ADMIN}
          isSuperAdmin={true}
          vendorRole="vendor_super_admin"
          demoMode={true}
          lang="hinglish"
          organisations={orgs}
          licenseKeys={[]}
          saasBillingInvoices={[]}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          vendorLeads={[]}
          vendorTickets={tickets}
          vendorTeam={[]}
          vendorChangeLogs={logs}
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

    // Unmistakable Demo Banner & Tablet Quick Nav rendered
    expect(container.querySelector('[data-testid="vendor-environment-banner"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-tablet-quick-nav"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Customers section keeps dense legacy controls collapsed by default for tablet simplicity!
    act(() => { (container.querySelector('[data-testid="vendor-section-btn-customers"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="vendor-advanced-tenants-toggle"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-migrate-entitlements-btn"]')).toBeNull();
    act(() => { (container.querySelector('[data-testid="vendor-advanced-tenants-toggle"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="vendor-migrate-entitlements-btn"]')).not.toBeNull();

    // System Health & Safety section renders System Health Overview + Audit History Virtual List!
    act(() => { (container.querySelector('[data-testid="vendor-section-btn-settings_safety"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="vendor-system-health-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-audit-history-virtual-list"]')).not.toBeNull();

    // Standalone System Health & Tablet Quick Nav render cleanly in Hinglish
    act(() => {
      root.render(
        <div>
          <VendorSystemHealthAndAuditPanel
            lang="hinglish"
            demoMode={false}
            organisations={orgs}
            platformConfig={DEFAULT_PLATFORM_CONFIG}
            tickets={tickets}
            changeLogs={logs}
            onNotify={() => {}}
          />
          <VendorTabletQuickNav
            lang="hinglish"
            activeSection="home"
            allowedSections={['home', 'customers', 'plans_revenue', 'support_tools', 'settings_safety']}
            canViewRevenue={true}
            onSelectSection={() => {}}
          />
        </div>
      );
    });
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Verify lazy vendor-console pinning in vite.config.ts & Tablet Admin Guide doc
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('/vendorSystemHealthEngine');
    expect(viteCfg).toContain('/VendorEnvironmentBanner');
    expect(viteCfg).toContain('/VendorSafeConfirmModal');
    expect(viteCfg).toContain('/VendorSystemHealthAndAuditPanel');

    const guide = readFileSync(resolve(process.cwd(), 'VENDOR_CONSOLE_GUIDE.md'), 'utf-8');
    expect(guide).toContain('Lenovo Tab P12');
    expect(guide).toContain('LIVE PRODUCTION');
    expect(guide).toContain('Audit History');
  });
});
