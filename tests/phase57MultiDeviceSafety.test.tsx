import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  canRoleRegisterTill,
  deactivateTillSafely,
  registerNewTabletTill,
  suggestNextUniqueSeriesPrefix,
  verifyDeviceAuthorizedForTill
} from '../src/lib/retailTillRegistryEngine';
import {
  clearMemoryIdbFallbackForTests,
  exportRetailIdbBackupJson,
  getAllAtomicSyncBundles,
  getAllRetailBillsFromIdb,
  getCachedRetailSummary,
  loadRetailIdbMetadata,
  migrateLegacyLocalStorageToIdb,
  putAtomicSyncBundle,
  requestPersistentRetailStorage,
  rollbackIdbMigrationToLocalStorage
} from '../src/lib/retailIndexedDbStore';
import {
  acceptOfflineBillAgainstDayCloseLocks,
  buildAtomicBillSyncBundle,
  buildShiftCloseCheckpoint,
  bundleToAtomicWrites,
  computeBackoffDelayMs,
  orderSyncQueueDeterministic,
  reconcileSyncedBundlesTotals,
  recoverInterruptedSyncOnBoot,
  runRetailAtomicSyncCycle
} from '../src/lib/retailAtomicSyncEngine';
import {
  checkOptimisticVersionConflict,
  prepareVersionedRecordUpdate
} from '../src/lib/optimisticConcurrency';
import { createRetailPosBill } from '../src/lib/retailFlowEngine';
import { OptimisticConflictBanner } from '../src/components/retail/OptimisticConflictBanner';
import { RetailTillRegistrationPanel } from '../src/components/retail/RetailTillRegistrationPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  BranchWarehouse,
  ProductSKU,
  RetailAtomicSyncBundle,
  RetailTill,
  UserProfile
} from '../src/types/domain';

function makeProduct(): ProductSKU {
  return {
    id: 'sku-soap-57',
    skuCode: 'SOAP-57',
    barcode: '890570',
    name: 'Glow Soap 100g',
    brand: 'Glow',
    category: 'Personal Care',
    principalId: 'pr-1',
    hsnCode: '3401',
    gstRate: 18,
    cessRate: 0,
    uom: 'PCS',
    mrp: 50,
    purchasePrice: 30,
    sellingPrice: 50,
    reorderLevel: 20,
    active: true,
    version: 1,
    channels: ['retail']
  };
}

function makeOwner(): UserProfile {
  return {
    uid: 'own-57',
    email: 'owner57@shop.in',
    displayName: 'Shop Owner 57',
    role: 'retail_owner',
    tenantId: 'tenant-57',
    branchIds: ['shop-main-01'],
    territoryIds: ['*'],
    active: true
  };
}

function makeOutlets(): BranchWarehouse[] {
  return [
    { id: 'shop-main-01', name: 'Main Kirana Shop', code: 'SH-01', type: 'shop', city: 'Bengaluru', stateCode: '29', active: true }
  ];
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));
}

describe('Phase 57: Multi-Device Safety (Till Registry, IndexedDB + Migration/Rollback, Atomic Sync Batches of 20, Checkpoints, Optimistic Locking & Closed-Day Roll-Forward)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearMemoryIdbFallbackForTests();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('enforces Owner/Manager-only till registration, never-reused bill series, unregistered-device billing block & blocks two devices from sharing a till', () => {
    expect(canRoleRegisterTill('retail_owner')).toBe(true);
    expect(canRoleRegisterTill('retail_manager')).toBe(true);
    expect(canRoleRegisterTill('retail_cashier')).toBe(false);
    expect(canRoleRegisterTill('retail_delivery_boy')).toBe(false);

    // Cashier blocked from registering
    const cashierTry = registerNewTabletTill({
      actorUid: 'c1', actorName: 'Cashier', actorRole: 'retail_cashier',
      outletId: 'shop-1', tillName: 'Counter 1', deviceFingerprint: 'DEV-TAB-01', existingTills: []
    });
    expect(cashierTry.ok).toBe(false);

    // Owner registers Tablet 1 (auto-gets RF-T1)
    const t1Res = registerNewTabletTill({
      actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner',
      outletId: 'shop-1', tillName: 'Counter Till 1', deviceFingerprint: 'DEV-TAB-01', existingTills: []
    });
    expect(t1Res.ok).toBe(true);
    if (!t1Res.ok) return;
    expect(t1Res.till.seriesPrefix).toBe('RF-T1');

    // Manager registers Tablet 2 (auto-gets RF-T2); attempting to reuse RF-T1 is BLOCKED!
    const reuseTry = registerNewTabletTill({
      actorUid: 'm1', actorName: 'Mgr', actorRole: 'retail_manager',
      outletId: 'shop-1', tillName: 'Counter Till 2', deviceFingerprint: 'DEV-TAB-02',
      requestedSeriesPrefix: 'RF-T1', existingTills: [t1Res.till], claimedSeriesPrefixes: ['RF-T1']
    });
    expect(reuseTry.ok).toBe(false);

    const t2Res = registerNewTabletTill({
      actorUid: 'm1', actorName: 'Mgr', actorRole: 'retail_manager',
      outletId: 'shop-1', tillName: 'Counter Till 2', deviceFingerprint: 'DEV-TAB-02',
      existingTills: [t1Res.till], claimedSeriesPrefixes: ['RF-T1']
    });
    expect(t2Res.ok).toBe(true);
    if (!t2Res.ok) return;
    expect(t2Res.till.seriesPrefix).toBe('RF-T2');
    expect(suggestNextUniqueSeriesPrefix([t1Res.till, t2Res.till], ['RF-T1', 'RF-T2'])).toBe('RF-T3');

    // Even after deactivating Till 1, RF-T1 stays retired and CANNOT be reused!
    const dec = deactivateTillSafely([t1Res.till, t2Res.till], t1Res.till.id, 'retail_owner');
    expect(dec.ok).toBe(true);
    if (dec.ok) {
      const retiredReuse = registerNewTabletTill({
        actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner',
        outletId: 'shop-1', tillName: 'Counter Till 3', deviceFingerprint: 'DEV-TAB-03',
        requestedSeriesPrefix: 'RF-T1', existingTills: dec.tills, claimedSeriesPrefixes: ['RF-T1', 'RF-T2']
      });
      expect(retiredReuse.ok).toBe(false);
    }

    // Device authorization checks:
    // 1. Registered Device 2 on Till 2 -> ALLOWED!
    expect(verifyDeviceAuthorizedForTill({ tills: [t1Res.till, t2Res.till], requestedTillId: t2Res.till.id, currentDeviceFingerprint: 'DEV-TAB-02' }).ok).toBe(true);
    // 2. Device 2 trying to use Device 1's Till 1 -> BLOCKED (TILL_OWNED_BY_ANOTHER_DEVICE)!
    const hijack = verifyDeviceAuthorizedForTill({ tills: [t1Res.till, t2Res.till], requestedTillId: t1Res.till.id, currentDeviceFingerprint: 'DEV-TAB-02' });
    expect(hijack.ok).toBe(false);
    if (!hijack.ok) expect(hijack.code).toBe('TILL_OWNED_BY_ANOTHER_DEVICE');
    // 3. Unregistered Device 99 -> BLOCKED (UNREGISTERED_DEVICE)!
    const unreg = verifyDeviceAuthorizedForTill({ tills: [t1Res.till, t2Res.till], currentDeviceFingerprint: 'DEV-UNKNOWN-99' });
    expect(unreg.ok).toBe(false);
    if (!unreg.ok) expect(unreg.code).toBe('UNREGISTERED_DEVICE');
  });

  it('migrates legacy localStorage safely to IndexedDB (1 record per bill + rollback snapshot), maintains fast in-memory summary, checks storage health & exports 1-tap JSON backup', async () => {
    const tenantId = 'tenant-idb-57';
    const sku = makeProduct();
    const tillReg = registerNewTabletTill({
      actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner',
      outletId: 'shop-1', tillName: 'Till 1', deviceFingerprint: 'DEV-IDB-1', existingTills: []
    });
    expect(tillReg.ok).toBe(true);
    if (!tillReg.ok) return;
    const billRes = createRetailPosBill({
      till: tillReg.till, shiftId: 'sh-1', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku, qty: 2 }], paymentMode: 'CASH', cashierUid: 'o1', cashierName: 'Owner', billDateIso: '2026-12-20'
    });
    expect(billRes.ok).toBe(true);
    if (!billRes.ok) return;

    // Seed legacy localStorage store
    window.localStorage.setItem(
      `distflow_retail_pos_store_v52_${tenantId}`,
      JSON.stringify({ tills: [billRes.updatedTill], activeTillId: billRes.updatedTill.id, bills: [billRes.bill] })
    );

    // 1. Safe migration creates rollback snapshot & writes 1 record per bill
    const mig = await migrateLegacyLocalStorageToIdb(tenantId);
    expect(mig.migrated).toBe(true);
    expect(mig.migratedBillsCount).toBe(1);
    expect(mig.rollbackKey).toBeDefined();

    const billsInIdb = await getAllRetailBillsFromIdb(tenantId);
    expect(billsInIdb).toHaveLength(1);
    expect(billsInIdb[0].billNumber).toBe(billRes.bill.billNumber);

    const meta = await loadRetailIdbMetadata(tenantId);
    expect(meta?.migratedFromLocalStorageAt).toBeDefined();
    expect(getCachedRetailSummary(tenantId)?.totalBillsCount).toBe(1);

    // 2. Rollback restores exact pre-migration localStorage snapshot!
    window.localStorage.removeItem(`distflow_retail_pos_store_v52_${tenantId}`);
    expect(rollbackIdbMigrationToLocalStorage(tenantId).ok).toBe(true);
    expect(window.localStorage.getItem(`distflow_retail_pos_store_v52_${tenantId}`)).toContain(billRes.bill.billNumber);

    // 3. Storage persistence & size warning thresholds
    const healthOk = await requestPersistentRetailStorage(25);
    expect(healthOk.warningLevel).toBe('OK');
    const healthWarn = await requestPersistentRetailStorage(6000);
    expect(healthWarn.warningLevel).toBe('WARN');

    // 4. One-tap JSON backup export includes version footer & bills
    const backup = await exportRetailIdbBackupJson(tenantId);
    expect(backup.billCount).toBe(1);
    expect(backup.jsonText).toContain('RETAILFLOW_IDB_BACKUP_V57');
    expect(backup.jsonText).toContain(billRes.bill.billNumber);
  });

  it('builds atomic sync bundles (bill + 1 stock doc + 1 journal + checkpoint every 10 bills & shift close), orders batches of 20, handles backoff, survives mid-sync crash, rolls closed-day bills forward & detects optimistic version conflicts', async () => {
    const sku = makeProduct();
    const skuMap = new Map([[sku.id, sku]]);
    const reg = registerNewTabletTill({
      actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner',
      outletId: 'shop-1', tillName: 'Till 1', deviceFingerprint: 'DEV-SYNC-1', existingTills: []
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    // Generate 25 bills (bill 10 & bill 20 carry checkpoints; bill 1..5 dated on closed day 2026-12-19 roll to 2026-12-20!)
    let curTill: RetailTill = reg.till;
    const bundles: RetailAtomicSyncBundle[] = [];
    for (let i = 1; i <= 25; i++) {
      const bRes = createRetailPosBill({
        till: curTill, shiftId: 'sh-1', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
        items: [{ sku, qty: 2 }], paymentMode: 'CASH', cashierUid: 'o1', cashierName: 'Owner',
        billDateIso: i <= 5 ? '2026-12-19' : '2026-12-20'
      });
      expect(bRes.ok).toBe(true);
      if (!bRes.ok) return;
      curTill = bRes.updatedTill;
      bundles.push(
        buildAtomicBillSyncBundle({
          bill: bRes.bill, till: curTill, billSeq: i, productsById: skuMap,
          lockedDayCloseDates: ['2026-12-19']
        })
      );
    }

    // Checkpoints emitted ONLY at seq 10 & 20 (NOT on seq 1..9 or 11..19 — avoids hot docs!)
    expect(bundles.filter((b) => Boolean(b.checkpointDoc)).map((b) => b.billSeq)).toEqual([10, 20]);
    expect(bundleToAtomicWrites(bundles[0])).toHaveLength(3);  // bill + 1 stock doc + 1 journal
    expect(bundleToAtomicWrites(bundles[9])).toHaveLength(4);  // + per-till checkpoint at #10

    // Shift-close checkpoint builder
    const scCp = buildShiftCloseCheckpoint({ till: curTill, lastBillNumber: bundles[24].bill.billNumber, totalBillsSynced: 25, totalSalesSyncedINR: 2500, updatedBy: 'Owner' });
    expect(scCp.reason).toBe('SHIFT_CLOSE');

    // Closed-day bills 1..5 rolled cleanly into 2026-12-20 with CLOSED_DAY_LATE_BILL exception!
    expect(bundles[0].bill.billDate).toBe('2026-12-20');
    expect(bundles[0].bill.originalOfflineBillDate).toBe('2026-12-19');
    expect(bundles[0].bill.rolledFromClosedDay).toBe(true);
    expect(bundles[0].bill.exceptionOverride?.type).toBe('CLOSED_DAY_LATE_BILL');

    // Direct helper check for multi-day closed lock
    const lateCheck = acceptOfflineBillAgainstDayCloseLocks({
      bill: { ...bundles[6].bill, billDate: '2026-12-18' },
      lockedDayCloseDates: ['2026-12-18', '2026-12-19']
    });
    expect(lateCheck.rolledToNextOpenDay).toBe(true);
    expect(lateCheck.acceptedDate).toBe('2026-12-20');

    // Survive app crash mid-sync: bundle stuck in SYNCING recovers to LOCAL_ONLY on boot!
    const crashed = bundles.map((b, idx) => (idx === 0 ? { ...b, status: 'SYNCING' as const } : b));
    const { recoveredBundles, recoveredCount } = recoverInterruptedSyncOnBoot(crashed);
    expect(recoveredCount).toBe(1);
    expect(recoveredBundles[0].status).toBe('LOCAL_ONLY');

    // First sync cycle runs strictly in batches of 20 (leaving 5 pending); simulate failure on seq 3 -> backoff!
    expect(computeBackoffDelayMs(1)).toBe(2000);
    expect(computeBackoffDelayMs(3)).toBe(8000);

    let failOnce = true;
    const cycle1 = await runRetailAtomicSyncCycle({
      bundles: orderSyncQueueDeterministic(recoveredBundles),
      isOnline: true,
      batchSize: 20,
      nowMs: 1_000_000,
      commitAtomicBatch: async (_ops, b) => {
        if (b.billSeq === 3 && failOnce) { failOnce = false; return { ok: false, error: 'Simulated 4G timeout' }; }
        return { ok: true };
      },
      onBundleStateChange: (u) => putAtomicSyncBundle('t-sync-57', u)
    });
    // Strict per-till ordering: seq 1 & 2 sync, seq 3 fails and pauses seq 4..25 on this till so checkpoints stay monotonic!
    expect(cycle1.attemptedCount).toBe(3);
    expect(cycle1.syncedCount).toBe(2);
    expect(cycle1.failedCount).toBe(1);
    expect(cycle1.remainingPendingCount).toBe(23);

    // Retry Now runs strictly in batches of 20 (seq 3..22), leaving 3 pending!
    const cycle2 = await runRetailAtomicSyncCycle({
      bundles: cycle1.updatedBundles,
      isOnline: true,
      forceRetryNow: true,
      commitAtomicBatch: async () => ({ ok: true }),
      onBundleStateChange: (u) => putAtomicSyncBundle('t-sync-57', u)
    });
    expect(cycle2.attemptedCount).toBe(20);
    expect(cycle2.syncedCount).toBe(20);
    expect(cycle2.remainingPendingCount).toBe(3);

    // Final cycle clears the remaining 3 bills (seq 23..25)!
    const cycle3 = await runRetailAtomicSyncCycle({
      bundles: cycle2.updatedBundles,
      isOnline: true,
      forceRetryNow: true,
      commitAtomicBatch: async () => ({ ok: true }),
      onBundleStateChange: (u) => putAtomicSyncBundle('t-sync-57', u)
    });
    expect(cycle3.syncedCount).toBe(3);
    expect(cycle3.remainingPendingCount).toBe(0);

    const recon = reconcileSyncedBundlesTotals(cycle3.updatedBundles);
    expect(recon.totalBills).toBe(25);
    expect(recon.uniqueBillNumbers).toBe(25);
    expect(recon.grandTotalSalesINR).toBe(2500);
    expect(recon.totalJournalDebitINR).toBe(2500);
    expect(recon.totalJournalCreditINR).toBe(2500);
    expect(recon.totalStockUnitsDeducted).toBe(50);
    expect(recon.rolledClosedDayBillsCount).toBe(5);
    expect((await getAllAtomicSyncBundles('t-sync-57')).length).toBe(25);

    // Optimistic version conflict detection on ProductSKU!
    const prep = prepareVersionedRecordUpdate(sku, { sellingPrice: 48 });
    expect(prep.expectedVersion).toBe(1);
    expect(prep.nextVersion).toBe(2);
    const conflictCheck = checkOptimisticVersionConflict({
      entityType: 'PRODUCT',
      entityLabel: sku.name,
      expectedVersion: 1,
      serverRecord: { ...sku, sellingPrice: 49, version: 2 },
      localDraft: { sellingPrice: 48 }
    });
    expect(conflictCheck.hasConflict).toBe(true);
  });

  it('renders RetailTillRegistrationPanel & OptimisticConflictBanner cleanly at 375/390/768px in Devanagari Hinglish & verifies firestore.rules guards', async () => {
    const owner = makeOwner();
    const outlets = makeOutlets();
    const sku = makeProduct();
    const sampleConflict = checkOptimisticVersionConflict({
      entityType: 'PRODUCT',
      entityLabel: sku.name,
      expectedVersion: 1,
      serverRecord: { ...sku, version: 2 },
      localDraft: { sellingPrice: 48 }
    });
    expect(sampleConflict.hasConflict).toBe(true);
    if (!sampleConflict.hasConflict) return;

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      await act(async () => {
        root.render(
          <div>
            <RetailTillRegistrationPanel user={owner} lang="hinglish" outletId={outlets[0].id} outlets={outlets} onNotify={() => {}} />
            <OptimisticConflictBanner conflict={sampleConflict.conflict} lang="hinglish" onReloadLatest={() => {}} onOverwriteWithMine={() => {}} />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="retail-till-registration-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="optimistic-version-conflict-banner"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('function validOptimisticVersion(oldData, newData)');
    expect(rulesSrc).toContain('match /retail_series_registry/{seriesPrefix}');
    expect(rulesSrc).toContain('match /retail_stock_batches/{batchDocId}');
    expect(rulesSrc).toContain('match /retail_journals/{journalDocId}');
    expect(rulesSrc).toContain('match /retail_till_checkpoints/{tillId}');
    expect(rulesSrc).toContain("'CLOSED_DAY_LATE_BILL'");
  });
});
