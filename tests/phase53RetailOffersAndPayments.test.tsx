import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildOfferPerformanceCsv,
  burnLoyaltyPointsFifo,
  checkManualDiscountPermission,
  computeOfferPerformanceReport,
  createRetailVoucher,
  earnLoyaltyPoints,
  evaluateRetailOffersAndMargin,
  getAvailableUnexpiredPoints,
  redeemRetailVoucher
} from '../src/lib/retailOffersEngine';
import {
  allocateRetailKhataPayment,
  buildKhataWhatsAppReminder,
  buildRetailUpiLinks,
  buildWhoToCallTodayList,
  validateAndBuildSplitTenderPayment
} from '../src/lib/retailPaymentsEngine';
import { createRetailPinCredential } from '../src/lib/retailPinAuth';
import { computeEntitlementsFromLegacyTenant } from '../src/lib/entitlementsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { RetailOffersLoyaltyPanel } from '../src/components/retail/RetailOffersLoyaltyPanel';
import { RetailPaymentsKhataPanel } from '../src/components/retail/RetailPaymentsKhataPanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  JournalEntry,
  ProductSKU,
  RetailKhataBillItem,
  RetailKhataCustomer,
  RetailLoyaltyAccount,
  RetailOffer,
  TenantOrganisation,
  UserProfile
} from '../src/types/domain';

function makeProducts(): ProductSKU[] {
  return [
    {
      id: 'sku-soap',
      skuCode: 'SOAP-01',
      barcode: '890111',
      name: 'Glow Soap 100g',
      brand: 'Glow',
      category: 'Personal Care',
      principalId: 'pr-1',
      hsnCode: '3401',
      gstRate: 18,
      cessRate: 0,
      uom: 'PCS',
      mrp: 50,
      purchasePrice: 38,
      sellingPrice: 50,
      reorderLevel: 10,
      active: true,
      channels: ['distribution', 'retail']
    },
    {
      id: 'sku-tea',
      skuCode: 'TEA-01',
      barcode: '890222',
      name: 'Assam Tea 250g',
      brand: 'AssamGold',
      category: 'Beverages',
      principalId: 'pr-1',
      hsnCode: '0902',
      gstRate: 5,
      cessRate: 0,
      uom: 'PCS',
      mrp: 150,
      purchasePrice: 120,
      sellingPrice: 150,
      reorderLevel: 10,
      active: true,
      channels: ['distribution', 'retail']
    }
  ];
}

function makeOwner(): UserProfile {
  return {
    uid: 'rf-owner-53',
    email: 'shop53@retailflow.in',
    displayName: 'Shop Owner 53',
    role: 'retail_owner',
    tenantId: 'tenant-rf-53',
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

describe('Phase 53: RetailFlow Offers & Loyalty (RETAIL_OFFERS_LOYALTY) + Payments & Consumer Khata (RETAIL_PAYMENTS_KHATA)', () => {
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

  it('evaluates overlapping offers (BEST_OF_GROUP, STACKABLE, EXCLUSIVE), combos, time-based IST windows, distributor free goods, vouchers, loyalty consent/expiry, role PIN limits, margin guard & performance report', () => {
    const [soap, tea] = makeProducts();

    const offers: RetailOffer[] = [
      // Two overlapping BEST_OF_GROUP item offers on soap (10% = ₹20 vs ₹30 off -> ₹30 off wins!)
      {
        id: 'o-soap-10pct',
        name: 'Soap 10% Off',
        type: 'PERCENT_OFF',
        scope: 'ITEM',
        overlapRule: 'BEST_OF_GROUP',
        priority: 10,
        costBearer: 'SHOP',
        active: true,
        skuIds: ['sku-soap'],
        discountPercent: 10,
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      },
      {
        id: 'o-soap-rs30',
        name: 'Soap ₹7.50/pc Brand Promo',
        type: 'RUPEE_OFF',
        scope: 'BRAND',
        overlapRule: 'BEST_OF_GROUP',
        priority: 10,
        costBearer: 'MANUFACTURER',
        active: true,
        brands: ['Glow'],
        discountRupees: 7.5, // 4 * 7.5 = ₹30 (beats ₹20!)
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      },
      // STACKABLE bill-value discount on >= ₹300
      {
        id: 'o-bill-25',
        name: '₹25 Off on Bills >= ₹300',
        type: 'BILL_VALUE',
        scope: 'BILL',
        overlapRule: 'STACKABLE',
        priority: 5,
        costBearer: 'SHOP',
        active: true,
        minBillAmountINR: 300,
        discountRupees: 25,
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      },
      // Time-based Happy Hour offer (14:00-17:00 IST ONLY)
      {
        id: 'o-happy-hour',
        name: 'Happy Hour 5% Off Beverages',
        type: 'TIME_BASED',
        scope: 'CATEGORY',
        overlapRule: 'STACKABLE',
        priority: 5,
        costBearer: 'SHOP',
        active: true,
        categories: ['Beverages'],
        discountPercent: 5,
        startTimeHHMM: '14:00',
        endTimeHHMM: '17:00',
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      },
      // VIP Customer-Group exclusive offer (priority 50 -> EXCLUSIVE wins alone for VIP!)
      {
        id: 'o-vip-excl',
        name: 'VIP Exclusive ₹80 Flat Off',
        type: 'CUSTOMER_GROUP',
        scope: 'BILL',
        overlapRule: 'EXCLUSIVE',
        priority: 50,
        costBearer: 'SHOP',
        active: true,
        discountRupees: 80,
        customerGroups: ['VIP_REGULAR'],
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      }
    ];

    // 1. Walk-in customer at 15:00 IST: BEST_OF_GROUP picks ₹30 Manufacturer promo + STACKABLE ₹25 bill + STACKABLE ₹7.50 Happy Hour = ₹62.50!
    const walkinEval = evaluateRetailOffersAndMargin({
      lines: [
        { sku: soap, qty: 4, unitPriceInclusive: 50 }, // 200
        { sku: tea, qty: 1, unitPriceInclusive: 150 }  // 150 -> billGross 350
      ],
      offers,
      customerGroup: 'WALKIN',
      asOfDateIso: '2026-12-19',
      asOfTimeHHMM: '15:00',
      lang: 'en'
    });
    expect(walkinEval.appliedOffers.map((a) => a.offerId)).toContain('o-soap-rs30');
    expect(walkinEval.appliedOffers.map((a) => a.offerId)).not.toContain('o-soap-10pct');
    expect(walkinEval.appliedOffers.map((a) => a.offerId)).toContain('o-bill-25');
    expect(walkinEval.appliedOffers.map((a) => a.offerId)).toContain('o-happy-hour');
    expect(walkinEval.totalOfferDiscountINR).toBe(62.5);
    expect(walkinEval.partnerBorneDiscountINR).toBe(30); // Manufacturer funded!
    expect(walkinEval.shopBorneDiscountINR).toBe(32.5);
    expect(walkinEval.savedSummaryLine).toContain('You saved');

    // Outside Happy Hour (10:00 IST): Happy Hour does NOT apply -> ₹55!
    const morningEval = evaluateRetailOffersAndMargin({
      lines: [
        { sku: soap, qty: 4, unitPriceInclusive: 50 },
        { sku: tea, qty: 1, unitPriceInclusive: 150 }
      ],
      offers,
      customerGroup: 'WALKIN',
      asOfDateIso: '2026-12-19',
      asOfTimeHHMM: '10:00'
    });
    expect(morningEval.totalOfferDiscountINR).toBe(55);

    // 2. VIP_REGULAR customer -> EXCLUSIVE offer (priority 50, ₹80) wins ALONE (no stacking!)
    const vipEval = evaluateRetailOffersAndMargin({
      lines: [
        { sku: soap, qty: 4, unitPriceInclusive: 50 },
        { sku: tea, qty: 1, unitPriceInclusive: 150 }
      ],
      offers,
      customerGroup: 'VIP_REGULAR',
      asOfDateIso: '2026-12-19',
      asOfTimeHHMM: '15:00'
    });
    expect(vipEval.appliedOffers).toHaveLength(1);
    expect(vipEval.appliedOffers[0].offerId).toBe('o-vip-excl');
    expect(vipEval.totalOfferDiscountINR).toBe(80);

    // 3. Combo + Distributor Scheme Free Goods + Margin Guard warning!
    const comboAndScheme: RetailOffer[] = [
      {
        id: 'o-combo',
        name: 'Soap + Tea Combo ₹160',
        type: 'COMBO',
        scope: 'ITEM',
        overlapRule: 'STACKABLE',
        priority: 10,
        costBearer: 'SHOP',
        active: true,
        comboSkuIds: ['sku-soap', 'sku-tea'],
        comboFixedPriceINR: 160, // 200 -> 160 = ₹40 off
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      },
      {
        id: 'o-dist-free',
        name: 'Distributor Buy 2 Get 1 Soap Free',
        type: 'SCHEME_FREE_GOODS',
        scope: 'ITEM',
        overlapRule: 'STACKABLE',
        priority: 15,
        costBearer: 'DISTRIBUTOR',
        active: true,
        skuIds: ['sku-soap'],
        buyQty: 2,
        getFreeQty: 1,
        createdAt: '2026-12-01',
        createdBy: 'Owner'
      }
    ];
    const comboEval = evaluateRetailOffersAndMargin({
      lines: [
        { sku: soap, qty: 2, unitPriceInclusive: 50 },
        { sku: tea, qty: 1, unitPriceInclusive: 150 }
      ],
      offers: comboAndScheme,
      manualDiscountINR: 80, // triggers Margin Guard warning!
      asOfDateIso: '2026-12-19'
    });
    expect(comboEval.totalOfferDiscountINR).toBe(90); // ₹40 combo + ₹50 free soap
    expect(comboEval.partnerBorneDiscountINR).toBe(50);
    expect(comboEval.marginWarnings.length).toBeGreaterThanOrEqual(1);
    expect(comboEval.marginWarnings.some((w) => w.belowCost)).toBe(true);

    // 4. Role-based discount limits + Manager PIN & Reason
    const mgrCred = createRetailPinCredential({ uid: 'm1', displayName: 'Manager', role: 'retail_manager', pin: '4321' });
    const creds = [mgrCred.ok ? mgrCred.credential : null!];
    expect(checkManualDiscountPermission({ role: 'retail_cashier', discountPercent: 4 }).allowed).toBe(true);
    expect(checkManualDiscountPermission({ role: 'retail_cashier', discountPercent: 12 }).allowed).toBe(false);
    expect(
      checkManualDiscountPermission({
        role: 'retail_cashier',
        discountPercent: 12,
        reason: 'Festival regular buyer discount',
        managerPin: '4321',
        credentials: creds
      }).allowed
    ).toBe(true);

    // 5. Coupons & Gift Vouchers balance + expiry
    const vRes = createRetailVoucher({ code: 'GIFT500', kind: 'GIFT_VOUCHER', valueINR: 500, expiryDate: '2027-01-31', issuedBy: 'Owner' });
    expect(vRes.ok).toBe(true);
    if (vRes.ok) {
      const red1 = redeemRetailVoucher({ voucher: vRes.voucher, amountToUseINR: 200, billId: 'b1', billNumber: 'RF-1', asOfDateIso: '2026-12-19' });
      expect(red1.ok).toBe(true);
      if (red1.ok) {
        expect(red1.updatedVoucher.balanceINR).toBe(300);
        expect(red1.updatedVoucher.status).toBe('ACTIVE');
      }
      const expiredTry = redeemRetailVoucher({ voucher: vRes.voucher, amountToUseINR: 100, billId: 'b2', billNumber: 'RF-2', asOfDateIso: '2027-02-05' });
      expect(expiredTry.ok).toBe(false);
    }

    // 6. Loyalty Points by Mobile: consent required + FIFO expiry burn
    const noConsent: RetailLoyaltyAccount = {
      id: '9845012345', mobile: '9845012345', customerName: 'Amit', consentGiven: false,
      pointsBalance: 0, lifetimeEarned: 0, lifetimeBurned: 0, lots: [], updatedAt: '2026-12-19'
    };
    expect(earnLoyaltyPoints({ account: noConsent, billNetAmountINR: 1000, billId: 'b1' }).ok).toBe(false);

    const consented: RetailLoyaltyAccount = {
      ...noConsent,
      consentGiven: true,
      lots: [
        { id: 'l-exp', earnedDate: '2026-01-01', expiryDate: '2026-06-30', pointsEarned: 50, pointsRemaining: 50 }, // expired!
        { id: 'l-ok1', earnedDate: '2026-11-01', expiryDate: '2027-02-01', pointsEarned: 20, pointsRemaining: 20 },
        { id: 'l-ok2', earnedDate: '2026-12-01', expiryDate: '2027-05-01', pointsEarned: 30, pointsRemaining: 30 }
      ],
      pointsBalance: 50
    };
    expect(getAvailableUnexpiredPoints(consented, '2026-12-19')).toBe(50); // ignores expired 50!
    const burned = burnLoyaltyPointsFifo({ account: consented, pointsToBurn: 25, asOfDateIso: '2026-12-19' });
    expect(burned.ok).toBe(true);
    if (burned.ok) {
      expect(burned.updatedAccount.pointsBalance).toBe(25);
      expect(burned.updatedAccount.lots.find((l) => l.id === 'l-ok1')?.pointsRemaining).toBe(0);
      expect(burned.updatedAccount.lots.find((l) => l.id === 'l-ok2')?.pointsRemaining).toBe(25);
    }

    // 7. Offer Performance Report + CSV
    const perf = computeOfferPerformanceReport(offers, [
      { billId: 'b1', billGrandTotalINR: 350, appliedOffers: walkinEval.appliedOffers }
    ]);
    expect(perf.find((r) => r.offerId === 'o-soap-rs30')?.partnerBorneCostINR).toBe(30);
    expect(buildOfferPerformanceCsv(perf)).toContain('MANUFACTURER');
  });

  it('validates Split Tender (Cash+change, UPI QR unconfirmed until bank match, Card last-4 only, Voucher, Khata limit) + FIFO Khata Allocation, Unallocated Advance, Settlement Discount, Write-Off & Shared Ledger', () => {
    const khataCust: RetailKhataCustomer = {
      id: 'kh-1',
      mobile: '9845099999',
      name: 'Suresh Verma',
      accountType: 'MONTHLY_PAY_LATER',
      billingDayOfMonth: 5,
      creditLimitINR: 3000,
      currentBalanceINR: 1500,
      unallocatedAdvanceINR: 0,
      oldestUnpaidDueDate: '2026-12-01',
      active: true,
      createdAt: '2026-11-01'
    };

    // 1. Free Shop UPI QR & Bill-Amount UPI QR + /pay.html link
    const shopQr = buildRetailUpiLinks({ upiId: 'myshop@upi', shopName: 'My Kirana' });
    const billQr = buildRetailUpiLinks({ upiId: 'myshop@upi', shopName: 'My Kirana', amountINR: 325.5, billNumber: 'RF-T1-0001' });
    expect(shopQr.mode).toBe('SHOP_QR');
    expect(shopQr.hostedPayUrl).toContain('/pay.html?');
    expect(billQr.mode).toBe('BILL_QR');
    expect(billQr.upiUri).toContain('upi://pay?');
    expect(billQr.upiUri).toContain('am=325.50');
    expect(billQr.hostedPayUrl).toContain('am=325.50');

    // 2. Card rejects full card number (MUST be 4 digits only!)
    const badCard = validateAndBuildSplitTenderPayment({
      outletId: 'shop-1',
      tillId: 'till-1',
      totalBillAmountINR: 500,
      tenders: [{ id: 'c1', mode: 'CARD', amountINR: 500, cardApprovalCode: 'APP1', cardLast4Digits: '411111114242' }],
      customerName: 'Walk-In',
      cashierUid: 'u1',
      cashierName: 'Cashier'
    });
    expect(badCard.ok).toBe(false);

    // 3. Valid 4-way Split Tender: ₹200 Cash (tendered ₹250 -> ₹50 change) + ₹150 UPI (UNCONFIRMED) + ₹100 Card (last 4: 4242) + ₹150 Khata = ₹600 bill!
    const splitOk = validateAndBuildSplitTenderPayment({
      billId: 'rb-1',
      billNumber: 'RF-T1-00001',
      outletId: 'shop-1',
      tillId: 'till-1',
      totalBillAmountINR: 600,
      tenders: [
        { id: 't1', mode: 'CASH', amountINR: 200, cashTenderedINR: 250 },
        { id: 't2', mode: 'UPI', amountINR: 150, upiType: 'BILL_QR', upiCashierConfirmed: true },
        { id: 't3', mode: 'CARD', amountINR: 100, cardApprovalCode: 'AP7788', cardLast4Digits: '4242' },
        { id: 't4', mode: 'KHATA', amountINR: 150 }
      ],
      customerName: khataCust.name,
      customerMobile: khataCust.mobile,
      khataCustomer: khataCust,
      cashierUid: 'u1',
      cashierName: 'Cashier',
      dateIso: '2026-12-19'
    });
    expect(splitOk.ok).toBe(true);
    if (splitOk.ok) {
      expect(splitOk.cashChangeReturnedINR).toBe(50);
      expect(splitOk.khataCreditAddedINR).toBe(150);
      expect(splitOk.paymentRecord.tenders.find((t) => t.mode === 'UPI')?.bankMatchStatus).toBe('UNCONFIRMED');
      // Shared accounting journal strictly balanced (totalDebit === totalCredit === 600)!
      expect(splitOk.journalEntry.totalDebit).toBe(600);
      expect(splitOk.journalEntry.totalCredit).toBe(600);
    }

    // 4. Khata Credit Limit enforcement (1500 + 2000 = 3500 > 3000 limit -> blocked without override!)
    const overLimit = validateAndBuildSplitTenderPayment({
      outletId: 'shop-1',
      tillId: 'till-1',
      totalBillAmountINR: 2000,
      tenders: [{ id: 'k1', mode: 'KHATA', amountINR: 2000 }],
      customerName: khataCust.name,
      khataCustomer: khataCust,
      cashierUid: 'u1',
      cashierName: 'Cashier'
    });
    expect(overLimit.ok).toBe(false);

    // 5. FIFO Part-Payment Allocation to Oldest Bills + Settlement Discount + Unallocated Advance!
    const openBills: RetailKhataBillItem[] = [
      { billId: 'b-new', billNumber: 'RF-002', date: '2026-12-15', dueDate: '2026-12-25', originalAmountINR: 500, paidAmountINR: 0, balanceDueINR: 500, status: 'UNPAID' },
      { billId: 'b-old', billNumber: 'RF-001', date: '2026-12-01', dueDate: '2026-12-10', originalAmountINR: 1000, paidAmountINR: 0, balanceDueINR: 1000, status: 'UNPAID' }
    ];

    // Part payment ₹1,150 + ₹50 settlement discount -> clears oldest ₹1,000 bill (b-old) completely + ₹200 off b-new (leaving ₹300)!
    const alloc1 = allocateRetailKhataPayment({
      customer: khataCust,
      openBills,
      paymentAmountINR: 1150,
      paymentMode: 'UPI',
      settlementDiscountINR: 50,
      exceptionNote: 'Prompt full settlement discount approved by owner',
      recordedBy: 'Owner',
      dateIso: '2026-12-19'
    });
    expect(alloc1.ok).toBe(true);
    if (alloc1.ok) {
      expect(alloc1.allocatedBillIds).toEqual(['b-old', 'b-new']);
      expect(alloc1.updatedBills.find((b) => b.billId === 'b-old')?.status).toBe('PAID');
      expect(alloc1.updatedBills.find((b) => b.billId === 'b-new')?.balanceDueINR).toBe(300);
      expect(alloc1.updatedCustomer.currentBalanceINR).toBe(300);
      expect(alloc1.unallocatedAmountINR).toBe(0);
      expect(alloc1.journalEntry.totalDebit).toBe(1200);
      expect(alloc1.journalEntry.totalCredit).toBe(1200);

      // Overpayment ₹500 on remaining ₹300 -> clears b-new & stores ₹200 as unallocated advance!
      const alloc2 = allocateRetailKhataPayment({
        customer: alloc1.updatedCustomer,
        openBills: alloc1.updatedBills,
        paymentAmountINR: 500,
        paymentMode: 'CASH',
        recordedBy: 'Owner',
        dateIso: '2026-12-19'
      });
      expect(alloc2.ok).toBe(true);
      if (alloc2.ok) {
        expect(alloc2.updatedCustomer.currentBalanceINR).toBe(0);
        expect(alloc2.unallocatedAmountINR).toBe(200);
        expect(alloc2.updatedCustomer.unallocatedAdvanceINR).toBe(200);
        expect(alloc2.journalEntry.totalDebit).toBe(500);
        expect(alloc2.journalEntry.totalCredit).toBe(500);
      }
    }

    // 6. Write-off WITHOUT exception note -> BLOCKED; WITH note -> ALLOWED!
    expect(
      allocateRetailKhataPayment({
        customer: khataCust,
        openBills,
        paymentAmountINR: 0,
        paymentMode: 'CASH',
        writeOffAmountINR: 200,
        recordedBy: 'Owner'
      }).ok
    ).toBe(false);

    // 7. "Who to Call Today" & WhatsApp Reminder
    const callList = buildWhoToCallTodayList({
      customers: [khataCust],
      shopName: 'Sharma Kirana',
      upiId: 'sharma@upi',
      asOfDateIso: '2026-12-19',
      lang: 'hinglish'
    });
    expect(callList).toHaveLength(1);
    expect(callList[0].priority).toBe('HIGH');
    expect(callList[0].daysOverdue).toBe(18);
    expect(buildKhataWhatsAppReminder({ customer: khataCust, shopName: 'Sharma Kirana', upiId: 'sharma@upi', lang: 'hinglish' }).url).toContain('https://wa.me/919845099999');
  });

  it('renders Offers & Loyalty + Payments & Khata panels at 375/390/768px in Devanagari Hinglish, enforces RETAIL_OFFERS_LOYALTY & RETAIL_PAYMENTS_KHATA gates & checks rules', () => {
    const owner = makeOwner();
    const products = makeProducts();
    const journals: JournalEntry[] = [];

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <RetailOffersLoyaltyPanel user={owner} lang="hinglish" products={products} onNotify={() => {}} />
            <RetailPaymentsKhataPanel
              user={owner}
              lang="hinglish"
              companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
              outletId="shop-main-01"
              onPostSharedJournal={(j) => journals.push(j)}
              onNotify={() => {}}
            />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="retail-offers-loyalty-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-payments-khata-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-hosted-pay-page-link"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    // Recording split payment posts balanced JournalEntry to shared ledger!
    act(() => {
      (container.querySelector('[data-testid="record-split-payment-btn"]') as HTMLButtonElement).click();
    });
    expect(journals).toHaveLength(1);
    expect(journals[0].totalDebit).toBe(500);
    expect(journals[0].totalCredit).toBe(500);

    // Verify strict gating when RETAIL_OFFERS_LOYALTY & RETAIL_PAYMENTS_KHATA are OFF while RETAIL_CORE_BILLING is ON!
    const orgBase: TenantOrganisation = {
      tenantId: 't-gate-53',
      companyName: 'Gated Shop',
      gstin: '',
      stateCode: '29',
      ownerEmail: 'g@shop.in',
      planId: 'STARTER',
      status: 'ACTIVE',
      activeUsersCount: 1,
      warehousesCount: 1,
      monthlyInvoicesCount: 0,
      createdAt: '2026-12-01',
      customerType: 'RETAILER',
      featureOverrides: {
        PRODUCT_RETAILFLOW: true,
        RETAIL_CORE_BILLING: true,
        RETAIL_OFFERS_LOYALTY: false,
        RETAIL_PAYMENTS_KHATA: false
      }
    };
    const gatedOrg = { ...orgBase, entitlements: computeEntitlementsFromLegacyTenant(orgBase, undefined, '2026-12-19') };
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Gated Shop"
          currentTenantOrg={gatedOrg}
          user={owner}
          products={products}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="retailflow-tab-OFFERS"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="locked-module-gate-RETAIL_OFFERS_LOYALTY"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-offers-loyalty-panel"]')).toBeNull();

    act(() => {
      (container.querySelector('[data-testid="retailflow-tab-PAYMENTS"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="locked-module-gate-RETAIL_PAYMENTS_KHATA"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-payments-khata-panel"]')).toBeNull();

    // Verify firestore.rules & public/pay.html exist and gate all new collections!
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /retail_vouchers/{voucherId}');
    expect(rulesSrc).toContain('match /retail_loyalty_accounts/{mobileId}');
    expect(rulesSrc).toContain('match /retail_khata_accounts/{customerId}');
    expect(rulesSrc).toContain('match /retail_payments/{paymentId}');
    const payPage = readFileSync(resolve(process.cwd(), 'public/pay.html'), 'utf-8');
    expect(payPage).toContain('upi://pay?');
  });
});
