import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  ALL_EXCEPTION_TYPES,
  buildExceptionRecordAndFlag,
  buildExceptionsCsv,
  DEFAULT_EXCEPTION_POLICIES,
  detectDirectSupplierBillExceptions,
  detectInvoiceExceptions,
  evaluateExceptionAccess,
  filterExceptions,
  QUICK_PICK_EXCEPTION_REASONS,
  validateExceptionReason
} from '../src/lib/exceptionEngine';
import {
  executeInvoiceTransactionCore,
  runSimulatedTransaction,
  SimulatedTenantStoreState
} from '../src/lib/transactionEngine';
import { calculateGSTInvoice } from '../src/lib/gstEngine';
import { ExceptionOverrideDialog } from '../src/components/ExceptionOverrideDialog';
import { ExceptionsRegisterPanel } from '../src/components/ExceptionsRegisterPanel';
import { ExceptionPoliciesCard } from '../src/components/ExceptionPoliciesCard';
import { DEFAULT_DEMO_COMPANY_SETTINGS, createCleanCompanySettings } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { ExceptionPolicyMap, ExceptionRecord, GSTInvoice, InventoryBatch, UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-p22-exc',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 22: Universal Proceed-with-Exception Engine, Register, Owner Policies & Negative-Stock Override', () => {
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

  it('detects all 8 exception types accurately across billing & direct supplier bills', () => {
    expect(ALL_EXCEPTION_TYPES).toHaveLength(8);
    expect(QUICK_PICK_EXCEPTION_REASONS).toHaveLength(5);
    expect(QUICK_PICK_EXCEPTION_REASONS).toContain('Stock not entered yet');

    const line = calculateGSTInvoice([{ sku: DEMO_PRODUCTS[0], qty: 10 }], '29', '29', []).lines;

    // 1. NEGATIVE_STOCK
    const negStock = detectInvoiceExceptions({
      invoiceId: 'inv-e1',
      invoiceDate: '2026-12-16',
      todayIso: '2026-12-16',
      retailer: DEMO_RETAILERS[0],
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      warehouseId: 'br-blr-01',
      batches: [{ ...DEMO_BATCHES[0], qtyAvailable: 2, expiryDate: '2028-01-01' }],
      products: DEMO_PRODUCTS,
      lines: line,
      grandTotal: 1581
    });
    expect(negStock?.type).toBe('NEGATIVE_STOCK');

    // 2. EXPIRED_BATCH
    const expiredBatch = detectInvoiceExceptions({
      invoiceId: 'inv-e2',
      invoiceDate: '2026-12-16',
      todayIso: '2026-12-16',
      retailer: DEMO_RETAILERS[0],
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      warehouseId: 'br-blr-01',
      batches: [{ ...DEMO_BATCHES[0], qtyAvailable: 50, expiryDate: '2026-01-01' }],
      products: DEMO_PRODUCTS,
      lines: line,
      grandTotal: 1581
    });
    expect(expiredBatch?.type).toBe('EXPIRED_BATCH');

    // 3. CREDIT_LIMIT_EXCEEDED
    const creditExc = detectInvoiceExceptions({
      invoiceId: 'inv-e3',
      invoiceDate: '2026-12-16',
      todayIso: '2026-12-16',
      retailer: { ...DEMO_RETAILERS[0], creditLimit: 1000, outstandingBalance: 500 },
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      warehouseId: 'br-blr-01',
      batches: [{ ...DEMO_BATCHES[0], qtyAvailable: 100, expiryDate: '2028-01-01' }],
      products: DEMO_PRODUCTS,
      lines: line,
      grandTotal: 1581
    });
    expect(creditExc?.type).toBe('CREDIT_LIMIT_EXCEEDED');

    // 4. BELOW_COST_RATE
    const belowCostLines = calculateGSTInvoice(
      [{ sku: DEMO_PRODUCTS[0], qty: 10, unitPrice: 90 }], // purchasePrice is 118
      '29',
      '29',
      []
    ).lines;
    const belowCost = detectInvoiceExceptions({
      invoiceId: 'inv-e4',
      invoiceDate: '2026-12-16',
      todayIso: '2026-12-16',
      retailer: DEMO_RETAILERS[0],
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      warehouseId: 'br-blr-01',
      batches: [{ ...DEMO_BATCHES[0], qtyAvailable: 100, expiryDate: '2028-01-01' }],
      products: DEMO_PRODUCTS,
      lines: belowCostLines,
      grandTotal: 1062
    });
    expect(belowCost?.type).toBe('BELOW_COST_RATE');

    // 5. BACKDATED_ENTRY
    const backdated = detectInvoiceExceptions({
      invoiceId: 'inv-e5',
      invoiceDate: '2026-12-01',
      todayIso: '2026-12-16',
      retailer: DEMO_RETAILERS[0],
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      warehouseId: 'br-blr-01',
      batches: [{ ...DEMO_BATCHES[0], qtyAvailable: 100, expiryDate: '2028-01-01' }],
      products: DEMO_PRODUCTS,
      lines: line,
      grandTotal: 1581
    });
    expect(backdated?.type).toBe('BACKDATED_ENTRY');

    // 6. MISSING_GSTIN
    const missingGstin = detectInvoiceExceptions({
      invoiceId: 'inv-e6',
      invoiceDate: '2026-12-16',
      todayIso: '2026-12-16',
      retailer: DEMO_RETAILERS[0],
      companySettings: createCleanCompanySettings('Test Co', 'a@b.in'),
      warehouseId: 'br-blr-01',
      batches: [{ ...DEMO_BATCHES[0], qtyAvailable: 100, expiryDate: '2028-01-01' }],
      products: DEMO_PRODUCTS,
      lines: line,
      grandTotal: 1581
    });
    expect(missingGstin?.type).toBe('MISSING_GSTIN');

    // 7. NO_PO & 8. DUPLICATE_BILL_NUMBER
    const noPo = detectDirectSupplierBillExceptions({
      billId: 'pinv-1',
      supplierInvoiceNo: 'SUP/NEW/999',
      principalName: DEMO_PRINCIPALS[0].name,
      invoiceDate: '2026-12-16',
      grandTotal: 10000,
      existingBills: DEMO_PURCHASE_INVOICES,
      todayIso: '2026-12-16'
    });
    expect(noPo.type).toBe('NO_PO');

    const dupBill = detectDirectSupplierBillExceptions({
      billId: 'pinv-2',
      supplierInvoiceNo: DEMO_PURCHASE_INVOICES[0].supplierInvoiceNo,
      principalName: DEMO_PRINCIPALS[0].name,
      invoiceDate: '2026-12-16',
      grandTotal: 10000,
      existingBills: DEMO_PURCHASE_INVOICES,
      todayIso: '2026-12-16'
    });
    expect(dupBill.type).toBe('DUPLICATE_BILL_NUMBER');
  });

  it('enforces Owner self-approval vs Staff Allowed/Needs-Approval/Blocked policies and mandatory reason validation', () => {
    expect(validateExceptionReason('').valid).toBe(false);
    expect(validateExceptionReason('ok').valid).toBe(false);
    expect(validateExceptionReason('Stock not entered yet').valid).toBe(true);

    const policies: ExceptionPolicyMap = {
      ...DEFAULT_EXCEPTION_POLICIES,
      MISSING_GSTIN: 'ALLOWED',
      NEGATIVE_STOCK: 'NEEDS_APPROVAL',
      EXPIRED_BATCH: 'BLOCKED'
    };

    // Owner can always proceed & self-approve
    expect(evaluateExceptionAccess('distributor_owner', 'EXPIRED_BATCH', policies)).toMatchObject({
      action: 'OWNER_SELF_APPROVE',
      canProceedImmediately: true,
      buttonLabel: 'Proceed and approve myself'
    });

    // Staff follows Owner settings strictly
    expect(evaluateExceptionAccess('sales_manager', 'MISSING_GSTIN', policies)).toMatchObject({
      action: 'STAFF_ALLOWED',
      canProceedImmediately: true
    });
    expect(evaluateExceptionAccess('sales_manager', 'NEGATIVE_STOCK', policies)).toMatchObject({
      action: 'SEND_FOR_APPROVAL',
      canProceedImmediately: false,
      canSubmitForApproval: true
    });
    expect(evaluateExceptionAccess('sales_manager', 'EXPIRED_BATCH', policies)).toMatchObject({
      action: 'BLOCKED',
      canProceedImmediately: false,
      canSubmitForApproval: false
    });
  });

  it('allows negative-stock invoice transaction ONLY when an explicit NEGATIVE_STOCK exception flag with valid reason is attached', async () => {
    const batch: InventoryBatch = {
      ...DEMO_BATCHES[0],
      id: 'bat-neg-01',
      skuId: 'sku-01',
      warehouseId: 'br-blr-01',
      qtyAvailable: 4,
      expiryDate: '2028-01-01'
    };
    const state: SimulatedTenantStoreState = {
      lastInvoiceSeq: 0,
      retailers: [{ ...DEMO_RETAILERS[0], outstandingBalance: 0 }],
      batches: [batch],
      invoices: [],
      salesOrders: [],
      purchaseOrders: [],
      principals: DEMO_PRINCIPALS,
      purchaseInvoices: [],
      creditNotes: [],
      payments: [],
      paymentIdempotencyKeys: new Set<string>(),
      stockMovements: []
    };

    const gst = calculateGSTInvoice([{ sku: DEMO_PRODUCTS[0], qty: 10 }], '29', '29', []);
    const draft: Omit<GSTInvoice, 'invoiceNumber'> = {
      id: 'inv-neg-tx',
      salesOrderId: 'so-neg',
      retailerId: DEMO_RETAILERS[0].id,
      retailerName: DEMO_RETAILERS[0].name,
      sellerStateCode: '29',
      buyerStateCode: '29',
      supplyType: 'INTRA_STATE',
      invoiceDate: '2026-12-16',
      dueDate: '2026-12-31',
      lines: gst.lines,
      totalTaxableValue: gst.totalTaxableValue,
      totalCgst: gst.totalCgst,
      totalSgst: gst.totalSgst,
      totalIgst: 0,
      totalCess: 0,
      roundOff: gst.roundOff,
      grandTotal: gst.grandTotal,
      amountPaid: 0,
      balanceDue: gst.grandTotal,
      status: 'UNPAID'
    };

    // Without exception flag -> REJECTED
    await expect(
      runSimulatedTransaction(state, (tx) =>
        executeInvoiceTransactionCore(tx, {
          invoiceDraft: draft,
          invoicePrefix: 'INV/26-27/',
          warehouseId: 'br-blr-01',
          candidateBatchIds: ['bat-neg-01'],
          actorName: 'Owner'
        })
      )
    ).rejects.toThrow('Insufficient live stock');

    // With approved NEGATIVE_STOCK exception flag & mandatory reason -> SUCCEEDS and records flag on invoice + negative batch (-6)
    const owner = makeUser('distributor_owner');
    const decision = evaluateExceptionAccess(owner.role, 'NEGATIVE_STOCK', DEFAULT_EXCEPTION_POLICIES);
    const { flag } = buildExceptionRecordAndFlag({
      prompt: {
        type: 'NEGATIVE_STOCK',
        title: 'Insufficient Stock',
        problemSummary: 'Needed 10, available 4',
        entityType: 'invoice',
        entityId: draft.id
      },
      reason: 'Stock not entered yet',
      user: owner,
      decision
    });

    const out = await runSimulatedTransaction(state, (tx) =>
      executeInvoiceTransactionCore(tx, {
        invoiceDraft: draft,
        invoicePrefix: 'INV/26-27/',
        warehouseId: 'br-blr-01',
        candidateBatchIds: ['bat-neg-01'],
        actorName: owner.displayName,
        exceptionOverride: flag
      })
    );

    expect(out.invoice.exceptionOverride?.reason).toBe('Stock not entered yet');
    expect(state.batches[0].qtyAvailable).toBe(-6); // 4 - 10 = -6
    expect(state.invoices).toHaveLength(1);
  });

  it('renders ExceptionOverrideDialog, ExceptionsRegisterPanel filters/CSV & ExceptionPoliciesCard Owner toggles', async () => {
    const owner = makeUser('distributor_owner');
    const prompt = {
      type: 'NEGATIVE_STOCK' as const,
      title: 'Insufficient / Negative Warehouse Stock',
      problemSummary: 'Soap: needed 10, available 4',
      entityType: 'invoice' as const,
      entityId: 'inv-ui-1'
    };

    let confirmedReason = '';
    act(() => {
      root.render(
        <ExceptionOverrideDialog
          prompt={prompt}
          user={owner}
          policies={DEFAULT_EXCEPTION_POLICIES}
          onConfirmProceed={(r) => { confirmedReason = r; }}
          onSubmitForApproval={() => {}}
          onClose={() => {}}
        />
      );
    });

    const confirmBtn = container.querySelector('[data-testid="exception-confirm-btn"]') as HTMLButtonElement;
    expect(confirmBtn.textContent).toContain('Proceed and approve myself');
    expect(confirmBtn.disabled).toBe(true); // Disabled until mandatory reason entered!

    const quickPickBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Stock not entered yet'
    );
    expect(quickPickBtn).toBeDefined();
    act(() => {
      quickPickBtn?.click();
    });
    expect(confirmBtn.disabled).toBe(false);
    await act(async () => {
      confirmBtn.click();
    });
    expect(confirmedReason).toBe('Stock not entered yet');

    // Exceptions Register filtering & CSV export
    const records: ExceptionRecord[] = [
      {
        id: 'exc-1', type: 'NEGATIVE_STOCK', title: 'Negative Stock', problemSummary: 'Short by 6',
        reason: 'Stock not entered yet', entityType: 'invoice', entityId: 'inv-1', entityReference: 'INV/001',
        amountINR: 1581, status: 'PENDING_APPROVAL', resolved: false, requestedBy: 'Karthik Rep',
        requestedByUid: 'u-rep', requestedByRole: 'sales_manager', createdAt: '2026-12-16T10:00:00Z', date: '2026-12-16'
      },
      {
        id: 'exc-2', type: 'CREDIT_LIMIT_EXCEEDED', title: 'Credit Exceeded', problemSummary: 'Over by 5000',
        reason: 'Owner verbally approved', entityType: 'invoice', entityId: 'inv-2', entityReference: 'INV/002',
        amountINR: 9000, status: 'APPROVED', resolved: true, requestedBy: 'Anand Owner',
        requestedByUid: 'u-own', requestedByRole: 'distributor_owner', approvedBy: 'Anand Owner',
        createdAt: '2026-11-10T10:00:00Z', date: '2026-11-10'
      }
    ];

    expect(filterExceptions(records, { type: 'NEGATIVE_STOCK' })).toHaveLength(1);
    expect(filterExceptions(records, { userQuery: 'karthik' })).toHaveLength(1);
    expect(filterExceptions(records, { month: '2026-12' })).toHaveLength(1);
    expect(filterExceptions(records, { unresolvedOnly: true })).toHaveLength(1);

    const csv = buildExceptionsCsv(records);
    expect(csv).toContain('Negative / Insufficient Stock');
    expect(csv).toContain('Stock not entered yet');

    let approvedId = '';
    act(() => {
      root.render(
        <ExceptionsRegisterPanel
          user={owner}
          exceptions={records}
          onApproveException={(r) => { approvedId = r.id; }}
          onRejectException={() => {}}
          onToggleResolved={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Exceptions Register');
    const approveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Approve (1-Tap)')
    );
    expect(approveBtn).toBeDefined();
    act(() => {
      approveBtn?.click();
    });
    expect(approvedId).toBe('exc-1');

    // Owner Exception Policies Card
    const capturedPolicies: ExceptionPolicyMap[] = [];
    act(() => {
      root.render(
        <ExceptionPoliciesCard
          user={owner}
          policies={DEFAULT_EXCEPTION_POLICIES}
          onSavePolicies={(next) => { capturedPolicies.push(next); }}
          onNotify={() => {}}
        />
      );
    });
    const negRow = container.querySelector('[data-testid="policy-row-NEGATIVE_STOCK"]');
    const allowedBtn = Array.from(negRow?.querySelectorAll('button') ?? []).find((b) => b.textContent === 'Allowed');
    act(() => {
      allowedBtn?.click();
    });
    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Save Exception Rules'));
    await act(async () => {
      saveBtn?.click();
    });
    expect(capturedPolicies).toHaveLength(1);
    expect(capturedPolicies[0].NEGATIVE_STOCK).toBe('ALLOWED');

    // Verify firestore.rules enforces reason on exception flags & /exceptions collection
    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain('function hasValidExceptionFlag(data)');
    expect(rulesText).toContain('function hasExplicitExceptionReason(data, expectedType)');
    expect(rulesText).toContain('match /exceptions/{exceptionId}');
    expect(rulesText).toContain('data.exceptionOverride.reason.size() >= 5');
  });
});
