import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applySameDayInvoiceEdit,
  buildEstimateChallanRecord,
  calculateQuickSaleTotals,
  canSameDayEditOrCancelInvoice,
  convertEstimateToInvoiceDraft,
  createWalkInCashRetailer
} from '../src/lib/quickSaleEngine';
import {
  applyAdvanceReceiptToOldestInvoices,
  buildEnhancedPaymentSettlement,
  detectInitialChequeStatus,
  getRetailerAdvanceCredit,
  markChequeAsBounced,
  markChequeAsCleared
} from '../src/lib/enhancedPaymentsEngine';
import { sanitizeNumericString } from '../src/lib/numericInputUtils';
import { QuickSalePanel } from '../src/components/QuickSalePanel';
import { CollectionsPanel } from '../src/components/ProcurementCollectionsPanels';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import {
  EstimateChallan,
  GSTInvoice,
  PaymentReceipt,
  Retailer,
  UserProfile
} from '../src/types/domain';

function makeOwner(): UserProfile {
  return {
    uid: 'u-owner-p24',
    email: 'owner@p24.in',
    displayName: 'Anand Owner',
    role: 'distributor_owner',
    tenantId: 'tenant-p24-qs',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 24: Quick Sale, Bill of Supply, Estimates/Challans, Same-Day Edit & Enhanced Payments', () => {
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

  it('supports Bill of Supply (0% GST), custom rate with below-cost detection, manual negative round-off, and Estimate-to-Invoice 1-tap conversion', () => {
    // Negative round-off sanitizer works cleanly
    expect(sanitizeNumericString('-0.45', true, true)).toBe('-0.45');
    expect(sanitizeNumericString('-5', false, true)).toBe('-5');

    // Bill of Supply forces 0% CGST/SGST/IGST/Cess for composition/unregistered sellers
    const bos = calculateQuickSaleTotals({
      items: [{ sku: DEMO_PRODUCTS[0], qty: 5, customRate: 130 }],
      documentType: 'BILL_OF_SUPPLY',
      sellerStateCode: '29',
      buyerStateCode: '29',
      manualRoundOff: -10
    });
    expect(bos.isTaxExemptDocument).toBe(true);
    expect(bos.totalCgst).toBe(0);
    expect(bos.totalSgst).toBe(0);
    expect(bos.totalIgst).toBe(0);
    expect(bos.totalTaxableValue).toBe(650);
    expect(bos.roundOff).toBe(-10);
    expect(bos.grandTotal).toBe(640);
    expect(bos.belowCostAlerts).toHaveLength(0);

    // Editing rate below purchasePrice (118) flags belowCostAlerts for Exception dialog
    const belowCost = calculateQuickSaleTotals({
      items: [{ sku: DEMO_PRODUCTS[0], qty: 5, customRate: 95 }],
      documentType: 'TAX_INVOICE',
      sellerStateCode: '29',
      buyerStateCode: '29'
    });
    expect(belowCost.belowCostAlerts).toHaveLength(1);
    expect(belowCost.belowCostAlerts[0].enteredRate).toBe(95);
    expect(belowCost.belowCostAlerts[0].purchasePrice).toBe(118);

    // Estimate / Challan -> 1-tap Convert to Invoice
    const walkIn = createWalkInCashRetailer('29');
    const est = buildEstimateChallanRecord({
      estimateNumber: 'EST/26-27/001',
      documentLabel: 'ESTIMATE',
      retailer: walkIn,
      sellerStateCode: '29',
      warehouseId: 'br-blr-01',
      date: '2026-12-16',
      totals: bos,
      createdBy: 'Anand Owner'
    });
    expect(est.status).toBe('OPEN');
    expect(est.grandTotal).toBe(640);

    const convertedDraft = convertEstimateToInvoiceDraft({
      estimate: est,
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      products: DEMO_PRODUCTS,
      invoiceDate: '2026-12-16'
    });
    expect(convertedDraft.documentType).toBe('TAX_INVOICE');
    expect(convertedDraft.totalCgst + convertedDraft.totalSgst).toBeGreaterThan(0);
    expect(convertedDraft.salesOrderId).toBe(est.id);
  });

  it('allows same-day edit & cancel of an UNPAID invoice with full editHistory & stock/balance sync, and locks older invoices to Credit Note', () => {
    const today = '2026-12-16';
    const taxCalc = calculateQuickSaleTotals({
      items: [{ sku: DEMO_PRODUCTS[0], qty: 10 }],
      documentType: 'TAX_INVOICE',
      sellerStateCode: '29',
      buyerStateCode: '29'
    });

    const todayUnpaidInv: GSTInvoice = {
      id: 'inv-sameday-1',
      invoiceNumber: 'INV/26-27/050',
      salesOrderId: 'so-50',
      retailerId: DEMO_RETAILERS[0].id,
      retailerName: DEMO_RETAILERS[0].name,
      sellerStateCode: '29',
      buyerStateCode: '29',
      supplyType: 'INTRA_STATE',
      invoiceDate: today,
      dueDate: '2026-12-31',
      lines: taxCalc.lines,
      totalTaxableValue: taxCalc.totalTaxableValue,
      totalCgst: taxCalc.totalCgst,
      totalSgst: taxCalc.totalSgst,
      totalIgst: 0,
      totalCess: 0,
      roundOff: taxCalc.roundOff,
      grandTotal: taxCalc.grandTotal,
      amountPaid: 0,
      balanceDue: taxCalc.grandTotal,
      status: 'UNPAID'
    };

    expect(canSameDayEditOrCancelInvoice(todayUnpaidInv, today).allowed).toBe(true);
    // Next day -> locked; must use Credit Note!
    const nextDayCheck = canSameDayEditOrCancelInvoice(todayUnpaidInv, '2026-12-17');
    expect(nextDayCheck.allowed).toBe(false);
    expect(nextDayCheck.useCreditNote).toBe(true);

    // Same-day edit reduces qty from 10 -> 6 (restocks +4 units and reduces retailer balance)
    const startBatches = [{ ...DEMO_BATCHES[0], id: 'bat-sd-1', skuId: 'sku-01', warehouseId: 'br-blr-01', qtyAvailable: 20, expiryDate: '2028-01-01' }];
    const startRetailers: Retailer[] = [{ ...DEMO_RETAILERS[0], outstandingBalance: todayUnpaidInv.grandTotal }];

    const editRes = applySameDayInvoiceEdit({
      invoice: todayUnpaidInv,
      editedItems: [{ sku: DEMO_PRODUCTS[0], qty: 6, customRate: DEMO_PRODUCTS[0].sellingPrice, discountPercent: 0 }],
      reason: 'Customer reduced quantity at dispatch counter',
      editedBy: 'Anand Owner',
      batches: startBatches,
      retailers: startRetailers,
      warehouseId: 'br-blr-01',
      todayIso: today
    });

    expect(editRes.ok).toBe(true);
    if (!editRes.ok) return;
    expect(editRes.updatedInvoice.lines[0].qty).toBe(6);
    expect(editRes.updatedInvoice.grandTotal).toBeLessThan(todayUnpaidInv.grandTotal);
    expect(editRes.updatedInvoice.editHistory).toHaveLength(1);
    expect(editRes.updatedInvoice.editHistory?.[0].previousGrandTotal).toBe(todayUnpaidInv.grandTotal);
    expect(editRes.updatedInvoice.editHistory?.[0].reason).toContain('dispatch counter');
    expect(editRes.updatedBatches[0].qtyAvailable).toBe(24); // 20 + 4 restocked!
    expect(editRes.updatedRetailer?.outstandingBalance).toBe(editRes.updatedInvoice.grandTotal);
  });

  it('handles Advance/On-Account receipts, Settlement Discount, Post-Dated Cheque clearance & Cheque Bounce reversal with FIFO auto-adjust', () => {
    const ret: Retailer = { ...DEMO_RETAILERS[0], outstandingBalance: 15000 };
    const invOld: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-old',
      invoiceDate: '2026-12-01',
      grandTotal: 10000,
      amountPaid: 0,
      balanceDue: 10000,
      status: 'UNPAID'
    };
    const invNew: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-new',
      invoiceNumber: 'INV/26-27/002',
      invoiceDate: '2026-12-10',
      grandTotal: 5000,
      amountPaid: 0,
      balanceDue: 5000,
      status: 'UNPAID'
    };

    // 1. Part payment ₹9,500 + Settlement Discount ₹500 -> fully clears ₹10,000 oldest invoice!
    const discPay = buildEnhancedPaymentSettlement({
      receiptNumber: 'RCPT/01',
      retailerId: ret.id,
      invoices: [invOld, invNew],
      retailers: [ret],
      amount: 9500,
      settlementDiscount: 500,
      receiptType: 'INVOICE_SETTLEMENT',
      mode: 'UPI',
      referenceNo: 'UTR-DISC-01',
      date: '2026-12-16',
      collectedBy: 'Owner',
      collectedByUid: 'u-1',
      directReconcile: true,
      todayIso: '2026-12-16'
    });
    expect(discPay.receipt.settlementDiscount).toBe(500);
    expect(discPay.updatedInvoices.find((i) => i.id === 'inv-old')?.status).toBe('PAID');
    expect(discPay.updatedInvoices.find((i) => i.id === 'inv-new')?.balanceDue).toBe(5000);
    expect(discPay.updatedRetailer?.outstandingBalance).toBe(5000);

    // 2. Post-Dated Cheque (chequeDate > today) held PENDING -> does NOT knock off invNew until Marked Cleared!
    expect(detectInitialChequeStatus('CHEQUE', '2026-12-25', undefined, '2026-12-16')).toBe('POST_DATED');
    const pdcPay = buildEnhancedPaymentSettlement({
      receiptNumber: 'RCPT/02',
      retailerId: ret.id,
      invoices: discPay.updatedInvoices,
      retailers: [discPay.updatedRetailer!],
      amount: 5000,
      receiptType: 'INVOICE_SETTLEMENT',
      mode: 'CHEQUE',
      referenceNo: 'CHQ-778899',
      date: '2026-12-16',
      chequeDate: '2026-12-25',
      chequeBankName: 'HDFC Bank',
      collectedBy: 'Owner',
      collectedByUid: 'u-1',
      directReconcile: true,
      todayIso: '2026-12-16'
    });
    expect(pdcPay.receipt.chequeStatus).toBe('POST_DATED');
    expect(pdcPay.receipt.reconciliationStatus).toBe('PENDING_RECONCILIATION');
    expect(pdcPay.changedInvoices).toHaveLength(0);

    // Mark Cheque Cleared -> auto-adjusts invNew to PAID!
    const cleared = markChequeAsCleared({
      receipt: pdcPay.receipt,
      invoices: discPay.updatedInvoices,
      retailers: [discPay.updatedRetailer!],
      clearedBy: 'Owner'
    });
    expect(cleared.receipt.chequeStatus).toBe('CLEARED');
    expect(cleared.receipt.reconciliationStatus).toBe('RECONCILED');
    expect(cleared.updatedInvoices.find((i) => i.id === 'inv-new')?.status).toBe('PAID');
    expect(cleared.updatedRetailer?.outstandingBalance).toBe(0);

    // Mark Cleared Cheque as BOUNCED (+ ₹250 bank charges) -> restores invNew to UNPAID & retailer balance to ₹5,250!
    const bounced = markChequeAsBounced({
      receipt: cleared.receipt,
      invoices: cleared.updatedInvoices,
      retailers: [cleared.updatedRetailer!],
      actorName: 'Owner',
      bounceReason: 'Insufficient funds',
      bounceCharges: 250
    });
    expect(bounced.bouncedReceipt.chequeStatus).toBe('BOUNCED');
    expect(bounced.bouncedReceipt.reconciliationStatus).toBe('REVERSED');
    expect(bounced.updatedInvoices.find((i) => i.id === 'inv-new')?.status).toBe('UNPAID');
    expect(bounced.updatedRetailer?.outstandingBalance).toBe(5250);

    // 3. Advance receipt ₹3,000 -> held as unallocatedAmount, then auto-adjusted to invNew!
    const adv = buildEnhancedPaymentSettlement({
      receiptNumber: 'RCPT/03',
      retailerId: ret.id,
      invoices: bounced.updatedInvoices,
      retailers: [bounced.updatedRetailer!],
      amount: 3000,
      receiptType: 'ADVANCE',
      mode: 'CASH',
      referenceNo: 'ADV-CASH-1',
      date: '2026-12-16',
      collectedBy: 'Owner',
      collectedByUid: 'u-1',
      directReconcile: true,
      todayIso: '2026-12-16'
    });
    expect(adv.receipt.unallocatedAmount).toBe(3000);
    expect(getRetailerAdvanceCredit([adv.receipt], ret.id)).toBe(3000);

    const adjusted = applyAdvanceReceiptToOldestInvoices({
      receipt: adv.receipt,
      invoices: bounced.updatedInvoices
    });
    expect(adjusted.allocatedNow).toBe(3000);
    expect(adjusted.updatedReceipt.unallocatedAmount).toBe(0);
    expect(adjusted.updatedInvoices.find((i) => i.id === 'inv-new')?.balanceDue).toBe(2000);
  });

  it('renders QuickSalePanel (Walk-in, Bill of Supply, Estimate -> Convert) and CollectionsPanel (PDC Clear, Advance, Backdated Exception)', () => {
    const savedEstimates: EstimateChallan[] = [];
    act(() => {
      root.render(
        <QuickSalePanel
          user={makeOwner()}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={[]}
          invoices={[]}
          estimates={[]}
          onCompleteQuickSale={async () => null}
          onSaveEstimate={(e) => { savedEstimates.push(e); }}
          onConvertEstimateToInvoice={async () => null}
          onNotify={() => {}}
        />
      );
    });

    // Switch to Estimate / Challan, add item, save Estimate
    act(() => {
      (container.querySelector('[data-testid="qs-doctype-ESTIMATE_CHALLAN"]') as HTMLButtonElement).click();
    });
    const addFirstItem = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('FreshGlow')
    );
    act(() => { addFirstItem?.click(); });
    act(() => {
      (container.querySelector('[data-testid="qs-complete-sale-btn"]') as HTMLButtonElement).click();
    });
    expect(savedEstimates).toHaveLength(1);
    expect(savedEstimates[0].status).toBe('OPEN');

    // Render CollectionsPanel with a Post-Dated Cheque and verify Mark Cleared button works
    const pdc: PaymentReceipt = {
      id: 'rcpt-pdc-1',
      receiptNumber: 'RCPT/PDC/01',
      retailerId: DEMO_RETAILERS[0].id,
      amount: 4000,
      mode: 'CHEQUE',
      referenceNo: 'CHQ-101',
      date: '2026-12-16',
      chequeDate: '2026-12-28',
      chequeStatus: 'POST_DATED',
      collectedBy: 'Owner',
      collectedByUid: 'u-owner-p24',
      reconciliationStatus: 'PENDING_RECONCILIATION'
    };
    const clearedIds: string[] = [];
    act(() => {
      root.render(
        <CollectionsPanel
          user={makeOwner()}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          retailers={DEMO_RETAILERS}
          payments={[pdc]}
          ageing={{ bucket0to30: 0, bucket31to60: 0, bucket61to90: 0, bucket90Plus: 0, totalOutstanding: 0 }}
          payRetailerId={DEMO_RETAILERS[0].id}
          setPayRetailerId={() => {}}
          payAmount={2000}
          setPayAmount={() => {}}
          payMode="CHEQUE"
          setPayMode={() => {}}
          payRef="CHQ-999"
          setPayRef={() => {}}
          onRecordPayment={() => {}}
          onReconcilePendingReceipt={() => {}}
          onMarkChequeCleared={(r) => { clearedIds.push(r.id); }}
          onMarkChequeBounced={() => {}}
        />
      );
    });

    expect(container.querySelector('[data-testid="cheque-details-box"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pending-cheques-section"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="mark-cheque-cleared-rcpt-pdc-1"]') as HTMLButtonElement).click();
    });
    expect(clearedIds).toEqual(['rcpt-pdc-1']);
  });
});
