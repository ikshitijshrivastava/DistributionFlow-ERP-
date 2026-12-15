import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  executeCreditNoteTransactionCore,
  executeGrnTransactionCore,
  executeInvoiceTransactionCore,
  executePaymentTransactionCore,
  executeReconcilePendingReceiptCore,
  runSimulatedTransaction,
  SimulatedTenantStoreState
} from '../src/lib/transactionEngine';
import { calculateGSTInvoice } from '../src/lib/gstEngine';
import { calculateGstCreditNote } from '../src/lib/teamCompanyEngine';
import {
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { GSTInvoice, InventoryBatch } from '../src/types/domain';

function makeBaseState(batchQty: number): SimulatedTenantStoreState {
  const batch: InventoryBatch = {
    id: 'bat-race-01',
    skuId: 'sku-01',
    warehouseId: 'br-blr-01',
    batchNumber: 'RACE26A',
    mfgDate: '2026-01-01',
    expiryDate: '2028-01-01',
    qtyAvailable: batchQty,
    mrp: 160,
    purchasePrice: 118,
    sellingPrice: 134
  };

  return {
    lastInvoiceSeq: 0,
    retailers: [
      { ...DEMO_RETAILERS[0], outstandingBalance: 0 },
      { ...DEMO_RETAILERS[1], outstandingBalance: 0 }
    ],
    batches: [batch],
    invoices: [],
    salesOrders: [],
    purchaseOrders: [{ ...DEMO_PURCHASE_ORDERS[0], status: 'ORDERED' }],
    principals: DEMO_PRINCIPALS.map((p) => ({ ...p })),
    purchaseInvoices: [],
    creditNotes: [],
    payments: [],
    paymentIdempotencyKeys: new Set<string>(),
    stockMovements: []
  };
}

function buildDraftInvoice(id: string, retailerIndex: 0 | 1, qty: number): Omit<GSTInvoice, 'invoiceNumber'> {
  const ret = DEMO_RETAILERS[retailerIndex];
  const gst = calculateGSTInvoice([{ sku: DEMO_PRODUCTS[0], qty }], '29', ret.stateCode, []);
  return {
    id,
    salesOrderId: `so-${id}`,
    retailerId: ret.id,
    retailerName: ret.name,
    retailerGstin: ret.gstin,
    sellerStateCode: '29',
    buyerStateCode: ret.stateCode,
    supplyType: gst.supplyType,
    invoiceDate: '2026-12-15',
    dueDate: '2026-12-30',
    lines: gst.lines,
    totalTaxableValue: gst.totalTaxableValue,
    totalCgst: gst.totalCgst,
    totalSgst: gst.totalSgst,
    totalIgst: gst.totalIgst,
    totalCess: gst.totalCess,
    roundOff: gst.roundOff,
    grandTotal: gst.grandTotal,
    amountPaid: 0,
    balanceDue: gst.grandTotal,
    status: 'UNPAID'
  };
}

describe('Phase 21: Transactional Data Integrity — Concurrent Billing, No Fallback Invoice #, GRN, Credit Notes & Payments', () => {
  it('prevents overselling when TWO users simultaneously bill the same batch (30 available; User A wants 20, User B wants 20)', async () => {
    const state = makeBaseState(30);
    const draftA = buildDraftInvoice('inv-user-a', 0, 20);
    const draftB = buildDraftInvoice('inv-user-b', 1, 20);

    // Simulate User B reading live qty=30, then User A committing 20 units BEFORE User B commits.
    // Optimistic concurrency forces User B to retry against the live DB qty (10) and reject cleanly!
    const [resB] = await Promise.allSettled([
      runSimulatedTransaction(
        state,
        (tx) =>
          executeInvoiceTransactionCore(tx, {
            invoiceDraft: draftB,
            invoicePrefix: 'INV/26-27/',
            warehouseId: 'br-blr-01',
            candidateBatchIds: ['bat-race-01'],
            actorName: 'User B (Counter 2)'
          }),
        {
          onAfterReads: async () => {
            // User A slips in and commits 20 units first
            await runSimulatedTransaction(state, (txA) =>
              executeInvoiceTransactionCore(txA, {
                invoiceDraft: draftA,
                invoicePrefix: 'INV/26-27/',
                warehouseId: 'br-blr-01',
                candidateBatchIds: ['bat-race-01'],
                actorName: 'User A (Counter 1)'
              })
            );
          }
        }
      )
    ]);

    expect(resB.status).toBe('rejected');
    if (resB.status === 'rejected') {
      expect(String(resB.reason)).toContain('Insufficient live stock');
    }

    // Only User A's invoice exists; stock is exactly 10 (never negative); counter incremented strictly once
    expect(state.invoices).toHaveLength(1);
    expect(state.invoices[0].invoiceNumber).toBe('INV/26-27/001');
    expect(state.lastInvoiceSeq).toBe(1);
    expect(state.batches[0].qtyAvailable).toBe(10);
    expect(state.retailers[0].outstandingBalance).toBe(draftA.grandTotal);
    expect(state.retailers[1].outstandingBalance).toBe(0);
    expect(state.stockMovements).toHaveLength(1);
  });

  it('deducts from LIVE batch quantities (not stale local state) when TWO users bill the same batch and combined stock suffices', async () => {
    const state = makeBaseState(30);
    const draftA = buildDraftInvoice('inv-fit-a', 0, 12);
    const draftB = buildDraftInvoice('inv-fit-b', 1, 15);

    // User B reads 30, User A commits 12 first (leaving 18), User B retries on live 18 and deducts 15 -> 3 left!
    const outB = await runSimulatedTransaction(
      state,
      (tx) =>
        executeInvoiceTransactionCore(tx, {
          invoiceDraft: draftB,
          invoicePrefix: 'INV/26-27/',
          warehouseId: 'br-blr-01',
          candidateBatchIds: ['bat-race-01'],
          actorName: 'User B'
        }),
      {
        onAfterReads: async () => {
          await runSimulatedTransaction(state, (txA) =>
            executeInvoiceTransactionCore(txA, {
              invoiceDraft: draftA,
              invoicePrefix: 'INV/26-27/',
              warehouseId: 'br-blr-01',
              candidateBatchIds: ['bat-race-01'],
              actorName: 'User A'
            })
          );
        }
      }
    );

    expect(state.invoices).toHaveLength(2);
    expect(state.lastInvoiceSeq).toBe(2);
    expect(outB.allocatedInvoiceNumber).toBe('INV/26-27/002');
    expect(state.invoices.map((i) => i.invoiceNumber).sort()).toEqual(['INV/26-27/001', 'INV/26-27/002']);
    expect(state.batches[0].qtyAvailable).toBe(3); // 30 - 12 - 15 = 3 (NO lost update!)
    expect(state.retailers[0].outstandingBalance).toBe(draftA.grandTotal);
    expect(state.retailers[1].outstandingBalance).toBe(draftB.grandTotal);
  });

  it('aborts invoice creation with a clear error when invoice number allocation fails (ZERO fallback invoices.length + 1)', async () => {
    const state = makeBaseState(30);
    state.simulateCounterFailure = true;
    const draft = buildDraftInvoice('inv-no-fallback', 0, 5);

    await expect(
      runSimulatedTransaction(state, (tx) =>
        executeInvoiceTransactionCore(tx, {
          invoiceDraft: draft,
          invoicePrefix: 'INV/26-27/',
          warehouseId: 'br-blr-01',
          candidateBatchIds: ['bat-race-01'],
          actorName: 'Owner'
        })
      )
    ).rejects.toThrow('Invoice number allocation failed');

    expect(state.invoices).toHaveLength(0);
    expect(state.batches[0].qtyAvailable).toBe(30);
    expect(state.retailers[0].outstandingBalance).toBe(0);

    // Verify source code no longer contains the dangerous invoices.length + 1 fallback
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    const storSrc = readFileSync(resolve(process.cwd(), 'src/lib/storageService.ts'), 'utf-8');
    expect(appSrc).not.toContain('invoices.length + 1');
    expect(storSrc).not.toContain('fallbackNextSeq');
  });

  it('runs GRN receiving atomically and rejects duplicate concurrent GRN on the same Purchase Order', async () => {
    const state = makeBaseState(10);
    const po = state.purchaseOrders[0];
    const grnLines = [
      { skuId: 'sku-02', batchNumber: 'GRN-TX-01', mfgDate: '2026-12-01', expiryDate: '2027-12-01', qtyReceived: 60, purchasePrice: 365 }
    ];

    const out = await runSimulatedTransaction(state, (tx) =>
      executeGrnTransactionCore(tx, {
        po,
        supplierInvoiceNo: 'SUP/TX/001',
        grnLines,
        products: DEMO_PRODUCTS,
        buyerStateCode: '29',
        actorName: 'Warehouse Mgr'
      })
    );
    expect(out.updatedPo.status).toBe('RECEIVED');
    expect(state.purchaseOrders[0].status).toBe('RECEIVED');
    expect(state.purchaseInvoices).toHaveLength(1);
    expect(state.batches.some((b) => b.batchNumber === 'GRN-TX-01' && b.qtyAvailable === 60)).toBe(true);

    // Second concurrent attempt on the same PO MUST be rejected
    await expect(
      runSimulatedTransaction(state, (tx) =>
        executeGrnTransactionCore(tx, {
          po,
          supplierInvoiceNo: 'SUP/TX/001',
          grnLines,
          products: DEMO_PRODUCTS,
          buyerStateCode: '29',
          actorName: 'Warehouse Mgr 2'
        })
      )
    ).rejects.toThrow('already been received');

    expect(state.purchaseInvoices).toHaveLength(1);
  });

  it('runs Credit Notes and Payments atomically against live balances and blocks over-crediting & duplicate payments', async () => {
    const state = makeBaseState(30);
    const draft = buildDraftInvoice('inv-pay-1', 0, 10);
    const billed = await runSimulatedTransaction(state, (tx) =>
      executeInvoiceTransactionCore(tx, {
        invoiceDraft: draft,
        invoicePrefix: 'INV/26-27/',
        warehouseId: 'br-blr-01',
        candidateBatchIds: ['bat-race-01'],
        actorName: 'Accountant'
      })
    );

    // Partial payment of 1000 via atomic transaction
    const payOut = await runSimulatedTransaction(state, (tx) =>
      executePaymentTransactionCore(tx, {
        receiptNumber: 'RCPT/26-27/001',
        retailerId: DEMO_RETAILERS[0].id,
        candidateOpenInvoiceIds: [billed.invoice.id],
        amount: 1000,
        mode: 'UPI',
        referenceNo: 'UTR-TX-01',
        date: '2026-12-15',
        collectedBy: 'Accountant',
        collectedByUid: 'acc-1',
        directReconcile: true
      })
    );
    expect(payOut.receipt.reconciliationStatus).toBe('RECONCILED');
    expect(state.invoices[0].amountPaid).toBe(1000);
    expect(state.invoices[0].balanceDue).toBe(billed.invoice.grandTotal - 1000);

    // Duplicate concurrent payment with same retailer/amount/ref/date -> REJECTED via payment_idempotency
    await expect(
      runSimulatedTransaction(state, (tx) =>
        executePaymentTransactionCore(tx, {
          receiptNumber: 'RCPT/26-27/002',
          retailerId: DEMO_RETAILERS[0].id,
          candidateOpenInvoiceIds: [billed.invoice.id],
          amount: 1000,
          mode: 'UPI',
          referenceNo: 'utr-tx-01',
          date: '2026-12-15',
          collectedBy: 'Accountant 2',
          collectedByUid: 'acc-2',
          directReconcile: true
        })
      )
    ).rejects.toThrow('Duplicate payment blocked');

    // Credit Note larger than remaining live balanceDue -> REJECTED!
    const oversizedCn = calculateGstCreditNote(billed.invoice, billed.invoice.totalTaxableValue, 'SALES_RETURN', 'CN/26-27/001');
    await expect(
      runSimulatedTransaction(state, (tx) =>
        executeCreditNoteTransactionCore(tx, {
          note: oversizedCn,
          originalInvoiceId: billed.invoice.id
        })
      )
    ).rejects.toThrow('exceeds current live invoice balance due');

    // Valid Credit Note within remaining live balance -> SUCCEEDS atomically
    const validCn = calculateGstCreditNote(billed.invoice, 300, 'SALES_RETURN', 'CN/26-27/002');
    const cnOut = await runSimulatedTransaction(state, (tx) =>
      executeCreditNoteTransactionCore(tx, {
        note: validCn,
        originalInvoiceId: billed.invoice.id
      })
    );
    expect(cnOut.updatedInvoice.balanceDue).toBe(Number((billed.invoice.grandTotal - 1000 - validCn.totalCredit).toFixed(2)));
    expect(state.retailers[0].outstandingBalance).toBe(cnOut.updatedInvoice.balanceDue);

    // Field receipt -> PENDING_RECONCILIATION -> atomic reconcile -> second reconcile rejected
    const pendingOut = await runSimulatedTransaction(state, (tx) =>
      executePaymentTransactionCore(tx, {
        receiptNumber: 'RCPT/26-27/003',
        retailerId: DEMO_RETAILERS[0].id,
        candidateOpenInvoiceIds: [],
        amount: 100,
        mode: 'CASH',
        referenceNo: 'FIELD-CASH-1',
        date: '2026-12-15',
        collectedBy: 'Sales Rep',
        collectedByUid: 'rep-1',
        directReconcile: false
      })
    );
    expect(pendingOut.receipt.reconciliationStatus).toBe('PENDING_RECONCILIATION');

    const recOut = await runSimulatedTransaction(state, (tx) =>
      executeReconcilePendingReceiptCore(tx, {
        pendingReceiptId: pendingOut.receipt.id,
        candidateOpenInvoiceIds: [billed.invoice.id],
        reconciledBy: 'Accountant'
      })
    );
    expect(recOut.receipt.reconciliationStatus).toBe('RECONCILED');

    await expect(
      runSimulatedTransaction(state, (tx) =>
        executeReconcilePendingReceiptCore(tx, {
          pendingReceiptId: pendingOut.receipt.id,
          candidateOpenInvoiceIds: [billed.invoice.id],
          reconciledBy: 'Owner'
        })
      )
    ).rejects.toThrow('already been processed');
  });
});
