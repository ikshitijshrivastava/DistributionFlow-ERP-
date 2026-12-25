import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildVendorCommercialMisCsv,
  computeVendorCommercialCommandSnapshot
} from '../src/lib/vendorCommercialCommandEngine';
import { VendorCommercialCommandPanel } from '../src/components/VendorCommercialCommandPanel';
import { InlineReasonModal } from '../src/components/InlineReasonModal';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  PlatformCommercialConfig,
  SaasBillingInvoice,
  TenantOrganisation,
  VendorSupportTicket
} from '../src/types/domain';

const BASE_NOW_MS = Date.parse('2026-12-25T10:00:00+05:30');

const TEST_ORGS_93: TenantOrganisation[] = [
  {
    tenantId: 'ten-paid-renew',
    companyName: 'Alpha FMCG Distributors',
    gstin: '29ALPHA1234F1Z1',
    stateCode: '29',
    ownerEmail: 'alpha@dist.in',
    ownerPhone: '9876543210',
    planId: 'GROWTH',
    status: 'ACTIVE',
    accessExpiresAtMs: BASE_NOW_MS + 4 * 86400000,
    activeUsersCount: 6,
    warehousesCount: 2,
    monthlyInvoicesCount: 420,
    createdAt: '2026-01-10'
  },
  {
    tenantId: 'ten-paid-xsell',
    companyName: 'Beta Wholesale Hub',
    gstin: '29BETAW1234F1Z2',
    stateCode: '29',
    ownerEmail: 'beta@dist.in',
    ownerPhone: '9876500001',
    planId: 'ENTERPRISE',
    status: 'ACTIVE',
    accessExpiresAtMs: BASE_NOW_MS + 180 * 86400000,
    activeUsersCount: 10,
    warehousesCount: 3,
    monthlyInvoicesCount: 950,
    createdAt: '2026-02-15'
  },
  {
    tenantId: 'ten-trial-soon',
    companyName: 'Gamma Kirana Mart',
    gstin: '29GAMMA1234F1Z3',
    stateCode: '29',
    ownerEmail: 'gamma@shop.in',
    ownerPhone: '9876500002',
    planId: 'TRIAL',
    status: 'TRIAL',
    accessExpiresAtMs: BASE_NOW_MS + 2 * 86400000,
    activeUsersCount: 2,
    warehousesCount: 1,
    monthlyInvoicesCount: 45,
    createdAt: '2026-12-12'
  },
  {
    tenantId: 'ten-susp-01',
    companyName: 'Delta Traders',
    gstin: '29DELTA1234F1Z4',
    stateCode: '29',
    ownerEmail: 'delta@dist.in',
    planId: 'STARTER',
    status: 'SUSPENDED',
    suspendedReason: 'Invoice overdue',
    activeUsersCount: 2,
    warehousesCount: 1,
    monthlyInvoicesCount: 10,
    createdAt: '2026-03-01'
  }
];

const TEST_INVOICES_93: SaasBillingInvoice[] = [
  {
    id: 'sub-inv-93-1',
    invoiceNumber: 'SAAS/26-27/093',
    tenantId: 'ten-paid-xsell',
    companyName: 'Beta Wholesale Hub',
    planId: 'ENTERPRISE',
    billingCycleDays: 30,
    baseAmountINR: 4999,
    gstAmountINR: 900,
    totalAmountINR: 5899,
    paymentMode: 'UPI',
    referenceNo: 'UTR93001',
    paidDate: '2026-12-20',
    status: 'PAID'
  }
];

const TEST_TICKETS_93: VendorSupportTicket[] = [
  {
    id: 'tkt-93-1',
    ticketNumber: 'REQ-93001',
    tenantId: 'ten-paid-xsell',
    companyName: 'Beta Wholesale Hub',
    reporterName: 'Beta Owner',
    category: 'LICENSE_QUOTA',
    priority: 'HIGH',
    status: 'OPEN',
    subject: 'Enable locked module: RetailFlow POS',
    assignedTo: 'Vendor Support',
    requestType: 'MODULE_ENABLE_REQUEST',
    requestedFeature: 'PRODUCT_RETAILFLOW',
    requestedModuleTitle: 'RetailFlow POS',
    approvalStatus: 'PENDING',
    createdAt: '2026-12-25',
    updatedAt: '2026-12-25'
  }
];

const TEST_CFG_93: PlatformCommercialConfig = {
  id: 'global',
  platformBrandName: 'DistributionFlow Suite',
  ownerSupportPhone: '9876543210',
  ownerSupportEmail: 'support@distflow.in',
  ownerUpiId: 'distflow@upi',
  defaultTrialDays: 14,
  allowPublicSignups: true,
  maintenanceMode: false,
  globalAnnouncement: ''
};

describe('Phase 93 (Full E2E Audit Fixes: Live RetailFlow Sync & Data Isolation, Zero Native Prompts, Phone Polish & Vendor Commercial Command Center)', () => {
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

  it('1. Computes accurate MRR, ARR, ARPU, Trial Conversion, Revenue At Risk, Cross-Sell Pipeline, Action Queue & CSV-safe MIS export', () => {
    const snap = computeVendorCommercialCommandSnapshot({
      organisations: TEST_ORGS_93,
      invoices: TEST_INVOICES_93,
      tickets: TEST_TICKETS_93,
      platformConfig: TEST_CFG_93,
      nowMs: BASE_NOW_MS
    });

    // Paid: GROWTH (2499) + ENTERPRISE (4999) = 7498 MRR
    expect(snap.activePaidCount).toBe(2);
    expect(snap.activeTrialCount).toBe(1);
    expect(snap.suspendedCount).toBe(1);
    expect(snap.mrrINR).toBe(7498);
    expect(snap.projectedArrINR).toBe(7498 * 12);
    expect(snap.arpuINR).toBe(3749);
    expect(snap.trialConversionRatePct).toBe(67);
    // Revenue at risk: Alpha renewal due in 4d (2499) + Delta suspended (999) = 3498
    expect(snap.revenueAtRiskINR).toBe(3498);
    expect(snap.crossSellOpportunityINR).toBe(799);
    expect(snap.governancePosture.pendingModuleRequestsCount).toBe(1);
    expect(snap.actionQueue.length).toBe(4);
    expect(snap.actionQueue[0].kind).toBe('REACTIVATE_SUSPENDED');
    expect(snap.actionQueue[1].kind).toBe('TRIAL_ENDING');
    expect(snap.actionQueue[2].kind).toBe('RENEWAL_DUE');
    expect(snap.actionQueue[2].whatsappUrlEn).toContain('distflow%40upi');

    const csv = buildVendorCommercialMisCsv(snap);
    expect(csv).toContain('Monthly Recurring Revenue (MRR INR)');
    expect(csv).toContain('7498');
    expect(csv).toContain('Alpha FMCG Distributors');
  });

  it('2. Renders VendorCommercialCommandPanel cleanly in English and Devanagari Hinglish with 1-tap filters & Customer 360 jump', () => {
    let opened360 = '';
    act(() => {
      root.render(
        <VendorCommercialCommandPanel
          lang="hinglish"
          organisations={TEST_ORGS_93}
          invoices={TEST_INVOICES_93}
          tickets={TEST_TICKETS_93}
          platformConfig={TEST_CFG_93}
          canViewRevenue={true}
          onOpenCustomer360={(tid) => { opened360 = tid; }}
          onJumpToSection={() => {}}
        />
      );
    });

    const panel = container.querySelector('[data-testid="vendor-commercial-command-panel"]');
    expect(panel).not.toBeNull();
    expect(hasDevanagariScript(panel?.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(panel?.textContent || '')).toBe(false);

    // Filter to Renewals only
    act(() => { (container.querySelector('[data-testid="vendor-cmd-filter-RENEWAL_DUE"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="vendor-cmd-action-ten-paid-renew"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-cmd-action-ten-susp-01"]')).toBeNull();

    // Click 360 button
    act(() => { (container.querySelector('[data-testid="vendor-cmd-360-ten-paid-renew"]') as HTMLButtonElement).click(); });
    expect(opened360).toBe('ten-paid-renew');
  });

  it('3. InlineReasonModal validates minimum reason length, supports optional numeric input, and eliminates native window.prompt dialogs', () => {
    let confirmedReason = '';
    let confirmedCharges: number | undefined;
    act(() => {
      root.render(
        <InlineReasonModal
          open={true}
          lang="en"
          testId="test-reason-modal"
          titleEn="Record Cheque Bounce"
          titleHinglish="चेक बाउंस दर्ज करें"
          defaultReason="No"
          minLength={3}
          numericField={{
            labelEn: 'Bank charges',
            labelHinglish: 'बैंक चार्ज',
            defaultValue: 250,
            min: 0
          }}
          onConfirm={(r, n) => { confirmedReason = r; confirmedCharges = n; }}
          onCancel={() => {}}
        />
      );
    });

    // Too-short reason is blocked with inline alert
    act(() => { (container.querySelector('[data-testid="test-reason-modal-confirm"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="test-reason-modal-error"]')).not.toBeNull();
    expect(confirmedReason).toBe('');

    // Valid reason + numeric value submits cleanly
    const inp = container.querySelector('[data-testid="test-reason-modal-input"]') as HTMLInputElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(inp, 'Insufficient funds');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => { (container.querySelector('[data-testid="test-reason-modal-confirm"]') as HTMLButtonElement).click(); });
    expect(confirmedReason).toBe('Insufficient funds');
    expect(confirmedCharges).toBe(250);
  });

  it('4. Verifies Live RetailFlow data isolation, wired cloud sync, zero dead handlers & zero native window.prompt calls across critical files', () => {
    const rfca = readFileSync(resolve(process.cwd(), 'src/RetailFlowCashierApp.tsx'), 'utf-8');
    expect(rfca).toContain('onSyncRetailDoc=');
    expect(rfca).toContain('upsertVendorTicketInFirestore');
    expect(rfca).toContain("window.addEventListener('online'");
    expect(rfca).not.toContain('onNavigateTab={() => {}}');

    const awv = readFileSync(resolve(process.cwd(), 'src/components/AppWorkspaceViews.tsx'), 'utf-8');
    expect(awv).toContain('onSyncRetailDoc=');

    for (const rel of [
      'src/components/VendorOrgModules.tsx',
      'src/components/AccountingPanel.tsx',
      'src/components/GstBillingPanel.tsx',
      'src/components/ProcurementCollectionsPanels.tsx'
    ]) {
      expect(readFileSync(resolve(process.cwd(), rel), 'utf-8')).not.toContain('window.prompt(');
    }

    const rcp = readFileSync(resolve(process.cwd(), 'src/components/retail/RetailPosCartPane.tsx'), 'utf-8');
    expect(rcp).toContain('grid-cols-3 sm:grid-cols-5');
  });
});
