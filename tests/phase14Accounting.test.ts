import { describe, it, expect } from 'vitest';
import {
  buildDoubleEntryLedger,
  buildSupplierLedger,
  buildSupplierLedgerCsv,
  computeBalanceSheet,
  computeBankReconciliation,
  computeCashFlowSummary,
  computeTrialBalance,
  createManualJournalEntry,
  createReversalJournalEntry,
  validateManualJournalEntry
} from '../src/lib/accountingEngine';
import {
  DEMO_EXPENSES,
  DEMO_INVOICES,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_RETAILERS
} from '../src/data/demoData';
import {
  BankReconciliationRecord,
  CreditNote,
  DebitNote,
  PaymentReceipt,
  SupplierPayment
} from '../src/types/domain';

const samplePayments: PaymentReceipt[] = [
  {
    id: 'rcpt-01',
    receiptNumber: 'RCPT/26-27/001',
    retailerId: 'ret-01',
    amount: 10000,
    mode: 'UPI',
    referenceNo: 'UPI-11223344',
    date: '2026-11-10',
    collectedBy: 'Anand Sharma'
  }
];

describe('Phase 14: Validated Double-Entry Accounting, Reversal Journals, Balance Sheet, Supplier Ledger & Bank Recon', () => {
  it('validates manual double-entry journal vouchers, rejects unbalanced entries, and creates exact Reversal Journals', () => {
    expect(
      validateManualJournalEntry([
        { accountCode: '1010', debit: 50000, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 50000 }
      ]).valid
    ).toBe(true);

    expect(
      validateManualJournalEntry([
        { accountCode: '1010', debit: 50000, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 49000 }
      ]).valid
    ).toBe(false);

    expect(
      validateManualJournalEntry([
        { accountCode: '1010', debit: 1000, credit: 1000 },
        { accountCode: '3000', debit: 0, credit: 0 }
      ]).valid
    ).toBe(false);

    const created = createManualJournalEntry({
      voucherNumber: 'JV/26-27/001',
      date: '2026-12-01',
      narration: 'Owner Capital Introduced',
      lines: [
        { accountCode: '1010', debit: 100000, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 100000 }
      ],
      createdBy: 'Owner'
    });
    expect(created.ok).toBe(true);
    expect(created.entry?.totalDebit).toBe(100000);

    // Reversing a posted journal zeroes its net effect while preserving immutable audit history
    const reversal = createReversalJournalEntry(created.entry!, 'REV/26-27/001', 'Entered twice', 'Accountant', '2026-12-02');
    expect(reversal.sourceType).toBe('REVERSAL_JOURNAL');
    expect(reversal.reversedEntryId).toBe(created.entry!.id);
    expect(reversal.totalDebit).toBe(100000);
    expect(reversal.totalCredit).toBe(100000);

    const tbAfterRev = computeTrialBalance([created.entry!, reversal]);
    expect(tbAfterRev.isBalanced).toBe(true);
    expect(tbAfterRev.totalDebits).toBe(0);
    expect(tbAfterRev.totalCredits).toBe(0);
  });

  it('produces a perfectly balanced Trial Balance and Balance Sheet (Assets = Liabilities + Equity)', () => {
    const manual = createManualJournalEntry({
      voucherNumber: 'JV/26-27/001',
      date: '2026-11-01',
      narration: 'Opening Capital',
      lines: [
        { accountCode: '1010', debit: 200000, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 200000 }
      ],
      createdBy: 'Owner'
    }).entry!;

    const cn: CreditNote = {
      id: 'cn-1', creditNoteNumber: 'CN/001', invoiceId: 'inv-01', invoiceNumber: 'INV/26-27/001',
      retailerId: 'ret-01', retailerName: 'Sri Venkateshwara Super Mart', reason: 'SALES_RETURN',
      date: '2026-12-04', taxableAmount: 1000, cgstAmount: 90, sgstAmount: 90, igstAmount: 0, totalCredit: 1180
    };
    const dn: DebitNote = {
      id: 'dn-1', debitNoteNumber: 'DN/001', purchaseInvoiceId: 'pinv-01', supplierInvoiceNo: 'HCG/26-27/8841',
      principalId: 'pr-01', principalName: 'Hindustan Consumer Goods Ltd', supplyType: 'INTER_STATE',
      reason: 'EXPIRY_CLAIM', date: '2026-12-05', taxableAmount: 2000, cgstAmount: 0, sgstAmount: 0, igstAmount: 360, totalDebit: 2360
    };
    const sp: SupplierPayment = {
      id: 'sp-1', voucherNumber: 'PAY/001', principalId: 'pr-01', principalName: 'Hindustan Consumer Goods Ltd',
      amount: 10000, mode: 'BANK_TRANSFER', referenceNo: 'NEFT-11', date: '2026-12-06', paidBy: 'Owner'
    };

    const ledger = buildDoubleEntryLedger({
      invoices: DEMO_INVOICES,
      creditNotes: [cn],
      payments: samplePayments,
      purchaseInvoices: DEMO_PURCHASE_INVOICES,
      debitNotes: [dn],
      supplierPayments: [sp],
      expenses: DEMO_EXPENSES,
      products: DEMO_PRODUCTS,
      manualJournals: [manual],
      openingInventoryCost: 50000
    });

    const tb = computeTrialBalance(ledger);
    expect(tb.isBalanced).toBe(true);
    expect(tb.imbalance).toBe(0);
    expect(tb.totalDebits).toBeGreaterThan(0);
    expect(tb.totalDebits).toBe(tb.totalCredits);

    const bs = computeBalanceSheet(tb);
    expect(bs.isBalanced).toBe(true);
    expect(Number((bs.totalLiabilities + bs.totalEquity).toFixed(2))).toBe(bs.totalAssets);

    const cf = computeCashFlowSummary(samplePayments, [sp], DEMO_EXPENSES);
    expect(cf.operatingCashInflows).toBe(10000);
    expect(cf.supplierOutflows).toBe(10000);
    expect(cf.expenseOutflows).toBe(4150);
    expect(cf.netOperatingCashFlow).toBe(-4150);
  });

  it('builds chronological Supplier Party Ledger and computes Bank Statement Reconciliation accurately', () => {
    const sp: SupplierPayment = {
      id: 'sp-1', voucherNumber: 'PAY/001', principalId: 'pr-01', principalName: 'Hindustan Consumer Goods Ltd',
      amount: 10000, mode: 'BANK_TRANSFER', referenceNo: 'NEFT-11', date: '2026-12-06', paidBy: 'Owner'
    };
    const dn: DebitNote = {
      id: 'dn-1', debitNoteNumber: 'DN/001', purchaseInvoiceId: 'pinv-01', supplierInvoiceNo: 'HCG/26-27/8841',
      principalId: 'pr-01', principalName: 'Hindustan Consumer Goods Ltd', supplyType: 'INTER_STATE',
      reason: 'EXPIRY_CLAIM', date: '2026-12-05', taxableAmount: 2000, cgstAmount: 0, sgstAmount: 0, igstAmount: 360, totalDebit: 2360
    };

    const sLedger = buildSupplierLedger(DEMO_PRINCIPALS[0], DEMO_PURCHASE_INVOICES, [dn], [sp]);
    expect(sLedger.totalBilledCredit).toBe(21240);
    expect(sLedger.totalSettledDebit).toBe(12360);
    expect(sLedger.closingPayable).toBe(8880);
    expect(buildSupplierLedgerCsv(sLedger)).toContain('HCG/26-27/8841');

    // Bank entries: samplePayments[0] (+10000 UPI), sp (-10000 BANK), DEMO_EXPENSES[0] (-3200 UPI) -> Book = -3200
    const clearedRec: BankReconciliationRecord = {
      id: 'cb-in-rcpt-01',
      voucherNumber: 'RCPT/26-27/001',
      date: '2026-11-10',
      cleared: true,
      bankStatementDate: '2026-11-10',
      updatedAt: '2026-12-01T00:00:00Z'
    };
    const recon = computeBankReconciliation(samplePayments, [sp], DEMO_EXPENSES, DEMO_RETAILERS, [clearedRec]);
    expect(recon.bookBankBalance).toBe(-3200);
    expect(recon.clearedBankBalance).toBe(10000);
    expect(recon.unclearedDeposits).toBe(0);
    expect(recon.unclearedPayments).toBe(13200);
    expect(recon.reconciledCount).toBe(1);
    expect(recon.pendingCount).toBe(2);
  });
});
