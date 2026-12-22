import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyTenantFairUseLimit,
  buildRenewalsCalendar,
  buildSimpleRevenueGstLedger,
  buildWhoToCallThisWeekList,
  clearVendorUndoForTests,
  computeCustomerHealthScore,
  computeFairUseGuardSummary,
  computeVendorHomeFourTiles,
  consumeVendorUndoSnapshot,
  createScheduledMaintenanceNotice,
  createSecondAdminApprovalRequest,
  createTargetedAnnouncementRecord,
  decideSecondAdminApproval,
  filterVendorOrganisationsByQuery,
  loadActiveVendorUndoRecords,
  parseCustomerHelpDiagnostics,
  previewChangePlanWizard,
  previewGrantProductOrTrialWizard,
  previewSuspendOrReactivateWizard,
  pushVendorUndoSnapshot,
  VENDOR_UNDO_WINDOW_MS
} from '../src/lib/vendorRedesignEngine';
import { getAllowedVendorSections } from '../src/lib/vendorConsoleEngine';
import { SAAS_PLANS } from '../src/lib/saasEngine';
import { DEFAULT_PLATFORM_CONFIG } from '../src/lib/ownerConsoleEngine';
import { OwnerConsolePanel } from '../src/components/OwnerConsolePanel';
import { VendorCustomer360Modal } from '../src/components/VendorCustomer360Modal';
import { VendorActionWizardsModal } from '../src/components/VendorActionWizardsModal';
import {
  VendorRenewalsAndLedgerView,
  VendorSafetyAndFairUsePanel,
  VendorSupportToolsPanel
} from '../src/components/VendorSupportAndFairUseTools';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  SaasBillingInvoice,
  TenantOrganisation,
  UserProfile,
  VendorSupportTicket
} from '../src/types/domain';

const VENDOR_ADMIN: UserProfile = {
  uid: 'v-admin-1',
  email: 'admin1@flowsoftwares.in',
  displayName: 'Vendor Admin One',
  role: 'distributor_owner',
  tenantId: 'vendor-parent-org',
  branchIds: [],
  territoryIds: [],
  active: true
};

function makeOrgs(): TenantOrganisation[] {
  return [
    {
      tenantId: 't-healthy',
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
      monthlyInvoicesCount: 140,
      appVersion: '64.0.0-vendor-console-redesign',
      lastActiveAt: '2026-12-22T10:00:00+05:30',
      customerType: 'RETAILER',
      createdAt: '2026-06-01T10:00:00+05:30',
      fairUseUsage: { dateIso: '2026-12-22', readsToday: 18000, writesToday: 7000 }
    },
    {
      tenantId: 't-risk-trial',
      companyName: 'Shree Ganesh Agencies',
      gstin: '27AADCG1234F1Z5',
      stateCode: '27',
      ownerEmail: 'ganesh@agencies.in',
      ownerPhone: '9822022222',
      planId: 'TRIAL',
      status: 'TRIAL',
      trialEndsAt: '2026-12-25',
      activeUsersCount: 2,
      warehousesCount: 1,
      monthlyInvoicesCount: 1,
      appVersion: '55.0.0',
      lastActiveAt: '2026-12-01T10:00:00+05:30',
      syncErrorCount: 6,
      unsyncedBillsCount: 12,
      customerType: 'DISTRIBUTOR',
      createdAt: '2026-12-01T10:00:00+05:30',
      fairUseUsage: { dateIso: '2026-12-22', readsToday: 29000, writesToday: 11500 }
    }
  ];
}

function makeInvoices(): SaasBillingInvoice[] {
  return [
    {
      id: 'sbi-1',
      invoiceNumber: 'FS-2026-001',
      tenantId: 't-healthy',
      companyName: 'Annapurna Kirana Mart',
      planId: 'GROWTH',
      billingCycle: 'MONTHLY',
      baseAmountINR: 1500,
      gstAmountINR: 270,
      totalAmountINR: 1770,
      paymentMode: 'UPI',
      paymentRef: 'UPI-6401',
      invoiceDate: '2026-12-10',
      periodStart: '2026-12-10',
      periodEnd: '2027-01-09',
      createdAt: '2026-12-10T10:00:00+05:30'
    }
  ];
}

function makeTickets(): VendorSupportTicket[] {
  return [
    {
      id: 'vt-64-1',
      ticketNumber: 'TKT-6401',
      tenantId: 't-risk-trial',
      companyName: 'Shree Ganesh Agencies',
      reporterName: 'Ganesh',
      category: 'SYNC_OFFLINE',
      priority: 'HIGH',
      status: 'OPEN',
      subject: 'Pending bills not syncing',
      assignedTo: 'Support Desk',
      createdAt: '2026-12-22T09:00:00+05:30',
      updatedAt: '2026-12-22T09:00:00+05:30'
    }
  ];
}

describe('Phase 64: Redesigned Vendor Console (4-Tile Home, Customer 360 + Advanced, 3 Wizards w/ Preview & Reason, 10-Min Undo + 2nd Admin Approval, Health Score + Who-to-Call WhatsApp, Fair-Use 70/90% Guard, Renewals + GST Ledger, Support Tools & 5 Virtualized Sections)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearVendorUndoForTests();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Computes 4 home tiles, 0-100 health scores, Who-to-Call WhatsApp list & 70%/90% Spark Fair-Use Guard limits with soft warnings', () => {
    const orgs = makeOrgs();
    const invs = makeInvoices();
    const tickets = makeTickets();

    const tiles = computeVendorHomeFourTiles({
      organisations: orgs,
      tickets,
      invoices: invs,
      latestAppVersion: '64.0.0-vendor-console-redesign',
      todayIso: '2026-12-22'
    });
    expect(tiles.customersNeedingAttentionCount).toBe(1);
    expect(tiles.trialsEndingCount).toBe(1);
    expect(tiles.requestsToAnswerCount).toBe(1);
    expect(tiles.revenueThisMonthINR).toBe(1770);
    expect(tiles.gstThisMonthINR).toBe(270);

    const healthyRep = computeCustomerHealthScore(orgs[0], '64.0.0-vendor-console-redesign', invs, '2026-12-22');
    const riskRep = computeCustomerHealthScore(orgs[1], '64.0.0-vendor-console-redesign', invs, '2026-12-22');
    expect(healthyRep.status).toBe('HEALTHY');
    expect(riskRep.status).toBe('AT_RISK');
    expect(riskRep.score).toBeLessThan(50);

    const callList = buildWhoToCallThisWeekList(orgs, '64.0.0-vendor-console-redesign', invs, '2026-12-22');
    expect(callList).toHaveLength(1);
    expect(callList[0].org.tenantId).toBe('t-risk-trial');
    expect(callList[0].whatsappUrlHinglish).toContain('https://wa.me/919822022222');

    const fairUse = computeFairUseGuardSummary(orgs, '2026-12-22');
    expect(fairUse.totalReadsToday).toBe(47000);
    expect(fairUse.projectReadPercent).toBe(94);
    expect(fairUse.projectStatus).toBe('CRITICAL_90');
    const updatedOrg = applyTenantFairUseLimit(orgs[0], {
      dailyReadLimit: 8000,
      dailyWriteLimit: 3000,
      softWarningEnabled: true
    });
    expect(updatedOrg.fairUseConfig?.dailyReadLimit).toBe(8000);
  });

  it('2. Runs all 3 Wizards with mandatory reason & customer preview, enforces 10-minute Undo & blocks self-approval on Second Vendor-Admin Approval', () => {
    const orgs = makeOrgs();

    expect(previewGrantProductOrTrialWizard({ org: orgs[1], productId: 'RETAILFLOW', trialDays: 14, reason: 'ok' }).ok).toBe(false);

    const grantRes = previewGrantProductOrTrialWizard({
      org: orgs[1],
      productId: 'RETAILFLOW',
      trialDays: 14,
      reason: 'Owner requested RetailFlow 14-day pilot',
      todayIso: '2026-12-22'
    });
    expect(grantRes.ok).toBe(true);
    if (grantRes.ok) {
      expect(grantRes.updatedOrg.customerType).toBe('BOTH');
      expect(grantRes.previewLinesEn.join(' ')).toContain('RetailFlow');
    }

    const planRes = previewChangePlanWizard({
      org: orgs[0],
      targetPlanId: 'ENTERPRISE',
      reason: 'Upgraded to multi-outlet Enterprise plan',
      effectivePlans: SAAS_PLANS,
      todayIso: '2026-12-22'
    });
    expect(planRes.ok).toBe(true);
    if (planRes.ok) {
      expect(planRes.updatedOrg.planId).toBe('ENTERPRISE');
    }

    const suspRes = previewSuspendOrReactivateWizard({
      org: orgs[0],
      nextStatus: 'SUSPENDED',
      reason: 'Invoice overdue by 30 days'
    });
    expect(suspRes.ok).toBe(true);
    if (suspRes.ok) {
      expect(suspRes.updatedOrg.status).toBe('SUSPENDED');
    }

    const now = 1_700_000_000_000;
    const snap = pushVendorUndoSnapshot({
      labelEn: 'Changed plan',
      labelHinglish: 'प्लान बदला',
      targetType: 'TENANT',
      previousTenant: orgs[0],
      nowMs: now
    });
    expect(loadActiveVendorUndoRecords(now + 5 * 60 * 1000)).toHaveLength(1);
    expect(loadActiveVendorUndoRecords(now + VENDOR_UNDO_WINDOW_MS + 1000)).toHaveLength(0);
    expect(consumeVendorUndoSnapshot(snap.id, now + 1000)?.previousTenant?.tenantId).toBe('t-healthy');

    const req = createSecondAdminApprovalRequest({
      actionType: 'PRICE_CHANGE',
      title: 'Price Change: Growth Plan',
      summary: '₹1500 -> ₹1799',
      targetId: 'growth',
      targetName: 'Growth Plan',
      reason: 'Annual pricing revision',
      requestedByUid: 'v-admin-1',
      requestedByName: 'Admin One',
      requestedByRole: 'vendor_super_admin'
    });
    expect(req.ok).toBe(true);
    if (req.ok) {
      const selfAttempt = decideSecondAdminApproval({
        approval: req.approval,
        approverUid: 'v-admin-1',
        approverName: 'Admin One',
        approverRole: 'vendor_super_admin',
        decision: 'APPROVED'
      });
      expect(selfAttempt.ok).toBe(false);

      const secondAdminOk = decideSecondAdminApproval({
        approval: req.approval,
        approverUid: 'v-admin-2',
        approverName: 'Admin Two',
        approverRole: 'vendor_commercial',
        decision: 'APPROVED'
      });
      expect(secondAdminOk.ok).toBe(true);
      if (secondAdminOk.ok) expect(secondAdminOk.updated.status).toBe('APPROVED');
    }
  });

  it('3. Builds Renewals Calendar, Revenue/GST Ledger, Help Diagnostics Parser, Targeted Announcements, Scheduled Maintenance & 5 Role-Scoped Sections', () => {
    const orgs = makeOrgs();
    const invs = makeInvoices();

    expect(getAllowedVendorSections('vendor_super_admin')).toHaveLength(5);
    expect(getAllowedVendorSections('vendor_support')).not.toContain('settings_safety');
    expect(filterVendorOrganisationsByQuery(orgs, 'Ganesh')).toHaveLength(1);

    const cal = buildRenewalsCalendar(orgs, '2026-12-22', 'hinglish');
    expect(cal[0].tenantId).toBe('t-risk-trial');
    expect(cal[0].bucket).toBe('NEXT_7_DAYS');

    const ledger = buildSimpleRevenueGstLedger(invs, '2026-12');
    expect(ledger.monthCollectedINR).toBe(1770);
    expect(ledger.totalGstINR).toBe(270);

    const diag = parseCustomerHelpDiagnostics(
      'DistributionFlow-ERP Diagnostics (No Personal Data)\nActive Product: RetailFlow\nApp Version: 58.0.0\nPlan: GROWTH (ACTIVE)\nNetwork: Offline\nOffline Queue Size: 4\nClient: Chrome on Android (800x1280)',
      '64.0.0-vendor-console-redesign'
    );
    expect(diag.valid).toBe(true);
    expect(diag.activeProduct).toBe('RetailFlow');
    expect(diag.offlineQueueSize).toBe(4);
    expect(diag.alertsEn.length).toBeGreaterThanOrEqual(2);

    const ann = createTargetedAnnouncementRecord({
      titleEn: 'GST Update',
      messageEn: 'New GSTR-1 export ready for your shop.',
      targetTenantIds: ['t-healthy'],
      createdByName: 'Vendor Admin One'
    });
    expect(ann.ok).toBe(true);

    const maint = createScheduledMaintenanceNotice({
      startIst: '2026-12-22T23:00+05:30',
      endIst: '2026-12-22T23:30+05:30',
      messageEn: 'Short maintenance tonight — offline billing continues.',
      scheduledByName: 'Vendor Admin One'
    });
    expect(maint.ok).toBe(true);
  });

  it('4. Renders 5-Section OwnerConsolePanel, Customer 360 (with collapsible Advanced), Wizards, Support Tools & Fair-Use Panel in Devanagari Hinglish (zero Roman Hindi) + verifies dual-admin firestore.rules & lazy chunk isolation', () => {
    const orgs = makeOrgs();
    const invs = makeInvoices();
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
          saasBillingInvoices={invs}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          vendorLeads={[]}
          vendorTickets={tickets}
          vendorTeam={[]}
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

    expect(container.querySelectorAll('[data-testid^="vendor-section-btn-"]')).toHaveLength(5);
    expect(container.querySelector('[data-testid="vendor-home-four-tiles"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-who-to-call-virtual-list"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => { (container.querySelector('[data-testid="vendor-section-btn-customers"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="vendor-customers-virtual-list"]')).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="open-c360-btn-t-risk-trial"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="vendor-customer-360-modal"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="customer-360-advanced-panel"]')).toBeNull();
    act(() => { (container.querySelector('[data-testid="customer-360-advanced-toggle"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="customer-360-advanced-panel"]')).not.toBeNull();

    act(() => {
      root.render(
        <div>
          <VendorCustomer360Modal
            org={orgs[1]}
            allOrganisations={orgs}
            lang="hinglish"
            actorName="Admin One"
            actorRole="vendor_super_admin"
            canManagePlans={true}
            canSuspend={true}
            effectivePlans={SAAS_PLANS}
            invoices={invs}
            changeLogs={[]}
            onClose={() => {}}
            onLaunchWizard={() => {}}
            onUpdateTenant={async () => {}}
            onNotify={() => {}}
          />
          <VendorActionWizardsModal
            kind="GRANT_PRODUCT_TRIAL"
            org={orgs[1]}
            lang="hinglish"
            effectivePlans={SAAS_PLANS}
            onClose={() => {}}
            onConfirmApply={async () => {}}
          />
          <VendorRenewalsAndLedgerView
            lang="hinglish"
            organisations={orgs}
            invoices={invs}
            canViewRevenue={true}
            onOpenCustomer360={() => {}}
            onExportRevenueCsv={() => {}}
          />
          <VendorSupportToolsPanel
            lang="hinglish"
            actorName="Admin One"
            organisations={orgs}
            platformConfig={DEFAULT_PLATFORM_CONFIG}
            canPublishBroadcasts={true}
            onSavePlatformConfig={async () => {}}
            onNotify={() => {}}
          />
          <VendorSafetyAndFairUsePanel
            lang="hinglish"
            actorUid="v-admin-1"
            actorName="Admin One"
            actorRole="vendor_super_admin"
            organisations={orgs}
            platformConfig={DEFAULT_PLATFORM_CONFIG}
            onUpdateTenant={async () => {}}
            onSavePlatformConfig={async () => {}}
            onNotify={() => {}}
          />
        </div>
      );
    });
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    expect(container.querySelector('[data-testid="vendor-renewals-virtual-list"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-fair-use-virtual-list"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-second-admin-approval-panel"]')).not.toBeNull();

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /vendor_approvals/{approvalId}');
    expect(rulesSrc).toContain('request.auth.uid != resource.data.requestedByUid');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('/vendorRedesignEngine');
    expect(viteCfg).toContain('/VendorCustomer360Modal');
  });
});
