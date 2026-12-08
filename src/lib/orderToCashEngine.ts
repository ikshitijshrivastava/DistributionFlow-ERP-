import { GSTInvoice, Retailer } from '../types/domain';
import { round2 } from './gstEngine';

export interface CreditCheckResult {
  allowed: boolean;
  creditLimit: number;
  currentOutstanding: number;
  projectedOutstanding: number;
  excessAmount: number;
}

export function checkRetailerCreditLimit(
  retailer: Retailer,
  newOrderAmount: number
): CreditCheckResult {
  const projectedOutstanding = round2(retailer.outstandingBalance + newOrderAmount);
  const excessAmount = round2(Math.max(0, projectedOutstanding - retailer.creditLimit));
  return {
    allowed: projectedOutstanding <= retailer.creditLimit,
    creditLimit: retailer.creditLimit,
    currentOutstanding: retailer.outstandingBalance,
    projectedOutstanding,
    excessAmount
  };
}

export interface AgeingBuckets {
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  totalOutstanding: number;
}

export function calculateAgeingBuckets(
  invoices: GSTInvoice[],
  asOfDate: string = new Date().toISOString().slice(0, 10)
): AgeingBuckets {
  const refTime = new Date(asOfDate).getTime();
  const msPerDay = 1000 * 60 * 60 * 24;

  const buckets: AgeingBuckets = {
    bucket0to30: 0,
    bucket31to60: 0,
    bucket61to90: 0,
    bucket90Plus: 0,
    totalOutstanding: 0
  };

  for (const inv of invoices) {
    if (inv.balanceDue <= 0) continue;
    const invTime = new Date(inv.invoiceDate).getTime();
    const ageDays = Math.max(0, Math.floor((refTime - invTime) / msPerDay));

    if (ageDays <= 30) buckets.bucket0to30 = round2(buckets.bucket0to30 + inv.balanceDue);
    else if (ageDays <= 60) buckets.bucket31to60 = round2(buckets.bucket31to60 + inv.balanceDue);
    else if (ageDays <= 90) buckets.bucket61to90 = round2(buckets.bucket61to90 + inv.balanceDue);
    else buckets.bucket90Plus = round2(buckets.bucket90Plus + inv.balanceDue);

    buckets.totalOutstanding = round2(buckets.totalOutstanding + inv.balanceDue);
  }

  return buckets;
}

export function applyPaymentToInvoices(
  invoices: GSTInvoice[],
  retailerId: string,
  paymentAmount: number
): { updatedInvoices: GSTInvoice[]; unallocatedAmount: number } {
  let remaining = round2(paymentAmount);
  const sortedIds = invoices
    .filter((i) => i.retailerId === retailerId && i.balanceDue > 0)
    .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate))
    .map((i) => i.id);

  const allocationMap = new Map<string, number>();
  for (const id of sortedIds) {
    if (remaining <= 0) break;
    const inv = invoices.find((i) => i.id === id)!;
    const pay = round2(Math.min(inv.balanceDue, remaining));
    allocationMap.set(id, pay);
    remaining = round2(remaining - pay);
  }

  const updatedInvoices = invoices.map((inv) => {
    const paidNow = allocationMap.get(inv.id);
    if (!paidNow) return inv;
    const newAmountPaid = round2(inv.amountPaid + paidNow);
    const newBalanceDue = round2(inv.grandTotal - newAmountPaid);
    return {
      ...inv,
      amountPaid: newAmountPaid,
      balanceDue: newBalanceDue,
      status: newBalanceDue <= 0 ? ('PAID' as const) : ('PARTIAL' as const)
    };
  });

  return { updatedInvoices, unallocatedAmount: remaining };
}
