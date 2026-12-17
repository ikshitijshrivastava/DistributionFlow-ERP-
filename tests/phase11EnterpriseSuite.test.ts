import { describe, it, expect } from 'vitest';
import {
  applySupplierPaymentToBills,
  buildSalesOrderDraft,
  calculateGstDebitNote,
  computeGstr3bSummary,
  createPurchaseInvoiceFromPO,
  validateAndParseTenantBackup
} from '../src/lib/payablesAndGstr3bEngine';
import { buildTenantBackupPayload } from '../src/lib/saasEngine';
import {
  DEMO_INVOICES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS,
  DEMO_SCHEMES
} from '../src/data/demoData';
import { CreditNote, GSTInvoice } from '../src/types/domain';

describe('Phase 11: B2B Orders, Supplier Payables (AP), Debit Notes, GSTR-3B & Backup Restore', () => {
  it('builds a B2B Sales Order draft with auto-applied trade schemes and GST estimate', () => {
    const order = buildSalesOrderDraft(
      'SO/26-27/010',
      DEMO_RETAILERS[0],
      'br-blr-01',
      '29',
      [{ sku: DEMO_PRODUCTS[0], qty: 10 }], // 10 boxes => 5% slab discount + 18% GST
      DEMO_SCHEMES,
      'B2B_PORTAL',
      'Retailer User',
      'Morning delivery'
    );
    expect(order.status).toBe('DRAFT');
    expect(order.source).toBe('B2B_PORTAL');
    expect(order.lines[0].discountPercent).toBe(5);
    expect(order.estimatedTotal).toBe(1502);
  });

  it('auto-creates Supplier Purchase Bill with Intra/Inter-State ITC on GRN and computes Debit Notes', () => {
    // po-01 is for pr-02 (State 29) -> Intra-State CGST+SGST
    const intraBill = createPurchaseInvoiceFromPO(DEMO_PURCHASE_ORDERS[0], DEMO_PRINCIPALS[1], '29');
    expect(intraBill.supplyType).toBe('INTRA_STATE');
    expect(intraBill.taxableValue).toBe(21900); // 60 * 365
    expect(intraBill.cgstAmount).toBe(1314);
    expect(intraBill.sgstAmount).toBe(1314);
    expect(intraBill.igstAmount).toBe(0);
    expect(intraBill.grandTotal).toBe(24528);

    // Issue 50% Debit Note against intraBill
    const dn = calculateGstDebitNote(intraBill, 10950, 'EXPIRY_CLAIM', 'DN/26-27/001');
    expect(dn.taxableAmount).toBe(10950);
    expect(dn.cgstAmount).toBe(657);
    expect(dn.sgstAmount).toBe(657);
    expect(dn.totalDebit).toBe(12264);
  });

  it('reconciles supplier payouts FIFO across oldest unpaid bills and computes GSTR-3B Net GST Payable', () => {
    const bill1 = createPurchaseInvoiceFromPO(DEMO_PURCHASE_ORDERS[0], DEMO_PRINCIPALS[1], '29', 'SUP-01', '2026-12-01');
    const bill2 = { ...bill1, id: 'pinv-2', supplierInvoiceNo: 'SUP-02', invoiceDate: '2026-12-10', grandTotal: 10000, balanceDue: 10000 };

    const { updatedBills, unallocatedAdvance } = applySupplierPaymentToBills([bill1, bill2], bill1.principalId, 30000);
    expect(unallocatedAdvance).toBe(0);
    expect(updatedBills[0]).toMatchObject({ status: 'PAID', balanceDue: 0 });
    expect(updatedBills[1]).toMatchObject({ status: 'PARTIAL', amountPaid: 5472, balanceDue: 4528 });

    // GSTR-3B math: Output Tax (2257.62) - CN (180) = 2077.62; ITC (2628) - DN (657+657=1314) = 1314; Net Payable = 763.62
    const sales: GSTInvoice[] = [DEMO_INVOICES[0]];
    const cns: CreditNote[] = [
      {
        id: 'cn-1', creditNoteNumber: 'CN-1', invoiceId: 'inv-01', retailerId: 'ret-01',
        reason: 'SALES_RETURN', date: '2026-12-09', taxableAmount: 1000,
        cgstAmount: 90, sgstAmount: 90, igstAmount: 0, totalCredit: 1180
      }
    ];
    const dn = calculateGstDebitNote(bill1, 10950, 'PURCHASE_RETURN', 'DN-1');
    const gstr3b = computeGstr3bSummary(sales, cns, [bill1], [dn]);
    expect(gstr3b.netOutputTax).toBe(2077.62);
    expect(gstr3b.netEligibleItc).toBe(1314);
    expect(gstr3b.netCashGstPayable).toBe(763.62);
    expect(gstr3b.carryForwardItcCredit).toBe(0);
  });

  it('validates and parses exported tenant JSON backups and rejects corrupted files', () => {
    const raw = buildTenantBackupPayload('tenant-sharma-blr', {
      retailers: DEMO_RETAILERS,
      products: DEMO_PRODUCTS
    });
    const parsed = validateAndParseTenantBackup(raw);
    expect(parsed.valid).toBe(true);
    expect(parsed.sourceTenantId).toBe('tenant-sharma-blr');
    expect(parsed.recordCounts).toEqual({ retailers: 3, products: 2 });

    expect(validateAndParseTenantBackup('not json').valid).toBe(false);
    expect(validateAndParseTenantBackup('{}').valid).toBe(false);
  });
});
