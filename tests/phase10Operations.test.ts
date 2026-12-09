import { describe, it, expect } from 'vitest';
import {
  buildEWayBillJson,
  buildLedgerCsv,
  buildRetailerLedger,
  buildVanLoadSheet,
  buildWhatsAppStatementUrl,
  isEWayBillRequired,
  isValidIndianVehicleNumber,
  parseBatchesCsv,
  parseCsvText,
  parseProductsCsv,
  parseRetailersCsv,
  SAMPLE_BATCH_CSV,
  SAMPLE_PRODUCT_CSV,
  SAMPLE_RETAILER_CSV
} from '../src/lib/bulkOpsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { DEMO_INVOICES, DEMO_PRODUCTS, DEMO_RETAILERS } from '../src/data/demoData';
import { CreditNote, DeliveryAssignment, GSTInvoice, PaymentReceipt } from '../src/types/domain';

describe('Phase 10: Bulk CSV Onboarding, Party Ledger, E-Way Bill & Van Load Pick Sheet', () => {
  it('parses RFC-4180 CSV with UTF-8 BOM and quoted commas accurately', () => {
    const sample = '\uFEFFa,b,c\r\n"Hello, World","Line ""1"" ok",42\r\n';
    const rows = parseCsvText(sample);
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['Hello, World', 'Line "1" ok', '42']
    ]);
  });

  it('validates and imports Retailers, Product SKUs, and Opening Batches CSVs while rejecting bad rows', () => {
    const retRes = parseRetailersCsv(
      SAMPLE_RETAILER_CSV + '\n"Bad Shop",12345,BADGSTIN,"Addr",BLR,29,East,A_KEY,1000'
    );
    expect(retRes.valid).toHaveLength(2);
    expect(retRes.errors).toHaveLength(1);
    expect(retRes.errors[0].row).toBe(4);

    const skuRes = parseProductsCsv(
      SAMPLE_PRODUCT_CSV + '\nBAD-1,"Bad GST Item",B,C,3401,15,BOX,100,80,90,10,'
    );
    expect(skuRes.valid).toHaveLength(2);
    expect(skuRes.errors).toHaveLength(1);
    expect(skuRes.errors[0].message).toContain('Unsupported Indian GST slab');

    const batRes = parseBatchesCsv(
      SAMPLE_BATCH_CSV + '\nUNKNOWN-SKU,B99,2026-01-01,2027-01-01,10',
      DEMO_PRODUCTS,
      'br-blr-01'
    );
    expect(batRes.valid).toHaveLength(2);
    expect(batRes.errors).toHaveLength(1);
    expect(batRes.errors[0].message).toContain('not found');
  });

  it('computes chronological Party Ledger running balance across Invoices, Credit Notes, and Payments', () => {
    const retailer = DEMO_RETAILERS[0];
    const invoices: GSTInvoice[] = [
      { ...DEMO_INVOICES[0], id: 'inv-a', invoiceNumber: 'INV/001', invoiceDate: '2026-11-01', grandTotal: 10000 },
      { ...DEMO_INVOICES[0], id: 'inv-b', invoiceNumber: 'INV/002', invoiceDate: '2026-12-05', grandTotal: 6000 }
    ];
    const creditNotes: CreditNote[] = [
      {
        id: 'cn-a', creditNoteNumber: 'CN/001', invoiceId: 'inv-a', invoiceNumber: 'INV/001',
        retailerId: retailer.id, reason: 'SALES_RETURN', date: '2026-12-02',
        taxableAmount: 1000, cgstAmount: 90, sgstAmount: 90, igstAmount: 0, totalCredit: 1180
      }
    ];
    const payments: PaymentReceipt[] = [
      {
        id: 'pay-a', receiptNumber: 'RCPT/001', retailerId: retailer.id,
        amount: 5000, mode: 'UPI', referenceNo: 'UTR123', date: '2026-11-15', collectedBy: 'Rep'
      }
    ];

    const full = buildRetailerLedger(retailer, invoices, payments, creditNotes);
    expect(full.openingBalance).toBe(0);
    expect(full.totalDebit).toBe(16000);
    expect(full.totalCredit).toBe(6180);
    expect(full.closingBalance).toBe(9820);
    expect(full.entries.map((e) => e.voucherNumber)).toEqual(['INV/001', 'RCPT/001', 'CN/001', 'INV/002']);

    const decOnly = buildRetailerLedger(retailer, invoices, payments, creditNotes, '2026-12-01', '2026-12-31');
    expect(decOnly.openingBalance).toBe(5000);
    expect(decOnly.closingBalance).toBe(9820);

    expect(buildLedgerCsv(full)).toContain('INV/001');
    expect(decodeURIComponent(buildWhatsAppStatementUrl(retailer, full, DEFAULT_DEMO_COMPANY_SETTINGS))).toContain('9,820.00');
  });

  it('validates Indian RTO vehicle numbers and generates NIC E-Way Bill v1.03 JSON for invoices >= 50,000', () => {
    expect(isValidIndianVehicleNumber('KA01AB1234')).toBe(true);
    expect(isValidIndianVehicleNumber('DL 01 C 9988')).toBe(true);
    expect(isValidIndianVehicleNumber('22BH1234AA')).toBe(true);
    expect(isValidIndianVehicleNumber('INVALID123')).toBe(false);

    const bigInv: GSTInvoice = { ...DEMO_INVOICES[0], grandTotal: 55000 };
    expect(isEWayBillRequired(DEMO_INVOICES[0])).toBe(false);
    expect(isEWayBillRequired(bigInv)).toBe(true);

    const eway = buildEWayBillJson(bigInv, DEFAULT_DEMO_COMPANY_SETTINGS, {
      transMode: '1',
      transDistanceKm: 120,
      transporterName: 'VRL Logistics',
      vehicleNo: 'ka-01-ab-1234',
      fromPincode: '560058',
      toPincode: '560038'
    });
    expect(eway.version).toBe('1.0.0621');
    const bills = eway.billLists as Array<{ vehicleNo: string; totInvValue: number; docDate: string }>;
    expect(bills[0].vehicleNo).toBe('KA01AB1234');
    expect(bills[0].totInvValue).toBe(55000);
    expect(bills[0].docDate).toBe('02/11/2026');
  });

  it('consolidates billed + free SKU quantities across multiple dispatched route stops into a Van Load Pick Sheet', () => {
    const inv1: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-r1',
      invoiceNumber: 'INV/101',
      grandTotal: 2000,
      lines: [
        {
          skuId: 'sku-01', skuName: 'FreshGlow Bath Soap', hsnCode: '34011190',
          qty: 10, freeQty: 1, unitPrice: 134, discountPercent: 0, discountAmount: 0,
          taxableValue: 1340, gstRate: 18, cessRate: 0, cgstAmount: 120.6, sgstAmount: 120.6,
          igstAmount: 0, cessAmount: 0, lineTotal: 1581.2
        }
      ]
    };
    const inv2: GSTInvoice = {
      ...inv1,
      id: 'inv-r2',
      invoiceNumber: 'INV/102',
      grandTotal: 3000,
      lines: [
        { ...inv1.lines[0], qty: 5, freeQty: 0 }
      ]
    };
    const deliveries: DeliveryAssignment[] = [
      { id: 'd1', invoiceId: 'inv-r1', invoiceNumber: 'INV/101', retailerId: 'ret-01', retailerName: 'Mart A', routeName: 'East Van', assignedTo: 'Ramesh', invoiceAmount: 2000, status: 'DISPATCHED', cashCollected: 0, updatedAt: '' },
      { id: 'd2', invoiceId: 'inv-r2', invoiceNumber: 'INV/102', retailerId: 'ret-02', retailerName: 'Mart B', routeName: 'East Van', assignedTo: 'Ramesh', invoiceAmount: 3000, status: 'DISPATCHED', cashCollected: 0, updatedAt: '' }
    ];

    const sheet = buildVanLoadSheet('East Van', deliveries, [inv1, inv2], DEMO_PRODUCTS);
    expect(sheet.stopCount).toBe(2);
    expect(sheet.totalInvoiceValue).toBe(5000);
    expect(sheet.skuRows).toHaveLength(1);
    expect(sheet.skuRows[0]).toMatchObject({ billedQty: 15, freeQty: 1, totalPickQty: 16 });
  });
});
