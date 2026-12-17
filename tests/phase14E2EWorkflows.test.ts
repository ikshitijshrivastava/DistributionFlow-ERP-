import { describe, it, expect } from 'vitest';
import { allocateStockFEFO } from '../src/lib/fefoEngine';
import { calculateGSTInvoice } from '../src/lib/gstEngine';
import { applyPaymentToInvoices } from '../src/lib/orderToCashEngine';
import { calculateGstCreditNote } from '../src/lib/teamCompanyEngine';
import { buildGstr1Summary, executeWarehouseTransfer } from '../src/lib/enterpriseOpsEngine';
import { buildRetailerLedger } from '../src/lib/bulkOpsEngine';
import {
  applySupplierPaymentToBills,
  buildSalesOrderDraft,
  calculateGstDebitNote,
  computeGstr3bSummary,
  createPurchaseInvoiceFromPO,
  validateAndParseTenantBackup
} from '../src/lib/payablesAndGstr3bEngine';
import { buildDoubleEntryLedger, computeBalanceSheet, computeTrialBalance } from '../src/lib/accountingEngine';
import { buildTenantBackupPayload } from '../src/lib/saasEngine';
import { enqueuePendingSyncItems } from '../src/lib/storageService';
import {
  DEMO_BATCHES,
  DEMO_EXPENSES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS,
  DEMO_SCHEMES
} from '../src/data/demoData';
import { GSTInvoice, InventoryBatch, PaymentReceipt, SupplierPayment } from '../src/types/domain';

describe('Phase 14: End-to-End Distribution ERP Workflow, Offline Deduplication & Backup Recovery', () => {
  it('maintains 100% financial, inventory, GST & accounting consistency across Procure-to-Pay & Order-to-Cash', () => {
    const po = DEMO_PURCHASE_ORDERS[0];
    const purchaseBill = createPurchaseInvoiceFromPO(po, DEMO_PRINCIPALS[1], '29', 'SUP/GRN-01', '2026-12-01');
    const grnBatch: InventoryBatch = {
      id: 'bat-e2e-grn',
      skuId: 'sku-02',
      warehouseId: 'br-blr-01',
      batchNumber: 'GRN-E2E-01',
      mfgDate: '2026-12-01',
      expiryDate: '2027-12-01',
      qtyAvailable: 60,
      mrp: 480,
      purchasePrice: 365,
      sellingPrice: 410
    };
    let batches: InventoryBatch[] = [...DEMO_BATCHES, grnBatch];

    // Inter-warehouse transfer of 10 cases from br-blr-01 to br-mys-02
    const transfer = executeWarehouseTransfer(batches, 'bat-e2e-grn', 'br-mys-02', 10, 'Warehouse Mgr');
    expect(transfer.ok).toBe(true);
    batches = transfer.updatedBatches;

    // B2B Sales Order + Multi-line GST Invoice
    const retailer = DEMO_RETAILERS[0];
    const so = buildSalesOrderDraft(
      'SO/E2E/001',
      retailer,
      'br-blr-01',
      '29',
      [
        { sku: DEMO_PRODUCTS[0], qty: 10 },
        { sku: DEMO_PRODUCTS[1], qty: 10 }
      ],
      DEMO_SCHEMES,
      'B2B_PORTAL',
      'Retailer'
    );
    expect(so.lines).toHaveLength(2);

    const gst = calculateGSTInvoice(
      [
        { sku: DEMO_PRODUCTS[0], qty: 10 },
        { sku: DEMO_PRODUCTS[1], qty: 10 }
      ],
      '29',
      retailer.stateCode,
      DEMO_SCHEMES
    );
    expect(gst.lines[0].discountPercent).toBe(5);
    expect(gst.lines[1].freeQty).toBe(1);

    for (const line of gst.lines) {
      const fefo = allocateStockFEFO(batches, line.skuId, 'br-blr-01', line.qty + line.freeQty, '2026-12-05');
      expect(fefo.fulfilled).toBe(true);
      const deductMap = new Map(fefo.allocations.map((a) => [a.batchId, a.allocatedQty]));
      batches = batches.map((b) =>
        deductMap.has(b.id) ? { ...b, qtyAvailable: b.qtyAvailable - (deductMap.get(b.id) ?? 0) } : b
      );
    }

    const invoice: GSTInvoice = {
      id: 'inv-e2e-01',
      invoiceNumber: 'INV/E2E/001',
      salesOrderId: so.id,
      retailerId: retailer.id,
      retailerName: retailer.name,
      retailerGstin: retailer.gstin,
      sellerStateCode: '29',
      buyerStateCode: retailer.stateCode,
      supplyType: gst.supplyType,
      invoiceDate: '2026-12-05',
      dueDate: '2026-12-20',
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

    // Sales Return Credit Note + Partial UPI Payment
    const cn = calculateGstCreditNote(invoice, 1000, 'SALES_RETURN', 'CN/E2E/001', '2026-12-06');
    const payment: PaymentReceipt = {
      id: 'rcpt-e2e-01',
      receiptNumber: 'RCPT/E2E/001',
      retailerId: retailer.id,
      amount: 3000,
      mode: 'UPI',
      referenceNo: 'UPI-E2E-1',
      date: '2026-12-07',
      collectedBy: 'Sales Rep'
    };
    const { updatedInvoices } = applyPaymentToInvoices([invoice], retailer.id, payment.amount);
    expect(updatedInvoices[0].status).toBe('PARTIAL');

    // Supplier Debit Note + Supplier Payout
    const dn = calculateGstDebitNote(purchaseBill, 3650, 'EXPIRY_CLAIM', 'DN/E2E/001', '2026-12-07');
    const sp: SupplierPayment = {
      id: 'sp-e2e-01',
      voucherNumber: 'PAY/E2E/001',
      principalId: purchaseBill.principalId,
      principalName: purchaseBill.principalName,
      amount: 10000,
      mode: 'BANK_TRANSFER',
      referenceNo: 'NEFT-E2E-1',
      date: '2026-12-08',
      paidBy: 'Accountant'
    };
    const { updatedBills } = applySupplierPaymentToBills([purchaseBill], purchaseBill.principalId, sp.amount);
    expect(updatedBills[0].status).toBe('PARTIAL');

    // Party Ledger, GSTR-1, GSTR-3B, Trial Balance & Balance Sheet all reconcile
    const partyLedger = buildRetailerLedger(retailer, [invoice], [payment], [cn]);
    expect(partyLedger.closingBalance).toBe(Number((invoice.grandTotal - payment.amount - cn.totalCredit).toFixed(2)));

    const gstr1 = buildGstr1Summary([invoice], [cn]);
    expect(gstr1.b2bInvoices).toHaveLength(1);
    expect(gstr1.cdnrCreditNotes).toHaveLength(1);

    const gstr3b = computeGstr3bSummary([invoice], [cn], [purchaseBill], [dn]);
    expect(gstr3b.netEligibleItc).toBeGreaterThan(0);

    const je = buildDoubleEntryLedger({
      invoices: [invoice],
      creditNotes: [cn],
      payments: [payment],
      purchaseInvoices: [purchaseBill],
      debitNotes: [dn],
      supplierPayments: [sp],
      expenses: DEMO_EXPENSES,
      products: DEMO_PRODUCTS
    });
    const tb = computeTrialBalance(je);
    const bs = computeBalanceSheet(tb);
    expect(tb.isBalanced).toBe(true);
    expect(bs.isBalanced).toBe(true);

    // Full Tenant Backup & Restore round-trip
    const backupJson = buildTenantBackupPayload('tenant-e2e', {
      invoices: [invoice],
      creditNotes: [cn],
      payments: [payment],
      purchaseInvoices: [purchaseBill],
      debitNotes: [dn],
      supplierPayments: [sp],
      expenses: DEMO_EXPENSES,
      journalEntries: je
    });
    const restored = validateAndParseTenantBackup(backupJson);
    expect(restored.valid).toBe(true);
    expect(restored.recordCounts.invoices).toBe(1);
    expect(restored.recordCounts.journalEntries).toBe(je.length);
  });

  it('deduplicates repeated offline pending-sync writes using collection+docId idempotency keys', () => {
    const op1 = { collectionName: 'invoices', docId: 'inv-100', record: { id: 'inv-100', grandTotal: 5000 } };
    const op1Updated = { collectionName: 'invoices', docId: 'inv-100', record: { id: 'inv-100', grandTotal: 5200 } };
    const op2 = { collectionName: 'payments', docId: 'rcpt-100', record: { id: 'rcpt-100', amount: 2500 } };

    const q1 = enqueuePendingSyncItems([], [op1, op2], 'Offline');
    expect(q1).toHaveLength(2);

    const q2 = enqueuePendingSyncItems(q1, [op1Updated], 'Still offline');
    expect(q2).toHaveLength(2);
    const invItem = q2.find((i) => i.id === 'invoices__inv-100');
    expect(invItem?.record.grandTotal).toBe(5200);
  });
});
