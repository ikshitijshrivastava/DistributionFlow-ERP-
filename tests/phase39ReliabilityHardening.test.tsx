import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  addDaysIst,
  diffDaysIst,
  formatIstDDMMYYYY,
  getIstDateIso,
  getIstDateTimeIso,
  getIstFinancialYear,
  getIstGstPeriod,
  getIstMonthBounds,
  getIstMonthIso,
  getIstWeekdayCode,
  isSameIstDay,
  parseIstDateEndMs,
  parseIstDateStartMs
} from '../src/lib/istDate';
import { getIndianFinancialYear } from '../src/lib/indianFormat';
import { canSameDayEditOrCancelInvoice } from '../src/lib/quickSaleEngine';
import { computeDayCloseSummary } from '../src/lib/dayCloseEngine';
import {
  buildErrorLogJson,
  buildShareableErrorLogText,
  clearAppErrorLogs,
  getAppErrorLogs,
  installGlobalErrorHandlers,
  MAX_ERROR_LOG_ENTRIES,
  recordAppError,
  sanitizeErrorMessage,
  setCurrentErrorScreen
} from '../src/lib/errorLogEngine';
import { GlobalErrorBoundary } from '../src/components/GlobalErrorBoundary';
import { OfflineSyncStatusBar } from '../src/components/OfflineSyncStatusBar';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { DEMO_INVOICES } from '../src/data/demoData';

function collectSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...collectSrcFiles(full));
    } else if (name.endsWith('.ts') || name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width
  });
  window.dispatchEvent(new Event('resize'));
}

function CrashingChild({ shouldCrash }: { shouldCrash: boolean }) {
  if (shouldCrash) {
    throw new Error('Simulated crash for owner@secret.in 9845012345');
  }
  return <div data-testid="healthy-child">App Healthy</div>;
}

describe('Phase 39: Reliability Hardening (IST Asia/Kolkata Dates, Global Error Boundary, 50-Error Local Log, Offline/Save-Failure Bar & Lazy Vendor Bundle)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearAppErrorLogs();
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

  it('computes exact India Time (Asia/Kolkata) dates, Financial Years, GST periods, same-day edit & day-close at 11:30 pm, 12:30 am & 5:00 am IST on 31 March, 1 April & last day of EVERY month', () => {
    // 1. 31 March & 1 April boundary at 11:30 pm, 12:30 am & 5:00 am IST
    const mar31_2330 = new Date('2026-03-31T23:30:00+05:30'); // UTC: 2026-03-31T18:00:00Z
    const apr01_0030 = new Date('2026-04-01T00:30:00+05:30'); // UTC: 2026-03-31T19:00:00Z (UTC still 31 Mar!)
    const apr01_0500 = new Date('2026-04-01T05:00:00+05:30'); // UTC: 2026-03-31T23:30:00Z (UTC still 31 Mar!)

    expect(getIstDateIso(mar31_2330)).toBe('2026-03-31');
    expect(getIstDateIso(apr01_0030)).toBe('2026-04-01');
    expect(getIstDateIso(apr01_0500)).toBe('2026-04-01');

    expect(getIstMonthIso(mar31_2330)).toBe('2026-03');
    expect(getIstMonthIso(apr01_0030)).toBe('2026-04');
    expect(getIstMonthIso(apr01_0500)).toBe('2026-04');

    expect(getIstFinancialYear(mar31_2330)).toBe('FY 2025-26');
    expect(getIstFinancialYear(apr01_0030)).toBe('FY 2026-27');
    expect(getIstFinancialYear(apr01_0500)).toBe('FY 2026-27');
    expect(getIndianFinancialYear(apr01_0030)).toBe('FY 2026-27');
    expect(getIndianFinancialYear(apr01_0500)).toBe('FY 2026-27');

    expect(getIstGstPeriod(mar31_2330)).toEqual({ monthIso: '2026-03', mmYYYY: '032026', fy: 'FY 2025-26', quarter: 'Q4' });
    expect(getIstGstPeriod(apr01_0030)).toEqual({ monthIso: '2026-04', mmYYYY: '042026', fy: 'FY 2026-27', quarter: 'Q1' });
    expect(getIstGstPeriod(apr01_0500)).toEqual({ monthIso: '2026-04', mmYYYY: '042026', fy: 'FY 2026-27', quarter: 'Q1' });

    expect(formatIstDDMMYYYY(apr01_0030)).toBe('01/04/2026');
    expect(isSameIstDay('2026-03-31', mar31_2330)).toBe(true);
    expect(isSameIstDay('2026-03-31', apr01_0030)).toBe(false);
    expect(isSameIstDay('2026-04-01', apr01_0500)).toBe(true);

    // Same-day edit rule: 31 Mar invoice is editable at 11:30 pm IST on 31 Mar, CLOSED at 12:30 am & 5:00 am IST on 1 Apr!
    const mar31Inv = { ...DEMO_INVOICES[0], invoiceDate: '2026-03-31', status: 'UNPAID' as const, amountPaid: 0 };
    expect(canSameDayEditOrCancelInvoice(mar31Inv, getIstDateIso(mar31_2330)).allowed).toBe(true);
    expect(canSameDayEditOrCancelInvoice(mar31Inv, getIstDateIso(apr01_0030)).allowed).toBe(false);
    expect(canSameDayEditOrCancelInvoice(mar31Inv, getIstDateIso(apr01_0500)).allowed).toBe(false);

    // Day-close summary matches exact IST day on 31 Mar vs 1 Apr
    const dcMar31 = computeDayCloseSummary({
      date: getIstDateIso(mar31_2330),
      invoices: [mar31Inv],
      payments: [],
      expenses: [],
      exceptions: []
    });
    const dcApr01 = computeDayCloseSummary({
      date: getIstDateIso(apr01_0030),
      invoices: [mar31Inv],
      payments: [],
      expenses: [],
      exceptions: []
    });
    expect(dcMar31.invoiceCount).toBe(1);
    expect(dcApr01.invoiceCount).toBe(0);

    // 2. Last day of EVERY month (all 12 months in non-leap 2026 + leap Feb 2028) at 00:30, 05:00, and 23:30 IST
    const monthLastDays2026: Array<[number, number]> = [
      [1, 31], [2, 28], [3, 31], [4, 30], [5, 31], [6, 30],
      [7, 31], [8, 31], [9, 30], [10, 31], [11, 30], [12, 31]
    ];
    for (const [m, lastDay] of monthLastDays2026) {
      const mm = String(m).padStart(2, '0');
      const dd = String(lastDay).padStart(2, '0');
      const expectedDate = `2026-${mm}-${dd}`;
      const expectedMonth = `2026-${mm}`;

      expect(getIstMonthBounds(expectedMonth).endIso).toBe(expectedDate);
      expect(getIstMonthBounds(expectedMonth).daysInMonth).toBe(lastDay);

      for (const hhmm of ['00:30:00', '05:00:00', '23:30:00']) {
        const instant = new Date(`${expectedDate}T${hhmm}+05:30`);
        expect(getIstDateIso(instant)).toBe(expectedDate);
        expect(getIstMonthIso(instant)).toBe(expectedMonth);
      }

      // Next day at 00:30 IST rolls cleanly into the 1st of the next month!
      const nextDayIso = addDaysIst(expectedDate, 1);
      const nextInstant = new Date(`${nextDayIso}T00:30:00+05:30`);
      expect(getIstDateIso(nextInstant)).toBe(nextDayIso);
      expect(nextDayIso.endsWith('-01')).toBe(true);
      expect(diffDaysIst(expectedDate, nextDayIso)).toBe(1);
    }

    // Leap year February 29, 2028 at 00:30, 05:00 & 23:30 IST
    expect(getIstMonthBounds('2028-02').endIso).toBe('2028-02-29');
    expect(getIstDateIso(new Date('2028-02-29T00:30:00+05:30'))).toBe('2028-02-29');
    expect(getIstDateIso(new Date('2028-02-29T05:00:00+05:30'))).toBe('2028-02-29');
    expect(getIstDateIso(new Date('2028-02-29T23:30:00+05:30'))).toBe('2028-02-29');
    expect(addDaysIst('2028-02-29', 1)).toBe('2028-03-01');
    expect(getIstWeekdayCode('2026-04-01')).toBe('WED');
    expect(parseIstDateEndMs('2026-03-31') - parseIstDateStartMs('2026-03-31')).toBe(86_400_000 - 1);
    expect(getIstDateTimeIso(apr01_0030)).toBe('2026-04-01T00:30:00+05:30');

    // 3. Static regression guard: ZERO UTC date slicing left anywhere in src/ (outside istDate.ts)
    const allSrc = collectSrcFiles(resolve(process.cwd(), 'src'));
    for (const fp of allSrc) {
      if (fp.endsWith('istDate.ts')) continue;
      const content = readFileSync(fp, 'utf-8');
      expect(content).not.toContain('toISOString().slice(0, 10)');
      expect(content).not.toContain('toISOString().slice(0, 7)');
      expect(content).not.toContain("toISOString().split('T')[0]");
      expect(content).not.toContain('T00:00:00Z');
      expect(content).not.toContain('T23:59:59Z');
    }
  });

  it('catches React render crashes in GlobalErrorBoundary, shows friendly screen with Reload & Copy diagnostics, and logs sanitized errors', () => {
    const origErr = console.error;
    console.error = () => {};
    let reloaded = false;
    let copiedPayload = '';
    setCurrentErrorScreen('billing');

    try {
      act(() => {
        root.render(
          <GlobalErrorBoundary
            onReload={() => { reloaded = true; }}
            onCopyDiagnostics={(txt) => { copiedPayload = txt; }}
          >
            <CrashingChild shouldCrash={true} />
          </GlobalErrorBoundary>
        );
      });
    } finally {
      console.error = origErr;
    }

    const screen = container.querySelector('[data-testid="global-error-boundary-screen"]');
    expect(screen).not.toBeNull();
    expect(screen?.textContent).toContain('Something went wrong – your work is saved');

    act(() => {
      (container.querySelector('[data-testid="error-boundary-copy-diag-btn"]') as HTMLButtonElement).click();
    });
    expect(copiedPayload).toContain('DistributionFlow-ERP Diagnostics');
    expect(copiedPayload).toContain('billing');
    expect(copiedPayload).not.toContain('owner@secret.in');
    expect(copiedPayload).not.toContain('9845012345');

    act(() => {
      (container.querySelector('[data-testid="error-boundary-reload-btn"]') as HTMLButtonElement).click();
    });
    expect(reloaded).toBe(true);

    // Crash was automatically recorded in the free in-app error log!
    const logs = getAppErrorLogs();
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].source).toBe('REACT_BOUNDARY');
    expect(logs[0].message).toContain('[email-redacted]');
    expect(logs[0].message).toContain('[phone-redacted]');
  });

  it('maintains a free 50-entry local error log, captures global window errors & unhandled promise rejections, and renders in HelpCenterPanel', () => {
    setCurrentErrorScreen('inventory');
    const cleanup = installGlobalErrorHandlers();
    try {
      // Simulate uncaught window error
      window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught test crash 29AABCU9603R1ZM' }));

      // Simulate unhandled promise rejection
      const rejEv = new Event('unhandledrejection') as unknown as PromiseRejectionEvent;
      Object.defineProperty(rejEv, 'reason', { value: new Error('Failed async save') });
      window.dispatchEvent(rejEv);

      const afterGlobal = getAppErrorLogs();
      expect(afterGlobal.some((e) => e.source === 'WINDOW_ERROR' && e.message.includes('[gstin-redacted]'))).toBe(true);
      expect(afterGlobal.some((e) => e.source === 'UNHANDLED_REJECTION' && e.message.includes('Failed async save'))).toBe(true);

      // Push 60 errors -> strictly capped at MAX_ERROR_LOG_ENTRIES (50)
      for (let i = 0; i < 60; i++) {
        recordAppError({ source: 'SAVE_FAILURE', message: `Save failure #${i}`, screen: 'billing' });
      }
      expect(getAppErrorLogs()).toHaveLength(MAX_ERROR_LOG_ENTRIES);
      expect(sanitizeErrorMessage('Call 9845001122 or mail a@b.co')).toBe('Call [phone-redacted] or mail [email-redacted]');
      expect(buildShareableErrorLogText(5)).toContain('DistributionFlow-ERP Error Log');
      expect(JSON.parse(buildErrorLogJson()).entries).toHaveLength(MAX_ERROR_LOG_ENTRIES);

      // Render HelpCenterPanel and verify Error Log card + Clear button
      act(() => {
        root.render(<HelpCenterPanel onGoToTab={() => {}} />);
      });
      expect(container.querySelector('[data-testid="help-error-log-card"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="help-error-log-list"]')).not.toBeNull();
      act(() => {
        (container.querySelector('[data-testid="help-clear-error-log-btn"]') as HTMLButtonElement).click();
      });
      expect(getAppErrorLogs()).toHaveLength(0);
      expect(container.querySelector('[data-testid="help-error-log-empty"]')).not.toBeNull();
    } finally {
      cleanup();
    }
  });

  it('shows OfflineSyncStatusBar for offline mode, pending queues & explicit save failures at 375/390/768px in Devanagari Hinglish and isolates Vendor Console from the customer bundle', async () => {
    let retried = 0;
    let dismissed = false;

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <OfflineSyncStatusBar
            lang="hinglish"
            isOnline={true}
            syncError="Firestore permission denied while saving invoice"
            pendingSyncCount={2}
            offlineOrderCount={1}
            onRetrySync={async () => { retried += 1; }}
            onDismissError={() => { dismissed = true; }}
          />
        );
      });
      expect(container.querySelector('[data-testid="save-failure-alert"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="save-failure-reason"]')?.textContent).toContain('Firestore permission denied');
      expect(container.querySelector('[data-testid="offline-queue-banner"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="save-failure-retry-btn"]')?.className).toContain('min-h-[44px]');
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    await act(async () => {
      (container.querySelector('[data-testid="save-failure-retry-btn"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(retried).toBe(1);

    act(() => {
      (container.querySelector('[data-testid="save-failure-dismiss-btn"]') as HTMLButtonElement).click();
    });
    expect(dismissed).toBe(true);

    // Offline mode (no error) still shows clear offline bar
    act(() => {
      root.render(
        <OfflineSyncStatusBar
          lang="en"
          isOnline={false}
          syncError={null}
          pendingSyncCount={0}
          offlineOrderCount={2}
          onRetrySync={() => {}}
          onDismissError={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="offline-queue-banner"]')?.textContent).toContain('You are offline');

    // Verify Vendor Console lazy-loading & strict exclusion from customer entry files!
    const useTenantSrc = readFileSync(resolve(process.cwd(), 'src/hooks/useTenantData.ts'), 'utf-8');
    const loginSrc = readFileSync(resolve(process.cwd(), 'src/components/LoginScreen.tsx'), 'utf-8');
    const authSrc = readFileSync(resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf-8');
    const workspaceSrc = readFileSync(resolve(process.cwd(), 'src/components/AppWorkspaceViews.tsx'), 'utf-8');
    const viteCfgSrc = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    const mainSrc = readFileSync(resolve(process.cwd(), 'src/main.tsx'), 'utf-8');

    expect(useTenantSrc).not.toMatch(/^import .*vendorConsoleEngine/m);
    expect(useTenantSrc).not.toMatch(/^import .*vendorUpgradeEngine/m);
    expect(loginSrc).not.toContain('vendorConsoleEngine');
    expect(authSrc).not.toContain('vendorConsoleEngine');
    expect(workspaceSrc).toContain("lazy(() => import('./OwnerConsolePanel')");
    expect(viteCfgSrc).toContain("return 'vendor-console'");
    expect(mainSrc).toContain('GlobalErrorBoundary');
    expect(mainSrc).toContain('installGlobalErrorHandlers()');
  });
});
