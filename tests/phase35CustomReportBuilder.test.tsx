import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildDemoPracticeUser, buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import { REPORT_CATALOG } from '../src/lib/reports/reportsEngine';
import { ReportDataset } from '../src/lib/reports/reportTypes';
import {
  canUserViewCostAndMargin,
  canUserViewCustomReport,
  createBlankCustomReport,
  createCustomReportFromTemplate,
  DATA_SOURCE_SCHEMAS,
  DEMO_CUSTOM_REPORTS,
  evaluateCalculatedFormula,
  evaluateConditionalTone,
  executeCustomReport,
  exportCustomReportJson,
  getDueCustomReportReminders,
  getPermittedColumnsForSource,
  getPermittedSourcesForUser,
  importCustomReportJson,
  markCustomReportReminderOpened,
  suggestChartsForCustomData
} from '../src/lib/reports/customReportEngine';
import { CustomReportDataSource, CustomReportDefinition } from '../src/lib/reports/customReportTypes';
import { CustomReportBuilder } from '../src/components/reports/CustomReportBuilder';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { UserProfile } from '../src/types/domain';

function makeDemoDataset(role: UserProfile['role'] = 'distributor_owner'): ReportDataset {
  const det = buildDeterministicDemoDataset();
  const user = buildDemoPracticeUser(role);
  return {
    companySettings: det.companySettings,
    user,
    teamMembers: [user],
    principals: det.principals,
    retailers: det.retailers,
    products: det.products,
    batches: det.batches,
    schemes: det.schemes,
    purchaseOrders: det.purchaseOrders,
    purchaseInvoices: det.purchaseInvoices,
    salesOrders: det.salesOrders,
    invoices: det.invoices,
    creditNotes: [],
    payments: det.payments,
    beats: det.beats,
    attendance: det.attendance,
    visits: det.visits,
    targets: det.targets,
    deliveries: det.deliveries,
    claims: det.claims,
    exceptions: det.exceptions,
    dayCloses: det.dayCloses,
    stockMovements: [],
    stockAdjustments: det.stockAdjustments
  };
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width
  });
  window.dispatchEvent(new Event('resize'));
}

describe('Phase 35: No-Code Custom Report Builder (8 Sources, Smart Chart Suggestions, Formulas, Conditional Colors, Role Isolation, Templates & 375/390/768px)', () => {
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
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('executes all 8 data sources with 2-level grouping, all 4 totals (SUM/COUNT/AVG/PCT_OF_TOTAL), and Spark rows-scanned counter', () => {
    const dataset = makeDemoDataset('distributor_owner');
    const allSources: CustomReportDataSource[] = [
      'SALES', 'COLLECTIONS', 'VISITS', 'CLAIMS', 'STOCK', 'PURCHASES', 'RETAILERS', 'EXCEPTIONS'
    ];
    expect(Object.keys(DATA_SOURCE_SCHEMAS)).toEqual(expect.arrayContaining(allSources));

    for (const src of allSources) {
      const def = createBlankCustomReport(dataset.user, src);
      const res = executeCustomReport(def, dataset, 'en');
      expect(res.rowsScanned).toBeGreaterThan(0);
      expect(res.totalSourceRows).toBeGreaterThanOrEqual(res.rowsScanned);
      expect(res.charts).toHaveLength(1);
      expect(res.suggestions).toHaveLength(3);
    }

    // Two-level grouping: FOS then Month + PCT_OF_TOTAL
    const twoLevel: CustomReportDefinition = {
      ...createBlankCustomReport(dataset.user, 'SALES'),
      name: 'FOS x Month Share',
      groupBy1: 'fosName',
      groupBy2: 'month',
      aggregate: 'PCT_OF_TOTAL'
    };
    const res2 = executeCustomReport(twoLevel, dataset, 'en');
    expect(res2.columns.map((c) => c.key)).toContain('group1');
    expect(res2.columns.map((c) => c.key)).toContain('group2');
    const sumPct = res2.rows.reduce((s, r) => s + r.sortValue, 0);
    expect(sumPct).toBeCloseTo(100, 0);
  });

  it('suggests the exact right 3 charts based on data shape (time -> line, target -> progress bar, categories -> bar + donut, long names -> horizontal bar)', () => {
    const sampleData = [
      { id: '1', label: 'A', value: 120 },
      { id: '2', label: 'B', value: 90 },
      { id: '3', label: 'C', value: 60 }
    ];

    // 1. Time grouping -> Line chart first
    const timeSuggs = suggestChartsForCustomData({
      groupBy1: 'month',
      metricField: 'grandTotal',
      calculatedColumns: [],
      conditionalColors: { enabled: false, targetValue: 100, redBelowPct: 80, greenAbovePct: 100 },
      chartData: sampleData,
      unit: 'INR',
      title: 'Monthly Sales',
      lang: 'en'
    });
    expect(timeSuggs).toHaveLength(3);
    expect(timeSuggs[0].type).toBe('line');

    // 2. Target vs actual / Achievement % -> Progress bar first
    const targetSuggs = suggestChartsForCustomData({
      groupBy1: 'fosName',
      metricField: 'grandTotal',
      calculatedColumns: [{ id: 'c1', label: 'Achievement %', preset: 'RATIO_PCT', fieldA: 'grandTotal', fieldB: 'targetAmount', format: 'PCT' }],
      conditionalColors: { enabled: true, targetValue: 100, redBelowPct: 80, greenAbovePct: 100 },
      chartData: sampleData,
      unit: 'INR',
      title: 'FOS Target',
      lang: 'en'
    });
    expect(targetSuggs[0].type).toBe('progress_gauge');

    // 3. Compact positive categories -> Bar + Donut
    const catSuggs = suggestChartsForCustomData({
      groupBy1: 'status',
      metricField: 'amount',
      calculatedColumns: [],
      conditionalColors: { enabled: false, targetValue: 100, redBelowPct: 80, greenAbovePct: 100 },
      chartData: sampleData,
      unit: 'INR',
      title: 'By Status',
      lang: 'en'
    });
    expect(catSuggs[0].type).toBe('bar');
    expect(catSuggs[1].type).toBe('donut');

    // 4. Long retailer/product names -> Horizontal Bar first
    const longSuggs = suggestChartsForCustomData({
      groupBy1: 'retailerName',
      metricField: 'grandTotal',
      calculatedColumns: [],
      conditionalColors: { enabled: false, targetValue: 100, redBelowPct: 80, greenAbovePct: 100 },
      chartData: [{ id: '1', label: 'Sri Lakshmi Super Mart Bengaluru', value: 50000 }],
      unit: 'INR',
      title: 'Top Retailers',
      lang: 'en'
    });
    expect(longSuggs[0].type).toBe('horizontal_bar');
  });

  it('evaluates zero-code calculated columns safely (friendly divide-by-zero errors) and applies <80% red, 80-100% amber, >100% green conditional colours', () => {
    const achCol = { id: 'c1', label: 'Achievement %', preset: 'RATIO_PCT' as const, fieldA: 'grandTotal', fieldB: 'targetAmount', format: 'PCT' as const };
    expect(evaluateCalculatedFormula(achCol, 85000, 100000, 'en').value).toBe(85);
    const divZero = evaluateCalculatedFormula(achCol, 50000, 0, 'en');
    expect(divZero.value).toBe(0);
    expect(divZero.warning).toContain('Achievement %');

    const marginCol = { id: 'c2', label: 'Margin %', preset: 'MARGIN_PCT' as const, fieldA: 'grandTotal', fieldB: 'costOfGoods', format: 'PCT' as const, requiresCostPermission: true };
    expect(evaluateCalculatedFormula(marginCol, 1000, 800, 'en').value).toBe(20);

    const condRule = { enabled: true, targetValue: 100000, redBelowPct: 80, greenAbovePct: 100 };
    expect(evaluateConditionalTone(75000, condRule).tone).toBe('bad');   // < 80% -> red
    expect(evaluateConditionalTone(85000, condRule).tone).toBe('watch'); // 80-100% -> amber
    expect(evaluateConditionalTone(115000, condRule).tone).toBe('good'); // > 100% -> green
  });

  it('strictly hides cost/margin columns & Purchases from FOS, scopes FOS to own data, supports all 31 templates, JSON import/export & in-app reminders', () => {
    const ownerDs = makeDemoDataset('distributor_owner');
    const fosDs = makeDemoDataset('sales_rep');

    expect(canUserViewCostAndMargin(ownerDs.user)).toBe(true);
    expect(canUserViewCostAndMargin(fosDs.user)).toBe(false);
    expect(getPermittedSourcesForUser(fosDs.user).some((s) => s.id === 'PURCHASES')).toBe(false);
    expect(getPermittedColumnsForSource('SALES', fosDs.user).some((c) => c.isCostOrMargin)).toBe(false);

    // Demo report #2 is Owner-only margin report -> FOS CANNOT view it, and even if executed directly cost columns are stripped!
    expect(canUserViewCustomReport(ownerDs.user, DEMO_CUSTOM_REPORTS[1])).toBe(true);
    expect(canUserViewCustomReport(fosDs.user, DEMO_CUSTOM_REPORTS[1])).toBe(false);
    const strippedExec = executeCustomReport(DEMO_CUSTOM_REPORTS[1], fosDs, 'en');
    expect(strippedExec.costColumnsStrippedCount).toBeGreaterThanOrEqual(2);
    expect(strippedExec.fosScopedOnly).toBe(true);
    expect(strippedExec.columns.some((c) => c.key === 'costOfGoods' || c.key === 'grossMargin')).toBe(false);

    // Every one of the 31 default reports converts cleanly into an editable custom template!
    for (const item of REPORT_CATALOG) {
      const tpl = createCustomReportFromTemplate(item.id, item.titleEn, ownerDs.user);
      expect(tpl.baseTemplateId).toBe(item.id);
      expect(tpl.charts).toHaveLength(1);
    }

    // Export & Import JSON between businesses (strips tenant filters & validates errors)
    const exported = exportCustomReportJson(DEMO_CUSTOM_REPORTS[0]);
    const importedOk = importCustomReportJson(exported, ownerDs.user, 'en');
    expect(importedOk.ok).toBe(true);
    if (importedOk.ok) {
      expect(importedOk.report.name).toBe(DEMO_CUSTOM_REPORTS[0].name);
      expect(importedOk.report.charts).toHaveLength(2);
    }
    const importedBad = importCustomReportJson('{ bad json', ownerDs.user, 'hinglish');
    expect(importedBad.ok).toBe(false);
    if (!importedBad.ok) {
      expect(hasDevanagariScript(importedBad.error)).toBe(true);
      expect(hasRomanHindiWords(importedBad.error)).toBe(false);
    }

    // In-App Reminders: DEMO_CUSTOM_REPORTS[0] has DAILY reminder -> due until opened today
    const dueBefore = getDueCustomReportReminders(DEMO_CUSTOM_REPORTS, ownerDs.user, '2026-12-19');
    expect(dueBefore.map((r) => r.id)).toContain('crpt-demo-01');
    markCustomReportReminderOpened(ownerDs.user.tenantId, 'crpt-demo-01', '2026-12-19');
    const dueAfter = getDueCustomReportReminders(DEMO_CUSTOM_REPORTS, ownerDs.user, '2026-12-19');
    expect(dueAfter.map((r) => r.id)).not.toContain('crpt-demo-01');
  });

  it('renders CustomReportBuilder cleanly at 375px, 390px and 768px in Devanagari Hinglish, builds a 3-chart mini-dashboard, saves & saves a copy', () => {
    const dataset = makeDemoDataset('distributor_owner');
    const saved: CustomReportDefinition[] = [];
    let olderLoaded = false;

    for (const width of [375, 390, 768]) {
      setViewportWidth(width);
      act(() => {
        root.render(
          <CustomReportBuilder
            dataset={dataset}
            lang="hinglish"
            companyName={dataset.companySettings.legalName}
            darkMode={false}
            initialDraft={DEMO_CUSTOM_REPORTS[0]}
            historyWindowDays={90}
            hasOlderHistory={true}
            onLoadOlderHistory={() => { olderLoaded = true; }}
            onSaveReport={(r) => saved.push(r)}
            onBack={() => {}}
            onNavigateTab={() => {}}
            onNotify={() => {}}
          />
        );
      });
      expect(container.querySelector('[data-testid="custom-report-builder"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="builder-live-preview"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="builder-rows-scanned-bar"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    }

    // Tap "Load older data"
    act(() => {
      (container.querySelector('[data-testid="builder-load-older-btn"]') as HTMLButtonElement).click();
    });
    expect(olderLoaded).toBe(true);

    // Step 3: Formulas & Colors -> add calculated column & verify conditional color toggle
    act(() => {
      (container.querySelector('[data-testid="builder-step-FORMULAS"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="add-formula-col-btn"]') as HTMLButtonElement).click();
    });

    // Step 4: Charts -> verify 3 suggested chart previews + add 3rd chart (mini-dashboard cap = 3)
    act(() => {
      (container.querySelector('[data-testid="builder-step-CHARTS"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="suggested-chart-card-0"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="suggested-chart-card-1"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="suggested-chart-card-2"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="builder-add-chart-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="builder-chart-slot-2"]')).not.toBeNull();
    // Max 3 charts -> Add Chart button disappears at 3!
    expect(container.querySelector('[data-testid="builder-add-chart-btn"]')).toBeNull();

    // Step 5: Save Report + Save as Copy
    act(() => {
      (container.querySelector('[data-testid="builder-step-SAVE"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="builder-save-btn"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="builder-save-copy-btn"]') as HTMLButtonElement).click();
    });
    expect(saved).toHaveLength(2);
    expect(saved[0].charts).toHaveLength(3);
    expect(saved[1].name).toContain('(Copy)');
    expect(saved[1].id).not.toBe(saved[0].id);

    // Verify firestore.rules protects /custom_reports and whitelists 'custom_report' audit logs
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /custom_reports/{reportId}');
    expect(rulesSrc).toContain("'custom_report'");
    expect(rulesSrc).toContain('customReportHasNoCostOrMargin');
  });
});
