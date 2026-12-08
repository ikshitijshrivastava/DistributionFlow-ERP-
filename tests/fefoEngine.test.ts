import { describe, it, expect } from 'vitest';
import { allocateStockFEFO, getNearExpiryBatches, getReorderSuggestions } from '../src/lib/fefoEngine';
import { InventoryBatch, ProductSKU } from '../src/types/domain';

const sampleBatches: InventoryBatch[] = [
  { id: 'b-exp', skuId: 'sku-1', warehouseId: 'wh-1', batchNumber: 'EXPIRED', mfgDate: '2025-01-01', expiryDate: '2026-01-01', qtyAvailable: 50, mrp: 100, purchasePrice: 70, sellingPrice: 85 },
  { id: 'b-late', skuId: 'sku-1', warehouseId: 'wh-1', batchNumber: 'LATE', mfgDate: '2026-05-01', expiryDate: '2027-06-01', qtyAvailable: 100, mrp: 100, purchasePrice: 70, sellingPrice: 85 },
  { id: 'b-early', skuId: 'sku-1', warehouseId: 'wh-1', batchNumber: 'EARLY', mfgDate: '2026-02-01', expiryDate: '2027-01-15', qtyAvailable: 30, mrp: 100, purchasePrice: 70, sellingPrice: 85 }
];

describe('FEFO Inventory Engine', () => {
  it('allocates earliest non-expired batch first and skips expired stock', () => {
    const res = allocateStockFEFO(sampleBatches, 'sku-1', 'wh-1', 50, '2026-12-07');
    expect(res.fulfilled).toBe(true);
    expect(res.allocations).toHaveLength(2);
    expect(res.allocations[0]).toMatchObject({ batchNumber: 'EARLY', allocatedQty: 30 });
    expect(res.allocations[1]).toMatchObject({ batchNumber: 'LATE', allocatedQty: 20 });
  });

  it('reports shortfall when requested quantity exceeds valid stock', () => {
    const res = allocateStockFEFO(sampleBatches, 'sku-1', 'wh-1', 200, '2026-12-07');
    expect(res.fulfilled).toBe(false);
    expect(res.allocatedQty).toBe(130);
    expect(res.shortfallQty).toBe(70);
  });

  it('flags near-expiry batches within threshold', () => {
    const near = getNearExpiryBatches(sampleBatches, 60, '2026-12-07');
    expect(near.map((b) => b.batchNumber)).toEqual(['EXPIRED', 'EARLY']);
  });

  it('generates reorder suggestions when valid stock is at or below reorder level', () => {
    const skus: ProductSKU[] = [
      { id: 'sku-1', skuCode: 'S1', barcode: '123', name: 'Test SKU', brand: 'B', category: 'C', principalId: 'p1', hsnCode: '3401', gstRate: 18, cessRate: 0, uom: 'BOX', mrp: 100, purchasePrice: 70, sellingPrice: 85, reorderLevel: 150, active: true }
    ];
    const suggestions = getReorderSuggestions(skus, sampleBatches, '2026-12-07');
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].currentStock).toBe(130);
  });
});
