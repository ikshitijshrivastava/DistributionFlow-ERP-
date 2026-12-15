import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  computeHistoryCutoffDate,
  computeHistoryCutoffIso,
  formatHistoryWindowLabel,
  formatLoadOlderButtonLabel,
  getDailyFirestoreReads,
  getNextHistoryWindow,
  recordFirestoreReads,
  resetDailyReadsStore,
  SPARK_DAILY_READ_LIMIT
} from '../src/lib/sparkQuotaEngine';
import { buildGstInvoicePdfModel } from '../src/lib/invoicePdfGenerator';
import { buildWhatsAppInvoiceUrl } from '../src/lib/enterpriseOpsEngine';
import { GstBillingPanel } from '../src/components/GstBillingPanel';
import { AppTopHeader } from '../src/components/AppTopHeader';
import { AuditTrailPanel } from '../src/components/AuditTrailPanel';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_AUDIT_LOGS,
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS,
  DEMO_SCHEMES
} from '../src/data/demoData';
import { GSTInvoice, UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-spark-test',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 21 Spark Free-Tier Quota, React.lazy Split, A4 GST PDF + UPI QR & WhatsApp Share', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    resetDailyReadsStore();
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

  it('computes 90-day date cutoffs, progressive Load Older steps (90 -> 180 -> 365 -> All), and tracks daily Spark reads accurately', () => {
    expect(computeHistoryCutoffDate(90, '2026-12-15')).toBe('2026-09-16');
    expect(computeHistoryCutoffIso(90, '2026-12-15')).toBe('2026-09-16T00:00:00.000Z');
    expect(computeHistoryCutoffDate(null, '2026-12-15')).toBeNull();

    expect(getNextHistoryWindow(90)).toBe(180);
    expect(getNextHistoryWindow(180)).toBe(365);
    expect(getNextHistoryWindow(365)).toBeNull();
    expect(getNextHistoryWindow(null)).toBeNull();

    expect(formatHistoryWindowLabel(90)).toBe('Last 90 Days');
    expect(formatHistoryWindowLabel(null)).toBe('All History');
    expect(formatLoadOlderButtonLabel(90)).toBe('Load Older (180d)');
    expect(formatLoadOlderButtonLabel(365)).toBe('Load Older (All History)');
    expect(formatLoadOlderButtonLabel(null)).toBeNull();

    // Daily reads tracking against 50,000 Spark limit
    expect(getDailyFirestoreReads('tenant-spark-test', '2026-12-15').reads).toBe(0);
    recordFirestoreReads('tenant-spark-test', 1200, '2026-12-15');
    recordFirestoreReads('tenant-spark-test', 300, '2026-12-15');
    const snap = getDailyFirestoreReads('tenant-spark-test', '2026-12-15');
    expect(snap.reads).toBe(1500);
    expect(snap.limit).toBe(SPARK_DAILY_READ_LIMIT);
    expect(snap.percentUsed).toBe(3);
    expect(snap.status).toBe('SAFE');

    recordFirestoreReads('tenant-spark-test', 40000, '2026-12-15');
    expect(getDailyFirestoreReads('tenant-spark-test', '2026-12-15').status).toBe('HIGH');
  });

  it('builds complete A4 GST Invoice PDF model (Seller/Buyer GSTIN, HSN Summary, Tax Split, Amount in Words & UPI QR Link) and WhatsApp share URL', () => {
    const richInvoice: GSTInvoice = {
      ...DEMO_INVOICES[0],
      lines: [
        {
          skuId: 'sku-01',
          skuName: 'FreshGlow Bath Soap 100g',
          hsnCode: '34011190',
          qty: 10,
          freeQty: 0,
          unitPrice: 134,
          discountPercent: 5,
          discountAmount: 67,
          taxableValue: 1273,
          gstRate: 18,
          cessRate: 0,
          cgstAmount: 114.57,
          sgstAmount: 114.57,
          igstAmount: 0,
          cessAmount: 0,
          lineTotal: 1502.14
        }
      ],
      totalTaxableValue: 1273,
      totalCgst: 114.57,
      totalSgst: 114.57,
      totalIgst: 0,
      grandTotal: 1502,
      balanceDue: 1502
    };

    const model = buildGstInvoicePdfModel(richInvoice, DEFAULT_DEMO_COMPANY_SETTINGS, DEMO_RETAILERS[0]);
    expect(model.filename).toBe('GST-Invoice-INV-26-27-001.pdf');
    expect(model.sellerGstin).toBe('29AABCU9603R1ZM');
    expect(model.buyerGstin).toBe('29AABCS1234F1Z2');
    expect(model.hsnRows).toHaveLength(1);
    expect(model.hsnRows[0].hsnCode).toBe('34011190');
    expect(model.totalCgst).toBe(114.57);
    expect(model.totalSgst).toBe(114.57);
    expect(model.amountInWords).toContain('Rupees');
    expect(model.upiPayLink.startsWith('upi://pay?')).toBe(true);
    expect(model.upiPayLink).toContain('pa=sharmadist%40hdfcbank');
    expect(model.upiPayLink).toContain('am=1502.00');

    // Share on WhatsApp URL includes short message + UPI pay link
    const waUrl = buildWhatsAppInvoiceUrl(DEMO_RETAILERS[0].phone, richInvoice, DEFAULT_DEMO_COMPANY_SETTINGS);
    expect(waUrl.startsWith('https://wa.me/919845123456?text=')).toBe(true);
    const decoded = decodeURIComponent(waUrl);
    expect(decoded).toContain('INV/26-27/001');
    expect(decoded).toContain('29AABCU9603R1ZM');
    expect(decoded).toContain('upi://pay?');
  });

  it('shows Daily Reads Used indicator ONLY to Distributor Owner in AppTopHeader (hidden from Sales Rep)', () => {
    const reads = { date: '2026-12-15', reads: 420, limit: 50000, percentUsed: 0.8, status: 'SAFE' as const };

    act(() => {
      root.render(
        <AppTopHeader
          user={makeUser('distributor_owner')}
          lang="en"
          activeCompanyTitle="Sharma Distributors"
          stateCode="29"
          demoMode={false}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={true}
          syncStatus="CLOUD_LIVE"
          dailyReads={reads}
          alertsCount={0}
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
    expect(container.querySelector('[data-testid="spark-daily-reads-badge"]')?.textContent).toContain('Reads: 420 / 50k');

    // Sales Rep MUST NOT see owner Spark read telemetry
    act(() => {
      root.render(
        <AppTopHeader
          user={makeUser('sales_rep')}
          lang="en"
          activeCompanyTitle="Sharma Distributors"
          stateCode="29"
          demoMode={false}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={true}
          syncStatus="CLOUD_LIVE"
          dailyReads={reads}
          alertsCount={0}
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
    expect(container.querySelector('[data-testid="spark-daily-reads-badge"]')).toBeNull();
  });

  it('renders Download PDF, Share on WhatsApp & Load Older buttons on GstBillingPanel & AuditTrailPanel, and verifies React.lazy splitting', () => {
    let olderClicked = 0;
    act(() => {
      root.render(
        <GstBillingPanel
          user={makeUser('distributor_owner')}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={DEMO_SCHEMES}
          invoices={DEMO_INVOICES}
          creditNotes={[]}
          onCreateInvoice={async () => DEMO_INVOICES[0]}
          onCreateCreditNote={async () => true}
          historyWindowDays={90}
          onLoadOlderHistory={() => { olderClicked += 1; }}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Download PDF');
    expect(container.textContent).toContain('Share on WhatsApp');
    expect(container.textContent).toContain('Last 90 Days');
    expect(container.textContent).toContain('Load Older (180d)');

    const loadOlderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Load Older (180d)')
    );
    expect(loadOlderBtn).toBeDefined();
    act(() => {
      loadOlderBtn?.click();
    });
    expect(olderClicked).toBe(1);

    // AuditTrailPanel also displays Last 90 Days + Load Older
    act(() => {
      root.render(
        <AuditTrailPanel
          user={makeUser('distributor_owner')}
          lang="en"
          auditLogs={DEMO_AUDIT_LOGS}
          liveCloud={true}
          recordLimit={250}
          historyWindowDays={90}
          onLoadMoreRecords={() => {}}
          onLoadOlderHistory={() => { olderClicked += 1; }}
        />
      );
    });
    expect(container.textContent).toContain('Last 90 Days');
    expect(container.textContent).toContain('Load Older (180d)');

    // Verify lazy-loading & date-limited queries in architecture
    const viewsSrc = readFileSync(resolve(process.cwd(), 'src/components/AppWorkspaceViews.tsx'), 'utf-8');
    expect(viewsSrc).toContain('lazy(() => import(');
    expect(viewsSrc).toContain('<Suspense');

    const hookSrc = readFileSync(resolve(process.cwd(), 'src/hooks/useTenantData.ts'), 'utf-8');
    expect(hookSrc).toContain("subscribeFirestoreCollectionSince<GSTInvoice>(tenantId, 'invoices'");
    expect(hookSrc).toContain("subscribeFirestoreCollectionSince<PaymentReceipt>(tenantId, 'payments'");
    expect(hookSrc).toContain("subscribeFirestoreCollectionSince<StockMovement>(tenantId, 'stock_movements'");
    expect(hookSrc).toContain("subscribeFirestoreCollectionSince<AuditLog>(tenantId, 'audit_logs'");
  });
});
