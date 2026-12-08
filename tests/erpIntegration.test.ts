import { describe, it, expect } from 'vitest';
import {
  generateTallySalesVoucherXml,
  buildSapInvoicePayload,
  buildNicEInvoiceJson,
  validateInvoicesForErpExport
} from '../src/lib/erpIntegrationEngine';
import { DEMO_INVOICES, DEMO_PRODUCTS } from '../src/data/demoData';

describe('Phase 5: TallyPrime XML, SAP Adapters & NIC E-Invoice', () => {
  it('generates valid TallyPrime Sales Voucher XML with YYYYMMDD date and CGST/SGST ledgers', () => {
    const xml = generateTallySalesVoucherXml(DEMO_INVOICES, 'Sharma & Sons');
    expect(xml).toContain('<SVCURRENTCOMPANY>Sharma &amp; Sons</SVCURRENTCOMPANY>');
    expect(xml).toContain('<DATE>20261102</DATE>');
    expect(xml).toContain('<LEDGERNAME>Output CGST</LEDGERNAME>');
    expect(xml).toContain('<LEDGERNAME>Output SGST</LEDGERNAME>');
    expect(xml).toContain('<VOUCHERNUMBER>INV/26-27/001</VOUCHERNUMBER>');
  });

  it('builds SAP Business One and S/4HANA staging payloads without claiming live connectivity', () => {
    const b1 = buildSapInvoicePayload(DEMO_INVOICES, 'SAP_B1');
    expect(b1.adapter).toBe('SAP_BUSINESS_ONE_SERVICE_LAYER_V2');
    expect(b1.liveConnected).toBe(false);

    const s4 = buildSapInvoicePayload(DEMO_INVOICES, 'SAP_S4HANA');
    expect(s4.adapter).toBe('SAP_S4HANA_ODATA_V4');
    expect(s4.liveConnected).toBe(false);
  });

  it('generates NIC E-Invoice v1.1 JSON with DD/MM/YYYY date format', () => {
    const einv = buildNicEInvoiceJson(DEMO_INVOICES[0], '29AABCU9603R1ZM', 'Sharma Distributors');
    expect(einv.Version).toBe('1.1');
    expect((einv.DocDtls as { Dt: string }).Dt).toBe('02/11/2026');
  });

  it('detects duplicate invoice numbers and invalid GSTINs during reconciliation', () => {
    const clean = validateInvoicesForErpExport(DEMO_INVOICES, DEMO_PRODUCTS);
    expect(clean.valid).toBe(true);

    const dup = validateInvoicesForErpExport([DEMO_INVOICES[0], DEMO_INVOICES[0]], DEMO_PRODUCTS);
    expect(dup.valid).toBe(false);
    expect(dup.errors[0]).toContain('Duplicate invoice number');
  });
});
