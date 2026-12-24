import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  describeB2bSyncStatus,
  simulateSimultaneousB2bUsers,
  verifyOptimisticRecordVersion,
  type B2bCloudBannerState
} from '../src/lib/b2bConcurrencyControlEngine';
import { executeStrictB2bCloudWrite } from '../src/lib/b2bLiveCommitGuard';
import { B2bCloudSyncStatusBanner } from '../src/components/b2b/B2bCloudSyncStatusBanner';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import {
  buildSampleB2bCatalogCsv,
  clearLocalB2bCatalogStore,
  parseB2bCatalogCsv
} from '../src/lib/b2bCatalogPricingEngine';
import {
  clearLocalB2bOrdersStore,
  createAndSubmitB2bOrder
} from '../src/lib/b2bOrdersFulfilmentEngine';
import type { B2bSharedOrder } from '../src/types/domain';

describe('Phase 81 (Cloud Persistence & Concurrency): Zero Silent LIVE Fallback, Optimistic Locking & 2/5/10 Simultaneous Users', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bConnectionsStore('ALL');
    clearLocalB2bCatalogStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Blocks silent fallback on failed LIVE cloud writes and never reports success until cloud confirmation succeeds', async () => {
    const banners: B2bCloudBannerState[] = [];

    // Failed LIVE cloud write MUST return ok:false and set SYNC_FAILED!
    const failed = await executeStrictB2bCloudWrite({
      dataMode: 'LIVE',
      actionLabelEn: 'B2B Order PO-101',
      actionLabelHinglish: 'B2B ऑर्डर PO-101',
      onBannerChange: (s) => banners.push(s),
      runCloudWrite: async () => ({ ok: false, cloudConfirmed: false, error: 'Network unavailable' })
    });
    expect(failed.ok).toBe(false);
    expect(banners[0].status).toBe('PENDING_CLOUD');
    expect(banners[1].status).toBe('SYNC_FAILED');

    // Confirmed LIVE cloud write sets CLOUD_SYNCHRONISED!
    const okRes = await executeStrictB2bCloudWrite({
      dataMode: 'LIVE',
      actionLabelEn: 'B2B Order PO-101',
      actionLabelHinglish: 'B2B ऑर्डर PO-101',
      onBannerChange: (s) => banners.push(s),
      runCloudWrite: async () => ({ ok: true, cloudConfirmed: true })
    });
    expect(okRes.ok && okRes.cloudConfirmed).toBe(true);
    expect(banners[banners.length - 1].status).toBe('CLOUD_SYNCHRONISED');

    // DEMO_SANDBOX stays local-only and never invokes cloud write!
    let cloudCalledInDemo = false;
    const demoRes = await executeStrictB2bCloudWrite({
      dataMode: 'DEMO_SANDBOX',
      actionLabelEn: 'Demo Order',
      actionLabelHinglish: 'डेमो ऑर्डर',
      runCloudWrite: async () => { cloudCalledInDemo = true; return { ok: true, cloudConfirmed: true }; }
    });
    expect(demoRes.ok && !demoRes.cloudConfirmed && !cloudCalledInDemo).toBe(true);

    // Sync banner renders clear status in Hindi & Retry button on failure!
    let retried = false;
    act(() => {
      root.render(
        <B2bCloudSyncStatusBanner
          dataMode="LIVE"
          syncState={banners[1]}
          lang="hinglish"
          onRetry={() => { retried = true; }}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-cloud-sync-banner"]')?.getAttribute('data-sync-status')).toBe('SYNC_FAILED');
    act(() => { (container.querySelector('[data-testid="b2b-cloud-retry-btn"]') as HTMLButtonElement).click(); });
    expect(retried).toBe(true);
    expect(describeB2bSyncStatus('CLOUD_SYNCHRONISED', 'LIVE', 'en').tone).toBe('good');
  });

  it('2. Detects optimistic version conflicts cleanly and prevents stale overwrites', () => {
    const okCheck = verifyOptimisticRecordVersion({ currentServerVersion: 3, expectedClientVersion: 3, recordLabel: 'Order TX-1' });
    expect(okCheck.ok).toBe(true);
    expect(okCheck.nextVersion).toBe(4);

    const staleCheck = verifyOptimisticRecordVersion({ currentServerVersion: 4, expectedClientVersion: 3, recordLabel: 'Order TX-1' });
    expect(staleCheck.ok).toBe(false);
    expect(staleCheck.conflictErrorEn).toContain('Conflict detected');
    expect(staleCheck.conflictErrorHinglish).toContain('डेटा टकराव');
  });

  it('3. Stress-tests 2, 5 and 10 simultaneous users performing overlapping stock allocations, version updates, duplicate invoices & duplicate payments', () => {
    const catalog = parseB2bCatalogCsv({
      csvText: buildSampleB2bCatalogCsv(),
      distributorTenantId: 'dist-conc-81',
      distributorBusinessName: 'Concurrency Distributors',
      actorName: 'Dist Owner',
      dataMode: 'DEMO_SANDBOX'
    }).items;
    const oil = catalog[1]; // OIL-1L

    const makeOrders = (count: number): B2bSharedOrder[] => {
      const list: B2bSharedOrder[] = [];
      for (let i = 0; i < count; i++) {
        const inv = createB2bInvitation({
          direction: 'DISTRIBUTOR_TO_RETAILER',
          initiatorTenantId: 'dist-conc-81',
          initiatorBusinessName: 'Concurrency Distributors',
          createdByUid: 'd-u',
          createdByName: 'Dist Owner',
          dataMode: 'DEMO_SANDBOX',
          todayIso: '2026-12-24'
        });
        if (!inv.ok) throw new Error(inv.error);
        const acc = respondToB2bInvitation({
          invitation: inv.invitation,
          providedToken: inv.invitation.secureToken,
          responderTenantId: `ret-conc-${i + 1}`,
          responderBusinessName: `Kirana Shop ${i + 1}`,
          responderName: `Owner ${i + 1}`,
          decision: 'ACCEPT',
          nowMs: inv.invitation.expiresAtMs - 1000
        });
        if (!acc.ok) throw new Error(acc.error);
        const fin = finalizeB2bConnectionApproval({
          invitation: acc.updatedInvitation,
          approverTenantId: 'dist-conc-81',
          approverUid: 'd-u',
          approverName: 'Dist Owner',
          decision: 'APPROVE',
          initialTerms: { creditLimitINR: 200000, paymentTermsDays: 14, minOrderValueINR: 500, allowPartialFulfilment: true }
        });
        if (!fin.ok || !fin.connection) throw new Error('Connection failed');
        const ord = createAndSubmitB2bOrder({
          connection: fin.connection,
          items: [{ catalogItem: oil, qty: 10 }],
          priceLists: [],
          paymentMode: 'UPI',
          isCreditOrder: true,
          existingOrders: list,
          createdByUid: `u-r-${i + 1}`,
          createdByName: `Owner ${i + 1}`,
          orderDateIso: '2026-12-24'
        });
        if (!ord.ok) throw new Error(ord.error);
        list.push(ord.order);
      }
      return list;
    };

    for (const userCount of [2, 5, 10]) {
      const orders = makeOrders(userCount);
      const report = simulateSimultaneousB2bUsers({
        simultaneousUsers: userCount,
        orders,
        skuCode: 'OIL-1L',
        initialStockQty: 25, // Intentionally tight stock to force contention & backorders!
        distributorTenantId: 'dist-conc-81',
        distributorName: 'Concurrency Distributors',
        allowPartialFulfilment: true
      });
      expect(report.simultaneousUsers).toBe(userCount);
      expect(report.negativeStockOccurred).toBe(false);
      expect(report.totalAllocatedQty + report.finalRemainingStockQty).toBe(25);
      expect(report.versionConflictsDetected).toBe(userCount - 1);
      expect(report.duplicateInvoicesBlocked).toBe(userCount - 1);
      expect(report.duplicatePaymentsBlocked).toBe(userCount - 1);
      expect(report.allInvariantsHeld).toBe(true);
    }
  });

  it('4. Verifies hardened Phase 81 Firestore rules (invitation list guard, server expiry, optimistic version locking, card block & immutable credit notes)', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rules).toContain('allow get: if isSignedIn();');
    expect(rules).toContain('allow list: if isSaasSuperAdmin()');
    expect(rules).toContain('request.time.toMillis() <= resource.data.expiresAtMs');
    expect(rules).toContain('function validB2bOptimisticVersion()');
    expect(rules).toContain('match /b2b_credit_notes/{creditNoteId}');
  });
});
