import { describe, it, expect } from 'vitest';
import {
  applyStockAuditAdjustments,
  buildCashbookCsv,
  buildCashbookLedger,
  buildOperationalAlerts,
  computeProfitAndLoss,
  computeStockAuditVariances,
  computeWarehouseValuation,
  generateTallyPaymentVouchersXml
} from '../src/lib/cashbookAndStockAuditEngine';
import { t } from '../src/lib/i18n';
import {
  DEMO_BATCHES,
  DEMO_EXPENSES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_RETAILERS,
  DEMO_SALES_ORDERS
} from '../src/data/demoData';
import { CreditNote, GSTInvoice, PaymentReceipt, SupplierPayment } from '../src/types/domain';

describe('Phase 12: Cashbook, Net Profit P&L, Physical Stock Audit, Smart Alerts & Pan-India i18n', () => {
  it('computes Cashbook running balances separately for Cash-in-Hand and Bank/UPI accounts', () => {
    const receipts: PaymentReceipt[] = [
      { id: 'p1', receiptNumber: 'RCPT/01', retailerId: 'ret-01', amount: 10000, mode: 'UPI', referenceNo: 'U1', date: '2026-12-01', collectedBy: 'Rep' },
      { id: 'p2', receiptNumber: 'RCPT/02', retailerId: 'ret-02', amount: 2500, mode: 'CASH', referenceNo: 'C1', date: '2026-12-02', collectedBy: 'Rep' }
    ];
    const supPays: SupplierPayment[] = [
      { id: 'sp1', voucherNumber: 'PAY/01', principalId: 'pr-01', principalName: 'HCG Ltd', amount: 4000, mode: 'BANK_TRANSFER', referenceNo: 'NEFT1', date: '2026-12-05', paidBy: 'Owner' }
    ];

    // DEMO_EXPENSES: exp-01 = 3200 (UPI), exp-02 = 950 (CASH)
    const all = buildCashbookLedger(receipts, supPays, DEMO_EXPENSES, DEMO_RETAILERS, 'ALL');
    expect(all.cashBalance).toBe(1550);  // 2500 - 950
    expect(all.bankBalance).toBe(2800);  // 10000 - 4000 - 3200
    expect(all.netCashFlow).toBe(4350);  // 12500 - 8150

    const cashOnly = buildCashbookLedger(receipts, supPays, DEMO_EXPENSES, DEMO_RETAILERS, 'CASH');
    expect(cashOnly.entries).toHaveLength(2);
    expect(cashOnly.netCashFlow).toBe(1550);
    expect(buildCashbookCsv(all)).toContain('RCPT/01');

    const xml = generateTallyPaymentVouchersXml(DEMO_EXPENSES, supPays, 'Sharma & Co');
    expect(xml).toContain('<SVCURRENTCOMPANY>Sharma &amp; Co</SVCURRENTCOMPANY>');
    expect(xml).toContain('<VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>');
    expect(xml).toContain('<VOUCHERNUMBER>EXP/26-27/001</VOUCHERNUMBER>');
    expect(xml).toContain('<VOUCHERNUMBER>PAY/01</VOUCHERNUMBER>');
  });

  it('computes Distributor Profit & Loss Statement accurately with COGS and Operating Expenses', () => {
    const lineInvoice: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-pnl',
      totalTaxableValue: 13400, // 100 * 134
      lines: [
        {
          skuId: 'sku-01', skuName: 'FreshGlow Soap', hsnCode: '34011190',
          qty: 100, freeQty: 0, unitPrice: 134, discountPercent: 0, discountAmount: 0,
          taxableValue: 13400, gstRate: 18, cessRate: 0, cgstAmount: 1206, sgstAmount: 1206,
          igstAmount: 0, cessAmount: 0, lineTotal: 15812
        }
      ]
    };
    const cns: CreditNote[] = [];
    // COGS = 100 * 118 = 11800 -> Gross Profit = 1600; Expenses = 3200 + 950 = 4150 -> Net Profit = -2550
    const pnl = computeProfitAndLoss([lineInvoice], cns, DEMO_PRODUCTS, DEMO_EXPENSES);
    expect(pnl.netTaxableSales).toBe(13400);
    expect(pnl.estimatedCogs).toBe(11800);
    expect(pnl.grossProfit).toBe(1600);
    expect(pnl.totalOperatingExpenses).toBe(4150);
    expect(pnl.netProfit).toBe(-2550);
  });

  it('calculates Warehouse Valuation and reconciles Physical Stock Audit variances into ADJUSTMENT movements', () => {
    const val = computeWarehouseValuation(DEMO_BATCHES, 'br-blr-01');
    // bat-01 (35*118=4130) + bat-02 (120*118=14160) + bat-03 (28*365=10220) = 28510
    expect(val.totalUnits).toBe(183);
    expect(val.purchaseCostValue).toBe(28510);

    const { variances, netVarianceUnits, netVarianceValueINR } = computeStockAuditVariances(
      DEMO_BATCHES,
      DEMO_PRODUCTS,
      { 'bat-01': 33, 'bat-03': 30 } // -2 * 118 (-236), +2 * 365 (+730) => net 0 units, +494 INR
    );
    expect(variances).toHaveLength(2);
    expect(netVarianceUnits).toBe(0);
    expect(netVarianceValueINR).toBe(494);

    const { updatedBatches, movements } = applyStockAuditAdjustments(DEMO_BATCHES, variances, 'Warehouse Mgr');
    expect(updatedBatches.find((b) => b.id === 'bat-01')?.qtyAvailable).toBe(33);
    expect(updatedBatches.find((b) => b.id === 'bat-03')?.qtyAvailable).toBe(30);
    expect(movements).toHaveLength(2);
    expect(movements.every((m) => m.type === 'ADJUSTMENT')).toBe(true);
  });

  it('aggregates prioritized Smart Operational Alerts and translates Kannada & Tamil UI labels', () => {
    const alerts = buildOperationalAlerts({
      batches: DEMO_BATCHES,
      products: DEMO_PRODUCTS,
      retailers: [{ ...DEMO_RETAILERS[0], outstandingBalance: 300000 }], // breaches 250000 limit
      salesOrders: DEMO_SALES_ORDERS,
      invoices: DEMO_INVOICES,
      deliveries: [],
      purchaseInvoices: DEMO_PURCHASE_INVOICES,
      pendingSyncCount: 1,
      asOfDate: '2026-12-09'
    });

    expect(alerts[0].severity).toBe('CRITICAL');
    expect(alerts.some((a) => a.category === 'SYNC')).toBe(true);
    expect(alerts.some((a) => a.category === 'CREDIT')).toBe(true);
    expect(alerts.some((a) => a.category === 'EXPIRY')).toBe(true);
    expect(alerts.some((a) => a.category === 'ORDERS')).toBe(true);
    expect(alerts.some((a) => a.category === 'DISPATCH')).toBe(true);

    expect(t('kn', 'cashbook')).toBe('ಕ್ಯಾಶ್‌ಬುಕ್ ಮತ್ತು P&L');
    expect(t('ta', 'stockAudit')).toBe('இருப்பு தணிக்கை');
  });
});
