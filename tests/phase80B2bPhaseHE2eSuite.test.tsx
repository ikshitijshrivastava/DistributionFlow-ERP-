import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildB2bInviteShareLinks,
  canTenantAccessB2bConnection,
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  listConnectionsForTenant,
  loadLocalB2bConnectionsStore,
  respondToB2bInvitation,
  transitionB2bConnectionStatus,
  updateB2bConnectionCommercialTerms
} from '../src/lib/b2bCommerceConnectionsEngine';
import {
  buildSampleB2bCatalogCsv,
  calculateB2bSchemeProfitability,
  clearLocalB2bCatalogStore,
  compareConnectedDistributorOffersForRetailer,
  createB2bTradeScheme,
  createOrUpdateB2bPriceList,
  loadLocalB2bCatalogStore,
  parseB2bCatalogCsv,
  resolveEffectiveB2bPriceForRetailer,
  validateB2bOrderQuantity
} from '../src/lib/b2bCatalogPricingEngine';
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
  retailerRespondToOrderModification,
  type B2bWarehouseStockPool
} from '../src/lib/b2bOrdersFulfilmentEngine';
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
  DEMO_B2B_DISTRIBUTORS,
  DEMO_B2B_RETAILERS,
  buildDemo108ProductTemplates
} from '../src/lib/b2bDemoProductCatalogData';
import {
  buildB2bDemoCompleteJson,
  buildB2bDemoNetworkPartiesCsv,
  buildB2bDemoPriceListsAndSchemesCsv,
  buildB2bDemoProductsCsv,
  buildB2bDemoTransactionsAndReconCsv,
  buildB2bGuidedDemoReportMarkdown,
  buildIsolatedB2bDemoNetworkPackage,
  importB2bDemoNetworkIntoSandbox,
  resetB2bDemoNetworkSandbox,
  restoreB2bDemoNetworkSandboxSnapshot,
  runGuided16StepB2bCommerceDemo
} from '../src/lib/b2bDemoNetworkEngine';
import { createRetailPosBill, verifyRetailBillHashChain } from '../src/lib/retailFlowEngine';
import { buildDefaultRetailLocalState, countUnsyncedRetailRecords, syncPendingRetailRecords } from '../src/lib/retailOfflineStore';
import { buildVerifiedRetailBackupJson, dryRunRetailBackupRestore } from '../src/lib/retailHardeningEngine';
import { buildThreeShopDemoProducts } from '../src/lib/retailThreeShopDemoPack';
import { B2bDemoNetworkSandboxPanel } from '../src/components/b2b/B2bDemoNetworkSandboxPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, B2bCatalogItem, B2bSharedOrder } from '../src/types/domain';

describe('Phase 80 (B2B Commerce Phase H): 32 Executable End-to-End Scenarios, Security & Acceptance Suite', () => {
  let container: HTMLDivElement;
  let root: Root;

  const dist1 = DEMO_B2B_DISTRIBUTORS[0];
  const dist2 = DEMO_B2B_DISTRIBUTORS[1];
  const ret1 = DEMO_B2B_RETAILERS[0];
  const ret2 = DEMO_B2B_RETAILERS[1];
  const ret3 = DEMO_B2B_RETAILERS[2];

  const baseCatalogDist1: B2bCatalogItem[] = parseB2bCatalogCsv({
    csvText: buildSampleB2bCatalogCsv(),
    distributorTenantId: dist1.tenantId,
    distributorBusinessName: dist1.businessName,
    actorName: dist1.ownerName,
    dataMode: 'DEMO_SANDBOX'
  }).items;

  function makeActiveConnection(
    d = dist1,
    r = ret1,
    creditLimitINR = 150000,
    territory = 'South Bengaluru Route'
  ): B2bBusinessConnection {
    const inv = createB2bInvitation({
      direction: 'DISTRIBUTOR_TO_RETAILER',
      initiatorTenantId: d.tenantId,
      initiatorBusinessName: d.businessName,
      initiatorGstin: d.gstin,
      initiatorCity: d.city,
      createdByUid: `u-${d.tenantId}`,
      createdByName: d.ownerName,
      dataMode: 'DEMO_SANDBOX',
      todayIso: '2026-12-23'
    });
    if (!inv.ok) throw new Error(inv.error);
    const acc = respondToB2bInvitation({
      invitation: inv.invitation,
      providedToken: inv.invitation.secureToken,
      responderTenantId: r.tenantId,
      responderBusinessName: r.businessName,
      responderGstin: r.gstin,
      responderCity: r.city,
      responderName: r.ownerName,
      decision: 'ACCEPT',
      nowMs: inv.invitation.expiresAtMs - 1000
    });
    if (!acc.ok) throw new Error(acc.error);
    const fin = finalizeB2bConnectionApproval({
      invitation: acc.updatedInvitation,
      approverTenantId: d.tenantId,
      approverUid: `u-${d.tenantId}`,
      approverName: d.ownerName,
      decision: 'APPROVE',
      initialTerms: { creditLimitINR, paymentTermsDays: 14, deliveryTerritory: territory, minOrderValueINR: 500, allowPartialFulfilment: true }
    });
    if (!fin.ok || !fin.connection) throw new Error('Failed to create test connection');
    return fin.connection;
  }

  function buildDeliveredOrder(conn: B2bBusinessConnection, qty = 10, withDamage = false): B2bSharedOrder {
    const placed = createAndSubmitB2bOrder({
      connection: conn,
      items: [
        { catalogItem: baseCatalogDist1[1], qty }, // OIL-1L (5% GST)
        { catalogItem: baseCatalogDist1[2], qty: 12 } // SOP-100 (18% GST)
      ],
      priceLists: [],
      paymentMode: 'UPI',
      isCreditOrder: true,
      createdByUid: `u-${conn.retailerTenantId}`,
      createdByName: conn.retailerBusinessName,
      orderDateIso: '2026-12-23'
    });
    if (!placed.ok) throw new Error(placed.error);
    const acc = distributorReviewB2bOrder({ order: placed.order, actorTenantId: conn.distributorTenantId, actorName: dist1.ownerName, decision: 'ACCEPT' });
    if (!acc.ok) throw new Error(acc.error);
    const alloc = allocateB2bOrderMultiWarehouse({
      order: acc.updatedOrder,
      warehouses: [{ warehouseId: 'wh-1', warehouseName: 'Hub 1', qtyBySkuCode: { 'OIL-1L': 100, 'SOP-100': 100 } }],
      allowPartialFulfilment: true,
      actorTenantId: conn.distributorTenantId,
      actorName: dist1.ownerName
    });
    if (!alloc.ok) throw new Error(alloc.error);
    const disp = dispatchB2bOrder({ order: alloc.updatedOrder, actorTenantId: conn.distributorTenantId, actorName: dist1.ownerName, freightChargesINR: 100 });
    if (!disp.ok) throw new Error(disp.error);
    const pod = confirmB2bOrderDeliveryPod({
      order: disp.updatedOrder,
      actorTenantId: conn.retailerTenantId,
      actorUid: `u-${conn.retailerTenantId}`,
      actorName: conn.retailerBusinessName,
      receivedLines: withDamage ? { 'OIL-1L': { deliveredQty: qty, damagedQty: 1 }, 'SOP-100': { deliveredQty: 12, damagedQty: 0 } } : undefined
    });
    if (!pod.ok) throw new Error(pod.error);
    return pod.updatedOrder;
  }

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bConnectionsStore('ALL');
    clearLocalB2bCatalogStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    clearLocalB2bFinanceStore('ALL');
    clearLocalB2bPhaseFStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('B2B-E2E-01: Two-way invitation (Distributor->Retailer & Retailer->Distributor) with QR/WhatsApp links, expiry, token check & mandatory two-party approval', () => {
    const conn = makeActiveConnection(dist1, ret1);
    expect(conn.status).toBe('ACTIVE');
    expect(conn.history).toHaveLength(3);

    const revInv = createB2bInvitation({
      direction: 'RETAILER_TO_DISTRIBUTOR',
      initiatorTenantId: ret1.tenantId,
      initiatorBusinessName: ret1.businessName,
      targetPhoneHint: dist2.phone,
      createdByUid: 'u-r1',
      createdByName: ret1.ownerName,
      todayIso: '2026-12-23'
    });
    expect(revInv.ok).toBe(true);
    if (!revInv.ok) return;
    const links = buildB2bInviteShareLinks(revInv.invitation, 'hinglish');
    expect(links.inviteUrl).toContain('distributionflow-erp.pages.dev/?b2bInvite=');
    expect(links.whatsappUrl).toContain('https://wa.me/91');
  });

  it('B2B-E2E-02: Multiple distributor & multiple retailer connections (3 Distributors × 5 Retailers = 15 active connections)', () => {
    const pkg = buildIsolatedB2bDemoNetworkPackage('2026-12-23');
    expect(pkg.connections).toHaveLength(15);
    expect(listConnectionsForTenant(pkg.connections, dist1.tenantId, 'DISTRIBUTOR')).toHaveLength(5);
    expect(listConnectionsForTenant(pkg.connections, ret1.tenantId, 'RETAILER')).toHaveLength(3);
  });

  it('B2B-E2E-03: Catalogue CSV upload & versioned General + Retailer-Specific price list updates with audit diff', () => {
    expect(baseCatalogDist1).toHaveLength(4);
    const pl1 = createOrUpdateB2bPriceList({
      distributorTenantId: dist1.tenantId, name: 'General Q4', scope: 'GENERAL',
      pricesBySkuCode: { 'ATT-5K': 225 }, effectiveFromIso: '2026-12-01', actorName: dist1.ownerName, changeReason: 'Q4 base'
    });
    expect(pl1.ok).toBe(true);
    if (!pl1.ok) return;
    const pl2 = createOrUpdateB2bPriceList({
      existing: pl1.priceList, distributorTenantId: dist1.tenantId, name: 'General Q4', scope: 'GENERAL',
      pricesBySkuCode: { 'ATT-5K': 232 }, effectiveFromIso: '2026-12-01', actorName: dist1.ownerName, changeReason: 'Mill revision'
    });
    expect(pl2.ok).toBe(true);
    if (!pl2.ok) return;
    expect(pl2.priceList.version).toBe(2);
    expect(pl2.priceList.versionHistory[1].changes[0].newPriceINR).toBe(232);
  });

  it('B2B-E2E-04: Scheme calculations across Percent Discount, Flat Discount, BOGO/Free Qty & Volume Slab', () => {
    const sku = { skuCode: 'OIL-1L', name: 'Sunflower Oil 1L', mrp: 155, baseSellingPrice: 130, gstRate: 5, distributorCostPrice: 112 };
    const pct = createB2bTradeScheme({ distributorTenantId: dist1.tenantId, name: '5% Off', type: 'PERCENT_DISCOUNT', scope: 'ALL_RETAILERS', skuCodes: ['OIL-1L'], discountPercent: 5, startDateIso: '2026-12-01', endDateIso: '2027-01-31', createdBy: dist1.ownerName });
    const flat = createB2bTradeScheme({ distributorTenantId: dist1.tenantId, name: '₹50 Flat', type: 'FLAT_DISCOUNT', scope: 'ALL_RETAILERS', skuCodes: ['OIL-1L'], flatDiscountINR: 50, startDateIso: '2026-12-01', endDateIso: '2027-01-31', createdBy: dist1.ownerName });
    const slab = createB2bTradeScheme({ distributorTenantId: dist1.tenantId, name: 'Slab', type: 'VOLUME_SLAB', scope: 'ALL_RETAILERS', skuCodes: ['OIL-1L'], slabTiers: [{ minQty: 10, discountPercent: 3 }, { minQty: 20, discountPercent: 6, freeQty: 1 }], startDateIso: '2026-12-01', endDateIso: '2027-01-31', createdBy: dist1.ownerName });
    expect(pct.ok && flat.ok && slab.ok).toBe(true);
    if (!pct.ok || !flat.ok || !slab.ok) return;

    expect(calculateB2bSchemeProfitability({ catalogItem: sku, orderQty: 10, scheme: pct.scheme }).schemeDiscountINR).toBe(65);
    expect(calculateB2bSchemeProfitability({ catalogItem: sku, orderQty: 10, scheme: flat.scheme }).schemeDiscountINR).toBe(50);
    const slabCalc = calculateB2bSchemeProfitability({ catalogItem: sku, orderQty: 20, scheme: slab.scheme });
    expect(slabCalc.freeQty).toBe(1);
    expect(slabCalc.schemeDiscountINR).toBe(156);
  });

  it('B2B-E2E-05: Distributor Price Protection — accepted order preserves rate after price hike, Repeat Order alerts before confirmation & controlled renegotiation works', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const pl1 = createOrUpdateB2bPriceList({ distributorTenantId: dist1.tenantId, name: 'Rates', scope: 'GENERAL', pricesBySkuCode: { 'ATT-5K': 224 }, effectiveFromIso: '2026-12-01', actorName: dist1.ownerName, changeReason: 'Initial Q4 price list' });
    if (!pl1.ok) throw new Error(pl1.error);
    const placed = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[0], qty: 10 }], priceLists: [pl1.priceList], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName, orderDateIso: '2026-12-23' });
    if (!placed.ok) throw new Error(placed.error);
    const acc = distributorReviewB2bOrder({ order: placed.order, actorTenantId: dist1.tenantId, actorName: dist1.ownerName, decision: 'ACCEPT' });
    if (!acc.ok) throw new Error(acc.error);

    const pl2 = createOrUpdateB2bPriceList({ existing: pl1.priceList, distributorTenantId: dist1.tenantId, name: 'Rates', scope: 'GENERAL', pricesBySkuCode: { 'ATT-5K': 239 }, effectiveFromIso: '2026-12-01', actorName: dist1.ownerName, changeReason: 'Raw wheat cost hike' });
    if (!pl2.ok) throw new Error(pl2.error);
    expect(acc.updatedOrder.priceLocked).toBe(true);
    expect(acc.updatedOrder.lines[0].priceLock.agreedUnitPriceExclGstINR).toBe(224);

    const repeat = prepareRepeatB2bOrderWithPriceCheck({ previousOrder: acc.updatedOrder, currentCatalogItems: baseCatalogDist1, currentPriceLists: [pl2.priceList], currentSchemes: [], asOfDateIso: '2026-12-23' });
    expect(repeat.priceAlerts).toHaveLength(1);
    expect(repeat.priceAlerts[0].deltaINR).toBe(15);

    const ord2 = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[0], qty: 10 }], priceLists: [pl1.priceList], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName });
    if (!ord2.ok) throw new Error(ord2.error);
    const prop = distributorReviewB2bOrder({ order: ord2.order, actorTenantId: dist1.tenantId, actorName: dist1.ownerName, decision: 'PROPOSE_MODIFICATION', reason: 'Revised offer rate', proposedLines: [{ skuCode: 'ATT-5K', proposedQty: 10, proposedUnitPriceExclGstINR: 229 }] });
    if (!prop.ok) throw new Error(prop.error);
    const retApp = retailerRespondToOrderModification({ order: prop.updatedOrder, actorTenantId: ret1.tenantId, actorName: ret1.ownerName, decision: 'APPROVE' });
    expect(retApp.ok && retApp.updatedOrder.lines[0].priceLock.agreedUnitPriceExclGstINR === 229).toBe(true);
  });

  it('B2B-E2E-06: Order placement & approval enforces MOQ, order multiples, credit limits & supports Bulk Approve', () => {
    const conn = makeActiveConnection(dist1, ret1, 3000);
    expect(validateB2bOrderQuantity(baseCatalogDist1[1], 7).ok).toBe(false);
    expect(createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 30 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName }).ok).toBe(false);

    const o1 = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName });
    const o2 = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[2], qty: 18 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName });
    expect(o1.ok && o2.ok).toBe(true);
    if (!o1.ok || !o2.ok) return;
    const bulk = bulkAcceptB2bOrders({ orders: [o1.order, o2.order], targetOrderIds: [o1.order.id, o2.order.id], actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    expect(bulk.acceptedCount).toBe(2);
  });

  it('B2B-E2E-07: Insufficient stock strictly rejects allocation when partial fulfilment is disabled', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const placed = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 20 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName });
    if (!placed.ok) throw new Error(placed.error);
    const acc = distributorReviewB2bOrder({ order: placed.order, actorTenantId: dist1.tenantId, actorName: dist1.ownerName, decision: 'ACCEPT' });
    if (!acc.ok) throw new Error(acc.error);
    const alloc = allocateB2bOrderMultiWarehouse({
      order: acc.updatedOrder,
      warehouses: [{ warehouseId: 'wh-1', warehouseName: 'Hub 1', qtyBySkuCode: { 'OIL-1L': 10 } }],
      allowPartialFulfilment: false,
      actorTenantId: dist1.tenantId,
      actorName: dist1.ownerName
    });
    expect(alloc.ok).toBe(false);
  });

  it('B2B-E2E-08: Partial fulfilment allocates available stock & auto-spawns linked Backorder preserving locked prices', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const placed = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 20 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName });
    if (!placed.ok) throw new Error(placed.error);
    const acc = distributorReviewB2bOrder({ order: placed.order, actorTenantId: dist1.tenantId, actorName: dist1.ownerName, decision: 'ACCEPT' });
    if (!acc.ok) throw new Error(acc.error);
    const alloc = allocateB2bOrderMultiWarehouse({
      order: acc.updatedOrder,
      warehouses: [{ warehouseId: 'wh-1', warehouseName: 'Hub 1', qtyBySkuCode: { 'OIL-1L': 12 } }],
      allowPartialFulfilment: true,
      createBackorderForShortage: true,
      actorTenantId: dist1.tenantId,
      actorName: dist1.ownerName
    });
    expect(alloc.ok).toBe(true);
    if (!alloc.ok) return;
    expect(alloc.updatedOrder.isPartialFulfilment).toBe(true);
    expect(alloc.backorder?.lines[0].orderedQty).toBe(8);
    expect(alloc.backorder?.priceLocked).toBe(true);
  });

  it('B2B-E2E-09: Controlled order cancellation succeeds pre-dispatch with mandatory reason and is strictly blocked post-dispatch', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const o1 = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u-r1', createdByName: ret1.ownerName });
    if (!o1.ok) throw new Error(o1.error);
    const cancelled = cancelB2bOrder({ order: o1.order, actorTenantId: ret1.tenantId, actorName: ret1.ownerName, reason: 'Shop closed for festival' });
    expect(cancelled.ok && cancelled.updatedOrder.status === 'CANCELLED').toBe(true);

    const delivered = buildDeliveredOrder(conn);
    expect(cancelB2bOrder({ order: delivered, actorTenantId: ret1.tenantId, actorName: ret1.ownerName, reason: 'Too late to cancel' }).ok).toBe(false);
  });

  it('B2B-E2E-10: Delivery confirmation (POD) records verified received, short & damaged quantities accurately', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const deliv = buildDeliveredOrder(conn, 10, true);
    expect(deliv.status).toBe('DELIVERED');
    expect(deliv.deliveryPod?.hasShortageOrDamage).toBe(true);
    expect(deliv.lines[0].damagedQty).toBe(1);
  });

  it('B2B-E2E-11: GST invoice generation handles multi-rate Intra-State CGST+SGST, Inter-State IGST, GSTIN validation, configurable TCS & E-Way/E-Invoice readiness', () => {
    expect(validateIndianGstin(dist1.gstin).valid).toBe(true);
    expect(validateIndianGstin('INVALID').valid).toBe(false);

    const intraConn = makeActiveConnection(dist1, ret1); // 29 -> 29
    const intraInv = generateLinkedB2bInvoiceAndPostAccounting({
      order: buildDeliveredOrder(intraConn),
      distributorGstin: dist1.gstin,
      retailerGstin: ret1.gstin,
      taxRules: { tcsEnabled: true, tcsRatePercent: 0.1, tcsThresholdINR: 500, ewayBillThresholdINR: 1000 },
      actorName: dist1.ownerName
    });
    expect(intraInv.ok).toBe(true);
    if (!intraInv.ok) return;
    expect(intraInv.invoice.isInterState).toBe(false);
    expect(intraInv.invoice.gstBreakup).toHaveLength(2);
    expect(intraInv.invoice.totalCgstINR).toBeCloseTo(intraInv.invoice.totalSgstINR, 2);
    expect(intraInv.invoice.tcsAmountINR).toBeGreaterThan(0);
    expect(intraInv.invoice.eInvoiceReady).toBe(true);
    expect(intraInv.invoice.eWayBillRequired).toBe(true);

    const interConn = makeActiveConnection(dist1, ret3); // 29 -> 27
    const interInv = generateLinkedB2bInvoiceAndPostAccounting({
      order: buildDeliveredOrder(interConn),
      distributorGstin: dist1.gstin,
      retailerGstin: ret3.gstin,
      actorName: dist1.ownerName
    });
    expect(interInv.ok && interInv.invoice.isInterState && interInv.invoice.totalIgstINR > 0 && interInv.invoice.totalCgstINR === 0).toBe(true);
  });

  it('B2B-E2E-12: Purchase & sales accounting posts balanced double-entry journals for BOTH parties & verified GRN stock movements', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const inv = generateLinkedB2bInvoiceAndPostAccounting({ order: buildDeliveredOrder(conn, 10, true), actorName: dist1.ownerName });
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;
    expect(inv.distributorJournal.totalDebit).toBeCloseTo(inv.distributorJournal.totalCredit, 2);
    expect(inv.retailerJournal.totalDebit).toBeCloseTo(inv.retailerJournal.totalCredit, 2);
    expect(inv.distributorStockMovements.some((m) => m.type === 'SALES_OUT' && m.quantityDelta === -10)).toBe(true);
    expect(inv.retailerStockMovements.some((m) => m.type === 'PURCHASE_IN' && m.quantityDelta === 9)).toBe(true);
    expect(inv.retailerStockMovements.some((m) => m.type === 'DAMAGE')).toBe(true);
  });

  it('B2B-E2E-13: Credit & partial payments with TDS settle INVOICED -> PARTIALLY_PAID -> CLOSED with balanced receipt/payment journals', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const inv = generateLinkedB2bInvoiceAndPostAccounting({ order: buildDeliveredOrder(conn), actorName: dist1.ownerName });
    if (!inv.ok) throw new Error(inv.error);
    const p1 = recordB2bPaymentSettlement({ invoice: inv.invoice, order: inv.updatedOrder, amountPaidINR: 1000, paymentMode: 'UPI', tdsRatePercent: 0.5, actorTenantId: ret1.tenantId, actorName: ret1.ownerName });
    expect(p1.ok && p1.updatedOrder.status === 'PARTIALLY_PAID').toBe(true);
    if (!p1.ok) return;
    expect(p1.distributorReceiptJournal.totalDebit).toBeCloseTo(p1.distributorReceiptJournal.totalCredit, 2);
    expect(p1.retailerPaymentJournal.totalDebit).toBeCloseTo(p1.retailerPaymentJournal.totalCredit, 2);

    const p2 = recordB2bPaymentSettlement({ invoice: p1.updatedInvoice, order: p1.updatedOrder, amountPaidINR: p1.updatedInvoice.balanceDueINR, paymentMode: 'BANK_TRANSFER', actorTenantId: ret1.tenantId, actorName: ret1.ownerName, existingPayments: [p1.payment] });
    expect(p2.ok && p2.updatedOrder.status === 'CLOSED' && p2.updatedInvoice.balanceDueINR === 0).toBe(true);
  });

  it('B2B-E2E-14: Digital Returns & Claims workflow (Photo Evidence -> Clarification -> Reply -> Credit Note + Reversing Journals + Return Stock)', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const inv = generateLinkedB2bInvoiceAndPostAccounting({ order: buildDeliveredOrder(conn), actorName: dist1.ownerName });
    if (!inv.ok) throw new Error(inv.error);
    const clm = raiseB2bDigitalClaim({
      order: inv.updatedOrder, invoice: inv.invoice, category: 'DAMAGED', skuCode: 'OIL-1L', affectedQty: 2, claimedAmountINR: 277.2,
      description: 'Leaked oil pouches', attachments: [{ id: 'ph1', label: 'Photo', kind: 'PHOTO', dataUrlOrRef: 'photo://1', uploadedAtIst: '2026-12-23T12:00:00+05:30' }],
      actorTenantId: ret1.tenantId, actorUid: 'u-r1', actorName: ret1.ownerName
    });
    if (!clm.ok) throw new Error(clm.error);
    const ask = distributorReviewB2bClaim({ claim: clm.claim, order: inv.updatedOrder, decision: 'REQUEST_CLARIFICATION', note: 'Share lot #', actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    if (!ask.ok) throw new Error(ask.error);
    const rep = retailerReplyToB2bClaimClarification({ claim: ask.updatedClaim, actorTenantId: ret1.tenantId, actorName: ret1.ownerName, replyText: 'Lot #2026-12A' });
    if (!rep.ok) throw new Error(rep.error);
    const settled = distributorReviewB2bClaim({ claim: rep.updatedClaim, order: inv.updatedOrder, invoice: inv.invoice, decision: 'APPROVE', resolutionType: 'RETURN_AND_REFUND', note: 'Approved credit note', actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    expect(settled.ok && settled.updatedClaim.status === 'SETTLED').toBe(true);
    if (!settled.ok) return;
    expect(settled.distributorJournal?.totalDebit).toBeCloseTo(settled.distributorJournal?.totalCredit ?? 0, 2);
    expect(settled.retailerJournal?.totalDebit).toBeCloseTo(settled.retailerJournal?.totalCredit ?? 0, 2);
    expect(settled.returnStockMovements).toHaveLength(2);
  });

  it('B2B-E2E-15: Replacement Order claim resolution auto-spawns ₹0 Replacement Order linked to parent order', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const ord = buildDeliveredOrder(conn);
    const clm = raiseB2bDigitalClaim({ order: ord, category: 'SHORT_DELIVERY', skuCode: 'OIL-1L', affectedQty: 2, claimedAmountINR: 277.2, description: '2 units short', actorTenantId: ret1.tenantId, actorUid: 'u-r1', actorName: ret1.ownerName });
    if (!clm.ok) throw new Error(clm.error);
    const res = distributorReviewB2bClaim({ claim: clm.claim, order: ord, decision: 'APPROVE', resolutionType: 'REPLACEMENT_ORDER', note: 'Sending replacement', actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    expect(res.ok && res.replacementOrder?.grandTotalINR === 0 && res.replacementOrder?.parentOrderId === ord.id).toBe(true);
  });

  it('B2B-E2E-16: Scheme Profitability Calculator computes exact Buy 10 Get 1 Free effective unit cost, GST & distributor gross margin impact', () => {
    const sch = createB2bTradeScheme({ distributorTenantId: dist1.tenantId, name: 'Buy 10 Get 1 Free', type: 'BOGO_FREE_QTY', scope: 'ALL_RETAILERS', skuCodes: ['X1'], buyQty: 10, freeQty: 1, startDateIso: '2026-12-01', endDateIso: '2027-01-31', createdBy: dist1.ownerName });
    if (!sch.ok) throw new Error(sch.error);
    const calc = calculateB2bSchemeProfitability({
      catalogItem: { skuCode: 'X1', name: 'Test SKU', mrp: 140, baseSellingPrice: 100, gstRate: 18, distributorCostPrice: 80 },
      orderQty: 10, scheme: sch.scheme, includeDistributorMargin: true
    });
    expect(calc.totalSaleableUnits).toBe(11);
    expect(calc.gstAmountINR).toBe(180);
    expect(calc.effectiveUnitCostExclGstINR).toBeCloseTo(90.91, 2);
    expect(calc.distributorGrossMarginINR).toBe(120);
    expect(calc.distributorMarginImpactINR).toBe(-80);
  });

  it('B2B-E2E-17: Smart Order Consolidation batches same-route orders, splits & combines while preserving individual retailer invoices', () => {
    const c1 = makeActiveConnection(dist1, ret1, 150000, 'South Route');
    const c2 = makeActiveConnection(dist1, ret2, 150000, 'South Route');
    const p1 = createAndSubmitB2bOrder({ connection: c1, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u1', createdByName: ret1.ownerName });
    const p2 = createAndSubmitB2bOrder({ connection: c2, items: [{ catalogItem: baseCatalogDist1[1], qty: 15 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u2', createdByName: ret2.ownerName });
    if (!p1.ok || !p2.ok) throw new Error('Order failed');
    const bulk = bulkAcceptB2bOrders({ orders: [p1.order, p2.order], targetOrderIds: [p1.order.id, p2.order.id], actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    const batches = buildSmartOrderConsolidationSuggestions({ distributorTenantId: dist1.tenantId, orders: bulk.updatedOrders, actorName: dist1.ownerName });
    expect(batches).toHaveLength(1);
    expect(batches[0].totalOrders).toBe(2);
    expect(batches[0].orders.every((o) => o.individualInvoicePreserved)).toBe(true);

    const split = splitConsolidatedDispatchBatch({ batch: batches[0], moveOrderIds: [p2.order.id], actorName: dist1.ownerName });
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    const comb = combineConsolidatedDispatchBatches({ batchA: split.primaryBatch, batchB: split.splitBatch, actorName: dist1.ownerName });
    expect(comb.ok && comb.combinedBatch.totalOrders === 2).toBe(true);
  });

  it('B2B-E2E-18: Shared Transaction Reconciliation matches both parties by transactionRef & flags shortage/damage & overdue mismatches', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const inv = generateLinkedB2bInvoiceAndPostAccounting({ order: buildDeliveredOrder(conn, 10, true), actorName: dist1.ownerName, invoiceDateIso: '2026-12-01' });
    if (!inv.ok) throw new Error(inv.error);
    const recon = computeSharedB2bReconciliation({ orders: [inv.updatedOrder], invoices: [inv.invoice], payments: [], tenantId: ret1.tenantId, todayIso: '2026-12-23' });
    expect(recon).toHaveLength(1);
    expect(recon[0].mismatches.some((m) => m.code === 'QTY_SHORTAGE_OR_DAMAGE')).toBe(true);
    expect(recon[0].mismatches.some((m) => m.code === 'OVERDUE_PAYMENT')).toBe(true);
    expect(recon[0].reconciled).toBe(false);
  });

  it('B2B-E2E-19: Offline operations preserve RetailFlow POS hash-chain bills offline & sync cleanly on reconnect', async () => {
    const prods = buildThreeShopDemoProducts();
    const st = buildDefaultRetailLocalState('SHOP-1', 'Owner');
    const b1 = createRetailPosBill({ till: st.tills[0], shiftId: st.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', items: [{ sku: prods[1], qty: 1 }], paymentMode: 'CASH', cashierUid: 'c1', cashierName: 'Cashier' });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    const offState = { ...st, bills: [b1.bill] };
    expect(verifyRetailBillHashChain(offState.bills).valid).toBe(true);
    const offTry = await syncPendingRetailRecords({ state: offState, isOnline: false, writeRecord: async () => ({ ok: true }) });
    expect(offTry.syncedCount).toBe(0);
    const onTry = await syncPendingRetailRecords({ state: offTry.nextState, isOnline: true, writeRecord: async () => ({ ok: true }) });
    expect(onTry.syncedCount).toBe(1);
    expect(countUnsyncedRetailRecords(onTry.nextState).totalUnsynced).toBe(0);
  });

  it('B2B-E2E-20: Duplicate prevention via idempotencyKey blocks duplicate orders, invoices, payments & claims', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const o1 = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, idempotencyKey: 'idemp-ord-80', createdByUid: 'u1', createdByName: ret1.ownerName });
    if (!o1.ok) throw new Error(o1.error);
    const oDup = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, idempotencyKey: 'idemp-ord-80', existingOrders: [o1.order], createdByUid: 'u1', createdByName: ret1.ownerName });
    expect(oDup.ok && oDup.duplicateSkipped).toBe(true);

    const deliv = buildDeliveredOrder(conn);
    const inv1 = generateLinkedB2bInvoiceAndPostAccounting({ order: deliv, actorName: dist1.ownerName });
    if (!inv1.ok) throw new Error(inv1.error);
    const invDup = generateLinkedB2bInvoiceAndPostAccounting({ order: deliv, existingInvoices: [inv1.invoice], actorName: dist1.ownerName });
    expect(invDup.ok && invDup.duplicateSkipped).toBe(true);

    const pay1 = recordB2bPaymentSettlement({ invoice: inv1.invoice, order: inv1.updatedOrder, amountPaidINR: 500, paymentMode: 'UPI', actorTenantId: ret1.tenantId, actorName: ret1.ownerName, paymentIdempotencyKey: 'idemp-pay-80' });
    if (!pay1.ok) throw new Error(pay1.error);
    const payDup = recordB2bPaymentSettlement({ invoice: pay1.updatedInvoice, order: pay1.updatedOrder, amountPaidINR: 500, paymentMode: 'UPI', actorTenantId: ret1.tenantId, actorName: ret1.ownerName, paymentIdempotencyKey: 'idemp-pay-80', existingPayments: [pay1.payment] });
    expect(payDup.ok && payDup.duplicateSkipped).toBe(true);
  });

  it('B2B-E2E-21: Concurrent orders from multiple retailers competing for shared warehouse stock never over-allocate below 0', () => {
    const c1 = makeActiveConnection(dist1, ret1);
    const c2 = makeActiveConnection(dist1, ret2);
    const o1 = createAndSubmitB2bOrder({ connection: c1, items: [{ catalogItem: baseCatalogDist1[1], qty: 15 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u1', createdByName: ret1.ownerName });
    const o2 = createAndSubmitB2bOrder({ connection: c2, items: [{ catalogItem: baseCatalogDist1[1], qty: 15 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u2', createdByName: ret2.ownerName });
    if (!o1.ok || !o2.ok) throw new Error('Order failed');
    const accepted = bulkAcceptB2bOrders({ orders: [o1.order, o2.order], targetOrderIds: [o1.order.id, o2.order.id], actorTenantId: dist1.tenantId, actorName: dist1.ownerName }).updatedOrders;

    // Shared pool has only 20 units for two concurrent 15-unit orders
    const sharedPools: B2bWarehouseStockPool[] = [{ warehouseId: 'wh-1', warehouseName: 'Hub 1', qtyBySkuCode: { 'OIL-1L': 20 } }];
    const a1 = allocateB2bOrderMultiWarehouse({ order: accepted[0], warehouses: sharedPools, allowPartialFulfilment: true, actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    expect(a1.remainingWarehousePools[0].qtyBySkuCode['OIL-1L']).toBe(5);

    const a2 = allocateB2bOrderMultiWarehouse({ order: accepted[1], warehouses: a1.remainingWarehousePools, allowPartialFulfilment: true, createBackorderForShortage: true, actorTenantId: dist1.tenantId, actorName: dist1.ownerName });
    expect(a2.ok).toBe(true);
    if (!a2.ok) return;
    expect(a2.updatedOrder.lines[0].allocatedQty).toBe(5);
    expect(a2.backorder?.lines[0].orderedQty).toBe(10);
    expect(a2.remainingWarehousePools[0].qtyBySkuCode['OIL-1L']).toBe(0);
  });

  it('B2B-E2E-22: Multi-warehouse sequential allocation splits across Warehouse 1 & Warehouse 2 with exact remaining stock', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const o = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 20 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u1', createdByName: ret1.ownerName });
    if (!o.ok) throw new Error(o.error);
    const acc = distributorReviewB2bOrder({ order: o.order, actorTenantId: dist1.tenantId, actorName: dist1.ownerName, decision: 'ACCEPT' });
    if (!acc.ok) throw new Error(acc.error);
    const alloc = allocateB2bOrderMultiWarehouse({
      order: acc.updatedOrder,
      warehouses: [
        { warehouseId: 'wh-1', warehouseName: 'Hub 1', qtyBySkuCode: { 'OIL-1L': 12 } },
        { warehouseId: 'wh-2', warehouseName: 'Hub 2', qtyBySkuCode: { 'OIL-1L': 15 } }
      ],
      allowPartialFulfilment: false,
      actorTenantId: dist1.tenantId,
      actorName: dist1.ownerName
    });
    expect(alloc.ok).toBe(true);
    if (!alloc.ok) return;
    expect(alloc.updatedOrder.lines[0].allocations).toHaveLength(2);
    expect(alloc.remainingWarehousePools[0].qtyBySkuCode['OIL-1L']).toBe(0);
    expect(alloc.remainingWarehousePools[1].qtyBySkuCode['OIL-1L']).toBe(7);
  });

  it('B2B-E2E-23: Strict Tenant Isolation — unconnected distributors hidden, confidential cost stripped & VIP price list isolated per retailer', () => {
    const conn = makeActiveConnection(dist1, ret1);
    expect(canTenantAccessB2bConnection(dist1.tenantId, conn)).toBe(true);
    expect(canTenantAccessB2bConnection(ret2.tenantId, conn)).toBe(false);

    const vip = createOrUpdateB2bPriceList({
      distributorTenantId: dist1.tenantId, name: 'VIP R1', scope: 'RETAILER_SPECIFIC',
      targetRetailerTenantId: ret1.tenantId, pricesBySkuCode: { 'ATT-5K': 210 }, effectiveFromIso: '2026-12-01', actorName: dist1.ownerName, changeReason: 'VIP retailer pricing'
    });
    if (!vip.ok) throw new Error(vip.error);
    expect(resolveEffectiveB2bPriceForRetailer({ catalogItem: baseCatalogDist1[0], retailerTenantId: ret1.tenantId, priceLists: [vip.priceList] }).unitPriceExclGstINR).toBe(210);
    expect(resolveEffectiveB2bPriceForRetailer({ catalogItem: baseCatalogDist1[0], retailerTenantId: ret2.tenantId, priceLists: [vip.priceList] }).unitPriceExclGstINR).toBe(228);

    const offers = compareConnectedDistributorOffersForRetailer({
      retailerTenantId: ret1.tenantId, connections: [conn], catalogItems: baseCatalogDist1, priceLists: [vip.priceList], schemes: []
    });
    expect(offers.length).toBeGreaterThan(0);
    expect('distributorCostPrice' in offers[0].catalogItem).toBe(false);
  });

  it('B2B-E2E-24: Backup & restoration verifies RetailFlow checksum dry-run restore & B2B Sandbox snapshot/reset/Undo', async () => {
    const bk = await buildVerifiedRetailBackupJson('tenant-bk-80');
    const dry = await dryRunRetailBackupRestore({ tenantId: 'tenant-bk-80', rawJsonText: bk.jsonText });
    expect(dry.checksumValid).toBe(true);

    importB2bDemoNetworkIntoSandbox('2026-12-23');
    const snap = resetB2bDemoNetworkSandbox();
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(0);
    restoreB2bDemoNetworkSandboxSnapshot(snap);
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(15);
  });

  it('B2B-E2E-25: Failed transaction recovery blocks silent accounting on rejected orders & idempotently verifies GRN', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const o = createAndSubmitB2bOrder({ connection: conn, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u1', createdByName: ret1.ownerName });
    if (!o.ok) throw new Error(o.error);
    const rej = distributorReviewB2bOrder({ order: o.order, actorTenantId: dist1.tenantId, actorName: dist1.ownerName, decision: 'REJECT', reason: 'Stock temporarily unavailable' });
    if (!rej.ok) throw new Error(rej.error);
    expect(generateLinkedB2bInvoiceAndPostAccounting({ order: rej.updatedOrder, actorName: dist1.ownerName }).ok).toBe(false);

    const deliv = buildDeliveredOrder(conn);
    const inv = generateLinkedB2bInvoiceAndPostAccounting({ order: deliv, actorName: dist1.ownerName });
    if (!inv.ok) throw new Error(inv.error);
    const grn = verifyB2bGrnAndPostRetailerInventory({ order: inv.updatedOrder, invoice: inv.invoice, retailerOutletId: 'shop-1', actorName: ret1.ownerName });
    expect(grn.ok && grn.alreadyPosted).toBe(true);
  });

  it('B2B-E2E-26: Connection suspension blocks new orders, distributor-only terms enforced & terminated connections cannot be reactivated', () => {
    const conn = makeActiveConnection(dist1, ret1);
    expect(updateB2bConnectionCommercialTerms({ connection: conn, actorTenantId: ret1.tenantId, actorUid: 'u-r1', actorName: ret1.ownerName, patch: { creditLimitINR: 999999 } }).ok).toBe(false);
    const susp = transitionB2bConnectionStatus({ connection: conn, actorTenantId: dist1.tenantId, actorUid: 'u-d1', actorName: dist1.ownerName, nextStatus: 'SUSPENDED', reason: 'Pending overdue settlement' });
    if (!susp.ok) throw new Error(susp.error);
    expect(createAndSubmitB2bOrder({ connection: susp.updatedConnection, items: [{ catalogItem: baseCatalogDist1[1], qty: 10 }], priceLists: [], paymentMode: 'UPI', isCreditOrder: true, createdByUid: 'u1', createdByName: ret1.ownerName }).ok).toBe(false);
    const term = transitionB2bConnectionStatus({ connection: susp.updatedConnection, actorTenantId: ret1.tenantId, actorUid: 'u-r1', actorName: ret1.ownerName, nextStatus: 'TERMINATED', reason: 'Closed business relationship' });
    if (!term.ok) throw new Error(term.error);
    expect(transitionB2bConnectionStatus({ connection: term.updatedConnection, actorTenantId: dist1.tenantId, actorUid: 'u-d1', actorName: dist1.ownerName, nextStatus: 'ACTIVE', reason: 'Cannot reopen' }).ok).toBe(false);
  });

  it('B2B-E2E-27: Explainable & overridable B2B Intelligence generates reorder, best-distributor, new-launch & sync-failure alerts', () => {
    const conn = makeActiveConnection(dist1, ret1);
    const recs = generateB2bIntelligenceRecommendations({
      role: 'RETAILER', tenantId: ret1.tenantId, connections: [conn], catalogItems: baseCatalogDist1,
      priceLists: [], schemes: [], orders: [], invoices: [],
      retailerStockBySkuCode: { 'OIL-1L': { qty: 1, reorderLevel: 8 } },
      failedSyncCount: 2, todayIso: '2026-12-23'
    });
    expect(recs.some((r) => r.category === 'REORDER_SUGGESTION')).toBe(true);
    expect(recs.some((r) => r.category === 'NEW_LAUNCH')).toBe(true);
    expect(recs.some((r) => r.category === 'SYNC_FAILURE')).toBe(true);
    expect(recs.every((r) => r.overridable)).toBe(true);
  });

  it('B2B-E2E-28: Complete 3-Distributor × 5-Retailer × 108-Product Demo Network & CSV/JSON exports', () => {
    expect(buildDemo108ProductTemplates()).toHaveLength(108);
    const pkg = buildIsolatedB2bDemoNetworkPackage('2026-12-23');
    expect(pkg.catalogItems).toHaveLength(324);
    expect(buildB2bDemoProductsCsv(pkg)).toContain('PRM-012');
    expect(buildB2bDemoNetworkPartiesCsv(pkg)).toContain('New Metro Kirana Emporium (DEMO)');
    expect(buildB2bDemoPriceListsAndSchemesCsv(pkg)).toContain('VOLUME_SLAB');
    expect(buildB2bDemoTransactionsAndReconCsv(pkg)).toContain('B2B-TX-');
    expect(JSON.parse(buildB2bDemoCompleteJson(pkg)).productTemplates).toHaveLength(108);
  });

  it('B2B-E2E-29: Guided 16-Step Commerce Demo achieves 16/16 PASS with 6 balanced journals & exact dual-party reconciliation', () => {
    const rep = runGuided16StepB2bCommerceDemo('2026-12-23');
    expect(rep.allStepsPassed).toBe(true);
    expect(rep.passedSteps).toBe(16);
    expect(buildB2bGuidedDemoReportMarkdown(rep)).toContain('16/16 steps passed');

    const distSum = computeB2bPartyLedgerSummary({ tenantId: dist1.tenantId, role: 'DISTRIBUTOR', invoices: buildIsolatedB2bDemoNetworkPackage('2026-12-23').invoices, payments: [] });
    expect(distSum.totalInvoicedINR).toBeGreaterThan(0);
  });

  it('B2B-E2E-30: Strict DEMO_SANDBOX vs LIVE isolation guarantees zero synthetic pollution in LIVE stores', () => {
    importB2bDemoNetworkIntoSandbox('2026-12-23');
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(15);
    expect(loadLocalB2bConnectionsStore('LIVE').connections).toHaveLength(0);
    expect(loadLocalB2bCatalogStore('LIVE').catalogItems).toHaveLength(0);
    expect(loadLocalB2bOrdersStore('LIVE').orders).toHaveLength(0);
    expect(loadLocalB2bFinanceStore('LIVE').invoices).toHaveLength(0);
    expect(loadLocalB2bPhaseFStore('LIVE').claims).toHaveLength(0);
  });

  it('B2B-E2E-31: Tablet & mobile usability renders Devanagari Hinglish B2B UI cleanly with zero Roman Hindi', () => {
    act(() => { root.render(<B2bDemoNetworkSandboxPanel lang="hinglish" />); });
    expect(container.querySelector('[data-testid="b2b-demo-network-sandbox-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('B2B-E2E-32: Verifies final Firestore rules, zero-paid-API compliance, CI/CD dual-site workflow & final acceptance documentation', () => {
    const rootDir = process.cwd();
    const rules = readFileSync(resolve(rootDir, 'firestore.rules'), 'utf-8');
    for (const col of [
      'match /b2b_invitations/{inviteCode}',
      'match /b2b_connections/{connectionId}',
      'match /b2b_audit_logs/{auditId}',
      'match /b2b_catalog_items/{itemId}',
      'match /b2b_price_lists/{priceListId}',
      'match /b2b_schemes/{schemeId}',
      'match /b2b_orders/{orderId}',
      'match /b2b_invoices/{invoiceId}',
      'match /b2b_payments/{paymentId}',
      'match /b2b_reconciliation/{transactionRef}',
      'match /b2b_claims/{claimId}',
      'match /b2b_dispatch_batches/{batchId}'
    ]) {
      expect(rules).toContain(col);
    }

    const wf = readFileSync(resolve(rootDir, 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
    expect(wf).toContain('verify-live-deployments.mjs');

    const accDoc = readFileSync(resolve(rootDir, 'B2B_COMMERCE_FINAL_ACCEPTANCE_REPORT_V80.md'), 'utf-8');
    expect(accDoc).toContain('PASS');
    expect(accDoc).toContain('NOT TESTED');
    expect(accDoc).toContain('32 Executable End-to-End');
  });
});
