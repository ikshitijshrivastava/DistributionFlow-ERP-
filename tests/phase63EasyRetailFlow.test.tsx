import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildKiranaDemoTenantOrg } from '../src/lib/retailKiranaDemoData';
import { resolveProductCardStatuses } from '../src/lib/entitlementsEngine';
import { resolveRetailSiteLanding } from '../src/lib/siteConfig';
import {
  loadRetailTilePhotos,
  MAX_PICTURE_TILES,
  recordRetailItemUsage,
  saveRetailTilePhoto,
  selectTop30MostUsedItems
} from '../src/lib/retailItemPhotoStore';
import {
  buildPrinterTestSlip,
  convertReviewedRowsToProductSkus,
  parseItemsFromPhotoPriceListText,
  parseItemsFromSpreadsheetText,
  PRINTER_PLAIN_FIXES,
  SAMPLE_SETUP_CSV_TEXT,
  SCANNER_PLAIN_FIXES,
  validateScannerTestCode
} from '../src/lib/retailTenMinSetupEngine';
import {
  loadPerUserLanguageAndTextSize,
  savePerUserLanguageAndTextSize
} from '../src/lib/accessibilitySettingsEngine';
import { toFriendlyOneSentenceError } from '../src/lib/friendlyErrorEngine';
import { matchRetailVoiceCommand } from '../src/lib/retailVoiceCommandEngine';
import {
  ALL_60_HOW_DO_I_GUIDES,
  filterAllHowDoIGuides,
  getHowDoIGuideClip,
  getHowDoIGuideText
} from '../src/lib/howDoIGuides';
import {
  buildUsabilityReportByJourney,
  buildUsabilityReportCsv,
  clearUsabilityRunsForTests,
  FIVE_SCRIPTED_USABILITY_JOURNEYS,
  recordUsabilityJourneyRun,
  USABILITY_MAX_SECONDS_BUDGET,
  USABILITY_MAX_TAPS_BUDGET
} from '../src/lib/usabilityTestKitEngine';
import { RetailPosCounterPanel } from '../src/components/retail/RetailPosCounterPanel';
import { RetailFlowSetupWizard } from '../src/components/retail/RetailFlowSetupWizard';
import { RetailOwnerTodayHome, type OwnerTodayDestination } from '../src/components/retail/RetailOwnerTodayHome';
import { RetailVoiceCommandButton } from '../src/components/retail/RetailVoiceCommandButton';
import { RetailUsabilityTestKitPanel } from '../src/components/retail/RetailUsabilityTestKitPanel';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { buildRetailShopConfig, saveRetailShopConfig } from '../src/lib/retailFlowConfig';
import { buildKiranaDemoBatches, buildKiranaDemoProducts, KIRANA_DEMO_COMPANY_SETTINGS } from '../src/lib/retailKiranaDemoData';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { ProductSKU, UserProfile } from '../src/types/domain';

function makeManyProducts(count: number): ProductSKU[] {
  const base = buildKiranaDemoProducts();
  const out: ProductSKU[] = [...base];
  for (let i = base.length; i < count; i++) {
    out.push({
      id: `sku-top-${i + 1}`,
      skuCode: `TOP-${i + 1}`,
      barcode: `8906300${String(i).padStart(4, '0')}`,
      name: `Kirana Item ${i + 1}`,
      brand: 'Shop',
      category: 'General',
      principalId: 'pr-1',
      hsnCode: '2106',
      gstRate: 5,
      cessRate: 0,
      uom: 'PCS',
      mrp: 50 + i,
      purchasePrice: 40 + i,
      sellingPrice: 48 + i,
      reorderLevel: 5,
      active: true,
      channels: ['retail']
    });
  }
  return out;
}

const DEMO_OWNER: UserProfile = {
  uid: 'u63-owner',
  email: 'owner@annapurnakirana.in',
  displayName: 'Ramesh Owner',
  role: 'retail_owner',
  tenantId: 'tenant-63',
  branchIds: ['shop-1'],
  territoryIds: ['*'],
  active: true
};

describe('Phase 63: First-Time Easy RetailFlow (Clean Counter + 30 Picture Tiles, 10-Min Setup, Per-User Language/Text Size, Plain Zero-Code Errors, Owner Today Home, Hinglish Voice Commands, 60 Help Guides & 5-Journey Usability Test Kit)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearUsabilityRunsForTests();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Opens Clean Counter with only Scan/Search, Cart, Pay & More; hides Discount/Customer/Hold/Offers/Returns behind clear buttons & stores compressed photos for up to 30 top items', () => {
    const products = makeManyProducts(36);
    saveRetailShopConfig(DEMO_OWNER.tenantId, buildRetailShopConfig({
      shopType: 'GENERAL_KIRANA',
      shopSize: 'SMALL',
      gstStatus: 'REGULAR',
      language: 'en',
      wizardCompleted: true
    }));

    recordRetailItemUsage(DEMO_OWNER.tenantId, 'sku-top-35');
    recordRetailItemUsage(DEMO_OWNER.tenantId, 'sku-top-35');
    const top30 = selectTop30MostUsedItems(products, DEMO_OWNER.tenantId);
    expect(top30).toHaveLength(MAX_PICTURE_TILES);
    expect(top30[0].id).toBe('sku-top-35');

    for (let i = 0; i < 32; i++) {
      const res = saveRetailTilePhoto(DEMO_OWNER.tenantId, `sku-photo-${i}`, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
      expect(res.ok).toBe(true);
    }
    expect(Object.keys(loadRetailTilePhotos(DEMO_OWNER.tenantId))).toHaveLength(30);
    saveRetailTilePhoto(DEMO_OWNER.tenantId, 'sku-top-35', 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');

    act(() => {
      root.render(
        <RetailPosCounterPanel
          user={DEMO_OWNER}
          lang="en"
          companySettings={KIRANA_DEMO_COMPANY_SETTINGS}
          products={products}
          outletId="shop-1"
          isOnline={true}
          onNotify={() => {}}
        />
      );
    });

    expect(container.querySelector('[data-testid="retail-pos-search-input"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-complete-bill-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-counter-more-btn"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid^="retail-quick-key-"]')).toHaveLength(30);
    expect(container.querySelector('[data-testid="retail-tile-img-sku-top-35"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-customer-fields-box"]')).toBeNull();
    expect(container.querySelector('[data-testid="retail-discount-tier-box"]')).toBeNull();
    expect(container.querySelector('[data-testid="retail-counter-more-drawer"]')).toBeNull();

    act(() => {
      (container.querySelector('[data-testid="retail-counter-more-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="retail-more-discount-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-more-customer-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-more-hold-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-more-offers-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-more-returns-btn"]')).not.toBeNull();

    act(() => {
      (container.querySelector('[data-testid="retail-more-customer-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="retail-customer-fields-box"]')).not.toBeNull();
  });

  it('2. Delivers 10-minute setup (printer test print, scanner test with plain fixes, CSV/Excel & photo price-list import with review screen), per-user language/text size & zero-code plain errors', () => {
    const slip = buildPrinterTestSlip({ shopName: 'Annapurna Kirana', gstStatus: 'REGULAR', width: '58mm' });
    expect(slip).toContain('PRINTER TEST SLIP');
    expect(PRINTER_PLAIN_FIXES.length).toBeGreaterThanOrEqual(3);
    expect(SCANNER_PLAIN_FIXES.length).toBeGreaterThanOrEqual(3);
    expect(validateScannerTestCode('8901725121112', 'en').ok).toBe(true);
    expect(validateScannerTestCode('12', 'en').ok).toBe(false);

    const csvRows = parseItemsFromSpreadsheetText(SAMPLE_SETUP_CSV_TEXT);
    expect(csvRows).toHaveLength(4);
    const ocrRows = parseItemsFromPhotoPriceListText('Tata Salt 1kg 28 27\nLux Soap 38 36');
    expect(ocrRows).toHaveLength(2);
    expect(convertReviewedRowsToProductSkus(csvRows)).toHaveLength(4);

    let receivedCount = 0;
    act(() => {
      root.render(
        <RetailFlowSetupWizard
          initialConfig={buildRetailShopConfig({ shopType: 'GENERAL_KIRANA', shopSize: 'SMALL', gstStatus: 'REGULAR', language: 'en', wizardCompleted: false })}
          lang="en"
          onComplete={(_cfg, imported) => { receivedCount = imported?.length ?? 0; }}
        />
      );
    });
    act(() => { (container.querySelector('[data-testid="setup-printer-test-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="setup-printer-slip-preview"]')).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="setup-scanner-test-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="setup-scanner-result"]')?.textContent).toContain('8901725121112');
    act(() => { (container.querySelector('[data-testid="setup-mode-csv-btn"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="setup-load-sample-csv-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="setup-items-review-table"]')).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="setup-confirm-items-btn"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="retail-wizard-save-btn"]') as HTMLButtonElement).click(); });
    expect(receivedCount).toBe(4);

    savePerUserLanguageAndTextSize('cashier-alice', 'retail_cashier', { language: 'en', textSize: 'extra_large' });
    savePerUserLanguageAndTextSize('cashier-ravi', 'retail_cashier', { language: 'hinglish', textSize: 'normal' });
    expect(loadPerUserLanguageAndTextSize('cashier-alice', 'retail_cashier')).toMatchObject({ language: 'en', textSize: 'extra_large' });
    expect(loadPerUserLanguageAndTextSize('cashier-ravi', 'retail_cashier')).toMatchObject({ language: 'hinglish', textSize: 'normal' });

    const authErr = toFriendlyOneSentenceError(new Error('FirebaseError: Firebase: Error (auth/wrong-password).'), 'en');
    expect(authErr.text).not.toMatch(/auth\/|FirebaseError|ERR_|TS\d+/i);
    expect(authErr.text).toContain('Sign In');
    const netErrHi = toFriendlyOneSentenceError(new Error('ERR_503 network timeout'), 'hinglish');
    expect(netErrHi.text).not.toMatch(/ERR_|503/);
    expect(hasDevanagariScript(netErrHi.text)).toBe(true);
    expect(hasRomanHindiWords(netErrHi.text)).toBe(false);
  });

  it('3. Renders Owner Today Home (6 tappable cards), matches Hinglish voice commands, ships 60 Help how-to entries with 30s clips & runs the 5-journey Usability Test Kit (<=6 taps, <=90s)', () => {
    const products = buildKiranaDemoProducts();
    const batches = buildKiranaDemoBatches(products);
    const jumped: OwnerTodayDestination[] = [];
    act(() => {
      root.render(
        <RetailOwnerTodayHome
          user={DEMO_OWNER}
          lang="hinglish"
          outletId="shop-1"
          products={products}
          batches={batches}
          onJumpToView={(v) => jumped.push(v)}
        />
      );
    });
    for (const id of ['sales', 'cash', 'upi', 'reorder', 'dues', 'tofix']) {
      const btn = container.querySelector(`[data-testid="owner-today-card-${id}"]`) as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
      act(() => { btn!.click(); });
    }
    expect(jumped).toEqual(['REPORTS', 'DAY_CLOSE', 'PAYMENTS', 'STOCK_CONTROL', 'PAYMENTS', 'SAFETY_BACKUP']);

    expect(matchRetailVoiceCommand('naya bill').commandId).toBe('OPEN_NEW_BILL');
    expect(matchRetailVoiceCommand('stock dekho').commandId).toBe('OPEN_STOCK');
    expect(matchRetailVoiceCommand('दुकान बंद').commandId).toBe('OPEN_DAY_CLOSE');
    expect(matchRetailVoiceCommand('वापसी').commandId).toBe('OPEN_RETURNS');
    let executedCmd = '';
    act(() => {
      root.render(
        <RetailVoiceCommandButton
          lang="hinglish"
          onExecuteCommand={(m) => { executedCmd = m.commandId || ''; }}
        />
      );
    });
    act(() => { (container.querySelector('[data-testid="retail-voice-command-btn"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="voice-quick-cmd-OPEN_STOCK"]') as HTMLButtonElement).click(); });
    expect(executedCmd).toBe('OPEN_STOCK');

    expect(ALL_60_HOW_DO_I_GUIDES).toHaveLength(60);
    expect(filterAllHowDoIGuides('picture', 'ALL').length).toBeGreaterThanOrEqual(1);
    for (const g of ALL_60_HOW_DO_I_GUIDES) {
      const clip = getHowDoIGuideClip(g, 'hinglish');
      expect(clip.durationSec).toBeLessThanOrEqual(30);
      expect(clip.clipUrlEn).toContain('lang=EN');
      expect(clip.clipUrlHinglish).toContain('lang=HI');
      const hi = getHowDoIGuideText(g, 'hinglish');
      expect(hasDevanagariScript(hi.question)).toBe(true);
      expect(hasRomanHindiWords(hi.question)).toBe(false);
    }
    act(() => {
      root.render(<HelpCenterPanel lang="hinglish" onGoToTab={() => {}} />);
    });
    expect(container.querySelector('[data-testid="how-do-i-cat-ALL"]')?.textContent).toContain('60');
    expect(container.querySelector('[data-testid="how-do-i-clip-hdi-01-quick-bill"]')).not.toBeNull();

    expect(FIVE_SCRIPTED_USABILITY_JOURNEYS).toHaveLength(5);
    for (const j of FIVE_SCRIPTED_USABILITY_JOURNEYS) {
      expect(j.plannedTaps).toBeLessThanOrEqual(USABILITY_MAX_TAPS_BUDGET);
      expect(j.targetSeconds).toBeLessThanOrEqual(USABILITY_MAX_SECONDS_BUDGET);
    }

    recordUsabilityJourneyRun({ journeyId: 'make_bill', testerName: 'Ravi', taps: 3, elapsedSeconds: 22, feedbackRating: 'EASY' });
    recordUsabilityJourneyRun({ journeyId: 'take_return', testerName: 'Ravi', taps: 8, elapsedSeconds: 95, feedbackRating: 'CONFUSING', feedbackNote: 'Too many taps' });
    const rep = buildUsabilityReportByJourney([
      { runId: 'r1', journeyId: 'make_bill', testerName: 'Ravi', taps: 3, elapsedSeconds: 22, feedbackRating: 'EASY', exceedsTapBudget: false, exceedsTimeBudget: false, passedBudget: true, completedAtIst: '2026-12-21T23:55:00+05:30' },
      { runId: 'r2', journeyId: 'take_return', testerName: 'Ravi', taps: 8, elapsedSeconds: 95, feedbackRating: 'CONFUSING', exceedsTapBudget: true, exceedsTimeBudget: true, passedBudget: false, completedAtIst: '2026-12-21T23:56:00+05:30' }
    ]);
    expect(rep.rows.find((r) => r.journeyId === 'make_bill')?.status).toBe('PASS');
    expect(rep.rows.find((r) => r.journeyId === 'take_return')?.status).toBe('NEEDS_FIX');
    expect(buildUsabilityReportCsv([])).toContain('Journey,Tester,Taps,Seconds');

    act(() => {
      root.render(<RetailUsabilityTestKitPanel lang="hinglish" onNotify={() => {}} />);
    });
    act(() => { (container.querySelector('[data-testid="usability-start-make_bill"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="usability-record-tap-btn"]') as HTMLButtonElement).click(); });
    act(() => { (container.querySelector('[data-testid="usability-save-run-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="usability-results-report"]')).not.toBeNull();
  });

  it('4. Ensures Kirana Demo unlocks all 13/13 RetailFlow modules directly (never locked or DistributionFlow) & prevents Workbox SW from hijacking 30s video /demo-player.html to login', () => {
    const kiranaOrg = buildKiranaDemoTenantOrg();
    expect(kiranaOrg.customerType).toBe('RETAILER');
    const landing = resolveRetailSiteLanding({ currentTenantOrg: kiranaOrg, isSuperAdmin: false, demoMode: true });
    expect(landing.decision).toBe('RETAILFLOW_DIRECT');
    expect(landing.hasRetailFlow).toBe(true);
    expect(landing.hasDistributionFlow).toBe(false);

    const cards = resolveProductCardStatuses(kiranaOrg);
    const rfCard = cards.find((c) => c.productId === 'RETAILFLOW');
    expect(rfCard?.state).not.toBe('LOCKED');
    expect(['ACTIVE', 'BETA']).toContain(rfCard?.state);
    expect(rfCard?.enabledModuleCount).toBe(rfCard?.totalModuleCount);

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('navigateFallbackDenylist');
    expect(viteCfg).toContain('demo-player');

    const playerHtml = readFileSync(resolve(process.cwd(), 'public/demo-player.html'), 'utf-8');
    expect(playerHtml).toContain("params.get('scene')");
    expect(playerHtml).toContain("id: '11'");
    expect(playerHtml).toContain("id: '20'");

    // Prevent Tailwind v3 from parsing regex character classes containing ':' as broken CSS arbitrary properties!
    const feeSrc = readFileSync(resolve(process.cwd(), 'src/lib/friendlyErrorEngine.ts'), 'utf-8');
    const setupSrc = readFileSync(resolve(process.cwd(), 'src/lib/retailTenMinSetupEngine.ts'), 'utf-8');
    expect(feeSrc).not.toContain('[-_:\\s]');
    expect(setupSrc).not.toContain('[-:|]');
    expect(viteCfg).toContain('import.meta.dirname');
  });
});
