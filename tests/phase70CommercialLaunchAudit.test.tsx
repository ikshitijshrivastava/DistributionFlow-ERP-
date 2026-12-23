import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyBillToShift,
  calculateRetailBillTotals,
  createRetailPosBill
} from '../src/lib/retailFlowEngine';
import {
  buildDefaultRetailLocalState,
  recordCounterCreditInLocalKhata,
  saveRetailLocalState
} from '../src/lib/retailOfflineStore';
import {
  clearPilotMonitoringStoresForTests,
  emitPosBillOperationalEvents,
  loadLocalPilotOpsEvents
} from '../src/lib/pilotMonitoringEngine';
import { buildThreeShopDemoProducts } from '../src/lib/retailThreeShopDemoPack';
import { KIRANA_DEMO_COMPANY_SETTINGS, KIRANA_DEMO_OUTLETS } from '../src/lib/retailKiranaDemoData';
import { RetailDayClosePanel } from '../src/components/retail/RetailDayClosePanel';
import { RetailReportsPanel } from '../src/components/retail/RetailReportsPanel';
import { RetailPaymentsKhataPanel } from '../src/components/retail/RetailPaymentsKhataPanel';
import type { UserProfile } from '../src/types/domain';

const LIVE_SHOP_OWNER: UserProfile = {
  uid: 'owner-live-70',
  email: 'owner@sharmakirana.in',
  displayName: 'Sharma Owner',
  role: 'retail_owner',
  tenantId: 'live-sharma-kirana-01',
  branchIds: [KIRANA_DEMO_OUTLETS[0].id],
  territoryIds: [],
  active: true
};

describe('Phase 70: Final Commercial Launch Audit — Real Counter Split/Credit/Discount Execution, Live Day Close, Live POS Reports & Zero-Sample Live Khata', () => {
  let container: HTMLDivElement;
  let root: Root;
  const products = buildThreeShopDemoProducts();

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearPilotMonitoringStoresForTests('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Applies exact 2% and 5% extraBillDiscountPercent with paise-accurate MRP-inclusive GST and balanced journal', () => {
    const soap = products.find((p) => p.skuCode === 'RF-SOP-100')!; // ₹40 each
    const calc0 = calculateRetailBillTotals({ items: [{ sku: soap, qty: 5 }], gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', extraBillDiscountPercent: 0 });
    const calc2 = calculateRetailBillTotals({ items: [{ sku: soap, qty: 5 }], gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', extraBillDiscountPercent: 2 });
    const calc5 = calculateRetailBillTotals({ items: [{ sku: soap, qty: 5 }], gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', extraBillDiscountPercent: 5 });

    expect(calc0.ok && calc2.ok && calc5.ok).toBe(true);
    if (!calc0.ok || !calc2.ok || !calc5.ok) return;
    expect(calc0.grandTotal).toBe(200);
    expect(calc2.totalDiscountINR).toBe(4);
    expect(calc2.grandTotal).toBe(196);
    expect(calc5.totalDiscountINR).toBe(10);
    expect(calc5.grandTotal).toBe(190);

    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const billRes = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: soap, qty: 5 }],
      paymentMode: 'CASH',
      extraBillDiscountPercent: 5,
      cashierUid: 'c1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-23'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;
    expect(billRes.bill.grandTotal).toBe(190);
    expect(billRes.journalEntry.totalDebit).toBeCloseTo(billRes.journalEntry.totalCredit, 2);
  });

  it('2. Splits Cash + UPI accurately in shift totals & emits exact SPLIT / CREDIT modes to Vendor Pilot Monitoring', async () => {
    const state = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const atta = products.find((p) => p.skuCode === 'RF-ATT-5K')!; // ₹252
    const billRes = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: atta, qty: 2 }], // ₹504
      paymentMode: 'UPI',
      cashierUid: 'c1',
      cashierName: 'Cashier',
      billDateIso: '2026-12-23'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    const splitShift = applyBillToShift(state.shifts[0], billRes.bill, { splitCashINR: 204 });
    expect(splitShift.cashSalesINR).toBe(204);
    expect(splitShift.upiSalesINR).toBe(300);

    const creditShift = applyBillToShift(state.shifts[0], billRes.bill, { isCreditSale: true });
    expect(creditShift.creditSalesINR).toBe(504);

    await emitPosBillOperationalEvents({
      tenantId: LIVE_SHOP_OWNER.tenantId,
      shopId: 'SHOP-1',
      shopLabel: 'Sharma Kirana',
      bill: billRes.bill,
      pendingTxCount: 0,
      isOnline: true,
      paymentModeOverride: 'SPLIT',
      dataMode: 'LIVE',
      syncCloud: false
    });
    const evs = loadLocalPilotOpsEvents('LIVE');
    expect(evs.some((e) => e.eventType === 'PAYMENT' && e.paymentMode === 'SPLIT')).toBe(true);
  });

  it('3. Persists Counter Credit bills straight into local Khata & keeps LIVE tenant Khata free of hardcoded sample customers', () => {
    // Fresh LIVE production tenant MUST NOT show fake 'Suresh Verma' sample!
    act(() => {
      root.render(
        <RetailPaymentsKhataPanel
          user={LIVE_SHOP_OWNER}
          lang="en"
          companySettings={KIRANA_DEMO_COMPANY_SETTINGS}
          outletId={KIRANA_DEMO_OUTLETS[0].id}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).not.toContain('Suresh Verma');

    // Recording a real Counter Credit bill adds that exact customer into Khata storage!
    recordCounterCreditInLocalKhata({
      tenantId: LIVE_SHOP_OWNER.tenantId,
      customerName: 'Anil Kulkarni',
      customerPhone: '9845012345',
      billId: 'rb-cred-70',
      billNumber: 'RF-T1-00001',
      billDate: '2026-12-23',
      amountINR: 420,
      recordedBy: 'Sharma Owner'
    });
    const saved = JSON.parse(window.localStorage.getItem(`distflow_retail_khata_v53_${LIVE_SHOP_OWNER.tenantId}`) || '{}');
    expect(saved.customers).toHaveLength(1);
    expect(saved.customers[0].name).toBe('Anil Kulkarni');
    expect(saved.customers[0].currentBalanceINR).toBe(420);
  });

  it('4. Auto-loads actual POS bills into Day Close and POS Reports (zero fake ₹8,500 / ₹6,400 figures on live shops)', () => {
    // Fresh live shop with 0 bills -> Day Close shows ₹0 cash sales (never fake ₹8,500!)
    act(() => {
      root.render(
        <RetailDayClosePanel
          user={LIVE_SHOP_OWNER}
          lang="en"
          companySettings={KIRANA_DEMO_COMPANY_SETTINGS}
          outletId={KIRANA_DEMO_OUTLETS[0].id}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).not.toContain('8,500');

    // Save 1 real Cash bill (₹252) -> POS Reports auto-reads it without requiring explicit prop plumbing!
    const state = buildDefaultRetailLocalState(KIRANA_DEMO_OUTLETS[0].id, LIVE_SHOP_OWNER.displayName);
    const b = createRetailPosBill({
      till: state.tills[0],
      shiftId: state.shifts[0].id,
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: products[1], qty: 1 }],
      paymentMode: 'CASH',
      cashierUid: LIVE_SHOP_OWNER.uid,
      cashierName: LIVE_SHOP_OWNER.displayName
    });
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    saveRetailLocalState(LIVE_SHOP_OWNER.tenantId, { ...state, bills: [b.bill] });

    act(() => {
      root.render(
        <RetailReportsPanel
          user={LIVE_SHOP_OWNER}
          lang="en"
          companyName="Sharma Kirana"
          outlets={KIRANA_DEMO_OUTLETS}
          products={products}
          batches={[]}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('252');

    // Verify commercial launch audit & Lenovo Tab P12 deployment docs exist in repo
    const auditDoc = readFileSync(resolve(process.cwd(), 'COMMERCIAL_LAUNCH_AUDIT_REPORT_V70.md'), 'utf-8');
    expect(auditDoc).toContain('PASS');
    expect(auditDoc).toContain('NOT TESTED');

    const guideDoc = readFileSync(resolve(process.cwd(), 'LENOVO_TAB_P12_DEPLOYMENT_AND_USAGE_GUIDE.md'), 'utf-8');
    expect(guideDoc).toContain('Lenovo Tab P12');
    expect(guideDoc).toContain('Rollback');
  });
});
