import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildSmartOrderConsolidationSuggestions,
  clearLocalB2bPhaseFStore,
  combineConsolidatedDispatchBatches,
  distributorReviewB2bClaim,
  generateB2bIntelligenceRecommendations,
  loadLocalB2bPhaseFStore,
  raiseB2bDigitalClaim,
  retailerReplyToB2bClaimClarification,
  splitConsolidatedDispatchBatch
} from '../src/lib/b2bConsolidationClaimsBiEngine';
import {
  clearLocalB2bFinanceStore,
  generateLinkedB2bInvoiceAndPostAccounting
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
  createOrUpdateB2bPriceList,
  parseB2bCatalogCsv
} from '../src/lib/b2bCatalogPricingEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import { B2bClaimsAndBiPanel } from '../src/components/b2b/B2bClaimsAndBiPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, B2bSharedOrder, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-78',
  email: 'owner@sharmafmcg.in',
  displayName: 'Sharma Dist Owner',
  role: 'distributor_owner',
  tenantId: 'dist-78-t1',
  branchIds: ['wh-1'],
  territoryIds: ['south'],
  active: true
};

const RET_1_USER: UserProfile = {
  uid: 'ret-78-1',
  email: 'r1@annapurnakirana.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'ret-78-t1',
  branchIds: ['shop-1'],
  territoryIds: [],
  active: true
};

function makeConn(retId: string, retName: string, territory: string): B2bBusinessConnection {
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
    responderTenantId: retId,
    responderBusinessName: retName,
    responderName: retName,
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
    initialTerms: { creditLimitINR: 200000, paymentTermsDays: 14, minOrderValueINR: 500, deliveryTerritory: territory }
  });
  if (!fin.ok || !fin.connection) throw new Error('Connection failed');
  return fin.connection;
}

describe('Phase 78 (B2B Commerce Phase F): Smart Order Consolidation, Digital Claims & Explainable B2B Intelligence', () => {
  let container: HTMLDivElement;
  let root: Root;

  const catalog = parseB2bCatalogCsv({
    csvText: buildSampleB2bCatalogCsv(),
    distributorTenantId: DIST_USER.tenantId,
    distributorBusinessName: 'Sharma FMCG Distributors',
    actorName: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX'
  }).items;

  function makeAcceptedOrder(conn: B2bBusinessConnection, qty: number): B2bSharedOrder {
    const placed = createAndSubmitB2bOrder({
      connection: conn,
      items: [{ catalogItem: catalog[1], qty }], // OIL-1L
      priceLists: [],
      paymentMode: 'UPI',
      isCreditOrder: true,
      createdByUid: conn.retailerTenantId,
      createdByName: conn.retailerBusinessName,
      orderDateIso: '2026-12-23'
    });
    if (!placed.ok) throw new Error(placed.error);
    const acc = distributorReviewB2bOrder({
      order: placed.order,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName,
      decision: 'ACCEPT'
    });
    if (!acc.ok) throw new Error(acc.error);
    return acc.updatedOrder;
  }

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bPhaseFStore('ALL');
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

  it('1. Consolidates multi-retailer orders by delivery route & warehouse, detects stock availability, supports Split & Combine, and preserves individual retailer invoices', () => {
    const c1 = makeConn('ret-78-t1', 'Annapurna Kirana', 'South Bengaluru');
    const c2 = makeConn('ret-78-t2', 'Balaji Super Mart', 'South Bengaluru');
    const c3 = makeConn('ret-78-t3', 'Lakshmi Stores', 'North Bengaluru');

    const o1 = makeAcceptedOrder(c1, 10);
    const o2 = makeAcceptedOrder(c2, 15);
    const o3 = makeAcceptedOrder(c3, 10);

    const batches = buildSmartOrderConsolidationSuggestions({
      distributorTenantId: DIST_USER.tenantId,
      orders: [o1, o2, o3],
      warehousePools: [{ warehouseId: 'wh-primary', warehouseName: 'Central Hub', qtyBySkuCode: { 'OIL-1L': 50 } }],
      actorName: DIST_USER.displayName
    });
    expect(batches).toHaveLength(2); // South Bengaluru (2 orders) & North Bengaluru (1 order)
    const southBatch = batches.find((b) => b.deliveryTerritory === 'South Bengaluru')!;
    expect(southBatch.totalOrders).toBe(2);
    expect(southBatch.totalRetailers).toBe(2);
    expect(southBatch.warehouseStockSufficient).toBe(true);
    expect(southBatch.orders.every((o) => o.individualInvoicePreserved)).toBe(true);

    // Split South batch into 2 runs
    const split = splitConsolidatedDispatchBatch({
      batch: southBatch,
      moveOrderIds: [o2.id],
      actorName: DIST_USER.displayName
    });
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    expect(split.primaryBatch.totalOrders).toBe(1);
    expect(split.splitBatch.totalOrders).toBe(1);

    // Combine split batch with North batch
    const northBatch = batches.find((b) => b.deliveryTerritory === 'North Bengaluru')!;
    const combined = combineConsolidatedDispatchBatches({
      batchA: split.splitBatch,
      batchB: northBatch,
      vehicleNumber: 'KA-01-Z-7890',
      actorName: DIST_USER.displayName
    });
    expect(combined.ok).toBe(true);
    if (!combined.ok) return;
    expect(combined.combinedBatch.totalOrders).toBe(2);
    expect(combined.combinedBatch.status).toBe('SCHEDULED');
  });

  it('2. Executes full Digital Claims lifecycle: Raise (with photo) -> Clarification -> Reply -> Approve Credit Note (adjusts Invoice + balanced reversing journals) & Replacement Order', () => {
    const conn = makeConn('ret-78-t1', 'Annapurna Kirana', 'South Route');
    const acc = makeAcceptedOrder(conn, 10);
    const alloc = allocateB2bOrderMultiWarehouse({
      order: acc,
      warehouses: [{ warehouseId: 'wh-1', warehouseName: 'Central Hub', qtyBySkuCode: { 'OIL-1L': 50 } }],
      allowPartialFulfilment: false,
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    if (!alloc.ok) throw new Error(alloc.error);
    const disp = dispatchB2bOrder({ order: alloc.updatedOrder, actorTenantId: DIST_USER.tenantId, actorName: DIST_USER.displayName });
    if (!disp.ok) throw new Error(disp.error);
    const pod = confirmB2bOrderDeliveryPod({ order: disp.updatedOrder, actorTenantId: RET_1_USER.tenantId, actorUid: RET_1_USER.uid, actorName: RET_1_USER.displayName });
    if (!pod.ok) throw new Error(pod.error);
    const invRes = generateLinkedB2bInvoiceAndPostAccounting({ order: pod.updatedOrder, actorName: DIST_USER.displayName });
    if (!invRes.ok) throw new Error(invRes.error);

    // 1. Retailer raises DAMAGED claim with photo attachment
    const raised = raiseB2bDigitalClaim({
      order: invRes.updatedOrder,
      invoice: invRes.invoice,
      category: 'DAMAGED',
      skuCode: 'OIL-1L',
      affectedQty: 2,
      claimedAmountINR: 277.2,
      description: '2 oil pouches leaked inside carton',
      attachments: [{ id: 'p1', label: 'Damaged Carton Photo', kind: 'PHOTO', dataUrlOrRef: 'photo://damaged-oil-01', uploadedAtIst: '2026-12-23T20:00:00+05:30' }],
      actorTenantId: RET_1_USER.tenantId,
      actorUid: RET_1_USER.uid,
      actorName: RET_1_USER.displayName,
      idempotencyKey: 'clm-idemp-7801'
    });
    expect(raised.ok).toBe(true);
    if (!raised.ok) return;
    expect(raised.claim.attachments).toHaveLength(1);

    // Idempotent duplicate claim skipped!
    const dupClaim = raiseB2bDigitalClaim({
      order: invRes.updatedOrder,
      category: 'DAMAGED',
      affectedQty: 2,
      claimedAmountINR: 277.2,
      description: 'Duplicate retry',
      actorTenantId: RET_1_USER.tenantId,
      actorUid: RET_1_USER.uid,
      actorName: RET_1_USER.displayName,
      idempotencyKey: 'clm-idemp-7801',
      existingClaims: [raised.claim]
    });
    expect(dupClaim.ok && dupClaim.duplicateSkipped).toBe(true);

    // 2. Distributor asks Clarification -> Retailer replies
    const ask = distributorReviewB2bClaim({
      claim: raised.claim,
      order: invRes.updatedOrder,
      invoice: invRes.invoice,
      decision: 'REQUEST_CLARIFICATION',
      note: 'Please share batch number printed on pouch',
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    expect(ask.ok).toBe(true);
    if (!ask.ok) return;
    expect(ask.updatedClaim.status).toBe('CLARIFICATION_REQUESTED');

    const reply = retailerReplyToB2bClaimClarification({
      claim: ask.updatedClaim,
      actorTenantId: RET_1_USER.tenantId,
      actorName: RET_1_USER.displayName,
      replyText: 'Batch #B-OIL-202612 printed on back seal'
    });
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.updatedClaim.status).toBe('SUBMITTED');

    // 3. Distributor Approves RETURN_AND_REFUND -> auto Credit Note, reduced Invoice balance, balanced journals & stock return!
    const settled = distributorReviewB2bClaim({
      claim: reply.updatedClaim,
      order: invRes.updatedOrder,
      invoice: invRes.invoice,
      decision: 'APPROVE',
      resolutionType: 'RETURN_AND_REFUND',
      note: 'Verified photo & batch — issuing GST credit note',
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    expect(settled.ok).toBe(true);
    if (!settled.ok) return;
    expect(settled.updatedClaim.status).toBe('SETTLED');
    expect(settled.creditNote?.totalCreditINR).toBeCloseTo(277.2, 2);
    expect(settled.updatedInvoice?.creditNotesAdjustedINR).toBeCloseTo(277.2, 2);
    expect(settled.updatedInvoice?.balanceDueINR).toBeCloseTo(invRes.invoice.grandTotalINR - 277.2, 2);
    expect(settled.distributorJournal?.totalDebit).toBeCloseTo(settled.distributorJournal?.totalCredit ?? 0, 2);
    expect(settled.retailerJournal?.totalDebit).toBeCloseTo(settled.retailerJournal?.totalCredit ?? 0, 2);
    expect(settled.returnStockMovements).toHaveLength(2);

    // 4. Separate claim approved as REPLACEMENT_ORDER -> auto-spawns ₹0 Replacement Order!
    const clm2 = raiseB2bDigitalClaim({
      order: invRes.updatedOrder,
      category: 'SHORT_DELIVERY',
      skuCode: 'OIL-1L',
      affectedQty: 1,
      claimedAmountINR: 138.6,
      description: '1 pouch short in sealed carton',
      actorTenantId: RET_1_USER.tenantId,
      actorUid: RET_1_USER.uid,
      actorName: RET_1_USER.displayName
    });
    expect(clm2.ok).toBe(true);
    if (!clm2.ok) return;
    const rep = distributorReviewB2bClaim({
      claim: clm2.claim,
      order: invRes.updatedOrder,
      decision: 'APPROVE',
      resolutionType: 'REPLACEMENT_ORDER',
      note: 'Dispatching 1 free replacement pouch on next van',
      actorTenantId: DIST_USER.tenantId,
      actorName: DIST_USER.displayName
    });
    expect(rep.ok).toBe(true);
    if (!rep.ok) return;
    expect(rep.replacementOrder?.grandTotalINR).toBe(0);
    expect(rep.replacementOrder?.parentOrderId).toBe(invRes.updatedOrder.id);
  });

  it('3. Generates explainable, overridable B2B Intelligence Alerts (reorder + best distributor, scheme expiry, price change, new launch, overdue, consolidation & sync failure)', () => {
    const c1 = makeConn('ret-78-t1', 'Annapurna Kirana', 'South Route');
    const c2 = makeConn('ret-78-t2', 'Balaji Kirana', 'South Route');
    const o1 = makeAcceptedOrder(c1, 10);
    const o2 = makeAcceptedOrder(c2, 10);

    const schExpiring = createB2bTradeScheme({
      distributorTenantId: DIST_USER.tenantId,
      name: 'Year-End Oil Bonanza',
      type: 'PERCENT_DISCOUNT',
      scope: 'ALL_RETAILERS',
      skuCodes: ['OIL-1L'],
      discountPercent: 4,
      startDateIso: '2026-12-01',
      endDateIso: '2026-12-26', // Within 5 days of 2026-12-23!
      createdBy: DIST_USER.displayName
    });
    if (!schExpiring.ok) throw new Error(schExpiring.error);

    const pl1 = createOrUpdateB2bPriceList({
      distributorTenantId: DIST_USER.tenantId, name: 'General Q4', scope: 'GENERAL',
      pricesBySkuCode: { 'OIL-1L': 130 }, effectiveFromIso: '2026-12-01', actorName: DIST_USER.displayName, changeReason: 'Base'
    });
    if (!pl1.ok) throw new Error(pl1.error);
    const pl2 = createOrUpdateB2bPriceList({
      existing: pl1.priceList, distributorTenantId: DIST_USER.tenantId, name: 'General Q4', scope: 'GENERAL',
      pricesBySkuCode: { 'OIL-1L': 135 }, effectiveFromIso: '2026-12-01', actorName: DIST_USER.displayName, changeReason: 'Edible oil price update'
    });
    if (!pl2.ok) throw new Error(pl2.error);

    // Retailer intelligence alerts
    const retRecs = generateB2bIntelligenceRecommendations({
      role: 'RETAILER',
      tenantId: 'ret-78-t1',
      connections: [c1],
      catalogItems: catalog,
      priceLists: [pl2.priceList],
      schemes: [schExpiring.scheme],
      orders: [o1],
      invoices: [],
      retailerStockBySkuCode: { 'OIL-1L': { qty: 2, reorderLevel: 8 } },
      failedSyncCount: 1,
      todayIso: '2026-12-23'
    });
    const retCats = new Set(retRecs.map((r) => r.category));
    expect(retCats.has('SYNC_FAILURE')).toBe(true);
    expect(retCats.has('SCHEME_EXPIRY')).toBe(true);
    expect(retCats.has('PRICE_CHANGE')).toBe(true);
    expect(retCats.has('REORDER_SUGGESTION')).toBe(true);
    expect(retCats.has('NEW_LAUNCH')).toBe(true);
    expect(retRecs.every((r) => r.overridable === true)).toBe(true);

    // Distributor intelligence alerts include Smart Consolidation opportunity!
    const distRecs = generateB2bIntelligenceRecommendations({
      role: 'DISTRIBUTOR',
      tenantId: DIST_USER.tenantId,
      connections: [c1, c2],
      catalogItems: catalog,
      priceLists: [pl2.priceList],
      schemes: [schExpiring.scheme],
      orders: [o1, o2],
      invoices: [],
      todayIso: '2026-12-23'
    });
    expect(distRecs.some((r) => r.category === 'CONSOLIDATION_OPPORTUNITY')).toBe(true);
  });

  it('4. Renders B2bClaimsAndBiPanel in Hinglish (zero Roman Hindi), isolates DEMO_SANDBOX from LIVE & verifies Firestore rules & Vite precache', () => {
    const conn = makeConn('ret-78-t1', 'Annapurna Kirana', 'South Route');
    const ord = makeAcceptedOrder(conn, 10);

    act(() => {
      root.render(
        <B2bClaimsAndBiPanel
          role="RETAILER"
          user={RET_1_USER}
          lang="hinglish"
          demoMode={true}
          ordersOverride={[ord]}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-claims-bi-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Verify Distributor Consolidation view renders cleanly
    act(() => {
      root.render(
        <B2bClaimsAndBiPanel
          role="DISTRIBUTOR"
          user={DIST_USER}
          lang="hinglish"
          demoMode={true}
          ordersOverride={[ord]}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-order-consolidation-card"]')).not.toBeNull();
    expect(loadLocalB2bPhaseFStore('LIVE').claims).toHaveLength(0);

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /b2b_claims/{claimId}');
    expect(rulesSrc).toContain('match /b2b_dispatch_batches/{batchId}');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('B2bClaimsAndBiPanel');
  });
});
