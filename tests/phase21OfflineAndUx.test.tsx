import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  adjustConflictOrderQty,
  countOfflineOrderQueue,
  createReliableOfflineOrder,
  enqueueOfflineOrderIdempotent,
  getOfflineOrderIdempotencyId,
  syncOfflineOrdersWithStockCheck
} from '../src/lib/offlineOrderSyncEngine';
import { computeFirstLoginWizardProgress } from '../src/lib/setupWizardEngine';
import {
  filterSidebarGroupsForMode,
  loadSimpleModePreference,
  saveSimpleModePreference,
  SIMPLE_MODE_TABS
} from '../src/lib/simpleModeConfig';
import { FirstLoginSetupWizard } from '../src/components/FirstLoginSetupWizard';
import { SfaDeliveryPanel } from '../src/components/SfaDeliveryPanel';
import { AppTopHeader } from '../src/components/AppTopHeader';
import { DEFAULT_DEMO_COMPANY_SETTINGS, createCleanCompanySettings } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_DELIVERIES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS,
  DEMO_TARGETS,
  DEMO_VISITS
} from '../src/data/demoData';
import { AppTabId } from '../src/lib/helpIndex';
import { InventoryBatch, UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-p21-offline',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 21: Reliable Offline Orders (Idempotency, Stock Conflict Needs Attention), First-Login Wizard & Simple Mode Toggle', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('assigns unique idempotency IDs to offline orders, prevents duplicate submissions, re-checks stock at sync time, and flags conflicts cleanly', () => {
    const sameMs = '2026-12-15T10:00:00.000Z';
    const o1 = createReliableOfflineOrder({
      retailer: DEMO_RETAILERS[0],
      sku: DEMO_PRODUCTS[0],
      qty: 20,
      warehouseId: 'br-blr-01',
      userUid: 'rep-1',
      createdAt: sameMs
    });
    const o2 = createReliableOfflineOrder({
      retailer: DEMO_RETAILERS[1],
      sku: DEMO_PRODUCTS[0],
      qty: 20,
      warehouseId: 'br-blr-01',
      userUid: 'rep-1',
      createdAt: sameMs
    });

    expect(getOfflineOrderIdempotencyId(o1)).not.toBe(getOfflineOrderIdempotencyId(o2));

    // Enqueue with strict idempotency deduplication
    const q1 = enqueueOfflineOrderIdempotent([], o1);
    expect(q1.added).toBe(true);
    const dupAttempt = enqueueOfflineOrderIdempotent(q1.queue, { ...o1, id: 'different-local-id' });
    expect(dupAttempt.added).toBe(false);
    expect(dupAttempt.queue).toHaveLength(1);

    const q2 = enqueueOfflineOrderIdempotent(q1.queue, o2);
    expect(q2.queue).toHaveLength(2);

    // Live stock has ONLY 30 units of sku-01 -> o1 (20) syncs, o2 (20) conflicts with 10 available!
    const liveBatches: InventoryBatch[] = [
      { ...DEMO_BATCHES[0], id: 'bat-live-1', skuId: 'sku-01', warehouseId: 'br-blr-01', qtyAvailable: 30, expiryDate: '2028-01-01' }
    ];

    const firstSync = syncOfflineOrdersWithStockCheck({
      queue: q2.queue,
      batches: liveBatches,
      products: DEMO_PRODUCTS,
      retailers: DEMO_RETAILERS,
      existingSalesOrders: [],
      defaultWarehouseId: 'br-blr-01',
      actorName: 'Rep 1',
      referenceDate: '2026-12-15'
    });

    expect(firstSync.syncedCount).toBe(1);
    expect(firstSync.conflictCount).toBe(1);
    expect(firstSync.createdSalesOrders).toHaveLength(1);
    expect(firstSync.createdSalesOrders[0].idempotencyId).toBe(o1.idempotencyId);

    const conflictItem = firstSync.updatedQueue.find((i) => i.syncStatus === 'CONFLICT');
    expect(conflictItem).toBeDefined();
    expect(conflictItem?.availableQtyAtSync).toBe(10);
    expect(conflictItem?.conflictReason).toContain('Insufficient stock at sync time');

    // Re-running sync with the already-created SalesOrder MUST NOT create a duplicate SalesOrder!
    const reSync = syncOfflineOrdersWithStockCheck({
      queue: q2.queue, // Even if stale un-synced queue were replayed!
      batches: liveBatches,
      products: DEMO_PRODUCTS,
      retailers: DEMO_RETAILERS,
      existingSalesOrders: firstSync.createdSalesOrders,
      defaultWarehouseId: 'br-blr-01',
      actorName: 'Rep 1',
      referenceDate: '2026-12-15'
    });
    expect(reSync.skippedDuplicateCount).toBe(1);
    expect(reSync.createdSalesOrders.some((so) => so.idempotencyId === o1.idempotencyId)).toBe(false);

    // Adjusting conflicted order down to available 10 units and syncing resolves the conflict cleanly!
    const adjustedQueue = adjustConflictOrderQty(
      firstSync.updatedQueue,
      conflictItem!.id,
      10,
      DEMO_PRODUCTS[0].sellingPrice
    );
    const afterAdjustSync = syncOfflineOrdersWithStockCheck({
      queue: adjustedQueue,
      batches: [{ ...liveBatches[0], qtyAvailable: 10 }],
      products: DEMO_PRODUCTS,
      retailers: DEMO_RETAILERS,
      existingSalesOrders: firstSync.createdSalesOrders,
      defaultWarehouseId: 'br-blr-01',
      actorName: 'Rep 1',
      referenceDate: '2026-12-15'
    });
    expect(afterAdjustSync.syncedCount).toBe(1);
    expect(afterAdjustSync.conflictCount).toBe(0);
    expect(countOfflineOrderQueue(afterAdjustSync.updatedQueue)).toMatchObject({
      pendingCount: 0,
      conflictCount: 0,
      syncedCount: 2
    });
  });

  it('removes visible Simulate Offline button from SFA, displays Needs Attention conflicts, and shows Online/Offline + pending badge in AppTopHeader', () => {
    const conflictOrder = {
      ...createReliableOfflineOrder({
        retailer: DEMO_RETAILERS[0],
        sku: DEMO_PRODUCTS[0],
        qty: 50,
        warehouseId: 'br-blr-01',
        userUid: 'rep-1'
      }),
      syncStatus: 'CONFLICT' as const,
      availableQtyAtSync: 12,
      conflictReason: 'Insufficient stock at sync time: ordered 50, only 12 non-expired unit(s) available.'
    };

    act(() => {
      root.render(
        <SfaDeliveryPanel
          mode="sfa"
          user={makeUser('sales_rep')}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          sellerBranchId="br-blr-01"
          isOnline={true}
          hiddenTestOfflineUnlocked={false}
          offlineQueue={[conflictOrder]}
          visits={DEMO_VISITS}
          setVisits={() => {}}
          targets={DEMO_TARGETS}
          deliveries={DEMO_DELIVERIES}
          setDeliveries={() => {}}
          onAudit={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).not.toContain('Simulate Offline Mode');
    expect(container.textContent).not.toContain('QA Test: Force Offline');
    expect(container.querySelector('[data-testid="offline-needs-attention-list"]')?.textContent).toContain('Needs Attention');
    expect(container.textContent).toContain('Adjust to 12 & Retry');

    // AppTopHeader shows Online/Offline badge + pending count + needs attention pill
    const reads = { date: '2026-12-15', reads: 120, limit: 50000, percentUsed: 0.2, status: 'SAFE' as const };
    act(() => {
      root.render(
        <AppTopHeader
          user={makeUser('distributor_owner')}
          lang="en"
          activeCompanyTitle="Sharma Distributors"
          stateCode="29"
          demoMode={false}
          demoVendorMode={false}
          vendorOriginSession={false}
          isSuperAdmin={false}
          isOnline={false}
          syncStatus="OFFLINE_QUEUED"
          dailyReads={reads}
          pendingCount={3}
          offlineConflictCount={1}
          hiddenTestOfflineUnlocked={false}
          alertsCount={0}
          profileMenuOpen={false}
          setProfileMenuOpen={() => {}}
          onOpenMobileMenu={() => {}}
          onOpenGlobalSearch={() => {}}
          onOpenAlerts={() => {}}
          onReturnToVendor={() => {}}
          onSwitchDemoRole={() => {}}
          onChangeLang={() => {}}
          onOpenHelp={() => {}}
          onRequestLogout={() => {}}
        />
      );
    });

    expect(container.querySelector('[data-testid="network-status-badge"]')?.textContent).toContain('Offline');
    expect(container.querySelector('[data-testid="pending-items-badge"]')?.textContent).toContain('3 pending');
    expect(container.querySelector('[data-testid="header-needs-attention-badge"]')?.textContent).toContain('1 needs attention');
    expect(container.querySelector('[data-testid="hidden-test-offline-toggle"]')).toBeNull();
  });

  it('tracks all 5 First-Login Setup Wizard progress ticks (Company & GSTIN, Warehouse, Products CSV, Retailer, First Invoice)', () => {
    const emptyProgress = computeFirstLoginWizardProgress({
      companySettings: createCleanCompanySettings('New Agency', 'owner@new.in'),
      branches: [],
      products: [],
      retailers: [],
      invoices: []
    });
    expect(emptyProgress.totalCount).toBe(5);
    expect(emptyProgress.completedCount).toBe(0);
    expect(emptyProgress.percentComplete).toBe(0);
    expect(emptyProgress.nextStep?.id).toBe('company_gstin');

    const fullProgress = computeFirstLoginWizardProgress({
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      branches: DEMO_BRANCHES,
      products: DEMO_PRODUCTS,
      retailers: DEMO_RETAILERS,
      invoices: DEMO_INVOICES
    });
    expect(fullProgress.completedCount).toBe(5);
    expect(fullProgress.percentComplete).toBe(100);
    expect(fullProgress.isComplete).toBe(true);

    let clickedStep = '';
    act(() => {
      root.render(
        <FirstLoginSetupWizard
          isOpen={true}
          companyName="New Agency"
          progress={emptyProgress}
          onActionStep={(id) => { clickedStep = id; }}
          onClose={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Company & GSTIN');
    expect(container.textContent).toContain('First Warehouse');
    expect(container.textContent).toContain('First Products (CSV Import)');
    expect(container.textContent).toContain('First Retailer');
    expect(container.textContent).toContain('First GST Invoice');

    const csvBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Import Products CSV')
    );
    expect(csvBtn).toBeDefined();
    act(() => {
      csvBtn?.click();
    });
    expect(clickedStep).toBe('first_products');
  });

  it('enforces Simple Mode showing ONLY Dashboard, Billing, Stock, Collections & Reports with persistent Advanced Mode toggle', () => {
    expect(SIMPLE_MODE_TABS).toEqual(['dashboard', 'billing', 'inventory', 'collections', 'analytics']);
    expect(loadSimpleModePreference()).toBe(true);
    saveSimpleModePreference(false);
    expect(loadSimpleModePreference()).toBe(false);
    saveSimpleModePreference(true);
    expect(loadSimpleModePreference()).toBe(true);

    const sampleGroups: Array<{ title: string; items: Array<[AppTabId, string, string]> }> = [
      {
        title: 'Sales',
        items: [
          ['dashboard', 'Dashboard', 'ic'],
          ['orders', 'B2B Orders', 'ic'],
          ['billing', 'GST Billing & Returns', 'ic'],
          ['collections', 'Collections & Ageing', 'ic']
        ]
      },
      {
        title: 'Inventory',
        items: [
          ['inventory', 'FEFO Stock', 'ic'],
          ['procurement', 'Purchase & GRN', 'ic'],
          ['masters', 'Masters', 'ic']
        ]
      },
      {
        title: 'Finance',
        items: [
          ['analytics', 'BI & Reports', 'ic'],
          ['accounting', 'Double-Entry Books', 'ic'],
          ['settings', 'Company & GST', 'ic']
        ]
      }
    ];

    const simpleRes = filterSidebarGroupsForMode(sampleGroups, true, 'distributor_owner', false);
    expect(simpleRes.canToggleSimpleMode).toBe(true);
    expect(simpleRes.displayedGroups).toHaveLength(1);
    expect(simpleRes.displayedGroups[0].items.map((x) => x[0])).toEqual([
      'dashboard', 'billing', 'inventory', 'collections', 'analytics'
    ]);
    expect(simpleRes.displayedGroups[0].items.map((x) => x[1])).toEqual([
      'Dashboard', 'Billing', 'Stock', 'Collections', 'Reports'
    ]);
    expect(simpleRes.advancedHiddenCount).toBe(5);

    const advRes = filterSidebarGroupsForMode(sampleGroups, false, 'distributor_owner', false);
    expect(advRes.displayedGroups).toHaveLength(3);
    expect(advRes.displayedGroups.flatMap((g) => g.items)).toHaveLength(10);

    // Ensure Simulate Offline Mode text is completely absent from SfaDeliveryPanel source
    const sfaSrc = readFileSync(resolve(process.cwd(), 'src/components/SfaDeliveryPanel.tsx'), 'utf-8');
    expect(sfaSrc).not.toContain('Simulate Offline Mode');
  });
});
