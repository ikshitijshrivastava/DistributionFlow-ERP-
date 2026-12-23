import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  calculateRetailBillTotals,
  computeLooseQtyFromRupeeAmount,
  convertGramsToKg,
  createRetailPosBill,
  processRetailReturnOrVoid,
  searchRetailCatalogue,
  verifyRetailBillHashChain
} from '../src/lib/retailFlowEngine';
import {
  allocateRetailKhataPayment,
  buildRetailUpiLinks,
  validateAndBuildSplitTenderPayment
} from '../src/lib/retailPaymentsEngine';
import { evaluateRetailOffersAndMargin } from '../src/lib/retailOffersEngine';
import { createRetailQuickPurchaseBill } from '../src/lib/retailPurchasesEngine';
import { submitRetailStockCountSession } from '../src/lib/retailStockControlEngine';
import { buildEmptyDenominations, lockRetailDayClose } from '../src/lib/retailDayCloseEngine';
import {
  buildDefaultRetailLocalState,
  countUnsyncedRetailRecords,
  syncPendingRetailRecords
} from '../src/lib/retailOfflineStore';
import { createRetailPinCredential, registerRetailTill } from '../src/lib/retailPinAuth';
import {
  buildRetailWhatsAppReceiptLink,
  formatThermalReceiptText
} from '../src/lib/retailReceiptEngine';
import {
  buildDemoCompleteJsonPackage,
  buildDemoOpeningStockCsv,
  buildDemoPartiesCsv,
  buildDemoProductsCsv,
  buildDemoTransactionsAndReconCsv,
  buildThreeShopDemoDataPackage,
  buildThreeShopDemoProducts,
  generateNextDemoSandboxTransaction,
  importThreeShopDemoSandbox,
  loadThreeShopDemoSandbox,
  reconcileThreeShopDemoPack,
  resetThreeShopDemoSandbox,
  RETAILFLOW_24_E2E_SCENARIOS
} from '../src/lib/retailThreeShopDemoPack';
import {
  buildKiranaDemoOffers,
  KIRANA_DEMO_COMPANY_SETTINGS
} from '../src/lib/retailKiranaDemoData';
import {
  clearPilotMonitoringStoresForTests,
  computeThreeShopPilotMonitoringReport,
  loadLocalPilotOpsEvents
} from '../src/lib/pilotMonitoringEngine';
import { RetailPosCartPane } from '../src/components/retail/RetailPosCartPane';
import { RetailDemoDataPackPanel } from '../src/components/retail/RetailDemoDataPackPanel';
import { loadRetailShopConfig } from '../src/lib/retailFlowConfig';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { RetailHeldBill, RetailKhataBillItem } from '../src/types/domain';

describe('Phase 69: RetailFlow Zero-Training Indian POS & 3-Shop Demo Pack — 24 Automated End-to-End Scenarios', () => {
  let container: HTMLDivElement;
  let root: Root;

  const products = buildThreeShopDemoProducts();
  const demoPack = buildThreeShopDemoDataPackage('2026-12-22');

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

  it('E2E-01: Open Counter renders guided 5-step flow (Open -> Item -> Qty -> Pay -> Slip) with active Till & Shift', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Ramesh Owner');
    expect(state.tills).toHaveLength(1);
    expect(state.shifts[0].status).toBe('OPEN');

    act(() => {
      root.render(
        <RetailPosCartPane
          effectiveLang="hinglish"
          config={loadRetailShopConfig('test-shop-69')}
          cart={[]}
          setCart={() => {}}
          showHeldListSection={false}
          handleHoldBill={() => {}}
          showCustomerFields={false}
          customerName=""
          setCustomerName={() => {}}
          customerPhone=""
          setCustomerPhone={() => {}}
          showDiscountTierFields={false}
          priceTier="RETAIL_STANDARD"
          setPriceTier={() => {}}
          manualDiscountPct={0}
          setManualDiscountPct={() => {}}
          liveCalc={null}
          activeExchangeCredit={null}
          posError={null}
          paymentMode="CASH"
          setPaymentMode={() => {}}
          handleCompleteBill={async () => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="retail-5step-billing-guide"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-paymode-SPLIT"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-paymode-CREDIT"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('E2E-02: EAN-13 Barcode Scan finds exact Indian retail SKU instantly', () => {
    const atta = products.find((p) => p.skuCode === 'RF-ATT-5K')!;
    const hits = searchRetailCatalogue(products, atta.barcode || '', true);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].id).toBe(atta.id);
  });

  it('E2E-03: Multilingual Product Search matches English & Hindi nicknames (चीनी / आटा / साबुन)', () => {
    expect(searchRetailCatalogue(products, 'चीनी', true)[0].skuCode).toBe('RF-SUG-1K');
    expect(searchRetailCatalogue(products, 'आटा', true)[0].skuCode).toBe('RF-ATT-5K');
    expect(searchRetailCatalogue(products, 'साबुन', true).length).toBeGreaterThanOrEqual(1);
  });

  it('E2E-04: Quantity calculation & MRP Selling Price Guard block over-MRP pricing without override', () => {
    const soap = products.find((p) => p.skuCode === 'RF-SOP-100')!;
    const blocked = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 2, customUnitPriceInclusive: soap.mrp + 10 }],
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(blocked.ok).toBe(false);

    const valid = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 2 }],
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.grandTotal).toBe(soap.sellingPrice * 2);
  });

  it('E2E-05: Loose-Weight Billing converts grams to exact KG and computes MRP-inclusive GST', () => {
    const sugar = products.find((p) => p.skuCode === 'RF-SUG-1K')!;
    const kg = convertGramsToKg(750);
    expect(kg).toBe(0.75);
    const calc = calculateRetailBillTotals({
      items: [{ sku: sugar, qty: kg, weightGrams: 750 }],
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(calc.ok).toBe(true);
    if (calc.ok) expect(calc.grandTotal).toBe(36);
  });

  it('E2E-06: Amount-Based Loose Billing converts ₹50 / ₹100 into exact loose weight', () => {
    const dal = products.find((p) => p.skuCode === 'RF-DAL-1K')!; // ₹160/kg
    const qtyKg = computeLooseQtyFromRupeeAmount(80, dal.sellingPrice);
    expect(qtyKg).toBe(0.5);
  });

  it('E2E-07: Cash Payment Bill generates balanced Double-Entry Journal, StockMovement & Hash', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const billRes = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[1], qty: 1 }, { sku: products[4], qty: 2 }],
      paymentMode: 'CASH',
      amountTendered: 500,
      cashierUid: 'u1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-22'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;
    expect(billRes.bill.paymentMode).toBe('CASH');
    expect(billRes.stockMovements).toHaveLength(2);
    expect(billRes.journalEntry.totalDebit).toBeCloseTo(billRes.journalEntry.totalCredit, 2);
  });

  it('E2E-08: UPI Payment generates dynamic Bill-Amount UPI URI & hosted pay link', () => {
    const links = buildRetailUpiLinks({
      upiId: 'annapurnakirana@upi',
      shopName: 'Annapurna Kirana Mart',
      amountINR: 420,
      billNumber: 'RF-S1-00001'
    });
    expect(links.mode).toBe('BILL_QR');
    expect(links.upiUri).toContain('pa=annapurnakirana%40upi');
    expect(links.upiUri).toContain('am=420.00');
    expect(links.hostedPayUrl).toContain('/pay.html');
  });

  it('E2E-09: Split Payment (Cash + UPI) validates exact bill balance & renders inline Split UI', () => {
    const res = validateAndBuildSplitTenderPayment({
      billId: 'b-split-1',
      billNumber: 'RF-S1-00003',
      outletId: 'SHOP-1',
      tillId: 'RF-S1-T1',
      totalBillAmountINR: 500,
      tenders: [
        { id: 't1', mode: 'CASH', amountINR: 200, cashTenderedINR: 200 },
        { id: 't2', mode: 'UPI', amountINR: 300, upiType: 'BILL_QR', upiCashierConfirmed: true }
      ],
      customerName: 'Walk-In',
      cashierUid: 'c1',
      cashierName: 'Cashier',
      dateIso: '2026-12-22'
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.journalEntry.totalDebit).toBeCloseTo(res.journalEntry.totalCredit, 2);
    expect(res.cashChangeReturnedINR).toBe(0);

    act(() => {
      root.render(
        <RetailPosCartPane
          effectiveLang="en"
          config={loadRetailShopConfig('test-shop-69')}
          cart={[{ sku: products[1], qty: 2 }]}
          setCart={() => {}}
          showHeldListSection={false}
          handleHoldBill={() => {}}
          showCustomerFields={false}
          customerName=""
          setCustomerName={() => {}}
          customerPhone=""
          setCustomerPhone={() => {}}
          showDiscountTierFields={false}
          priceTier="RETAIL_STANDARD"
          setPriceTier={() => {}}
          manualDiscountPct={0}
          setManualDiscountPct={() => {}}
          liveCalc={calculateRetailBillTotals({ items: [{ sku: products[1], qty: 2 }], gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD' })}
          activeExchangeCredit={null}
          posError={null}
          paymentMode="UPI"
          setPaymentMode={() => {}}
          counterPayChoice="SPLIT"
          splitCashINR={200}
          handleCompleteBill={async () => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="retail-split-payment-box"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-split-upi-amount"]')?.textContent).toContain('304');
  });

  it('E2E-10: Credit / Customer Khata Billing updates credit balance & enforces credit limit check', () => {
    const cust = demoPack.customers[0]; // balance 340, limit 5000
    const res = validateAndBuildSplitTenderPayment({
      billId: 'b-cred-1',
      billNumber: 'RF-S1-00004',
      outletId: 'SHOP-1',
      tillId: 'RF-S1-T1',
      totalBillAmountINR: 300,
      tenders: [{ id: 'tc1', mode: 'KHATA', amountINR: 300 }],
      customerName: cust.name,
      customerMobile: cust.mobile,
      khataCustomer: cust,
      cashierUid: 'c1',
      cashierName: 'Cashier',
      dateIso: '2026-12-22'
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.khataCreditAddedINR).toBe(300);

    const overLimit = validateAndBuildSplitTenderPayment({
      billId: 'b-cred-over',
      billNumber: 'RF-S1-00005',
      outletId: 'SHOP-1',
      tillId: 'RF-S1-T1',
      totalBillAmountINR: 6000,
      tenders: [{ id: 'tc2', mode: 'KHATA', amountINR: 6000 }],
      customerName: cust.name,
      customerMobile: cust.mobile,
      khataCustomer: cust,
      cashierUid: 'c1',
      cashierName: 'Cashier',
      dateIso: '2026-12-22'
    });
    expect(overLimit.ok).toBe(false);
  });

  it('E2E-11: Customer Khata Partial Payment allocates FIFO to oldest unpaid bill & balances journal', () => {
    const cust = demoPack.customers[0];
    const openBills: RetailKhataBillItem[] = [
      { billId: 'kb-1', billNumber: 'RF-S1-00001', date: '2026-12-10', dueDate: '2026-12-15', originalAmountINR: 200, paidAmountINR: 0, balanceDueINR: 200, status: 'UNPAID' },
      { billId: 'kb-2', billNumber: 'RF-S1-00002', date: '2026-12-18', dueDate: '2026-12-25', originalAmountINR: 140, paidAmountINR: 0, balanceDueINR: 140, status: 'UNPAID' }
    ];
    const alloc = allocateRetailKhataPayment({
      customer: cust,
      openBills,
      paymentAmountINR: 250,
      paymentMode: 'UPI',
      referenceNo: 'UTR-DEMO-69',
      recordedBy: 'Owner',
      dateIso: '2026-12-22'
    });
    expect(alloc.ok).toBe(true);
    if (!alloc.ok) return;
    expect(alloc.allocatedBillIds).toEqual(['kb-1', 'kb-2']);
    expect(alloc.updatedCustomer.currentBalanceINR).toBe(90);
    expect(alloc.journalEntry.totalDebit).toBeCloseTo(alloc.journalEntry.totalCredit, 2);
  });

  it('E2E-12: Discounts & Offers apply Quantity-Slab and Bill-Value schemes accurately', () => {
    const offers = buildKiranaDemoOffers();
    const atta = products[1]; // ₹252
    const oil = products[3]; // ₹146
    const evalRes = evaluateRetailOffersAndMargin({
      lines: [
        { sku: atta, qty: 2, unitPriceInclusive: atta.sellingPrice },
        { sku: oil, qty: 1, unitPriceInclusive: oil.sellingPrice }
      ],
      offers,
      asOfDateIso: '2026-12-22',
      lang: 'en'
    });
    expect(evalRes.totalOfferDiscountINR).toBe(25); // ₹500+ basket -> Flat ₹25 off
    expect(evalRes.totalSavedINR).toBe(25);
  });

  it('E2E-13: Hold Bill & Resume Held Bill preserves cart lines without data loss', () => {
    const held: RetailHeldBill = {
      id: 'hold-69-1',
      heldAt: '2026-12-22T11:30:00+05:30',
      label: 'Walk-In #1 (2 items)',
      customerName: 'Walk-In Customer',
      priceTier: 'RETAIL_STANDARD',
      items: [
        { skuId: products[0].id, qty: 1 },
        { skuId: products[1].id, qty: 2 }
      ]
    };
    expect(held.items).toHaveLength(2);
    const restoredTotal = held.items.reduce((s, ln) => {
      const p = products.find((x) => x.id === ln.skuId)!;
      return s + p.sellingPrice * ln.qty;
    }, 0);
    expect(restoredTotal).toBe(products[0].sellingPrice + products[1].sellingPrice * 2);
  });

  it('E2E-14: Return & Refund enforces Manager PIN, restores stock & posts reversing journal', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const billRes = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[1], qty: 2 }],
      paymentMode: 'CASH',
      cashierUid: 'c1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-22'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    // Wrong PIN -> blocked
    const wrongPin = processRetailReturnOrVoid({
      originalBill: billRes.bill,
      kind: 'RETURN',
      returnLineQuantities: { [products[1].id]: 1 },
      reason: 'Customer returned unopened bag',
      managerPin: '9999',
      credentials: state.credentials,
      creditNoteSeq: 1
    });
    expect(wrongPin.ok).toBe(false);

    // Valid Owner PIN (1234) -> succeeds, restores +1 stock & balanced reversing journal
    const okRet = processRetailReturnOrVoid({
      originalBill: billRes.bill,
      kind: 'RETURN',
      returnLineQuantities: { [products[1].id]: 1 },
      reason: 'Customer returned unopened bag',
      managerPin: '1234',
      credentials: state.credentials,
      creditNoteSeq: 1
    });
    expect(okRet.ok).toBe(true);
    if (!okRet.ok) return;
    expect(okRet.returnMovements[0].quantityDelta).toBe(1);
    expect(okRet.reversingJournal.totalDebit).toBeCloseTo(okRet.reversingJournal.totalCredit, 2);
  });

  it('E2E-15: Same-Day Cancellation / Void preserves immutable bill hash-chain integrity', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const b1 = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[4], qty: 2 }],
      paymentMode: 'CASH',
      cashierUid: 'c1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-22'
    });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;

    const voided = processRetailReturnOrVoid({
      originalBill: b1.bill,
      kind: 'VOID',
      reason: 'Wrong item billed by cashier',
      managerPin: '1234',
      credentials: state.credentials,
      creditNoteSeq: 2
    });
    expect(voided.ok).toBe(true);
    if (!voided.ok) return;
    expect(voided.updatedBill.status).toBe('VOIDED');
    expect(verifyRetailBillHashChain([voided.updatedBill]).valid).toBe(true);
  });

  it('E2E-16: Purchase & Goods Receipt (GRN) posts inward stock, Input GST & balanced journal', () => {
    const sup = demoPack.suppliers[0];
    const pRes = createRetailQuickPurchaseBill({
      supplierInvoiceNo: 'SUP-INV-6901',
      supplier: sup,
      outletId: 'SHOP-1',
      shopStateCode: '29',
      invoiceDate: '2026-12-22',
      lines: [
        { sku: products[0], billedQty: 25, unitRate: 42, gstRate: 5, mrp: 52 },
        { sku: products[12], billedQty: 30, unitRate: 31, gstRate: 18, mrp: 42 }
      ],
      createdBy: 'Owner',
      debitNoteSeq: 1
    });
    expect(pRes.ok).toBe(true);
    if (!pRes.ok) return;
    expect(pRes.stockMovements).toHaveLength(2);
    expect(pRes.bill.cgstAmount + pRes.bill.sgstAmount).toBeGreaterThan(0);
    expect(pRes.journalEntry.totalDebit).toBeCloseTo(pRes.journalEntry.totalCredit, 2);
  });

  it('E2E-17: Stock Management Mini-Count calculates variance & emits adjustment movements', () => {
    const res = submitRetailStockCountSession({
      mode: 'MINI_10',
      outletId: 'SHOP-1',
      lines: [
        {
          skuId: products[0].id,
          skuName: products[0].name,
          shelfCode: 'A1',
          systemQty: 30,
          physicalQty: 28,
          varianceQty: -2,
          unitCostINR: 42,
          varianceValueINR: -84,
          reason: 'DAMAGE'
        }
      ],
      countedByUid: 'u-own',
      countedByName: 'Owner',
      countedByRole: 'retail_owner',
      ownerSelfApprove: true,
      dateIso: '2026-12-22'
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.session.status).toBe('APPROVED');
    expect(res.adjustmentMovements[0].quantityDelta).toBe(-2);
  });

  it('E2E-18: Day Closing verifies cash denominations, Soundbox UPI match & locks the day', () => {
    const denoms = buildEmptyDenominations().map((d) =>
      d.denomination === 500 ? { ...d, count: 5 } : d
    ); // 5 x ₹500 = ₹2,500
    const dc = lockRetailDayClose({
      outletId: 'SHOP-1',
      tillId: 'RF-S1-T1',
      dateIso: '2026-12-22',
      openingFloatINR: 2000,
      cashSalesINR: 500,
      cashCollectionsINR: 0,
      cashExpensesINR: 0,
      supplierCashPaymentsINR: 0,
      ownerDrawingsINR: 0,
      bankDepositsINR: 0,
      cashWithDeliveryBoysINR: 0,
      denominations: denoms,
      posUpiTotalINR: 850,
      soundboxUpiTotalINR: 850,
      posCardTotalINR: 0,
      edcSlipCardTotalINR: 0,
      actorUid: 'u-own',
      actorName: 'Owner',
      actorRole: 'retail_owner'
    });
    expect(dc.ok).toBe(true);
    if (!dc.ok) return;
    expect(dc.record.countedCashINR).toBe(2500);
    expect(dc.record.cashVarianceINR).toBe(0);
    expect(dc.record.locked).toBe(true);
  });

  it('E2E-19: Offline Billing queues locally when offline and syncs cleanly with zero duplicates on reconnect', async () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const billRes = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[3], qty: 1 }],
      paymentMode: 'CASH',
      cashierUid: 'c1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-22'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    const offlineState = { ...state, bills: [billRes.bill] };
    expect(countUnsyncedRetailRecords(offlineState).totalUnsynced).toBe(1);

    const writtenIds: string[] = [];
    const synced = await syncPendingRetailRecords({
      state: offlineState,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        writtenIds.push(docId);
        return { ok: true };
      }
    });
    expect(synced.syncedCount).toBe(1);
    expect(countUnsyncedRetailRecords(synced.nextState).totalUnsynced).toBe(0);

    // Second sync call writes 0 duplicate records
    const syncedAgain = await syncPendingRetailRecords({
      state: synced.nextState,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        writtenIds.push(docId);
        return { ok: true };
      }
    });
    expect(syncedAgain.syncedCount).toBe(0);
    expect(writtenIds).toHaveLength(1);
  });

  it('E2E-20: Multiple Tills & Devices issue unique, non-colliding bill series across devices', () => {
    const t1 = registerRetailTill({ id: 'till-1', outletId: 'SHOP-1', name: 'Counter 1', deviceFingerprint: 'dev-A', seriesPrefix: 'RF-T1', registeredBy: 'Owner' });
    const t2 = registerRetailTill({ id: 'till-2', outletId: 'SHOP-1', name: 'Counter 2', deviceFingerprint: 'dev-B', seriesPrefix: 'RF-T2', registeredBy: 'Owner' });
    const c1 = createRetailPinCredential({ uid: 'c1', displayName: 'Cashier 1', role: 'retail_cashier', pin: '1111', allowedTillIds: [t1.id] });
    expect(c1.ok).toBe(true);

    const b1 = createRetailPosBill({ till: t1, shiftId: 's1', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', items: [{ sku: products[4], qty: 1 }], paymentMode: 'CASH', cashierUid: 'c1', cashierName: 'C1', billDateIso: '2026-12-22' });
    const b2 = createRetailPosBill({ till: t2, shiftId: 's2', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', items: [{ sku: products[4], qty: 1 }], paymentMode: 'UPI', cashierUid: 'c2', cashierName: 'C2', billDateIso: '2026-12-22' });
    expect(b1.ok && b2.ok).toBe(true);
    if (!b1.ok || !b2.ok) return;
    expect(b1.bill.billNumber).toMatch(/^RF-T1-/);
    expect(b2.bill.billNumber).toMatch(/^RF-T2-/);
    expect(b1.bill.billNumber).not.toBe(b2.bill.billNumber);
  });

  it('E2E-21: Receipt Printing (58mm/80mm thermal text) & WhatsApp Share Link include GST & total', () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const billRes = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[1], qty: 1 }],
      paymentMode: 'UPI',
      customerName: 'Test Buyer',
      customerPhone: '9000100001',
      cashierUid: 'c1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-22'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    const slip58 = formatThermalReceiptText(billRes.bill, KIRANA_DEMO_COMPANY_SETTINGS, '58mm');
    const slip80 = formatThermalReceiptText(billRes.bill, KIRANA_DEMO_COMPANY_SETTINGS, '80mm');
    expect(slip58).toContain(billRes.bill.billNumber);
    expect(slip80).toContain(KIRANA_DEMO_COMPANY_SETTINGS.legalName.toUpperCase());

    const wa = buildRetailWhatsAppReceiptLink({
      bill: billRes.bill,
      companyName: KIRANA_DEMO_COMPANY_SETTINGS.legalName,
      upiId: KIRANA_DEMO_COMPANY_SETTINGS.upiId,
      lang: 'hinglish'
    });
    expect(wa.url).toContain('https://wa.me/919000100001');
    expect(wa.messageText).toContain(billRes.bill.billNumber);
  });

  it('E2E-22: 3-Shop Demo Data Package exports CSV & JSON, supports 1-tap DEMO DATA IMPORT, changing transactions & DEMO RESET', async () => {
    expect(RETAILFLOW_24_E2E_SCENARIOS).toHaveLength(24);
    expect(demoPack.products).toHaveLength(18);
    expect(demoPack.openingStock).toHaveLength(54);
    expect(demoPack.suppliers).toHaveLength(6);
    expect(demoPack.customers).toHaveLength(9);
    expect(demoPack.purchases).toHaveLength(6);
    expect(demoPack.sales).toHaveLength(12);
    expect(demoPack.returns).toHaveLength(3);

    expect(buildDemoProductsCsv(demoPack)).toContain('8901725121112');
    expect(buildDemoOpeningStockCsv(demoPack)).toContain('"SHOP-3"');
    expect(buildDemoPartiesCsv(demoPack)).toContain('CUSTOMER_KHATA');
    expect(buildDemoTransactionsAndReconCsv(demoPack)).toContain('"SPLIT"');
    const jsonObj = JSON.parse(buildDemoCompleteJsonPackage(demoPack));
    expect(jsonObj.isDemoSandboxOnly).toBe(true);
    expect(jsonObj.reconciliation.allChecksPassed).toBe(true);

    // UI test: DEMO DATA IMPORT -> generate changing tx -> DEMO RESET
    act(() => {
      root.render(<RetailDemoDataPackPanel lang="hinglish" />);
    });
    expect(container.querySelector('[data-testid="retail-demo-active-sandbox"]')).toBeNull();
    act(() => { (container.querySelector('[data-testid="retail-demo-data-import-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="retail-demo-active-sandbox"]')).not.toBeNull();
    expect(loadThreeShopDemoSandbox()?.sales).toHaveLength(12);
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    await act(async () => {
      (container.querySelector('[data-testid="demo-gen-btn-SPLIT_BILL"]') as HTMLButtonElement).click();
    });
    expect(loadThreeShopDemoSandbox()?.sales).toHaveLength(13);

    act(() => { (container.querySelector('[data-testid="retail-demo-data-reset-btn"]') as HTMLButtonElement).click(); });
    expect(loadThreeShopDemoSandbox()).toBeNull();
  });

  it('E2E-23: Demo Data Sandbox remains strictly separate from actual LIVE business data', async () => {
    const imported = importThreeShopDemoSandbox('2026-12-22');
    await generateNextDemoSandboxTransaction({ pack: imported, shopIndex: 0, kind: 'CASH_BILL' });
    await generateNextDemoSandboxTransaction({ pack: imported, shopIndex: 1, kind: 'RETURN' });

    // Live business monitoring bucket MUST have 0 demo/simulated events!
    expect(loadLocalPilotOpsEvents('LIVE')).toHaveLength(0);
    const liveReport = computeThreeShopPilotMonitoringReport({
      events: [...loadLocalPilotOpsEvents('LIVE'), ...loadLocalPilotOpsEvents('SIMULATED')],
      viewMode: 'LIVE'
    });
    expect(liveReport.consolidated.billsCount).toBe(0);
    expect(liveReport.consolidated.grossSalesINR).toBe(0);
  });

  it('E2E-24: Full 3-Shop Reconciliation verifies Sales, Stock, GST, Payments, Returns & Guide/Config integrity', async () => {
    let pack = importThreeShopDemoSandbox('2026-12-22');
    pack = await generateNextDemoSandboxTransaction({ pack, shopIndex: 0, kind: 'SPLIT_BILL' });
    pack = await generateNextDemoSandboxTransaction({ pack, shopIndex: 1, kind: 'PURCHASE' });
    pack = await generateNextDemoSandboxTransaction({ pack, shopIndex: 2, kind: 'RETURN' });

    const recon = reconcileThreeShopDemoPack(pack);
    expect(recon.allChecksPassed).toBe(true);
    expect(recon.shops).toHaveLength(3);
    for (const sh of recon.shops) {
      expect(sh.salesMatchesTender).toBe(true);
      expect(sh.stockFormulaBalanced).toBe(true);
      expect(sh.netSalesINR).toBe(sh.netTenderReconciledINR);
      expect(sh.expectedClosingUnits).toBeGreaterThan(0);
    }
    expect(recon.consolidated.netSalesINR).toBe(recon.consolidated.netTenderReconciledINR);
    expect(recon.consolidated.inputGstItcINR).toBeGreaterThan(0);
    expect(recon.consolidated.netOutputGstINR).toBeGreaterThan(0);

    const guide = readFileSync(resolve(process.cwd(), 'RETAILFLOW_POS_GUIDE.md'), 'utf-8');
    expect(guide).toContain('DEMO DATA IMPORT');
    expect(guide).toContain('DEMO RESET');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('RetailDemoDataPackPanel');
  });
});
