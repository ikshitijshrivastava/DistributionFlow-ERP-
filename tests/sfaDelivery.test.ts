import { describe, it, expect } from 'vitest';
import {
  calculateSalesIncentive,
  enqueueOfflineOrder,
  markOfflineOrdersSynced,
  reconcileDeliveryRun
} from '../src/lib/sfaDeliveryEngine';
import { DeliveryAssignment, OfflineOrderItem, SalesTarget } from '../src/types/domain';

describe('Phase 3: SFA Incentives, Offline Queue & Delivery Reconciliation', () => {
  it('pays zero incentive below 80% target, standard at 80-99%, and 1.5x accelerator at 100%+', () => {
    const base: SalesTarget = {
      id: 't1', salespersonUid: 'u1', salespersonName: 'Rep', month: '2026-12',
      targetAmount: 100000, achievedAmount: 75000, baseIncentivePercent: 2
    };
    expect(calculateSalesIncentive(base)).toMatchObject({ tier: 'BELOW_THRESHOLD', incentiveAmount: 0 });
    expect(calculateSalesIncentive({ ...base, achievedAmount: 85000 })).toMatchObject({ tier: 'STANDARD', incentiveAmount: 1700 });
    expect(calculateSalesIncentive({ ...base, achievedAmount: 100000 })).toMatchObject({ tier: 'ACCELERATOR', incentiveAmount: 3000 });
  });

  it('deduplicates offline orders and syncs pending items accurately', () => {
    const order: OfflineOrderItem = {
      id: 'ord-1', retailerId: 'r1', retailerName: 'Mart', skuId: 's1', skuName: 'Soap',
      qty: 10, estimatedTotal: 1340, createdAt: '2026-12-08T10:00:00Z', synced: false
    };
    const q1 = enqueueOfflineOrder([], order);
    const q2 = enqueueOfflineOrder(q1, order); // duplicate
    expect(q2).toHaveLength(1);

    const { updatedQueue, syncedCount } = markOfflineOrdersSynced(q2);
    expect(syncedCount).toBe(1);
    expect(updatedQueue[0].synced).toBe(true);
  });

  it('reconciles delivery run counts and cash collections', () => {
    const run: DeliveryAssignment[] = [
      { id: 'd1', invoiceId: 'i1', invoiceNumber: 'INV-1', retailerId: 'r1', retailerName: 'A', routeName: 'R1', assignedTo: 'E1', invoiceAmount: 5000, status: 'DELIVERED', cashCollected: 5000, updatedAt: '' },
      { id: 'd2', invoiceId: 'i2', invoiceNumber: 'INV-2', retailerId: 'r2', retailerName: 'B', routeName: 'R1', assignedTo: 'E1', invoiceAmount: 3000, status: 'FAILED', cashCollected: 0, updatedAt: '' }
    ];
    const summary = reconcileDeliveryRun(run);
    expect(summary).toMatchObject({
      totalAssigned: 2,
      deliveredCount: 1,
      failedCount: 1,
      totalInvoiceValue: 8000,
      totalCashCollected: 5000
    });
  });
});
