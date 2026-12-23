import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyBillToShift,
  computeLooseQtyFromRupeeAmount,
  convertGramsToKg,
  createRetailPosBill,
  processRetailReturnOrVoid,
  verifyRetailBillHashChain
} from '../src/lib/retailFlowEngine';
import { evaluateRetailOffersAndMargin } from '../src/lib/retailOffersEngine';
import { createRetailQuickPurchaseBill } from '../src/lib/retailPurchasesEngine';
import {
  allocateRetailKhataPayment,
  validateAndBuildSplitTenderPayment
} from '../src/lib/retailPaymentsEngine';
import {
  buildEmptyDenominations,
  lockRetailDayClose
} from '../src/lib/retailDayCloseEngine';
import {
  buildDefaultRetailLocalState,
  countUnsyncedRetailRecords,
  recordCounterCreditInLocalKhata,
  saveRetailLocalState,
  syncPendingRetailRecords
} from '../src/lib/retailOfflineStore';
import { computeRetailReport } from '../src/lib/retailReportsEngine';
import { canUserAccessOutlet, getAllowedOutletsForUser } from '../src/lib/retailMultiOutletEngine';
import {
  clearPilotMonitoringStoresForTests,
  computeThreeShopPilotMonitoringReport,
  emitPosBillOperationalEvents,
  emitPosReturnOperationalEvents,
  emitPurchaseOperationalEvents,
  loadLocalPilotOpsEvents,
  runThreeShopDemoSimulationCycle,
  THREE_PILOT_DEMO_SHOPS
} from '../src/lib/pilotMonitoringEngine';
import {
  buildThreeShopDemoDataPackage,
  importThreeShopDemoSandbox,
  reconcileThreeShopDemoPack,
  resetThreeShopDemoSandbox
} from '../src/lib/retailThreeShopDemoPack';
import { buildKiranaDemoOffers, KIRANA_DEMO_COMPANY_SETTINGS } from '../src/lib/retailKiranaDemoData';
import { RetailDayClosePanel } from '../src/components/retail/RetailDayClosePanel';
import { RetailReturnsVoidModal } from '../src/components/retail/RetailReturnsVoidModal';
import type {
  BranchWarehouse,
  RetailBill,
  RetailKhataBillItem,
  UserProfile
} from '../src/types/domain';

const SHOP_BRANCHES: BranchWarehouse[] = [
  { id: 'SHOP-1', name: 'Shop 1 — Annapurna Kirana Mart', code: 'S1', type: 'shop', city: 'Bengaluru', stateCode: '29', active: true },
  { id: 'SHOP-2', name: 'Shop 2 — Balaji Super Bazaar', code: 'S2', type: 'shop', city: 'Pune', stateCode: '27', active: true },
  { id: 'SHOP-3', name: 'Shop 3 — Lakshmi General & Medical', code: 'S3', type: 'shop', city: 'Lucknow', stateCode: '09', active: true }
];

function makeShopUser(uid: string, tenantId: string, shopId: string, role: UserProfile['role']): UserProfile {
  return {
    uid,
    email: `${uid}@pilot.in`,
    displayName: `${shopId} ${role}`,
    role,
    tenantId,
    branchIds: [shopId],
    territoryIds: [],
    active: true
  };
}

describe('Phase 72: Independent 3-Shop RetailFlow QA Audit — All 14 Workflow Stages & 6 Confirmed Defect Regression Guards', () => {
  let container: HTMLDivElement;
  let root: Root;

  const demoPack = buildThreeShopDemoDataPackage('2026-12-23');
  const products = demoPack.products;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    resetThreeShopDemoSandbox();
    clearPilotMonitoringStoresForTests('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('QA-01 & QA-02: Creates & manages 3 independent shops and imports 18 products + 54 opening stock batches in isolated Demo Sandbox', () => {
    expect(THREE_PILOT_DEMO_SHOPS).toHaveLength(3);
    const imported = importThreeShopDemoSandbox('2026-12-23');
    expect(imported.products).toHaveLength(18);
    expect(imported.openingStock).toHaveLength(54);
    for (const sh of THREE_PILOT_DEMO_SHOPS) {
      const shopBatches = imported.openingStock.filter((b) => b.warehouseId === sh.shopId);
      expect(shopBatches).toHaveLength(18);
      expect(shopBatches.every((b) => b.qtyAvailable > 0)).toBe(true);
    }
    // Synthetic demo sandbox MUST leave LIVE monitoring store completely untouched!
    expect(loadLocalPilotOpsEvents('LIVE')).toHaveLength(0);
  });

  it('QA-03: Generates Purchases & Goods Receipts (GRN) across all 3 shops with inward stock & balanced Input GST journals', async () => {
    for (let idx = 0; idx < 3; idx++) {
      const sh = THREE_PILOT_DEMO_SHOPS[idx];
      const sup = demoPack.suppliers.find((s) => s.shopId === sh.shopId)!;
      const pRes = createRetailQuickPurchaseBill({
        supplierInvoiceNo: `QA-GRN-${sh.shopId}-01`,
        supplier: sup,
        outletId: sh.shopId,
        shopStateCode: SHOP_BRANCHES[idx].stateCode || '29',
        invoiceDate: '2026-12-23',
        lines: [
          { sku: products[0], billedQty: 15, unitRate: 42, gstRate: 5, mrp: 52 },
          { sku: products[12], billedQty: 20, unitRate: 31, gstRate: 18, mrp: 42 }
        ],
        createdBy: `${sh.shopId} Owner`,
        debitNoteSeq: idx + 1
      });
      expect(pRes.ok).toBe(true);
      if (!pRes.ok) return;
      expect(pRes.stockMovements).toHaveLength(2);
      expect(pRes.stockMovements.every((m) => m.warehouseId === sh.shopId && m.quantityDelta > 0)).toBe(true);
      expect(pRes.journalEntry.totalDebit).toBeCloseTo(pRes.journalEntry.totalCredit, 2);

      await emitPurchaseOperationalEvents({
        tenantId: sh.tenantId,
        shopId: sh.shopId,
        shopLabel: sh.shopLabel,
        purchaseBill: pRes.bill,
        stockMovements: pRes.stockMovements,
        dataMode: 'LIVE',
        syncCloud: false
      });
    }
    const report = computeThreeShopPilotMonitoringReport({
      events: loadLocalPilotOpsEvents('LIVE'),
      viewMode: 'LIVE'
    });
    expect(report.consolidated.purchasesCount).toBe(3);
  });

  it('QA-04 & Defect QA-72-01: Creates Cash, UPI, Split (Cash+UPI) & Credit POS bills with exact persisted tender fields & balanced multi-line journals', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Shop 1 Owner');
    const atta = products[1]; // ₹252

    // 1. Cash bill
    const cashRes = createRetailPosBill({
      till: state.tills[0], shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: atta, qty: 1 }], paymentMode: 'CASH', cashierUid: 'c1', cashierName: 'Cashier 1', billDateIso: '2026-12-23'
    });
    expect(cashRes.ok).toBe(true);
    if (!cashRes.ok) return;

    // 2. UPI bill
    const upiRes = createRetailPosBill({
      till: cashRes.updatedTill, shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: atta, qty: 1 }], paymentMode: 'UPI', cashierUid: 'c1', cashierName: 'Cashier 1', billDateIso: '2026-12-23'
    });
    expect(upiRes.ok).toBe(true);
    if (!upiRes.ok) return;

    // 3. Split (Cash ₹204 + UPI ₹300 = ₹504) -> MUST persist splitCashINR & splitUpiINR + post 2 debit lines!
    const splitRes = createRetailPosBill({
      till: upiRes.updatedTill, shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: atta, qty: 2 }], paymentMode: 'UPI', splitCashINR: 204, cashierUid: 'c1', cashierName: 'Cashier 1', billDateIso: '2026-12-23'
    });
    expect(splitRes.ok).toBe(true);
    if (!splitRes.ok) return;
    expect(splitRes.bill.splitCashINR).toBe(204);
    expect(splitRes.bill.splitUpiINR).toBe(300);
    expect(splitRes.journalEntry.lines.some((l) => l.accountCode === '1000' && l.debit === 204)).toBe(true);
    expect(splitRes.journalEntry.lines.some((l) => l.accountCode === '1010' && l.debit === 300)).toBe(true);
    expect(splitRes.journalEntry.totalDebit).toBeCloseTo(splitRes.journalEntry.totalCredit, 2);
    const shSplit = applyBillToShift(state.shifts[0], splitRes.bill, { splitCashINR: 204 });
    expect(shSplit.cashSalesINR).toBe(204);
    expect(shSplit.upiSalesINR).toBe(300);

    // 4. Credit (Khata) bill -> MUST set isCreditSale=true & debit 1200 Accounts Receivable (Customer Khata)!
    const credRes = createRetailPosBill({
      till: splitRes.updatedTill, shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: atta, qty: 1 }], paymentMode: 'CHEQUE', isCreditSale: true, customerName: 'Anil Rao',
      cashierUid: 'c1', cashierName: 'Cashier 1', billDateIso: '2026-12-23'
    });
    expect(credRes.ok).toBe(true);
    if (!credRes.ok) return;
    expect(credRes.bill.isCreditSale).toBe(true);
    expect(credRes.journalEntry.lines.some((l) => l.accountCode === '1200' && l.debit === 252)).toBe(true);
    expect(credRes.journalEntry.totalDebit).toBeCloseTo(credRes.journalEntry.totalCredit, 2);

    // Verify Daily Sales & Tender Split Report accurately splits Cash, UPI & Credit!
    const owner1 = makeShopUser('own-s1', 'pilot-shop-tenant-1', 'SHOP-1', 'retail_owner');
    const tenderRpt = computeRetailReport(
      'rf_daily_sales_tender',
      {
        user: owner1, outlets: SHOP_BRANCHES, products, batches: demoPack.openingStock,
        bills: [cashRes.bill, upiRes.bill, splitRes.bill, credRes.bill],
        payments: [], deliveries: [], khataCustomers: [], offers: [], missedSales: [], purchaseBills: []
      },
      { fromDate: '2026-12-01', toDate: '2026-12-31', outletId: 'SHOP-1' },
      'en'
    );
    expect(tenderRpt.rows).toHaveLength(1);
    expect(String(tenderRpt.rows[0].cells.cash)).toContain('456'); // 252 + 204
    expect(String(tenderRpt.rows[0].cells.upi)).toContain('552'); // 252 + 300
    expect(String(tenderRpt.rows[0].cells.credit)).toContain('252');
    expect(String(tenderRpt.rows[0].cells.total)).toContain('1,260');
  });

  it('QA-05: Verifies Discounts (2%/5%), Bill-Value Offers, Loose-Weight (g->kg) & Amount-Based Loose Billing', () => {
    const sugar = products[0]; // ₹48/kg loose
    const dal = products[2]; // ₹160/kg loose
    expect(convertGramsToKg(500)).toBe(0.5);
    expect(computeLooseQtyFromRupeeAmount(80, dal.sellingPrice)).toBe(0.5);

    const state = buildDefaultRetailLocalState('SHOP-2', 'Shop 2 Owner');
    const looseBill = createRetailPosBill({
      till: state.tills[0], shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: sugar, qty: 0.5, weightGrams: 500 }, { sku: dal, qty: 0.5 }],
      paymentMode: 'CASH', extraBillDiscountPercent: 5, cashierUid: 'c2', cashierName: 'Cashier 2', billDateIso: '2026-12-23'
    });
    expect(looseBill.ok).toBe(true);
    if (!looseBill.ok) return;
    // Gross = 24 + 80 = 104; 5% discount = 5.20; net = 98.80 -> rounded to ₹99
    expect(looseBill.bill.totalDiscountINR).toBeCloseTo(5.2, 2);
    expect(looseBill.bill.grandTotal).toBe(99);

    const offerEval = evaluateRetailOffersAndMargin({
      lines: [{ sku: products[1], qty: 2, unitPriceInclusive: 252 }], // ₹504 >= ₹500
      offers: buildKiranaDemoOffers(),
      asOfDateIso: '2026-12-23',
      lang: 'en'
    });
    expect(offerEval.totalOfferDiscountINR).toBe(25);
  });

  it('QA-06 & Defects QA-72-03/QA-72-04: Processes Partial & Full Returns, blocks Over-Return & Duplicate Return, and supports Partial Return UI', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Shop 1 Owner');
    const soap = products[12]; // ₹40
    const billRes = createRetailPosBill({
      till: state.tills[0], shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: soap, qty: 3 }], paymentMode: 'CASH', cashierUid: 'c1', cashierName: 'Cashier 1', billDateIso: '2026-12-23'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    // 1. Partial return of 1 out of 3 soaps -> status PARTIAL_RETURN, returnedQtyBySkuId = { [soap.id]: 1 }
    const part1 = processRetailReturnOrVoid({
      originalBill: billRes.bill, kind: 'RETURN', returnLineQuantities: { [soap.id]: 1 },
      reason: 'Customer returned 1 damaged soap', managerPin: '1234', credentials: state.credentials, creditNoteSeq: 1
    });
    expect(part1.ok).toBe(true);
    if (!part1.ok) return;
    expect(part1.updatedBill.status).toBe('PARTIAL_RETURN');
    expect(part1.updatedBill.returnedQtyBySkuId?.[soap.id]).toBe(1);

    // 2. Attempting to return 3 more soaps when only 2 remain -> STRICTLY BLOCKED (Over-Return Defect QA-72-03 fixed!)
    const overRet = processRetailReturnOrVoid({
      originalBill: part1.updatedBill, kind: 'RETURN', returnLineQuantities: { [soap.id]: 3 },
      reason: 'Attempting over-return of 3 units', managerPin: '1234', credentials: state.credentials, creditNoteSeq: 2
    });
    expect(overRet.ok).toBe(false);

    // 3. Return remaining 2 soaps -> status becomes RETURNED
    const part2 = processRetailReturnOrVoid({
      originalBill: part1.updatedBill, kind: 'RETURN', returnLineQuantities: { [soap.id]: 2 },
      reason: 'Returned remaining 2 soaps', managerPin: '1234', credentials: state.credentials, creditNoteSeq: 2
    });
    expect(part2.ok).toBe(true);
    if (!part2.ok) return;
    expect(part2.updatedBill.status).toBe('RETURNED');

    // 4. Attempting ANY further return on a fully RETURNED bill -> STRICTLY BLOCKED!
    const dupRet = processRetailReturnOrVoid({
      originalBill: part2.updatedBill, kind: 'RETURN',
      reason: 'Duplicate return attempt', managerPin: '1234', credentials: state.credentials, creditNoteSeq: 3
    });
    expect(dupRet.ok).toBe(false);

    // 5. Partial Return UI modal renders per-item remaining qty controls (Defect QA-72-04 fixed!)
    act(() => {
      root.render(
        <RetailReturnsVoidModal
          bill={part1.updatedBill}
          credentials={state.credentials}
          nextCreditNoteSeq={2}
          lang="en"
          onComplete={() => {}}
          onClose={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="retail-partial-return-items"]')).not.toBeNull();
    expect(container.querySelector(`[data-testid="ret-qty-val-${soap.id}"]`)?.textContent).toBe('2');
  });

  it('QA-07 & QA-08 & Defect QA-72-02: Verifies Payment Recon, Khata Allocation & Outlet-Isolated Day Close (with Split & Cash Return deductions)', () => {
    // Khata payment reconciliation & FIFO allocation
    const cust = demoPack.customers[0]; // balance 340
    const splitVal = validateAndBuildSplitTenderPayment({
      billId: 'b-qa-split', billNumber: 'RF-S1-00099', outletId: 'SHOP-1', tillId: 'RF-S1-T1',
      totalBillAmountINR: 500,
      tenders: [
        { id: 't1', mode: 'CASH', amountINR: 200, cashTenderedINR: 200 },
        { id: 't2', mode: 'KHATA', amountINR: 300 }
      ],
      customerName: cust.name, customerMobile: cust.mobile, khataCustomer: cust,
      cashierUid: 'c1', cashierName: 'Cashier 1', dateIso: '2026-12-23'
    });
    expect(splitVal.ok).toBe(true);
    if (!splitVal.ok) return;
    expect(splitVal.khataCreditAddedINR).toBe(300);

    const openBills: RetailKhataBillItem[] = [
      { billId: 'kb-a', billNumber: 'RF-S1-00010', date: '2026-12-10', dueDate: '2026-12-15', originalAmountINR: 340, paidAmountINR: 0, balanceDueINR: 340, status: 'UNPAID' }
    ];
    const alloc = allocateRetailKhataPayment({
      customer: cust, openBills, paymentAmountINR: 200, paymentMode: 'UPI', referenceNo: 'UTR-72', recordedBy: 'Owner', dateIso: '2026-12-23'
    });
    expect(alloc.ok).toBe(true);
    if (alloc.ok) expect(alloc.updatedCustomer.currentBalanceINR).toBe(140);

    // Counter Credit Khata persistence
    recordCounterCreditInLocalKhata({
      tenantId: 'live-multi-72', customerName: 'Meera Joshi', customerPhone: '9845098765',
      billId: 'b-kh-72', billNumber: 'RF-S1-00055', billDate: '2026-12-23', amountINR: 252, recordedBy: 'Owner'
    });

    // Outlet-isolated Day Close test (Defect QA-72-02!):
    // Save 1 Split bill on SHOP-1 (Cash ₹100 + UPI ₹152 = ₹252) AND 1 Cash bill on SHOP-2 (₹504)!
    // SHOP-1 Day Close MUST see ₹100 cash & ₹152 UPI (NOT SHOP-2's ₹504!)
    const posState = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const s1Till = posState.tills[0];
    const s2Till = { ...s1Till, id: 'till-02', outletId: 'SHOP-2', seriesPrefix: 'RF-S2' };
    const bShop1 = createRetailPosBill({
      till: s1Till, shiftId: 'sh1', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[1], qty: 1 }], paymentMode: 'UPI', splitCashINR: 100,
      cashierUid: 'u1', cashierName: 'Owner'
    });
    const bShop2 = createRetailPosBill({
      till: s2Till, shiftId: 'sh2', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[1], qty: 2 }], paymentMode: 'CASH',
      cashierUid: 'u2', cashierName: 'Owner'
    });
    expect(bShop1.ok && bShop2.ok).toBe(true);
    if (!bShop1.ok || !bShop2.ok) return;

    const ownerUser = makeShopUser('own-multi', 'live-multi-72', 'SHOP-1', 'retail_owner');
    saveRetailLocalState(ownerUser.tenantId, { ...posState, bills: [bShop1.bill, bShop2.bill] });

    act(() => {
      root.render(
        <RetailDayClosePanel
          user={ownerUser}
          lang="en"
          companySettings={KIRANA_DEMO_COMPANY_SETTINGS}
          outletId="SHOP-1"
          onNotify={() => {}}
        />
      );
    });
    // Expected Cash = Opening Float (2000) + SHOP-1 Split Cash (100) = 2,100 (NEVER 2,604 with SHOP-2!)
    expect(container.textContent).toContain('2,100');
    expect(container.textContent).not.toContain('2,604');

    // Lock Day Close verification
    const denoms = buildEmptyDenominations().map((d) => (d.denomination === 500 ? { ...d, count: 4 } : d.denomination === 100 ? { ...d, count: 1 } : d));
    const dcLock = lockRetailDayClose({
      outletId: 'SHOP-1', tillId: 'RF-T1', dateIso: '2026-12-23', openingFloatINR: 2000,
      cashSalesINR: 100, cashCollectionsINR: 0, cashExpensesINR: 0, supplierCashPaymentsINR: 0,
      ownerDrawingsINR: 0, bankDepositsINR: 0, cashWithDeliveryBoysINR: 0, denominations: denoms,
      posUpiTotalINR: 152, soundboxUpiTotalINR: 152, posCardTotalINR: 0, edcSlipCardTotalINR: 0,
      actorUid: 'u1', actorName: 'Owner', actorRole: 'retail_owner'
    });
    expect(dcLock.ok).toBe(true);
    if (dcLock.ok) {
      expect(dcLock.record.cashVarianceINR).toBe(0);
      expect(dcLock.record.locked).toBe(true);
    }
  });

  it('QA-09, QA-10, QA-11 & Defect QA-72-05: Offline Billing -> Reconnect Sync -> Zero Lost or Duplicated Transactions', async () => {
    const state = buildDefaultRetailLocalState('SHOP-3', 'Shop 3 Owner');
    const b1 = createRetailPosBill({
      till: state.tills[0], shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[0], qty: 2 }], paymentMode: 'CASH', cashierUid: 'c3', cashierName: 'C3', billDateIso: '2026-12-23'
    });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    const b2 = createRetailPosBill({
      till: b1.updatedTill, shiftId: state.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[3], qty: 1 }], paymentMode: 'UPI', cashierUid: 'c3', cashierName: 'C3', billDateIso: '2026-12-23'
    });
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;

    const offlineState = { ...state, bills: [b2.bill, b1.bill] };
    expect(verifyRetailBillHashChain(offlineState.bills).valid).toBe(true);

    // While OFFLINE (isOnline: false) -> sync MUST NOT mark bills as SYNCED!
    const writtenKeys: string[] = [];
    const whileOffline = await syncPendingRetailRecords({
      state: offlineState,
      isOnline: false,
      writeRecord: async (_col, docId) => {
        writtenKeys.push(docId);
        return { ok: true };
      }
    });
    expect(whileOffline.syncedCount).toBe(0);
    expect(countUnsyncedRetailRecords(whileOffline.nextState).totalUnsynced).toBe(2);

    // Reconnect ONLINE -> syncs all 2 bills once; re-running sync writes 0 duplicates!
    const onReconnect = await syncPendingRetailRecords({
      state: whileOffline.nextState,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        writtenKeys.push(docId);
        return { ok: true };
      }
    });
    expect(onReconnect.syncedCount).toBe(2);
    expect(countUnsyncedRetailRecords(onReconnect.nextState).totalUnsynced).toBe(0);

    const replaySync = await syncPendingRetailRecords({
      state: onReconnect.nextState,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        writtenKeys.push(docId);
        return { ok: true };
      }
    });
    expect(replaySync.syncedCount).toBe(0);
    expect(writtenKeys).toHaveLength(2);
    expect(new Set(writtenKeys).size).toBe(2);

    // Verify Defect QA-72-05 fix in RetailPosCounterPanel.tsx
    const posSrc = readFileSync(resolve(process.cwd(), 'src/components/retail/RetailPosCounterPanel.tsx'), 'utf-8');
    expect(posSrc).toContain('Still offline — bills stay safely queued on this device until internet returns.');
  });

  it('QA-12, QA-13 & QA-14: Individual Shop Reporting, Consolidated Vendor Console Monitoring, Strict Cross-Shop Isolation & Live/Demo Separation', async () => {
    const billsAllShops: RetailBill[] = [];

    for (let idx = 0; idx < 3; idx++) {
      const sh = THREE_PILOT_DEMO_SHOPS[idx];
      const st = buildDefaultRetailLocalState(sh.shopId, `${sh.shopId} Owner`);
      const bRes = createRetailPosBill({
        till: st.tills[0], shiftId: st.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
        items: [{ sku: products[idx + 1], qty: 2 }], paymentMode: idx === 0 ? 'CASH' : 'UPI',
        cashierUid: `c-${idx}`, cashierName: `Cashier ${idx + 1}`, billDateIso: '2026-12-23'
      });
      expect(bRes.ok).toBe(true);
      if (!bRes.ok) return;
      billsAllShops.push(bRes.bill);

      // Emit LIVE event TWICE to prove Vendor Console deduplication!
      await emitPosBillOperationalEvents({
        tenantId: sh.tenantId, shopId: sh.shopId, shopLabel: sh.shopLabel,
        bill: bRes.bill, pendingTxCount: 0, isOnline: true, dataMode: 'LIVE', syncCloud: false
      });
      await emitPosBillOperationalEvents({
        tenantId: sh.tenantId, shopId: sh.shopId, shopLabel: sh.shopLabel,
        bill: bRes.bill, pendingTxCount: 0, isOnline: true, dataMode: 'LIVE', syncCloud: false
      });

      if (idx === 1) {
        const ret = processRetailReturnOrVoid({
          originalBill: bRes.bill, kind: 'RETURN', returnLineQuantities: { [products[idx + 1].id]: 1 },
          reason: 'QA partial return on Shop 2', managerPin: '1234', credentials: st.credentials, creditNoteSeq: 1
        });
        expect(ret.ok).toBe(true);
        if (ret.ok) {
          await emitPosReturnOperationalEvents({
            tenantId: sh.tenantId, shopId: sh.shopId, shopLabel: sh.shopLabel,
            creditNote: ret.creditNote, returnedUnits: 1, isOnline: true, dataMode: 'LIVE', syncCloud: false
          });
        }
      }
    }

    // Run synthetic demo cycle to confirm strict separation from LIVE Vendor report!
    await runThreeShopDemoSimulationCycle(1);
    const liveEvents = loadLocalPilotOpsEvents('LIVE');
    const simEvents = loadLocalPilotOpsEvents('SIMULATED');
    expect(simEvents.length).toBeGreaterThan(0);

    const vendorConsolidated = computeThreeShopPilotMonitoringReport({
      events: [...liveEvents, ...simEvents],
      viewMode: 'LIVE'
    });
    expect(vendorConsolidated.consolidated.shopsMonitoredCount).toBe(3);
    expect(vendorConsolidated.consolidated.billsCount).toBe(3); // 0 duplicates, 0 simulated leaks!
    expect(vendorConsolidated.consolidated.returnsCount).toBe(1);

    // QA-14: Shop 1 Manager CANNOT access Shop 2 or Shop 3 outlets or reports!
    const shop1Manager = makeShopUser('mgr-s1', 'pilot-shop-tenant-1', 'SHOP-1', 'retail_manager');
    expect(canUserAccessOutlet(shop1Manager, 'SHOP-1')).toBe(true);
    expect(canUserAccessOutlet(shop1Manager, 'SHOP-2')).toBe(false);
    expect(canUserAccessOutlet(shop1Manager, 'SHOP-3')).toBe(false);
    expect(getAllowedOutletsForUser(shop1Manager, SHOP_BRANCHES).map((o) => o.id)).toEqual(['SHOP-1']);

    // Requesting SHOP-2 report as SHOP-1 manager returns 0 records!
    const crossShopAttempt = computeRetailReport(
      'rf_daily_sales_tender',
      {
        user: shop1Manager, outlets: SHOP_BRANCHES, products, batches: demoPack.openingStock,
        bills: billsAllShops, payments: [], deliveries: [], khataCustomers: [], offers: [], missedSales: [], purchaseBills: []
      },
      { fromDate: '2026-12-01', toDate: '2026-12-31', outletId: 'SHOP-2' },
      'en'
    );
    expect(crossShopAttempt.hasData).toBe(false);
    expect(crossShopAttempt.dataCovered?.recordsUsed).toBe(0);

    // Verify 3-shop Demo Pack reconciliation balances 100%
    expect(reconcileThreeShopDemoPack(demoPack).allChecksPassed).toBe(true);

    // Verify QA Audit Report document exists in repository
    const qaDoc = readFileSync(resolve(process.cwd(), 'THREE_SHOP_QA_AUDIT_REPORT_V72.md'), 'utf-8');
    expect(qaDoc).toContain('QA-72-01');
    expect(qaDoc).toContain('QA-72-05');
    expect(qaDoc).toContain('NOT EXECUTED');
  });
});
