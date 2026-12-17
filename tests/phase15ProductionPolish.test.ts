import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  aggregateSalesQtyBySku,
  buildBatchesFromGrn,
  buildFieldCollectionReceipt,
  canDirectlyReconcileCollections,
  countFreshActiveSessions,
  filterExpensesByDateRange,
  filterInvoicesByDateRange,
  reconcilePendingFieldReceipt,
  restockCancelledInvoiceBatches,
  validateGrnBatchEntries
} from '../src/lib/grnAndFieldReconciliationEngine';
import {
  DEMO_BATCHES,
  DEMO_EXPENSES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { ActiveScreenSession, GSTInvoice, UserProfile } from '../src/types/domain';

function makeUser(role: UserProfile['role']): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-test',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 15: Production Polish — Cancellation Restock, Live BI, 2-Step Field Collections, GRN Batches & Cross-Device Sessions', () => {
  it('restocks billed + free SKU quantities into FEFO batches and logs SALES_RETURN_IN movements on invoice cancellation', () => {
    const inv: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-can-1',
      invoiceNumber: 'INV/26-27/099',
      lines: [
        {
          skuId: 'sku-01', skuName: 'FreshGlow Soap', hsnCode: '34011190',
          qty: 10, freeQty: 1, unitPrice: 134, discountPercent: 0, discountAmount: 0,
          taxableValue: 1340, gstRate: 18, cessRate: 0, cgstAmount: 120.6, sgstAmount: 120.6,
          igstAmount: 0, cessAmount: 0, lineTotal: 1581.2
        }
      ]
    };

    const res = restockCancelledInvoiceBatches(DEMO_BATCHES, inv, 'br-blr-01', 'Accountant', 'Wrong GSTIN');
    expect(res.totalUnitsRestocked).toBe(11);
    expect(res.changedBatches).toHaveLength(1);
    expect(res.movements).toHaveLength(1);
    expect(res.movements[0]).toMatchObject({ type: 'SALES_RETURN_IN', quantityDelta: 11, skuId: 'sku-01' });

    // Latest-expiring batch for sku-01 in br-blr-01 is bat-02 (qty 120 -> 131)
    expect(res.updatedBatches.find((b) => b.id === 'bat-02')?.qtyAvailable).toBe(131);
  });

  it('routes sales_rep / delivery_exec collections to PENDING_RECONCILIATION and reconciles cleanly via Accountant', () => {
    expect(canDirectlyReconcileCollections(makeUser('sales_rep'))).toBe(false);
    expect(canDirectlyReconcileCollections(makeUser('delivery_exec'))).toBe(false);
    expect(canDirectlyReconcileCollections(makeUser('accountant'))).toBe(true);
    expect(canDirectlyReconcileCollections(makeUser('distributor_owner'))).toBe(true);

    const pending = buildFieldCollectionReceipt({
      receiptNumber: 'RCPT/26-27/050',
      retailerId: DEMO_RETAILERS[0].id,
      amount: 5000,
      mode: 'UPI',
      referenceNo: 'UPI-FIELD-50',
      collectedBy: 'Field Rep',
      directReconcile: false,
      date: '2026-12-10'
    });
    expect(pending.reconciliationStatus).toBe('PENDING_RECONCILIATION');

    const { reconciledReceipt, updatedInvoices, updatedRetailer } = reconcilePendingFieldReceipt(
      pending,
      DEMO_INVOICES,
      DEMO_RETAILERS,
      'Chief Accountant'
    );
    expect(reconciledReceipt.reconciliationStatus).toBe('RECONCILED');
    expect(reconciledReceipt.reconciledBy).toBe('Chief Accountant');
    expect(updatedInvoices[0]).toMatchObject({ amountPaid: 5000, balanceDue: 9800, status: 'PARTIAL' });
    expect(updatedRetailer?.outstandingBalance).toBe(DEMO_RETAILERS[0].outstandingBalance - 5000);
  });

  it('aggregates live BI SKU sales from real invoices with date-range filters and excludes cancelled invoices', () => {
    const activeInv: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-live-1',
      invoiceDate: '2026-12-05',
      lines: [
        {
          skuId: 'sku-01', skuName: 'FreshGlow Soap', hsnCode: '34011190',
          qty: 25, freeQty: 0, unitPrice: 134, discountPercent: 0, discountAmount: 0,
          taxableValue: 3350, gstRate: 18, cessRate: 0, cgstAmount: 301.5, sgstAmount: 301.5,
          igstAmount: 0, cessAmount: 0, lineTotal: 3953
        }
      ]
    };
    const cancelledInv: GSTInvoice = { ...activeInv, id: 'inv-live-can', status: 'CANCELLED' };
    const oldInv: GSTInvoice = { ...activeInv, id: 'inv-live-old', invoiceDate: '2026-10-01' };

    const decSales = aggregateSalesQtyBySku([activeInv, cancelledInv, oldInv], '2026-12-01', '2026-12-31');
    expect(decSales['sku-01']).toBe(25);
    expect(filterInvoicesByDateRange([activeInv, cancelledInv, oldInv], '2026-12-01', '2026-12-31')).toHaveLength(1);
    expect(filterExpensesByDateRange(DEMO_EXPENSES, '2026-12-04', '2026-12-31')).toHaveLength(1);
  });

  it('validates real GRN batch entries (rejecting expiry <= mfgDate) and creates tracked FEFO batches', () => {
    const badCheck = validateGrnBatchEntries([
      { skuId: 'sku-02', batchNumber: 'B1', mfgDate: '2026-12-01', expiryDate: '2026-11-01', qtyReceived: 60, purchasePrice: 365 }
    ]);
    expect(badCheck.valid).toBe(false);
    expect(badCheck.errors[0]).toContain('must be after Mfg Date');

    const goodEntries = [
      { skuId: 'sku-02', batchNumber: 'dm27x01', mfgDate: '2026-12-01', expiryDate: '2027-09-30', qtyReceived: 60, purchasePrice: 365 }
    ];
    expect(validateGrnBatchEntries(goodEntries).valid).toBe(true);
    const created = buildBatchesFromGrn(DEMO_PURCHASE_ORDERS[0], goodEntries, DEMO_PRODUCTS);
    expect(created[0]).toMatchObject({ batchNumber: 'DM27X01', expiryDate: '2027-09-30', qtyAvailable: 60 });
  });

  it('counts fresh cross-device active screen sessions and verifies Phase 15 Firestore rules', () => {
    const now = 1_700_000_000_000;
    const sessions: ActiveScreenSession[] = [
      { id: 's1', uid: 'u1', displayName: 'Owner Tab', deviceLabel: 'Tablet', lastSeenMs: now - 30_000 },
      { id: 's2', uid: 'u2', displayName: 'Billing PC', deviceLabel: 'Desktop', lastSeenMs: now - 120_000 },
      { id: 's3', uid: 'u3', displayName: 'Stale Phone', deviceLabel: 'Mobile', lastSeenMs: now - 600_000 }
    ];
    const res = countFreshActiveSessions(sessions, now);
    expect(res.activeCount).toBe(2);
    expect(res.freshSessions.map((s) => s.id)).toEqual(['s1', 's2']);

    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain('match /active_sessions/{sessionId}');
    expect(rulesText).toContain("resource.data.reconciliationStatus == 'PENDING_RECONCILIATION'");
    expect(rulesText).toContain("request.resource.data.reconciliationStatus == 'RECONCILED'");
  });
});
