import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  convertBasePriceToSelectedUomPrice,
  convertToBaseUnits,
  convertUnitPriceToBaseUnitPrice,
  formatStockWithConversion,
  formatUnitConversionBadge,
  getAvailableUnitsForSku,
  hasUnitConversion
} from '../src/lib/unitConversionEngine';
import { buildQuickPurchaseBillPayload } from '../src/lib/quickPurchaseEngine';
import { calculateQuickSaleTotals } from '../src/lib/quickSaleEngine';
import {
  buildWhatsAppInvoicePdfShareUrl,
  buildWhatsAppPaymentReminderUrl,
  computeOverdueParties
} from '../src/lib/enterpriseOpsEngine';
import { generateCryptoRandomToken } from '../src/lib/secureCodeGenerator';
import { generateInviteCode, DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { generateLicenseKey } from '../src/lib/ownerConsoleEngine';
import {
  buildPracticeStarterBundle,
  getPracticeTenantId,
  isPracticeModeEnabled,
  setPracticeModeEnabled,
  wipePracticeModeData
} from '../src/lib/practiceModeEngine';
import { QuickSalePanel } from '../src/components/QuickSalePanel';
import { QuickPurchaseBillPanel } from '../src/components/QuickPurchaseBillPanel';
import { CollectionsPanel } from '../src/components/ProcurementCollectionsPanels';
import { StockAuditPanel } from '../src/components/StockAuditPanel';
import { ExceptionsRegisterPanel } from '../src/components/ExceptionsRegisterPanel';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { ProductSKU, UserProfile } from '../src/types/domain';

function makeOwner(): UserProfile {
  return {
    uid: 'u-owner-p25',
    email: 'owner@p25.in',
    displayName: 'Anand Owner',
    role: 'distributor_owner',
    tenantId: 'tenant-p25-real',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 25: Unit Conversion (BOX->PCS), WhatsApp PDF & Overdue Reminders, Hindi/English Tablet UI, Crypto Codes & Practice Mode', () => {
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

  it('converts Buy-in-BOX to Sell-in-PCS accurately across Purchase Bills and Quick Sales', () => {
    const soapBoxToPcs: ProductSKU = {
      ...DEMO_PRODUCTS[0],
      id: 'sku-conv-1',
      uom: 'PCS',
      purchaseUom: 'BOX',
      conversionFactor: 12,
      purchasePrice: 100,
      sellingPrice: 120,
      mrp: 150
    };

    expect(hasUnitConversion(soapBoxToPcs)).toBe(true);
    expect(getAvailableUnitsForSku(soapBoxToPcs)).toEqual(['PCS', 'BOX']);
    expect(formatUnitConversionBadge(soapBoxToPcs)).toBe('1 BOX = 12 PCS');
    expect(convertToBaseUnits(5, 'BOX', soapBoxToPcs)).toBe(60);
    expect(convertUnitPriceToBaseUnitPrice(1200, 'BOX', soapBoxToPcs)).toBe(100);
    expect(convertBasePriceToSelectedUomPrice(120, 'BOX', soapBoxToPcs)).toBe(1440);
    expect(formatStockWithConversion(65, soapBoxToPcs)).toBe('65 PCS (5 BOX + 5 PCS)');

    const purchase = buildQuickPurchaseBillPayload({
      supplierInvoiceNo: 'BOX/001',
      billDate: '2026-12-16',
      supplier: DEMO_PRINCIPALS[1],
      warehouseId: 'br-blr-01',
      buyerStateCode: '29',
      lines: [{ sku: soapBoxToPcs, qty: 5, enteredUom: 'BOX', purchasePrice: 1200 }],
      actorName: 'Owner'
    });
    expect(purchase.purchaseInvoice.taxableValue).toBe(6000);
    expect(purchase.newBatches[0].qtyAvailable).toBe(60);
    expect(purchase.newBatches[0].purchasePrice).toBe(100);
    expect(purchase.stockMovements[0].quantityDelta).toBe(60);
    expect(purchase.stockMovements[0].reason).toContain('5 BOX = 60 PCS');

    const saleInBoxes = calculateQuickSaleTotals({
      items: [{ sku: soapBoxToPcs, qty: 2, selectedUom: 'BOX', customRate: 1440 }],
      documentType: 'BILL_OF_SUPPLY',
      sellerStateCode: '29',
      buyerStateCode: '29'
    });
    expect(saleInBoxes.lines[0].qty).toBe(24);
    expect(saleInBoxes.lines[0].unitPrice).toBe(120);
    expect(saleInBoxes.lines[0].soldUom).toBe('BOX');
    expect(saleInBoxes.lines[0].soldQtyInUom).toBe(2);
    expect(saleInBoxes.totalTaxableValue).toBe(2880);
  });

  it('generates WhatsApp Invoice PDF share URL and Overdue Party Payment Reminder URLs with balance + direct UPI pay link', () => {
    const pdfWaUrl = buildWhatsAppInvoicePdfShareUrl(
      DEMO_RETAILERS[0].phone,
      DEMO_INVOICES[0],
      DEFAULT_DEMO_COMPANY_SETTINGS,
      'GST-Invoice-INV-26-27-001.pdf'
    );
    expect(pdfWaUrl.startsWith('https://wa.me/919845123456?text=')).toBe(true);
    const decodedPdfWa = decodeURIComponent(pdfWaUrl);
    expect(decodedPdfWa).toContain('GST-Invoice-INV-26-27-001.pdf');
    expect(decodedPdfWa).toContain('upi://pay?');
    expect(decodedPdfWa).toContain('INV/26-27/001');

    const overdue = computeOverdueParties(DEMO_RETAILERS, DEMO_INVOICES, '2026-12-16');
    expect(overdue.length).toBeGreaterThanOrEqual(2);
    expect(overdue[0].retailer.id).toBe('ret-01');
    expect(overdue[0].maxDaysOverdue).toBeGreaterThan(20);

    const remUrl = buildWhatsAppPaymentReminderUrl(
      overdue[0].retailer.phone,
      overdue[0].retailer.name,
      overdue[0].overdueAmount,
      DEFAULT_DEMO_COMPANY_SETTINGS,
      overdue[0].maxDaysOverdue
    );
    const decodedRem = decodeURIComponent(remUrl);
    expect(decodedRem).toContain('14,800.00');
    expect(decodedRem).toContain('29 day(s) past due');
    expect(decodedRem).toContain('upi://pay?');
    expect(decodedRem).toContain('pa=sharmadist%40hdfcbank');
  });

  it('uses crypto.getRandomValues (ZERO Math.random) for 12+ character invite & license codes', () => {
    const tok = generateCryptoRandomToken(12);
    expect(tok).toHaveLength(12);

    const inv1 = generateInviteCode('DF');
    const inv2 = generateInviteCode('DF');
    expect(inv1).toMatch(/^DF-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(inv1.replace(/^DF-/, '').replace(/-/g, '')).toHaveLength(12);
    expect(inv1).not.toBe(inv2);

    const lic1 = generateLicenseKey('ENTERPRISE');
    const lic2 = generateLicenseKey('ENTERPRISE');
    expect(lic1).toMatch(/^DF-ENT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(lic1.replace(/^DF-ENT-/, '').replace(/-/g, '')).toHaveLength(12);
    expect(lic1).not.toBe(lic2);

    const secSrc = readFileSync(resolve(process.cwd(), 'src/lib/secureCodeGenerator.ts'), 'utf-8');
    expect(secSrc).toContain('cryptoApi.getRandomValues');
    expect(secSrc).not.toContain('Math.random');

    const tcSrc = readFileSync(resolve(process.cwd(), 'src/lib/teamCompanyEngine.ts'), 'utf-8');
    expect(tcSrc).not.toContain('Math.random');
  });

  it('isolates Practice Mode sample data from real tenant data and wipes cleanly in one tap', () => {
    const realTenant = 'tenant-real-888';
    const practiceTenant = getPracticeTenantId(realTenant);
    expect(practiceTenant).toBe('practice_tenant-real-888');

    window.localStorage.setItem(`${realTenant}_invoices`, '[{"id":"real-inv-1"}]');
    setPracticeModeEnabled(realTenant, true);
    window.localStorage.setItem(`${practiceTenant}_invoices`, '[{"id":"practice-inv-1"}]');
    window.localStorage.setItem(`${practiceTenant}_retailers`, '[{"id":"practice-ret-1"}]');

    expect(isPracticeModeEnabled(realTenant)).toBe(true);
    const starter = buildPracticeStarterBundle();
    expect(starter.products[0].purchaseUom).toBe('BOX');
    expect(starter.products[0].conversionFactor).toBe(12);
    expect(starter.invoices.length).toBeGreaterThan(0);

    const wipedCount = wipePracticeModeData(realTenant);
    expect(wipedCount).toBe(2);
    expect(isPracticeModeEnabled(realTenant)).toBe(false);
    expect(window.localStorage.getItem(`${practiceTenant}_invoices`)).toBeNull();
    expect(window.localStorage.getItem(`${realTenant}_invoices`)).toBe('[{"id":"real-inv-1"}]');
  });

  it('renders Quick Sale, Quick Purchase Bill, Physical Stock Count, Exceptions Register & Overdue Reminders cleanly in Hindi', () => {
    const owner = makeOwner();

    act(() => {
      root.render(
        <QuickSalePanel
          user={owner}
          lang="hi"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={[]}
          invoices={[]}
          estimates={[]}
          onCompleteQuickSale={async () => null}
          onSaveEstimate={() => {}}
          onConvertEstimateToInvoice={async () => null}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('क्विक सेल');
    expect(container.textContent).toContain('बिल ऑफ सप्लाई');
    expect(container.textContent).toContain('नकद (Cash)');

    act(() => {
      root.render(
        <QuickPurchaseBillPanel
          user={owner}
          lang="hi"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={DEMO_BRANCHES}
          principals={DEMO_PRINCIPALS}
          products={DEMO_PRODUCTS}
          purchaseInvoices={[]}
          onSaveQuickPurchaseBill={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('क्विक परचेज बिल');
    expect(container.textContent).toContain('e-Invoice QR स्कैन / अपलोड करें');

    act(() => {
      root.render(
        <CollectionsPanel
          user={owner}
          lang="hi"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          retailers={DEMO_RETAILERS}
          invoices={DEMO_INVOICES}
          payments={[]}
          ageing={{ bucket0to30: 0, bucket31to60: 14800, bucket61to90: 0, bucket90Plus: 0, totalOutstanding: 14800 }}
          payRetailerId={DEMO_RETAILERS[0].id}
          setPayRetailerId={() => {}}
          payAmount={5000}
          setPayAmount={() => {}}
          payMode="UPI"
          setPayMode={() => {}}
          payRef="UTR-1"
          setPayRef={() => {}}
          onRecordPayment={() => {}}
          onReconcilePendingReceipt={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="overdue-whatsapp-reminders-card"]')?.textContent).toContain('बकाया पार्टियां');
    expect(container.querySelector('[data-testid="overdue-wa-link-ret-01"]')?.getAttribute('href')).toContain('upi%3A%2F%2Fpay');

    act(() => {
      root.render(
        <StockAuditPanel
          user={owner}
          lang="hi"
          branches={DEMO_BRANCHES}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          onApplyAuditAdjustments={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('फिजिकल स्टॉक काउंट');
    expect(container.textContent).toContain('रैक के अनुसार गिनें');

    act(() => {
      root.render(
        <ExceptionsRegisterPanel
          user={owner}
          lang="hi"
          exceptions={[]}
          onApproveException={() => {}}
          onRejectException={() => {}}
          onToggleResolved={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('अपवाद रजिस्टर');
    expect(container.textContent).toContain('मासिक CSV डाउनलोड करें');
  });
});
