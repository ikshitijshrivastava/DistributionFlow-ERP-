import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearLocalB2bFinanceStore,
  computeB2bPartyLedgerSummary,
  computeSharedB2bReconciliation,
  generateLinkedB2bInvoiceAndPostAccounting,
  loadLocalB2bFinanceStore,
  recordB2bPaymentSettlement,
  validateIndianGstin,
  verifyB2bGrnAndPostRetailerInventory
} from '../src/lib/b2bInvoicingAccountingEngine';
import {
  allocateB2bOrderMultiWarehouse,
  clearLocalB2bOrdersStore,
  confirmB2bOrderDeliveryPod,
  createAndSubmitB2bOrder,
  dispatchB2bOrder,
  distributorReviewB2bOrder
} from '../src/lib/b2bOrdersFulfilmentEngine';
import {
  buildSampleB2bCatalogCsv,
  clearLocalB2bCatalogStore,
  createB2bTradeScheme,
  parseB2bCatalogCsv
} from '../src/lib/b2bCatalogPricingEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import { B2bInvoicingReconciliationPanel } from '../src/components/b2b/B2bInvoicingReconciliationPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, B2bSharedOrder, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-77',
  email: 'owner@sharmafmcg.in',
  displayName: 'Sharma Dist Owner',
  role: 'distributor_owner',
  tenantId: 'dist-77-t1',
  branchIds: ['wh-1'],
  territoryIds: ['south'],
  active: true
};

const RET_USER: UserProfile = {
  uid: 'ret-77',
  email: 'owner@annapurnakirana.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'ret-77-t1',
  branchIds: ['shop-1'],
  territoryIds: [],
  active: true
};

function makeConn(): B2bBusinessConnection {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER',
    initiatorTenantId: DIST_USER.tenantId,
    initiatorBusinessName: 'Sharma FMCG Distributors',
    createdByUid: DIST_USER.uid,
    createdByName: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX',
    todayIso: '2026-12-23'
  });
  if (!inv.ok) throw new Error(inv.error);
  const acc = respondToB2bInvitation({
    invitation: inv.invitation,
    providedToken: inv.invitation.secureToken,
    responderTenantId: RET_USER.tenantId,
    responderBusinessName: 'Annapurna Kirana Mart',
    responderName: RET_USER.displayName,
    decision: 'ACCEPT',
    nowMs: inv.invitation.expiresAtMs - 1000
  });
  if (!acc.ok) throw new Error(acc.error);
  const fin = finalizeB2bConnectionApproval({
    invitation: acc.updatedInvitation,
    approverTenantId: DIST_USER.tenantId,
    approverUid: DIST_USER.uid,
    approverName: DIST_USER.displayName,
    decision: 'APPROVE',
    initialTerms: { creditLimitINR: 200000, paymentTermsDays: 14, minOrderValueINR: 500, allowPartialFulfilment: true }
  });
  if (!fin.ok || !fin.connection) throw new Error('Connection failed');
  return fin.connection;
}

describe('Phase 77 (B2B Commerce Phase E): Linked GST Invoicing, Verified GRN Stock, Double-Entry Journals, Partial Payments & Shared Reconciliation', () => {
  let container: HTMLDivElement;
  let root: Root;

  const catalog = parseB2bCatalogCsv({
    csvText: buildSampleB2bCatalogCsv(),
    distributorTenantId: DIST_USER.tenantId,
    distributorBusinessName: 'Sharma FMCG Distributors',
    actorName: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX'
  }).items;

  function runOrderToDelivered(withDamage: boolean = false): B2bSharedOrder {
    const conn = makeConn();
    const sch = createB2bTradeScheme({
      distributorTenantId: DIST_USER.tenantId,
      name: 'Buy 10 Get 1 Free Oil',
      type: 'BOGO_FREE_QTY',
      scope: 'ALL_RETAILERS',
      skuCodes: ['OIL-1L'],
      buyQty: 10,
      freeQty: 1,
      startDateIso: '2026-12-01',
      endDateIso: '2027-02-28',
      createdBy: DIST_USER.displayName
    });
    if (!sch.ok) throw new Error(sch.error);

    // Multi-GST order: Oil (5% GST + 1 free) + Soap (18% GST)
    const placed = createAndSubmitB2bOrder({
      connection: conn,
      items: [
        { catalogItem: catalog[1], qty: 10, scheme: sch.scheme }, // OIL-1L: 10*132 = 1320 @ 5% GST + 1 free
        { catalogItem: catalog[2], qty: 12 } // SOP-100: 12*32 = 384 @ 18% GST
      ],
      priceLists: [],
      paymentMode: 'BANK_TRANSFER',
      isCreditOrder: true,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    if (!placed.ok) throw new Error(placed.error);

    const acc = distributorReviewB2bOrder({ order: placed.order, actorTenantId: DIST_USER.tenantId, actorName: DIST_USER.displayName, decision: 'ACCEPT' });
    if (!acc.ok) throw new Error(acc.error);
    const alloc = allocateB2bOrderMultiWarehouse({
      order: acc.updatedOrder,
      warehouses: [{ warehouseId: 'wh-1', warehouseName: 'Central Hub', qtyBySkuCode: { 'OIL-1L': 50, 'SOP-100': 50 } }],
      allowPartialFulfilment: false,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    if (!alloc.ok) throw new Error(alloc.error);
    const disp = dispatchB2bOrder({ order: alloc.updatedOrder, actorTenantId: DIST_USER.tenantId, actorName: DIST_USER.displayName, freightChargesINR: 100 });
    if (!disp.ok) throw new Error(disp.error);
    const pod = confirmB2bOrderDeliveryPod({
      order: disp.updatedOrder,
      actorTenantId: RET_USER.tenantId,
      actorUid: RET_USER.uid,
      actorName: RET_USER.displayName,
      receivedLines: withDamage ? { 'OIL-1L': { deliveredQty: 10, damagedQty: 1 }, 'SOP-100': { deliveredQty: 12, damagedQty: 0 } } : undefined
    });
    if (!pod.ok) throw new Error(pod.error);
    return pod.updatedOrder;
  }

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bFinanceStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    clearLocalB2bCatalogStore('ALL');
    clearLocalB2bConnectionsStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Validates GSTINs, blocks accounting on unconfirmed/rejected orders, and posts multi-rate intra-state CGST+SGST & inter-state IGST with balanced journals & GRN stock', () => {
    expect(validateIndianGstin('29AABCU9603R1ZJ').valid).toBe(true);
    expect(validateIndianGstin('29AABCU9603R1ZJ').stateCode).toBe('29');
    expect(validateIndianGstin('BADGSTIN').valid).toBe(false);

    // Block silent accounting on SUBMITTED / REJECTED order!
    const conn = makeConn();
    const unconfirmed = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: catalog[1], qty: 10 }],
      priceLists: [],
      paymentMode: 'UPI',
      isCreditOrder: true,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName
    });
    expect(unconfirmed.ok).toBe(true);
    if (!unconfirmed.ok) return;
    expect(
      generateLinkedB2bInvoiceAndPostAccounting({
        order: unconfirmed.order,
        actorName: DIST_USER.displayName
      }).ok
    ).toBe(false);

    // Full Delivered Multi-Rate Order (5% Oil + 18% Soap + 1 Free Oil + ₹100 Freight) -> Intra-state (29 -> 29)
    const delivered = runOrderToDelivered(false);
    const invRes = generateLinkedB2bInvoiceAndPostAccounting({
      order: delivered,
      distributorGstin: '29AABCU9603R1ZJ',
      retailerGstin: '29BBCDE1234F1Z5',
      retailerOutletId: 'shop-1',
      taxRules: { tcsEnabled: true, tcsRatePercent: 0.1, tcsThresholdINR: 1000, ewayBillThresholdINR: 1500 },
      actorName: DIST_USER.displayName,
      invoiceDateIso: '2026-12-23'
    });
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) return;

    expect(invRes.invoice.isInterState).toBe(false);
    expect(invRes.invoice.gstBreakup).toHaveLength(2); // 5% and 18% slabs
    expect(invRes.invoice.totalCgstINR).toBeCloseTo(invRes.invoice.totalSgstINR, 2);
    expect(invRes.invoice.totalIgstINR).toBe(0);
    expect(invRes.invoice.tcsAmountINR).toBeGreaterThan(0);
    expect(invRes.invoice.eInvoiceReady).toBe(true);
    expect(invRes.invoice.eWayBillRequired).toBe(true);
    expect(invRes.invoice.grnVerified).toBe(true);

    // Balanced Double-Entry Journals for BOTH Distributor & Retailer!
    expect(invRes.distributorJournal.totalDebit).toBeCloseTo(invRes.distributorJournal.totalCredit, 2);
    expect(invRes.retailerJournal.totalDebit).toBeCloseTo(invRes.retailerJournal.totalCredit, 2);

    // Stock Movements: Distributor outward = -(10+1 free)=-11 Oil & -12 Soap; Retailer inward = +11 Oil & +12 Soap!
    const distOil = invRes.distributorStockMovements.find((m) => m.skuId === catalog[1].skuId)!;
    const retOil = invRes.retailerStockMovements.find((m) => m.skuId === catalog[1].skuId)!;
    expect(distOil.quantityDelta).toBe(-11);
    expect(retOil.quantityDelta).toBe(11);

    // Idempotent retry skips duplicates!
    const dupInv = generateLinkedB2bInvoiceAndPostAccounting({
      order: delivered,
      existingInvoices: [invRes.invoice],
      actorName: DIST_USER.displayName
    });
    expect(dupInv.ok && dupInv.duplicateSkipped).toBe(true);

    // Inter-state (Karnataka 29 -> Maharashtra 27) produces IGST!
    const interRes = generateLinkedB2bInvoiceAndPostAccounting({
      order: delivered,
      distributorGstin: '29AABCU9603R1ZJ',
      retailerGstin: '27BBCDE1234F1Z5',
      actorName: DIST_USER.displayName,
      invoiceDateIso: '2026-12-23'
    });
    expect(interRes.ok).toBe(true);
    if (interRes.ok) {
      expect(interRes.invoice.isInterState).toBe(true);
      expect(interRes.invoice.totalIgstINR).toBeGreaterThan(0);
      expect(interRes.invoice.totalCgstINR).toBe(0);
    }
  });

  it('2. Processes Partial & Final Payments with TDS, idempotency, balanced receipt/payment journals, status closure & Shared Reconciliation mismatch detection', () => {
    const deliveredWithDamage = runOrderToDelivered(true);
    const invRes = generateLinkedB2bInvoiceAndPostAccounting({
      order: deliveredWithDamage,
      distributorStateCode: '29',
      retailerStateCode: '29',
      actorName: DIST_USER.displayName,
      invoiceDateIso: '2026-12-23'
    });
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) return;

    // Damaged unit (1 Oil) was quarantined (9 good + 1 free = +10 saleable in, plus DAMAGE audit movement)
    const retOilIn = invRes.retailerStockMovements.find((m) => m.skuId === catalog[1].skuId && m.type === 'PURCHASE_IN')!;
    expect(retOilIn.quantityDelta).toBe(10);
    expect(invRes.retailerStockMovements.some((m) => m.type === 'DAMAGE')).toBe(true);

    // Partial Payment #1 (₹1,000 via UPI + 1% TDS on taxable value)
    const pay1 = recordB2bPaymentSettlement({
      invoice: invRes.invoice,
      order: invRes.updatedOrder,
      amountPaidINR: 1000,
      paymentMode: 'UPI',
      tdsRatePercent: 1,
      referenceNo: 'UTR-7701',
      actorTenantId: RET_USER.tenantId,
      actorName: RET_USER.displayName,
      paymentIdempotencyKey: 'pay-77-1',
      paymentDateIso: '2026-12-24'
    });
    expect(pay1.ok).toBe(true);
    if (!pay1.ok) return;
    expect(pay1.updatedInvoice.paymentStatus).toBe('PARTIALLY_PAID');
    expect(pay1.updatedOrder.status).toBe('PARTIALLY_PAID');
    expect(pay1.payment.tdsDeductedINR).toBeGreaterThan(0);
    expect(pay1.distributorReceiptJournal.totalDebit).toBeCloseTo(pay1.distributorReceiptJournal.totalCredit, 2);
    expect(pay1.retailerPaymentJournal.totalDebit).toBeCloseTo(pay1.retailerPaymentJournal.totalCredit, 2);

    // Duplicate payment with same idempotencyKey skipped!
    const dupPay = recordB2bPaymentSettlement({
      invoice: pay1.updatedInvoice,
      order: pay1.updatedOrder,
      amountPaidINR: 1000,
      paymentMode: 'UPI',
      actorTenantId: RET_USER.tenantId,
      actorName: RET_USER.displayName,
      paymentIdempotencyKey: 'pay-77-1',
      existingPayments: [pay1.payment]
    });
    expect(dupPay.ok && dupPay.duplicateSkipped).toBe(true);

    // Overpayment blocked!
    expect(
      recordB2bPaymentSettlement({
        invoice: pay1.updatedInvoice,
        order: pay1.updatedOrder,
        amountPaidINR: pay1.updatedInvoice.balanceDueINR + 500,
        paymentMode: 'CASH',
        actorTenantId: RET_USER.tenantId,
        actorName: RET_USER.displayName
      }).ok
    ).toBe(false);

    // Final Payment settles exact remaining balance -> CLOSED!
    const pay2 = recordB2bPaymentSettlement({
      invoice: pay1.updatedInvoice,
      order: pay1.updatedOrder,
      amountPaidINR: pay1.updatedInvoice.balanceDueINR,
      paymentMode: 'BANK_TRANSFER',
      referenceNo: 'NEFT-7702',
      actorTenantId: RET_USER.tenantId,
      actorName: RET_USER.displayName,
      existingPayments: [pay1.payment],
      paymentDateIso: '2026-12-25'
    });
    expect(pay2.ok).toBe(true);
    if (!pay2.ok) return;
    expect(pay2.updatedInvoice.balanceDueINR).toBe(0);
    expect(pay2.updatedInvoice.paymentStatus).toBe('CLOSED');
    expect(pay2.updatedOrder.status).toBe('CLOSED');

    // Dual-Party Ledger Summary matches identically for both Distributor Receivable & Retailer Payable!
    const distSummary = computeB2bPartyLedgerSummary({
      tenantId: DIST_USER.tenantId, role: 'DISTRIBUTOR', invoices: [pay2.updatedInvoice], payments: [pay1.payment, pay2.payment]
    });
    const retSummary = computeB2bPartyLedgerSummary({
      tenantId: RET_USER.tenantId, role: 'RETAILER', invoices: [pay2.updatedInvoice], payments: [pay1.payment, pay2.payment]
    });
    expect(distSummary.totalInvoicedINR).toBe(retSummary.totalInvoicedINR);
    expect(distSummary.totalOutstandingINR).toBe(0);
    expect(retSummary.totalOutstandingINR).toBe(0);

    // Shared Reconciliation automatically flags transit damage mismatch!
    const recon = computeSharedB2bReconciliation({
      orders: [pay2.updatedOrder],
      invoices: [pay2.updatedInvoice],
      payments: [pay1.payment, pay2.payment],
      tenantId: RET_USER.tenantId
    });
    expect(recon).toHaveLength(1);
    expect(recon[0].mismatches.some((m) => m.code === 'QTY_SHORTAGE_OR_DAMAGE')).toBe(true);
    expect(recon[0].reconciled).toBe(false);

    // Calling verifyB2bGrnAndPostRetailerInventory on already-verified GRN is idempotent!
    const reGrn = verifyB2bGrnAndPostRetailerInventory({
      order: pay2.updatedOrder, invoice: pay2.updatedInvoice, retailerOutletId: 'shop-1', actorName: RET_USER.displayName
    });
    expect(reGrn.ok && reGrn.alreadyPosted).toBe(true);
  });

  it('3. Renders B2bInvoicingReconciliationPanel in Hinglish (zero Roman Hindi), generates linked invoice in DEMO_SANDBOX cleanly isolated from LIVE & checks rules/Vite', () => {
    const delivered = runOrderToDelivered(false);

    act(() => {
      root.render(
        <B2bInvoicingReconciliationPanel
          role="DISTRIBUTOR"
          user={DIST_USER}
          lang="hinglish"
          stateCode="29"
          demoMode={true}
          ordersOverride={[delivered]}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-invoicing-recon-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-ready-to-invoice-card"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // 1-tap Generate Linked GST Invoice in DEMO_SANDBOX -> LIVE store remains empty!
    act(() => { (container.querySelector(`[data-testid="b2b-generate-inv-btn-${delivered.id}"]`) as HTMLButtonElement).click(); });
    expect(loadLocalB2bFinanceStore('DEMO_SANDBOX').invoices).toHaveLength(1);
    expect(loadLocalB2bFinanceStore('DEMO_SANDBOX').journals).toHaveLength(2);
    expect(loadLocalB2bFinanceStore('LIVE').invoices).toHaveLength(0);

    // Verify Firestore rules & Vite exclusion
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /b2b_invoices/{invoiceId}');
    expect(rulesSrc).toContain('match /b2b_payments/{paymentId}');
    expect(rulesSrc).toContain('match /b2b_reconciliation/{transactionRef}');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('B2bInvoicingReconciliationPanel');
  });
});
