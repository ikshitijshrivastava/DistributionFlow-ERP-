import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  checkCashierOfflineReadiness,
  OFFLINE_CASHIER_MANIFEST_URL
} from '../src/lib/offlineReadinessEngine';
import {
  applyPendingSwUpdateNow,
  canSafelyActivateSwUpdate
} from '../src/lib/swUpdateManager';
import {
  auditQueueItemToAtomicOp,
  buildDeterministicRetailAuditId,
  flushRetailAuditQueueToFirestore,
  mergeLocalAndCloudRetailAudits,
  recordAndQueueRetailAudit,
  runRetailAuditQueueSyncCycle
} from '../src/lib/retailAuditSyncEngine';
import {
  clearMemoryIdbFallbackForTests,
  getAllRetailAuditQueueItems
} from '../src/lib/retailIndexedDbStore';
import { loadRetailAuditEntries } from '../src/lib/retailHardeningEngine';
import { loadRetailShopConfig } from '../src/lib/retailFlowConfig';
import { OfflineReadyBadge } from '../src/components/OfflineReadyBadge';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { OfflineCashierManifest, OfflineReadinessReport } from '../src/types/domain';

const SAMPLE_MANIFEST: OfflineCashierManifest = {
  schema: 'RETAILFLOW_OFFLINE_MANIFEST_V62',
  appVersion: '62.0.0-offline-first-retailflow',
  buildMode: 'retailflow',
  generatedAtIst: '2026-12-21T22:00:00+05:30',
  assetCount: 4,
  totalRawBytes: 300_000,
  totalGzipBytes: 95_000,
  urls: ['/index.html', '/assets/index-abc.js', '/assets/RetailDayClosePanel-xyz.js', '/assets/searchIndex.worker-123.js'],
  assets: []
};

describe('Phase 62: Full Offline-First RetailFlow (Cashier Pre-Cache, Ready-for-Offline Badge, Offline Update Blocking, Synced Retail Audit Queue, Product Isolation & Playwright Offline E2E)', () => {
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

  it('turns Ready-for-offline indicator GREEN ONLY when 100% of cashier files are cached & blocks SW updates while offline or when till has unsynced bills', async () => {
    expect(OFFLINE_CASHIER_MANIFEST_URL).toBe('/offline-cashier-manifest.json');

    // Partial cache (3 of 4 files cached) -> PARTIAL (NOT green!)
    const partial = await checkCashierOfflineReadiness({
      manifestOverride: SAMPLE_MANIFEST,
      cacheMatchOverride: async (url) => url !== '/assets/RetailDayClosePanel-xyz.js',
      swControlledOverride: true
    });
    expect(partial.status).toBe('PARTIAL');
    expect(partial.cachedCount).toBe(3);
    expect(partial.totalCount).toBe(4);
    expect(partial.missingUrls).toEqual(['/assets/RetailDayClosePanel-xyz.js']);

    // Full cache (4 of 4 files cached) -> READY (GREEN!)
    const ready = await checkCashierOfflineReadiness({
      manifestOverride: SAMPLE_MANIFEST,
      cacheMatchOverride: async () => true,
      swControlledOverride: true
    });
    expect(ready.status).toBe('READY');
    expect(ready.missingUrls).toHaveLength(0);

    // Render OfflineReadyBadge in PARTIAL state -> shows Prepare for offline button & data-offline-ready="false"
    act(() => {
      root.render(<OfflineReadyBadge lang="hinglish" readinessOverride={partial} />);
    });
    expect(container.querySelector('[data-testid="offline-ready-badge"]')?.getAttribute('data-offline-ready')).toBe('false');
    expect(container.querySelector('[data-testid="prepare-offline-btn"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Render OfflineReadyBadge in READY state -> GREEN & hides Prepare button!
    const readyReport: OfflineReadinessReport = { ...ready };
    act(() => {
      root.render(<OfflineReadyBadge lang="en" readinessOverride={readyReport} />);
    });
    expect(container.querySelector('[data-testid="offline-ready-badge"]')?.getAttribute('data-offline-ready')).toBe('true');
    expect(container.querySelector('[data-testid="offline-ready-badge"]')?.textContent).toContain('Ready for offline');
    expect(container.querySelector('[data-testid="prepare-offline-btn"]')).toBeNull();

    // Update safety blocking: NEVER allow SW activation while offline or when a draft/unsynced bill is pending!
    expect(canSafelyActivateSwUpdate({ isOnline: false, hasOpenDraft: false, hasUnsyncedBills: false }).allowed).toBe(false);
    expect(canSafelyActivateSwUpdate({ isOnline: false }).reason).toBe('OFFLINE_BLOCKED');
    expect(canSafelyActivateSwUpdate({ isOnline: true, hasOpenDraft: true, hasUnsyncedBills: false }).reason).toBe('DRAFT_OPEN');
    expect(canSafelyActivateSwUpdate({ isOnline: true, hasOpenDraft: false, hasUnsyncedBills: true }).reason).toBe('TILL_UNSYNCED_OFFLINE_GUARD');
    expect(canSafelyActivateSwUpdate({ isOnline: true, hasOpenDraft: false, hasUnsyncedBills: false }).allowed).toBe(true);

    // applyPendingSwUpdateNow blocks safely when offline!
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const blockedRes = await applyPendingSwUpdateNow();
    expect(blockedRes.applied).toBe(false);
    expect(blockedRes.reason).toBe('OFFLINE_BLOCKED');
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('queues retail audit entries with deterministic IDs in the offline IndexedDB queue, syncs to Firestore retail_audit_logs & merges Owner cross-till entries with local offline copies', async () => {
    const tid = 'tenant-audit-62';
    const id1 = buildDeterministicRetailAuditId({ tillId: 'till-1', action: 'RETAIL_DISCOUNT', entityId: 'bill-99', eventSeq: 1 });
    const id1Dup = buildDeterministicRetailAuditId({ tillId: 'till-1', action: 'RETAIL_DISCOUNT', entityId: 'bill-99', eventSeq: 1 });
    expect(id1).toBe(id1Dup);
    expect(id1).toContain('RETAIL_DISCOUNT');

    const actions = [
      'RETAIL_DISCOUNT', 'RETAIL_VOID', 'RETAIL_RETURN', 'RETAIL_PRICE_CHANGE',
      'RETAIL_STOCK_ADJUSTMENT', 'RETAIL_TILL_OPEN', 'RETAIL_TILL_CLOSE', 'RETAIL_PIN_FAILURE', 'RETAIL_EXCEPTION'
    ] as const;

    for (let i = 0; i < actions.length; i++) {
      const res = recordAndQueueRetailAudit({
        tenantId: tid,
        outletId: 'shop-1',
        tillId: i % 2 === 0 ? 'till-1' : 'till-2',
        action: actions[i],
        entityType: 'retail_bill',
        entityId: `ent-${i}`,
        actorUid: 'own-62',
        actorName: 'Shop Owner',
        actorRole: 'retail_owner',
        reason: `Audited ${actions[i]} offline`,
        eventSeqOverride: i + 1
      });
      expect(res.ok).toBe(true);
    }

    // Local copy exists immediately for offline viewing + queued in IndexedDB!
    expect(loadRetailAuditEntries(tid)).toHaveLength(9);
    const queued = await getAllRetailAuditQueueItems(tid);
    expect(queued).toHaveLength(9);
    expect(auditQueueItemToAtomicOp(queued[0]).collection).toBe('retail_audit_logs');

    // Sync offline -> 0 attempted, 9 remain pending
    const offSync = await runRetailAuditQueueSyncCycle({
      items: queued,
      isOnline: false,
      commitAtomicBatch: async () => ({ ok: true })
    });
    expect(offSync.syncedCount).toBe(0);
    expect(offSync.remainingPendingCount).toBe(9);

    // Go online -> flush through atomic batch writer to Firestore retail_audit_logs!
    const committedDocs: string[] = [];
    const flushed = await flushRetailAuditQueueToFirestore({
      tenantId: tid,
      isOnline: true,
      commitAtomicBatch: async (ops) => {
        for (const op of ops) {
          expect(op.collection).toBe('retail_audit_logs');
          committedDocs.push(op.docId);
        }
        return { ok: true };
      }
    });
    expect(flushed.syncedCount).toBe(9);
    expect(flushed.remainingPendingCount).toBe(0);
    expect(new Set(committedDocs).size).toBe(9);

    // Owner merges another till's cloud audit entry with local offline entries cleanly (no duplicates!)
    const merged = mergeLocalAndCloudRetailAudits(tid, [
      {
        id: 'raud_till-9_RETAIL_VOID_bill-777_000001',
        tenantId: tid,
        outletId: 'shop-2',
        tillId: 'till-9',
        action: 'RETAIL_VOID',
        entityType: 'retail_credit_note',
        entityId: 'bill-777',
        actorUid: 'mgr-2',
        actorName: 'Branch 2 Manager',
        actorRole: 'retail_manager',
        reason: 'Voided duplicate bill on Till 9',
        createdAt: '2099-01-01T00:00:00+05:30'
      }
    ]);
    expect(merged).toHaveLength(10);
    expect(merged[0].tillId).toBe('till-9');
  });

  it('verifies offline precache config, raised runtime cache limits, strict product-mode isolation, Playwright offline E2E CI job & append-only retail_audit_logs rules', () => {
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('product-mode-isolation');
    expect(viteCfg).toContain('offline-cashier-manifest.json');
    expect(viteCfg).toContain('maxEntries: 500');
    expect(viteCfg).toContain('365 * 24 * 60 * 60');
    expect(viteCfg).toContain('maximumFileSizeToCacheInBytes: 5 * 1024 * 1024');

    const budgetScript = readFileSync(resolve(process.cwd(), 'scripts/report-bundle-sizes.mjs'), 'utf-8');
    expect(budgetScript).toContain('offline-cashier-manifest.json');
    expect(budgetScript).toContain('leakedCrossProductChunks');

    expect(existsSync(resolve(process.cwd(), 'scripts/test-retailflow-offline-e2e.mjs'))).toBe(true);
    const e2eSrc = readFileSync(resolve(process.cwd(), 'scripts/test-retailflow-offline-e2e.mjs'), 'utf-8');
    expect(e2eSrc).toContain('setOffline(true)');
    expect(e2eSrc).toContain('page.reload');
    expect(e2eSrc).toContain('retail-complete-bill-btn');
    expect(e2eSrc).toContain('retail-return-confirm-btn');
    expect(e2eSrc).toContain('dayclose-lock-btn');

    const deployTpl = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(deployTpl).toContain('npm run test:offline:e2e');
    expect(deployTpl).toContain('playwright install');

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /retail_audit_logs/{auditDocId}');
    expect(rulesSrc).toContain('allow update, delete: if false;');

    // Counter POS must NEVER statically import storageService/firebase-firestore (must stay 100% offline-bootable from precache!)
    const posSrc = readFileSync(resolve(process.cwd(), 'src/components/retail/RetailPosCounterPanel.tsx'), 'utf-8');
    expect(posSrc).not.toMatch(/^import\s+.*storageService/m);

    // Kirana Demo opens straight into Counter POS (wizardCompleted=true); real fresh shops still get first-run wizard!
    expect(loadRetailShopConfig('demo-kirana-annapurna').wizardCompleted).toBe(true);
    expect(loadRetailShopConfig('fresh-real-shop-tenant').wizardCompleted).toBe(false);

    // deploy.yml builds suite right before deploying distributionflow-erp (never overwritten by RetailFlow E2E!)
    expect(deployTpl.indexOf('npm run test:offline:e2e')).toBeLessThan(deployTpl.indexOf('VITE_PRODUCT_MODE=suite npm run build'));
  });
});
