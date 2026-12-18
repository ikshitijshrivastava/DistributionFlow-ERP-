import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildDemoPracticeUser, buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import {
  computeReport,
  DEFAULT_REPORT_FILTERS,
  REPORT_CATALOG
} from '../src/lib/reports/reportsEngine';
import {
  collapseTop10WithOthers,
  loadFavoriteReports,
  REPORT_CATEGORIES,
  ReportChartType,
  ReportDataset,
  saveFavoriteReports,
  toggleFavoriteReport
} from '../src/lib/reports/reportTypes';
import { buildReportCsv } from '../src/lib/reports/reportExportEngine';
import { ReportChartRenderer } from '../src/components/reports/ReportCharts';
import { ReportsHubPanel } from '../src/components/reports/ReportsHubPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { AppTabId } from '../src/lib/helpIndex';

const ALLOWED_CHART_TYPES: readonly ReportChartType[] = [
  'bar',
  'horizontal_bar',
  'line',
  'donut',
  'progress_gauge'
];

function makeDemoReportDataset(): ReportDataset {
  const det = buildDeterministicDemoDataset();
  const owner = buildDemoPracticeUser('distributor_owner');
  return {
    companySettings: det.companySettings,
    user: owner,
    teamMembers: [owner],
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

function makeEmptyReportDataset(): ReportDataset {
  const base = makeDemoReportDataset();
  return {
    ...base,
    principals: [],
    retailers: [],
    products: [],
    batches: [],
    schemes: [],
    purchaseOrders: [],
    purchaseInvoices: [],
    salesOrders: [],
    invoices: [],
    creditNotes: [],
    payments: [],
    beats: [],
    attendance: [],
    visits: [],
    targets: [],
    deliveries: [],
    claims: [],
    exceptions: [],
    dayCloses: [],
    stockMovements: [],
    stockAdjustments: []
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

describe('Phase 34: Reports Hub (All 31 FMCG Reports, 5 Accessible Chart Types, Devanagari Hinglish, Empty States & 375/390/768px Checks)', () => {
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

  it('registers all 31 reports across 6 categories (A–F), enforces Top 10 + Others, and persists pinned favourites', () => {
    expect(REPORT_CATEGORIES).toHaveLength(6);
    expect(REPORT_CATEGORIES.map((c) => c.letter)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(REPORT_CATALOG).toHaveLength(31);
    expect(new Set(REPORT_CATALOG.map((r) => r.id)).size).toBe(31);
    expect(REPORT_CATALOG.map((r) => r.number)).toEqual(
      Array.from({ length: 31 }, (_, i) => i + 1)
    );

    // Top 10 + Others aggregation for long lists
    const fifteenItems = Array.from({ length: 15 }, (_, i) => ({
      id: `item-${i}`,
      label: `Product ${i + 1}`,
      value: 100 - i * 5
    }));
    const collapsedEn = collapseTop10WithOthers(fifteenItems, 'en', 10);
    expect(collapsedEn).toHaveLength(11);
    expect(collapsedEn[10].label).toBe('Others (5)');

    const collapsedHi = collapseTop10WithOthers(fifteenItems, 'hinglish', 10);
    expect(collapsedHi[10].label).toBe('अन्य (5)');

    // Pin/unpin favourites persistence
    const toggled = toggleFavoriteReport(['owner_morning_brief'], 'gst_monthly_summary');
    expect(toggled).toContain('gst_monthly_summary');
    saveFavoriteReports('tenant-p34', toggled);
    expect(loadFavoriteReports('tenant-p34')).toEqual(toggled);
  });

  it('computes all 31 reports on the Demo Dataset using ONLY the 5 allowed chart types, documented formulas, CSV export & Devanagari Hinglish (zero Roman Hindi)', () => {
    const demoDataset = makeDemoReportDataset();

    for (const item of REPORT_CATALOG) {
      const enReport = computeReport(item.id, demoDataset, DEFAULT_REPORT_FILTERS, 'en');
      expect(enReport.id).toBe(item.id);
      expect(enReport.number).toBe(item.number);
      expect(enReport.summaryCards.length).toBeGreaterThanOrEqual(2);
      expect(enReport.whatToDo.length).toBeGreaterThan(10);
      expect(enReport.howCalculated.length).toBeGreaterThan(15);
      expect(ALLOWED_CHART_TYPES).toContain(enReport.mainChart.type);
      if (enReport.secondaryChart) {
        expect(ALLOWED_CHART_TYPES).toContain(enReport.secondaryChart.type);
      }

      // Valid UTF-8 BOM CSV output for every report
      const csv = buildReportCsv(enReport);
      expect(csv.startsWith('\uFEFF')).toBe(true);

      // Devanagari Hinglish check (zero Roman-script Hindi!)
      const hiReport = computeReport(item.id, demoDataset, DEFAULT_REPORT_FILTERS, 'hinglish');
      expect(hasDevanagariScript(hiReport.title)).toBe(true);
      expect(hasRomanHindiWords(hiReport.title)).toBe(false);
      expect(hasDevanagariScript(hiReport.whatToDo)).toBe(true);
      expect(hasRomanHindiWords(hiReport.whatToDo)).toBe(false);
      expect(hasDevanagariScript(hiReport.howCalculated)).toBe(true);
      expect(hasRomanHindiWords(hiReport.howCalculated)).toBe(false);
    }
  });

  it('renders EVERY report chart cleanly WITH demo data, WITH empty data (showing friendly CTA), and WITH Devanagari labels', () => {
    const demoDataset = makeDemoReportDataset();
    const emptyDataset = makeEmptyReportDataset();

    for (const item of REPORT_CATALOG) {
      // 1. Render WITH Demo Data in English
      const withData = computeReport(item.id, demoDataset, DEFAULT_REPORT_FILTERS, 'en');
      act(() => {
        root.render(
          <ReportChartRenderer
            spec={withData.mainChart}
            lang="en"
            darkMode={false}
            activeDrillKey={null}
            onSelectDrill={() => {}}
            emptyStateMessage={withData.emptyStateMessage}
            emptyStateActionLabel={withData.emptyStateActionLabel}
            onEmptyAction={() => {}}
          />
        );
      });
      // Either a live SVG chart or a valid empty-state card renders (zero crashes!)
      const renderedWithData =
        container.querySelector(`[data-testid="chart-svg-${withData.mainChart.id}"]`) ||
        container.querySelector(`[data-testid="chart-empty-${withData.mainChart.id}"]`);
      expect(renderedWithData).not.toBeNull();

      // 2. Render WITH Empty Data -> MUST render friendly empty-state + "how to fill" action button (never blank SVG!)
      const withEmpty = computeReport(item.id, emptyDataset, DEFAULT_REPORT_FILTERS, 'en');
      act(() => {
        root.render(
          <ReportChartRenderer
            spec={withEmpty.mainChart}
            lang="en"
            darkMode={true}
            activeDrillKey={null}
            onSelectDrill={() => {}}
            emptyStateMessage={withEmpty.emptyStateMessage}
            emptyStateActionLabel={withEmpty.emptyStateActionLabel}
            onEmptyAction={() => {}}
          />
        );
      });
      const emptyCard = container.querySelector(`[data-testid="chart-empty-${withEmpty.mainChart.id}"]`);
      const emptyBtn = container.querySelector(`[data-testid="chart-empty-cta-${withEmpty.mainChart.id}"]`);
      expect(emptyCard).not.toBeNull();
      expect(emptyBtn).not.toBeNull();

      // 3. Render WITH Devanagari Hinglish labels
      const withHi = computeReport(item.id, demoDataset, DEFAULT_REPORT_FILTERS, 'hinglish');
      act(() => {
        root.render(
          <ReportChartRenderer
            spec={withHi.mainChart}
            lang="hinglish"
            darkMode={false}
            activeDrillKey={null}
            onSelectDrill={() => {}}
            emptyStateMessage={withHi.emptyStateMessage}
            emptyStateActionLabel={withHi.emptyStateActionLabel}
            onEmptyAction={() => {}}
          />
        );
      });
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    }
  });

  it('renders ReportsHubPanel smoothly across 375px, 390px and 768px widths with search, star pin, filters, dark/light toggle, drill-down & formula note', () => {
    const demoDataset = makeDemoReportDataset();
    const navigatedTabs: AppTabId[] = [];
    const notifications: string[] = [];

    for (const width of [375, 390, 768]) {
      setViewportWidth(width);
      act(() => {
        root.render(
          <ReportsHubPanel
            dataset={demoDataset}
            lang="hinglish"
            companyName={demoDataset.companySettings.legalName}
            onNavigateTab={(tab) => navigatedTabs.push(tab)}
            onNotify={(m) => notifications.push(m)}
            initialReportId="fos_daily_scorecard"
          />
        );
      });

      expect(container.querySelector('[data-testid="reports-hub-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="report-summary-cards"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="report-what-to-do"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="report-phone-cards"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="report-desktop-table"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="report-export-csv-btn"]')?.className).toContain('min-h-[44px]');
      expect(container.querySelector('[data-testid="report-export-pdf-btn"]')?.className).toContain('min-h-[44px]');
      expect(container.querySelector('[data-testid="report-share-wa-img-btn"]')?.className).toContain('min-h-[44px]');
    }

    // Toggle Filters panel & verify all 6 required filter controls exist
    act(() => {
      (container.querySelector('[data-testid="toggle-report-filters-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="report-filter-from-date"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-filter-to-date"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-filter-fos"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-filter-beat"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-filter-class"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-filter-category"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="report-filter-sort"]')).not.toBeNull();

    // Toggle "How is this calculated?" formula note
    act(() => {
      (container.querySelector('[data-testid="report-formula-toggle"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="report-formula-text"]')?.textContent?.length).toBeGreaterThan(15);

    // Toggle Dark/Light chart mode
    const beforeTheme = container.querySelector('[data-testid="reports-hub-panel"]')?.getAttribute('data-report-theme');
    act(() => {
      (container.querySelector('[data-testid="reports-theme-toggle"]') as HTMLButtonElement).click();
    });
    const afterTheme = container.querySelector('[data-testid="reports-hub-panel"]')?.getAttribute('data-report-theme');
    expect(afterTheme).not.toBe(beforeTheme);

    // Tap a bar to trigger drill-down -> drilldown banner appears -> clear drill-down
    const firstBar = container.querySelector('[data-testid^="chart-bar-fos-scorecard-bars-"]') as SVGElement | null;
    expect(firstBar).not.toBeNull();
    act(() => {
      firstBar?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('[data-testid="report-drilldown-banner"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="clear-drilldown-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="report-drilldown-banner"]')).toBeNull();

    // Unpin (since fos_daily_scorecard is pinned by default) and then re-pin with Star button
    expect(loadFavoriteReports(demoDataset.user.tenantId)).toContain('fos_daily_scorecard');
    act(() => {
      (container.querySelector('[data-testid="active-report-star-btn"]') as HTMLButtonElement).click();
    });
    expect(loadFavoriteReports(demoDataset.user.tenantId)).not.toContain('fos_daily_scorecard');
    act(() => {
      (container.querySelector('[data-testid="active-report-star-btn"]') as HTMLButtonElement).click();
    });
    expect(loadFavoriteReports(demoDataset.user.tenantId)).toContain('fos_daily_scorecard');
  });
});
