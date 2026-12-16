import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildSampleEInvoiceQrJwt,
  findDuplicateEInvoiceBill,
  normalizeIndianQrDate,
  ParsedEInvoiceQr,
  parseIndianEInvoiceQr,
  suggestTaxableUnitPriceFromEInvoiceTotal
} from '../src/lib/einvoiceQrEngine';
import { computeGstinChecksumChar } from '../src/lib/indianFormat';
import { EInvoiceQrScannerModal } from '../src/components/EInvoiceQrScannerModal';
import { QuickPurchaseBillPanel } from '../src/components/QuickPurchaseBillPanel';
import { GstBillingPanel } from '../src/components/GstBillingPanel';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BRANCHES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES
} from '../src/data/demoData';
import {
  InventoryBatch,
  PrincipalCompany,
  ProductSKU,
  PurchaseInvoice,
  Retailer,
  StockMovement,
  UserProfile
} from '../src/types/domain';

function makeOwner(): UserProfile {
  return {
    uid: 'u-owner-qr',
    email: 'owner@test.in',
    displayName: 'Anand Owner',
    role: 'distributor_owner',
    tenantId: 'tenant-p23-qr',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

function setNativeInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Phase 23.1: Indian GST e-Invoice QR Code Upload & Always-Visible Inline Quick Customer on Billing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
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

  it('parses NIC IRP Signed JWT & plain JSON e-Invoice QRs, converts DD/MM/YYYY dates, detects buyer GSTIN mismatch & rejects UPI QRs', () => {
    expect(normalizeIndianQrDate('16/12/2026')).toBe('2026-12-16');
    expect(normalizeIndianQrDate('05-04-2026')).toBe('2026-04-05');
    expect(normalizeIndianQrDate('2026-12-16')).toBe('2026-12-16');

    const validSeller = `27AAACH1111A1Z${computeGstinChecksumChar('27AAACH1111A1Z')}`;
    const validBuyer = `29AABCU9603R1Z${computeGstinChecksumChar('29AABCU9603R1Z')}`;
    const jwt = buildSampleEInvoiceQrJwt({
      sellerGstin: validSeller,
      buyerGstin: validBuyer,
      docNo: 'ITC/26-27/9001',
      docDt: '16/12/2026',
      totInvVal: 23600,
      mainHsnCode: '34011190',
      itemCnt: 3,
      irn: 'f1e2d3c4b5a60718293a4b5c6d7e8f9011223344556677889900aabbccddeeff'
    });

    const parsedRes = parseIndianEInvoiceQr(jwt, validBuyer);
    expect(parsedRes.ok).toBe(true);
    if (!parsedRes.ok) return;
    expect(parsedRes.data.formatDetected).toBe('NIC_SIGNED_JWT');
    expect(parsedRes.data.sellerGstin).toBe(validSeller);
    expect(parsedRes.data.sellerGstinChecksumValid).toBe(true);
    expect(parsedRes.data.buyerGstinMismatch).toBe(false);
    expect(parsedRes.data.docNo).toBe('ITC/26-27/9001');
    expect(parsedRes.data.docDateIso).toBe('2026-12-16');
    expect(parsedRes.data.totalInvoiceValue).toBe(23600);
    expect(parsedRes.data.mainHsnCode).toBe('34011190');
    expect(parsedRes.data.itemCount).toBe(3);

    // Buyer GSTIN mismatch flagged when different from company GSTIN
    const mismatchRes = parseIndianEInvoiceQr(jwt, `33AABCH5555K1Z${computeGstinChecksumChar('33AABCH5555K1Z')}`);
    expect(mismatchRes.ok).toBe(true);
    if (mismatchRes.ok) {
      expect(mismatchRes.data.buyerGstinMismatch).toBe(true);
    }

    // Plain JSON format also supported
    const plainJson = JSON.stringify({
      SellerGstin: validSeller,
      BuyerGstin: validBuyer,
      DocNo: 'JSON/001',
      DocDt: '16/12/2026',
      TotInvVal: 11800,
      MainHsnCode: '34011190',
      Irn: '1234567890abcdef'
    });
    const jsonRes = parseIndianEInvoiceQr(plainJson, validBuyer);
    expect(jsonRes.ok).toBe(true);
    if (jsonRes.ok) {
      expect(jsonRes.data.formatDetected).toBe('PLAIN_JSON');
      expect(jsonRes.data.docNo).toBe('JSON/001');
    }

    // UPI payment QR rejected with clear helpful message
    const upiRes = parseIndianEInvoiceQr('upi://pay?pa=shop@hdfcbank&am=500.00&cu=INR');
    expect(upiRes.ok).toBe(false);
    if (!upiRes.ok) {
      expect(upiRes.error).toContain('UPI payment QR');
    }

    // Back-calculate exact pre-tax unit price & check duplicate IRN detection
    expect(suggestTaxableUnitPriceFromEInvoiceTotal(11800, 18, 1)).toBe(10000);
    const existingWithIrn: PurchaseInvoice = {
      ...DEMO_PURCHASE_INVOICES[0],
      irn: 'f1e2d3c4b5a60718293a4b5c6d7e8f9011223344556677889900aabbccddeeff'
    };
    expect(findDuplicateEInvoiceBill([existingWithIrn], existingWithIrn.irn!, 'DIFFERENT-NO')).toBeDefined();
    expect(findDuplicateEInvoiceBill([existingWithIrn], '', existingWithIrn.supplierInvoiceNo)).toBeDefined();
  });

  it('decodes and applies an e-Invoice QR in EInvoiceQrScannerModal and saves Quick Purchase Bill with IRN metadata', () => {
    const appliedQrs: ParsedEInvoiceQr[] = [];
    act(() => {
      root.render(
        <EInvoiceQrScannerModal
          companyGstin={DEFAULT_DEMO_COMPANY_SETTINGS.gstin}
          principals={DEMO_PRINCIPALS}
          existingBills={[]}
          onApplyEInvoice={(p) => { appliedQrs.push(p); }}
          onClose={() => {}}
        />
      );
    });

    const sampleBtn = container.querySelector('[data-testid="load-sample-einvoice-qr-btn"]') as HTMLButtonElement;
    act(() => { sampleBtn.click(); });
    expect(container.querySelector('[data-testid="einvoice-qr-preview"]')).not.toBeNull();
    const applyBtn = container.querySelector('[data-testid="apply-einvoice-qr-btn"]') as HTMLButtonElement;
    act(() => { applyBtn.click(); });
    expect(appliedQrs).toHaveLength(1);
    expect(appliedQrs[0].irn.length).toBeGreaterThan(20);

    // Full QuickPurchaseBillPanel flow: Scan e-Invoice QR -> Load Sample -> Apply -> Save Inline Supplier -> Auto-Fill HSN Item -> Save Bill with IRN!
    const savedBills: Array<{
      purchaseInvoice: PurchaseInvoice;
      newBatches: InventoryBatch[];
      stockMovements: StockMovement[];
      inlineSupplier?: PrincipalCompany;
      inlineProducts?: ProductSKU[];
    }> = [];

    act(() => {
      root.render(
        <QuickPurchaseBillPanel
          user={makeOwner()}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={DEMO_BRANCHES}
          principals={DEMO_PRINCIPALS}
          products={DEMO_PRODUCTS}
          purchaseInvoices={[]}
          onSaveQuickPurchaseBill={(p) => { savedBills.push(p); }}
          onNotify={() => {}}
        />
      );
    });

    const openQrBtn = container.querySelector('[data-testid="open-einvoice-qr-scanner-btn"]') as HTMLButtonElement;
    act(() => { openQrBtn.click(); });
    const modalSampleBtn = container.querySelector('[data-testid="load-sample-einvoice-qr-btn"]') as HTMLButtonElement;
    act(() => { modalSampleBtn.click(); });
    const modalApplyBtn = container.querySelector('[data-testid="apply-einvoice-qr-btn"]') as HTMLButtonElement;
    act(() => { modalApplyBtn.click(); });

    expect(container.querySelector('[data-testid="linked-einvoice-banner"]')).not.toBeNull();

    // Save pre-filled inline supplier
    const saveSupBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save & Select Supplier')
    );
    act(() => { saveSupBtn?.click(); });

    // Auto-fill item from Main HSN (34011190 matches FreshGlow Bath Soap in DEMO_PRODUCTS!)
    const autoLineBtn = container.querySelector('[data-testid="auto-add-einvoice-line-btn"]') as HTMLButtonElement;
    act(() => { autoLineBtn.click(); });

    // Save Quick Purchase Bill
    const saveBillBtn = container.querySelector('[data-testid="save-quick-purchase-btn"]') as HTMLButtonElement;
    act(() => { saveBillBtn.click(); });

    expect(savedBills).toHaveLength(1);
    expect(savedBills[0].purchaseInvoice.einvoiceQrVerified).toBe(true);
    expect(savedBills[0].purchaseInvoice.irn).toBeTruthy();
    expect(savedBills[0].purchaseInvoice.mainHsnCode).toBe('34011190');
    expect(savedBills[0].newBatches).toHaveLength(1);
  });

  it('ALWAYS shows Inline Quick Customer AND Inline Quick Item on GST Billing even when retailers=[] and products=[]', () => {
    const createdCustomers: Retailer[] = [];
    const createdProducts: ProductSKU[] = [];

    act(() => {
      root.render(
        <GstBillingPanel
          user={makeOwner()}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={[]}
          products={[]}
          batches={[]}
          schemes={[]}
          invoices={[]}
          creditNotes={[]}
          onCreateInvoice={async () => null}
          onCreateCreditNote={async () => true}
          onQuickCreateRetailer={(r) => { createdCustomers.push(r); }}
          onQuickCreateProduct={(p) => { createdProducts.push(p); }}
          onNotify={() => {}}
        />
      );
    });

    // Dead-end message MUST NOT block the screen; both inline forms are immediately visible!
    expect(container.textContent).not.toContain('Add at least one Retailer and one Product SKU in Masters');
    expect(container.querySelector('[data-testid="inline-customer-form"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="billing-inline-item-form"]')).not.toBeNull();

    // Create customer inline (name + phone only, Complete details later checked by default)
    act(() => {
      setNativeInputValue(container.querySelector('input[aria-label="Quick Customer Name"]') as HTMLInputElement, 'Surya Super Market');
      setNativeInputValue(container.querySelector('input[aria-label="Quick Customer Phone"]') as HTMLInputElement, '9845112233');
    });
    act(() => {
      (container.querySelector('[data-testid="save-inline-customer-btn"]') as HTMLButtonElement).click();
    });
    expect(createdCustomers).toHaveLength(1);
    expect(createdCustomers[0].name).toBe('Surya Super Market');
    expect(createdCustomers[0].detailsPending).toBe(true);

    // Create item inline (5 fields)
    act(() => {
      setNativeInputValue(container.querySelector('input[aria-label="Billing Quick Item Name"]') as HTMLInputElement, 'Premium Atta 5kg');
      setNativeInputValue(container.querySelector('input[aria-label="Billing Quick Item HSN"]') as HTMLInputElement, '11010000');
    });
    act(() => {
      (container.querySelector('[data-testid="save-billing-inline-item-btn"]') as HTMLButtonElement).click();
    });
    expect(createdProducts).toHaveLength(1);
    expect(createdProducts[0].name).toBe('Premium Atta 5kg');
  });
});
