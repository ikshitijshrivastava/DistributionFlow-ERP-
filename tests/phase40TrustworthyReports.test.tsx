import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { computeWorkingDayPace } from '../src/lib/istDate';
import { formatINR } from '../src/lib/indianFormat';
import { computeReport, DEFAULT_REPORT_FILTERS, REPORT_CATALOG } from '../src/lib/reports/reportsEngine';
import {
  createBlankCustomReport,
  executeCustomReport
} from '../src/lib/reports/customReportEngine';
import { CustomReportDataSource } from '../src/lib/reports/customReportTypes';
import { ReportDataset, ReportFilters } from '../src/lib/reports/reportTypes';
import {
  DataHealthFixAction,
  DataHealthInput,
  runDataHealthCheck
} from '../src/lib/dataHealthEngine';
import { DataHealthCheckPanel } from '../src/components/DataHealthCheckPanel';
import { ReportsHubPanel } from '../src/components/reports/ReportsHubPanel';
import { CompanySettingsPanel } from '../src/components/CompanySettingsPanel';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { CompanySettings, UserProfile } from '../src/types/domain';

function makeOwnerUser(): UserProfile {
  return {
    uid: 'owner-p40',
    email: 'owner@p40.in',
    displayName: 'Rajesh Owner',
    role: 'distributor_owner',
    tenantId: 'tenant-p40',
    branchIds: ['br-1'],
    territoryIds: ['*'],
    active: true
  };
}

function makeRepUser(): UserProfile {
  return {
    uid: 'fos-1',
    email: 'ravi@p40.in',
    displayName: 'Ravi Kumar',
    role: 'sales_rep',
    tenantId: 'tenant-p40',
    branchIds: ['br-1'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

/**
 * Deterministic, hand-calculated sample dataset anchored to reference date 2026-12-19 (IST).
 * Every single figure below is computed by hand and asserted against all 31 default reports!
 */
function buildHandCalculatedDataset(): ReportDataset {
  const owner = makeOwnerUser();
  const fos1 = makeRepUser();
  const companySettings: CompanySettings = {
    ...DEFAULT_DEMO_COMPANY_SETTINGS,
    legalName: 'HandCalc Traders',
    stateCode: '29',
    holidays: ['2026-12-10', '2026-12-25'] // 2 weekday holidays in Dec 2026 (27 - 2 = 25 working days)
  };

  return {
    companySettings,
    user: owner,
    teamMembers: [owner, fos1],
    principals: [
      {
        id: 'pr-1',
        name: 'Bharat FMCG Ltd',
        gstin: '29AABCB1234R1Z5',
        stateCode: '29',
        contactName: 'Suresh',
        phone: '9845000001',
        paymentTermsDays: 21,
        active: true
      }
    ],
    retailers: [
      {
        id: 'ret-1',
        name: 'Ganesh Kirana',
        phone: '9845011111',
        address: 'Indiranagar',
        city: 'Bengaluru',
        stateCode: '29',
        territory: 'BLR-East',
        segment: 'A_KEY',
        outletClass: 'A',
        channel: 'KIRANA',
        creditLimit: 10000,
        outstandingBalance: 9500, // 95% credit limit utilisation -> Red (>90%)
        lastVisitDate: '2026-12-19',
        lastOrderDate: '2026-12-19',
        active: true
      },
      {
        id: 'ret-2',
        name: 'Lakshmi Supermart',
        phone: '9845022222',
        address: 'Whitefield',
        city: 'Bengaluru',
        stateCode: '29',
        territory: 'BLR-East',
        segment: 'B_REGULAR',
        outletClass: 'B',
        channel: 'SUPERMARKET',
        creditLimit: 20000,
        outstandingBalance: 4000, // 20% credit limit utilisation -> Green
        lastVisitDate: '2026-10-01',
        lastOrderDate: '2026-10-01', // 79 days lapsed as of 2026-12-19 -> 61-90d bucket!
        active: true
      }
    ],
    products: [
      {
        id: 'sku-1',
        skuCode: 'SOAP-01',
        barcode: '89010001',
        name: 'Glow Soap 100g',
        brand: 'Glow',
        category: 'Personal Care',
        hsnCode: '3401',
        gstRate: 18,
        cessRate: 0,
        uom: 'PCS',
        mrp: 120,
        purchasePrice: 80,
        sellingPrice: 100,
        reorderLevel: 30,
        rackLocation: 'Rack A1',
        principalId: 'pr-1',
        active: true
      },
      {
        id: 'sku-2',
        skuCode: 'OIL-01',
        barcode: '89010002',
        name: 'Pure Oil 1L',
        brand: 'Pure',
        category: 'Edible Oil',
        hsnCode: '1512',
        gstRate: 5,
        cessRate: 0,
        uom: 'PCS',
        mrp: 200,
        purchasePrice: 150,
        sellingPrice: 180,
        reorderLevel: 20,
        rackLocation: 'Rack B2',
        principalId: 'pr-1',
        active: true
      }
    ],
    batches: [
      {
        id: 'bat-1',
        skuId: 'sku-1',
        warehouseId: 'br-1',
        batchNumber: 'B-SOAP-1',
        mfgDate: '2026-06-01',
        expiryDate: '2027-01-10', // 22 days from 2026-12-19 -> <1m bucket! val = 100 * 80 = 8,000
        qtyAvailable: 100,
        mrp: 120,
        purchasePrice: 80,
        sellingPrice: 100
      },
      {
        id: 'bat-2',
        skuId: 'sku-2',
        warehouseId: 'br-1',
        batchNumber: 'B-OIL-1',
        mfgDate: '2026-06-01',
        expiryDate: '2027-09-01', // >180d -> 6+m safe bucket! val = 0 * 150 = 0 (zero stock SKU!)
        qtyAvailable: 0,
        mrp: 200,
        purchasePrice: 150,
        sellingPrice: 180
      }
    ],
    schemes: [
      {
        id: 'sch-1',
        name: 'Soap 10% Promo',
        skuId: 'sku-1',
        type: 'SLAB_DISCOUNT',
        minQty: 10,
        discountPercent: 10,
        active: true
      }
    ],
    purchaseOrders: [
      {
        id: 'po-1',
        poNumber: 'PO/26-27/001',
        principalId: 'pr-1',
        warehouseId: 'br-1',
        orderDate: '2026-12-10',
        status: 'ORDERED', // 1 Pending GRN PO
        lines: [{ skuId: 'sku-1', qtyOrdered: 100, purchasePrice: 80, gstRate: 18 }],
        totalAmount: 9440
      }
    ],
    purchaseInvoices: [
      {
        id: 'pinv-1',
        supplierInvoiceNo: 'SUP/001',
        poId: 'po-1',
        poNumber: 'PO/26-27/001',
        principalId: 'pr-1',
        principalName: 'Bharat FMCG Ltd',
        supplyType: 'INTRA_STATE',
        invoiceDate: '2026-12-05',
        dueDate: '2026-12-26',
        taxableValue: 10000,
        cgstAmount: 900,
        sgstAmount: 900,
        igstAmount: 0,
        grandTotal: 11800,
        amountPaid: 1800,
        balanceDue: 10000, // Payable to pr-1 = 10,000; Purchase ITC = 1,800
        status: 'PARTIAL'
      }
    ],
    salesOrders: [],
    invoices: [
      {
        id: 'inv-1',
        invoiceNumber: 'HC/26-27/001',
        salesOrderId: 'so-hc-1',
        retailerId: 'ret-1',
        retailerName: 'Ganesh Kirana',
        sellerName: 'HandCalc Traders',
        sellerGstin: '29AABCU9603R1ZM',
        sellerStateCode: '29',
        buyerStateCode: '29',
        supplyType: 'INTRA_STATE',
        invoiceDate: '2026-12-19', // age 0d -> 0-30d bucket; dueDate 2026-12-19 -> Due Today!
        dueDate: '2026-12-19',
        lines: [
          {
            skuId: 'sku-1',
            skuName: 'Glow Soap 100g',
            hsnCode: '3401',
            qty: 60, // >= 50 -> FAST mover!
            freeQty: 0,
            unitPrice: 100,
            discountPercent: 10,
            discountAmount: 600, // gross = 6000, disc = 600 (10%)
            taxableValue: 5400,
            gstRate: 18,
            cessRate: 0,
            cgstAmount: 486,
            sgstAmount: 486,
            igstAmount: 0,
            cessAmount: 0,
            lineTotal: 6372
          }
        ],
        totalTaxableValue: 5400,
        totalCgst: 486,
        totalSgst: 486,
        totalIgst: 0,
        totalCess: 0,
        roundOff: 0,
        grandTotal: 6372,
        amountPaid: 1372,
        balanceDue: 5000,
        status: 'PARTIAL',
        salespersonUid: 'fos-1'
      },
      {
        id: 'inv-2',
        invoiceNumber: 'HC/26-27/002',
        salesOrderId: 'so-hc-2',
        retailerId: 'ret-2',
        retailerName: 'Lakshmi Supermart',
        sellerName: 'HandCalc Traders',
        sellerGstin: '29AABCU9603R1ZM',
        sellerStateCode: '29',
        buyerStateCode: '29',
        supplyType: 'INTRA_STATE',
        invoiceDate: '2026-10-01', // age 79d -> 61+d bucket; dueDate 2026-10-16 -> Overdue!
        dueDate: '2026-10-16',
        lines: [
          {
            skuId: 'sku-1',
            skuName: 'Glow Soap 100g',
            hsnCode: '3401',
            qty: 40,
            freeQty: 0,
            unitPrice: 100,
            discountPercent: 0,
            discountAmount: 0,
            taxableValue: 4000,
            gstRate: 18,
            cessRate: 0,
            cgstAmount: 360,
            sgstAmount: 360,
            igstAmount: 0,
            cessAmount: 0,
            lineTotal: 4720
          }
        ],
        totalTaxableValue: 4000,
        totalCgst: 360,
        totalSgst: 360,
        totalIgst: 0,
        totalCess: 0,
        roundOff: 0,
        grandTotal: 4720,
        amountPaid: 720,
        balanceDue: 4000,
        status: 'PARTIAL',
        salespersonUid: 'fos-1'
      }
    ],
    creditNotes: [],
    payments: [
      {
        id: 'pay-1',
        receiptNumber: 'RCP/26-27/001',
        retailerId: 'ret-1',
        amount: 2500,
        mode: 'UPI',
        referenceNo: 'UPI-101',
        date: '2026-12-19',
        collectedBy: 'Ravi Kumar',
        collectedByUid: 'fos-1',
        reconciliationStatus: 'RECONCILED',
        allocatedInvoiceIds: ['inv-1']
      },
      {
        id: 'pay-2',
        receiptNumber: 'RCP/26-27/002',
        retailerId: 'ret-2',
        amount: 1500,
        mode: 'CHEQUE',
        chequeStatus: 'POST_DATED',
        chequeDate: '2026-12-22', // Due This Week!
        chequeBankName: 'SBI',
        referenceNo: 'CHQ-9001',
        date: '2026-12-19',
        collectedBy: 'Ravi Kumar',
        collectedByUid: 'fos-1',
        reconciliationStatus: 'PENDING_RECONCILIATION',
        allocatedInvoiceIds: ['inv-2']
      }
    ],
    beats: [
      {
        id: 'beat-1',
        name: 'East Beat',
        dayOfWeek: 'SAT',
        retailerIds: ['ret-1', 'ret-2'],
        assignedFosUid: 'fos-1',
        assignedFosName: 'Ravi Kumar',
        active: true,
        createdAt: '2026-12-01T09:00:00+05:30'
      }
    ],
    attendance: [
      {
        id: 'att-1',
        salespersonUid: 'fos-1',
        salespersonName: 'Ravi Kumar',
        date: '2026-12-19',
        status: 'PRESENT',
        dayStartTime: '09:00',
        dayEndTime: '17:00', // exactly 8.0 hours!
        updatedAt: '2026-12-19T17:00:00+05:30'
      },
      {
        id: 'att-2',
        salespersonUid: 'fos-1',
        salespersonName: 'Ravi Kumar',
        date: '2026-12-18',
        status: 'LEAVE',
        leaveReason: 'Personal',
        updatedAt: '2026-12-18T09:00:00+05:30'
      }
    ],
    visits: [
      {
        id: 'vis-1',
        retailerId: 'ret-1',
        retailerName: 'Ganesh Kirana',
        territory: 'BLR-East',
        salespersonUid: 'fos-1',
        salespersonName: 'Ravi Kumar',
        beatId: 'beat-1',
        beatName: 'East Beat',
        date: '2026-12-19',
        status: 'ORDER_BOOKED',
        outcome: 'ORDER_TAKEN',
        orderAmount: 6372,
        linesCount: 4,
        gpsConsent: true
      },
      {
        id: 'vis-2',
        retailerId: 'ret-2',
        retailerName: 'Lakshmi Supermart',
        territory: 'BLR-East',
        salespersonUid: 'fos-1',
        salespersonName: 'Ravi Kumar',
        beatId: 'beat-1',
        beatName: 'East Beat',
        date: '2026-12-19',
        status: 'CHECKED_IN',
        outcome: 'NO_ORDER',
        noOrderReason: 'STOCK_AVAILABLE',
        gpsConsent: true
      }
    ],
    targets: [
      {
        id: 'tgt-1',
        salespersonUid: 'fos-1',
        salespersonName: 'Ravi Kumar',
        month: '2026-12',
        targetAmount: 100000,
        achievedAmount: 100000, // 100% -> ACCELERATOR (1.5x of 2% = ₹3,000!)
        baseIncentivePercent: 2,
        collectionTargetAmount: 80000,
        collectionAchievedAmount: 60000, // 75% efficiency
        newRetailersTarget: 8,
        newRetailersAchieved: 4,
        linesPerCallTarget: 5,
        linesPerCallAchieved: 4
      }
    ],
    deliveries: [
      {
        id: 'del-1',
        invoiceId: 'inv-1',
        invoiceNumber: 'HC/26-27/001',
        retailerId: 'ret-1',
        retailerName: 'Ganesh Kirana',
        routeName: 'East Route',
        assignedUid: 'del-u1',
        assignedTo: 'Manoj Driver',
        updatedAt: '2026-12-19T12:00:00+05:30',
        invoiceAmount: 6372,
        cashCollected: 1372,
        status: 'DELIVERED'
      },
      {
        id: 'del-2',
        invoiceId: 'inv-2',
        invoiceNumber: 'HC/26-27/002',
        retailerId: 'ret-2',
        retailerName: 'Lakshmi Supermart',
        routeName: 'East Route',
        assignedUid: 'del-u1',
        assignedTo: 'Manoj Driver',
        updatedAt: '2026-12-19T15:00:00+05:30',
        invoiceAmount: 4720,
        cashCollected: 0,
        status: 'PARTIAL'
      }
    ],
    claims: [
      {
        id: 'clm-1',
        claimNumber: 'CLM/26-27/001',
        principalId: 'pr-1',
        tenantId: 'tenant-p40',
        distributorName: 'HandCalc Traders',
        type: 'SCHEME_REIMBURSEMENT',
        schemeReference: 'sch-1',
        amount: 3000,
        date: '2026-12-09',
        submittedDate: '2026-12-09', // 10 days old on 2026-12-19
        status: 'SUBMITTED'
      },
      {
        id: 'clm-2',
        claimNumber: 'CLM/26-27/002',
        principalId: 'pr-1',
        tenantId: 'tenant-p40',
        distributorName: 'HandCalc Traders',
        type: 'SCHEME_REIMBURSEMENT',
        schemeReference: 'sch-1',
        amount: 2000,
        settledAmount: 1800,
        date: '2026-12-01',
        submittedDate: '2026-12-01',
        expectedDate: '2026-12-11', // 10 days cycle
        status: 'SETTLED'
      },
      {
        id: 'clm-3',
        claimNumber: 'CLM/26-27/003',
        principalId: 'pr-1',
        tenantId: 'tenant-p40',
        distributorName: 'HandCalc Traders',
        type: 'DAMAGE_CLAIM',
        amount: 500,
        date: '2026-12-05',
        submittedDate: '2026-12-05',
        status: 'REJECTED',
        rejectionReason: 'Missing photo'
      }
    ],
    exceptions: [
      {
        id: 'exc-1',
        type: 'BELOW_COST_RATE',
        title: 'Below-Cost Rate Sale',
        problemSummary: 'Sold below cost on VIP clearance',
        entityType: 'invoice',
        entityId: 'inv-1',
        entityReference: 'HC/26-27/001',
        date: '2026-12-19',
        reason: 'Clearance offer for VIP',
        requestedBy: 'Ravi Kumar',
        requestedByUid: 'fos-1',
        requestedByRole: 'sales_rep',
        status: 'PENDING_APPROVAL',
        resolved: false,
        amountINR: 600,
        createdAt: '2026-12-19T10:00:00+05:30'
      }
    ],
    dayCloses: [
      {
        id: 'dc-1',
        date: '2026-12-19',
        systemCashINR: 2000,
        cashInHandINR: 1950,
        cashVarianceINR: -50,
        upiTotalINR: 2500,
        bankChequeTotalINR: 1500,
        creditGivenINR: 5000,
        totalSalesINR: 6372,
        invoiceCount: 1,
        pendingExceptionsCount: 1,
        locked: true,
        lockedBy: 'Rajesh Owner',
        lockedByUid: 'owner-p40',
        lockedAt: '2026-12-19T20:00:00+05:30',
        ownerNote: '₹50 petty cash shortage noted'
      }
    ],
    stockMovements: [
      {
        id: 'mv-1',
        skuId: 'sku-1',
        batchId: 'bat-1',
        warehouseId: 'br-1',
        type: 'PURCHASE_IN',
        quantityDelta: 160,
        reason: 'GRN',
        createdBy: 'Rajesh Owner',
        createdAt: '2026-12-01T09:00:00+05:30'
      },
      {
        id: 'mv-2',
        skuId: 'sku-1',
        batchId: 'bat-1',
        warehouseId: 'br-1',
        type: 'SALES_OUT',
        quantityDelta: -60,
        reason: 'Invoice',
        createdBy: 'Rajesh Owner',
        createdAt: '2026-12-19T11:00:00+05:30'
      }
    ],
    stockAdjustments: [
      {
        id: 'sadj-1',
        warehouseId: 'br-1',
        requestedByUid: 'owner-p40',
        requestedByName: 'Rajesh Owner',
        requestedAt: '2026-12-19T14:00:00+05:30',
        note: 'Weekly rack A1 physical count',
        status: 'APPROVED',
        variances: [
          {
            skuId: 'sku-1',
            skuCode: 'SOAP-01',
            skuName: 'Glow Soap 100g',
            warehouseId: 'br-1',
            batchId: 'bat-1',
            batchNumber: 'B-SOAP-1',
            systemQty: 100,
            physicalQty: 98,
            varianceQty: -2,
            unitCost: 80,
            varianceValueINR: -160
          }
        ],
        netVarianceUnits: -2,
        netVarianceValueINR: -160
      }
    ]
  };
}

function buildEmptyDataset(): ReportDataset {
  const ds = buildHandCalculatedDataset();
  return {
    ...ds,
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

const FIXED_FILTERS: ReportFilters = {
  ...DEFAULT_REPORT_FILTERS,
  referenceDate: '2026-12-19'
};

describe('Phase 40A: Hand-Calculated Unit Verification for ALL 31 Default Reports', () => {
  const ds = buildHandCalculatedDataset();

  it('#1 fos_daily_scorecard matches hand-calculated stops (2), visits (2), 100% coverage & 1 order', () => {
    const r = computeReport('fos_daily_scorecard', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('2');
    expect(r.summaryCards[1].value).toBe('2');
    expect(r.summaryCards[2].value).toBe('100%');
    expect(r.summaryCards[3].value).toBe('1');
    expect(r.dataCovered?.recordsUsed).toBe(2);
  });

  it('#2 beat_adherence matches 1 active beat, 100% adherence & 0 missed outlets', () => {
    const r = computeReport('beat_adherence', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('100%');
    expect(r.summaryCards[2].value).toBe('0');
  });

  it('#3 target_vs_achievement uses real working-day pace (Dec 2026: 25 working days excl. 4 Sun + 2 holidays; 16 elapsed = 64%)', () => {
    // Dec 2026 has 31 days; Sundays are Dec 6, 13, 20, 27 (4 Sundays); Holidays are Dec 10 & Dec 25 (2 non-Sundays) => 25 working days.
    // Up to Dec 19 (Sat): 19 days - 2 Sundays (6, 13) - 1 holiday (10) = 16 working days elapsed => 16 / 25 = 64%!
    const r = computeReport('target_vs_achievement', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(100000));
    expect(r.summaryCards[1].value).toBe('64%');
    expect(r.summaryCards[2].value).toBe(formatINR(60000));
    expect(r.summaryCards[3].value).toBe(formatINR(0));
    expect(r.howCalculated).toContain('16 ÷ 25');
    expect(r.howCalculated).toContain('4 Sundays');
    expect(r.howCalculated).toContain('2 Owner-listed holiday');
    expect(r.howCalculated).not.toContain('25% / 50% / 75% / 100%');
  });

  it('#4 strike_rate_no_order matches 50% strike rate (1 order / 2 calls) & 1 no-order call', () => {
    const r = computeReport('strike_rate_no_order', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('50%');
    expect(r.summaryCards[1].value).toBe('2');
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#5 call_productivity_trend matches 75% avg productive (100% Oct W1 + 50% Dec W3) & 2.5 avg lines/call across 2 weeks', () => {
    const r = computeReport('call_productivity_trend', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('75%');
    expect(r.summaryCards[1].value).toBe('2.5');
    expect(r.summaryCards[2].value).toBe('2');
  });

  it('#6 new_retailer_adds matches 4 adds, 100% 1st-order conversion & 2 active retailers', () => {
    const r = computeReport('new_retailer_adds', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('4');
    expect(r.summaryCards[1].value).toBe('100%');
    expect(r.summaryCards[2].value).toBe('2');
  });

  it('#7 fos_incentive_statement matches ₹3,000 incentive (100% => 1.5x accelerator on 2% of ₹1,00,000)', () => {
    const r = computeReport('fos_incentive_statement', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(3000));
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#8 attendance_market_time matches 1 present day, 1 leave day & 8h avg market time', () => {
    const r = computeReport('attendance_market_time', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe('8h');
  });

  it('#9 outlet_sales_drop matches 2 billed outlets & ₹11,092 total sales (6372 + 4720)', () => {
    const r = computeReport('outlet_sales_drop', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('2');
    expect(r.summaryCards[1].value).toBe(formatINR(11092));
    expect(r.summaryCards[2].value).toBe('1'); // Lakshmi Supermart dropped 100% (recent 0 vs earlier 4720)
  });

  it('#10 lapsed_retailers matches 1 lapsed (Lakshmi 79d) & 1 active (<30d)', () => {
    const r = computeReport('lapsed_retailers', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe(formatINR(4720));
  });

  it('#11 product_brand_movers matches 1 fast mover (Glow Soap 100 pcs) & 1 zero-sale SKU (Pure Oil)', () => {
    const r = computeReport('product_brand_movers', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('0');
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#12 scheme_sales_benefit matches 1 active scheme, ₹11,092 scheme sales & ₹1,000 benefit (600 + 10% of 4000)', () => {
    const r = computeReport('scheme_sales_benefit', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe(formatINR(11092));
    expect(r.summaryCards[2].value).toBe(formatINR(1000));
  });

  it('#13 discount_below_cost matches 6% blended discount (600 / 10000), ₹600 discount & 1 below-cost alert', () => {
    const r = computeReport('discount_below_cost', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('6%');
    expect(r.summaryCards[1].value).toBe(formatINR(600));
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#14 pending_claim_settlement matches ₹3,000 pending (clm-1 submitted, 10d old) & 1 principal', () => {
    const r = computeReport('pending_claim_settlement', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(3000));
    expect(r.summaryCards[1].value).toBe('CLM/26-27/001 (10d)');
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#15 claim_cycle_rejections matches 10d avg cycle, 1 rejected claim & 3 total claims', () => {
    const r = computeReport('claim_cycle_rejections', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('10d');
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe('3');
  });

  it('#16 scheme_accrual_vs_settled matches ₹1,000 accrued, ₹5,000 claimed (3000+2000) & ₹1,800 settled', () => {
    const r = computeReport('scheme_accrual_vs_settled', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(1000));
    expect(r.summaryCards[1].value).toBe(formatINR(5000));
    expect(r.summaryCards[2].value).toBe(formatINR(1800));
  });

  it('#17 principal_net_position matches ₹10,000 payable, ₹3,000 claims receivable & ₹7,000 net payable', () => {
    const r = computeReport('principal_net_position', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(10000));
    expect(r.summaryCards[1].value).toBe(formatINR(3000));
    expect(r.summaryCards[2].value).toBe(formatINR(7000));
  });

  it('#18 outstanding_ageing matches ₹9,000 total (₹5,000 in 0-30d, ₹0 in 31-60d, ₹4,000 in 61+d)', () => {
    const r = computeReport('outstanding_ageing', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(9000));
    expect(r.summaryCards[1].value).toBe(formatINR(5000));
    expect(r.summaryCards[2].value).toBe(formatINR(0));
    expect(r.summaryCards[3].value).toBe(formatINR(4000));
  });

  it('#19 overdue_followup matches ₹4,000 overdue (inv-2), ₹5,000 due today (inv-1) & ₹0 due this week', () => {
    const r = computeReport('overdue_followup', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(4000));
    expect(r.summaryCards[1].value).toBe(formatINR(5000));
    expect(r.summaryCards[2].value).toBe(formatINR(0));
  });

  it('#20 cheque_register_report matches ₹1,500 PDC cheque & ₹0 deposited/cleared/bounced', () => {
    const r = computeReport('cheque_register_report', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(1500));
    expect(r.summaryCards[1].value).toBe(formatINR(0));
    expect(r.summaryCards[2].value).toBe(formatINR(0));
    expect(r.summaryCards[3].value).toBe(formatINR(0));
  });

  it('#21 credit_limit_utilisation matches 1 red (>90%: Ganesh 95%), 0 watch & 2 monitored parties', () => {
    const r = computeReport('credit_limit_utilisation', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('0');
    expect(r.summaryCards[2].value).toBe('2');
  });

  it('#22 collection_efficiency_fos matches ₹60,000 collected, ₹80,000 target & 75% efficiency', () => {
    const r = computeReport('collection_efficiency_fos', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(60000));
    expect(r.summaryCards[1].value).toBe(formatINR(80000));
    expect(r.summaryCards[2].value).toBe('75%');
  });

  it('#23 stock_days_of_cover matches 1 zero/neg SKU (Pure Oil), 0 other below reorder & 2 total SKUs', () => {
    const r = computeReport('stock_days_of_cover', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('0');
    expect(r.summaryCards[2].value).toBe('2');
  });

  it('#24 expiry_near_expiry matches ₹8,000 in <1m critical bucket (100 * ₹80, 22d left)', () => {
    const r = computeReport('expiry_near_expiry', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(8000));
    expect(r.summaryCards[1].value).toBe(formatINR(0));
    expect(r.summaryCards[2].value).toBe(formatINR(0));
    expect(r.summaryCards[3].value).toBe(formatINR(0));
  });

  it('#25 fill_rate_delivery matches 75% fill rate ((1 delivered + 0.5 × 1 partial) / 2 total) & 1 partial/issue', () => {
    const r = computeReport('fill_rate_delivery', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('75%');
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#26 purchase_vs_sales matches ₹11,092 sales, ₹11,800 purchases & 1 pending GRN PO', () => {
    const r = computeReport('purchase_vs_sales', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(11092));
    expect(r.summaryCards[1].value).toBe(formatINR(11800));
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#27 stock_count_variance matches -₹160 net variance, 1 rack audited & 1 variance line', () => {
    const r = computeReport('stock_count_variance', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(`-${formatINR(160)}`);
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe('1');
  });

  it('#28 owner_morning_brief matches latest-day sales ₹6,372, latest-day collection ₹4,000, top FOS & ₹3,000 claims due', () => {
    const r = computeReport('owner_morning_brief', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(6372));
    expect(r.summaryCards[1].value).toBe(formatINR(4000));
    expect(r.summaryCards[2].value).toBe('Ravi Kumar');
    expect(r.summaryCards[3].value).toBe(formatINR(3000));
  });

  it('#29 exceptions_summary matches 1 total exception, 1 unresolved & ₹600 flagged', () => {
    const r = computeReport('exceptions_summary', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe('1');
    expect(r.summaryCards[2].value).toBe(formatINR(600));
  });

  it('#30 day_close_cash_variance matches 1 locked day, -₹50 cash variance & 0 exact-match days', () => {
    const r = computeReport('day_close_cash_variance', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe('1');
    expect(r.summaryCards[1].value).toBe(`-${formatINR(50)}`);
    expect(r.summaryCards[2].value).toBe('0');
  });

  it('#31 gst_monthly_summary matches ₹1,692 output GST (972 + 720), ₹1,800 ITC & ₹0 net payable', () => {
    const r = computeReport('gst_monthly_summary', ds, FIXED_FILTERS, 'en');
    expect(r.summaryCards[0].value).toBe(formatINR(1692));
    expect(r.summaryCards[1].value).toBe(formatINR(1800));
    expect(r.summaryCards[2].value).toBe(formatINR(0));
  });
});

describe('Phase 40B: Custom Report Totals Parity, Working-Day Pace, Data Health Check, Rounding, Zero/Empty/One-Row Edge Cases & UI', () => {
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

  it('verifies custom report totals equal underlying dataset totals across ALL 8 data sources', () => {
    const ds = buildHandCalculatedDataset();
    const expectedBySource: Partial<Record<CustomReportDataSource, { metricField: string; expectedSum: number; expectedRows: number }>> = {
      SALES: { metricField: 'grandTotal', expectedSum: 11092, expectedRows: 2 },
      COLLECTIONS: { metricField: 'amount', expectedSum: 4000, expectedRows: 2 },
      VISITS: { metricField: 'orderAmount', expectedSum: 6372, expectedRows: 2 },
      CLAIMS: { metricField: 'amount', expectedSum: 5500, expectedRows: 3 },
      STOCK: { metricField: 'qtyAvailable', expectedSum: 100, expectedRows: 2 },
      PURCHASES: { metricField: 'grandTotal', expectedSum: 11800, expectedRows: 1 },
      RETAILERS: { metricField: 'outstandingBalance', expectedSum: 13500, expectedRows: 2 },
      EXCEPTIONS: { metricField: 'amountINR', expectedSum: 600, expectedRows: 1 }
    };

    (Object.keys(expectedBySource) as CustomReportDataSource[]).forEach((src) => {
      const spec = expectedBySource[src];
      if (!spec) return;
      const def = {
        ...createBlankCustomReport(ds.user, src),
        metricField: spec.metricField,
        aggregate: 'SUM' as const
      };
      const exec = executeCustomReport(def, ds, 'en');
      expect(exec.rowsScanned).toBe(spec.expectedRows);
      const sumFromRows = Math.round(exec.rows.reduce((s, r) => s + r.sortValue, 0) * 100) / 100;
      expect(sumFromRows).toBe(spec.expectedSum);
      expect(exec.asComputedReport.dataCovered?.recordsUsed).toBe(spec.expectedRows);
      expect(exec.asComputedReport.dataCovered?.summaryLine).toContain('Data covered:');
    });
  });

  it('calculates working-day pace accurately excluding Sundays & Owner holidays (including holiday falling on Sunday not double-counted)', () => {
    // Dec 2026: 31 days, 4 Sundays (6, 13, 20, 27).
    // Passing Dec 6 (Sunday!) + Dec 25 (Fri) -> only 1 non-Sunday holiday excluded => 31 - 4 - 1 = 26 working days.
    const pace = computeWorkingDayPace('2026-12-19', ['2026-12-06', '2026-12-25'], '2026-12');
    expect(pace.sundaysCount).toBe(4);
    expect(pace.holidaysExcludedCount).toBe(1);
    expect(pace.totalWorkingDays).toBe(26);
    expect(pace.workingDaysElapsed).toBe(17); // 19 - 2 Sundays (6, 13)
    expect(pace.workingDaysRemaining).toBe(9);
    expect(pace.expectedPacePct).toBe(65.38); // 17 / 26 * 100 = 65.3846 -> 65.38
  });

  it('runs all 5 Owner Data Health Checks, detects every mismatch, explains it, applies fixes, and blocks non-owners', async () => {
    const base = buildHandCalculatedDataset();
    // 1. Clean reconciled dataset (align ret-1 outstanding to 5000 = inv-1 balanceDue)
    const cleanInput: DataHealthInput = {
      retailers: base.retailers.map((r) => (r.id === 'ret-1' ? { ...r, outstandingBalance: 5000 } : r)),
      invoices: base.invoices,
      creditNotes: [],
      payments: base.payments,
      batches: base.batches,
      stockMovements: base.stockMovements,
      claims: base.claims
    };
    const cleanReport = runDataHealthCheck(cleanInput, 'en');
    expect(cleanReport.passedChecks).toBe(5);
    expect(cleanReport.totalMismatches).toBe(0);
    expect(cleanReport.healthScorePct).toBe(100);

    // 2. Deliberately corrupt ALL 5 reconciliation domains!
    const brokenInput: DataHealthInput = {
      retailers: base.retailers, // ret-1 shows 9500 instead of 5000! (Check 1)
      batches: base.batches.map((b) => (b.id === 'bat-1' ? { ...b, qtyAvailable: 125 } : b)), // movements sum 100, batch shows 125! (Check 2)
      stockMovements: base.stockMovements,
      invoices: [
        { ...base.invoices[0], balanceDue: 4800, status: 'PARTIAL' }, // 6372 - 1372 = 5000, not 4800! (Check 3)
        { ...base.invoices[1], grandTotal: 5000, balanceDue: 4280 } // GST lines sum 4720, header says 5000! (Check 5)
      ],
      creditNotes: [],
      payments: base.payments,
      claims: base.claims.map((c) => (c.id === 'clm-1' ? { ...c, settledAmount: 900 } : c)) // SUBMITTED claim carrying settledAmount! (Check 4)
    };

    const brokenReport = runDataHealthCheck(brokenInput, 'hinglish');
    expect(brokenReport.passedChecks).toBe(0);
    expect(brokenReport.totalMismatches).toBeGreaterThanOrEqual(5);
    expect(brokenReport.checks.every((c) => c.status === 'WARN')).toBe(true);

    // Verify UI rendering in Devanagari Hinglish (zero Roman Hindi), Explain toggle & Fix callback!
    const appliedFixes: DataHealthFixAction[] = [];
    act(() => {
      root.render(
        <DataHealthCheckPanel
          user={base.user}
          lang="hinglish"
          data={brokenInput}
          onApplyFix={(actFix) => { appliedFixes.push(actFix); }}
          onBack={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="data-health-check-panel"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    const firstMismatch = brokenReport.mismatches[0];
    act(() => {
      (container.querySelector(`[data-testid="health-explain-btn-${firstMismatch.id}"]`) as HTMLButtonElement).click();
    });
    expect(container.querySelector(`[data-testid="health-explain-box-${firstMismatch.id}"]`)).not.toBeNull();

    await act(async () => {
      (container.querySelector(`[data-testid="health-fix-btn-${firstMismatch.id}"]`) as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(appliedFixes.length).toBe(1);

    // Non-owner (sales_rep) is denied access to Data Health Check!
    act(() => {
      root.render(
        <DataHealthCheckPanel
          user={makeRepUser()}
          lang="en"
          data={cleanInput}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="data-health-access-denied"]')).not.toBeNull();
  });

  it('handles rounding precision, zero-data, empty date-range periods & one-row datasets across ALL 31 reports without NaN/Infinity', () => {
    const emptyDs = buildEmptyDataset();
    for (const item of REPORT_CATALOG) {
      const r = computeReport(item.id, emptyDs, FIXED_FILTERS, 'en');
      expect(r.dataCovered).toBeDefined();
      expect(r.dataCovered?.recordsUsed).toBe(0);
      for (const c of r.summaryCards) {
        expect(c.value).not.toContain('NaN');
        expect(c.value).not.toContain('Infinity');
      }
    }

    // Empty period filter (data exists in Dec 2026, filter set to Jan 2025 -> 0 rows)
    const fullDs = buildHandCalculatedDataset();
    const emptyPeriodFilters: ReportFilters = {
      ...FIXED_FILTERS,
      fromDate: '2025-01-01',
      toDate: '2025-01-31'
    };
    for (const item of REPORT_CATALOG) {
      const r = computeReport(item.id, fullDs, emptyPeriodFilters, 'en');
      expect(r.dataCovered?.dateRangeLabel).toBe('2025-01-01 → 2025-01-31');
      for (const c of r.summaryCards) {
        expect(c.value).not.toContain('NaN');
        expect(c.value).not.toContain('Infinity');
      }
    }

    // One-row dataset + fractional paise rounding (₹100.335 + 18% GST)
    const oneRowDs: ReportDataset = {
      ...emptyDs,
      principals: [fullDs.principals[0]],
      retailers: [fullDs.retailers[0]],
      products: [fullDs.products[0]],
      batches: [fullDs.batches[0]],
      schemes: [fullDs.schemes[0]],
      purchaseOrders: [fullDs.purchaseOrders[0]],
      purchaseInvoices: [fullDs.purchaseInvoices[0]],
      invoices: [
        {
          ...fullDs.invoices[0],
          lines: [
            {
              ...fullDs.invoices[0].lines[0],
              qty: 3,
              unitPrice: 33.33,
              discountAmount: 0.33,
              taxableValue: 99.66,
              cgstAmount: 8.97,
              sgstAmount: 8.97,
              lineTotal: 117.6
            }
          ],
          totalTaxableValue: 99.66,
          totalCgst: 8.97,
          totalSgst: 8.97,
          grandTotal: 117.6,
          amountPaid: 0,
          balanceDue: 117.6,
          status: 'UNPAID'
        }
      ],
      payments: [fullDs.payments[0]],
      beats: [fullDs.beats[0]],
      attendance: [fullDs.attendance[0]],
      visits: [fullDs.visits[0]],
      targets: [fullDs.targets[0]],
      deliveries: [fullDs.deliveries[0]],
      claims: [fullDs.claims[0]],
      exceptions: [fullDs.exceptions[0]],
      dayCloses: [fullDs.dayCloses[0]],
      stockMovements: [fullDs.stockMovements[0]],
      stockAdjustments: [fullDs.stockAdjustments[0]]
    };

    for (const item of REPORT_CATALOG) {
      const r = computeReport(item.id, oneRowDs, FIXED_FILTERS, 'en');
      expect(r.dataCovered).toBeDefined();
      for (const c of r.summaryCards) {
        expect(c.value).not.toContain('NaN');
        expect(c.value).not.toContain('Infinity');
      }
    }

    // Rounding check on GST Monthly Summary for 1-row fractional invoice (Output GST = 8.97 + 8.97 = ₹17.94)
    const gstOne = computeReport('gst_monthly_summary', oneRowDs, FIXED_FILTERS, 'en');
    expect(gstOne.summaryCards[0].value).toBe(formatINR(17.94));
  });

  it('renders Data covered bar + Load older records + Data Health Check button in ReportsHubPanel and Holidays section in CompanySettingsPanel', () => {
    const ds = buildHandCalculatedDataset();
    let loadedOlder = 0;

    act(() => {
      root.render(
        <ReportsHubPanel
          dataset={ds}
          lang="hinglish"
          companyName={ds.companySettings.legalName}
          historyWindowDays={90}
          hasOlderHistory={true}
          onLoadOlderHistory={() => { loadedOlder += 1; }}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });

    const coveredBar = container.querySelector('[data-testid="report-data-covered-bar"]');
    expect(coveredBar).not.toBeNull();
    expect(container.querySelector('[data-testid="report-data-covered-text"]')?.textContent).toContain('कवर डेटा:');
    const loadOlderBtn = container.querySelector('[data-testid="report-load-older-btn"]') as HTMLButtonElement | null;
    expect(loadOlderBtn).not.toBeNull();
    expect(loadOlderBtn?.className).toContain('min-h-[44px]');

    act(() => {
      loadOlderBtn?.click();
    });
    expect(loadedOlder).toBe(1);

    // Clicking Owner "Data Health Check" opens DataHealthCheckPanel directly!
    act(() => {
      (container.querySelector('[data-testid="open-data-health-check-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="data-health-check-panel"]')).not.toBeNull();

    // CompanySettingsPanel shows Holidays section with existing chips
    act(() => {
      root.render(
        <CompanySettingsPanel
          user={ds.user}
          lang="hinglish"
          settings={ds.companySettings}
          onSaveSettings={() => {}}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="settings-holidays-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="settings-holiday-chip-2026-12-25"]')).not.toBeNull();
  });
});
