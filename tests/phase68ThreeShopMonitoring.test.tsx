import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildPilotEventIdempotencyKey,
  buildPilotMonitoringCsv,
  buildPilotMonitoringJson,
  clearPilotMonitoringStoresForTests,
  computeThreeShopPilotMonitoringReport,
  emitPosBillOperationalEvents,
  emitPosReturnOperationalEvents,
  emitPurchaseOperationalEvents,
  emitStockCountOperationalEvent,
  emitSyncStatusOperationalEvent,
  filterIsolatedPilotEvents,
  loadLocalPilotOpsEvents,
  runThreeShopDemoSimulationCycle,
  THREE_PILOT_DEMO_SHOPS
} from '../src/lib/pilotMonitoringEngine';
import { createRetailPosBill } from '../src/lib/retailFlowEngine';
import { buildKiranaDemoProducts } from '../src/lib/retailKiranaDemoData';
import { VendorPilotOpsMonitorPanel } from '../src/components/VendorPilotOpsMonitorPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  RetailCreditNote,
  RetailPurchaseBill,
  RetailStockCountSession,
  RetailTill
} from '../src/types/domain';

describe('Phase 68: Complete Three-Shop Pilot Monitoring (Actual POS -> Vendor Console, Idempotency, Strict Tenant/Shop Isolation, Live vs Simulated/Demo Separation, Demo Simulator & CSV/JSON Exports)', () => {
  let container: HTMLDivElement;
  let root: Root;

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

  it('1. End-to-End POS Transaction -> Vendor Console Reporting across 3 independent shops with idempotent deduplication (zero double-counting)', async () => {
    const products = buildKiranaDemoProducts();
    const sku1 = products[0];
    const till1: RetailTill = {
      id: 'till-s1-1',
      outletId: 'SHOP-1',
      name: 'Shop 1 Till',
      deviceFingerprint: 'dev-fp-s1',
      seriesPrefix: 'RF-S1',
      lastBillSeq: 0,
      lastBillHash: 'GENESIS',
      idleLockMinutes: 15,
      active: true,
      registeredAt: '2026-12-22T09:00:00+05:30',
      registeredBy: 'Owner A'
    };

    const billRes = createRetailPosBill({
      till: till1,
      shiftId: 'shift-s1-1',
      cashierUid: 'cashier-1',
      cashierName: 'Cashier 1',
      gstStatus: 'REGULAR',
      customerName: 'Walk-in',
      paymentMode: 'UPI',
      items: [{ sku: sku1, qty: 2 }],
      priceTier: 'RETAIL_STANDARD',
      billDateIso: '2026-12-22'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    // Emit POS bill into Live Monitoring — then replay the EXACT same bill twice to prove duplicate prevention!
    await emitPosBillOperationalEvents({
      tenantId: 'tenant-shop-a',
      shopId: 'SHOP-1',
      shopLabel: 'Shop 1 — Real Kirana',
      bill: billRes.bill,
      pendingTxCount: 0,
      isOnline: true,
      dataMode: 'LIVE',
      syncCloud: false
    });
    await emitPosBillOperationalEvents({
      tenantId: 'tenant-shop-a',
      shopId: 'SHOP-1',
      shopLabel: 'Shop 1 — Real Kirana',
      bill: billRes.bill,
      pendingTxCount: 0,
      isOnline: true,
      dataMode: 'LIVE',
      syncCloud: false
    });

    // Emit actual Return on Shop 1
    const mockCn: RetailCreditNote = {
      id: 'cn-68-1',
      creditNoteNumber: 'RCN-001',
      originalBillId: billRes.bill.id,
      originalBillNumber: billRes.bill.billNumber,
      outletId: 'SHOP-1',
      tillId: till1.id,
      kind: 'RETURN',
      date: '2026-12-22',
      createdAt: '2026-12-22T12:15:00+05:30',
      reason: 'Damaged pack',
      approvedByManagerUid: 'mgr-1',
      approvedByManagerName: 'Manager',
      returnedLines: [],
      taxableRefund: 38.1,
      gstRefund: 1.9,
      totalCreditINR: 40,
      syncStatus: 'SYNCED'
    };
    await emitPosReturnOperationalEvents({
      tenantId: 'tenant-shop-a',
      shopId: 'SHOP-1',
      shopLabel: 'Shop 1 — Real Kirana',
      tillId: 'RF-S1',
      creditNote: mockCn,
      returnedUnits: 1,
      isOnline: true,
      dataMode: 'LIVE',
      syncCloud: false
    });

    // Emit actual Purchase on Shop 2 (independent tenant-shop-b!)
    const mockPurch: RetailPurchaseBill = {
      id: 'pur-68-1',
      supplierInvoiceNo: 'SUP-901',
      supplierId: 'sup-1',
      supplierName: 'Metro Wholesale',
      outletId: 'SHOP-2',
      invoiceDate: '2026-12-22',
      dueDate: '2027-01-06',
      supplyType: 'INTRA_STATE',
      lines: [
        {
          skuId: sku1.id,
          skuName: sku1.name,
          hsnCode: sku1.hsnCode,
          billedQty: 20,
          freeQty: 0,
          receivedGoodQty: 20,
          shortQty: 0,
          damagedQty: 0,
          unitRate: 50,
          tradeDiscountPercent: 0,
          gstRate: 5,
          taxableValue: 1000,
          cgstAmount: 25,
          sgstAmount: 25,
          igstAmount: 0,
          lineTotal: 1050,
          mrp: 70
        }
      ],
      taxableValue: 1000,
      cgstAmount: 25,
      sgstAmount: 25,
      igstAmount: 0,
      grandTotal: 1050,
      debitNoteDeductionINR: 0,
      netPayableINR: 1050,
      amountPaidINR: 0,
      balanceDueINR: 1050,
      status: 'UNPAID',
      createdBy: 'Owner B',
      createdAt: '2026-12-22T13:00:00+05:30',
      syncStatus: 'SYNCED'
    };
    await emitPurchaseOperationalEvents({
      tenantId: 'tenant-shop-b',
      shopId: 'SHOP-2',
      shopLabel: 'Shop 2 — Real Mart',
      purchaseBill: mockPurch,
      dataMode: 'LIVE',
      syncCloud: false
    });

    // Emit actual Stock Count + Sync Error on Shop 3 (independent tenant-shop-c!)
    const mockSession: RetailStockCountSession = {
      id: 'sc-68-1',
      mode: 'MINI_10',
      outletId: 'SHOP-3',
      date: '2026-12-22',
      status: 'APPROVED',
      lines: [
        {
          skuId: sku1.id,
          skuName: sku1.name,
          shelfCode: 'A1',
          systemQty: 10,
          physicalQty: 8,
          varianceQty: -2,
          unitCostINR: 50,
          varianceValueINR: -100
        }
      ],
      totalVarianceValueINR: -100,
      countedByUid: 'owner-c',
      countedByName: 'Owner C',
      createdAt: '2026-12-22T14:00:00+05:30',
      syncStatus: 'SYNCED'
    };
    await emitStockCountOperationalEvent({
      tenantId: 'tenant-shop-c',
      shopId: 'SHOP-3',
      shopLabel: 'Shop 3 — Real Store',
      session: mockSession,
      dataMode: 'LIVE',
      syncCloud: false
    });
    await emitSyncStatusOperationalEvent({
      tenantId: 'tenant-shop-c',
      shopId: 'SHOP-3',
      shopLabel: 'Shop 3 — Real Store',
      tillId: 'RF-S3',
      syncId: 'sync-err-68-1',
      ok: false,
      isOnline: true,
      pendingTxCount: 3,
      errorMessage: 'Transient network drop for owner@c.in 9845011111',
      dataMode: 'LIVE',
      syncCloud: false
    });

    // Also run SIMULATED Demo cycle to prove LIVE report NEVER leaks simulated data!
    await runThreeShopDemoSimulationCycle(1);

    const liveEvents = loadLocalPilotOpsEvents('LIVE');
    const simEvents = loadLocalPilotOpsEvents('SIMULATED');
    expect(simEvents.length).toBeGreaterThan(0);

    // Feed BOTH live and simulated events into LIVE report -> MUST include ONLY LIVE events!
    const liveReport = computeThreeShopPilotMonitoringReport({
      events: [...liveEvents, ...simEvents, liveEvents[0]],
      viewMode: 'LIVE'
    });

    expect(liveReport.viewMode).toBe('LIVE');
    expect(liveReport.duplicatesPreventedCount).toBe(1);
    expect(liveReport.consolidated.shopsMonitoredCount).toBe(3);
    expect(liveReport.consolidated.billsCount).toBe(1);
    expect(liveReport.consolidated.grossSalesINR).toBe(billRes.bill.grandTotal);
    expect(liveReport.consolidated.returnsCount).toBe(1);
    expect(liveReport.consolidated.returnsINR).toBe(40);
    expect(liveReport.consolidated.purchasesCount).toBe(1);
    expect(liveReport.consolidated.purchasesINR).toBe(1050);
    expect(liveReport.consolidated.totalPendingTxCount).toBe(3);
    expect(liveReport.consolidated.totalErrorsCount).toBe(1);
    expect(liveReport.consolidated.paymentTotalsINR.UPI).toBe(billRes.bill.grandTotal);

    // Strict Tenant & Shop Isolation check
    const onlyTenantA = filterIsolatedPilotEvents(liveEvents, { allowedModes: ['LIVE'], tenantId: 'tenant-shop-a' });
    expect(onlyTenantA.every((e) => e.tenantId === 'tenant-shop-a' && e.shopId === 'SHOP-1')).toBe(true);
    expect(buildPilotEventIdempotencyKey('tenant-shop-a', 'SHOP-1', 'POS_BILL', 'b1')).not.toBe(
      buildPilotEventIdempotencyKey('tenant-shop-b', 'SHOP-1', 'POS_BILL', 'b1')
    );

    // Shop 3 error message is PII-sanitized
    const shop3 = liveReport.shops.find((s) => s.shopId === 'SHOP-3')!;
    expect(shop3.deviceStatus).toBe('DEGRADED');
    expect(shop3.recentErrors[0]).not.toContain('owner@c.in');
    expect(shop3.recentErrors[0]).not.toContain('9845011111');

    // CSV & JSON exports for Consolidated and Individual Shop
    const csvAll = buildPilotMonitoringCsv(liveReport, 'ALL');
    expect(csvAll).toContain('"LIVE"');
    expect(csvAll).toContain('"SHOP-1"');
    expect(csvAll).toContain('"SHOP-2"');
    expect(csvAll).toContain('"SHOP-3"');

    const csvShop1 = buildPilotMonitoringCsv(liveReport, 'tenant-shop-a::SHOP-1');
    expect(csvShop1).toContain('"SHOP-1"');
    expect(csvShop1).not.toContain('"SHOP-2"');

    const jsonAll = JSON.parse(buildPilotMonitoringJson(liveReport, 'ALL'));
    expect(jsonAll.dataMode).toBe('LIVE');
    expect(jsonAll.isRealBusinessPerformance).toBe(true);
    expect(jsonAll.shops).toHaveLength(3);
  });

  it('2. Never shows sample/simulated figures in LIVE mode when 0 live events exist, and runs full interactive 3-shop Demo Simulator in Vendor Console UI', async () => {
    await runThreeShopDemoSimulationCycle(1);
    const simOnly = loadLocalPilotOpsEvents('SIMULATED');

    act(() => {
      root.render(
        <VendorPilotOpsMonitorPanel
          lang="hinglish"
          demoMode={false}
          liveEventsOverride={[]}
          simulatedEventsOverride={simOnly}
        />
      );
    });
    expect(container.querySelector('[data-testid="pilot-ops-mode-banner"]')?.getAttribute('data-pilot-mode')).toBe('LIVE');
    expect(container.querySelector('[data-testid="pilot-live-empty-state"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-kpi-bills-returns"]')?.textContent).toBe('0 / 0');
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => { (container.querySelector('[data-testid="pilot-ops-mode-sim-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="pilot-demo-simulator-controls"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-shop-card-SHOP-1"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-shop-card-SHOP-2"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-shop-card-SHOP-3"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-ops-events-virtual-list"]')).not.toBeNull();

    act(() => { (container.querySelector('[data-testid="pilot-scope-SHOP-2"]') as HTMLButtonElement).click(); });
    expect(THREE_PILOT_DEMO_SHOPS).toHaveLength(3);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('3. Verifies Firestore tenant-isolation & idempotency rules and lazy vendor-console pinning', () => {
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /pilot_ops_monitor/{eventId}');
    expect(rulesSrc).toContain('match /pilot_ops_events/{eventId}');
    expect(rulesSrc).toContain("request.resource.data.dataMode == 'LIVE'");
    expect(rulesSrc).toContain('request.resource.data.idempotencyKey == eventId');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('/VendorPilotOpsMonitorPanel');
  });
});
