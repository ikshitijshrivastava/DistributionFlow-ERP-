import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getDefaultDocumentTypeForCompany,
  getPartyRateSuggestion,
  getTaxSchemeDisclaimer,
  isCompositionOrBillOfSupplyMode,
  setPartyCustomRate
} from '../src/lib/partyPricingEngine';
import {
  buildDayCloseRecord,
  computeDayCloseSummary,
  isDateLockedByDayClose
} from '../src/lib/dayCloseEngine';
import { applyChallanDoorstepAdjustment } from '../src/lib/challanDoorstepEngine';
import {
  buildChequeRegisterSummary,
  markChequeAsDeposited
} from '../src/lib/enhancedPaymentsEngine';
import { evaluateExceptionAccess, DEFAULT_EXCEPTION_POLICIES } from '../src/lib/exceptionEngine';
import { hasPermission, isOwnerLevelRole } from '../src/lib/rbac';
import { buildEstimateChallanRecord, calculateQuickSaleTotals } from '../src/lib/quickSaleEngine';
import { StepBillingWizard } from '../src/components/StepBillingWizard';
import { DayClosePanel } from '../src/components/DayClosePanel';
import { CompanySettingsPanel } from '../src/components/CompanySettingsPanel';
import { CollectionsPanel } from '../src/components/ProcurementCollectionsPanels';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_EXPENSES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import {
  CompanySettings,
  DayCloseRecord,
  ExceptionRecord,
  GSTInvoice,
  PaymentReceipt,
  ProductSKU,
  Retailer,
  UserProfile,
  UserRole
} from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}-p28`,
    email: `${role}@p28.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-p28',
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

describe('Phase 28: Phone Step Billing, Party Pricing, Composition Mode, Cheque Register, Day Close, Owner-Accountant & Doorstep Challan CN', () => {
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

  it('supports Composition Scheme & Bill of Supply mode in Company Settings and party-wise Set-Rate-Once + Last Rate suggestions', () => {
    const compSettings: CompanySettings = {
      ...DEFAULT_DEMO_COMPANY_SETTINGS,
      taxScheme: 'COMPOSITION',
      defaultBillOfSupply: true
    };
    expect(isCompositionOrBillOfSupplyMode(compSettings)).toBe(true);
    expect(getDefaultDocumentTypeForCompany(compSettings)).toBe('BILL_OF_SUPPLY');
    expect(getTaxSchemeDisclaimer(compSettings)).toContain('Composition taxable person');

    // Last rate from invoice history when no custom price is saved yet
    const pastInv: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-past-rate',
      invoiceNumber: 'INV/26-27/099',
      invoiceDate: '2026-12-10',
      retailerId: DEMO_RETAILERS[0].id,
      lines: [
        {
          skuId: DEMO_PRODUCTS[0].id,
          skuName: DEMO_PRODUCTS[0].name,
          hsnCode: DEMO_PRODUCTS[0].hsnCode,
          qty: 5,
          freeQty: 0,
          unitPrice: 129,
          discountPercent: 0,
          discountAmount: 0,
          taxableValue: 645,
          gstRate: 18,
          cessRate: 0,
          cgstAmount: 58.05,
          sgstAmount: 58.05,
          igstAmount: 0,
          cessAmount: 0,
          lineTotal: 761.1
        }
      ]
    };
    const lastSugg = getPartyRateSuggestion(DEMO_RETAILERS[0], DEMO_PRODUCTS[0], [pastInv]);
    expect(lastSugg.source).toBe('LAST_INVOICE');
    expect(lastSugg.suggestedRate).toBe(129);

    // "Set rate once" Party Price List + Default Discount overrides last invoice rate cleanly
    const withCustomPrice = setPartyCustomRate(DEMO_RETAILERS[0], DEMO_PRODUCTS[0].id, 125, 3);
    const listSugg = getPartyRateSuggestion(withCustomPrice, DEMO_PRODUCTS[0], [pastInv]);
    expect(listSugg.source).toBe('PARTY_PRICE_LIST');
    expect(listSugg.suggestedRate).toBe(125);
    expect(listSugg.defaultDiscountPercent).toBe(3);

    // CompanySettingsPanel toggles Composition Scheme cleanly
    const savedSettings: CompanySettings[] = [];
    act(() => {
      root.render(
        <CompanySettingsPanel
          user={makeUser('owner_accountant')}
          settings={DEFAULT_DEMO_COMPANY_SETTINGS}
          onSaveSettings={(next) => { savedSettings.push(next); }}
          onNotify={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="company-tax-scheme-COMPOSITION"]') as HTMLButtonElement).click();
    });
    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Save'));
    act(() => { saveBtn?.click(); });
    expect(savedSettings).toHaveLength(1);
    expect(savedSettings[0].taxScheme).toBe('COMPOSITION');
    expect(savedSettings[0].defaultBillOfSupply).toBe(true);
  });

  it('grants combined Owner-Accountant role full permissions & direct self-approval with zero extra approval steps', () => {
    const oa = makeUser('owner_accountant');
    expect(isOwnerLevelRole(oa.role)).toBe(true);
    expect(hasPermission(oa, 'manage_team')).toBe(true);
    expect(hasPermission(oa, 'approve_stock_adjustment')).toBe(true);
    expect(hasPermission(oa, 'generate_gst_invoice')).toBe(true);
    expect(hasPermission(oa, 'view_audit_logs')).toBe(true);

    // Self-approves even BLOCKED staff exceptions immediately with no extra approval step
    const dec = evaluateExceptionAccess('owner_accountant', 'EXPIRED_BATCH', {
      ...DEFAULT_EXCEPTION_POLICIES,
      EXPIRED_BATCH: 'BLOCKED'
    });
    expect(dec.action).toBe('OWNER_SELF_APPROVE');
    expect(dec.canProceedImmediately).toBe(true);
    expect(dec.buttonLabel).toBe('Proceed and approve myself');
  });

  it('walks through the 4-step Phone Billing Wizard (Customer -> Items with Unit Chips & Last Rate -> Review with Inline Exception -> Save & Share)', async () => {
    const boxSku: ProductSKU = {
      ...DEMO_PRODUCTS[0],
      id: 'sku-step-box',
      uom: 'PCS',
      purchaseUom: 'BOX',
      conversionFactor: 12,
      purchasePrice: 30,
      sellingPrice: 36,
      mrp: 45
    };
    const partyWithRate: Retailer = {
      ...DEMO_RETAILERS[0],
      customPrices: { 'sku-step-box': 34 },
      defaultDiscountPercent: 2
    };
    const completedCalls: Array<{ paymentMode: string; grandTotal: number }> = [];

    act(() => {
      root.render(
        <StepBillingWizard
          user={makeUser('owner_accountant')}
          lang="en"
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={[partyWithRate]}
          products={[boxSku]}
          batches={[{ ...DEMO_BATCHES[0], skuId: 'sku-step-box', qtyAvailable: 500, expiryDate: '2028-01-01' }]}
          schemes={[]}
          invoices={[]}
          estimates={[]}
          onCompleteQuickSale={async ({ invoiceDraft, paymentMode }) => {
            completedCalls.push({ paymentMode, grandTotal: invoiceDraft.grandTotal });
            return { ...invoiceDraft, invoiceNumber: 'INV/STEP/001', status: 'PAID', amountPaid: invoiceDraft.grandTotal, balanceDue: 0 };
          }}
          onSaveEstimate={() => {}}
          onNotify={() => {}}
        />
      );
    });

    // Step 1: Select recent customer -> jumps to Step 2
    expect(container.querySelector('[data-testid="step-billing-step-1"]')).not.toBeNull();
    act(() => {
      (container.querySelector(`[data-testid="step-recent-cust-${partyWithRate.id}"]`) as HTMLButtonElement).click();
    });

    // Step 2: Verify Party Rate suggestion pill, add item, switch to BOX unit chip, go to Step 3
    expect(container.querySelector('[data-testid="step-billing-step-2"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="last-rate-suggestion-sku-step-box"]')?.textContent).toContain('34.00');
    act(() => {
      (container.querySelector('[data-testid="step-add-sku-step-box"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="step-unit-chip-sku-step-box-BOX"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="step-goto-review-btn"]') as HTMLButtonElement).click();
    });

    // Step 3: Select UPI payment mode and Save -> lands on Step 4 (Save & Share)
    expect(container.querySelector('[data-testid="step-billing-step-3"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="step-paymode-UPI"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="step-save-bill-btn"]') as HTMLButtonElement).click();
    });

    expect(completedCalls).toHaveLength(1);
    expect(completedCalls[0].paymentMode).toBe('UPI');
    expect(container.querySelector('[data-testid="step-billing-step-4"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="step4-download-pdf-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="step4-whatsapp-pdf-btn"]')).not.toBeNull();
  });

  it('tracks full Cheque Register states (Post-Dated -> Deposited -> Cleared / Bounced with charges) and renders filter tabs', () => {
    const pdc: PaymentReceipt = {
      id: 'chq-1',
      receiptNumber: 'RCPT/CHQ/1',
      retailerId: DEMO_RETAILERS[0].id,
      amount: 10000,
      mode: 'CHEQUE',
      referenceNo: 'CHQ-112233',
      date: '2026-12-17',
      chequeDate: '2026-12-28',
      chequeStatus: 'POST_DATED',
      collectedBy: 'Owner',
      collectedByUid: 'u-1',
      reconciliationStatus: 'PENDING_RECONCILIATION'
    };
    const deposited = markChequeAsDeposited({ receipt: pdc, depositedBy: 'Owner', depositedDate: '2026-12-28' });
    expect(deposited.chequeStatus).toBe('DEPOSITED');
    expect(deposited.notes).toContain('Deposited on 2026-12-28');

    const bounced: PaymentReceipt = {
      ...pdc,
      id: 'chq-2',
      chequeStatus: 'BOUNCED',
      reconciliationStatus: 'REVERSED',
      bounceReason: 'Insufficient funds',
      bounceCharges: 350
    };

    const reg = buildChequeRegisterSummary([pdc, deposited, bounced], 'ALL');
    expect(reg.postDatedCount).toBe(1);
    expect(reg.depositedCount).toBe(1);
    expect(reg.bouncedCount).toBe(1);
    expect(reg.totalBounceCharges).toBe(350);

    const depositedIds: string[] = [];
    act(() => {
      root.render(
        <CollectionsPanel
          user={makeUser('owner_accountant')}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          retailers={DEMO_RETAILERS}
          invoices={DEMO_INVOICES}
          payments={[pdc, bounced]}
          ageing={{ bucket0to30: 0, bucket31to60: 0, bucket61to90: 0, bucket90Plus: 0, totalOutstanding: 0 }}
          payRetailerId={DEMO_RETAILERS[0].id}
          setPayRetailerId={() => {}}
          payAmount={5000}
          setPayAmount={() => {}}
          payMode="CHEQUE"
          setPayMode={() => {}}
          payRef="CHQ-9"
          setPayRef={() => {}}
          onRecordPayment={() => {}}
          onReconcilePendingReceipt={() => {}}
          onMarkChequeDeposited={(r) => { depositedIds.push(r.id); }}
          onMarkChequeCleared={() => {}}
          onMarkChequeBounced={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="cheque-filter-POST_DATED"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="cheque-filter-DEPOSITED"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="cheque-filter-BOUNCED"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="mark-cheque-deposited-chq-1"]') as HTMLButtonElement).click();
    });
    expect(depositedIds).toEqual(['chq-1']);
  });

  it('computes Day Close summary (Cash in hand vs System, UPI, Credit, Pending Exceptions) and locks the day with Owner Note', () => {
    const today = new Date().toISOString().slice(0, 10);
    const todayInv: GSTInvoice = { ...DEMO_INVOICES[0], invoiceDate: today, grandTotal: 15000, balanceDue: 5000, status: 'PARTIAL' };
    const cashPay: PaymentReceipt = {
      id: 'p-cash', receiptNumber: 'R1', retailerId: 'ret-01', amount: 6000, mode: 'CASH',
      referenceNo: 'CASH-1', date: today, collectedBy: 'Owner', collectedByUid: 'u-1', reconciliationStatus: 'RECONCILED'
    };
    const upiPay: PaymentReceipt = {
      id: 'p-upi', receiptNumber: 'R2', retailerId: 'ret-01', amount: 4000, mode: 'UPI',
      referenceNo: 'UPI-1', date: today, collectedBy: 'Owner', collectedByUid: 'u-1', reconciliationStatus: 'RECONCILED'
    };
    const cashExp = { ...DEMO_EXPENSES[0], date: today, paymentMode: 'CASH' as const, amount: 800 };
    const openExc: ExceptionRecord = {
      id: 'exc-dc-1', type: 'NEGATIVE_STOCK', title: 'Neg', problemSummary: 'Short', reason: 'Stock not entered yet',
      entityType: 'invoice', entityId: 'inv-1', status: 'APPROVED', resolved: false,
      requestedBy: 'Owner', requestedByUid: 'u-1', requestedByRole: 'owner_accountant', createdAt: `${today}T09:00:00Z`, date: today
    };

    const summary = computeDayCloseSummary({
      date: today,
      invoices: [todayInv],
      payments: [cashPay, upiPay],
      expenses: [cashExp],
      exceptions: [openExc]
    });
    expect(summary.systemCashINR).toBe(5200); // 6000 - 800
    expect(summary.upiTotalINR).toBe(4000);
    expect(summary.creditGivenINR).toBe(5000);
    expect(summary.pendingExceptionsCount).toBe(1);

    const lockedRec = buildDayCloseRecord({
      summary,
      cashInHandINR: 5150,
      ownerNote: '₹50 coin variance noted',
      user: makeUser('owner_accountant')
    });
    expect(lockedRec.cashVarianceINR).toBe(-50);
    expect(isDateLockedByDayClose([lockedRec], today)?.locked).toBe(true);

    // DayClosePanel UI Lock flow
    const lockedList: DayCloseRecord[] = [];
    act(() => {
      root.render(
        <DayClosePanel
          user={makeUser('owner_accountant')}
          invoices={[todayInv]}
          payments={[cashPay, upiPay]}
          expenses={[cashExp]}
          exceptions={[openExc]}
          dayCloses={[]}
          onLockDayClose={(r) => { lockedList.push(r); }}
          onNotify={() => {}}
        />
      );
    });
    act(() => {
      setNativeInputValue(container.querySelector('input[aria-label="Owner Closing Note"]') as HTMLInputElement, 'Drawer tallied and locked');
    });
    act(() => {
      (container.querySelector('[data-testid="lock-day-close-btn"]') as HTMLButtonElement).click();
    });
    expect(lockedList).toHaveLength(1);
    expect(lockedList[0].ownerNote).toBe('Drawer tallied and locked');
  });

  it('edits rate & quantity on a Delivery Challan for doorstep short/damage and auto-creates a GST Credit Note', () => {
    const calc = calculateQuickSaleTotals({
      items: [{ sku: DEMO_PRODUCTS[0], qty: 10, customRate: 134 }],
      documentType: 'TAX_INVOICE',
      sellerStateCode: '29',
      buyerStateCode: '29'
    });
    const challan = buildEstimateChallanRecord({
      estimateNumber: 'DC/26-27/001',
      documentLabel: 'DELIVERY_CHALLAN',
      retailer: DEMO_RETAILERS[0],
      sellerStateCode: '29',
      warehouseId: 'br-blr-01',
      date: '2026-12-17',
      totals: calc,
      createdBy: 'Owner'
    });
    const linkedInvoice: GSTInvoice = {
      id: 'inv-ch-1',
      invoiceNumber: 'INV/26-27/120',
      salesOrderId: challan.id,
      retailerId: DEMO_RETAILERS[0].id,
      retailerName: DEMO_RETAILERS[0].name,
      sellerStateCode: '29',
      buyerStateCode: '29',
      supplyType: 'INTRA_STATE',
      invoiceDate: '2026-12-17',
      dueDate: '2027-01-01',
      lines: calc.lines,
      totalTaxableValue: calc.totalTaxableValue,
      totalCgst: calc.totalCgst,
      totalSgst: calc.totalSgst,
      totalIgst: 0,
      totalCess: 0,
      roundOff: calc.roundOff,
      grandTotal: calc.grandTotal,
      amountPaid: 0,
      balanceDue: calc.grandTotal,
      status: 'UNPAID'
    };

    // 2 units damaged at the door -> deliveredQty = 8, rate adjusted slightly to 130
    const res = applyChallanDoorstepAdjustment({
      challan,
      edits: [{ skuId: DEMO_PRODUCTS[0].id, deliveredQty: 8, adjustedRate: 130 }],
      reasonCode: 'DAMAGED_AT_DOOR',
      notes: '2 boxes crushed during van unloading',
      actorName: 'Owner',
      linkedInvoice,
      creditNoteNumber: 'CN/DOOR/001',
      date: '2026-12-17'
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.shortQtyBySku[DEMO_PRODUCTS[0].id]).toBe(2);
    expect(res.updatedChallan.lines[0].qty).toBe(8);
    expect(res.updatedChallan.lines[0].unitPrice).toBe(130);
    expect(res.autoCreditNote).not.toBeNull();
    expect(res.autoCreditNote?.creditNoteNumber).toBe('CN/DOOR/001');
    expect(res.autoCreditNote?.reason).toBe('DAMAGE_CLAIM');
    expect(res.autoCreditNote?.totalCredit).toBeGreaterThan(0);
    expect(res.updatedChallan.linkedCreditNoteNumber).toBe('CN/DOOR/001');
  });
});
