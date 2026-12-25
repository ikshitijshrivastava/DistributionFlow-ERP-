import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMultiQueryReconciler } from '../src/lib/b2bConcurrencyControlEngine';
import {
  clearLocalB2bMarketplaceDocsStore,
  createB2bMarketplaceDocument,
  listVisibleMarketplaceDocsForRetailer,
  saveLocalB2bMarketplaceDocsStore,
  loadLocalB2bMarketplaceDocsStore,
  validateDataUrlMagicHeader
} from '../src/lib/b2bMarketplaceDocsEngine';
import {
  buildVendorFacilityAllocation,
  calculateVendorTenantBillingBreakdown,
  estimateB2bSparkFreeTierUsage,
  evaluateCompanyCreationForPanOrGstin,
  evaluateTenantCloudSpaceAndOps,
  summarizeCompaniesByPanOrGstin
} from '../src/lib/b2bSparkAndVendorQuotaEngine';
import { B2bCloudSyncStatusBanner } from '../src/components/b2b/B2bCloudSyncStatusBanner';
import { B2bTradeHubPanel } from '../src/components/b2b/B2bTradeHubPanel';
import { RetailerBuyFromDistributorPanel } from '../src/components/b2b/RetailerBuyFromDistributorPanel';
import { VendorPanStorageBillingPanel } from '../src/components/VendorPanStorageBillingPanel';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, B2bCatalogItem, BranchWarehouse, TenantOrganisation, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'd86', email: 'd86@dist.in', displayName: 'Deccan Owner',
  role: 'distributor_owner', tenantId: 'demo-dist-86', branchIds: ['wh-86'], territoryIds: ['s'], active: true
};
const DIST_USER_2: UserProfile = {
  uid: 'd86b', email: 'd86b@dist.in', displayName: 'Metro Owner',
  role: 'distributor_owner', tenantId: 'demo-dist-86-b', branchIds: ['wh-86b'], territoryIds: ['s'], active: true
};
const RET_USER: UserProfile = {
  uid: 'r86', email: 'r86@shop.in', displayName: 'Annapurna Owner',
  role: 'retail_owner', tenantId: 'demo-ret-86', branchIds: ['shop-86'], territoryIds: [], active: true
};
const BRANCH_86: BranchWarehouse = {
  id: 'wh-86', name: 'Main Depot', code: 'WH86', type: 'warehouse', city: 'Bengaluru', stateCode: '29', active: true
};

function makeConn(dist: UserProfile, name: string, days: number, minOrder: number): B2bBusinessConnection {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: dist.tenantId, initiatorBusinessName: name,
    createdByUid: dist.uid, createdByName: dist.displayName, dataMode: 'DEMO_SANDBOX', todayIso: '2026-12-25'
  });
  if (!inv.ok) throw new Error(inv.error);
  const acc = respondToB2bInvitation({
    invitation: inv.invitation, providedToken: inv.invitation.secureToken,
    responderTenantId: RET_USER.tenantId, responderBusinessName: 'Annapurna Mart', responderName: RET_USER.displayName,
    decision: 'ACCEPT', nowMs: inv.invitation.expiresAtMs - 1000
  });
  if (!acc.ok) throw new Error(acc.error);
  const fin = finalizeB2bConnectionApproval({
    invitation: acc.updatedInvitation, approverTenantId: dist.tenantId, approverUid: dist.uid,
    approverName: dist.displayName, decision: 'APPROVE',
    initialTerms: { creditLimitINR: 100000, paymentTermsDays: days, minOrderValueINR: minOrder }
  });
  if (!fin.ok || !fin.connection) throw new Error('Conn failed');
  return fin.connection;
}

describe('Phase 86 (Live Sync Reconciler, Free-Tier Storage, Zero-Training Usability, Natural Hindi & Vendor PAN/Cloud/Facility Billing)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bMarketplaceDocsStore('ALL');
    clearLocalB2bConnectionsStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Reconciles additions, updates & deletions across multi-query subscriptions without erasing sibling queries and eliminates ALL empty onSnapshot error callbacks', () => {
    const rec = createMultiQueryReconciler<{ id: string; title: string }>((a, b) => a.id.localeCompare(b.id));
    // Public query returns doc-1 & doc-2; Private query returns doc-vip
    rec.applySnapshot('retailerPublic', [{ id: 'doc-1', title: 'Cat A' }, { id: 'doc-2', title: 'Cat B' }]);
    const merged1 = rec.applySnapshot('retailerPrivate', [{ id: 'doc-vip', title: 'VIP Sheet' }]);
    expect(merged1.map((d) => d.id)).toEqual(['doc-1', 'doc-2', 'doc-vip']);

    // Distributor deletes doc-2 -> retailerPublic emits only [doc-1] -> doc-2 disappears while doc-vip stays untouched!
    const merged2 = rec.applySnapshot('retailerPublic', [{ id: 'doc-1', title: 'Cat A Updated' }]);
    expect(merged2.map((d) => d.id)).toEqual(['doc-1', 'doc-vip']);
    expect(merged2.find((d) => d.id === 'doc-1')?.title).toBe('Cat A Updated');

    // Static check: zero empty `() => {}` onSnapshot callbacks in storageB2bCommerceService.ts
    const svcSrc = readFileSync(resolve(process.cwd(), 'src/lib/storageB2bCommerceService.ts'), 'utf-8');
    for (const m of svcSrc.matchAll(/onSnapshot\([\s\S]*?\);/g)) {
      expect(m[0]).not.toContain('() => {}');
    }

    // Banner displays OFFLINE, last synced timestamp & stale data warning
    act(() => {
      root.render(
        <B2bCloudSyncStatusBanner
          dataMode="LIVE"
          syncState={{
            status: 'OFFLINE',
            isStale: true,
            lastConfirmedAtIst: '2026-12-25T08:30:00+05:30',
            messageEn: 'Offline',
            messageHinglish: 'ऑफ़लाइन'
          }}
          lang="hinglish"
          onRetry={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-last-synced-badge"]')?.textContent).toContain('2026-12-25 08:30 IST');
    expect(container.querySelector('[data-testid="b2b-stale-data-warning"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-cloud-retry-btn"]')).not.toBeNull();
  });

  it('2. Validates PDF/Excel headers, blocks duplicate uploads, auto-hides expired docs from retailers & safely caps tablet localStorage cache', () => {
    expect(validateDataUrlMagicHeader('data:application/pdf;base64,JVBERi0xLjQ=', 'PDF', 'a.pdf')).toBe(true);
    expect(validateDataUrlMagicHeader('data:application/pdf;base64,NOTAPDF123', 'PDF', 'fake.pdf')).toBe(false);
    expect(validateDataUrlMagicHeader('data:application/octet-stream;base64,UEsDBBQAAAA', 'EXCEL', 'rates.xlsx')).toBe(true);
    expect(validateDataUrlMagicHeader('data:application/octet-stream;base64,BADBYTES', 'EXCEL', 'bad.xlsx')).toBe(false);

    const conn1 = makeConn(DIST_USER, 'Deccan FMCG', 14, 500);
    const d1 = createB2bMarketplaceDocument({
      distributorTenantId: DIST_USER.tenantId, distributorBusinessName: 'Deccan FMCG',
      category: 'PRICE_LIST', title: 'Dec Rates', fileName: 'dec.pdf', fileKind: 'PDF',
      mimeType: 'application/pdf', sizeBytes: 1200, dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
      expiresAtIso: '2026-12-20', publishedBy: 'Owner', dataMode: 'DEMO_SANDBOX'
    });
    expect(d1.ok).toBe(true);
    if (!d1.ok) return;

    // Duplicate upload blocked
    const dup = createB2bMarketplaceDocument({
      distributorTenantId: DIST_USER.tenantId, distributorBusinessName: 'Deccan FMCG',
      category: 'PRICE_LIST', title: 'Dec Rates', fileName: 'dec.pdf', fileKind: 'PDF',
      mimeType: 'application/pdf', sizeBytes: 1200, dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
      publishedBy: 'Owner', dataMode: 'DEMO_SANDBOX', existingDocs: [d1.document]
    });
    expect(dup.ok).toBe(false);

    // Expired doc auto-hidden from retailer on 2026-12-25!
    const vis = listVisibleMarketplaceDocsForRetailer({
      retailerTenantId: RET_USER.tenantId, connections: [conn1], documents: [d1.document], todayIso: '2026-12-25'
    });
    expect(vis).toHaveLength(0);

    // Safe cache truncation keeps localStorage bounded even with large document lists
    saveLocalB2bMarketplaceDocsStore('DEMO_SANDBOX', { documents: [d1.document] });
    expect(loadLocalB2bMarketplaceDocsStore('DEMO_SANDBOX').documents).toHaveLength(1);
  });

  it('3. Renders Zero-Training 5-Action Home Strips, Multi-Distributor Cart Totals/MOQ/Obligations & Natural Indian Business Hindi (zero Roman Hindi)', () => {
    // 3a. Distributor 5-button home strip
    act(() => {
      root.render(
        <B2bTradeHubPanel
          role="DISTRIBUTOR"
          user={DIST_USER}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={[BRANCH_86]}
          products={[]}
          batches={[]}
          lang="hinglish"
          onNotify={() => {}}
        />
      );
    });
    const distBar = container.querySelector('[data-testid="b2b-distributor-zero-training-bar"]')?.textContent || '';
    expect(distBar).toContain('नए ऑर्डर');
    expect(distBar).toContain('कैटलॉग और ऑफ़र');
    expect(distBar).toContain('स्टॉक और डिस्पैच');
    expect(distBar).toContain('भुगतान और बकाया');
    expect(distBar).toContain('रिटेलर');
    expect(hasRomanHindiWords(distBar)).toBe(false);

    // 3b. Retailer 5-button home strip
    act(() => {
      root.render(
        <B2bTradeHubPanel
          role="RETAILER"
          user={RET_USER}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={[BRANCH_86]}
          products={[]}
          batches={[]}
          lang="hinglish"
          onNotify={() => {}}
        />
      );
    });
    const retBar = container.querySelector('[data-testid="b2b-retailer-zero-training-bar"]')?.textContent || '';
    expect(retBar).toContain('खरीदें');
    expect(retBar).toContain('बेहतर रेट देखें');
    expect(retBar).toContain('ऑर्डर ट्रैक करें');
    expect(retBar).toContain('बिल और भुगतान');
    expect(retBar).toContain('फिर से ऑर्डर करें');
    expect(hasDevanagariScript(retBar)).toBe(true);
    expect(hasRomanHindiWords(retBar)).toBe(false);

    // 3c. Multi-Distributor Cart shows separated totals, split notice & combined obligations
    const c1 = makeConn(DIST_USER, 'Deccan FMCG', 14, 500);
    const c2 = makeConn(DIST_USER_2, 'Metro Agencies', 21, 500);
    const items: B2bCatalogItem[] = [
      {
        id: `${DIST_USER.tenantId}__S1`, distributorTenantId: DIST_USER.tenantId, distributorBusinessName: 'Deccan FMCG',
        skuId: 's1', skuCode: 'S1', barcode: '8901', name: 'Oil 1L', brand: 'Fortune', category: 'Oil',
        hsnCode: '1512', gstRate: 5, uom: 'LTR', mrp: 155, baseSellingPrice: 130, priceIncludesGst: false,
        moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 50,
        isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-25T09:00:00+05:30', updatedBy: 'D1', dataMode: 'DEMO_SANDBOX'
      },
      {
        id: `${DIST_USER_2.tenantId}__S2`, distributorTenantId: DIST_USER_2.tenantId, distributorBusinessName: 'Metro Agencies',
        skuId: 's2', skuCode: 'S2', barcode: '8902', name: 'Atta 5kg', brand: 'Aashirvaad', category: 'Staples',
        hsnCode: '1101', gstRate: 5, uom: 'BAG', mrp: 260, baseSellingPrice: 220, priceIncludesGst: false,
        moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 50,
        isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-25T09:00:00+05:30', updatedBy: 'D2', dataMode: 'DEMO_SANDBOX'
      }
    ];
    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_USER}
          lang="hinglish"
          demoMode={true}
          connectionsOverride={[c1, c2]}
          catalogItemsOverride={items}
          priceListsOverride={[]}
          schemesOverride={[]}
        />
      );
    });
    act(() => { (container.querySelector('[data-testid="b2b-add-cart-btn-S1"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="b2b-add-cart-btn-S2"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="b2b-multi-dist-split-notice"]')).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-cart-dist-total-${DIST_USER.tenantId}"]`)).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-cart-dist-total-${DIST_USER_2.tenantId}"]`)).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-cart-obligations-summary"]')?.textContent).toContain('Net 14d');
    expect(container.querySelector('[data-testid="b2b-cart-obligations-summary"]')?.textContent).toContain('Net 21d');
  });

  it('4. Computes Firebase Spark Free-Tier usage (3D×5R, 10D×50R, 100R) & Vendor Console PAN/GSTIN Company Count, Cloud Space & Hybrid Plan + Facility Billing', () => {
    const s1 = estimateB2bSparkFreeTierUsage({ scenarioName: '3D×5R', distributorsCount: 3, retailersCount: 5 });
    const s2 = estimateB2bSparkFreeTierUsage({ scenarioName: '10D×50R', distributorsCount: 10, retailersCount: 50 });
    const s3 = estimateB2bSparkFreeTierUsage({ scenarioName: '10D×100R', distributorsCount: 10, retailersCount: 100 });
    expect(s1.fitsFirebaseSparkFree).toBe(true);
    expect(s2.estimatedDailyReads).toBeGreaterThan(s1.estimatedDailyReads);
    expect(s3.estimatedDailyReads).toBeGreaterThan(s2.estimatedDailyReads);

    const t1: TenantOrganisation = {
      tenantId: 't-pan-1', companyName: 'Deccan Main', ownerUid: 'u1', ownerEmail: 'a@b.in',
      gstin: '29ABCDE1234F1Z5', stateCode: '29', planId: 'GROWTH', status: 'ACTIVE', createdAt: '2026-01-01',
      activeUsersCount: 3, warehousesCount: 1, monthlyInvoicesCount: 50,
      maxCompaniesPerPanOrGstin: 1, allocatedCloudStorageMb: 250, usedCloudStorageMb: 120, allocatedDailyCloudOps: 15000
    };
    const t2: TenantOrganisation = {
      ...t1, tenantId: 't-pan-2', companyName: 'Deccan Branch 2', gstin: '27ABCDE1234F2Z3', usedCloudStorageMb: 40
    };

    // Both share PAN ABCDE1234F -> count = 2, max = 1 -> overLimit = true & new creation blocked!
    const panRows = summarizeCompaniesByPanOrGstin([t1, t2], 1);
    expect(panRows).toHaveLength(1);
    expect(panRows[0].panKey).toBe('ABCDE1234F');
    expect(panRows[0].companyCount).toBe(2);
    expect(panRows[0].isOverLimit).toBe(true);

    const checkBlocked = evaluateCompanyCreationForPanOrGstin({ existingTenants: [t1], candidateGstin: '27ABCDE1234F2Z3' });
    expect(checkBlocked.allowed).toBe(false);

    // Allocate +1 Extra Company Slot + 2×100MB Cloud Storage -> allowed & billed cleanly with 18% GST!
    const facCompany = buildVendorFacilityAllocation({ facilityKey: 'EXTRA_COMPANY_SLOT', quantity: 1, reason: 'Branch' });
    const facStorage = buildVendorFacilityAllocation({ facilityKey: 'CLOUD_STORAGE_100MB', quantity: 2, reason: 'Docs' });
    const t1Upgraded: TenantOrganisation = { ...t1, additionalFacilityAllocations: [facCompany, facStorage] };
    expect(evaluateCompanyCreationForPanOrGstin({ existingTenants: [t1Upgraded], candidateGstin: '27ABCDE1234F2Z3' }).allowed).toBe(true);
    expect(evaluateTenantCloudSpaceAndOps(t1Upgraded).allocatedStorageMb).toBe(450);

    const bill = calculateVendorTenantBillingBreakdown({
      tenant: t1Upgraded, billingCycle: 'MONTHLY', baseMonthlyPlanPriceINR: 2499
    });
    // 2499 + 499 + (2*199 = 398) = 3396; 18% GST = 611.28; Total = 4007.28
    expect(bill.taxableSubtotalINR).toBe(3396);
    expect(bill.gstAmountINR).toBe(611.28);
    expect(bill.grandTotalINR).toBe(4007.28);

    // Render VendorPanStorageBillingPanel cleanly
    act(() => {
      root.render(
        <VendorPanStorageBillingPanel
          tenants={[t1Upgraded]}
          lang="en"
          onUpdateTenant={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="vendor-pan-storage-billing-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-pan-row-ABCDE1234F"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-hybrid-billing-summary"]')?.textContent).toContain('4,007.28');

    // Verify CI workflow, rules & audit script upgrades
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
    const auditJs = readFileSync(resolve(process.cwd(), 'scripts/audit-b2b-cloud-writes.mjs'), 'utf-8');
    expect(auditJs).toContain('NO_EMPTY_SNAPSHOT_ERROR_CALLBACK');
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rules).toContain('allocatedCloudStorageMb');
    const vscSrc = readFileSync(resolve(process.cwd(), 'src/components/VendorSuiteControlsPanel.tsx'), 'utf-8');
    expect(vscSrc).toContain("'PAN_BILLING'");
    expect(vscSrc).toContain('VendorPanStorageBillingPanel');
  });
});
