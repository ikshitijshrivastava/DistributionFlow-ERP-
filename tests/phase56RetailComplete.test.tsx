import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  buildOwnerWhatsAppDaySummary,
  calculateExpectedDrawerCash,
  compareUpiAndCardWithPos,
  computeDenominationTotal,
  createRetailQuickExpense,
  lockRetailDayClose
} from '../src/lib/retailDayCloseEngine';
import {
  approveAndLockBankRow,
  detectDefaultBankColumnMapping,
  importBankStatementRows,
  isBankReconInLearningMode,
  loadBankNarrationRules,
  parseCsvTable,
  parseTextPdfBankStatement,
  parseXlsxTable,
  runBankReconciliationMatching
} from '../src/lib/retailBankReconEngine';
import {
  ACCOUNTANT_CHECK_NOTE_EN,
  computeRetailReport,
  getPermittedRetailReports,
  RETAIL_REPORT_CATALOG
} from '../src/lib/retailReportsEngine';
import {
  computeHeadOfficeOutletDashboard,
  confirmInterOutletTransferReceipt,
  createInterOutletTransfer,
  getAllowedOutletsForUser,
  resolveEffectiveOutletPrice
} from '../src/lib/retailMultiOutletEngine';
import {
  acceptDistributorLinkInvite,
  advanceLinkedOrderStage,
  buildShopToOwnWarehouseAutoTransfer,
  createDistributorLinkInviteCode,
  createLinkedB2BReorderSalesOrder
} from '../src/lib/retailDistributorLinkEngine';
import { createInlineRetailSupplier, createRetailQuickPurchaseBill } from '../src/lib/retailPurchasesEngine';
import { createRetailPosBill, processRetailReturnOrVoid } from '../src/lib/retailFlowEngine';
import { createRetailPinCredential, registerRetailTill } from '../src/lib/retailPinAuth';
import { createBlankCustomReport, executeCustomReport } from '../src/lib/reports/customReportEngine';
import { computeEntitlementsFromLegacyTenant } from '../src/lib/entitlementsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { RetailDayClosePanel } from '../src/components/retail/RetailDayClosePanel';
import { RetailBankReconPanel } from '../src/components/retail/RetailBankReconPanel';
import { RetailReportsPanel } from '../src/components/retail/RetailReportsPanel';
import { RetailMultiOutletPanel } from '../src/components/retail/RetailMultiOutletPanel';
import { RetailDistributorLinkPanel } from '../src/components/retail/RetailDistributorLinkPanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  BranchWarehouse,
  InventoryBatch,
  ProductSKU,
  RetailKhataBillItem,
  RetailPaymentRecord,
  TenantOrganisation,
  UserProfile
} from '../src/types/domain';
import type { ReportDataset } from '../src/lib/reports/reportTypes';

function makeOutlets(): BranchWarehouse[] {
  return [
    { id: 'wh-central', name: 'Central Warehouse', code: 'WH-01', type: 'warehouse', city: 'Bengaluru', stateCode: '29', active: true },
    { id: 'shop-hsr', name: 'HSR Main Shop', code: 'SH-01', type: 'shop', city: 'Bengaluru', stateCode: '29', active: true },
    { id: 'shop-kor', name: 'Koramangala Shop', code: 'SH-02', type: 'shop', city: 'Bengaluru', stateCode: '29', active: true }
  ];
}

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
      mrp: 50,
      purchasePrice: 30,
      sellingPrice: 45,
      reorderLevel: 20,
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
      sellingPrice: 135,
      reorderLevel: 15,
      active: true,
      channels: ['distribution', 'retail']
    }
  ];
}

function makeOwner(): UserProfile {
  return {
    uid: 'rf-owner-56',
    email: 'owner56@retailflow.in',
    displayName: 'Suite Owner 56',
    role: 'retail_owner',
    tenantId: 'tenant-rf-56',
    branchIds: ['*'],
    territoryIds: ['*'],
    active: true
  };
}

function makeMinimalXlsx(rows: string[][]): Uint8Array {
  const sheetRowsXml = rows
    .map(
      (r, rIdx) =>
        `<row r="${rIdx + 1}">${r
          .map((cell, cIdx) => `<c r="${String.fromCharCode(65 + cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${cell}</t></is></c>`)
          .join('')}</row>`
    )
    .join('');
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${sheetRowsXml}</sheetData></worksheet>`;
  return zipSync({ 'xl/worksheets/sheet1.xml': strToU8(sheetXml) });
}

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  window.dispatchEvent(new Event('resize'));
}

const SAMPLE_BANK_CSV = `Txn Date,Narration,Debit,Credit,Balance
19/12/2026,"UPI/CR/435412345678/MEERA/HDFC",0,500.00,45500.00
19/12/2026,"POS SETTL PINE LABS BATCH 01",0,1960.00,47460.00
19/12/2026,"CDM CASH DEPOSIT HSR BRANCH",0,4000.00,51460.00
19/12/2026,"NEFT/CR/SURESH KHATA SETTLEMENT",0,1500.00,52960.00
19/12/2026,"IMPS/DR/SRI BALAJI AGENCIES",2360.00,0,50600.00
19/12/2026,"SMS CHG Q3 ALERT FEE",17.70,0,50582.30
19/12/2026,"INT.PD SAVINGS SWEEP",0,125.00,50707.30
`;

describe('Phase 56: Complete RetailFlow Suite (Day Close, Bank Recon with Sample Statements, 18 Reports + 5 Custom Sources, Multi-Outlet, Distributor Link & Full E2E Flow)', () => {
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
    act(() => { root.unmount(); });
    container.remove();
  });

  it('computes exact Day Close expected cash formula, denomination count, variance Owner self-approval, day lock, Soundbox/EDC slip checks, quick expenses & WhatsApp summary', () => {
    const exp = calculateExpectedDrawerCash({
      openingFloatINR: 2000, cashSalesINR: 8000, cashCollectionsINR: 1000,
      cashExpensesINR: 300, supplierCashPaymentsINR: 1200, ownerDrawingsINR: 500, bankDepositsINR: 3000, cashWithDeliveryBoysINR: 400
    });
    expect(exp).toBe(5600);

    const denoms = [
      { denomination: 500 as const, count: 10 },
      { denomination: 200 as const, count: 2 },
      { denomination: 100 as const, count: 1 },
      { denomination: 50 as const, count: 1 }
    ];
    expect(computeDenominationTotal(denoms)).toBe(5550);

    const expRes = createRetailQuickExpense({
      outletId: 'shop-hsr', category: 'UTILITIES', description: 'Shop tea & cleaning',
      amountINR: 300, mode: 'CASH', recordedBy: 'Owner', dateIso: '2026-12-20'
    });
    expect(expRes.ok).toBe(true);
    if (expRes.ok) expect(expRes.journalEntry.totalDebit).toBe(300);

    const commonClose = {
      outletId: 'shop-hsr', tillId: 'till-01', dateIso: '2026-12-20',
      openingFloatINR: 2000, cashSalesINR: 8000, cashCollectionsINR: 1000,
      cashExpensesINR: 300, supplierCashPaymentsINR: 1200, ownerDrawingsINR: 500, bankDepositsINR: 3000, cashWithDeliveryBoysINR: 400,
      denominations: denoms, posUpiTotalINR: 6400, soundboxUpiTotalINR: 6400, posCardTotalINR: 2000, edcSlipCardTotalINR: 2000
    };
    expect(lockRetailDayClose({ ...commonClose, varianceReason: '₹50 short coin', actorUid: 'm1', actorName: 'Mgr', actorRole: 'retail_manager' }).ok).toBe(false);
    expect(lockRetailDayClose({ ...commonClose, varianceReason: 'ok', actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner' }).ok).toBe(false);

    const locked = lockRetailDayClose({ ...commonClose, varianceReason: '₹50 torn note held aside', actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner' });
    expect(locked.ok).toBe(true);
    if (locked.ok) {
      expect(locked.record.expectedCashINR).toBe(5600);
      expect(locked.record.countedCashINR).toBe(5550);
      expect(locked.record.cashVarianceINR).toBe(-50);
      expect(locked.record.locked).toBe(true);
      expect(compareUpiAndCardWithPos({ posUpiTotalINR: 6400, soundboxUpiTotalINR: 6400, posCardTotalINR: 2000, edcSlipCardTotalINR: 2000 }).upiMatched).toBe(true);
      const wa = buildOwnerWhatsAppDaySummary({ record: locked.record, shopName: 'HSR Kirana', ownerPhone: '9845011111', lang: 'hinglish' });
      expect(wa.url).toContain('https://wa.me/919845011111');
    }
  });

  it('imports CSV, Excel (.xlsx) & text-PDF sample bank statements, blocks duplicates by hash, matches UPI/Card group net of MDR/Cash Deposit/Khata 1-to-many/Supplier bills & honors 30-day learning mode', () => {
    const csvParsed = parseCsvTable(SAMPLE_BANK_CSV);
    expect(csvParsed.rows).toHaveLength(7);

    const xlsxBytes = makeMinimalXlsx([
      ['Date', 'Narration', 'Debit', 'Credit', 'Balance'],
      ['19/12/2026', 'UPI/CR/999888777666/TEST', '0', '250.00', '10250.00']
    ]);
    const xlsxParsed = parseXlsxTable(xlsxBytes);
    expect(xlsxParsed.rows).toHaveLength(1);
    expect(xlsxParsed.rows[0].Credit).toBe('250.00');

    const pdfBytes = new TextEncoder().encode('%PDF-1.4\nBT (19/12/2026 | NEFT/CR/PDF TEST | 0 | 750.00 | 11000.00) Tj ET');
    const pdfParsed = parseTextPdfBankStatement(pdfBytes);
    expect(pdfParsed.rows).toHaveLength(1);
    expect(pdfParsed.rows[0].Credit).toBe('750.00');

    const mapping = detectDefaultBankColumnMapping(csvParsed.headers, 'HDFC-MAIN');
    const imp1 = importBankStatementRows({ rawRows: csvParsed.rows, mapping, existingHashes: new Set() });
    expect(imp1.imported).toHaveLength(7);
    expect(imp1.skippedDuplicates).toBe(0);

    const impDup = importBankStatementRows({
      rawRows: csvParsed.rows, mapping, existingHashes: new Set(imp1.imported.map((r) => r.rowHash))
    });
    expect(impDup.imported).toHaveLength(0);
    expect(impDup.skippedDuplicates).toBe(7);

    const posPayments: RetailPaymentRecord[] = [
      { id: 'p-upi1', billNumber: 'RF-T1-0001', outletId: 'shop-hsr', tillId: 't1', date: '2026-12-19', createdAt: '2026-12-19T11:00:00+05:30', customerName: 'Meera', totalBillAmountINR: 500, tenders: [{ id: 't1', mode: 'UPI', amountINR: 500, bankMatchStatus: 'UNCONFIRMED' }], totalPaidNowINR: 500, khataCreditAddedINR: 0, cashChangeReturnedINR: 0, cashierUid: 'c1', cashierName: 'C1', syncStatus: 'LOCAL_ONLY' },
      { id: 'p-c1', billNumber: 'RF-T1-0002', outletId: 'shop-hsr', tillId: 't1', date: '2026-12-19', createdAt: '2026-12-19T12:00:00+05:30', customerName: 'A', totalBillAmountINR: 1200, tenders: [{ id: 't2', mode: 'CARD', amountINR: 1200, cardApprovalCode: 'A1', cardLast4Digits: '1111' }], totalPaidNowINR: 1200, khataCreditAddedINR: 0, cashChangeReturnedINR: 0, cashierUid: 'c1', cashierName: 'C1', syncStatus: 'LOCAL_ONLY' },
      { id: 'p-c2', billNumber: 'RF-T1-0003', outletId: 'shop-hsr', tillId: 't1', date: '2026-12-19', createdAt: '2026-12-19T14:00:00+05:30', customerName: 'B', totalBillAmountINR: 800, tenders: [{ id: 't3', mode: 'CARD', amountINR: 800, cardApprovalCode: 'A2', cardLast4Digits: '2222' }], totalPaidNowINR: 800, khataCreditAddedINR: 0, cashChangeReturnedINR: 0, cashierUid: 'c1', cashierName: 'C1', syncStatus: 'LOCAL_ONLY' }
    ];
    const dcRes = lockRetailDayClose({
      outletId: 'shop-hsr', tillId: 't1', dateIso: '2026-12-19',
      openingFloatINR: 2000, cashSalesINR: 2000, cashCollectionsINR: 0, cashExpensesINR: 0, supplierCashPaymentsINR: 0,
      ownerDrawingsINR: 0, bankDepositsINR: 4000, cashWithDeliveryBoysINR: 0,
      denominations: [], posUpiTotalINR: 500, soundboxUpiTotalINR: 500, posCardTotalINR: 2000, edcSlipCardTotalINR: 2000,
      actorUid: 'o1', actorName: 'Owner', actorRole: 'retail_owner'
    });
    const openKhataBills: RetailKhataBillItem[] = [
      { billId: 'kb-1', billNumber: 'RF-K1', date: '2026-12-01', dueDate: '2026-12-10', originalAmountINR: 900, paidAmountINR: 0, balanceDueINR: 900, status: 'UNPAID' },
      { billId: 'kb-2', billNumber: 'RF-K2', date: '2026-12-05', dueDate: '2026-12-15', originalAmountINR: 600, paidAmountINR: 0, balanceDueINR: 600, status: 'UNPAID' }
    ];
    const sup = createInlineRetailSupplier({ name: 'Sri Balaji Agencies' });
    const [soap] = makeProducts();
    const purBill = createRetailQuickPurchaseBill({
      supplierInvoiceNo: 'BAL-56', supplier: sup.ok ? sup.supplier : null!, outletId: 'shop-hsr', shopStateCode: '29',
      invoiceDate: '2026-12-15', lines: [{ sku: soap, billedQty: 100, unitRate: 20, gstRate: 18 }], createdBy: 'Owner'
    });
    expect(purBill.ok).toBe(true);

    const learningMatch = runBankReconciliationMatching({
      bankRows: imp1.imported, posPayments, dayCloses: dcRes.ok ? [dcRes.record] : [], openKhataBills,
      purchaseBills: purBill.ok ? [purBill.bill] : [], narrationRules: loadBankNarrationRules('t1'),
      learningConfig: { learningStartDate: '2026-12-10', learningDays: 30, autoApproveExactAfterLearning: true },
      actorName: 'Owner', asOfDateIso: '2026-12-20'
    });
    expect(learningMatch.inLearningMode).toBe(true);
    expect(learningMatch.autoPostedJournals).toHaveLength(0);
    expect(learningMatch.updatedRows.every((r) => !r.locked)).toBe(true);
    expect(learningMatch.updatedRows.find((r) => r.category === 'UPI')?.matchedTargetType).toBe('POS_UPI');
    expect(learningMatch.updatedRows.find((r) => r.category === 'CARD_SETTLEMENT')?.matchedTargetIds).toHaveLength(2);
    expect(learningMatch.updatedRows.find((r) => r.category === 'CARD_SETTLEMENT')?.impliedChargeINR).toBe(40);
    expect(learningMatch.updatedRows.find((r) => r.category === 'CASH_DEPOSIT')?.matchedTargetType).toBe('DAY_CLOSE_DEPOSIT');
    expect(learningMatch.updatedRows.find((r) => r.category === 'NEFT')?.matchedTargetIds).toEqual(['kb-1', 'kb-2']);
    expect(learningMatch.updatedRows.find((r) => r.category === 'IMPS')?.matchedTargetType).toBe('SUPPLIER_PAYMENT');

    expect(isBankReconInLearningMode({ learningStartDate: '2026-11-01', learningDays: 30, autoApproveExactAfterLearning: true }, '2026-12-20').inLearningMode).toBe(false);
    const postLearning = runBankReconciliationMatching({
      bankRows: imp1.imported, posPayments, dayCloses: dcRes.ok ? [dcRes.record] : [], openKhataBills,
      purchaseBills: purBill.ok ? [purBill.bill] : [], narrationRules: loadBankNarrationRules('t1'),
      learningConfig: { learningStartDate: '2026-11-01', learningDays: 30, autoApproveExactAfterLearning: true },
      actorName: 'Owner', asOfDateIso: '2026-12-20'
    });
    expect(postLearning.inLearningMode).toBe(false);
    expect(postLearning.updatedRows.filter((r) => r.locked).length).toBe(7);
    expect(postLearning.autoPostedJournals.length).toBeGreaterThanOrEqual(3);
    expect(approveAndLockBankRow({ row: postLearning.updatedRows[0], auditNote: 'retry', actorName: 'Owner' }).ok).toBe(false);
  });

  it('runs complete END-TO-END suite lifecycle: Purchase -> Warehouse-to-Shop Transfer -> Sale -> Return -> Day Close -> RetailFlow Reports & Custom POS Sources + Distributor Link', () => {
    const owner = makeOwner();
    const outlets = makeOutlets();
    const [whCentral, shopHsr, shopKor] = outlets;
    const products = makeProducts();
    const [soap, tea] = products;

    // 1. PURCHASE
    const supRes = createInlineRetailSupplier({ name: 'HUL Main Dist', phone: '9845055555', creditDays: 15 });
    expect(supRes.ok).toBe(true);
    if (!supRes.ok) return;
    const purchRes = createRetailQuickPurchaseBill({
      supplierInvoiceNo: 'HUL-E2E-1', supplier: supRes.supplier, outletId: whCentral.id, shopStateCode: '29',
      invoiceDate: '2026-12-19', lines: [{ sku: soap, billedQty: 50, unitRate: 30, gstRate: 18, mrp: 50 }], createdBy: owner.displayName
    });
    expect(purchRes.ok).toBe(true);
    if (!purchRes.ok) return;
    expect(purchRes.stockMovements[0].quantityDelta).toBe(50);

    // 2. TRANSFER (Warehouse -> HSR Shop: In-Transit -> Confirm Receipt)
    const trDispatch = createInterOutletTransfer({
      transferSeq: 1, fromOutlet: whCentral, toOutlet: shopHsr,
      lines: [{ skuId: soap.id, skuName: soap.name, sentQty: 20, unitCostINR: 30 }],
      createdBy: owner.displayName, isWarehouseToShop: true, dateIso: '2026-12-19'
    });
    expect(trDispatch.ok).toBe(true);
    if (!trDispatch.ok) return;
    expect(trDispatch.transfer.status).toBe('IN_TRANSIT');
    const trConfirm = confirmInterOutletTransferReceipt({ transfer: trDispatch.transfer, confirmedBy: owner.displayName });
    expect(trConfirm.ok).toBe(true);
    if (!trConfirm.ok) return;
    expect(trConfirm.updatedTransfer.status).toBe('RECEIVED');

    expect(resolveEffectiveOutletPrice({
      sku: soap, outletId: shopHsr.id,
      overrides: [{ outletId: shopHsr.id, skuId: soap.id, overrideSellingPriceINR: 48, updatedAt: '2026-12-19', updatedBy: 'Owner' }]
    }).priceINR).toBe(48);

    const hsrMgr: UserProfile = { ...owner, uid: 'm-hsr', role: 'retail_manager', branchIds: [shopHsr.id] };
    expect(getAllowedOutletsForUser(hsrMgr, outlets).map((o) => o.id)).toEqual([shopHsr.id]);

    // 3. SALE
    const till = registerRetailTill({ id: 't-hsr', outletId: shopHsr.id, name: 'HSR Till 1', deviceFingerprint: 'DEV-1', seriesPrefix: 'HSR-1', registeredBy: 'Owner' });
    const saleRes = createRetailPosBill({
      till, shiftId: 'sh-1', gstStatus: 'REGULAR', priceTier: 'RETAIL_STANDARD',
      items: [{ sku: soap, qty: 10 }], paymentMode: 'CASH',
      cashierUid: owner.uid, cashierName: owner.displayName, billDateIso: '2026-12-20'
    });
    expect(saleRes.ok).toBe(true);
    if (!saleRes.ok) return;
    expect(saleRes.bill.grandTotal).toBe(450);

    // 4. RETURN
    const ownCred = createRetailPinCredential({ uid: owner.uid, displayName: owner.displayName, role: 'retail_owner', pin: '1234' });
    const retRes = processRetailReturnOrVoid({
      originalBill: saleRes.bill, kind: 'RETURN', returnLineQuantities: { [soap.id]: 2 },
      reason: 'Customer returned 2 extra packs', managerPin: '1234',
      credentials: ownCred.ok ? [ownCred.credential] : [], creditNoteSeq: 1
    });
    expect(retRes.ok).toBe(true);
    if (!retRes.ok) return;
    expect(retRes.updatedBill.status).toBe('PARTIAL_RETURN');
    expect(retRes.creditNote.totalCreditINR).toBe(90);

    // 5. DAY CLOSE
    const dayClose = lockRetailDayClose({
      outletId: shopHsr.id, tillId: till.id, dateIso: '2026-12-20',
      openingFloatINR: 1000, cashSalesINR: 360, cashCollectionsINR: 0, cashExpensesINR: 0,
      supplierCashPaymentsINR: 0, ownerDrawingsINR: 0, bankDepositsINR: 0, cashWithDeliveryBoysINR: 0,
      denominations: [{ denomination: 500, count: 2 }, { denomination: 200, count: 1 }, { denomination: 100, count: 1 }, { denomination: 50, count: 1 }, { denomination: 10, count: 1 }],
      posUpiTotalINR: 0, soundboxUpiTotalINR: 0, posCardTotalINR: 0, edcSlipCardTotalINR: 0,
      actorUid: owner.uid, actorName: owner.displayName, actorRole: owner.role
    });
    expect(dayClose.ok).toBe(true);
    if (dayClose.ok) expect(dayClose.record.cashVarianceINR).toBe(0);

    // 6. REPORTS + 5 CUSTOM POS SOURCES
    expect(RETAIL_REPORT_CATALOG).toHaveLength(18);
    expect(getPermittedRetailReports(hsrMgr).some((r) => r.id === 'rf_margin_owner_only')).toBe(false);
    expect(getPermittedRetailReports(owner).some((r) => r.id === 'rf_margin_owner_only')).toBe(true);

    const batches: InventoryBatch[] = [
      { id: 'b-wh', skuId: soap.id, warehouseId: whCentral.id, batchNumber: 'B1', mfgDate: '2026-12-19', expiryDate: '2027-06-30', qtyAvailable: 30, mrp: 50, purchasePrice: 30, sellingPrice: 45 },
      { id: 'b-hsr', skuId: soap.id, warehouseId: shopHsr.id, batchNumber: 'B1', mfgDate: '2026-12-19', expiryDate: '2027-06-30', qtyAvailable: 12, mrp: 50, purchasePrice: 30, sellingPrice: 45 }
    ];
    const rptDs = {
      user: owner, outlets, products, batches,
      bills: [retRes.updatedBill], payments: [], deliveries: [], khataCustomers: [], offers: [], missedSales: [], purchaseBills: [purchRes.bill]
    };
    const dailyRpt = computeRetailReport('rf_daily_sales_tender', rptDs, { fromDate: '2026-12-01', toDate: '2026-12-31' }, 'en');
    expect(dailyRpt.dataCovered?.summaryLine).toContain('Data covered:');
    expect(dailyRpt.rows).toHaveLength(1);

    const marginRpt = computeRetailReport('rf_margin_owner_only', rptDs, {}, 'en');
    expect(marginRpt.summaryCards.some((k) => k.label === 'Gross Profit')).toBe(true);
    const deniedMargin = computeRetailReport('rf_margin_owner_only', { ...rptDs, user: hsrMgr }, {}, 'en');
    expect(deniedMargin.summaryCards[0].value).toBe('Owner Only');

    const b2cGstRpt = computeRetailReport('rf_b2c_gst_hsn', rptDs, {}, 'en');
    expect(b2cGstRpt.whatToDo).toContain(ACCOUNTANT_CHECK_NOTE_EN);

    const fullHubDs: ReportDataset = {
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      user: owner,
      teamMembers: [owner],
      branches: outlets,
      products,
      batches,
      principals: [],
      retailers: [],
      invoices: [],
      creditNotes: [],
      payments: [],
      purchaseInvoices: [],
      purchaseOrders: [],
      salesOrders: [],
      beats: [],
      attendance: [],
      targets: [],
      visits: [],
      deliveries: [],
      claims: [],
      schemes: [],
      stockMovements: [],
      stockAdjustments: [],
      exceptions: [],
      dayCloses: [],
      retailBills: [retRes.updatedBill],
      retailPayments: [],
      retailDeliveries: [],
      retailKhataCustomers: []
    };
    for (const src of ['POS_SALES', 'POS_PAYMENTS', 'POS_STOCK', 'POS_DELIVERIES', 'POS_CUSTOMER_CREDIT'] as const) {
      const cr = createBlankCustomReport(owner, src);
      const exec = executeCustomReport(cr, fullHubDs, 'en');
      expect(exec.asComputedReport.dataCovered?.summaryLine).toContain('Data covered:');
    }

    // 7. HEAD-OFFICE DASHBOARD + WAREHOUSE AUTO-TRANSFER + SEPARATE DISTRIBUTOR LINK
    const ho = computeHeadOfficeOutletDashboard({ outlets: [shopHsr, shopKor], products, batches, bills: [retRes.updatedBill], transfers: [trConfirm.updatedTransfer] });
    expect(ho.totalSalesINR).toBe(450);

    const autoTrf = buildShopToOwnWarehouseAutoTransfer({
      transferSeq: 2, warehouse: whCentral, shopOutlet: shopHsr, products, batches, createdBy: owner.displayName
    });
    expect(autoTrf.ok).toBe(true);
    if (autoTrf.ok) expect(autoTrf.transfer.lines[0].sentQty).toBe(8);

    const invCode = createDistributorLinkInviteCode('DF');
    const linked = acceptDistributorLinkInvite({
      inviteCode: invCode, retailTenantId: owner.tenantId, retailShopName: 'HSR Shop',
      distributorTenantId: 'dist-t1', distributorName: 'Sharma Dist'
    });
    expect(linked.ok).toBe(true);
    if (linked.ok) {
      const b2b = createLinkedB2BReorderSalesOrder({ link: linked.link, orderSeq: 1, items: [{ sku: tea, qty: 10 }], createdBy: owner.displayName });
      expect(b2b.ok).toBe(true);
      if (b2b.ok) {
        expect(b2b.salesOrder.status).toBe('DRAFT');
        expect(b2b.tracker.stage).toBe('ORDERED');
        const paid = advanceLinkedOrderStage(advanceLinkedOrderStage(advanceLinkedOrderStage(b2b.tracker, 'DELIVERED'), 'BILLED', 'INV-900'), 'PAID');
        expect(paid.stage).toBe('PAID');
        expect(paid.billedInvoiceNumber).toBe('INV-900');
      }
    }
  });

  it('renders all 5 Phase 56 panels at 375/390/768px in Devanagari Hinglish, enforces all 5 module gates & checks firestore.rules', () => {
    const owner = makeOwner();
    const outlets = makeOutlets();
    const products = makeProducts();
    const batches: InventoryBatch[] = [
      { id: 'b1', skuId: products[0].id, warehouseId: outlets[1].id, batchNumber: 'B1', mfgDate: '2026-12-01', expiryDate: '2027-06-01', qtyAvailable: 12, mrp: 50, purchasePrice: 30, sellingPrice: 45 }
    ];

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <RetailDayClosePanel user={owner} lang="hinglish" companySettings={DEFAULT_DEMO_COMPANY_SETTINGS} outletId={outlets[1].id} onNotify={() => {}} />
            <RetailBankReconPanel user={owner} lang="hinglish" onNotify={() => {}} />
            <RetailReportsPanel user={owner} lang="hinglish" companyName="HSR Shop" outlets={outlets} products={products} batches={batches} onNotify={() => {}} />
            <RetailMultiOutletPanel user={owner} lang="hinglish" outlets={outlets} products={products} batches={batches} onNotify={() => {}} />
            <RetailDistributorLinkPanel user={owner} lang="hinglish" companyName="HSR Shop" currentTenantOrg={null} outlets={outlets} products={products} batches={batches} onNotify={() => {}} />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="retail-day-close-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-bank-recon-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-reports-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-multi-outlet-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-distributor-link-panel"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    const orgBase: TenantOrganisation = {
      tenantId: 't-gate-56', companyName: 'Gated Shop 56', gstin: '', stateCode: '29', ownerEmail: 'g56@shop.in',
      planId: 'STARTER', status: 'ACTIVE', activeUsersCount: 1, warehousesCount: 1, monthlyInvoicesCount: 0,
      createdAt: '2026-12-01', customerType: 'RETAILER',
      featureOverrides: {
        PRODUCT_RETAILFLOW: true,
        RETAIL_CORE_BILLING: true,
        RETAIL_DAY_CLOSE: false,
        RETAIL_BANK_RECON: false,
        RETAIL_REPORTS: false,
        RETAIL_MULTI_OUTLET: false,
        RETAIL_DISTRIBUTOR_LINK: false
      }
    };
    const gatedOrg = { ...orgBase, entitlements: computeEntitlementsFromLegacyTenant(orgBase, undefined, '2026-12-20') };
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Gated Shop 56"
          currentTenantOrg={gatedOrg}
          user={owner}
          products={products}
          batches={batches}
          branches={outlets}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
        />
      );
    });
    for (const [tabKey, flagKey, panelId] of [
      ['DAY_CLOSE', 'RETAIL_DAY_CLOSE', 'retail-day-close-panel'],
      ['BANK_RECON', 'RETAIL_BANK_RECON', 'retail-bank-recon-panel'],
      ['REPORTS', 'RETAIL_REPORTS', 'retail-reports-panel'],
      ['MULTI_OUTLET', 'RETAIL_MULTI_OUTLET', 'retail-multi-outlet-panel'],
      ['DIST_LINK', 'RETAIL_DISTRIBUTOR_LINK', 'retail-distributor-link-panel']
    ] as const) {
      act(() => {
        (container.querySelector(`[data-testid="retailflow-tab-${tabKey}"]`) as HTMLButtonElement).click();
      });
      expect(container.querySelector(`[data-testid="locked-module-gate-${flagKey}"]`)).not.toBeNull();
      expect(container.querySelector(`[data-testid="${panelId}"]`)).toBeNull();
    }

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /retail_outlet_transfers/{transferId}');
    expect(rulesSrc).toContain('match /retail_outlet_prices/{overrideId}');
    expect(rulesSrc).toContain("'POS_SALES'");
    expect(rulesSrc).toContain("'POS_CUSTOMER_CREDIT'");
  });
});
