import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildSupplierPayableSummary,
  buildSupplierPriceHistory,
  createInlineRetailSupplier,
  createRetailExpiryDamageReturn,
  createRetailQuickPurchaseBill,
  findLastPurchaseBillForSupplier,
  recordRetailSupplierPayment,
  updateExpiryReturnCreditNoteStatus
} from '../src/lib/retailPurchasesEngine';
import {
  checkPurchaseScanQuota,
  extractEmbeddedPdfText,
  extractPurchaseBillWithWaterfall,
  parseRawPurchaseBillTextToDraft,
  rememberSupplierItemAlias
} from '../src/lib/retailPurchaseScanEngine';
import {
  analyzeRetailMissedSales,
  computeRetailExpiryBuckets,
  computeRetailStockAgeing,
  computeWastageAndShrinkageReport,
  generateSupplierReorderDrafts,
  selectDailyMiniCountItems,
  submitRetailStockCountSession
} from '../src/lib/retailStockControlEngine';
import { buildSampleEInvoiceQrJwt } from '../src/lib/einvoiceQrEngine';
import { computeEntitlementsFromLegacyTenant } from '../src/lib/entitlementsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { RetailPurchasesPanel } from '../src/components/retail/RetailPurchasesPanel';
import { RetailPurchaseScanPanel } from '../src/components/retail/RetailPurchaseScanPanel';
import { RetailStockControlPanel } from '../src/components/retail/RetailStockControlPanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  InventoryBatch,
  JournalEntry,
  ProductSKU,
  PurchaseBillExtractorAdapter,
  RetailMissedSale,
  StockMovement,
  TenantOrganisation,
  UserProfile
} from '../src/types/domain';

function makeProducts(): ProductSKU[] {
  return [
    {
      id: 'sku-soap',
      skuCode: 'SOAP-100',
      barcode: '890111',
      name: 'Glow Bath Soap 100g',
      brand: 'Glow',
      category: 'Personal Care',
      principalId: 'rsup-1',
      hsnCode: '3401',
      gstRate: 18,
      cessRate: 0,
      uom: 'PCS',
      mrp: 45,
      purchasePrice: 30,
      sellingPrice: 42,
      reorderLevel: 25,
      active: true,
      channels: ['distribution', 'retail']
    },
    {
      id: 'sku-tea',
      skuCode: 'TEA-250',
      barcode: '890222',
      name: 'Assam Gold Tea 250g',
      brand: 'AssamGold',
      category: 'Beverages',
      principalId: 'rsup-1',
      hsnCode: '0902',
      gstRate: 5,
      cessRate: 0,
      uom: 'PCS',
      mrp: 140,
      purchasePrice: 100,
      sellingPrice: 132,
      reorderLevel: 15,
      active: true,
      channels: ['distribution', 'retail']
    }
  ];
}

function makeOwner(): UserProfile {
  return {
    uid: 'rf-owner-55',
    email: 'shop55@retailflow.in',
    displayName: 'Shop Owner 55',
    role: 'retail_owner',
    tenantId: 'tenant-rf-55',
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

// Reusable sample supplier bill fixtures (ready to add user-provided sample bills!)
export const SAMPLE_PURCHASE_BILL_TEXT_VALID = `
Supplier: Sri Balaji FMCG Agencies
GSTIN: 29AABCU9603R1ZJ
Invoice No: BAL/26-27/0412
Date: 19/12/2026
1. Glow Bath Soap 100g | 10 | 32.00 | 48.00 | 18% | 320.00
2. Assam Gold Tea 250g | 5 | 104.00 | 145.00 | 5% | 520.00
Taxable Value: 840.00
CGST: 41.80
SGST: 41.80
Grand Total: 923.60
`;

export const SAMPLE_PURCHASE_BILL_TEXT_MISMATCH = `
Supplier: Local Cash Wholesale
GSTIN: 29INVALID000000
Bill No: LCW-88
Date: 18-12-2026
GLW BTH SP 100G | 10 | 30.00 | 45.00 | 18% | 300.00
Total Tax: 54.00
Grand Total: 410.00
`;

describe('Phase 55: RetailFlow Purchases (RETAIL_PURCHASES), Scan Purchase Bill OCR (RETAIL_PURCHASE_SCAN) & Stock Control (RETAIL_STOCK_CONTROL)', () => {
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

  it('handles Quick Purchase Bill (no PO), inline supplier, free goods, trade discount, GST, rate/MRP advisor, short/damaged Debit Note, expiry returns CN tracker, payables & price history', () => {
    const [soap, tea] = makeProducts();

    // 1. Inline supplier creation validates GSTIN checksum!
    expect(createInlineRetailSupplier({ name: 'Bad GST Sup', gstin: '29AABCU9603R1ZZ' }).ok).toBe(false);
    const supRes = createInlineRetailSupplier({
      name: 'Sri Balaji Agencies',
      phone: '9845055555',
      gstin: '29AABCU9603R1ZJ',
      creditDays: 15,
      leadTimeDays: 2
    });
    expect(supRes.ok).toBe(true);
    if (!supRes.ok) return;
    const supplier = supRes.supplier;

    // 2. First purchase bill (no PO): 10 billed + 2 free goods, 5% trade discount, 18% GST
    const bill1 = createRetailQuickPurchaseBill({
      supplierInvoiceNo: 'BAL-001',
      supplier,
      outletId: 'shop-1',
      shopStateCode: '29',
      invoiceDate: '2026-12-01',
      lines: [
        { sku: soap, billedQty: 10, freeQty: 2, unitRate: 30, tradeDiscountPercent: 5, gstRate: 18, mrp: 45, batchNumber: 'B1', expiryDate: '2027-06-30' }
      ],
      createdBy: 'Owner'
    });
    expect(bill1.ok).toBe(true);
    if (!bill1.ok) return;
    expect(bill1.bill.taxableValue).toBe(285); // 300 - 5% = 285
    expect(bill1.bill.grandTotal).toBe(336.3); // + 18% GST (51.30)
    expect(bill1.stockMovements[0].quantityDelta).toBe(12); // 10 billed + 2 free goods!
    expect(bill1.journalEntry.totalDebit).toBe(bill1.journalEntry.totalCredit);

    // 3. Second purchase bill with rate increase (₹30 -> ₹35), MRP increase (₹45 -> ₹52), AND 1 short + 1 damaged -> auto Debit Note!
    const bill2 = createRetailQuickPurchaseBill({
      supplierInvoiceNo: 'BAL-002',
      supplier,
      outletId: 'shop-1',
      shopStateCode: '29',
      invoiceDate: '2026-12-19',
      lines: [
        { sku: soap, billedQty: 10, freeQty: 0, shortQty: 1, damagedQty: 1, unitRate: 35, tradeDiscountPercent: 0, gstRate: 18, mrp: 52 }
      ],
      historicalBills: [bill1.bill],
      createdBy: 'Owner',
      debitNoteSeq: 1
    });
    expect(bill2.ok).toBe(true);
    if (!bill2.ok) return;
    const ln2 = bill2.bill.lines[0];
    expect(ln2.rateChangeINR).toBe(5);
    expect(ln2.mrpChanged).toBe(true);
    expect(ln2.suggestedNewSellingPrice).toBeGreaterThan(42);
    expect(ln2.suggestedNewSellingPrice).toBeLessThanOrEqual(52); // never above new MRP!
    expect(ln2.receivedGoodQty).toBe(8); // 10 - 1 short - 1 damaged
    expect(bill2.debitNote).toBeDefined();
    expect(bill2.debitNote?.totalDebitINR).toBe(82.6); // 2 * 35 * 1.18 = 82.60
    expect(bill2.bill.netPayableINR).toBe(330.4); // 413 - 82.60
    expect(bill2.journalEntry.totalDebit).toBe(330.4);
    expect(bill2.journalEntry.totalCredit).toBe(330.4);

    // 4. "Same as Last Purchase" finder & Supplier Price History
    expect(findLastPurchaseBillForSupplier([bill1.bill, bill2.bill], supplier.id)?.supplierInvoiceNo).toBe('BAL-002');
    const hist = buildSupplierPriceHistory([bill1.bill, bill2.bill], soap.id);
    expect(hist).toHaveLength(2);
    expect(hist[0].unitRate).toBe(35);

    // 5. Expiry / Damage Return with Credit-Note Tracker
    const expRet = createRetailExpiryDamageReturn({
      returnSeq: 1,
      supplier,
      outletId: 'shop-1',
      kind: 'EXPIRY',
      items: [{ sku: tea, qty: 2, batchNumber: 'T-OLD' }],
      createdBy: 'Owner',
      dateIso: '2026-12-19'
    });
    expect(expRet.returnDoc.creditNoteStatus).toBe('PENDING_CN');
    expect(expRet.stockMovements[0].quantityDelta).toBe(-2);
    const cnDone = updateExpiryReturnCreditNoteStatus(expRet.returnDoc, 'CN_RECEIVED', 'SUP-CN-99', 200, '2026-12-20');
    expect(cnDone.creditNoteStatus).toBe('CN_RECEIVED');

    // 6. Supplier Payables payment matched FIFO to oldest due bill!
    const payRes = recordRetailSupplierPayment({
      paymentSeq: 1,
      supplier,
      bills: [bill1.bill, bill2.bill],
      amountINR: 400,
      mode: 'UPI',
      referenceNo: 'UTR-5501',
      recordedBy: 'Owner',
      dateIso: '2026-12-20'
    });
    expect(payRes.ok).toBe(true);
    if (payRes.ok) {
      expect(payRes.payment.matchedBillIds).toEqual([bill1.bill.id, bill2.bill.id]);
      expect(payRes.updatedBills.find((b) => b.id === bill1.bill.id)?.status).toBe('PAID');
      expect(payRes.updatedBills.find((b) => b.id === bill2.bill.id)?.status).toBe('PARTIAL');
      expect(payRes.journalEntry.totalDebit).toBe(400);
      expect(payRes.journalEntry.totalCredit).toBe(400);
      const summary = buildSupplierPayableSummary([supplier], payRes.updatedBills, '2026-12-20');
      expect(summary[0].totalBalanceDueINR).toBe(266.7); // (336.3 + 330.4) - 400 = 266.7
    }
  });

  it('extracts scanned purchase bills via e-Invoice QR first, PDF text second, OCR/pluggable paid adapter third, validates GSTIN checksum & lines+tax=total, enforces scan quota & remembers supplier aliases', async () => {
    const products = makeProducts();
    const [soap] = products;

    // 1. Quota Control: 0 (Off), exhausted cap, and Unlimited (-1)
    expect(checkPurchaseScanQuota(0, 0).allowed).toBe(false);
    expect(checkPurchaseScanQuota(10, 10).allowed).toBe(false);
    expect(checkPurchaseScanQuota(999, -1).allowed).toBe(true);

    // 2. Valid sample bill text: GSTIN checksum valid, 2 lines matched, lines (840) + tax (83.60) === 923.60!
    const validDraft = parseRawPurchaseBillTextToDraft({
      rawText: SAMPLE_PURCHASE_BILL_TEXT_VALID,
      source: 'TESSERACT_OCR',
      products
    });
    expect(validDraft.status).toBe('DRAFT');
    expect(validDraft.supplierName.value).toBe('Sri Balaji FMCG Agencies');
    expect(validDraft.supplierGstin.checksumValid).toBe(true);
    expect(validDraft.invoiceNo.value).toBe('BAL/26-27/0412');
    expect(validDraft.invoiceDate.value).toBe('2026-12-19');
    expect(validDraft.lines).toHaveLength(2);
    expect(validDraft.mathValid).toBe(true);
    expect(validDraft.mathDifferenceINR).toBe(0);

    // 3. Mismatch sample bill + Remembered Supplier Alias!
    const aliases = rememberSupplierItemAlias([], '29INVALID000000', 'GLW BTH SP 100G', soap);
    const badDraft = parseRawPurchaseBillTextToDraft({
      rawText: SAMPLE_PURCHASE_BILL_TEXT_MISMATCH,
      source: 'TESSERACT_OCR',
      products,
      supplierAliases: aliases
    });
    expect(badDraft.supplierGstin.checksumValid).toBe(false);
    expect(badDraft.mathValid).toBe(false);
    expect(badDraft.lowConfidenceFields).toContain('supplierGstin');
    expect(badDraft.lowConfidenceFields).toContain('grandTotal');
    expect(badDraft.lines[0].matchedSkuId).toBe(soap.id);
    expect(badDraft.lines[0].matchedBy).toBe('SUPPLIER_ALIAS');

    // 4. Waterfall Tier 1: e-Invoice QR FIRST OF ALL!
    const sampleQrJwt = buildSampleEInvoiceQrJwt({
      sellerGstin: '29AABCU9603R1ZJ',
      buyerGstin: '29AABCT1234A1ZW',
      docNo: 'QR-INV-9001',
      docDt: '19/12/2026',
      totInvVal: 923.6
    });
    const qrWaterfall = await extractPurchaseBillWithWaterfall({
      usedScansThisMonth: 1,
      monthlyScanLimit: 50,
      products,
      eInvoiceQrPayload: sampleQrJwt
    });
    expect(qrWaterfall.ok).toBe(true);
    if (qrWaterfall.ok) {
      expect(qrWaterfall.draft.source).toBe('EINVOICE_QR');
      expect(qrWaterfall.draft.invoiceNo.value).toBe('QR-INV-9001');
      expect(qrWaterfall.draft.supplierGstin.checksumValid).toBe(true);
      expect(qrWaterfall.draft.status).toBe('DRAFT');
    }

    // 5. Waterfall Tier 2: Embedded PDF text SECOND!
    const syntheticPdf = new TextEncoder().encode(
      '%PDF-1.4\nBT (Supplier: Digital PDF Dist) Tj (GSTIN: 29AABCU9603R1ZJ) Tj (Invoice No: PDF-55) Tj (Date: 19/12/2026) Tj (Glow Bath Soap 100g | 10 | 32.00 | 45.00 | 18% | 320.00) Tj (Total Tax: 57.60) Tj (Grand Total: 377.60) Tj ET'
    );
    expect(extractEmbeddedPdfText(syntheticPdf)).toContain('PDF-55');
    const pdfWaterfall = await extractPurchaseBillWithWaterfall({
      usedScansThisMonth: 2,
      monthlyScanLimit: 50,
      products,
      pdfBytes: syntheticPdf
    });
    expect(pdfWaterfall.ok).toBe(true);
    if (pdfWaterfall.ok) {
      expect(pdfWaterfall.draft.source).toBe('PDF_TEXT');
      expect(pdfWaterfall.draft.mathValid).toBe(true);
    }

    // 6. Pluggable Paid Extractor Adapter interface!
    const mockPaidEngine: PurchaseBillExtractorAdapter = {
      providerName: 'FuturePaidVisionAI',
      extractFromInput: async () => ({ ok: true, rawText: SAMPLE_PURCHASE_BILL_TEXT_VALID })
    };
    const paidRes = await extractPurchaseBillWithWaterfall({
      usedScansThisMonth: 3,
      monthlyScanLimit: 50,
      products,
      paidExtractor: mockPaidEngine
    });
    expect(paidRes.ok).toBe(true);
    if (paidRes.ok) {
      expect(paidRes.draft.source).toBe('PAID_ADAPTER');
      expect(paidRes.draft.mathValid).toBe(true);
    }
  });

  it('runs 2-minute 10-item mini-count with Owner self-approval, full shelf count, ageing buckets & dead-stock actions, expiry buckets, missed-sales analysis, supplier reorder generator & wastage/shrinkage report', () => {
    const products = makeProducts();
    const [soap, tea] = products;
    const batches: InventoryBatch[] = [
      { id: 'b-fresh', skuId: soap.id, warehouseId: 'RACK-A', batchNumber: 'S1', mfgDate: '2026-12-10', expiryDate: '2027-08-01', qtyAvailable: 10, mrp: 45, purchasePrice: 30, sellingPrice: 42 },
      { id: 'b-dead', skuId: tea.id, warehouseId: 'RACK-B', batchNumber: 'T-OLD', mfgDate: '2026-08-01', expiryDate: '2027-01-10', qtyAvailable: 5, mrp: 140, purchasePrice: 100, sellingPrice: 132 },
      { id: 'b-exp', skuId: soap.id, warehouseId: 'RACK-A', batchNumber: 'S-EXP', mfgDate: '2025-12-01', expiryDate: '2026-12-01', qtyAvailable: 2, mrp: 45, purchasePrice: 30, sellingPrice: 42 }
    ];

    // 1. Daily Mini-Count & Owner Self-Approval vs Manager PENDING_APPROVAL
    const miniLines = selectDailyMiniCountItems({ products, batches, limit: 10 });
    expect(miniLines.length).toBeLessThanOrEqual(10);

    // Variance without reason -> BLOCKED!
    const noReason = submitRetailStockCountSession({
      mode: 'MINI_10',
      outletId: 'shop-1',
      lines: [{ ...miniLines[0], physicalQty: Math.max(0, miniLines[0].systemQty - 2) }],
      countedByUid: 'u-own',
      countedByName: 'Owner',
      countedByRole: 'retail_owner',
      ownerSelfApprove: true
    });
    expect(noReason.ok).toBe(false);

    // Owner self-approval WITH reason -> APPROVED + adjustment StockMovement emitted!
    const ownApproved = submitRetailStockCountSession({
      mode: 'MINI_10',
      outletId: 'shop-1',
      lines: [{ ...miniLines[0], physicalQty: Math.max(0, miniLines[0].systemQty - 2), reason: 'DAMAGE' }],
      countedByUid: 'u-own',
      countedByName: 'Owner',
      countedByRole: 'retail_owner',
      ownerSelfApprove: true,
      dateIso: '2026-12-20'
    });
    expect(ownApproved.ok).toBe(true);
    if (!ownApproved.ok) return;
    expect(ownApproved.session.status).toBe('APPROVED');
    expect(ownApproved.session.ownerSelfApproved).toBe(true);
    expect(ownApproved.adjustmentMovements).toHaveLength(1);
    expect(ownApproved.adjustmentMovements[0].quantityDelta).toBe(-2);

    // Manager submitting with ownerSelfApprove=true STILL stays PENDING_APPROVAL!
    const mgrPending = submitRetailStockCountSession({
      mode: 'FULL_SHELF',
      outletId: 'shop-1',
      shelfFilter: 'RACK-A',
      lines: [{ ...miniLines[0], physicalQty: miniLines[0].systemQty }],
      countedByUid: 'u-mgr',
      countedByName: 'Manager',
      countedByRole: 'retail_manager',
      ownerSelfApprove: true
    });
    expect(mgrPending.ok).toBe(true);
    if (mgrPending.ok) expect(mgrPending.session.status).toBe('PENDING_APPROVAL');

    // 2. Stock Ageing (0-30, 31-60, 61-90, 90+) & Dead-Stock Actions
    const ageing = computeRetailStockAgeing({ products, batches, asOfDateIso: '2026-12-20' });
    expect(ageing.bucketTotals['0_30'].count).toBe(1);
    expect(ageing.bucketTotals['90_PLUS'].count).toBe(2);
    expect(ageing.rows.find((r) => r.batchId === 'b-dead')?.suggestedAction).toBe('SUPPLIER_RETURN');

    // 3. Expiry Buckets
    const expBuckets = computeRetailExpiryBuckets({ products, batches, asOfDateIso: '2026-12-20' });
    expect(expBuckets.find((b) => b.bucket === 'EXPIRED')?.batchCount).toBe(1);
    expect(expBuckets.find((b) => b.bucket === '0_30_DAYS')?.batchCount).toBe(1);

    // 4. Missed-Sales Analysis
    const missed: RetailMissedSale[] = [
      { id: 'm1', outletId: 'shop-1', tillId: 't1', date: '2026-12-18', createdAt: '2026-12-18', itemNameRequested: 'Organic Honey', requestedQty: 2, loggedBy: 'Cashier', syncStatus: 'LOCAL_ONLY' },
      { id: 'm2', outletId: 'shop-1', tillId: 't1', date: '2026-12-20', createdAt: '2026-12-20', itemNameRequested: 'organic honey', requestedQty: 1, loggedBy: 'Cashier', syncStatus: 'LOCAL_ONLY' }
    ];
    const missedSummary = analyzeRetailMissedSales(missed);
    expect(missedSummary).toHaveLength(1);
    expect(missedSummary[0].askCount).toBe(2);
    expect(missedSummary[0].totalRequestedQty).toBe(3);

    // 5. Supplier Reorder Generator (avgDailySales * (leadTime + cover) - current - pending)
    const supRes = createInlineRetailSupplier({ name: 'Balaji Agencies', phone: '9845055555', leadTimeDays: 3 });
    expect(supRes.ok).toBe(true);
    if (!supRes.ok) return;
    const reorderDrafts = generateSupplierReorderDrafts({
      shopName: 'My Kirana',
      products,
      suppliers: [{ ...supRes.supplier, id: 'rsup-1' }],
      batches,
      avgDailySalesBySku: { [soap.id]: 5, [tea.id]: 2 },
      pendingOrderQtyBySku: { [soap.id]: 10 },
      targetCoverDays: 7,
      lang: 'hinglish'
    });
    expect(reorderDrafts).toHaveLength(1);
    // Soap target = 5 * (3 + 7) = 50; current = 12, pending = 10 -> needed = 28!
    expect(reorderDrafts[0].items.find((i) => i.skuId === soap.id)?.suggestedOrderQty).toBe(28);
    expect(reorderDrafts[0].whatsappUrl).toContain('https://wa.me/919845055555');

    // 6. Wastage & Shrinkage Report + CSV
    const wastage = computeWastageAndShrinkageReport({
      countSessions: [ownApproved.session],
      expiryDamageReturns: []
    });
    expect(wastage.totalLossValueINR).toBeGreaterThan(0);
    expect(wastage.csvText).toContain('DAMAGE');
  });

  it('renders Purchases, Scan Purchase Bill & Stock Control panels at 375/390/768px in Devanagari Hinglish, enforces all 3 module gates & verifies firestore.rules', () => {
    const owner = makeOwner();
    const products = makeProducts();
    const batches: InventoryBatch[] = [
      { id: 'b1', skuId: products[0].id, warehouseId: 'RACK-A', batchNumber: 'B1', mfgDate: '2026-12-01', expiryDate: '2027-06-01', qtyAvailable: 12, mrp: 45, purchasePrice: 30, sellingPrice: 42 }
    ];
    const journals: JournalEntry[] = [];
    const movements: StockMovement[] = [];

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <RetailPurchasesPanel
              user={owner}
              lang="hinglish"
              companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
              products={products}
              outletId="shop-main-01"
              onPostSharedStockMovements={(mvs) => movements.push(...mvs)}
              onPostSharedJournal={(j) => journals.push(j)}
              onNotify={() => {}}
            />
            <RetailPurchaseScanPanel
              user={owner}
              lang="hinglish"
              companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
              products={products}
              outletId="shop-main-01"
              monthlyScanLimit={100}
              onNotify={() => {}}
            />
            <RetailStockControlPanel
              user={owner}
              lang="hinglish"
              companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
              products={products}
              batches={batches}
              outletId="shop-main-01"
              onNotify={() => {}}
            />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="retail-purchases-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-purchase-scan-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-stock-control-panel"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    // Strict 3-Switch Gating check in RetailFlowWorkspacePanel!
    const orgBase: TenantOrganisation = {
      tenantId: 't-gate-55',
      companyName: 'Gated Shop 55',
      gstin: '',
      stateCode: '29',
      ownerEmail: 'g55@shop.in',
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
        RETAIL_PURCHASES: false,
        RETAIL_PURCHASE_SCAN: false,
        RETAIL_STOCK_CONTROL: false
      }
    };
    const gatedOrg = { ...orgBase, entitlements: computeEntitlementsFromLegacyTenant(orgBase, undefined, '2026-12-20') };
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Gated Shop 55"
          currentTenantOrg={gatedOrg}
          user={owner}
          products={products}
          batches={batches}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
        />
      );
    });
    for (const [tabKey, flagKey, panelId] of [
      ['PURCHASES', 'RETAIL_PURCHASES', 'retail-purchases-panel'],
      ['SCAN_BILL', 'RETAIL_PURCHASE_SCAN', 'retail-purchase-scan-panel'],
      ['STOCK_CONTROL', 'RETAIL_STOCK_CONTROL', 'retail-stock-control-panel']
    ] as const) {
      act(() => {
        (container.querySelector(`[data-testid="retailflow-tab-${tabKey}"]`) as HTMLButtonElement).click();
      });
      expect(container.querySelector(`[data-testid="locked-module-gate-${flagKey}"]`)).not.toBeNull();
      expect(container.querySelector(`[data-testid="${panelId}"]`)).toBeNull();
    }

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /retail_suppliers/{supplierId}');
    expect(rulesSrc).toContain('match /retail_purchase_scan_drafts/{draftId}');
    expect(rulesSrc).toContain('match /retail_supplier_aliases/{aliasId}');
    expect(rulesSrc).toContain('match /retail_stock_counts/{countId}');
    expect(movements).toHaveLength(0);
    expect(journals).toHaveLength(0);
  });
});
