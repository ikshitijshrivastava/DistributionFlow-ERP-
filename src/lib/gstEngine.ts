import { GSTLineItem, ProductSKU, TradeScheme } from '../types/domain';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export interface SchemeEvaluation {
  discountPercent: number;
  freeQty: number;
  appliedSchemeName?: string;
}

export function evaluateTradeSchemes(
  skuId: string,
  qty: number,
  schemes: TradeScheme[]
): SchemeEvaluation {
  let discountPercent = 0;
  let freeQty = 0;
  let appliedSchemeName: string | undefined;

  const matching = schemes
    .filter((s) => s.active && s.skuId === skuId && qty >= s.minQty)
    .sort((a, b) => b.minQty - a.minQty);

  for (const scheme of matching) {
    if (scheme.type === 'SLAB_DISCOUNT' && scheme.discountPercent && scheme.discountPercent > discountPercent) {
      discountPercent = scheme.discountPercent;
      appliedSchemeName = scheme.name;
    }
    if (scheme.type === 'FREE_QTY' && scheme.freeQty) {
      const multiples = Math.floor(qty / scheme.minQty);
      const earned = multiples * scheme.freeQty;
      if (earned > freeQty) {
        freeQty = earned;
        appliedSchemeName = appliedSchemeName ? `${appliedSchemeName} + ${scheme.name}` : scheme.name;
      }
    }
  }

  return { discountPercent, freeQty, appliedSchemeName };
}

export interface InvoiceCalculationResult {
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
  lines: GSTLineItem[];
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  exactTotal: number;
  roundOff: number;
  grandTotal: number;
}

export function calculateGSTInvoice(
  items: Array<{ sku: ProductSKU; qty: number; unitPrice?: number; manualDiscountPercent?: number }>,
  sellerStateCode: string,
  buyerStateCode: string,
  schemes: TradeScheme[] = []
): InvoiceCalculationResult {
  const isIntraState = sellerStateCode === buyerStateCode;
  const supplyType = isIntraState ? 'INTRA_STATE' : 'INTER_STATE';

  const lines: GSTLineItem[] = items.map(({ sku, qty, unitPrice, manualDiscountPercent }) => {
    const rate = unitPrice ?? sku.sellingPrice;
    const scheme = evaluateTradeSchemes(sku.id, qty, schemes);
    const discountPercent = Math.max(manualDiscountPercent ?? 0, scheme.discountPercent);
    const grossAmount = round2(rate * qty);
    const discountAmount = round2((grossAmount * discountPercent) / 100);
    const taxableValue = round2(grossAmount - discountAmount);

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (isIntraState) {
      cgstAmount = round2((taxableValue * (sku.gstRate / 2)) / 100);
      sgstAmount = round2((taxableValue * (sku.gstRate / 2)) / 100);
    } else {
      igstAmount = round2((taxableValue * sku.gstRate) / 100);
    }

    const cessAmount = round2((taxableValue * sku.cessRate) / 100);
    const lineTotal = round2(taxableValue + cgstAmount + sgstAmount + igstAmount + cessAmount);

    return {
      skuId: sku.id,
      skuName: sku.name,
      hsnCode: sku.hsnCode,
      qty,
      freeQty: scheme.freeQty,
      unitPrice: rate,
      discountPercent,
      discountAmount,
      taxableValue,
      gstRate: sku.gstRate,
      cessRate: sku.cessRate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount,
      lineTotal
    };
  });

  const totalTaxableValue = round2(lines.reduce((s, l) => s + l.taxableValue, 0));
  const totalCgst = round2(lines.reduce((s, l) => s + l.cgstAmount, 0));
  const totalSgst = round2(lines.reduce((s, l) => s + l.sgstAmount, 0));
  const totalIgst = round2(lines.reduce((s, l) => s + l.igstAmount, 0));
  const totalCess = round2(lines.reduce((s, l) => s + l.cessAmount, 0));
  const exactTotal = round2(totalTaxableValue + totalCgst + totalSgst + totalIgst + totalCess);
  const grandTotal = Math.round(exactTotal);
  const roundOff = round2(grandTotal - exactTotal);

  return {
    supplyType,
    lines,
    totalTaxableValue,
    totalCgst,
    totalSgst,
    totalIgst,
    totalCess,
    exactTotal,
    roundOff,
    grandTotal
  };
}
