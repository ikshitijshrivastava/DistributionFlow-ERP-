import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { hasAnyUnsavedDraftAnywhere } from '../src/lib/swUpdateManager';
import {
  hasCompletedCoachTour,
  hasCompletedFirstBillChallenge,
  resetCoachTourForReplay,
  resolveRoleHomePersona,
  ROLE_HOME_BUTTONS,
  searchMoreTasks,
  TOP_TEN_COMMON_TASKS,
  toPlainEasyWord
} from '../src/lib/zeroTrainingUxEngine';
import {
  applyAccessibilityAttributes,
  computeWcagContrastRatio,
  isEasyModeDefaultForRole,
  loadAccessibilityPreferences,
  meetsWcagAA,
  PHASE60_WCAG_COLOR_PAIRS,
  saveAccessibilityPreferences
} from '../src/lib/accessibilitySettingsEngine';
import {
  getAutoFilledFormDefaults,
  loadSmartDefaults,
  recordLastPurchaseSmartDefaults,
  recordLastSaleSmartDefaults
} from '../src/lib/smartDefaultsEngine';
import {
  clearUndoActionStackForTests,
  executeLastUndo,
  getLatestUndoableAction,
  isRiskyActionRequiringConfirm,
  pushUndoableAction
} from '../src/lib/universalActionUndoEngine';
import { toFriendlyOneSentenceError } from '../src/lib/friendlyErrorEngine';
import {
  clearGenericFormDraft,
  loadGenericFormDraft,
  saveGenericFormDraft
} from '../src/lib/draftPersistenceEngine';
import {
  buildDemoClipUrl,
  getVideoClipForScreen,
  SCREEN_VIDEO_CLIPS_BY_TAB
} from '../src/lib/screenVideoClipMap';
import { RoleHomeScreen } from '../src/components/RoleHomeScreen';
import { GuidedFirstRunOverlay } from '../src/components/GuidedFirstRunOverlay';
import { UnifiedStatusDot } from '../src/components/UnifiedStatusDot';
import { ShowMeHowClipButton } from '../src/components/ShowMeHowClipButton';
import { UndoActionBanner } from '../src/components/UndoActionBanner';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { AppTabId } from '../src/lib/helpIndex';
import type { UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u60-${role}`,
    email: `${role}@annapurnakirana.in`,
    displayName: `Demo ${role}`,
    role,
    tenantId: 'tenant-60',
    branchIds: ['shop-1'],
    territoryIds: ['*'],
    active: true
  };
}

describe('Phase 60: Zero-Training UX (Role Home <=4 Buttons, Easy Mode, 5-Min Guide, First Bill Challenge, Smart Defaults, Undo, 1-Sentence Errors, 1 Status Dot, WCAG AA, Show-Me-How Clips & 5 User Journeys)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearUndoActionStackForTests();
    document.documentElement.removeAttribute('data-easy-mode');
    document.documentElement.removeAttribute('data-large-text');
    document.documentElement.removeAttribute('data-high-contrast');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('enforces <=4 big role buttons for Cashier/Manager/Owner, Easy Mode default for cashiers & delivery boys, <=2 taps for top 10 tasks, WCAG AA contrast & Show-Me-How clip on every screen', () => {
    // 1. At most 4 big buttons per role persona
    expect(ROLE_HOME_BUTTONS.CASHIER).toHaveLength(4);
    expect(ROLE_HOME_BUTTONS.MANAGER).toHaveLength(4);
    expect(ROLE_HOME_BUTTONS.OWNER).toHaveLength(4);
    expect(ROLE_HOME_BUTTONS.CASHIER.map((b) => b.labelEn)).toEqual(['New Bill', 'Return', 'Hold list', 'Close shift']);
    expect(ROLE_HOME_BUTTONS.MANAGER.map((b) => b.labelEn)).toEqual(['Today', 'Stock', 'Orders', 'Money']);
    expect(ROLE_HOME_BUTTONS.OWNER.map((b) => b.labelEn)).toEqual(["Today's summary", 'To fix', 'Reports', 'Settings']);

    // Top 10 common tasks all reachable in <= 2 taps
    expect(TOP_TEN_COMMON_TASKS).toHaveLength(10);
    for (const task of TOP_TEN_COMMON_TASKS) {
      expect(task.tapsFromHome).toBeLessThanOrEqual(2);
    }

    // 2. Easy Mode ON by default for cashiers & delivery boys, plain words strip jargon
    expect(isEasyModeDefaultForRole('retail_cashier')).toBe(true);
    expect(isEasyModeDefaultForRole('retail_delivery_boy')).toBe(true);
    expect(isEasyModeDefaultForRole('delivery_exec')).toBe(true);
    expect(isEasyModeDefaultForRole('distributor_owner')).toBe(false);
    expect(loadAccessibilityPreferences('retail_cashier').easyMode).toBe(true);
    expect(toPlainEasyWord('Reconciliation', true, 'en')).toBe('Bank Match');
    expect(toPlainEasyWord('Grand Total', true, 'hinglish')).toBe('कुल बिल');

    // 3. WCAG AA contrast verified mathematically (>= 4.5:1 normal text)
    for (const pair of PHASE60_WCAG_COLOR_PAIRS) {
      expect(computeWcagContrastRatio(pair.fg, pair.bg)).toBeGreaterThanOrEqual(4.5);
      expect(meetsWcagAA(pair.fg, pair.bg, pair.large)).toBe(true);
    }

    // 4. Every screen tab has a <= 30s Demo Studio clip in EN & Devanagari Hinglish (zero Roman Hindi)
    const allTabs = Object.keys(SCREEN_VIDEO_CLIPS_BY_TAB) as AppTabId[];
    expect(allTabs.length).toBe(28);
    for (const tab of allTabs) {
      const clip = getVideoClipForScreen(tab);
      expect(clip.durationSec).toBeLessThanOrEqual(30);
      expect(buildDemoClipUrl(clip, 'hinglish')).toContain(`scene=${clip.sceneId}&lang=HI`);
      expect(hasDevanagariScript(clip.titleHinglish)).toBe(true);
      expect(hasRomanHindiWords(clip.titleHinglish)).toBe(false);
      for (const st of clip.stepsHinglish) {
        expect(hasDevanagariScript(st)).toBe(true);
        expect(hasRomanHindiWords(st)).toBe(false);
      }
    }
  });

  it('runs 5 scripted non-technical user journeys & verifies exact tap counts and fast completion times', async () => {
    const journeyMetrics: Array<{ name: string; taps: number; durationMs: number }> = [];

    // ===== JOURNEY 1: First-Time Cashier (Easy Mode default -> 4 big buttons -> First Bill Challenge in 5 taps) =====
    const j1Start = performance.now();
    let j1Taps = 0;
    let openedDest: { tab: AppTabId; sub?: string } | null = null;
    let challengeOpen = false;
    const cashier = makeUser('retail_cashier');
    const cashierPrefs = loadAccessibilityPreferences(cashier.role);
    expect(cashierPrefs.easyMode).toBe(true);
    expect(resolveRoleHomePersona(cashier.role)).toBe('CASHIER');

    act(() => {
      root.render(
        <RoleHomeScreen
          user={cashier}
          lang="hinglish"
          companyName="Annapurna Kirana"
          a11yPrefs={cashierPrefs}
          onUpdateA11yPrefs={() => {}}
          onOpenDestination={(tab, sub) => { openedDest = { tab, sub }; }}
          onStartCoachTour={() => {}}
          onStartFirstBillChallenge={() => { challengeOpen = true; }}
        />
      );
    });
    expect(container.querySelectorAll('[data-testid^="role-home-btn-"]')).toHaveLength(4);
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Tap 1: New Bill button
    act(() => { (container.querySelector('[data-testid="role-home-btn-new_bill"]') as HTMLButtonElement).click(); j1Taps += 1; });
    expect(openedDest).toEqual({ tab: 'retail', sub: 'COUNTER' });

    // Tap 2: Open First Bill Challenge -> Taps 3 & 4 pick 2 sample items -> Tap 5 Save Sample Bill
    act(() => { (container.querySelector('[data-testid="role-home-first-bill-challenge-btn"]') as HTMLButtonElement).click(); j1Taps += 1; });
    expect(challengeOpen).toBe(true);
    act(() => {
      root.render(
        <GuidedFirstRunOverlay uid={cashier.uid} role={cashier.role} lang="hinglish" mode="FIRST_BILL_CHALLENGE" onClose={() => {}} />
      );
    });
    act(() => { (container.querySelector('[data-testid="challenge-item-kir-sugar"]') as HTMLButtonElement).click(); j1Taps += 1; });
    act(() => { (container.querySelector('[data-testid="challenge-item-kir-atta"]') as HTMLButtonElement).click(); j1Taps += 1; });
    act(() => { (container.querySelector('[data-testid="challenge-save-sample-bill-btn"]') as HTMLButtonElement).click(); j1Taps += 1; });
    expect(container.querySelector('[data-testid="first-bill-challenge-success"]')).not.toBeNull();
    expect(hasCompletedFirstBillChallenge(cashier.uid)).toBe(true);
    journeyMetrics.push({ name: 'J1: First-Time Cashier + First Bill Challenge', taps: j1Taps, durationMs: Math.round((performance.now() - j1Start) * 100) / 100 });
    expect(j1Taps).toBe(5);

    // ===== JOURNEY 2: Cashier Return + Universal 1-Tap Undo (Zero unnecessary confirmation popups!) =====
    const j2Start = performance.now();
    let j2Taps = 0;
    let cartQty = 1;
    expect(isRiskyActionRequiringConfirm('ADD_CART_ITEM')).toBe(false);
    expect(isRiskyActionRequiringConfirm('HOLD_BILL')).toBe(false);
    expect(isRiskyActionRequiringConfirm('VOID_BILL')).toBe(true);
    expect(isRiskyActionRequiringConfirm('LOCK_DAY_CLOSE')).toBe(true);

    pushUndoableAction({
      labelEn: 'Added Lux Soap to cart',
      labelHinglish: 'Lux Soap कार्ट में जोड़ा',
      undo: () => { cartQty = 0; }
    });
    expect(getLatestUndoableAction()).not.toBeNull();
    act(() => { root.render(<UndoActionBanner lang="hinglish" />); });
    expect(container.querySelector('[data-testid="universal-undo-banner"]')).not.toBeNull();
    await act(async () => {
      (container.querySelector('[data-testid="universal-undo-btn"]') as HTMLButtonElement).click();
      j2Taps += 1;
    });
    expect(cartQty).toBe(0);
    expect((await executeLastUndo()).ok).toBe(false);
    journeyMetrics.push({ name: 'J2: Cashier Universal 1-Tap Undo', taps: j2Taps, durationMs: Math.round((performance.now() - j2Start) * 100) / 100 });
    expect(j2Taps).toBe(1);

    // ===== JOURNEY 3: Manager Checking Stock & Reaching Purchase in 2 Taps + Smart Defaults Auto-Fill =====
    const j3Start = performance.now();
    let j3Taps = 0;
    const manager = makeUser('retail_manager');
    let mgrTarget: { tab: AppTabId; sub?: string } | null = null;
    act(() => {
      root.render(
        <RoleHomeScreen
          user={manager}
          lang="en"
          companyName="Annapurna Kirana"
          a11yPrefs={loadAccessibilityPreferences(manager.role)}
          onUpdateA11yPrefs={() => {}}
          onOpenDestination={(tab, sub) => { mgrTarget = { tab, sub }; }}
          onStartCoachTour={() => {}}
          onStartFirstBillChallenge={() => {}}
        />
      );
    });
    // Tap 1: Open More drawer -> Search "purchase" -> Tap 2: Pick Add Purchase Bill (<= 2 taps!)
    act(() => { (container.querySelector('[data-testid="role-home-more-btn"]') as HTMLButtonElement).click(); j3Taps += 1; });
    expect(searchMoreTasks('purchase').length).toBeGreaterThanOrEqual(1);
    act(() => { (container.querySelector('[data-testid="more-task-more-purchase"]') as HTMLButtonElement).click(); j3Taps += 1; });
    expect(mgrTarget).toEqual({ tab: 'procurement', sub: undefined });

    // Smart Defaults: auto-fill last supplier, last customer, last rate & today's IST date + 1-tap Repeat!
    recordLastPurchaseSmartDefaults({
      tenantId: manager.tenantId,
      supplierName: 'Kaveri Wholesale Traders',
      items: [{ skuId: 'kir-sugar', skuName: 'Loose Sugar', qty: 50, unitPriceINR: 41 }]
    });
    recordLastSaleSmartDefaults({
      tenantId: manager.tenantId,
      customerName: 'Sunita Verma',
      customerPhone: '9845022334',
      paymentMode: 'UPI',
      items: [{ skuId: 'kir-sugar', skuName: 'Loose Sugar', qty: 2, unitPriceINR: 48 }]
    });
    const autoFilled = getAutoFilledFormDefaults(manager.tenantId, 'kir-sugar');
    expect(autoFilled.todayDateIst).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(autoFilled.supplierName).toBe('Kaveri Wholesale Traders');
    expect(autoFilled.customerName).toBe('Sunita Verma');
    expect(autoFilled.lastSellingRateINR).toBe(48);
    expect(autoFilled.lastPurchaseRateINR).toBe(41);
    expect(autoFilled.canRepeatLastBill).toBe(true);
    expect(loadSmartDefaults(manager.tenantId).lastBillRepeat?.items).toHaveLength(1);
    journeyMetrics.push({ name: 'J3: Manager 2-Tap More Search + Smart Defaults', taps: j3Taps, durationMs: Math.round((performance.now() - j3Start) * 100) / 100 });
    expect(j3Taps).toBe(2);

    // ===== JOURNEY 4: First-Time Owner Checking 1 Status Dot, Watching "Show Me How", Toggling Large Text + High Contrast & Skipping/Replaying 5-Min Tour =====
    const j4Start = performance.now();
    let j4Taps = 0;
    const owner = makeUser('retail_owner');
    const Journey4Harness: React.FC = () => {
      const [prefs, setPrefs] = React.useState(() => loadAccessibilityPreferences(owner.role));
      return (
        <div>
          <UnifiedStatusDot lang="hinglish" isOnline={false} syncStatus="OFFLINE_QUEUED" unsyncedBillsCount={3} printerReady={false} />
          <ShowMeHowClipButton tab="dashboard" lang="hinglish" />
          <RoleHomeScreen
            user={owner}
            lang="hinglish"
            companyName="Annapurna Kirana"
            a11yPrefs={prefs}
            onUpdateA11yPrefs={(next) => {
              setPrefs(next);
              saveAccessibilityPreferences(next);
            }}
            onOpenDestination={() => {}}
            onStartCoachTour={() => {}}
            onStartFirstBillChallenge={() => {}}
          />
        </div>
      );
    };

    act(() => {
      root.render(<Journey4Harness />);
    });
    // Tap 1: Unified Header Status Dot explains network, sync, printer & unsynced bills in plain words
    act(() => { (container.querySelector('[data-testid="unified-header-status-dot"]') as HTMLButtonElement).click(); j4Taps += 1; });
    const popText = container.querySelector('[data-testid="unified-status-popover"]')?.textContent || '';
    expect(popText).toContain('3');
    expect(hasDevanagariScript(popText)).toBe(true);
    expect(hasRomanHindiWords(popText)).toBe(false);

    // Tap 2: Open Show-Me-How Video Clip modal
    act(() => { (container.querySelector('[data-testid="show-me-how-video-btn"]') as HTMLButtonElement).click(); j4Taps += 1; });
    expect(container.querySelector('[data-testid="show-me-how-modal"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="show-me-how-watch-link"]')?.getAttribute('href')).toContain('/demo-player.html?scene=08&lang=HI');

    // Taps 3 & 4: Enable Large Text & High Contrast! (stateful harness re-renders between taps just like production)
    act(() => { (container.querySelector('[data-testid="toggle-large-text-btn"]') as HTMLButtonElement).click(); j4Taps += 1; });
    act(() => { (container.querySelector('[data-testid="toggle-high-contrast-btn"]') as HTMLButtonElement).click(); j4Taps += 1; });
    applyAccessibilityAttributes(loadAccessibilityPreferences(owner.role));
    expect(document.documentElement.getAttribute('data-large-text')).toBe('1');
    expect(document.documentElement.getAttribute('data-high-contrast')).toBe('1');

    // Coach Tour skip & replay lifecycle (Tap 5: Skip)
    act(() => {
      root.render(<GuidedFirstRunOverlay uid={owner.uid} role={owner.role} lang="hinglish" mode="COACH_TOUR" onClose={() => {}} />);
    });
    act(() => { (container.querySelector('[data-testid="coach-tour-skip-btn"]') as HTMLButtonElement).click(); j4Taps += 1; });
    expect(hasCompletedCoachTour(owner.uid, 'OWNER')).toBe(true);
    resetCoachTourForReplay(owner.uid, 'OWNER');
    expect(hasCompletedCoachTour(owner.uid, 'OWNER')).toBe(false);
    journeyMetrics.push({ name: 'J4: Owner Status Dot + Show-Me-How + A11y + Guide', taps: j4Taps, durationMs: Math.round((performance.now() - j4Start) * 100) / 100 });
    expect(j4Taps).toBe(5);

    // ===== JOURNEY 5: Offline Cashier Error -> 1-Sentence Plain Guidance + Form Auto-Save Recovery =====
    const j5Start = performance.now();
    const j5Taps = 1;
    const netErrEn = toFriendlyOneSentenceError(new Error('FirebaseError: network failed to fetch'), 'en');
    const netErrHi = toFriendlyOneSentenceError(new Error('FirebaseError: network failed to fetch'), 'hinglish');
    const mrpErrEn = toFriendlyOneSentenceError(new Error('MRP Guard exceeded'), 'en');
    // Strictly one sentence (no multi-sentence paragraphs!)
    expect(netErrEn.text.split('. ').length).toBe(1);
    expect(mrpErrEn.text.split('. ').length).toBe(1);
    expect(hasDevanagariScript(netErrHi.text)).toBe(true);
    expect(hasRomanHindiWords(netErrHi.text)).toBe(false);

    // Universal form auto-save & restore
    saveGenericFormDraft('tenant-60', 'quick_supplier_bill', { supplier: 'Kaveri Wholesale', amount: 4250 });
    const loadedDraft = loadGenericFormDraft<{ supplier: string; amount: number }>('tenant-60', 'quick_supplier_bill');
    expect(loadedDraft?.data).toEqual({ supplier: 'Kaveri Wholesale', amount: 4250 });
    clearGenericFormDraft('tenant-60', 'quick_supplier_bill');
    expect(loadGenericFormDraft('tenant-60', 'quick_supplier_bill')).toBeNull();
    journeyMetrics.push({ name: 'J5: Friendly 1-Sentence Error + Form Auto-Save', taps: j5Taps, durationMs: Math.round((performance.now() - j5Start) * 100) / 100 });

    // Every single scripted journey finishes cleanly in < 2 seconds!
    expect(journeyMetrics).toHaveLength(5);
    for (const jm of journeyMetrics) {
      expect(jm.durationMs).toBeLessThan(2000);
    }
  });

  it('ensures stale PWA Service Worker & HTML caches never pin users on an old version', () => {
    expect(hasAnyUnsavedDraftAnywhere()).toBe(false);
    saveGenericFormDraft('tenant-60', 'draft_check', { note: 'editing' });
    expect(hasAnyUnsavedDraftAnywhere()).toBe(true);
    clearGenericFormDraft('tenant-60', 'draft_check');
    expect(hasAnyUnsavedDraftAnywhere()).toBe(false);

    const headersTxt = readFileSync(resolve(process.cwd(), 'public/_headers'), 'utf-8');
    expect(headersTxt).toContain('/index.html');
    expect(headersTxt).toContain('/sw.js');
    expect(headersTxt).toContain('Cache-Control: no-cache, no-store, must-revalidate');

    const viteTxt = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteTxt).toContain('cleanupOutdatedCaches: true');

    const mainTxt = readFileSync(resolve(process.cwd(), 'src/main.tsx'), 'utf-8');
    expect(mainTxt).toContain('installSwUpdateWatcher()');
  });
});
