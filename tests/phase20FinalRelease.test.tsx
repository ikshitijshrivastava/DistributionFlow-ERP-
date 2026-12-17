import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  addMoney,
  fromPaise,
  isBalanceExact,
  mulMoney,
  pctMoney,
  reconcileBalanceDue,
  subMoney,
  toPaise
} from '../src/lib/moneyMath';
import {
  applyPaymentToInvoices,
  buildPaymentIdempotencyKey,
  calculateAgeingBuckets,
  reversePaymentReceipt
} from '../src/lib/orderToCashEngine';
import { toProductCatalogItem, toStockAvailabilityItem } from '../src/lib/stakeholderIsolationEngine';
import { buildDoubleEntryLedger, computeTrialBalance } from '../src/lib/accountingEngine';
import { buildCashbookLedger, computeProfitAndLoss } from '../src/lib/cashbookAndStockAuditEngine';
import { computeGstr3bSummary } from '../src/lib/payablesAndGstr3bEngine';
import { buildGstr1B2BCsv, buildGstr1Summary } from '../src/lib/enterpriseOpsEngine';
import { generateTallyReceiptXml, generateTallySalesVoucherXml } from '../src/lib/erpIntegrationEngine';
import { buildRetailerLedger } from '../src/lib/bulkOpsEngine';
import { t } from '../src/lib/i18n';
import { CollectionsPanel, ProcurementPanel } from '../src/components/ProcurementCollectionsPanels';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_INVOICES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { AppLanguage, PaymentReceipt, UserProfile } from '../src/types/domain';

describe('Phase 20: Integer-Paise Math, Payment Reversal, Non-Cost Catalog, 100% 4-Language Parity & Hardened Rules', () => {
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

  it('eliminates IEEE-754 floating-point drift using exact integer-paise arithmetic', () => {
    expect(toPaise(0.1) + toPaise(0.2)).toBe(30);
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subMoney(10000, 3333.33)).toBe(6666.67);
    expect(mulMoney(19.99, 3)).toBe(59.97);
    expect(pctMoney(1273, 9)).toBe(114.57);
    expect(reconcileBalanceDue(14800, 4800.25)).toBe(9999.75);
    expect(isBalanceExact(14800, 4800.25, 9999.75)).toBe(true);
    expect(isBalanceExact(14800, 4800.25, 9999.74)).toBe(false);
    expect(fromPaise(123456)).toBe(1234.56);
  });

  it('links receipts to allocated invoices, prevents duplicates via idempotency keys, and reverses payments cleanly across all ledgers', () => {
    const key1 = buildPaymentIdempotencyKey('ret-01', 5000, 'UTR-12345', '2026-12-15');
    const key2 = buildPaymentIdempotencyKey('ret-01', 5000.0, ' utr-12345 ', '2026-12-15');
    expect(key1).toBe(key2);

    const { updatedInvoices, allocatedInvoiceIds } = applyPaymentToInvoices(DEMO_INVOICES, 'ret-01', 5000);
    expect(allocatedInvoiceIds).toEqual(['inv-01']);
    expect(updatedInvoices[0]).toMatchObject({ amountPaid: 5000, balanceDue: 9800, status: 'PARTIAL' });
    expect(isBalanceExact(updatedInvoices[0].grandTotal, updatedInvoices[0].amountPaid, updatedInvoices[0].balanceDue)).toBe(true);

    const postedReceipt: PaymentReceipt = {
      id: 'rcpt-rev-test',
      receiptNumber: 'RCPT/26-27/099',
      retailerId: 'ret-01',
      invoiceId: 'inv-01',
      allocatedInvoiceIds,
      amount: 5000,
      mode: 'UPI',
      referenceNo: 'UTR-12345',
      date: '2026-12-15',
      collectedBy: 'Accountant',
      collectedByUid: 'acc-1',
      idempotencyKey: key1,
      reconciliationStatus: 'RECONCILED'
    };

    const retAfterPay = [{ ...DEMO_RETAILERS[0], outstandingBalance: DEMO_RETAILERS[0].outstandingBalance - 5000 }];
    const rev = reversePaymentReceipt(postedReceipt, updatedInvoices, retAfterPay, 'Accountant', 'Cheque bounced');

    expect(rev.reversedReceipt.reconciliationStatus).toBe('REVERSED');
    expect(rev.reversedReceipt.reversalReason).toBe('Cheque bounced');
    expect(rev.updatedInvoices[0]).toMatchObject({ amountPaid: 0, balanceDue: 14800, status: 'UNPAID' });
    expect(rev.updatedRetailer?.outstandingBalance).toBe(DEMO_RETAILERS[0].outstandingBalance);

    const je = buildDoubleEntryLedger({
      invoices: rev.updatedInvoices,
      creditNotes: [],
      payments: [rev.reversedReceipt],
      purchaseInvoices: [],
      debitNotes: [],
      supplierPayments: [],
      expenses: [],
      products: DEMO_PRODUCTS
    });
    expect(je.some((e) => e.sourceType === 'RETAILER_PAYMENT')).toBe(false);
    expect(computeTrialBalance(je).isBalanced).toBe(true);
    expect(buildCashbookLedger([rev.reversedReceipt], [], [], DEMO_RETAILERS).totalInflow).toBe(0);
    expect(buildRetailerLedger(DEMO_RETAILERS[0], rev.updatedInvoices, [rev.reversedReceipt], []).totalCredit).toBe(0);
  });

  it('strips purchasePrice completely from non-cost product_catalog and stock_availability projections', () => {
    const catItem = toProductCatalogItem(DEMO_PRODUCTS[0]) as unknown as Record<string, unknown>;
    const stockItem = toStockAvailabilityItem(DEMO_BATCHES[0]) as unknown as Record<string, unknown>;
    expect('purchasePrice' in catItem).toBe(false);
    expect('purchasePrice' in stockItem).toBe(false);
    expect(catItem.sellingPrice).toBe(DEMO_PRODUCTS[0].sellingPrice);
    expect(stockItem.qtyAvailable).toBe(DEMO_BATCHES[0].qtyAvailable);
  });

  it('verifies 100% 4-language key parity (EN, HI, KN, TA) across all operational UI strings', () => {
    const i18nSrc = readFileSync(resolve(process.cwd(), 'src/lib/i18n.ts'), 'utf-8');
    const enMatch = i18nSrc.match(/  en: \{([\s\S]*?)\n  \},\n  hi:/);
    expect(enMatch).not.toBeNull();
    const enKeys = Array.from((enMatch?.[1] ?? '').matchAll(/^    ([a-zA-Z0-9_]+):/gm)).map((m) => m[1]);
    expect(enKeys.length).toBeGreaterThanOrEqual(60);

    const langs: AppLanguage[] = ['en', 'hi', 'kn', 'ta'];
    for (const lang of langs) {
      for (const k of enKeys) {
        const val = t(lang, k);
        expect(val).toBeTruthy();
        expect(val).not.toBe(k);
      }
    }
  });

  it('renders localized Procurement & Collections panels with Payment Reversal controls and validates Phase 20 rules & Vitest config', () => {
    const owner: UserProfile = {
      uid: 'u-own', email: 'own@test.in', displayName: 'Owner', role: 'distributor_owner',
      tenantId: 't1', branchIds: ['br-blr-01'], territoryIds: [], active: true
    };
    const postedRcpt: PaymentReceipt = {
      id: 'rcpt-1', receiptNumber: 'RCPT/26-27/001', retailerId: 'ret-01', amount: 2500,
      mode: 'UPI', referenceNo: 'UTR-555', date: '2026-12-15', collectedBy: 'Owner',
      reconciliationStatus: 'RECONCILED'
    };

    act(() => {
      root.render(
        <ProcurementPanel
          user={owner}
          lang="hi"
          principals={DEMO_PRINCIPALS}
          products={DEMO_PRODUCTS}
          purchaseOrders={DEMO_PURCHASE_ORDERS}
          onOpenCreatePO={() => {}}
          onConfirmGrn={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('खरीद ऑर्डर और स्टॉक प्राप्ति');

    act(() => {
      root.render(
        <CollectionsPanel
          user={owner}
          lang="ta"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          retailers={DEMO_RETAILERS}
          payments={[postedRcpt]}
          ageing={calculateAgeingBuckets(DEMO_INVOICES, '2026-12-15')}
          payRetailerId="ret-01"
          setPayRetailerId={() => {}}
          payAmount={2500}
          setPayAmount={() => {}}
          payMode="UPI"
          setPayMode={() => {}}
          payRef="UTR-555"
          setPayRef={() => {}}
          onRecordPayment={() => {}}
          onReconcilePendingReceipt={() => {}}
          onReversePayment={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('கடைக்காரர் வசூல் பதிவு செய்');
    expect(container.textContent).toContain('ரத்து செய் (Reverse)');

    const vitestCfg = readFileSync(resolve(process.cwd(), 'vitest.config.ts'), 'utf-8');
    expect(vitestCfg).toContain('tests/**/*.emulator.test.ts');

    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain('function isMoneyBalanced(grandTotal, amountPaid, balanceDue)');
    expect(rulesText).toContain('function validSalesOrderTransition(oldStatus, newStatus)');
    expect(rulesText).toContain('match /product_catalog/{skuId}');
    expect(rulesText).toContain("!('purchasePrice' in request.resource.data)");
    expect(rulesText).not.toContain("resource.data.assignedUid == ''");
  });

  it('excludes CANCELLED invoices across GSTR-1, GSTR-3B, P&L, Party Ledger & Tally XML, includes Output GST Cess, and excludes PENDING/REVERSED receipts from Tally', () => {
    const activeInv = {
      ...DEMO_INVOICES[0],
      id: 'inv-act',
      invoiceNumber: 'INV/ACT/001',
      totalCess: 50,
      grandTotal: 14850,
      balanceDue: 14850
    };
    const cancelledInv = {
      ...DEMO_INVOICES[0],
      id: 'inv-can',
      invoiceNumber: 'INV/CAN/002',
      status: 'CANCELLED' as const,
      balanceDue: 0
    };

    // GSTR-3B must ignore CANCELLED invoice
    const g3b = computeGstr3bSummary([activeInv, cancelledInv], [], [], []);
    expect(g3b.grossOutputCgst).toBe(activeInv.totalCgst);
    expect(g3b.grossOutputCess).toBe(50);

    // P&L must ignore CANCELLED invoice
    const pnl = computeProfitAndLoss([activeInv, cancelledInv], [], DEMO_PRODUCTS, []);
    expect(pnl.grossTaxableSales).toBe(activeInv.totalTaxableValue);

    // GSTR-1 Summary & B2B CSV must ignore CANCELLED invoice
    const g1 = buildGstr1Summary([activeInv, cancelledInv], []);
    expect(g1.b2bInvoices.map((i) => i.invoiceNumber)).toEqual(['INV/ACT/001']);
    const b2bCsv = buildGstr1B2BCsv([activeInv, cancelledInv]);
    expect(b2bCsv).toContain('INV/ACT/001');
    expect(b2bCsv).not.toContain('INV/CAN/002');

    // Party Ledger must ignore CANCELLED invoice
    const ledger = buildRetailerLedger(DEMO_RETAILERS[0], [activeInv, cancelledInv], [], []);
    expect(ledger.entries).toHaveLength(1);
    expect(ledger.closingBalance).toBe(14850);

    // Tally Sales XML excludes CANCELLED and includes Output GST Cess
    const salesXml = generateTallySalesVoucherXml([activeInv, cancelledInv], 'Sharma Distributors');
    expect(salesXml).toContain('INV/ACT/001');
    expect(salesXml).not.toContain('INV/CAN/002');
    expect(salesXml).toContain('Output GST Cess');

    // Tally Receipt XML excludes PENDING_RECONCILIATION & REVERSED receipts
    const rcpts: PaymentReceipt[] = [
      { id: 'r1', receiptNumber: 'RCPT/OK', retailerId: 'ret-01', amount: 1000, mode: 'UPI', referenceNo: 'U1', date: '2026-12-15', collectedBy: 'Acc', reconciliationStatus: 'RECONCILED' },
      { id: 'r2', receiptNumber: 'RCPT/PEND', retailerId: 'ret-01', amount: 2000, mode: 'CASH', referenceNo: 'C1', date: '2026-12-15', collectedBy: 'Rep', reconciliationStatus: 'PENDING_RECONCILIATION' },
      { id: 'r3', receiptNumber: 'RCPT/REV', retailerId: 'ret-01', amount: 3000, mode: 'UPI', referenceNo: 'U2', date: '2026-12-15', collectedBy: 'Acc', reconciliationStatus: 'REVERSED' }
    ];
    const rcptXml = generateTallyReceiptXml(rcpts, DEMO_RETAILERS, 'Sharma Distributors');
    expect(rcptXml).toContain('RCPT/OK');
    expect(rcptXml).not.toContain('RCPT/PEND');
    expect(rcptXml).not.toContain('RCPT/REV');
  });
});
