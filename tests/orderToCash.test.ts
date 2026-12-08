import { describe, it, expect } from 'vitest';
import { checkRetailerCreditLimit, calculateAgeingBuckets, applyPaymentToInvoices } from '../src/lib/orderToCashEngine';
import { GSTInvoice, Retailer } from '../src/types/domain';

const retailer: Retailer = {
  id: 'ret-1', name: 'Test Mart', phone: '9845123456', address: 'BLR', city: 'BLR',
  stateCode: '29', territory: 'East', segment: 'A_KEY', creditLimit: 50000, outstandingBalance: 40000, active: true
};

const makeInv = (id: string, date: string, total: number): GSTInvoice => ({
  id, invoiceNumber: id, salesOrderId: 'so', retailerId: 'ret-1', retailerName: 'Test Mart',
  sellerStateCode: '29', buyerStateCode: '29', supplyType: 'INTRA_STATE', invoiceDate: date, dueDate: date,
  lines: [], totalTaxableValue: total, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0,
  roundOff: 0, grandTotal: total, amountPaid: 0, balanceDue: total, status: 'UNPAID'
});

describe('Order-to-Cash: Credit Limit, Ageing & Payment Reconciliation', () => {
  it('flags credit limit breach accurately', () => {
    const ok = checkRetailerCreditLimit(retailer, 10000);
    expect(ok.allowed).toBe(true);
    const breach = checkRetailerCreditLimit(retailer, 15000);
    expect(breach.allowed).toBe(false);
    expect(breach.excessAmount).toBe(5000);
  });

  it('groups overdue invoices into 0-30, 31-60, 61-90 and 90+ day buckets', () => {
    const invs = [
      makeInv('i1', '2026-12-01', 1000), // 7 days
      makeInv('i2', '2026-10-25', 2000), // 44 days
      makeInv('i3', '2026-09-20', 3000), // 79 days
      makeInv('i4', '2026-08-01', 4000)  // 129 days
    ];
    const buckets = calculateAgeingBuckets(invs, '2026-12-08');
    expect(buckets.bucket0to30).toBe(1000);
    expect(buckets.bucket31to60).toBe(2000);
    expect(buckets.bucket61to90).toBe(3000);
    expect(buckets.bucket90Plus).toBe(4000);
    expect(buckets.totalOutstanding).toBe(10000);
  });

  it('reconciles partial and full payments against oldest invoices first', () => {
    const invs = [
      makeInv('old', '2026-10-01', 5000),
      makeInv('new', '2026-11-01', 8000)
    ];
    const { updatedInvoices, unallocatedAmount } = applyPaymentToInvoices(invs, 'ret-1', 7000);
    expect(unallocatedAmount).toBe(0);
    expect(updatedInvoices[0]).toMatchObject({ id: 'old', status: 'PAID', balanceDue: 0 });
    expect(updatedInvoices[1]).toMatchObject({ id: 'new', status: 'PARTIAL', amountPaid: 2000, balanceDue: 6000 });
  });
});
