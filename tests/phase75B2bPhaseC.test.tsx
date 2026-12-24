import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import { DistributorTradeCatalogPanel } from '../src/components/b2b/DistributorTradeCatalogPanel';
import { RetailerBuyFromDistributorPanel } from '../src/components/b2b/RetailerBuyFromDistributorPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, UserProfile } from '../src/types/domain';

const DIST_1_USER: UserProfile = {
  uid: 'd1-own',
  email: 'd1@sharmafmcg.in',
  displayName: 'Sharma Dist Owner',
  role: 'distributor_owner',
  tenantId: 'dist-tenant-1',
  branchIds: ['wh-1'],
  territoryIds: ['south'],
  active: true
};

const RET_1_USER: UserProfile = {
  uid: 'r1-own',
  email: 'r1@annapurnakirana.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'ret-tenant-1',
  branchIds: ['shop-1'],
  territoryIds: [],
  active: true
};

function makeActiveConnection(distId: string, distName: string, retId: string, retName: string): B2bBusinessConnection {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER',
    initiatorTenantId: distId,
    initiatorBusinessName: distName,
    createdByUid: 'u-d',
    createdByName: distName,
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
    approverTenantId: distId,
    approverUid: 'u-d',
    approverName: distName,
    decision: 'APPROVE'
  });
  if (!fin.ok || !fin.connection) throw new Error('Failed to create test connection');
  return fin.connection;
}

describe('Phase 75 (B2B Commerce Phase C): Catalogues, CSV Upload, Versioned Price Lists, Schemes, Profitability Calculator & Retailer Discovery', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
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

  it('1. Parses Excel/CSV distributor catalogue with barcodes, MRP, HSN, GST, MOQ/pack sizes/multiples, new launches & replenishment dates', () => {
    const csv = buildSampleB2bCatalogCsv();
    const parsed = parseB2bCatalogCsv({
      csvText: csv,
      distributorTenantId: 'dist-tenant-1',
      distributorBusinessName: 'Sharma FMCG Distributors',
      actorName: 'Sharma Owner',
      dataMode: 'DEMO_SANDBOX'
    });
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.items).toHaveLength(4);
    expect(parsed.items[0].isNewLaunch).toBe(true);
    expect(parsed.items[3].stockStatus).toBe('OUT_OF_STOCK');
    expect(parsed.items[3].expectedReplenishmentIso).toBe('2026-12-28');

    // MOQ & Order Multiple enforcement
    const oil = parsed.items[1]; // moq=10, multiple=5
    expect(validateB2bOrderQuantity(oil, 5).ok).toBe(false);
    const badMult = validateB2bOrderQuantity(oil, 12);
    expect(badMult.ok).toBe(false);
    if (!badMult.ok) expect(badMult.suggestedQty).toBe(15);
    expect(validateB2bOrderQuantity(oil, 15).ok).toBe(true);

    // Rejects selling price > MRP in CSV
    const badCsv = 'skuCode,name,mrp,baseSellingPrice\nX1,Test Over MRP,50,65';
    const badParsed = parseB2bCatalogCsv({
      csvText: badCsv,
      distributorTenantId: 'dist-tenant-1',
      distributorBusinessName: 'Sharma',
      actorName: 'Owner'
    });
    expect(badParsed.items).toHaveLength(0);
    expect(badParsed.errors).toHaveLength(1);
  });

  it('2. Maintains versioned General & Retailer-Specific Price Lists (audit diffs for Price Protection) and resolves exact retailer rate', () => {
    const { items } = parseB2bCatalogCsv({
      csvText: buildSampleB2bCatalogCsv(),
      distributorTenantId: 'dist-tenant-1',
      distributorBusinessName: 'Sharma FMCG',
      actorName: 'Owner'
    });
    const atta = items[0]; // base 228

    // v1 General Price List
    const pl1 = createOrUpdateB2bPriceList({
      distributorTenantId: 'dist-tenant-1',
      name: 'General Trade Q4',
      scope: 'GENERAL',
      pricesBySkuCode: { 'ATT-5K': 225 },
      effectiveFromIso: '2026-12-01',
      actorName: 'Sharma Owner',
      changeReason: 'Initial Q4 rate'
    });
    expect(pl1.ok).toBe(true);
    if (!pl1.ok) return;

    // v2 General Price List update records exact diff 225 -> 230
    const pl2 = createOrUpdateB2bPriceList({
      existing: pl1.priceList,
      distributorTenantId: 'dist-tenant-1',
      name: 'General Trade Q4',
      scope: 'GENERAL',
      pricesBySkuCode: { 'ATT-5K': 230 },
      effectiveFromIso: '2026-12-01',
      actorName: 'Sharma Owner',
      changeReason: 'Wheat flour cost revision'
    });
    expect(pl2.ok).toBe(true);
    if (!pl2.ok) return;
    expect(pl2.priceList.version).toBe(2);
    expect(pl2.priceList.versionHistory).toHaveLength(2);
    expect(pl2.priceList.versionHistory[1].changes[0]).toEqual({ skuCode: 'ATT-5K', oldPriceINR: 225, newPriceINR: 230 });

    // Retailer-Specific VIP Price List for ret-tenant-1 overrides general rate (218 vs 230)
    const vip = createOrUpdateB2bPriceList({
      distributorTenantId: 'dist-tenant-1',
      name: 'Annapurna VIP Rates',
      scope: 'RETAILER_SPECIFIC',
      targetRetailerTenantId: 'ret-tenant-1',
      targetRetailerName: 'Annapurna Kirana',
      pricesBySkuCode: { 'ATT-5K': 218 },
      effectiveFromIso: '2026-12-01',
      actorName: 'Sharma Owner',
      changeReason: 'High-volume partner agreement'
    });
    expect(vip.ok).toBe(true);
    if (!vip.ok) return;

    const r1Rate = resolveEffectiveB2bPriceForRetailer({
      catalogItem: atta,
      retailerTenantId: 'ret-tenant-1',
      priceLists: [pl2.priceList, vip.priceList]
    });
    expect(r1Rate.unitPriceExclGstINR).toBe(218);
    expect(r1Rate.priceListName).toBe('Annapurna VIP Rates');

    // Other retailer ret-tenant-2 ONLY gets General Trade rate (230), never Annapurna's VIP rate!
    const r2Rate = resolveEffectiveB2bPriceForRetailer({
      catalogItem: atta,
      retailerTenantId: 'ret-tenant-2',
      priceLists: [pl2.priceList, vip.priceList]
    });
    expect(r2Rate.unitPriceExclGstINR).toBe(230);
    expect(r2Rate.priceListName).toBe('General Trade Q4');
  });

  it('3. Scheme Profitability Calculator computes exact Buy 10 Get 1 Free effective per-unit cost, GST without free-goods distortion & distributor gross margin impact', () => {
    const schRes = createB2bTradeScheme({
      distributorTenantId: 'dist-tenant-1',
      name: 'Buy 10, Get 1 Free',
      type: 'BOGO_FREE_QTY',
      scope: 'ALL_RETAILERS',
      skuCodes: ['TEST-100'],
      buyQty: 10,
      freeQty: 1,
      startDateIso: '2026-12-01',
      endDateIso: '2027-01-31',
      createdBy: 'Sharma Owner'
    });
    expect(schRes.ok).toBe(true);
    if (!schRes.ok) return;

    const calc = calculateB2bSchemeProfitability({
      catalogItem: {
        skuCode: 'TEST-100',
        name: 'Premium Dettol Pack',
        mrp: 140,
        baseSellingPrice: 100,
        gstRate: 18,
        distributorCostPrice: 80
      },
      orderQty: 10,
      agreedUnitPriceExclGstINR: 100,
      scheme: schRes.scheme,
      asOfDateIso: '2026-12-23',
      includeDistributorMargin: true
    });

    // 10 billed + 1 free = 11 saleable units
    expect(calc.freeQty).toBe(1);
    expect(calc.totalSaleableUnits).toBe(11);
    // GST (18%) strictly on ₹1,000 taxable value = ₹180 (NOT on the free unit!)
    expect(calc.taxableAmountINR).toBe(1000);
    expect(calc.gstAmountINR).toBe(180);
    expect(calc.totalInvoicePayableINR).toBe(1180);
    // Effective purchase cost per saleable unit = ₹1,000 / 11 = ₹90.91 (excl. GST), ₹1,180 / 11 = ₹107.27 (incl. GST)
    expect(calc.effectiveUnitCostExclGstINR).toBeCloseTo(90.91, 2);
    expect(calc.effectiveUnitCostInclGstINR).toBeCloseTo(107.27, 2);
    // Retailer saves ₹100 value of the free unit
    expect(calc.retailerSavingsINR).toBe(100);
    // Distributor shipped 11 units @ ₹80 cost = ₹880 cost against ₹1,000 taxable revenue -> ₹120 gross margin (impact = -₹80 vs ₹200 without scheme!)
    expect(calc.distributorGrossMarginINR).toBe(120);
    expect(calc.distributorMarginImpactINR).toBe(-80);
  });

  it('4. Compares offers across multiple connected distributors, flags Best Price, strips confidential distributorCostPrice & hides unconnected distributors', () => {
    const conn1 = makeActiveConnection('dist-tenant-1', 'Sharma FMCG', 'ret-tenant-1', 'Annapurna Kirana');
    const conn2 = makeActiveConnection('dist-tenant-2', 'Deccan Wholesale', 'ret-tenant-1', 'Annapurna Kirana');

    const d1Items = parseB2bCatalogCsv({
      csvText: buildSampleB2bCatalogCsv(),
      distributorTenantId: 'dist-tenant-1',
      distributorBusinessName: 'Sharma FMCG',
      actorName: 'D1'
    }).items;
    const d2Items = parseB2bCatalogCsv({
      csvText: buildSampleB2bCatalogCsv().replace(',228,205,', ',222,200,'), // Deccan offers Atta 5kg cheaper at ₹222!
      distributorTenantId: 'dist-tenant-2',
      distributorBusinessName: 'Deccan Wholesale',
      actorName: 'D2'
    }).items;
    const d3UnconnectedItems = parseB2bCatalogCsv({
      csvText: buildSampleB2bCatalogCsv(),
      distributorTenantId: 'dist-tenant-unconnected',
      distributorBusinessName: 'Unconnected Dist',
      actorName: 'D3'
    }).items;

    const compared = compareConnectedDistributorOffersForRetailer({
      retailerTenantId: 'ret-tenant-1',
      connections: [conn1, conn2],
      catalogItems: [...d1Items, ...d2Items, ...d3UnconnectedItems],
      priceLists: [],
      schemes: [],
      searchQuery: 'Atta',
      compareQty: 10
    });

    // Strictly 2 rows (Sharma & Deccan) — Unconnected Dist is NEVER visible!
    expect(compared).toHaveLength(2);
    expect(compared[0].distributorBusinessName).toBe('Deccan Wholesale');
    expect(compared[0].isBestPrice).toBe(true);
    expect(compared[1].distributorBusinessName).toBe('Sharma FMCG');
    expect(compared[1].isBestPrice).toBe(false);
    // Confidential distributorCostPrice strictly stripped before exposing to Retailer!
    expect('distributorCostPrice' in compared[0].catalogItem).toBe(false);
  });

  it('5. Renders DistributorTradeCatalogPanel & RetailerBuyFromDistributorPanel in Hinglish (zero Roman Hindi) and verifies rules & Vite precache exclusions', () => {
    // 1. Distributor Trade Portal UI (CSV import -> DEMO_SANDBOX isolated from LIVE!)
    act(() => {
      root.render(
        <DistributorTradeCatalogPanel
          user={DIST_1_USER}
          businessName="Sharma FMCG Distributors"
          lang="hinglish"
          demoMode={true}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-distributor-catalog-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => { (container.querySelector('[data-testid="b2b-load-sample-csv-btn"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="b2b-import-csv-btn"]') as HTMLButtonElement).click(); });
    expect(loadLocalB2bCatalogStore('DEMO_SANDBOX').catalogItems).toHaveLength(4);
    expect(loadLocalB2bCatalogStore('LIVE').catalogItems).toHaveLength(0);

    // 2. Retailer Buy from Distributor UI
    const conn1 = makeActiveConnection('dist-tenant-1', 'Sharma FMCG Distributors', 'ret-tenant-1', 'Annapurna Kirana');
    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_1_USER}
          lang="hinglish"
          demoMode={true}
          connectionsOverride={[conn1]}
          catalogItemsOverride={loadLocalB2bCatalogStore('DEMO_SANDBOX').catalogItems}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-retailer-buy-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-buy-offers-grid"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // 3. Verify Firestore Rules & Vite exclusion
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /b2b_catalog_items/{itemId}');
    expect(rulesSrc).toContain('match /b2b_price_lists/{priceListId}');
    expect(rulesSrc).toContain('match /b2b_schemes/{schemeId}');
    expect(rulesSrc).toContain('isActiveConnectedRetailerOf');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('DistributorTradeCatalogPanel');
    expect(viteCfg).toContain('RetailerBuyFromDistributorPanel');
  });
});
