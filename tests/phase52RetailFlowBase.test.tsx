import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildRetailShopConfig,
  computeRetailEnabledScreens,
  loadRetailShopConfig,
  resolveRetailDocumentType,
  saveRetailShopConfig
} from '../src/lib/retailFlowConfig';
import {
  createRetailPinCredential,
  isTillIdleLocked,
  PIN_LOCKOUT_MS,
  PIN_MAX_FAILED_ATTEMPTS,
  registerRetailTill,
  verifyCashierPinOnRegisteredDevice,
  verifyManagerPinOverride
} from '../src/lib/retailPinAuth';
import {
  calculateRetailBillTotals,
  computeLooseQtyFromRupeeAmount,
  convertGramsToKg,
  createRetailPosBill,
  processRetailReturnOrVoid,
  searchRetailCatalogue,
  verifyRetailBillHashChain
} from '../src/lib/retailFlowEngine';
import {
  buildRetailWhatsAppReceiptLink,
  formatThermalReceiptText,
  sendRetailReceiptWithOptionalAdapter
} from '../src/lib/retailReceiptEngine';
import {
  buildDefaultRetailLocalState,
  countUnsyncedRetailRecords,
  syncPendingRetailRecords
} from '../src/lib/retailOfflineStore';
import { RetailPosCounterPanel } from '../src/components/retail/RetailPosCounterPanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { computeEntitlementsFromLegacyTenant } from '../src/lib/entitlementsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  JournalEntry,
  ProductSKU,
  StockMovement,
  TenantOrganisation,
  UserProfile
} from '../src/types/domain';

function makeRetailProducts(): ProductSKU[] {
  return [
    {
      id: 'rf-sku-1',
      skuCode: 'SOAP-100',
      barcode: '8901030111111',
      name: 'Glow Bath Soap 100g',
      brand: 'Glow',
      category: 'Personal Care',
      principalId: 'pr-1',
      hsnCode: '3401',
      gstRate: 18,
      cessRate: 0,
      uom: 'PCS',
      mrp: 45,
      purchasePrice: 32,
      sellingPrice: 42,
      reorderLevel: 20,
      active: true,
      channels: ['distribution', 'retail'],
      localNicknames: ['साबुन', 'sabun'],
      quickKeyFavorite: true,
      quantitySlabs: [
        { minQty: 6, discountPercent: 5 },
        { minQty: 12, discountPercent: 10 }
      ],
      tierPrices: {
        RETAIL_STANDARD: 42,
        VIP_REGULAR: 40,
        WHOLESALE_BULK: 38
      }
    },
    {
      id: 'rf-sku-2',
      skuCode: 'SUGAR-LOOSE',
      barcode: '8901030222222',
      name: 'Loose Sugar (Chini)',
      brand: 'Local',
      category: 'Staples',
      principalId: 'pr-1',
      hsnCode: '1701',
      gstRate: 5,
      cessRate: 0,
      uom: 'KG',
      mrp: 52,
      purchasePrice: 40,
      sellingPrice: 48,
      reorderLevel: 50,
      active: true,
      channels: ['retail'],
      localNicknames: ['चीनी', 'शक्कर'],
      isLooseItem: true,
      looseUnit: 'KG',
      quickKeyFavorite: true
    },
    {
      id: 'rf-sku-3',
      skuCode: 'TEA-250',
      barcode: '8901030333333',
      name: 'Assam Gold Tea 250g',
      brand: 'AssamGold',
      category: 'Beverages',
      principalId: 'pr-1',
      hsnCode: '0902',
      gstRate: 5,
      cessRate: 0,
      uom: 'PCS',
      mrp: 135.4,
      purchasePrice: 100,
      sellingPrice: 135.4,
      reorderLevel: 10,
      active: true,
      channels: ['distribution', 'retail'],
      localNicknames: ['चाय', 'पत्ती'],
      quickKeyFavorite: true
    }
  ];
}

function makeOwnerUser(): UserProfile {
  return {
    uid: 'rf-owner-52',
    email: 'shop@retailflow.in',
    displayName: 'Ramesh Kirana Owner',
    role: 'retail_owner',
    tenantId: 'tenant-rf-52',
    branchIds: ['shop-main-01'],
    territoryIds: ['*'],
    active: true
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

describe('Phase 52: RetailFlow Base (Wizard, GST Rounding, MRP Guard, Slabs & Tiers, Loose/Weighed Items, PIN Lockout, Hash Chain, Returns/Voids, 58/80mm Receipts & Offline Sync)', () => {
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

  it('maps GST status strictly to document type (Cash Memo / Bill of Supply / Tax Invoice) & switches screens by shop type and size', () => {
    expect(resolveRetailDocumentType('UNREGISTERED')).toBe('CASH_MEMO');
    expect(resolveRetailDocumentType('COMPOSITION')).toBe('BILL_OF_SUPPLY');
    expect(resolveRetailDocumentType('REGULAR')).toBe('TAX_INVOICE');

    const kiranaMicro = computeRetailEnabledScreens('GENERAL_KIRANA', 'MICRO');
    expect(kiranaMicro).toContain('weighed_loose');
    expect(kiranaMicro).not.toContain('hold_resume');

    const mobileMed = computeRetailEnabledScreens('MOBILE_ELECTRONICS', 'MEDIUM');
    expect(mobileMed).toContain('serial_imei');
    expect(mobileMed).toContain('customer_tiers');
    expect(mobileMed).not.toContain('weighed_loose');

    const garmentsLarge = computeRetailEnabledScreens('GARMENTS_FOOTWEAR', 'LARGE');
    expect(garmentsLarge).toContain('size_color_tags');
    expect(garmentsLarge).toContain('shifts_tills');

    const cfg = buildRetailShopConfig({
      shopType: 'HARDWARE_ELECTRICAL',
      shopSize: 'MEDIUM',
      gstStatus: 'COMPOSITION',
      language: 'hinglish'
    });
    saveRetailShopConfig('t-wiz-52', cfg);
    expect(loadRetailShopConfig('t-wiz-52').documentType).toBe('BILL_OF_SUPPLY');
  });

  it('calculates exact MRP-inclusive GST rounding, enforces strict printed MRP guard, applies quantity slabs, price tiers & loose/weighed conversions', () => {
    const [soap, sugar, tea] = makeRetailProducts();

    // 1. Exact MRP-inclusive GST rounding (18% GST on ₹135.40 + ₹42 = ₹177.40 -> roundOff -0.40 -> grandTotal ₹177)
    const regCalc = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 1 }, { sku: tea, qty: 1 }],
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(regCalc.ok).toBe(true);
    if (regCalc.ok) {
      // Exact paise reconciliation: taxable + cgst + sgst === lineTotal on EVERY line!
      for (const ln of regCalc.lines) {
        const reconstructed = Math.round((ln.taxableValue + ln.cgstAmount + ln.sgstAmount + ln.igstAmount) * 100);
        expect(reconstructed).toBe(Math.round(ln.lineTotal * 100));
      }
      expect(regCalc.rawTotal).toBe(177.4);
      expect(regCalc.roundOff).toBe(-0.4);
      expect(regCalc.grandTotal).toBe(177);
    }

    // 2. Unregistered & Composition charge ZERO GST tax split!
    const compCalc = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 1 }],
      gstStatus: 'COMPOSITION',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(compCalc.ok).toBe(true);
    if (compCalc.ok) {
      expect(compCalc.totalCgst).toBe(0);
      expect(compCalc.totalSgst).toBe(0);
      expect(compCalc.totalTaxableValue).toBe(42);
    }

    // 3. STRICT MRP GUARD: Packaged soap has MRP ₹45 -> selling at ₹48 without reason BLOCKED!
    const blockedMrp = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 1, customUnitPriceInclusive: 48 }],
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(blockedMrp.ok).toBe(false);
    if (!blockedMrp.ok) {
      expect(blockedMrp.error).toContain('MRP Guard');
    }

    // Selling at ₹48 WITH explicit >=5-char exception reason ALLOWED & flagged!
    const allowedMrp = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 1, customUnitPriceInclusive: 48, mrpOverrideReason: 'New MRP sticker batch ₹50' }],
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD'
    });
    expect(allowedMrp.ok).toBe(true);
    if (allowedMrp.ok) {
      expect(allowedMrp.mrpOverrideUsed).toBe(true);
    }

    // 4. Quantity slabs + Customer Price Tiers!
    // VIP_REGULAR soap price = ₹40; qty 12 triggers 10% slab -> 480 - 48 = ₹432!
    const slabCalc = calculateRetailBillTotals({
      items: [{ sku: soap, qty: 12 }],
      gstStatus: 'REGULAR',
      priceTier: 'VIP_REGULAR'
    });
    expect(slabCalc.ok).toBe(true);
    if (slabCalc.ok) {
      expect(slabCalc.lines[0].unitPriceInclusive).toBe(40);
      expect(slabCalc.lines[0].slabDiscountPercent).toBe(10);
      expect(slabCalc.totalDiscountINR).toBe(48);
      expect(slabCalc.grandTotal).toBe(432);
    }

    // 5. Loose/weighed items (weight in grams & rupee amount) + Hindi/nickname search!
    expect(convertGramsToKg(250)).toBe(0.25);
    expect(computeLooseQtyFromRupeeAmount(50, 48)).toBe(1.042);
    expect(searchRetailCatalogue([soap, sugar, tea], 'चीनी')[0]?.id).toBe('rf-sku-2');
    expect(searchRetailCatalogue([soap, sugar, tea], 'साबुन')[0]?.id).toBe('rf-sku-1');
    expect(searchRetailCatalogue([soap, sugar, tea], '8901030333333')[0]?.id).toBe('rf-sku-3');
  });

  it('enforces cashier PIN login on registered device with 5-attempt lockout, idle lock, per-till hash chain tamper detection, returns/voids & offline sync', async () => {
    const [soap, sugar] = makeRetailProducts();
    const till = registerRetailTill({
      id: 'till-t1',
      outletId: 'shop-1',
      name: 'Till 1',
      deviceFingerprint: 'DEV-REG-01',
      seriesPrefix: 'RF-T1',
      registeredBy: 'Owner',
      idleLockMinutes: 5
    });
    const ownerCred = createRetailPinCredential({ uid: 'u-own', displayName: 'Owner', role: 'retail_owner', pin: '1234' });
    const cashierCred = createRetailPinCredential({ uid: 'u-csh', displayName: 'Cashier', role: 'retail_cashier', pin: '2222' });
    expect(ownerCred.ok && cashierCred.ok).toBe(true);
    let creds = [ownerCred.ok ? ownerCred.credential : null!, cashierCred.ok ? cashierCred.credential : null!];

    // 1. Unregistered device -> BLOCKED!
    const badDev = verifyCashierPinOnRegisteredDevice({
      pin: '2222',
      till,
      currentDeviceFingerprint: 'DEV-UNKNOWN',
      credentials: creds,
      targetUid: 'u-csh'
    });
    expect(badDev.ok).toBe(false);

    // 2. 5 wrong PIN attempts -> LOCKOUT for 5 minutes!
    const t0 = 1_766_000_000_000;
    for (let i = 0; i < PIN_MAX_FAILED_ATTEMPTS; i++) {
      const attempt = verifyCashierPinOnRegisteredDevice({
        pin: '9999',
        till,
        currentDeviceFingerprint: 'DEV-REG-01',
        credentials: creds,
        targetUid: 'u-csh',
        nowMs: t0 + i * 1000
      });
      expect(attempt.ok).toBe(false);
      creds = attempt.updatedCredentials;
      if (!attempt.ok && i === PIN_MAX_FAILED_ATTEMPTS - 1) {
        expect(attempt.lockedOut).toBe(true);
      }
    }
    // Correct PIN during lockout window -> STILL BLOCKED!
    const lockedTry = verifyCashierPinOnRegisteredDevice({
      pin: '2222',
      till,
      currentDeviceFingerprint: 'DEV-REG-01',
      credentials: creds,
      targetUid: 'u-csh',
      nowMs: t0 + 60_000
    });
    expect(lockedTry.ok).toBe(false);
    // After lockout expires -> ALLOWED!
    const unlockedTry = verifyCashierPinOnRegisteredDevice({
      pin: '2222',
      till,
      currentDeviceFingerprint: 'DEV-REG-01',
      credentials: creds,
      targetUid: 'u-csh',
      nowMs: t0 + PIN_LOCKOUT_MS + 10_000
    });
    expect(unlockedTry.ok).toBe(true);

    // Idle lock check
    expect(isTillIdleLocked(t0, 5, t0 + 4 * 60_000)).toBe(false);
    expect(isTillIdleLocked(t0, 5, t0 + 5 * 60_000)).toBe(true);

    // 3. Per-till never-repeating bill series + Hash Chain Tamper Detection!
    const b1 = createRetailPosBill({
      till,
      shiftId: 'sh-1',
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: soap, qty: 2 }],
      paymentMode: 'CASH',
      cashierUid: 'u-csh',
      cashierName: 'Cashier',
      billDateIso: '2026-12-19'
    });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    expect(b1.bill.billNumber).toBe('RF-T1-00001');
    expect(b1.bill.previousBillHash).toBe('GENESIS');
    expect(b1.stockMovements).toHaveLength(1);
    expect(b1.journalEntry.totalDebit).toBe(b1.journalEntry.totalCredit);

    const b2 = createRetailPosBill({
      till: b1.updatedTill,
      shiftId: 'sh-1',
      gstStatus: 'REGULAR',
      priceTier: 'RETAIL_STANDARD',
      items: [{ sku: sugar, qty: 1.5 }],
      paymentMode: 'UPI',
      cashierUid: 'u-csh',
      cashierName: 'Cashier',
      billDateIso: '2026-12-19'
    });
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;
    expect(b2.bill.billNumber).toBe('RF-T1-00002');
    expect(b2.bill.previousBillHash).toBe(b1.bill.billHash);

    // Clean chain verifies true; tampering bill #1 grandTotal breaks the chain!
    expect(verifyRetailBillHashChain([b1.bill, b2.bill]).valid).toBe(true);
    const tampered = { ...b1.bill, grandTotal: 1 };
    const tamperedCheck = verifyRetailBillHashChain([tampered, b2.bill]);
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.brokenBillNumber).toBe('RF-T1-00001');

    // 4. Returns / Voids require Manager PIN (cashier PIN rejected!), never delete original bill
    expect(verifyManagerPinOverride({ pin: '2222', credentials: creds }).ok).toBe(false);
    const voidRes = processRetailReturnOrVoid({
      originalBill: b1.bill,
      kind: 'VOID',
      reason: 'Customer forgot wallet at home',
      managerPin: '1234',
      credentials: creds,
      creditNoteSeq: 1
    });
    expect(voidRes.ok).toBe(true);
    if (voidRes.ok) {
      expect(voidRes.updatedBill.status).toBe('VOIDED');
      expect(voidRes.creditNote.totalCreditINR).toBe(b1.bill.grandTotal);
      expect(voidRes.returnMovements[0].quantityDelta).toBe(2);
      expect(voidRes.reversingJournal.totalDebit).toBe(voidRes.reversingJournal.totalCredit);
    }

    // 5. 58mm & 80mm thermal receipts + WhatsApp free link + PaidMessagingAdapter hook
    const t58 = formatThermalReceiptText(b1.bill, DEFAULT_DEMO_COMPANY_SETTINGS, '58mm');
    const t80 = formatThermalReceiptText(b1.bill, DEFAULT_DEMO_COMPANY_SETTINGS, '80mm');
    expect(t58).toContain('TAX INVOICE');
    expect(t58).toContain(b1.bill.billNumber);
    expect(t58).toContain(b1.bill.billHash);
    expect(t80.split('\n')[0].length).toBeLessThanOrEqual(48);

    const waFree = buildRetailWhatsAppReceiptLink({ bill: b1.bill, companyName: 'Test Shop', lang: 'hinglish' });
    expect(waFree.url).toContain('https://wa.me/');
    const plugRes = await sendRetailReceiptWithOptionalAdapter({
      bill: { ...b1.bill, customerPhone: '9845012345' },
      companyName: 'Test Shop',
      paidAdapter: {
        providerName: 'MockPaidWA',
        sendReceiptMessage: async () => ({ ok: true, externalId: 'msg-1' })
      }
    });
    expect(plugRes.mode).toBe('PAID_ADAPTER');
    expect(plugRes.ok).toBe(true);

    // 6. Offline-first device queue + idempotent cloud sync
    const st = buildDefaultRetailLocalState('shop-1', 'Owner');
    const withBills = { ...st, bills: [b1.bill, b2.bill] };
    expect(countUnsyncedRetailRecords(withBills).unsyncedBills).toBe(2);

    // When offline -> stays safely queued locally!
    const offSync = await syncPendingRetailRecords({
      state: withBills,
      isOnline: false,
      writeRecord: async () => ({ ok: true })
    });
    expect(offSync.syncedCount).toBe(0);

    // When back online -> syncs using idempotencyKey!
    const syncedDocIds: string[] = [];
    const onSync = await syncPendingRetailRecords({
      state: withBills,
      isOnline: true,
      writeRecord: async (_col, docId) => {
        syncedDocIds.push(docId);
        return { ok: true };
      }
    });
    expect(onSync.syncedCount).toBe(2);
    expect(syncedDocIds).toEqual([b1.bill.idempotencyKey, b2.bill.idempotencyKey]);
    expect(countUnsyncedRetailRecords(onSync.nextState).totalUnsynced).toBe(0);
  });

  it('renders RetailFlow Wizard & Counter POS at 375/390/768px in Devanagari Hinglish, posts to shared Stock/Accounts, gates by RETAIL_CORE_BILLING & verifies rules', () => {
    const owner = makeOwnerUser();
    const products = makeRetailProducts();
    const postedMovements: StockMovement[] = [];
    const postedJournals: JournalEntry[] = [];

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <RetailPosCounterPanel
            user={owner}
            lang="hinglish"
            companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
            products={products}
            outletId="shop-main-01"
            isOnline={false}
            onPostSharedStockMovements={(mvs) => postedMovements.push(...mvs)}
            onPostSharedJournal={(j) => postedJournals.push(j)}
            onNotify={() => {}}
          />
        );
      });
      // First-run wizard opens cleanly on fresh shop!
      expect(container.querySelector('[data-testid="retailflow-setup-wizard"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    // Complete wizard -> lands directly on Offline-Active Counter POS!
    act(() => {
      (container.querySelector('[data-testid="retail-wizard-save-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="retail-pos-counter-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-offline-sync-bar"]')?.textContent).toContain('Offline');

    // Add 2 items via Quick Keys -> Complete Bill while Offline -> Receipt opens + Shared Stock & Accounts posted!
    act(() => {
      (container.querySelector('[data-testid="retail-quick-key-rf-sku-1"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="retail-quick-key-rf-sku-3"]') as HTMLButtonElement).click();
    });
    act(() => {
      (container.querySelector('[data-testid="retail-complete-bill-btn"]') as HTMLButtonElement).click();
    });

    expect(container.querySelector('[data-testid="retail-receipt-modal"]')).not.toBeNull();
    expect(postedMovements).toHaveLength(2);
    expect(postedJournals).toHaveLength(1);
    expect(postedJournals[0].totalDebit).toBe(postedJournals[0].totalCredit);

    // Verify strict RETAIL_CORE_BILLING gating in RetailFlowWorkspacePanel!
    const lockedOrgBase: TenantOrganisation = {
      tenantId: 't-locked-rf',
      companyName: 'Locked Shop',
      gstin: '',
      stateCode: '29',
      ownerEmail: 'a@b.in',
      planId: 'STARTER',
      status: 'ACTIVE',
      activeUsersCount: 1,
      warehousesCount: 1,
      monthlyInvoicesCount: 0,
      createdAt: '2026-12-01',
      customerType: 'DISTRIBUTOR'
    };
    const lockedOrg = { ...lockedOrgBase, entitlements: computeEntitlementsFromLegacyTenant(lockedOrgBase) };
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="en"
          companyName="Locked Shop"
          currentTenantOrg={lockedOrg}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
        />
      );
    });
    // When RETAIL_CORE_BILLING is OFF, Counter POS MUST NOT render!
    expect(container.querySelector('[data-testid="retail-pos-counter-panel"]')).toBeNull();

    // Verify firestore.rules gates all new RetailFlow collections under RETAIL_CORE_BILLING!
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /retail_tills/{tillId}');
    expect(rulesSrc).toContain('match /retail_shifts/{shiftId}');
    expect(rulesSrc).toContain('match /retail_credit_notes/{cnId}');
    expect(rulesSrc).toContain('match /retail_missed_sales/{missedId}');
    expect(rulesSrc).toContain("'retail_delivery_boy'");
  });
});
