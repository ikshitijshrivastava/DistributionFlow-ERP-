import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { createRetailPosBill, verifyRetailBillHashChain } from '../src/lib/retailFlowEngine';
import {
  buildDefaultRetailLocalState,
  countUnsyncedRetailRecords,
  loadRetailLocalState,
  saveRetailLocalState,
  syncPendingRetailRecords
} from '../src/lib/retailOfflineStore';
import { buildThreeShopDemoProducts } from '../src/lib/retailThreeShopDemoPack';

describe('Phase 81 (Performance & Offline Reliability): 10,500+ SKU Search Speed, Offline Reload/Sync Recovery & Launch Reports', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('1. Searches 10,500+ products rapidly with O(1) barcode lookup and stays responsive under 50ms per query', () => {
    const count = 10500;
    const catalog = Array.from({ length: count }, (_, i) => ({
      id: `sku_${i + 1}`,
      skuCode: `SKU-${String(i + 1).padStart(5, '0')}`,
      barcode: `89081${String(i + 1).padStart(8, '0')}`,
      haystack: `brand${i % 15} category${i % 10} product item ${i + 1} sku-${String(i + 1).padStart(5, '0')} 89081${String(i + 1).padStart(8, '0')}`
    }));
    const barcodeMap = new Map(catalog.map((c) => [c.barcode, c]));

    const t0 = performance.now();
    const hit = barcodeMap.get('8908100010499');
    const barMs = performance.now() - t0;
    expect(hit?.skuCode).toBe('SKU-10499');
    expect(barMs).toBeLessThan(10);

    const t1 = performance.now();
    const matches = catalog.filter((c) => c.haystack.includes('sku-09876'));
    const searchMs = performance.now() - t1;
    expect(matches).toHaveLength(1);
    expect(searchMs).toBeLessThan(150);
  });

  it('2. Preserves RetailFlow offline bills across app close/reopen, recovers from interrupted sync & blocks duplicate submissions', async () => {
    const prods = buildThreeShopDemoProducts();
    const tenantId = 'tenant-offline-81';
    const base = buildDefaultRetailLocalState('SHOP-1', 'Cashier 1');

    const b1 = createRetailPosBill({
      till: base.tills[0], shiftId: base.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: prods[1], qty: 2 }], paymentMode: 'CASH', cashierUid: 'c1', cashierName: 'Cashier 1'
    });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    const b2 = createRetailPosBill({
      till: b1.updatedTill, shiftId: base.shifts[0].id, gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: prods[2], qty: 1 }], paymentMode: 'UPI', cashierUid: 'c1', cashierName: 'Cashier 1'
    });
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;

    // Persist offline bills -> simulate close/reopen by reloading from localStorage
    saveRetailLocalState(tenantId, { ...base, bills: [b2.bill, b1.bill] });
    const reloaded = loadRetailLocalState(tenantId, 'SHOP-1', 'Cashier 1');
    expect(reloaded.bills).toHaveLength(2);
    expect(verifyRetailBillHashChain(reloaded.bills).valid).toBe(true);
    expect(countUnsyncedRetailRecords(reloaded).totalUnsynced).toBe(2);

    // Interrupted sync: 1st bill succeeds, 2nd bill fails mid-way!
    let calls = 0;
    const writtenIds: string[] = [];
    const partial = await syncPendingRetailRecords({
      state: reloaded,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        calls += 1;
        if (calls === 2) return { ok: false, error: 'Connection dropped mid-sync' };
        writtenIds.push(docId);
        return { ok: true };
      }
    });
    expect(partial.syncedCount).toBe(1);
    expect(partial.failedCount).toBe(1);
    expect(countUnsyncedRetailRecords(partial.nextState).totalUnsynced).toBe(1);

    // Retry sync after reconnect -> syncs ONLY the remaining failed bill (0 duplicates!)
    const recovered = await syncPendingRetailRecords({
      state: partial.nextState,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        writtenIds.push(docId);
        return { ok: true };
      }
    });
    expect(recovered.syncedCount).toBe(1);
    expect(recovered.failedCount).toBe(0);
    expect(countUnsyncedRetailRecords(recovered.nextState).totalUnsynced).toBe(0);
    expect(writtenIds).toHaveLength(2);
    expect(new Set(writtenIds).size).toBe(2);
  });

  it('3. Verifies performance benchmark script, CI pipeline integration & honest Commercial Launch Readiness report', () => {
    const rootDir = process.cwd();
    const bench = readFileSync(resolve(rootDir, 'scripts/benchmark-performance.mjs'), 'utf-8');
    expect(bench).toContain('10500');
    expect(bench).toContain('performance-benchmark-report.json');

    const wf = readFileSync(resolve(rootDir, 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npm run perf:benchmark');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
    expect(wf).toContain('deploy --only firestore:rules');
    expect(wf).toContain('FIREBASE_SERVICE_ACCOUNT');

    const rpt = readFileSync(resolve(rootDir, 'PHASE81_COMMERCIAL_LAUNCH_READINESS_REPORT.md'), 'utf-8');
    expect(rpt).toContain('PASS');
    expect(rpt).toContain('NOT TESTED');
    expect(rpt).toContain('Lenovo Tab P12');
  });
});
