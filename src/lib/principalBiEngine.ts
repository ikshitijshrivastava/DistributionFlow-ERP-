import {
  DistributorSnapshot,
  InventoryBatch,
  ProductPerformanceMetric,
  ProductSKU
} from '../types/domain';
import { round2 } from './gstEngine';

/**
 * Enforces cross-tenant security boundary:
 * A Principal Company can ONLY view distributors that explicitly authorized its principalId.
 */
export function filterAuthorizedDistributors(
  snapshots: DistributorSnapshot[],
  principalId: string
): DistributorSnapshot[] {
  return snapshots.filter((d) => d.authorizedPrincipalIds.includes(principalId));
}

export interface PrimaryVsSecondarySummary {
  totalPrimarySales: number;
  totalSecondarySales: number;
  totalTarget: number;
  secondaryAchievementPercent: number;
  sellThroughRatioPercent: number; // Secondary / Primary %
  totalClosingStock: number;
  totalNearExpiryStock: number;
  totalPendingClaims: number;
}

export function summarizePrincipalNetwork(
  distributors: DistributorSnapshot[]
): PrimaryVsSecondarySummary {
  let totalPrimarySales = 0;
  let totalSecondarySales = 0;
  let totalTarget = 0;
  let totalClosingStock = 0;
  let totalNearExpiryStock = 0;
  let totalPendingClaims = 0;

  for (const d of distributors) {
    totalPrimarySales = round2(totalPrimarySales + d.primarySalesMTD);
    totalSecondarySales = round2(totalSecondarySales + d.secondarySalesMTD);
    totalTarget = round2(totalTarget + d.monthlyTarget);
    totalClosingStock = round2(totalClosingStock + d.closingStockValue);
    totalNearExpiryStock = round2(totalNearExpiryStock + d.nearExpiryStockValue);
    totalPendingClaims = round2(totalPendingClaims + d.pendingClaimsAmount);
  }

  const secondaryAchievementPercent =
    totalTarget > 0 ? round2((totalSecondarySales / totalTarget) * 100) : 0;
  const sellThroughRatioPercent =
    totalPrimarySales > 0 ? round2((totalSecondarySales / totalPrimarySales) * 100) : 0;

  return {
    totalPrimarySales,
    totalSecondarySales,
    totalTarget,
    secondaryAchievementPercent,
    sellThroughRatioPercent,
    totalClosingStock,
    totalNearExpiryStock,
    totalPendingClaims
  };
}

/**
 * Computes product-level profitability, margin %, and stock velocity classification.
 */
export function analyzeProductProfitability(
  skus: ProductSKU[],
  batches: InventoryBatch[],
  unitsSoldBySku: Record<string, number>
): ProductPerformanceMetric[] {
  return skus.map((sku) => {
    const unitsSold = Math.max(0, unitsSoldBySku[sku.id] ?? 0);
    const revenue = round2(unitsSold * sku.sellingPrice);
    const costOfGoods = round2(unitsSold * sku.purchasePrice);
    const grossMargin = round2(revenue - costOfGoods);
    const marginPercent = revenue > 0 ? round2((grossMargin / revenue) * 100) : 0;
    const currentStockUnits = batches
      .filter((b) => b.skuId === sku.id && b.qtyAvailable > 0)
      .reduce((sum, b) => sum + b.qtyAvailable, 0);

    let stockClassification: 'FAST_MOVING' | 'SLOW_MOVING' | 'DEAD_STOCK' = 'FAST_MOVING';
    if (unitsSold === 0) stockClassification = 'DEAD_STOCK';
    else if (unitsSold < 25) stockClassification = 'SLOW_MOVING';

    return {
      skuId: sku.id,
      skuName: sku.name,
      brand: sku.brand,
      category: sku.category,
      unitsSold,
      revenue,
      costOfGoods,
      grossMargin,
      marginPercent,
      currentStockUnits,
      stockClassification
    };
  });
}

/**
 * Generates an Excel-compatible CSV string (with UTF-8 BOM) for client-side download.
 */
export function buildCsvReport(headers: string[], rows: Array<Array<string | number>>): string {
  const escapeCell = (val: string | number): string => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(','))
  ];
  return '\uFEFF' + lines.join('\r\n');
}
