import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LocalItemSearchIndex, WorkerItemSearchClient } from '../src/lib/localSearchIndex';
import { runCsvExportInWorker } from '../src/lib/backgroundWorkerEngine';
import { loadBootShellSnapshot, saveBootShellSnapshot } from '../src/lib/bootCacheEngine';
import { getRequiredSubscriptionGroupsForTab } from '../src/lib/screenSubscriptions';
import { getPreloadedModuleKeys, preloadModuleOnce, scheduleIdlePreload } from '../src/lib/modulePreloader';
import { getBuildModeBudgetKb, isProductIncludedInBuild } from '../src/lib/productBuildMode';
import { PERFORMANCE_TARGETS_MS, runOnDeviceSpeedTest } from '../src/lib/speedTestEngine';
import { VirtualList } from '../src/components/VirtualList';
import { WorkProgressBar } from '../src/components/WorkProgressBar';
import { AppUpdateNoticeBar } from '../src/components/AppUpdateNoticeBar';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';

describe('Phase 58: 4G Mobile/Tablet Performance, Lazy Chunking, Product Build Modes, Workers, Virtual Lists & Speed Test Budgets', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('indexes and searches 1,500 SKUs in under 50ms via LocalItemSearchIndex & WorkerItemSearchClient (exact barcode + prefix + Hinglish nickname)', async () => {
    const items = Array.from({ length: 1500 }, (_, i) => ({
      id: `sku-${i}`,
      name: i === 777 ? 'Tata Refined Sugar 1kg' : `Sample Grocery Pack ${i}`,
      skuCode: `SKU-${i}`,
      barcode: `89012345${String(i).padStart(4, '0')}`,
      brand: i === 777 ? 'Tata' : 'Local',
      category: 'Staples',
      nicknames: i === 777 ? ['चीनी', 'cheeni'] : []
    }));

    const idx = new LocalItemSearchIndex();
    idx.addAll(items);
    expect(idx.size()).toBe(1500);

    const t0 = performance.now();
    const barcodeHits = idx.search('890123450777', 10);
    const hindiHits = idx.search('चीनी', 10);
    const prefixHits = idx.search('tata sug', 10);
    const elapsedMs = performance.now() - t0;

    expect(barcodeHits[0]?.id).toBe('sku-777');
    expect(hindiHits[0]?.id).toBe('sku-777');
    expect(prefixHits[0]?.id).toBe('sku-777');
    expect(elapsedMs).toBeLessThan(PERFORMANCE_TARGETS_MS.searchIndex1000Skus);

    const client = new WorkerItemSearchClient();
    client.indexItems(items.slice(0, 200));
    const asyncHits = await client.searchAsync('890123450010', 5);
    expect(asyncHits[0]?.id).toBe('sku-10');
    client.dispose();
  });

  it('virtualises 5,000 rows in <VirtualList> rendering only viewport items & runs CSV export in background worker with progress bar', async () => {
    const rows5000 = Array.from({ length: 5000 }, (_, i) => ({ id: `r-${i}`, label: `Bill #${i + 1}` }));
    act(() => {
      root.render(
        <VirtualList
          testId="perf-virtual-list"
          items={rows5000}
          itemHeightPx={40}
          containerHeightPx={200}
          overscan={3}
          getKey={(item) => item.id}
          renderItem={(item) => <div data-row-id={item.id}>{item.label}</div>}
        />
      );
    });
    const renderedNodes = container.querySelectorAll('[data-row-id]');
    expect(renderedNodes.length).toBeGreaterThan(0);
    expect(renderedNodes.length).toBeLessThan(20); // Only ~11 rows rendered out of 5,000!

    const progressValues: number[] = [];
    const csv = await runCsvExportInWorker({
      headers: ['Bill #', 'Customer', 'Total'],
      rows: [
        ['RF-T1-00001', '=CMD()', 250],
        ['RF-T1-00002', 'Meera', 500]
      ],
      onProgress: (p) => progressValues.push(p.percent)
    });
    expect(csv).toContain("'=CMD()"); // CSV formula injection neutralized!
    expect(progressValues[progressValues.length - 1]).toBe(100);

    act(() => {
      root.render(<WorkProgressBar percent={65} label="Exporting report..." />);
    });
    const bar = container.querySelector('[data-testid="work-progress-bar"]');
    expect(bar?.getAttribute('aria-valuenow')).toBe('65');
  });

  it('scopes Firestore subscriptions strictly to the open screen, caches boot shell & enforces product-mode budgets + preloader deduplication', () => {
    // RetailFlow cashier screen subscribes ONLY to CORE (never DistributionFlow procurement/fieldForce/accounting!)
    const retailGroups = getRequiredSubscriptionGroupsForTab('retail');
    expect(retailGroups.has('CORE')).toBe(true);
    expect(retailGroups.has('PROCUREMENT')).toBe(false);
    expect(retailGroups.has('FIELD_FORCE')).toBe(false);
    expect(retailGroups.has('SALES_BILLING')).toBe(false);

    // Billing screen subscribes to CORE + SALES_BILLING, not FIELD_FORCE
    const billingGroups = getRequiredSubscriptionGroupsForTab('billing');
    expect(billingGroups.has('SALES_BILLING')).toBe(true);
    expect(billingGroups.has('FIELD_FORCE')).toBe(false);

    // Boot shell cache round-trip
    saveBootShellSnapshot({ tenantId: 't-58', companyName: 'Sharma Kirana', lastTab: 'retail', lastProduct: 'RETAILFLOW' });
    const loaded = loadBootShellSnapshot();
    expect(loaded?.lastTab).toBe('retail');
    expect(loaded?.lastProduct).toBe('RETAILFLOW');

    // Product build budgets
    expect(getBuildModeBudgetKb('retailflow')).toBe(200);
    expect(getBuildModeBudgetKb('distributionflow')).toBe(250);
    expect(getBuildModeBudgetKb('suite')).toBe(250);
    expect(isProductIncludedInBuild('RETAILFLOW')).toBe(true);

    // Preloader deduplication
    let loadCalls = 0;
    const loader = async () => { loadCalls += 1; return {}; };
    preloadModuleOnce('test-mod-58', loader);
    preloadModuleOnce('test-mod-58', loader);
    expect(loadCalls).toBe(1);
    expect(getPreloadedModuleKeys()).toContain('test-mod-58');
    const cancelIdle = scheduleIdlePreload('test-mod-idle-58', loader, 5000);
    cancelIdle();
  });

  it('enforces CI action-timing regression budgets via runOnDeviceSpeedTest, renders Speed Test button in Help (Devanagari Hinglish), defers SW updates during drafts & verifies chunking/CI configs', () => {
    // 1. Live timing benchmark fails CI if add-to-cart (>100ms), bill save (>300ms), search (>50ms), or screen switch (>200ms) regress!
    const report = runOnDeviceSpeedTest(1000);
    expect(report.allPassed).toBe(true);
    for (const m of report.metrics) {
      expect(m.measuredMs).toBeLessThanOrEqual(m.targetMs);
    }

    // 2. HelpCenterPanel renders interactive Speed Test button in Devanagari Hinglish with zero Roman Hindi!
    act(() => {
      root.render(
        <HelpCenterPanel
          lang="hinglish"
          onGoToTab={() => {}}
        />
      );
    });
    const speedBtn = container.querySelector('[data-testid="help-run-speed-test-btn"]') as HTMLButtonElement | null;
    expect(speedBtn).not.toBeNull();
    act(() => {
      speedBtn!.click();
    });
    const resultsCard = container.querySelector('[data-testid="help-speed-test-results"]');
    expect(resultsCard).not.toBeNull();
    expect(hasDevanagariScript(container.querySelector('[data-testid="help-speed-test-card"]')?.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.querySelector('[data-testid="help-speed-test-card"]')?.textContent || '')).toBe(false);

    // 3. Service Worker Update bar stays hidden while an unsaved draft is open, and appears once cleared!
    act(() => {
      root.render(
        <AppUpdateNoticeBar
          tenantId="t-sw-58"
          lang="hinglish"
          forceUpdateAvailable={true}
          hasUnsavedDraftOverride={true}
        />
      );
    });
    expect(container.querySelector('[data-testid="app-update-notice-bar"]')).toBeNull();

    act(() => {
      root.render(
        <AppUpdateNoticeBar
          tenantId="t-sw-58"
          lang="hinglish"
          forceUpdateAvailable={true}
          hasUnsavedDraftOverride={false}
        />
      );
    });
    expect(container.querySelector('[data-testid="app-update-notice-bar"]')).not.toBeNull();

    // 4. Verify vite.config.ts, firebase.ts, report-bundle-sizes.mjs & deploy.yml budgets!
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('VITE_PRODUCT_MODE');
    expect(viteCfg).toContain("registerType: 'prompt'");
    expect(viteCfg).toContain('StaleWhileRevalidate');
    expect(viteCfg).not.toContain("return 'reports-suite';");
    expect(viteCfg).not.toContain("return 'retailflow';");

    const fbSrc = readFileSync(resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf-8');
    expect(fbSrc).toContain('persistentLocalCache');

    const budgetScript = readFileSync(resolve(process.cwd(), 'scripts/report-bundle-sizes.mjs'), 'utf-8');
    expect(budgetScript).toContain("mode === 'retailflow' ? 200 : 250");
    expect(budgetScript).toContain('process.exit(1)');

    const deployYml = readFileSync(resolve(process.cwd(), '.github/workflows/deploy.yml'), 'utf-8');
    expect(deployYml).toContain('VITE_PRODUCT_MODE=retailflow');
    expect(deployYml).toContain('VITE_PRODUCT_MODE=distributionflow');
    expect(deployYml).toContain('report-bundle-sizes.mjs');
  });
});
