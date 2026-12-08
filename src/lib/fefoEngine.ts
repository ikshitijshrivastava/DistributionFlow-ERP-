import { InventoryBatch, ProductSKU } from '../types/domain';

export interface BatchAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  allocatedQty: number;
  sellingPrice: number;
}

export interface AllocationResult {
  fulfilled: boolean;
  requestedQty: number;
  allocatedQty: number;
  shortfallQty: number;
  allocations: BatchAllocation[];
}

/**
 * FEFO (First-Expired, First-Out) stock allocation engine.
 * Automatically skips expired batches (expiryDate < referenceDate) and zero-qty batches.
 */
export function allocateStockFEFO(
  batches: InventoryBatch[],
  skuId: string,
  warehouseId: string,
  requestedQty: number,
  referenceDate: string = new Date().toISOString().slice(0, 10)
): AllocationResult {
  if (requestedQty <= 0) {
    return { fulfilled: true, requestedQty: 0, allocatedQty: 0, shortfallQty: 0, allocations: [] };
  }

  const eligible = batches
    .filter(
      (b) =>
        b.skuId === skuId &&
        b.warehouseId === warehouseId &&
        b.qtyAvailable > 0 &&
        b.expiryDate >= referenceDate
    )
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  let remaining = requestedQty;
  const allocations: BatchAllocation[] = [];

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qtyAvailable, remaining);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      allocatedQty: take,
      sellingPrice: batch.sellingPrice
    });
    remaining -= take;
  }

  const allocatedQty = requestedQty - remaining;
  return {
    fulfilled: remaining === 0,
    requestedQty,
    allocatedQty,
    shortfallQty: remaining,
    allocations
  };
}

export function getNearExpiryBatches(
  batches: InventoryBatch[],
  withinDays: number = 60,
  referenceDate: string = new Date().toISOString().slice(0, 10)
): InventoryBatch[] {
  const ref = new Date(referenceDate);
  const cutoff = new Date(ref);
  cutoff.setDate(cutoff.getDate() + withinDays);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  return batches
    .filter((b) => b.qtyAvailable > 0 && b.expiryDate <= cutoffStr)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

export interface ReorderSuggestion {
  sku: ProductSKU;
  currentStock: number;
  reorderLevel: number;
  suggestedOrderQty: number;
}

export function getReorderSuggestions(
  skus: ProductSKU[],
  batches: InventoryBatch[],
  referenceDate: string = new Date().toISOString().slice(0, 10)
): ReorderSuggestion[] {
  const suggestions: ReorderSuggestion[] = [];

  for (const sku of skus) {
    if (!sku.active) continue;
    const validStock = batches
      .filter((b) => b.skuId === sku.id && b.qtyAvailable > 0 && b.expiryDate >= referenceDate)
      .reduce((sum, b) => sum + b.qtyAvailable, 0);

    if (validStock <= sku.reorderLevel) {
      suggestions.push({
        sku,
        currentStock: validStock,
        reorderLevel: sku.reorderLevel,
        suggestedOrderQty: Math.max(sku.reorderLevel * 2 - validStock, sku.reorderLevel)
      });
    }
  }
  return suggestions;
}
