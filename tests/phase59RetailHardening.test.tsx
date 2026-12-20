import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  appendRetailAuditEntry,
  applyRetailBackupRestore,
  assertNoCardCredentials,
  buildVerifiedRetailBackupJson,
  clearRetailCartCrashDraft,
  clearRetailDayCloseCrashDraft,
  createRetailAuditEntry,
  deleteCustomerPersonalDataOnRequest,
  dryRunRetailBackupRestore,
  evaluateUnsyncedBillsGuard,
  exportCustomerPersonalData,
  loadRetailAuditEntries,
  loadRetailCartCrashDraft,
  loadRetailDayCloseCrashDraft,
  saveRetailCartCrashDraft,
  saveRetailDayCloseCrashDraft,
  validateCustomerMobileConsent
} from '../src/lib/retailHardeningEngine';
import {
  clearMemoryIdbFallbackForTests,
  getAllRetailBillsFromIdb,
  putRetailBillRecord
} from '../src/lib/retailIndexedDbStore';
import { createRetailPosBill } from '../src/lib/retailFlowEngine';
import { registerRetailTill } from '../src/lib/retailPinAuth';
import {
  buildKiranaDemoBatches,
  buildKiranaDemoKhataCustomers,
  buildKiranaDemoOffers,
  buildKiranaDemoProducts,
  KIRANA_DEMO_SHOP_NAME
} from '../src/lib/retailKiranaDemoData';
import {
  getSparkQuotaMonitorReport,
  recordFirestoreReads,
  recordFirestoreWrites,
  resetDailyReadsStore,
  resetDailyWritesStore
} from '../src/lib/sparkQuotaEngine';
import { hasAnyUnsavedDraft } from '../src/lib/draftPersistenceEngine';
import { RetailHardeningPanel } from '../src/components/retail/RetailHardeningPanel';
import { ALL_SUITE_SCENES, RETAILFLOW_SCENES } from '../demo-videos/scenes/index.mjs';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { RetailLoyaltyAccount, UserProfile } from '../src/types/domain';

function makeOwner(): UserProfile {
  return {
    uid: 'own-59',
    email: 'owner59@kirana.in',
    displayName: 'Kirana Owner 59',
    role: 'retail_owner',
    tenantId: 'tenant-59',
    branchIds: ['shop-kirana-hsr'],
    territoryIds: ['*'],
    active: true
  };
}

describe('Phase 59: RetailFlow Hardening (Audit, Privacy/Consent, Crash Recovery, Dry-Run Restore, Spark Read+Write Quota, Kirana Demo & 10 RetailFlow Videos)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearMemoryIdbFallbackForTests();
    resetDailyReadsStore();
    resetDailyWritesStore();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('enforces mandatory audit reasons for discounts/voids/returns/price changes/stock adjustments/exceptions & logs till open/close + PIN failures', () => {
    const missingReason = createRetailAuditEntry({
      tenantId: 't-59', outletId: 'shop-1', action: 'RETAIL_DISCOUNT',
      entityType: 'retail_bill', entityId: 'b-1', actorUid: 'u1', actorName: 'Owner', actorRole: 'retail_owner', reason: 'ok'
    });
    expect(missingReason.ok).toBe(false);

    const actions = [
      'RETAIL_DISCOUNT', 'RETAIL_VOID', 'RETAIL_RETURN', 'RETAIL_PRICE_CHANGE',
      'RETAIL_STOCK_ADJUSTMENT', 'RETAIL_TILL_OPEN', 'RETAIL_TILL_CLOSE', 'RETAIL_PIN_FAILURE', 'RETAIL_EXCEPTION'
    ] as const;

    for (const actType of actions) {
      const res = createRetailAuditEntry({
        tenantId: 't-59', outletId: 'shop-1', tillId: 'till-1', action: actType,
        entityType: 'retail_bill', entityId: `e-${actType}`, actorUid: 'u1', actorName: 'Owner', actorRole: 'retail_owner',
        reason: `Audited ${actType} on counter`
      });
      expect(res.ok).toBe(true);
      if (res.ok) appendRetailAuditEntry('t-59', res.entry);
    }
    expect(loadRetailAuditEntries('t-59')).toHaveLength(9);
  });

  it('blocks card credentials, enforces customer mobile consent, and supports 1-tap customer data export & deletion/anonymization on request', () => {
    expect(assertNoCardCredentials({ cardLast4Digits: '4242', cardApprovalCode: 'APP1' }).ok).toBe(true);
    const badCard = assertNoCardCredentials({ payment: { cardNumber: '4111111111111111', cvv: '999' } });
    expect(badCard.ok).toBe(false);

    expect(validateCustomerMobileConsent({ mobile: '9845022334', consentGiven: false }).ok).toBe(false);
    expect(validateCustomerMobileConsent({ mobile: '9845022334', consentGiven: true }).ok).toBe(true);

    const khata = buildKiranaDemoKhataCustomers();
    const loyalty: RetailLoyaltyAccount[] = [{
      id: '9845022334', mobile: '9845022334', customerName: 'Sunita Verma', consentGiven: true,
      consentAt: '2026-12-20T09:00:00+05:30', pointsBalance: 80, lifetimeEarned: 100, lifetimeBurned: 20,
      lots: [], updatedAt: '2026-12-20T09:00:00+05:30'
    }];

    const exp = exportCustomerPersonalData({ mobile: '9845022334', loyaltyAccounts: loyalty, khataCustomers: khata, bills: [] });
    expect(exp.ok).toBe(true);
    if (exp.ok) {
      expect(exp.jsonText).toContain('RETAILFLOW_CUSTOMER_DATA_EXPORT_V59');
      expect(exp.payload.consentGiven).toBe(true);
    }

    const del = deleteCustomerPersonalDataOnRequest({ mobile: '9845022334', loyaltyAccounts: loyalty, khataCustomers: khata, bills: [] });
    expect(del.ok).toBe(true);
    if (del.ok) {
      expect(del.redactedCount).toBe(2);
      expect(del.updatedLoyaltyAccounts[0].mobile).toBe('DELETED');
      expect(del.updatedLoyaltyAccounts[0].anonymized).toBe(true);
      expect(del.updatedKhataCustomers[0].mobile).toBe('DELETED');
      expect(del.updatedKhataCustomers[0].anonymized).toBe(true);
    }
  });

  it('recovers open carts & half-finished day closes after crash, warns before logout on unsynced bills, blocks clearing data & performs checksum-verified dry-run backup restore', async () => {
    const tid = 'tenant-rec-59';

    saveRetailCartCrashDraft(tid, {
      outletId: 'shop-1', tillId: 'till-1', customerName: 'Meera', customerPhone: '', paymentMode: 'CASH',
      priceTier: 'RETAIL_STANDARD', items: [{ skuId: 'kir-sugar', qty: 2 }], savedAtIst: '2026-12-20T10:00:00+05:30'
    });
    saveRetailDayCloseCrashDraft(tid, {
      outletId: 'shop-1', closeDate: '2026-12-20', openingFloat: 2000, cashSales: 4500, cashCollections: 0,
      supplierCashPay: 0, drawings: 0, deposits: 0, deliveryCash: 0, posUpi: 1200, soundboxUpi: 1200,
      posCard: 0, edcCard: 0, denominations: [], varianceReason: 'Half counted drawer', savedAtIst: '2026-12-20T21:00:00+05:30'
    });
    expect(hasAnyUnsavedDraft(tid)).toBe(true);
    expect(loadRetailCartCrashDraft(tid)?.items).toHaveLength(1);
    expect(loadRetailDayCloseCrashDraft(tid)?.varianceReason).toBe('Half counted drawer');
    clearRetailCartCrashDraft(tid);
    clearRetailDayCloseCrashDraft(tid);
    expect(hasAnyUnsavedDraft(tid)).toBe(false);

    const gPending = evaluateUnsyncedBillsGuard(3);
    expect(gPending.warnBeforeLogout).toBe(true);
    expect(gPending.blockClearData).toBe(true);
    expect(evaluateUnsyncedBillsGuard(0).blockClearData).toBe(false);

    const skus = buildKiranaDemoProducts();
    const till = registerRetailTill({ id: 't-59', outletId: 'shop-1', name: 'Kirana Till 1', deviceFingerprint: 'DEV-59', seriesPrefix: 'RF-T1', registeredBy: 'Owner' });
    const b1 = createRetailPosBill({ till, shiftId: 'sh-1', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD', items: [{ sku: skus[0], qty: 2 }], paymentMode: 'CASH', cashierUid: 'o1', cashierName: 'Owner' });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    await putRetailBillRecord(tid, b1.bill);

    const backup = await buildVerifiedRetailBackupJson(tid);
    expect(backup.checksum).toMatch(/^CHK-/);

    const badDry = await dryRunRetailBackupRestore({ tenantId: tid, rawJsonText: backup.jsonText.replace(backup.checksum, 'CHK-TAMPERED') });
    expect(badDry.canApply).toBe(false);
    expect(badDry.checksumValid).toBe(false);

    const targetTid = 'tenant-restore-target-59';
    const goodDry = await dryRunRetailBackupRestore({ tenantId: targetTid, rawJsonText: backup.jsonText });
    expect(goodDry.canApply).toBe(true);
    expect(goodDry.billsToAdd).toBe(1);

    const applied = await applyRetailBackupRestore({ tenantId: targetTid, rawJsonText: backup.jsonText });
    expect(applied.ok).toBe(true);
    if (applied.ok) expect(applied.addedBills).toBe(1);
    expect(await getAllRetailBillsFromIdb(targetTid)).toHaveLength(1);
  });

  it('tracks Firestore reads AND writes with 80% warning & plain near-limit message, provides Kirana Demo dataset & validates all 10 new 30s RetailFlow demo videos (EN + Devanagari Hinglish)', () => {
    const tid = 'tenant-quota-59';
    expect(getSparkQuotaMonitorReport(tid).severity).toBe('SAFE');

    recordFirestoreWrites(tid, 16000);
    const warn80 = getSparkQuotaMonitorReport(tid);
    expect(warn80.warningAt80Percent).toBe(true);
    expect(warn80.severity).toBe('WARN_80');
    expect(warn80.plainMessageEn).toContain('80%');

    recordFirestoreReads(tid, 46000);
    const near = getSparkQuotaMonitorReport(tid);
    expect(near.nearFreeLimit).toBe(true);
    expect(near.severity).toBe('NEAR_LIMIT');
    expect(near.plainMessageEn).toContain('keep billing normally');
    expect(hasDevanagariScript(near.plainMessageHinglish)).toBe(true);
    expect(hasRomanHindiWords(near.plainMessageHinglish)).toBe(false);

    expect(KIRANA_DEMO_SHOP_NAME).toContain('Annapurna Kirana');
    const kiranaSkus = buildKiranaDemoProducts();
    expect(kiranaSkus.length).toBeGreaterThanOrEqual(8);
    expect(buildKiranaDemoBatches(kiranaSkus)).toHaveLength(kiranaSkus.length);
    expect(buildKiranaDemoOffers().length).toBeGreaterThanOrEqual(2);

    expect(RETAILFLOW_SCENES).toHaveLength(10);
    expect(ALL_SUITE_SCENES).toHaveLength(20);
    for (const sc of RETAILFLOW_SCENES) {
      expect(typeof sc.run).toBe('function');
      expect(sc.cues.EN.reduce((s, c) => s + (c.durationHintSec ?? 5), 0)).toBeLessThanOrEqual(25);
      expect(sc.cues.HI.reduce((s, c) => s + (c.durationHintSec ?? 5), 0)).toBeLessThanOrEqual(25);
      expect(hasDevanagariScript(sc.title.HI)).toBe(true);
      expect(hasRomanHindiWords(sc.title.HI)).toBe(false);
      for (const cue of sc.cues.HI) {
        expect(hasDevanagariScript(cue.caption)).toBe(true);
        expect(hasRomanHindiWords(cue.caption)).toBe(false);
        expect(hasDevanagariScript(cue.text)).toBe(true);
        expect(hasRomanHindiWords(cue.text)).toBe(false);
      }
    }
  });

  it('renders RetailHardeningPanel at 375/390/768px in Devanagari Hinglish, blocks clear-data when unsynced bills exist & verifies firestore.rules hardening clauses', () => {
    const owner = makeOwner();
    for (const w of [375, 390, 768]) {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: w });
      act(() => {
        root.render(
          <RetailHardeningPanel
            user={owner}
            lang="hinglish"
            unsyncedBillsCount={2}
            onNotify={() => {}}
          />
        );
      });
      expect(container.querySelector('[data-testid="retail-hardening-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="spark-quota-monitor-card"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    const clearBtn = container.querySelector('[data-testid="attempt-clear-local-data-btn"]') as HTMLButtonElement;
    act(() => { clearBtn.click(); });
    expect(container.querySelector('[data-testid="clear-local-data-blocked-alert"]')).not.toBeNull();

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('function hasOutletAccess(tenantId, data)');
    expect(rulesSrc).toContain('function hasNoCardCredentials(data)');
    expect(rulesSrc).toContain('function validCustomerMobileConsent(data)');
    expect(rulesSrc).toContain('match /retail_reports/{reportId}');
  });
});
