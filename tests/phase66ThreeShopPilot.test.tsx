import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildDemoThreeShopPilotData,
  buildWhatsAppDiagnosticsPackage,
  clearPilotLocalStoresForTests,
  computeVendorPilotDashboardMetrics,
  createPrivacySafePilotFeedback,
  evaluatePilotBackupReminder,
  hasZeroPersonalDataInPilotPayload,
  loadLocalPilotFeedback,
  markPilotBackupCompleted,
  PILOT_ROLLBACK_PLAN,
  recordPilotTelemetryEvent,
  sanitizePilotText,
  submitPilotFeedback,
  THREE_SHOP_PILOT_CHECKLIST,
  togglePilotChecklistItem
} from '../src/lib/pilotTelemetryEngine';
import { clearAppErrorLogs, recordAppError } from '../src/lib/errorLogEngine';
import { PilotFeedbackWidget } from '../src/components/PilotFeedbackWidget';
import { SendDiagnosticsWhatsAppButton } from '../src/components/SendDiagnosticsWhatsAppButton';
import { PilotChecklistAndBackupPanel } from '../src/components/PilotChecklistAndBackupPanel';
import { VendorPilotDashboardPanel } from '../src/components/VendorPilotDashboardPanel';
import { RETAILFLOW_SCENES } from '../demo-videos/scenes/index.mjs';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';

describe('Phase 66: Three-Shop Pilot Readiness (Anonymous Feedback, Vendor Pilot Dashboard, WhatsApp Diagnostics w/ Last 50 Errors, Bilingual Checklist/Rollback/Backup Reminder & Simplified Demo Videos)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearPilotLocalStoresForTests();
    clearAppErrorLogs();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Creates & submits privacy-safe Pilot Feedback with zero personal data (strips emails, phones, GSTINs) & verifies UI flow', async () => {
    const entry = createPrivacySafePilotFeedback({
      rating: 3,
      confusedText: 'Call me at 9845012345 or owner@shop.in GSTIN 29AABCU9603R1ZJ — Returns was hidden in More',
      screen: 'retail-counter',
      product: 'RETAILFLOW',
      role: 'retail_cashier'
    });
    expect(entry.hasPersonalData).toBe(false);
    expect(entry.confusedText).not.toContain('9845012345');
    expect(entry.confusedText).not.toContain('owner@shop.in');
    expect(entry.confusedText).not.toContain('29AABCU9603R1ZJ');
    expect(hasZeroPersonalDataInPilotPayload(entry as unknown as Record<string, unknown>)).toBe(true);
    expect(hasZeroPersonalDataInPilotPayload({ ...entry, phone: '9845012345' } as unknown as Record<string, unknown>)).toBe(false);
    expect(sanitizePilotText('PAN ABCDE1234F test')).toContain('[pan-redacted]');

    const res = await submitPilotFeedback(entry, { syncCloud: false });
    expect(res.ok).toBe(true);
    expect(loadLocalPilotFeedback()).toHaveLength(1);

    let lastRating = 0;
    act(() => {
      root.render(
        <PilotFeedbackWidget
          lang="hinglish"
          screen="retail-counter"
          product="RETAILFLOW"
          role="retail_cashier"
          syncCloud={false}
          onSubmitted={(r) => { lastRating = r; }}
        />
      );
    });
    act(() => { (container.querySelector('[data-testid="pilot-feedback-open-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="pilot-feedback-modal"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    act(() => { (container.querySelector('[data-testid="pilot-feedback-star-5"]') as HTMLButtonElement).click(); });
    await act(async () => {
      (container.querySelector('[data-testid="pilot-feedback-submit-btn"]') as HTMLButtonElement).click();
    });
    expect(lastRating).toBe(5);
    expect(container.querySelector('[data-testid="pilot-feedback-done-msg"]')).not.toBeNull();
  });

  it('2. Aggregates Vendor Pilot Dashboard (sessions/day, bills/till, errors, sync failures, slowest actions & top 5 confusing screens) and renders cleanly in Hinglish', () => {
    const seed = buildDemoThreeShopPilotData('2026-12-22');
    recordPilotTelemetryEvent({ shopCode: 'SHOP-1', tillPrefix: 'RF-T1', eventType: 'BILL', screen: 'retail-counter', count: 2, dateIso: '2026-12-22' });
    const metrics = computeVendorPilotDashboardMetrics(seed);

    expect(metrics.totalSessions).toBe(15);
    expect(metrics.avgSessionsPerDay).toBe(15);
    expect(metrics.billsPerTill.length).toBeGreaterThanOrEqual(4);
    expect(metrics.totalBills).toBe(199);
    expect(metrics.totalErrors).toBe(2);
    expect(metrics.totalSyncFailures).toBe(1);
    expect(metrics.slowestActions[0].actionName).toBe('OCR Photo Extract');
    expect(metrics.topConfusingScreens).toHaveLength(5);

    act(() => {
      root.render(<VendorPilotDashboardPanel lang="hinglish" demoMode={true} />);
    });
    expect(container.querySelector('[data-testid="vendor-pilot-dashboard"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-bills-per-till-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-slowest-actions-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-confusing-screen-5"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('3. Builds "Send diagnostics" WhatsApp package with version, plan, last sync, cache status, quota & last 50 sanitized errors (zero PII)', () => {
    for (let i = 1; i <= 55; i++) {
      recordAppError({
        source: 'SAVE_FAILURE',
        screen: 'retail-counter',
        message: `Sync retry #${i} for user@test.in 9845099999`
      });
    }

    const pkg = buildWhatsAppDiagnosticsPackage({
      diagnostics: {
        activeProduct: 'RETAILFLOW',
        enabledProducts: ['RETAILFLOW'],
        planId: 'GROWTH',
        planStatus: 'ACTIVE',
        enabledModules: ['RETAIL_CORE_BILLING'],
        lockedModules: [],
        lastSyncAtIso: '2026-12-22T18:30:00+05:30',
        offlineQueueSize: 2,
        isOnline: true,
        lang: 'hinglish'
      },
      cacheStatusLabel: 'Offline Ready (22/22 assets)',
      quotaReadsToday: 1450,
      quotaReadsLimit: 10000,
      quotaWritesToday: 320,
      quotaWritesLimit: 4000,
      vendorSupportPhone: '9845000000'
    });

    expect(pkg.errorCountIncluded).toBe(50);
    expect(pkg.fullReportText).toContain('App Version:');
    expect(pkg.fullReportText).toContain('Plan: GROWTH (ACTIVE)');
    expect(pkg.fullReportText).toContain('Last Sync: 2026-12-22T18:30:00+05:30');
    expect(pkg.fullReportText).toContain('Cache Status: Offline Ready (22/22 assets)');
    expect(pkg.fullReportText).toContain('Daily Quota: Reads 1450/10000 (15%)');
    expect(pkg.fullReportText).toContain('Last 50 Errors');
    expect(pkg.fullReportText).not.toContain('user@test.in');
    expect(pkg.fullReportText).not.toContain('9845099999');
    expect(pkg.whatsappUrl).toContain('https://wa.me/919845000000?text=');

    act(() => {
      root.render(<SendDiagnosticsWhatsAppButton lang="hinglish" tenantId="t-pilot" vendorSupportPhone="9845000000" />);
    });
    act(() => { (container.querySelector('[data-testid="send-diagnostics-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="send-diagnostics-modal"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="send-diagnostics-whatsapp-link"]')?.getAttribute('href')).toContain('https://wa.me/919845000000');
  });

  it('4. Delivers bilingual Day-by-Day Pilot Checklist (Shopkeeper & Vendor), Rollback Plan, Daily Backup Reminder, Updated Demo Videos & Firestore Rules', () => {
    expect(THREE_SHOP_PILOT_CHECKLIST).toHaveLength(7);
    expect(PILOT_ROLLBACK_PLAN).toHaveLength(4);

    for (const day of THREE_SHOP_PILOT_CHECKLIST) {
      expect(hasDevanagariScript(day.titleHinglish)).toBe(true);
      expect(hasRomanHindiWords(day.titleHinglish)).toBe(false);
      for (const line of [...day.shopkeeperTasksHinglish, ...day.vendorTasksHinglish]) {
        expect(hasDevanagariScript(line)).toBe(true);
        expect(hasRomanHindiWords(line)).toBe(false);
      }
    }
    for (const rb of PILOT_ROLLBACK_PLAN) {
      expect(hasDevanagariScript(rb.detailHinglish)).toBe(true);
      expect(hasRomanHindiWords(rb.detailHinglish)).toBe(false);
    }

    expect(evaluatePilotBackupReminder('2026-12-22').dueNow).toBe(true);
    markPilotBackupCompleted('2026-12-22');
    expect(evaluatePilotBackupReminder('2026-12-22').dueNow).toBe(false);
    expect(evaluatePilotBackupReminder('2026-12-24').dueNow).toBe(true);
    expect(togglePilotChecklistItem('SHOPKEEPER_d0_0')['SHOPKEEPER_d0_0']).toBe(true);

    act(() => {
      root.render(<PilotChecklistAndBackupPanel lang="hinglish" defaultAudience="SHOPKEEPER" />);
    });
    expect(container.querySelector('[data-testid="pilot-checklist-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="pilot-rollback-plan-card"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Updated demo video scenes match simplified screens & have zero Roman Hindi
    const scene11 = RETAILFLOW_SCENES.find((s) => s.id === '11')!;
    const scene20 = RETAILFLOW_SCENES.find((s) => s.id === '20')!;
    expect(scene11).toBeDefined();
    expect(scene20).toBeDefined();
    expect(scene11.title.EN).toContain('30 Picture Tiles');
    expect(scene20.title.EN).toContain('WhatsApp Diagnostics');
    for (const sc of [scene11, scene20]) {
      expect(hasDevanagariScript(sc.title.HI)).toBe(true);
      expect(hasRomanHindiWords(sc.title.HI)).toBe(false);
      for (const cue of sc.cues.HI) {
        expect(hasDevanagariScript(cue.caption)).toBe(true);
        expect(hasRomanHindiWords(cue.caption)).toBe(false);
        expect(hasDevanagariScript(cue.text)).toBe(true);
        expect(hasRomanHindiWords(cue.text)).toBe(false);
      }
    }

    // Playbook doc & Firestore rules checks
    const playbook = readFileSync(resolve(process.cwd(), 'PILOT_PLAYBOOK.md'), 'utf-8');
    expect(playbook).toContain('3-Shop Pilot Playbook');
    expect(playbook).toContain('Safe Rollback Plan');
    expect(playbook).toContain('Send Diagnostics by WhatsApp');

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('function hasNoPilotPersonalData(d)');
    expect(rulesSrc).toContain('match /pilot_feedback/{feedbackId}');
    expect(rulesSrc).toContain('match /pilot_telemetry/{entryId}');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('vite/preload-helper');
    expect(viteCfg).toContain('/VendorPilotDashboardPanel');
  });
});
