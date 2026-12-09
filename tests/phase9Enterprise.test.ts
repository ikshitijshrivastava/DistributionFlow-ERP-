import { describe, it, expect } from 'vitest';
import {
  buildGstr1B2BCsv,
  buildGstr1CDNRCsv,
  buildGstr1HsnCsv,
  buildGstr1Json,
  buildGstr1Summary,
  buildUpiPaymentLink,
  buildWhatsAppInvoiceUrl,
  buildWhatsAppPaymentReminderUrl,
  executeWarehouseTransfer
} from '../src/lib/enterpriseOpsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { DEMO_BATCHES, DEMO_INVOICES } from '../src/data/demoData';
import { CreditNote, GSTInvoice } from '../src/types/domain';

describe('Phase 9: Enterprise Operations, GSTR-1 Filing, Stock Transfers & WhatsApp/UPI', () => {
  it('executes inter-warehouse FEFO batch transfer, creates destination batch, and merges subsequent transfers', () => {
    // First transfer creates new batch in br-mys-02
    const r1 = executeWarehouseTransfer(DEMO_BATCHES, 'bat-01', 'br-mys-02', 10, 'Warehouse Mgr', 'Mysuru dispatch');
    expect(r1.ok).toBe(true);
    expect(r1.movements).toHaveLength(2);
    expect(r1.movements[0]).toMatchObject({ type: 'TRANSFER_OUT', quantityDelta: -10, warehouseId: 'br-blr-01' });
    expect(r1.movements[1]).toMatchObject({ type: 'TRANSFER_IN', quantityDelta: 10, warehouseId: 'br-mys-02' });

    const srcAfter1 = r1.updatedBatches.find((b) => b.id === 'bat-01')!;
    const destAfter1 = r1.updatedBatches.find((b) => b.warehouseId === 'br-mys-02' && b.batchNumber === 'FG26A01')!;
    expect(srcAfter1.qtyAvailable).toBe(25);
    expect(destAfter1.qtyAvailable).toBe(10);

    // Second transfer of same batch merges into existing destination batch instead of duplicating
    const r2 = executeWarehouseTransfer(r1.updatedBatches, 'bat-01', 'br-mys-02', 5, 'Warehouse Mgr');
    expect(r2.ok).toBe(true);
    const matchingDest = r2.updatedBatches.filter((b) => b.warehouseId === 'br-mys-02' && b.batchNumber === 'FG26A01');
    expect(matchingDest).toHaveLength(1);
    expect(matchingDest[0].qtyAvailable).toBe(15);

    // Rejects same-warehouse transfer and excess quantity
    expect(executeWarehouseTransfer(DEMO_BATCHES, 'bat-01', 'br-blr-01', 5, 'Mgr').ok).toBe(false);
    expect(executeWarehouseTransfer(DEMO_BATCHES, 'bat-01', 'br-mys-02', 999, 'Mgr').ok).toBe(false);
  });

  it('splits B2B vs B2CS invoices, deducts CDNR credit notes, and generates GSTR-1 CSV/JSON', () => {
    const urpInv: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-urp',
      invoiceNumber: 'INV/26-27/002',
      retailerName: 'Lakshmi Kirana',
      retailerGstin: undefined,
      totalTaxableValue: 5000,
      totalCgst: 450,
      totalSgst: 450,
      grandTotal: 5900,
      balanceDue: 5900
    };
    const cn: CreditNote = {
      id: 'cn-1',
      creditNoteNumber: 'CN/26-27/001',
      invoiceId: 'inv-01',
      invoiceNumber: 'INV/26-27/001',
      retailerId: 'ret-01',
      retailerName: 'Sri Venkateshwara Super Mart',
      reason: 'SALES_RETURN',
      date: '2026-12-09',
      taxableAmount: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalCredit: 1180
    };

    const summary = buildGstr1Summary([DEMO_INVOICES[0], urpInv], [cn]);
    expect(summary.b2bInvoices).toHaveLength(1);
    expect(summary.b2csInvoices).toHaveLength(1);
    expect(summary.cdnrCreditNotes).toHaveLength(1);
    expect(summary.totalOutputTax).toBe(2977.62);

    const b2bCsv = buildGstr1B2BCsv([DEMO_INVOICES[0], urpInv]);
    expect(b2bCsv).toContain('29AABCS1234F1Z2');
    expect(b2bCsv).not.toContain('INV/26-27/002');

    const cdnrCsv = buildGstr1CDNRCsv([cn]);
    expect(cdnrCsv).toContain('CN/26-27/001');

    const hsnCsv = buildGstr1HsnCsv([DEMO_INVOICES[0]]);
    expect(hsnCsv).toContain('HSN Code');

    const gstr1Json = buildGstr1Json(DEFAULT_DEMO_COMPANY_SETTINGS, '122026', [DEMO_INVOICES[0], urpInv], [cn]);
    expect(gstr1Json.fp).toBe('122026');
    expect(gstr1Json.b2bCount).toBe(1);
    expect(gstr1Json.b2csCount).toBe(1);
    expect(gstr1Json.cdnrCount).toBe(1);
  });

  it('builds valid NPCI UPI payment links and WhatsApp invoice/reminder URLs', () => {
    const upi = buildUpiPaymentLink('sharmadist@hdfcbank', 'Sharma Distributors', 14800, 'INV/26-27/001');
    expect(upi).toContain('upi://pay?');
    expect(upi).toContain('pa=sharmadist%40hdfcbank');
    expect(upi).toContain('am=14800.00');
    expect(upi).toContain('cu=INR');

    const waInv = buildWhatsAppInvoiceUrl('9845123456', DEMO_INVOICES[0], DEFAULT_DEMO_COMPANY_SETTINGS);
    expect(waInv.startsWith('https://wa.me/919845123456?text=')).toBe(true);
    expect(decodeURIComponent(waInv)).toContain('INV/26-27/001');
    expect(decodeURIComponent(waInv)).toContain('sharmadist@hdfcbank');

    const waRem = buildWhatsAppPaymentReminderUrl('9845123456', 'Sri Mart', 14800, DEFAULT_DEMO_COMPANY_SETTINGS);
    expect(waRem.startsWith('https://wa.me/919845123456?text=')).toBe(true);
    expect(decodeURIComponent(waRem)).toContain('Sri Mart');
  });
});
