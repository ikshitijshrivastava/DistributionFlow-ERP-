import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  computeGstinChecksumChar,
  isValidGSTIN,
  isValidGSTINWithChecksum,
  validateOptionalGstinWithChecksum
} from '../src/lib/indianFormat';
import {
  buildQuickPurchaseBillPayload,
  createInlineProduct,
  createInlineSupplier,
  createQuickInlineRetailer,
  getPendingDetailsRetailers
} from '../src/lib/quickPurchaseEngine';
import {
  buildRackGroups,
  computeSingleBatchPhysicalAdjustment,
  getWeeklyStockCountReminder,
  PHYSICAL_COUNT_REASONS,
  recordPhysicalStockCountCompleted,
  resetWeeklyStockCountReminderStore,
  snoozeWeeklyStockCountReminder
} from '../src/lib/physicalCountEngine';
import { QuickPurchaseBillPanel } from '../src/components/QuickPurchaseBillPanel';
import { GstBillingPanel } from '../src/components/GstBillingPanel';
import { StockAuditPanel } from '../src/components/StockAuditPanel';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_RETAILERS,
  DEMO_SCHEMES
} from '../src/data/demoData';
import {
  ExceptionRecord,
  InventoryBatch,
  PrincipalCompany,
  ProductSKU,
  PurchaseInvoice,
  Retailer,
  StockAdjustmentRequest,
  StockMovement,
  UserProfile,
  UserRole
} from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-p23-ops',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

function setNativeInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Phase 23: Quick Purchase Bill (No PO), Inline Customer Create & Tablet Physical Stock Count', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    resetWeeklyStockCountReminderStore();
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

  it('validates official Indian GSTIN Mod-36 checksum accurately while keeping legacy isValidGSTIN backward-compatible', () => {
    const validCheck = computeGstinChecksumChar('29AABCU9603R1Z');
    expect(validCheck).toBe('J');
    expect(isValidGSTINWithChecksum(`29AABCU9603R1Z${validCheck}`)).toBe(true);
    expect(isValidGSTINWithChecksum('29AABCU9603R1ZM')).toBe(false);
    expect(isValidGSTIN('29AABCU9603R1ZM')).toBe(true);

    expect(validateOptionalGstinWithChecksum('').valid).toBe(true);
    const badRes = validateOptionalGstinWithChecksum('29AABCU9603R1ZM');
    expect(badRes.valid).toBe(false);
    expect(badRes.error).toContain('Invalid GSTIN checksum digit');
    expect(validateOptionalGstinWithChecksum('29AABCU9603R1ZJ').valid).toBe(true);
  });

  it('creates inline suppliers, 5-field inline products, optional batch/expiry Quick Purchase Bills & updates stock + supplier payable', () => {
    const badSup = createInlineSupplier({ name: 'Bad GST Supplier', phone: '9845011223', gstin: '29AABCU9603R1ZM' });
    expect(badSup.ok).toBe(false);

    const okSup = createInlineSupplier({ name: 'Metro Foods Wholesale', phone: '9845011223', gstin: '29AABCU9603R1ZJ' });
    expect(okSup.ok).toBe(true);
    if (!okSup.ok) return;

    const okProd = createInlineProduct({
      name: 'Sunflower Oil 1L Pouch',
      hsnCode: '15121110',
      gstRate: 5,
      uom: 'BOX',
      price: 1200,
      principalId: okSup.supplier.id
    });
    expect(okProd.ok).toBe(true);
    if (!okProd.ok) return;
    expect(okProd.product.gstRate).toBe(5);
    expect(okProd.product.purchasePrice).toBe(1200);

    const built = buildQuickPurchaseBillPayload({
      supplierInvoiceNo: 'MFW/26-27/101',
      billDate: '2026-12-16',
      supplier: okSup.supplier,
      warehouseId: 'br-blr-01',
      buyerStateCode: '29',
      lines: [{ sku: okProd.product, qty: 10, purchasePrice: 1200 }],
      actorName: 'Owner'
    });

    expect(built.purchaseInvoice.poId).toBe('QUICK-NO-PO');
    expect(built.purchaseInvoice.taxableValue).toBe(12000);
    expect(built.purchaseInvoice.cgstAmount).toBe(300);
    expect(built.purchaseInvoice.sgstAmount).toBe(300);
    expect(built.purchaseInvoice.grandTotal).toBe(12600);
    expect(built.purchaseInvoice.balanceDue).toBe(12600);
    expect(built.newBatches).toHaveLength(1);
    expect(built.newBatches[0].qtyAvailable).toBe(10);
    expect(built.newBatches[0].batchNumber.startsWith('QB-')).toBe(true);
    expect(built.newBatches[0].expiryDate > '2026-12-16').toBe(true);
    expect(built.stockMovements).toHaveLength(1);
    expect(built.stockMovements[0].type).toBe('PURCHASE_IN');
    expect(built.stockMovements[0].quantityDelta).toBe(10);
  });

  it('renders QuickPurchaseBillPanel: inline supplier + inline item + Save updates Stock and Supplier Payable', () => {
    const savedPayloads: Array<{
      purchaseInvoice: PurchaseInvoice;
      newBatches: InventoryBatch[];
      stockMovements: StockMovement[];
      inlineSupplier?: PrincipalCompany;
      inlineProducts?: ProductSKU[];
    }> = [];

    act(() => {
      root.render(
        <QuickPurchaseBillPanel
          user={makeUser('distributor_owner')}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={DEMO_BRANCHES}
          principals={DEMO_PRINCIPALS}
          products={DEMO_PRODUCTS}
          purchaseInvoices={[]}
          onSaveQuickPurchaseBill={(p) => { savedPayloads.push(p); }}
          onNotify={() => {}}
        />
      );
    });

    const supToggle = container.querySelector('[data-testid="toggle-inline-supplier-btn"]') as HTMLButtonElement;
    act(() => { supToggle.click(); });
    act(() => {
      setNativeInputValue(container.querySelector('input[aria-label="New Supplier Name"]') as HTMLInputElement, 'Quick Traders');
      setNativeInputValue(container.querySelector('input[aria-label="New Supplier Phone"]') as HTMLInputElement, '9880011223');
      setNativeInputValue(container.querySelector('input[aria-label="New Supplier GSTIN"]') as HTMLInputElement, '29AABCU9603R1ZJ');
    });
    const saveSupBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save & Select Supplier')
    );
    act(() => { saveSupBtn?.click(); });

    const itemToggle = container.querySelector('[data-testid="toggle-inline-item-btn"]') as HTMLButtonElement;
    act(() => { itemToggle.click(); });
    act(() => {
      setNativeInputValue(container.querySelector('input[aria-label="New Item Name"]') as HTMLInputElement, 'Masala Tea 250g');
      setNativeInputValue(container.querySelector('input[aria-label="New Item HSN"]') as HTMLInputElement, '09024020');
    });
    const createItemBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Create & Add to Bill')
    );
    act(() => { createItemBtn?.click(); });

    const saveBillBtn = container.querySelector('[data-testid="save-quick-purchase-btn"]') as HTMLButtonElement;
    expect(saveBillBtn).not.toBeNull();
    act(() => { saveBillBtn.click(); });

    expect(savedPayloads).toHaveLength(1);
    expect(savedPayloads[0].inlineSupplier?.name).toBe('Quick Traders');
    expect(savedPayloads[0].inlineProducts?.[0].name).toBe('Masala Tea 250g');
    expect(savedPayloads[0].newBatches).toHaveLength(1);
    expect(savedPayloads[0].purchaseInvoice.balanceDue).toBeGreaterThan(0);
  });

  it('creates inline customers on Billing screen (name & phone only), marks Complete details later, and shows Pending Details list', () => {
    const qRet = createQuickInlineRetailer({ name: 'Annapurna Kirana', phone: '9845099111', completeDetailsLater: true });
    expect(qRet.ok).toBe(true);
    if (!qRet.ok) return;
    expect(qRet.retailer.detailsPending).toBe(true);
    expect(getPendingDetailsRetailers([qRet.retailer, ...DEMO_RETAILERS])).toHaveLength(1);

    const createdRetailers: Retailer[] = [];
    act(() => {
      root.render(
        <GstBillingPanel
          user={makeUser('distributor_owner')}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={[qRet.retailer, ...DEMO_RETAILERS]}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={DEMO_SCHEMES}
          invoices={[]}
          creditNotes={[]}
          onCreateInvoice={async () => null}
          onCreateCreditNote={async () => true}
          onQuickCreateRetailer={(r) => { createdRetailers.push(r); }}
          onEditRetailerDetails={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.querySelector('[data-testid="pending-customer-details-banner"]')?.textContent).toContain('1 Customer(s) Pending Full Details');

    const custToggle = container.querySelector('[data-testid="toggle-inline-customer-btn"]') as HTMLButtonElement;
    act(() => { custToggle.click(); });
    act(() => {
      setNativeInputValue(container.querySelector('input[aria-label="Quick Customer Name"]') as HTMLInputElement, 'Balaji General Store');
      setNativeInputValue(container.querySelector('input[aria-label="Quick Customer Phone"]') as HTMLInputElement, '9900223344');
    });
    const saveCustBtn = container.querySelector('[data-testid="save-inline-customer-btn"]') as HTMLButtonElement;
    act(() => { saveCustBtn.click(); });

    expect(createdRetailers).toHaveLength(1);
    expect(createdRetailers[0].name).toBe('Balaji General Store');
    expect(createdRetailers[0].detailsPending).toBe(true);
  });

  it('supports Physical Stock Count with 5 reasons, Count by Rack, weekly reminder, Owner self-approve via Exception dialog, and Staff routing to Owner', async () => {
    expect(PHYSICAL_COUNT_REASONS.map((r) => r.label)).toEqual([
      'Damage',
      'Theft',
      'Counting error',
      'Unrecorded purchase',
      'Unrecorded sale'
    ]);

    expect(getWeeklyStockCountReminder('tenant-p23-ops', '2026-12-16').isDue).toBe(true);
    recordPhysicalStockCountCompleted('tenant-p23-ops', '2026-12-16');
    expect(getWeeklyStockCountReminder('tenant-p23-ops', '2026-12-16').isDue).toBe(false);
    expect(getWeeklyStockCountReminder('tenant-p23-ops', '2026-12-24').isDue).toBe(true);
    snoozeWeeklyStockCountReminder('tenant-p23-ops', 7, '2026-12-24');
    expect(getWeeklyStockCountReminder('tenant-p23-ops', '2026-12-25').isDue).toBe(false);

    const rackBatches: InventoryBatch[] = [
      { ...DEMO_BATCHES[0], id: 'bat-r1', rackLocation: 'Rack A1', qtyAvailable: 35 },
      { ...DEMO_BATCHES[2], id: 'bat-r2', rackLocation: 'Rack B2', qtyAvailable: 28 }
    ];
    const racks = buildRackGroups(rackBatches, DEMO_PRODUCTS, 'ALL');
    expect(racks.map((r) => r.rackName)).toEqual(['Rack A1', 'Rack B2']);

    const adj = computeSingleBatchPhysicalAdjustment({
      batch: rackBatches[0],
      product: DEMO_PRODUCTS[0],
      countedQty: 30,
      reasonCode: 'DAMAGE',
      reasonText: 'Water damaged cartons',
      actorName: 'Owner'
    });
    expect(adj.varianceUnits).toBe(-5);
    expect(adj.movement.type).toBe('DAMAGE');
    expect(adj.updatedBatch.qtyAvailable).toBe(30);

    // 1) Owner self-approves via Exception dialog
    const appliedAudits: InventoryBatch[][] = [];
    const recordedExcs: ExceptionRecord[] = [];
    act(() => {
      root.render(
        <StockAuditPanel
          user={makeUser('distributor_owner')}
          branches={DEMO_BRANCHES}
          products={DEMO_PRODUCTS}
          batches={rackBatches}
          onApplyAuditAdjustments={(u) => { appliedAudits.push(u); }}
          onRecordException={(e) => { recordedExcs.push(e); }}
          onNotify={() => {}}
        />
      );
    });

    const rackBtn = container.querySelector('[data-testid="toggle-count-by-rack-btn"]') as HTMLButtonElement;
    act(() => { rackBtn.click(); });
    expect(container.querySelector('[data-testid="rack-filter-strip"]')?.textContent).toContain('Rack A1');
    expect(container.querySelector('[data-testid="rack-filter-strip"]')?.textContent).toContain('Rack B2');

    const countInput = container.querySelector('input[aria-label*="FreshGlow"]') as HTMLInputElement;
    act(() => { setNativeInputValue(countInput, '30'); });
    expect(container.querySelector('[data-testid="physical-diff-bat-r1"]')?.textContent).toContain('-5');

    const adjustBtn = container.querySelector('[data-testid="adjust-batch-btn-bat-r1"]') as HTMLButtonElement;
    act(() => { adjustBtn.click(); });
    expect(container.querySelector('[data-testid="exception-override-dialog"]')).not.toBeNull();
    const confirmBtn = container.querySelector('[data-testid="exception-confirm-btn"]') as HTMLButtonElement;
    expect(confirmBtn.textContent).toContain('Proceed and approve myself');
    await act(async () => { confirmBtn.click(); });

    expect(appliedAudits).toHaveLength(1);
    expect(appliedAudits[0].find((b) => b.id === 'bat-r1')?.qtyAvailable).toBe(30);
    expect(recordedExcs).toHaveLength(1);
    expect(recordedExcs[0].status).toBe('APPROVED');

    // 2) Warehouse Manager (non-Owner) routes to Owner for approval
    const submittedReqs: StockAdjustmentRequest[] = [];
    const staffExcs: ExceptionRecord[] = [];
    act(() => {
      root.render(
        <StockAuditPanel
          user={makeUser('warehouse_manager')}
          branches={DEMO_BRANCHES}
          products={DEMO_PRODUCTS}
          batches={rackBatches}
          onSubmitAdjustmentRequest={(req) => { submittedReqs.push(req); }}
          onApplyAuditAdjustments={() => {}}
          onRecordException={(e) => { staffExcs.push(e); }}
          onNotify={() => {}}
        />
      );
    });
    const staffInput = container.querySelector('input[aria-label*="FreshGlow"]') as HTMLInputElement;
    act(() => { setNativeInputValue(staffInput, '32'); });
    const staffAdjustBtn = container.querySelector('[data-testid="adjust-batch-btn-bat-r1"]') as HTMLButtonElement;
    act(() => { staffAdjustBtn.click(); });
    const staffSubmitBtn = container.querySelector('[data-testid="exception-confirm-btn"]') as HTMLButtonElement;
    expect(staffSubmitBtn.textContent).toContain('Send to Owner for Approval');
    await act(async () => { staffSubmitBtn.click(); });

    expect(submittedReqs).toHaveLength(1);
    expect(submittedReqs[0].status).toBe('PENDING');
    expect(staffExcs).toHaveLength(1);
    expect(staffExcs[0].status).toBe('PENDING_APPROVAL');
  });
});
