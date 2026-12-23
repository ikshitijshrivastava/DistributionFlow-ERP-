import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DEMO_B2B_DISTRIBUTORS,
  DEMO_B2B_RETAILERS,
  buildDemo108ProductTemplates
} from '../src/lib/b2bDemoProductCatalogData';
import {
  buildB2bDemoCompleteJson,
  buildB2bDemoNetworkPartiesCsv,
  buildB2bDemoPriceListsAndSchemesCsv,
  buildB2bDemoProductsCsv,
  buildB2bDemoTransactionsAndReconCsv,
  buildB2bGuidedDemoReportJson,
  buildB2bGuidedDemoReportMarkdown,
  buildIsolatedB2bDemoNetworkPackage,
  generateB2bDemoSampleTransaction,
  importB2bDemoNetworkIntoSandbox,
  resetB2bDemoNetworkSandbox,
  restoreB2bDemoNetworkSandboxSnapshot,
  runGuided16StepB2bCommerceDemo
} from '../src/lib/b2bDemoNetworkEngine';
import { clearLocalB2bConnectionsStore, loadLocalB2bConnectionsStore } from '../src/lib/b2bCommerceConnectionsEngine';
import { clearLocalB2bCatalogStore, loadLocalB2bCatalogStore } from '../src/lib/b2bCatalogPricingEngine';
import { clearLocalB2bOrdersStore, loadLocalB2bOrdersStore } from '../src/lib/b2bOrdersFulfilmentEngine';
import { clearLocalB2bFinanceStore, loadLocalB2bFinanceStore } from '../src/lib/b2bInvoicingAccountingEngine';
import { clearLocalB2bPhaseFStore, loadLocalB2bPhaseFStore } from '../src/lib/b2bConsolidationClaimsBiEngine';
import { B2bDemoNetworkSandboxPanel } from '../src/components/b2b/B2bDemoNetworkSandboxPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';

describe('Phase 79 (B2B Commerce Phase G): Isolated 3-Distributor × 5-Retailer × 108-Product Demo Network, 16-Step Guided Demo & CSV/JSON Exports', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bConnectionsStore('ALL');
    clearLocalB2bCatalogStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    clearLocalB2bFinanceStore('ALL');
    clearLocalB2bPhaseFStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Builds complete 3-Distributor × 5-Retailer × 108-Product network with 5 GST slabs, 6 warehouses, separate price lists, schemes & CSV/JSON exports', () => {
    expect(DEMO_B2B_DISTRIBUTORS).toHaveLength(3);
    expect(DEMO_B2B_RETAILERS).toHaveLength(5);

    const templates = buildDemo108ProductTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(100);
    expect(templates).toHaveLength(108);
    const gstRates = new Set(templates.map((t) => t.gstRate));
    expect(Array.from(gstRates).sort((a, b) => a - b)).toEqual([0, 5, 12, 18, 28]);

    const pkg = buildIsolatedB2bDemoNetworkPackage('2026-12-23');
    expect(pkg.isDemoSandboxOnly).toBe(true);
    expect(pkg.connections).toHaveLength(15); // 3 × 5 approved two-way connections!
    expect(pkg.catalogItems).toHaveLength(324); // 108 × 3 distributors!
    expect(pkg.priceLists).toHaveLength(6); // 3 General + 3 Retailer-Specific
    expect(pkg.schemes).toHaveLength(9); // BOGO + Percent + Volume Slab
    expect(pkg.orders).toHaveLength(3);
    expect(pkg.invoices).toHaveLength(3);
    expect(pkg.journals.every((j) => Math.abs(j.totalDebit - j.totalCredit) < 0.01)).toBe(true);
    expect(pkg.reconciliations.every((r) => r.reconciled)).toBe(true);

    // Verify all 4 CSV exporters & complete JSON exporter
    expect(buildB2bDemoProductsCsv(pkg)).toContain('STP-001');
    expect(buildB2bDemoNetworkPartiesCsv(pkg)).toContain('Deccan Sunrise FMCG Distributors (DEMO)');
    expect(buildB2bDemoPriceListsAndSchemesCsv(pkg)).toContain('BOGO_FREE_QTY');
    expect(buildB2bDemoTransactionsAndReconCsv(pkg)).toContain('B2B-TX-20261223-');
    const parsedJson = JSON.parse(buildB2bDemoCompleteJson(pkg));
    expect(parsedJson.isDemoSandboxOnly).toBe(true);
    expect(parsedJson.connections).toHaveLength(15);
  });

  it('2. Executes all 16 mandatory Guided B2B Commerce Demo workflows via real application engines with 16/16 PASS & balanced reconciliation', () => {
    const report = runGuided16StepB2bCommerceDemo('2026-12-23');
    expect(report.isDemoSandboxOnly).toBe(true);
    expect(report.totalSteps).toBe(16);
    expect(report.passedSteps).toBe(16);
    expect(report.failedSteps).toBe(0);
    expect(report.allStepsPassed).toBe(true);
    expect(report.summaryMetrics.journalsBalancedCount).toBe(6); // 2 invoice + 2 payment + 2 credit note journals!
    expect(report.summaryMetrics.reconciledTransactions).toBe(1);

    const md = buildB2bGuidedDemoReportMarkdown(report);
    expect(md).toContain('16/16 steps passed');
    expect(md).toContain('Reconcile Both Parties Accounts');
    const jsonRep = JSON.parse(buildB2bGuidedDemoReportJson(report));
    expect(jsonRep.allStepsPassed).toBe(true);
  });

  it('3. Imports Demo Network into isolated DEMO_SANDBOX, generates real sample transactions (Backorder, IGST, Claims), resets with Undo & NEVER touches LIVE stores', () => {
    importB2bDemoNetworkIntoSandbox('2026-12-23');
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(15);
    expect(loadLocalB2bCatalogStore('DEMO_SANDBOX').catalogItems).toHaveLength(324);

    const tx1 = generateB2bDemoSampleTransaction({ kind: 'PARTIAL_BACKORDER_DISPATCH', asOfDateIso: '2026-12-23' });
    const tx2 = generateB2bDemoSampleTransaction({ kind: 'INTERSTATE_IGST_ORDER', asOfDateIso: '2026-12-23' });
    const tx3 = generateB2bDemoSampleTransaction({ kind: 'DAMAGED_CLAIM_CREDIT_NOTE', asOfDateIso: '2026-12-23' });
    expect(tx1.ok && tx2.ok && tx3.ok).toBe(true);
    expect(loadLocalB2bOrdersStore('DEMO_SANDBOX').orders.length).toBeGreaterThanOrEqual(7);
    expect(loadLocalB2bPhaseFStore('DEMO_SANDBOX').claims).toHaveLength(1);
    expect(loadLocalB2bPhaseFStore('DEMO_SANDBOX').creditNotes).toHaveLength(1);

    // LIVE stores MUST remain 100% untouched (0 synthetic records)!
    expect(loadLocalB2bConnectionsStore('LIVE').connections).toHaveLength(0);
    expect(loadLocalB2bCatalogStore('LIVE').catalogItems).toHaveLength(0);
    expect(loadLocalB2bOrdersStore('LIVE').orders).toHaveLength(0);
    expect(loadLocalB2bFinanceStore('LIVE').invoices).toHaveLength(0);
    expect(loadLocalB2bPhaseFStore('LIVE').claims).toHaveLength(0);

    // Reset + 1-Tap Undo restore
    const snap = resetB2bDemoNetworkSandbox();
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(0);
    restoreB2bDemoNetworkSandboxSnapshot(snap);
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(15);
  });

  it('4. Renders B2bDemoNetworkSandboxPanel in Hinglish (zero Roman Hindi), runs Import -> Guided Demo -> Reset -> Undo via UI & checks Vite exclusions', () => {
    act(() => {
      root.render(<B2bDemoNetworkSandboxPanel lang="hinglish" />);
    });
    expect(container.querySelector('[data-testid="b2b-demo-network-sandbox-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Import -> Guided Demo -> Reset -> Undo
    act(() => { (container.querySelector('[data-testid="b2b-demo-import-btn"]') as HTMLButtonElement).click(); });
    expect(loadLocalB2bCatalogStore('DEMO_SANDBOX').catalogItems).toHaveLength(324);

    act(() => { (container.querySelector('[data-testid="b2b-demo-guided-run-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="b2b-guided-demo-report-card"]')).not.toBeNull();
    expect(container.textContent).toContain('16/16');

    act(() => { (container.querySelector('[data-testid="b2b-demo-reset-btn"]') as HTMLButtonElement).click(); });
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(0);
    expect(container.querySelector('[data-testid="b2b-demo-undo-banner"]')).not.toBeNull();

    act(() => { (container.querySelector('[data-testid="b2b-demo-undo-btn"]') as HTMLButtonElement).click(); });
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').connections).toHaveLength(15);

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('B2bDemoNetworkSandboxPanel');
    expect(viteCfg).toContain('b2bDemoNetworkEngine');
  });
});
