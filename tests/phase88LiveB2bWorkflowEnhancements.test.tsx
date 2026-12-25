import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  approveB2bBooksEntry,
  categorizeB2bInvitations,
  classifyB2bOrderCommercialStage,
  computeOverallStockVsMultiSourceDemand,
  createDistributorRetailerGroup,
  saveDistributorRetailerGroups,
  syncPendingBooksApprovalsFromB2bFinance
} from '../src/lib/b2bWorkflowEnhancementsEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import {
  clearLocalB2bOrdersStore,
  createAndSubmitB2bOrder,
  loadLocalB2bOrdersStore
} from '../src/lib/b2bOrdersFulfilmentEngine';
import {
  clearLocalB2bMarketplaceDocsStore,
  createB2bMarketplaceDocument,
  listVisibleMarketplaceDocsForRetailer
} from '../src/lib/b2bMarketplaceDocsEngine';
import { RetailerBuyFromDistributorPanel } from '../src/components/b2b/RetailerBuyFromDistributorPanel';
import { DistributorB2bOrdersPanel } from '../src/components/b2b/DistributorB2bOrdersPanel';
import { B2bMarketplaceDocsPanel } from '../src/components/b2b/B2bMarketplaceDocsPanel';
import { B2bInvitesAndKycRepoPanel } from '../src/components/b2b/B2bInvitesAndKycRepoPanel';
import { B2bBooksApprovalPanel } from '../src/components/b2b/B2bBooksApprovalPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  B2bBusinessConnection,
  B2bBusinessInvitation,
  B2bCatalogItem,
  B2bLinkedInvoice,
  BranchWarehouse,
  InventoryBatch,
  ProductSKU,
  SalesOrder,
  UserProfile
} from '../src/types/domain';

const DIST_88: UserProfile = {
  uid: 'd88', email: 'd88@dist.in', displayName: 'Deccan Owner',
  role: 'distributor_owner', tenantId: 'demo-dist-88', branchIds: ['wh-88'], territoryIds: ['s'], active: true
};
const RET_88: UserProfile = {
  uid: 'r88', email: 'r88@shop.in', displayName: 'Annapurna Owner',
  role: 'retail_owner', tenantId: 'demo-ret-88', branchIds: ['shop-88'], territoryIds: [], active: true
};
const RET_88_B: UserProfile = {
  uid: 'r88b', email: 'r88b@shop.in', displayName: 'Balaji Mart Owner',
  role: 'retail_owner', tenantId: 'demo-ret-88-b', branchIds: ['shop-88b'], territoryIds: [], active: true
};
const WH_88: BranchWarehouse = {
  id: 'wh-88', name: 'Central Depot', code: 'WH88', type: 'warehouse', city: 'Bengaluru', stateCode: '29', active: true
};

function makeConn88(ret: UserProfile, shopName: string): B2bBusinessConnection {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: DIST_88.tenantId, initiatorBusinessName: 'Deccan FMCG',
    createdByUid: DIST_88.uid, createdByName: DIST_88.displayName, dataMode: 'DEMO_SANDBOX', todayIso: '2026-12-25'
  });
  if (!inv.ok) throw new Error(inv.error);
  const acc = respondToB2bInvitation({
    invitation: inv.invitation, providedToken: inv.invitation.secureToken,
    responderTenantId: ret.tenantId, responderBusinessName: shopName, responderName: ret.displayName,
    decision: 'ACCEPT', nowMs: inv.invitation.expiresAtMs - 1000
  });
  if (!acc.ok) throw new Error(acc.error);
  const fin = finalizeB2bConnectionApproval({
    invitation: acc.updatedInvitation, approverTenantId: DIST_88.tenantId, approverUid: DIST_88.uid,
    approverName: DIST_88.displayName, decision: 'APPROVE',
    initialTerms: { creditLimitINR: 100000, paymentTermsDays: 14, minOrderValueINR: 100 }
  });
  if (!fin.ok || !fin.connection) throw new Error('Conn failed');
  return fin.connection;
}

describe('Phase 88 (Live Sync Fixes, Inline Cart Stepper, Distributor Qty Edit -> Retailer Approval, Stock vs Multi-Source Demand, Retailer Groups, KYC Digital Repo & Books Approval)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bConnectionsStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    clearLocalB2bMarketplaceDocsStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. RetailFlow Add-to-Cart shows inline count stepper (- / editable input / + / delete) on product cards and inside cart', () => {
    const conn = makeConn88(RET_88, 'Annapurna Mart');
    const item: B2bCatalogItem = {
      id: `${DIST_88.tenantId}__SOAP88`, distributorTenantId: DIST_88.tenantId, distributorBusinessName: 'Deccan FMCG',
      skuId: 'soap88', skuCode: 'SOAP88', barcode: '8908801', name: 'Lux Soap 100g', brand: 'Lux', category: 'Care',
      hsnCode: '3401', gstRate: 18, uom: 'PCS', mrp: 40, baseSellingPrice: 32, priceIncludesGst: false,
      moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 100,
      isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-25T10:00:00+05:30', updatedBy: 'Owner', dataMode: 'DEMO_SANDBOX'
    };

    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_88}
          lang="en"
          demoMode={true}
          connectionsOverride={[conn]}
          catalogItemsOverride={[item]}
          priceListsOverride={[]}
          schemesOverride={[]}
        />
      );
    });

    act(() => { (container.querySelector('[data-testid="b2b-add-cart-btn-SOAP88"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="b2b-card-stepper-SOAP88"]')).not.toBeNull();
    const qtyInput = container.querySelector('[data-testid="b2b-card-qty-SOAP88"]') as HTMLInputElement;
    expect(qtyInput.value).toBe('10');

    act(() => { (container.querySelector('[data-testid="b2b-card-inc-SOAP88"]') as HTMLButtonElement).click(); });
    expect((container.querySelector('[data-testid="b2b-card-qty-SOAP88"]') as HTMLInputElement).value).toBe('15');
    act(() => { (container.querySelector('[data-testid="b2b-card-dec-SOAP88"]') as HTMLButtonElement).click(); });
    expect((container.querySelector('[data-testid="b2b-card-qty-SOAP88"]') as HTMLInputElement).value).toBe('10');
    act(() => { (container.querySelector('[data-testid="b2b-card-del-SOAP88"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="b2b-add-cart-btn-SOAP88"]')).not.toBeNull();
  });

  it('2. Distributor edits order quantity against overall Stock vs SFA+B2B Demand and sends revised qty to Retailer for approval', async () => {
    const conn = makeConn88(RET_88, 'Annapurna Mart');
    const item: B2bCatalogItem = {
      id: `${DIST_88.tenantId}__OIL88`, distributorTenantId: DIST_88.tenantId, distributorBusinessName: 'Deccan FMCG',
      skuId: 'sku-oil-88', skuCode: 'OIL88', barcode: '8908802', name: 'Fortune Oil 1L', brand: 'Fortune', category: 'Oil',
      hsnCode: '1512', gstRate: 5, uom: 'LTR', mrp: 155, baseSellingPrice: 132, priceIncludesGst: false,
      moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 30,
      isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-25T10:00:00+05:30', updatedBy: 'Owner', dataMode: 'DEMO_SANDBOX'
    };
    const ordRes = createAndSubmitB2bOrder({
      connection: conn, items: [{ catalogItem: item, qty: 20, scheme: null }], priceLists: [],
      paymentMode: 'UPI', isCreditOrder: true, createdByUid: RET_88.uid, createdByName: RET_88.displayName
    });
    expect(ordRes.ok).toBe(true);
    if (!ordRes.ok) return;

    const prod: ProductSKU = {
      id: 'sku-oil-88', skuCode: 'OIL88', barcode: '8908802', name: 'Fortune Oil 1L', brand: 'Fortune', category: 'Oil',
      principalId: 'pr-88', hsnCode: '1512', gstRate: 5, cessRate: 0, uom: 'LTR', mrp: 155, purchasePrice: 120, sellingPrice: 132, reorderLevel: 5, active: true
    };
    const batch: InventoryBatch = {
      id: 'bat-88', skuId: 'sku-oil-88', warehouseId: WH_88.id, batchNumber: 'B88',
      mfgDate: '2026-01-01', expiryDate: '2027-12-31', qtyAvailable: 25, mrp: 155, purchasePrice: 120, sellingPrice: 132
    };
    const sfaOrder: SalesOrder = {
      id: 'sfa-88', orderNumber: 'SO-SFA-1', orderDate: '2026-12-25', retailerId: 'ret-1', retailerName: 'Local Shop',
      warehouseId: WH_88.id, source: 'SFA_FIELD', createdBy: 'Rep', status: 'APPROVED', estimatedTotal: 1320,
      lines: [{ skuId: 'sku-oil-88', qty: 10, unitPrice: 132, discountPercent: 0 }]
    };

    const demandMap = computeOverallStockVsMultiSourceDemand({
      batches: [batch], skuCodeBySkuId: new Map([['sku-oil-88', 'OIL88']]),
      salesOrders: [sfaOrder], b2bOrders: [ordRes.order]
    });
    expect(demandMap.get('OIL88')?.netFreeStockQty).toBe(-5);
    expect(demandMap.get('OIL88')?.status).toBe('SHORTFALL');

    act(() => {
      root.render(
        <DistributorB2bOrdersPanel
          user={DIST_88}
          lang="en"
          branches={[WH_88]}
          products={[prod]}
          batches={[batch]}
          salesOrders={[sfaOrder]}
          demoMode={true}
          ordersOverride={[ordRes.order]}
          onNotify={() => {}}
        />
      );
    });

    expect(container.querySelector(`[data-testid="b2b-stock-demand-${ordRes.order.id}-OIL88"]`)?.textContent).toContain('Net Free: -5');
    act(() => { (container.querySelector(`[data-testid="b2b-edit-qty-btn-${ordRes.order.id}"]`) as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="b2b-edit-dec-OIL88"]') as HTMLButtonElement).click(); });
    await act(async () => { (container.querySelector(`[data-testid="b2b-send-qty-approval-${ordRes.order.id}"]`) as HTMLButtonElement).click(); });

    const saved = loadLocalB2bOrdersStore('DEMO_SANDBOX').orders[0];
    expect(saved.modificationProposal?.status).toBe('PENDING_RETAILER');
    expect(saved.modificationProposal?.lineChanges[0].proposedQty).toBe(19);
    expect(classifyB2bOrderCommercialStage(saved)).toBe('AWAITING_RETAILER_APPROVAL');
  });

  it('3. Categorizes invites (Pending/Accepted/Rejected/Lapsed), builds Distributor Retailer Groups, isolates Group Catalogues with Latest-First order & opens New Tab preview', () => {
    const connA = makeConn88(RET_88, 'Annapurna Mart');
    const connB = makeConn88(RET_88_B, 'Balaji Mart');
    const nowMs = Date.now();
    const invs: B2bBusinessInvitation[] = [
      { id: 'I1', inviteCode: 'I1', secureToken: 'TOK111', direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: DIST_88.tenantId, initiatorBusinessName: 'Deccan', initiatorRole: 'DISTRIBUTOR', status: 'PENDING_INVITEE', createdAtIst: '2026-12-25T09:00:00+05:30', expiresAtIso: '2027-01-01', expiresAtMs: nowMs + 86400000, createdByUid: DIST_88.uid, createdByName: DIST_88.displayName, dataMode: 'DEMO_SANDBOX' },
      { id: 'I2', inviteCode: 'I2', secureToken: 'TOK222', direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: DIST_88.tenantId, initiatorBusinessName: 'Deccan', initiatorRole: 'DISTRIBUTOR', status: 'APPROVED', createdAtIst: '2026-12-24T09:00:00+05:30', expiresAtIso: '2027-01-01', expiresAtMs: nowMs + 86400000, createdByUid: DIST_88.uid, createdByName: DIST_88.displayName, dataMode: 'DEMO_SANDBOX' },
      { id: 'I3', inviteCode: 'I3', secureToken: 'TOK333', direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: DIST_88.tenantId, initiatorBusinessName: 'Deccan', initiatorRole: 'DISTRIBUTOR', status: 'REJECTED', createdAtIst: '2026-12-23T09:00:00+05:30', expiresAtIso: '2027-01-01', expiresAtMs: nowMs + 86400000, createdByUid: DIST_88.uid, createdByName: DIST_88.displayName, dataMode: 'DEMO_SANDBOX' },
      { id: 'I4', inviteCode: 'I4', secureToken: 'TOK444', direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: DIST_88.tenantId, initiatorBusinessName: 'Deccan', initiatorRole: 'DISTRIBUTOR', status: 'PENDING_INVITEE', createdAtIst: '2026-12-01T09:00:00+05:30', expiresAtIso: '2026-12-10', expiresAtMs: nowMs - 86400000, createdByUid: DIST_88.uid, createdByName: DIST_88.displayName, dataMode: 'DEMO_SANDBOX' }
    ];
    const buckets = categorizeB2bInvitations(invs, nowMs);
    expect(buckets.PENDING).toHaveLength(1);
    expect(buckets.ACCEPTED).toHaveLength(1);
    expect(buckets.REJECTED).toHaveLength(1);
    expect(buckets.LAPSED).toHaveLength(1);

    const grpRes = createDistributorRetailerGroup({
      distributorTenantId: DIST_88.tenantId, name: 'VIP Supermarkets',
      retailerTenantIds: [RET_88.tenantId], createdBy: 'Owner', dataMode: 'DEMO_SANDBOX'
    });
    expect(grpRes.ok).toBe(true);
    if (!grpRes.ok) return;
    saveDistributorRetailerGroups('DEMO_SANDBOX', DIST_88.tenantId, [grpRes.group]);

    const oldDoc = createB2bMarketplaceDocument({
      distributorTenantId: DIST_88.tenantId, distributorBusinessName: 'Deccan FMCG', category: 'CATALOGUE',
      title: 'Old Catalogue', fileName: 'old.pdf', fileKind: 'PDF', mimeType: 'application/pdf',
      sizeBytes: 900, dataUrl: 'data:application/pdf;base64,JVBERi0=', scope: 'ALL_RETAILERS',
      publishedBy: 'Owner', dataMode: 'DEMO_SANDBOX', timestampIst: '2026-12-20T10:00:00+05:30'
    });
    const newGrpDoc = createB2bMarketplaceDocument({
      distributorTenantId: DIST_88.tenantId, distributorBusinessName: 'Deccan FMCG', category: 'PRICE_LIST',
      title: 'VIP Group Jan Rates', fileName: 'vip.pdf', fileKind: 'PDF', mimeType: 'application/pdf',
      sizeBytes: 1200, dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=', scope: 'RETAILER_GROUP',
      retailerGroupId: grpRes.group.id, retailerGroupName: grpRes.group.name,
      visibleToRetailerTenantIds: grpRes.group.retailerTenantIds,
      publishedBy: 'Owner', dataMode: 'DEMO_SANDBOX', timestampIst: '2026-12-25T11:30:00+05:30'
    });
    expect(oldDoc.ok && newGrpDoc.ok).toBe(true);
    if (!oldDoc.ok || !newGrpDoc.ok) return;

    const visA = listVisibleMarketplaceDocsForRetailer({
      retailerTenantId: RET_88.tenantId, connections: [connA], documents: [oldDoc.document, newGrpDoc.document]
    });
    expect(visA.map((d) => d.title)).toEqual(['VIP Group Jan Rates', 'Old Catalogue']);
    const visB = listVisibleMarketplaceDocsForRetailer({
      retailerTenantId: RET_88_B.tenantId, connections: [connB], documents: [oldDoc.document, newGrpDoc.document]
    });
    expect(visB.map((d) => d.title)).toEqual(['Old Catalogue']);

    act(() => {
      root.render(
        <>
          <B2bInvitesAndKycRepoPanel role="DISTRIBUTOR" user={DIST_88} dataMode="DEMO_SANDBOX" invitations={invs} connections={[connA, connB]} lang="hinglish" />
          <B2bMarketplaceDocsPanel role="RETAILER" user={RET_88} connections={[connA]} lang="hinglish" demoMode={true} docsOverride={[oldDoc.document, newGrpDoc.document]} />
        </>
      );
    });
    expect(container.querySelector('[data-testid="b2b-categorized-invites-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-kyc-repository-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-mktdoc-latest-badge"]')).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-mktdoc-newtab-${newGrpDoc.document.id}"]`)).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('4. Queues & approves Books-of-Account entries for BOTH Distributor & Retailer and verifies useTenantData + Firestore rules fixes', () => {
    const sampleInv: B2bLinkedInvoice = {
      id: 'b2binv_88', idempotencyKey: 'b2binv_88', orderId: 'ord_88', transactionRef: 'TX-88',
      salesInvoiceNumber: 'INV/88/001', purchaseInvoiceNumber: 'PINV/88/001', connectionId: 'c1',
      distributorTenantId: DIST_88.tenantId, distributorBusinessName: 'Deccan FMCG', distributorStateCode: '29',
      retailerTenantId: RET_88.tenantId, retailerBusinessName: 'Annapurna Mart', retailerStateCode: '29',
      isInterState: false, invoiceDateIso: '2026-12-25', dueDateIso: '2027-01-08', lines: [], gstBreakup: [],
      subtotalTaxableINR: 1000, totalSchemeDiscountINR: 0, freightChargesINR: 0, totalCgstINR: 25, totalSgstINR: 25,
      totalIgstINR: 0, totalGstINR: 50, tcsRatePercent: 0, tcsAmountINR: 0, roundOffINR: 0, grandTotalINR: 1050,
      eInvoiceReady: false, eWayBillRequired: false, eWayBillThresholdUsedINR: 50000,
      grnVerified: false, distributorStockPosted: true, retailerStockPosted: false,
      amountPaidINR: 0, tdsDeductedINR: 0, creditNotesAdjustedINR: 0,
      balanceDueINR: 1050, paymentStatus: 'UNPAID',
      distributorJournalVoucher: 'JV-D-88', retailerJournalVoucher: 'JV-R-88',
      createdAtIst: '2026-12-25T12:00:00+05:30', updatedAtIst: '2026-12-25T12:00:00+05:30',
      createdBy: 'Owner', dataMode: 'DEMO_SANDBOX'
    };

    const distQueue = syncPendingBooksApprovalsFromB2bFinance({
      tenantId: DIST_88.tenantId, role: 'DISTRIBUTOR', dataMode: 'DEMO_SANDBOX',
      invoices: [sampleInv], payments: [], existing: []
    });
    expect(distQueue).toHaveLength(1);
    expect(distQueue[0].status).toBe('PENDING_BOOKS_APPROVAL');
    const posted = approveB2bBooksEntry(distQueue, distQueue[0].id, 'Chief Accountant');
    expect(posted[0].status).toBe('POSTED_TO_BOOKS');

    act(() => {
      root.render(
        <B2bBooksApprovalPanel role="RETAILER" user={RET_88} dataMode="DEMO_SANDBOX" invoices={[sampleInv]} payments={[]} lang="en" onNotify={() => {}} />
      );
    });
    act(() => { (container.querySelector('[data-testid="b2b-approve-books-btn-b2binv_88"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="b2b-books-entry-b2binv_88"]')?.getAttribute('data-books-status')).toBe('POSTED_TO_BOOKS');

    const utdSrc = readFileSync(resolve(process.cwd(), 'src/hooks/useTenantData.ts'), 'utf-8');
    expect(utdSrc).toContain('onOptionalModuleErr');
    expect(utdSrc).toContain("canEnt('PRINCIPAL_PORTAL')");
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('visibleToRetailerTenantIds');
    const wfSrc = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wfSrc).toContain('npx vitest run --config vitest.config.ts');
    expect(wfSrc).toContain('vitest.emulator.config.ts');
  });
});
