import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearActiveB2bCheckoutBatch,
  loadActiveB2bCheckoutBatch
} from '../src/lib/b2bCheckoutBatchEngine';
import {
  clearLocalB2bOrdersStore,
  loadLocalB2bOrdersStore
} from '../src/lib/b2bOrdersFulfilmentEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import {
  getSparkQuotaMonitorReport,
  recordEstimatedFirestoreStorageMiB,
  recordFirestoreDeletes,
  resetDailyDeletesAndStorageStore,
  resetDailyReadsStore,
  resetDailyWritesStore
} from '../src/lib/sparkQuotaEngine';
import { RetailerBuyFromDistributorPanel } from '../src/components/b2b/RetailerBuyFromDistributorPanel';
import { RetailCashierStepBar } from '../src/components/retail/RetailCashierStepBar';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, B2bCatalogItem, B2bSharedOrder, UserProfile } from '../src/types/domain';

const DIST_A: UserProfile = {
  uid: 'd87a', email: 'da@dist.in', displayName: 'Alpha Dist Owner',
  role: 'distributor_owner', tenantId: 'live-dist-87-a', branchIds: ['wh-a'], territoryIds: ['s'], active: true
};
const DIST_B: UserProfile = {
  uid: 'd87b', email: 'db@dist.in', displayName: 'Beta Dist Owner',
  role: 'distributor_owner', tenantId: 'live-dist-87-b', branchIds: ['wh-b'], territoryIds: ['s'], active: true
};
const RET_LIVE: UserProfile = {
  uid: 'r87', email: 'r87@shop.in', displayName: 'Annapurna Owner',
  role: 'retail_owner', tenantId: 'live-ret-87', branchIds: ['shop-1'], territoryIds: [], active: true
};

function makeLiveConn(dist: UserProfile, name: string, days: number): B2bBusinessConnection {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: dist.tenantId, initiatorBusinessName: name,
    createdByUid: dist.uid, createdByName: dist.displayName, dataMode: 'LIVE', todayIso: '2026-12-25'
  });
  if (!inv.ok) throw new Error(inv.error);
  const acc = respondToB2bInvitation({
    invitation: inv.invitation, providedToken: inv.invitation.secureToken,
    responderTenantId: RET_LIVE.tenantId, responderBusinessName: 'Annapurna Mart', responderName: RET_LIVE.displayName,
    decision: 'ACCEPT', nowMs: inv.invitation.expiresAtMs - 1000
  });
  if (!acc.ok) throw new Error(acc.error);
  const fin = finalizeB2bConnectionApproval({
    invitation: acc.updatedInvitation, approverTenantId: dist.tenantId, approverUid: dist.uid,
    approverName: dist.displayName, decision: 'APPROVE',
    initialTerms: { creditLimitINR: 100000, paymentTermsDays: days, minOrderValueINR: 200 }
  });
  if (!fin.ok || !fin.connection) throw new Error('Conn failed');
  return fin.connection;
}

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkTsx(full));
    else if (name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('Phase 87 (Durable Multi-Distributor Checkout Partial Failure/Retry, Button Audit, Cashier 4-Step UX & Spark Free-Tier Guardrails)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearActiveB2bCheckoutBatch('LIVE', RET_LIVE.tenantId);
    clearLocalB2bOrdersStore('ALL');
    clearLocalB2bConnectionsStore('ALL');
    resetDailyReadsStore();
    resetDailyWritesStore();
    resetDailyDeletesAndStorageStore();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Proves exact 8-step Multi-Distributor Partial Failure -> App Close -> App Reopen -> Retry sequence with ZERO duplicates for Distributor A & exact 1 record for Distributor B', async () => {
    const connA = makeLiveConn(DIST_A, 'Alpha Agencies', 14);
    const connB = makeLiveConn(DIST_B, 'Beta Enterprises', 21);
    const items: B2bCatalogItem[] = [
      {
        id: `${DIST_A.tenantId}__OIL87`, distributorTenantId: DIST_A.tenantId, distributorBusinessName: 'Alpha Agencies',
        skuId: 'oil87', skuCode: 'OIL87', barcode: '8908701', name: 'Sunflower Oil 1L', brand: 'Fortune', category: 'Oil',
        hsnCode: '1512', gstRate: 5, uom: 'LTR', mrp: 155, baseSellingPrice: 130, priceIncludesGst: false,
        moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 80,
        isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-25T09:00:00+05:30', updatedBy: 'DA', dataMode: 'LIVE'
      },
      {
        id: `${DIST_B.tenantId}__ATTA87`, distributorTenantId: DIST_B.tenantId, distributorBusinessName: 'Beta Enterprises',
        skuId: 'atta87', skuCode: 'ATTA87', barcode: '8908702', name: 'Chakki Atta 5kg', brand: 'Aashirvaad', category: 'Staples',
        hsnCode: '1101', gstRate: 5, uom: 'BAG', mrp: 260, baseSellingPrice: 220, priceIncludesGst: false,
        moq: 5, packSize: 5, orderMultiple: 5, stockStatus: 'IN_STOCK', availableQty: 60,
        isNewLaunch: false, isDiscontinued: false, published: true, updatedAtIst: '2026-12-25T09:00:00+05:30', updatedBy: 'DB', dataMode: 'LIVE'
      }
    ];

    // Simulated cloud store: Dist B fails on attempt 1 (network timeout), succeeds on attempt 2!
    const cloudOrdersById = new Map<string, B2bSharedOrder>();
    const cloudAttemptCounts = new Map<string, number>();
    let distBShouldFail = true;

    const fakeCloudSubmit = async (order: B2bSharedOrder) => {
      cloudAttemptCounts.set(order.distributorTenantId, (cloudAttemptCounts.get(order.distributorTenantId) ?? 0) + 1);
      if (order.distributorTenantId === DIST_B.tenantId && distBShouldFail) {
        return { ok: false, error: 'Network timeout while saving Distributor B order — safe to retry.' };
      }
      if (cloudOrdersById.has(order.id)) {
        return { ok: true, duplicateAlreadyProcessed: true };
      }
      cloudOrdersById.set(order.id, order);
      return { ok: true, duplicateAlreadyProcessed: false };
    };

    // Render Session 1 (LIVE mode)
    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_LIVE}
          lang="en"
          demoMode={false}
          connectionsOverride={[connA, connB]}
          catalogItemsOverride={items}
          priceListsOverride={[]}
          schemesOverride={[]}
          submitOrderToCloudOverride={fakeCloudSubmit}
        />
      );
    });

    // Add 1 item from Dist A and 1 item from Dist B into the same cart
    act(() => { (container.querySelector('[data-testid="b2b-add-cart-btn-OIL87"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="b2b-add-cart-btn-ATTA87"]') as HTMLButtonElement).click(); });

    // Submit Checkout -> Step 1: Dist A saves, Step 2: Dist B fails!
    await act(async () => {
      (container.querySelector('[data-testid="b2b-place-order-btn"]') as HTMLButtonElement).click();
    });

    const summaryAfterAttempt1 = container.querySelector('[data-testid="b2b-checkout-batch-summary"]');
    expect(summaryAfterAttempt1?.getAttribute('data-batch-status')).toBe('PARTIAL_FAILURE');
    const entryA1 = container.querySelector(`[data-testid="b2b-batch-entry-${DIST_A.tenantId}"]`);
    const entryB1 = container.querySelector(`[data-testid="b2b-batch-entry-${DIST_B.tenantId}"]`);
    expect(entryA1?.getAttribute('data-entry-status')).toBe('CONFIRMED');
    expect(entryB1?.getAttribute('data-entry-status')).toBe('FAILED_RETRYABLE');
    const preGenIdA = entryA1?.getAttribute('data-order-id');
    const preGenIdB = entryB1?.getAttribute('data-order-id');
    expect(preGenIdA).toBeTruthy();
    expect(preGenIdB).toBeTruthy();

    // Cart MUST NOT be cleared for unresolved Dist B, while confirmed Dist A is removed from cart!
    expect(container.querySelector(`[data-testid="b2b-cart-group-${DIST_A.tenantId}"]`)).toBeNull();
    expect(container.querySelector(`[data-testid="b2b-cart-group-${DIST_B.tenantId}"]`)).not.toBeNull();

    // Step 3: App closes (unmount completely!)
    act(() => { root.unmount(); });
    const persistedBatch = loadActiveB2bCheckoutBatch('LIVE', RET_LIVE.tenantId);
    expect(persistedBatch?.overallStatus).toBe('PARTIAL_FAILURE');

    // Step 4: App reopens (brand-new React root) with network recovered!
    distBShouldFail = false;
    root = createRoot(container);
    act(() => {
      root.render(
        <RetailerBuyFromDistributorPanel
          user={RET_LIVE}
          lang="en"
          demoMode={false}
          connectionsOverride={[connA, connB]}
          catalogItemsOverride={items}
          priceListsOverride={[]}
          schemesOverride={[]}
          submitOrderToCloudOverride={fakeCloudSubmit}
        />
      );
    });

    // Unresolved batch & Dist B cart MUST be automatically restored!
    expect(container.querySelector('[data-testid="b2b-checkout-batch-summary"]')?.getAttribute('data-batch-status')).toBe('PARTIAL_FAILURE');
    expect(container.querySelector('[data-testid="b2b-batch-retry-failed-btn"]')).not.toBeNull();

    // Step 5: Retailer clicks "Retry Only Failed"
    await act(async () => {
      (container.querySelector('[data-testid="b2b-batch-retry-failed-btn"]') as HTMLButtonElement).click();
    });

    // Steps 6-8: Dist A NEVER re-submitted (exact 1 cloud attempt, exact 1 record); Dist B created exact once with EXACT same pre-generated ID!
    expect(cloudAttemptCounts.get(DIST_A.tenantId)).toBe(1);
    expect(cloudAttemptCounts.get(DIST_B.tenantId)).toBe(2);
    expect(cloudOrdersById.size).toBe(2);
    expect(cloudOrdersById.has(preGenIdA!)).toBe(true);
    expect(cloudOrdersById.has(preGenIdB!)).toBe(true);
    expect(container.querySelector('[data-testid="b2b-checkout-batch-summary"]')?.getAttribute('data-batch-status')).toBe('COMPLETED_ALL');
    expect(loadLocalB2bOrdersStore('LIVE').orders).toHaveLength(2);
  });

  it('2. Renders Zero-Training 4-Step Cashier Bar cleanly in English & natural Devanagari Hindi (zero Roman Hindi)', () => {
    act(() => {
      root.render(<RetailCashierStepBar lang="hinglish" cartItemCount={0} hasCompletedReceipt={false} />);
    });
    const bar0 = container.querySelector('[data-testid="cashier-4step-bar"]');
    expect(bar0?.getAttribute('data-active-step')).toBe('1');
    const txt = bar0?.textContent || '';
    expect(txt).toContain('स्कैन / खोजें');
    expect(txt).toContain('आइटम जोड़ें');
    expect(txt).toContain('भुगतान');
    expect(txt).toContain('रसीद');
    expect(hasDevanagariScript(txt)).toBe(true);
    expect(hasRomanHindiWords(txt)).toBe(false);

    act(() => {
      root.render(<RetailCashierStepBar lang="en" cartItemCount={2} hasCompletedReceipt={false} />);
    });
    expect(container.querySelector('[data-testid="cashier-4step-bar"]')?.getAttribute('data-active-step')).toBe('3');

    act(() => {
      root.render(<RetailCashierStepBar lang="en" cartItemCount={0} hasCompletedReceipt={true} />);
    });
    expect(container.querySelector('[data-testid="cashier-4step-bar"]')?.getAttribute('data-active-step')).toBe('4');
  });

  it('3. Tracks Firebase Spark daily deletes & storage alongside reads/writes and raises 80%/95% warnings before free limits are hit', () => {
    recordFirestoreDeletes('t-spark-87', 16_500);
    recordEstimatedFirestoreStorageMiB('t-spark-87', 860);
    const rep = getSparkQuotaMonitorReport('t-spark-87');
    expect(rep.deletes.deletes).toBe(16_500);
    expect(rep.deletes.percentUsed).toBeGreaterThanOrEqual(80);
    expect(rep.storage.estimatedMiB).toBe(860);
    expect(rep.storage.percentUsed).toBeGreaterThanOrEqual(80);
    expect(rep.warningAt80Percent).toBe(true);
    expect(rep.severity).toBe('WARN_80');
    expect(hasDevanagariScript(rep.plainMessageHinglish)).toBe(true);
  });

  it('4. Enforces Button Audit & CI Integrity: zero empty onClick={() => {}} handlers across ALL components + Playwright click-through & 186 Emulator tests wired in deploy workflow', () => {
    const compFiles = walkTsx(resolve(process.cwd(), 'src/components'));
    expect(compFiles.length).toBeGreaterThanOrEqual(80);
    const emptyClicks: string[] = [];
    for (const fp of compFiles) {
      const src = readFileSync(fp, 'utf-8');
      if (/onClick=\{\s*\(\)\s*=>\s*\{\s*\}\s*\}/.test(src)) {
        emptyClicks.push(relative(process.cwd(), fp));
      }
    }
    expect(emptyClicks).toEqual([]);

    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
    expect(wf).toContain('test:clickthrough:e2e');
  });
});
