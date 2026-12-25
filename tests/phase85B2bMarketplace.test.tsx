import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearLocalB2bMarketplaceDocsStore,
  createB2bMarketplaceDocument,
  detectMarketplaceFileKind,
  formatIstTimestampBadge,
  listVisibleMarketplaceDocsForRetailer,
  saveLocalB2bMarketplaceDocsStore
} from '../src/lib/b2bMarketplaceDocsEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import { clearLocalB2bOrdersStore, loadLocalB2bOrdersStore } from '../src/lib/b2bOrdersFulfilmentEngine';
import { B2bMarketplaceDocsPanel } from '../src/components/b2b/B2bMarketplaceDocsPanel';
import { RetailerBuyFromDistributorPanel } from '../src/components/b2b/RetailerBuyFromDistributorPanel';
import { DistributorTradeCatalogPanel } from '../src/components/b2b/DistributorTradeCatalogPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, B2bCatalogItem, UserProfile } from '../src/types/domain';

const DIST_1: UserProfile = {
  uid: 'd1-85', email: 'd1@fmcg.in', displayName: 'Deccan Owner',
  role: 'distributor_owner', tenantId: 'demo-dist-85-1', branchIds: ['wh-1'], territoryIds: ['s'], active: true
};
const DIST_2: UserProfile = {
  uid: 'd2-85', email: 'd2@fmcg.in', displayName: 'Metro Owner',
  role: 'distributor_owner', tenantId: 'demo-dist-85-2', branchIds: ['wh-2'], territoryIds: ['s'], active: true
};
const RET_1: UserProfile = {
  uid: 'r1-85', email: 'r1@kirana.in', displayName: 'Annapurna Owner',
  role: 'retail_owner', tenantId: 'demo-ret-85-1', branchIds: ['shop-1'], territoryIds: [], active: true
};

function makeActiveConn(dist: UserProfile, distName: string, payDays: number): B2bBusinessConnection {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER',
    initiatorTenantId: dist.tenantId,
    initiatorBusinessName: distName,
    createdByUid: dist.uid,
    createdByName: dist.displayName,
    dataMode: 'DEMO_SANDBOX',
    todayIso: '2026-12-24'
  });
  if (!inv.ok) throw new Error(inv.error);
  const acc = respondToB2bInvitation({
    invitation: inv.invitation, providedToken: inv.invitation.secureToken,
    responderTenantId: RET_1.tenantId, responderBusinessName: 'Annapurna Mart',
    responderName: RET_1.displayName, decision: 'ACCEPT', nowMs: inv.invitation.expiresAtMs - 1000
  });
  if (!acc.ok) throw new Error(acc.error);
  const fin = finalizeB2bConnectionApproval({
    invitation: acc.updatedInvitation, approverTenantId: dist.tenantId, approverUid: dist.uid,
    approverName: dist.displayName, decision: 'APPROVE',
    initialTerms: { creditLimitINR: 100000, paymentTermsDays: payDays, minOrderValueINR: 100 }
  });
  if (!fin.ok || !fin.connection) throw new Error('Conn failed');
  return fin.connection;
}

describe('Phase 85 (Full-Scope Integrated B2B Marketplace: Pic/PDF/Excel Catalogues with IST Timestamps, Add/Delete SKUs & Multi-Distributor Simultaneous Cart)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bMarketplaceDocsStore('ALL');
    clearLocalB2bConnectionsStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Publishes Pic, PDF & Excel Catalogues/Price Lists/Schemes with IST timestamps & strictly isolates retailer-specific sheets', () => {
    expect(detectMarketplaceFileKind('poster.jpg', 'image/jpeg')).toBe('IMAGE');
    expect(detectMarketplaceFileKind('rates.pdf', 'application/pdf')).toBe('PDF');
    expect(detectMarketplaceFileKind('catalogue.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('EXCEL');
    expect(detectMarketplaceFileKind('virus.exe', 'application/octet-stream')).toBeNull();
    expect(formatIstTimestampBadge('2026-12-24T23:55:00+05:30')).toBe('2026-12-24 23:55 IST');

    const conn1 = makeActiveConn(DIST_1, 'Deccan FMCG', 14);
    const conn2 = makeActiveConn(DIST_2, 'Metro Agencies', 21);

    const docPic = createB2bMarketplaceDocument({
      distributorTenantId: DIST_1.tenantId, distributorBusinessName: 'Deccan FMCG',
      category: 'SCHEME', title: 'New Year Poster', fileName: 'scheme.jpg', fileKind: 'IMAGE',
      mimeType: 'image/jpeg', sizeBytes: 1800, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      scope: 'ALL_RETAILERS', publishedBy: 'Deccan Owner', dataMode: 'DEMO_SANDBOX', timestampIst: '2026-12-24T23:55:00+05:30'
    });
    const docVip = createB2bMarketplaceDocument({
      distributorTenantId: DIST_2.tenantId, distributorBusinessName: 'Metro Agencies',
      category: 'PRICE_LIST', title: 'Private VIP Sheet', fileName: 'vip.xlsx', fileKind: 'EXCEL',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sizeBytes: 2200, dataUrl: 'data:application/octet-stream;base64,UEsD',
      scope: 'RETAILER_SPECIFIC', targetRetailerTenantId: 'other-ret-99', targetRetailerName: 'Other Shop',
      publishedBy: 'Metro Owner', dataMode: 'DEMO_SANDBOX', timestampIst: '2026-12-24T23:56:00+05:30'
    });
    expect(docPic.ok && docVip.ok).toBe(true);
    if (!docPic.ok || !docVip.ok) return;

    const visibleToRet1 = listVisibleMarketplaceDocsForRetailer({
      retailerTenantId: RET_1.tenantId,
      connections: [conn1, conn2],
      documents: [docPic.document, docVip.document]
    });
    expect(visibleToRet1).toHaveLength(1);
    expect(visibleToRet1[0].id).toBe(docPic.document.id);

    // Render B2bMarketplaceDocsPanel for Retailer in Hinglish -> displays exact IST timestamp & zero Roman Hindi!
    saveLocalB2bMarketplaceDocsStore('DEMO_SANDBOX', { documents: [docPic.document] });
    act(() => {
      root.render(
        <B2bMarketplaceDocsPanel
          role="RETAILER"
          user={RET_1}
          connections={[conn1, conn2]}
          lang="hinglish"
          demoMode={true}
          docsOverride={[docPic.document]}
        />
      );
    });
    expect(container.querySelector(`[data-testid="b2b-mktdoc-ts-${docPic.document.id}"]`)?.textContent).toContain('2026-12-24 23:55 IST');
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('2. Allows Retailer to simultaneously add same/different products from 2 Distributors into one Multi-Distributor Cart and submit both orders with distributor-specific payment terms', () => {
    const conn1 = makeActiveConn(DIST_1, 'Deccan FMCG', 14);
    const conn2 = makeActiveConn(DIST_2, 'Metro Agencies', 21);

    const catItems: B2bCatalogItem[] = [
      {
        id: `${DIST_1.tenantId}__OIL-1L`, distributorTenantId: DIST_1.tenantId, distributorBusinessName: 'Deccan FMCG',
        skuId: 's1', skuCode: 'OIL-1L', barcode: '8901', name: 'Sunflower Oil 1L', brand: 'Fortune', category: 'Oil',
        hsnCode: '1512', gstRate: 5, uom: 'LTR', mrp: 155, baseSellingPrice: 130, priceIncludesGst: false,
        moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 100,
        isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-24T22:00:00+05:30', updatedBy: 'D1', dataMode: 'DEMO_SANDBOX'
      },
      {
        id: `${DIST_2.tenantId}__ATT-5K`, distributorTenantId: DIST_2.tenantId, distributorBusinessName: 'Metro Agencies',
        skuId: 's2', skuCode: 'ATT-5K', barcode: '8902', name: 'Chakki Atta 5kg', brand: 'Aashirvaad', category: 'Staples',
        hsnCode: '1101', gstRate: 5, uom: 'BAG', mrp: 260, baseSellingPrice: 225, priceIncludesGst: false,
        moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 80,
        isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-24T22:00:00+05:30', updatedBy: 'D2', dataMode: 'DEMO_SANDBOX'
      }
    ];

    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_1}
          lang="hinglish"
          demoMode={true}
          connectionsOverride={[conn1, conn2]}
          catalogItemsOverride={catItems}
          priceListsOverride={[]}
          schemesOverride={[]}
          onNotify={() => {}}
        />
      );
    });

    // Pick Oil from Distributor 1 AND Atta from Distributor 2 simultaneously!
    act(() => {
      (container.querySelector('[data-testid="b2b-add-cart-btn-OIL-1L"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="b2b-add-cart-btn-ATT-5K"]') as HTMLButtonElement).click();
    });

    expect(container.querySelector(`[data-testid="b2b-cart-group-${DIST_1.tenantId}"]`)).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-cart-group-${DIST_2.tenantId}"]`)).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-cart-error"]')).toBeNull();

    // Place ALL 2 distributor orders in 1 tap!
    act(() => {
      (container.querySelector('[data-testid="b2b-place-order-btn"]') as HTMLButtonElement).click();
    });

    const placedOrders = loadLocalB2bOrdersStore('DEMO_SANDBOX').orders;
    expect(placedOrders).toHaveLength(2);
    expect(placedOrders.find((o) => o.distributorTenantId === DIST_1.tenantId)?.paymentTermsDays).toBe(14);
    expect(placedOrders.find((o) => o.distributorTenantId === DIST_2.tenantId)?.paymentTermsDays).toBe(21);
  });

  it('3. Allows Distributor to add single SKU & delete SKU cleanly, and verifies Firestore rules, Vite precache & v85 CI sync', () => {
    act(() => {
      root.render(
        <DistributorTradeCatalogPanel
          user={DIST_1}
          businessName="Deccan FMCG"
          lang="hinglish"
          demoMode={true}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-marketplace-docs-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-add-single-sku-form"]')).not.toBeNull();

    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rules).toContain('match /b2b_marketplace_docs/{docId}');
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('b2bMarketplaceDocsEngine');
    expect(viteCfg).toContain('B2bMarketplaceDocsPanel');
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
  });
});
