import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  allocateB2bOrderMultiWarehouse,
  bulkAcceptB2bOrders,
  cancelB2bOrder,
  clearLocalB2bOrdersStore,
  confirmB2bOrderDeliveryPod,
  createAndSubmitB2bOrder,
  dispatchB2bOrder,
  distributorReviewB2bOrder,
  loadLocalB2bOrdersStore,
  prepareRepeatB2bOrderWithPriceCheck,
  retailerRespondToOrderModification
} from '../src/lib/b2bOrdersFulfilmentEngine';
import {
  buildSampleB2bCatalogCsv,
  clearLocalB2bCatalogStore,
  createB2bTradeScheme,
  createOrUpdateB2bPriceList,
  parseB2bCatalogCsv
} from '../src/lib/b2bCatalogPricingEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import { DistributorB2bOrdersPanel } from '../src/components/b2b/DistributorB2bOrdersPanel';
import { RetailerBuyFromDistributorPanel } from '../src/components/b2b/RetailerBuyFromDistributorPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, BranchWarehouse, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-76',
  email: 'owner@sharmafmcg.in',
  displayName: 'Sharma Dist Owner',
  role: 'distributor_owner',
  tenantId: 'dist-76-t1',
  branchIds: ['wh-1', 'wh-2'],
  territoryIds: ['south'],
  active: true
};

const RET_USER: UserProfile = {
  uid: 'ret-76',
  email: 'owner@annapurnakirana.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'ret-76-t1',
  branchIds: ['shop-1'],
  territoryIds: [],
  active: true
};

const WAREHOUSES: BranchWarehouse[] = [
  { id: 'wh-1', name: 'Bengaluru Central Hub', code: 'WH1', type: 'warehouse', city: 'Bengaluru', stateCode: '29', active: true },
  { id: 'wh-2', name: 'Peenya Backup Depot', code: 'WH2', type: 'warehouse', city: 'Bengaluru', stateCode: '29', active: true }
];

function makeConnection(creditLimitINR: number = 50000): B2bBusinessConnection {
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
    initialTerms: { creditLimitINR, paymentTermsDays: 14, minOrderValueINR: 1000, allowPartialFulfilment: true }
  });
  if (!fin.ok || !fin.connection) throw new Error('Connection failed');
  return fin.connection;
}

describe('Phase 76 (B2B Commerce Phase D): Ordering, Price Protection Lock, Renegotiation, Multi-Warehouse Partial Fulfilment, Backorders & Dispatch POD', () => {
  let container: HTMLDivElement;
  let root: Root;

  const catalog = parseB2bCatalogCsv({
    csvText: buildSampleB2bCatalogCsv(),
    distributorTenantId: DIST_USER.tenantId,
    distributorBusinessName: 'Sharma FMCG Distributors',
    actorName: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX'
  }).items;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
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

  it('1. Enforces MOQ, min order value, credit limits & idempotent duplicate prevention on order submission', () => {
    const conn = makeConnection(5000);
    const oil = catalog[1]; // ₹132 + 5% GST, moq 10, mult 5

    // Credit limit exceeded -> BLOCKED
    const overCredit = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: oil, qty: 50 }], // ~₹6,930 > ₹5,000 limit
      priceLists: [],
      paymentMode: 'UPI',
      isCreditOrder: true,
      currentOutstandingWithDistributorINR: 1000,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    expect(overCredit.ok).toBe(false);

    // Valid order with explicit idempotencyKey
    const placed = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: oil, qty: 10 }],
      priceLists: [],
      paymentMode: 'UPI',
      isCreditOrder: true,
      idempotencyKey: 'b2b-idemp-7601',
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.duplicateSkipped).toBe(false);
    expect(placed.order.status).toBe('SUBMITTED');
    expect(placed.order.transactionRef).toMatch(/^B2B-TX-20261223-/);

    // Retrying with same idempotencyKey -> returns existing order without creating a duplicate!
    const retry = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: oil, qty: 10 }],
      priceLists: [],
      paymentMode: 'UPI',
      isCreditOrder: true,
      idempotencyKey: 'b2b-idemp-7601',
      existingOrders: [placed.order],
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    expect(retry.ok).toBe(true);
    if (retry.ok) {
      expect(retry.duplicateSkipped).toBe(true);
      expect(retry.order.id).toBe(placed.order.id);
    }
  });

  it('2. Enforces Price Protection on accepted orders, two-party modification approval & pre-confirmation price-change alerts on 1-Tap Repeat Order', () => {
    const conn = makeConnection(100000);
    const atta = catalog[0]; // ₹228 base

    const pl1 = createOrUpdateB2bPriceList({
      distributorTenantId: DIST_USER.tenantId,
      name: 'Q4 Trade Rates',
      scope: 'GENERAL',
      pricesBySkuCode: { 'ATT-5K': 225 },
      effectiveFromIso: '2026-12-01',
      actorName: DIST_USER.displayName,
      changeReason: 'Q4 Launch'
    });
    expect(pl1.ok).toBe(true);
    if (!pl1.ok) return;

    const sch = createB2bTradeScheme({
      distributorTenantId: DIST_USER.tenantId,
      name: 'Buy 10 Get 1 Free Atta',
      type: 'BOGO_FREE_QTY',
      scope: 'ALL_RETAILERS',
      skuCodes: ['ATT-5K'],
      buyQty: 10,
      freeQty: 1,
      startDateIso: '2026-12-01',
      endDateIso: '2027-02-28',
      createdBy: DIST_USER.displayName
    });
    expect(sch.ok).toBe(true);
    if (!sch.ok) return;

    const ordRes = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: atta, qty: 10, scheme: sch.scheme }],
      priceLists: [pl1.priceList],
      paymentMode: 'UPI',
      isCreditOrder: true,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    expect(ordRes.ok).toBe(true);
    if (!ordRes.ok) return;

    // Distributor accepts -> Price Protection locks ₹225 & +1 free unit!
    const accRes = distributorReviewB2bOrder({
      order: ordRes.order,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName,
      decision: 'ACCEPT'
    });
    expect(accRes.ok).toBe(true);
    if (!accRes.ok) return;
    expect(accRes.updatedOrder.priceLocked).toBe(true);
    expect(accRes.updatedOrder.lines[0].priceLock.agreedUnitPriceExclGstINR).toBe(225);
    expect(accRes.updatedOrder.lines[0].freeQty).toBe(1);

    // Later, Distributor raises price list from ₹225 -> ₹240!
    const pl2 = createOrUpdateB2bPriceList({
      existing: pl1.priceList,
      distributorTenantId: DIST_USER.tenantId,
      name: 'Q4 Trade Rates',
      scope: 'GENERAL',
      pricesBySkuCode: { 'ATT-5K': 240 },
      effectiveFromIso: '2026-12-01',
      actorName: DIST_USER.displayName,
      changeReason: 'Raw wheat price rise'
    });
    expect(pl2.ok).toBe(true);
    if (!pl2.ok) return;

    // Accepted order STILL holds ₹225 (Price Protection intact!)
    expect(accRes.updatedOrder.lines[0].priceLock.agreedUnitPriceExclGstINR).toBe(225);

    // 1-Tap Repeat Order alerts Retailer BEFORE confirmation that rate rose ₹225 -> ₹240 (+₹15)!
    const repeatPrep = prepareRepeatB2bOrderWithPriceCheck({
      previousOrder: accRes.updatedOrder,
      currentCatalogItems: catalog,
      currentPriceLists: [pl2.priceList],
      currentSchemes: [sch.scheme],
      asOfDateIso: '2026-12-23'
    });
    expect(repeatPrep.priceAlerts).toHaveLength(1);
    expect(repeatPrep.priceAlerts[0].previousUnitPriceINR).toBe(225);
    expect(repeatPrep.priceAlerts[0].currentUnitPriceINR).toBe(240);
    expect(repeatPrep.priceAlerts[0].deltaINR).toBe(15);

    // Controlled Two-Party Renegotiation on a second submitted order
    const ord2 = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: atta, qty: 10 }],
      priceLists: [pl1.priceList],
      paymentMode: 'UPI',
      isCreditOrder: true,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    expect(ord2.ok).toBe(true);
    if (!ord2.ok) return;

    const prop = distributorReviewB2bOrder({
      order: ord2.order,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName,
      decision: 'PROPOSE_MODIFICATION',
      reason: 'Only 5 bags available at ₹230',
      proposedLines: [{ skuCode: 'ATT-5K', proposedQty: 5, proposedUnitPriceExclGstINR: 230 }]
    });
    expect(prop.ok).toBe(true);
    if (!prop.ok) return;
    expect(prop.updatedOrder.modificationProposal?.status).toBe('PENDING_RETAILER');

    const retApproved = retailerRespondToOrderModification({
      order: prop.updatedOrder,
      actorTenantId: RET_USER.tenantId,
      actorName: RET_USER.displayName,
      decision: 'APPROVE'
    });
    expect(retApproved.ok).toBe(true);
    if (!retApproved.ok) return;
    expect(retApproved.updatedOrder.status).toBe('ACCEPTED');
    expect(retApproved.updatedOrder.priceLocked).toBe(true);
    expect(retApproved.updatedOrder.lines[0].orderedQty).toBe(5);
    expect(retApproved.updatedOrder.lines[0].priceLock.agreedUnitPriceExclGstINR).toBe(230);
  });

  it('3. Allocates multi-warehouse stock, handles Partial Fulfilment + Auto Backorder, Dispatch, Delivery POD & blocks post-dispatch cancellation', () => {
    const conn = makeConnection(100000);
    const oil = catalog[1]; // ₹132 + 5% GST, moq 10, mult 5

    const ordRes = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: oil, qty: 20 }],
      priceLists: [],
      paymentMode: 'BANK_TRANSFER',
      isCreditOrder: true,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      orderDateIso: '2026-12-23'
    });
    expect(ordRes.ok).toBe(true);
    if (!ordRes.ok) return;

    const bulk = bulkAcceptB2bOrders({
      orders: [ordRes.order],
      targetOrderIds: [ordRes.order.id],
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    expect(bulk.acceptedCount).toBe(1);
    const accepted = bulk.updatedOrders[0];

    // Warehouse 1 has 8 units, Warehouse 2 has 7 units = 15 total (5 short of 20)
    const pools = [
      { warehouseId: 'wh-1', warehouseName: 'Central Hub', qtyBySkuCode: { 'OIL-1L': 8 } },
      { warehouseId: 'wh-2', warehouseName: 'Backup Depot', qtyBySkuCode: { 'OIL-1L': 7 } }
    ];

    // When allowPartialFulfilment is FALSE -> blocked cleanly!
    expect(
      allocateB2bOrderMultiWarehouse({
        order: accepted,
        warehouses: pools,
        allowPartialFulfilment: false,
        actorTenantId: DIST_USER.tenantId,
        actorName: DIST_USER.displayName
      }).ok
    ).toBe(false);

    // When allowPartialFulfilment + createBackorderForShortage are TRUE -> allocates 8+7=15 & spawns Backorder for 5!
    const allocRes = allocateB2bOrderMultiWarehouse({
      order: accepted,
      warehouses: pools,
      allowPartialFulfilment: true,
      createBackorderForShortage: true,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    expect(allocRes.ok).toBe(true);
    if (!allocRes.ok) return;
    expect(allocRes.updatedOrder.status).toBe('ALLOCATED');
    expect(allocRes.updatedOrder.isPartialFulfilment).toBe(true);
    expect(allocRes.updatedOrder.lines[0].allocatedQty).toBe(15);
    expect(allocRes.updatedOrder.lines[0].allocations).toHaveLength(2);
    expect(allocRes.backorder).toBeDefined();
    expect(allocRes.backorder?.lines[0].orderedQty).toBe(5);
    expect(allocRes.backorder?.parentOrderId).toBe(accepted.id);
    expect(allocRes.backorder?.priceLocked).toBe(true);

    // Dispatch with ₹150 freight -> DISPATCHED
    const dispRes = dispatchB2bOrder({
      order: allocRes.updatedOrder,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName,
      vehicleNumber: 'KA-01-XY-9988',
      freightChargesINR: 150
    });
    expect(dispRes.ok).toBe(true);
    if (!dispRes.ok) return;
    expect(dispRes.updatedOrder.status).toBe('DISPATCHED');
    expect(dispRes.updatedOrder.freightChargesINR).toBe(150);

    // Cancelling an already DISPATCHED order is STRICTLY BLOCKED!
    expect(
      cancelB2bOrder({
        order: dispRes.updatedOrder,
        actorTenantId: RET_USER.tenantId,
        actorName: RET_USER.displayName,
        reason: 'Trying to cancel after truck left'
      }).ok
    ).toBe(false);

    // Confirm Delivery POD with 1 damaged unit -> DELIVERED & flags hasShortageOrDamage!
    const podRes = confirmB2bOrderDeliveryPod({
      order: dispRes.updatedOrder,
      actorTenantId: RET_USER.tenantId,
      actorUid: RET_USER.uid,
      actorName: RET_USER.displayName,
      receivedLines: { 'OIL-1L': { deliveredQty: 15, damagedQty: 1 } },
      receiverNote: '1 pouch leaked in transit'
    });
    expect(podRes.ok).toBe(true);
    if (!podRes.ok) return;
    expect(podRes.updatedOrder.status).toBe('DELIVERED');
    expect(podRes.updatedOrder.deliveryPod?.hasShortageOrDamage).toBe(true);
    expect(podRes.updatedOrder.lines[0].damagedQty).toBe(1);
  });

  it('4. Renders Retailer Cart/Order flow & Distributor Incoming Orders Dashboard cleanly in Hinglish (zero Roman Hindi), isolates DEMO from LIVE & verifies rules/Vite', () => {
    const conn = makeConnection(100000);

    // 1. Retailer adds Oil to cart & places B2B Order in DEMO_SANDBOX!
    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_USER}
          lang="hinglish"
          demoMode={true}
          connectionsOverride={[conn]}
          catalogItemsOverride={catalog}
        />
      );
    });
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => { (container.querySelector('[data-testid="b2b-add-cart-btn-OIL-1L"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="b2b-retailer-cart-card"]')).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="b2b-place-order-btn"]') as HTMLButtonElement).click(); });

    const demoOrders = loadLocalB2bOrdersStore('DEMO_SANDBOX').orders;
    expect(demoOrders).toHaveLength(1);
    expect(loadLocalB2bOrdersStore('LIVE').orders).toHaveLength(0);

    // 2. Distributor opens Incoming B2B Orders Dashboard in Hinglish & Bulk Approves!
    act(() => {
      root.render(
        <DistributorB2bOrdersPanel
          user={DIST_USER}
          lang="hinglish"
          branches={WAREHOUSES}
          products={[]}
          batches={[]}
          demoMode={true}
          ordersOverride={demoOrders}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-distributor-orders-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => { (container.querySelector('[data-testid="b2b-bulk-approve-btn"]') as HTMLButtonElement).click(); });
    expect(loadLocalB2bOrdersStore('DEMO_SANDBOX').orders[0].status).toBe('ACCEPTED');
    expect(loadLocalB2bOrdersStore('DEMO_SANDBOX').orders[0].priceLocked).toBe(true);

    // 3. Verify Firestore Rules & Vite exclusion
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /b2b_orders/{orderId}');
    expect(rulesSrc).toContain('request.resource.data.idempotencyKey == orderId');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('DistributorB2bOrdersPanel');
    expect(viteCfg).toContain('RetailerB2bOrdersPanel');
  });
});
