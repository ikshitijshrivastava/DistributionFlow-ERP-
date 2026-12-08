import { describe, it, expect } from 'vitest';
import {
  filterAuthorizedDistributors,
  summarizePrincipalNetwork,
  analyzeProductProfitability,
  buildCsvReport
} from '../src/lib/principalBiEngine';
import { DEMO_DISTRIBUTOR_SNAPSHOTS, DEMO_PRODUCTS, DEMO_BATCHES } from '../src/data/demoData';

describe('Phase 4: Principal Company Portal & BI Analytics', () => {
  it('enforces cross-tenant authorization boundary for principal companies', () => {
    const pr1 = filterAuthorizedDistributors(DEMO_DISTRIBUTOR_SNAPSHOTS, 'pr-01');
    expect(pr1.map((d) => d.tenantId)).toEqual(['tenant-sharma-blr', 'tenant-kaveri-mys']);
    expect(pr1.some((d) => d.tenantId === 'tenant-chennai-unauth')).toBe(false);
  });

  it('summarizes primary vs secondary sales and sell-through ratio accurately', () => {
    const pr1 = filterAuthorizedDistributors(DEMO_DISTRIBUTOR_SNAPSHOTS, 'pr-01');
    const summary = summarizePrincipalNetwork(pr1);
    expect(summary.totalPrimarySales).toBe(2030000);
    expect(summary.totalSecondarySales).toBe(1810000);
    expect(summary.sellThroughRatioPercent).toBe(89.16);
    expect(summary.totalPendingClaims).toBe(27700);
  });

  it('calculates product profitability, margin % and stock velocity classification', () => {
    const metrics = analyzeProductProfitability(DEMO_PRODUCTS, DEMO_BATCHES, {
      'sku-01': 100,
      'sku-02': 0
    });
    expect(metrics[0]).toMatchObject({
      skuId: 'sku-01',
      revenue: 13400,
      costOfGoods: 11800,
      grossMargin: 1600,
      stockClassification: 'FAST_MOVING'
    });
    expect(metrics[1]).toMatchObject({
      skuId: 'sku-02',
      revenue: 0,
      stockClassification: 'DEAD_STOCK'
    });
  });

  it('generates UTF-8 BOM Excel-compatible CSV report with proper escaping', () => {
    const csv = buildCsvReport(['Name', 'Value'], [['Sharma, Ltd', 5000]]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Sharma, Ltd",5000');
  });
});
