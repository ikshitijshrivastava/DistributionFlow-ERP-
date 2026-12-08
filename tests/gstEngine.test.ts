import { describe, it, expect } from 'vitest';
import { calculateGSTInvoice, evaluateTradeSchemes } from '../src/lib/gstEngine';
import { ProductSKU, TradeScheme } from '../src/types/domain';

const soapSku: ProductSKU = {
  id: 'sku-01', skuCode: 'S1', barcode: '123', name: 'Soap', brand: 'B', category: 'C',
  principalId: 'p1', hsnCode: '34011190', gstRate: 18, cessRate: 0, uom: 'BOX',
  mrp: 160, purchasePrice: 118, sellingPrice: 100, reorderLevel: 50, active: true
};

const schemes: TradeScheme[] = [
  { id: 'sch-1', name: '10+ 5% Off', skuId: 'sku-01', type: 'SLAB_DISCOUNT', minQty: 10, discountPercent: 5, active: true },
  { id: 'sch-2', name: 'Buy 10 Get 1 Free', skuId: 'sku-01', type: 'FREE_QTY', minQty: 10, freeQty: 1, active: true }
];

describe('Indian GST & Trade Schemes Engine', () => {
  it('computes Intra-State CGST + SGST (9% + 9%) with slab discount and free qty', () => {
    const res = calculateGSTInvoice([{ sku: soapSku, qty: 10 }], '29', '29', schemes);
    expect(res.supplyType).toBe('INTRA_STATE');
    expect(res.lines[0].discountPercent).toBe(5);
    expect(res.lines[0].freeQty).toBe(1);
    expect(res.totalTaxableValue).toBe(950);
    expect(res.totalCgst).toBe(85.5);
    expect(res.totalSgst).toBe(85.5);
    expect(res.totalIgst).toBe(0);
    expect(res.grandTotal).toBe(1121);
  });

  it('computes Inter-State IGST (18%) and zero CGST/SGST', () => {
    const res = calculateGSTInvoice([{ sku: soapSku, qty: 5 }], '29', '33', schemes);
    expect(res.supplyType).toBe('INTER_STATE');
    expect(res.totalTaxableValue).toBe(500);
    expect(res.totalCgst).toBe(0);
    expect(res.totalSgst).toBe(0);
    expect(res.totalIgst).toBe(90);
    expect(res.grandTotal).toBe(590);
  });

  it('scales free quantity proportionally for multiples of minQty', () => {
    const evalRes = evaluateTradeSchemes('sku-01', 25, schemes);
    expect(evalRes.freeQty).toBe(2);
    expect(evalRes.discountPercent).toBe(5);
  });
});
