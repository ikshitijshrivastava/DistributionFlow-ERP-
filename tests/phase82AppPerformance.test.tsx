import { describe, it, expect } from 'vitest';
import { LocalItemSearchIndex, type SearchableItemDoc } from '../src/lib/localSearchIndex';
import { compareConnectedDistributorOffersForRetailer } from '../src/lib/b2bCatalogPricingEngine';
import { computeSharedB2bReconciliation } from '../src/lib/b2bInvoicingAccountingEngine';
import { createRetailPosBill, verifyRetailBillHashChain } from '../src/lib/retailFlowEngine';
import { buildDefaultRetailLocalState } from '../src/lib/retailOfflineStore';
import { buildThreeShopDemoProducts } from '../src/lib/retailThreeShopDemoPack';
import type {
  B2bBusinessConnection,
  B2bCatalogItem,
  B2bLinkedInvoice,
  B2bSharedOrder,
  RetailBill
} from '../src/types/domain';

describe('Phase 82 (Real Application Performance Suite): 10,500+ Product LocalItemSearchIndex, 1,000-Order B2B Reconciliation & 100-Bill POS Hash Chain', () => {
  it('1. Indexes and searches 10,500 real SearchableItemDoc items via LocalItemSearchIndex (O(1) barcode + English & Hindi prefix search)', () => {
    const brands = ['Aashirvaad', 'Fortune', 'Tata Sampann', 'Lux', 'Dove', 'Surf Excel', 'Maggi', 'Britannia', 'Parle', 'Amul'];
    const cats = ['Staples', 'Edible Oil', 'Personal Care', 'Snacks', 'Dairy', 'Spices', 'Beverages', 'Home Care'];
    const docs: SearchableItemDoc[] = Array.from({ length: 10500 }, (_, i) => ({
      id: `sku_${i + 1}`,
      name: `${brands[i % brands.length]} ${cats[i % cats.length]} Pack ${i + 1}`,
      skuCode: `SKU-${String(i + 1).padStart(5, '0')}`,
      barcode: `89082${String(i + 1).padStart(8, '0')}`,
      brand: brands[i % brands.length],
      category: cats[i % cats.length],
      nicknames: i % 50 === 0 ? ['आटा', 'चावल'] : undefined
    }));

    const index = new LocalItemSearchIndex();
    const tBuild0 = performance.now();
    index.addAll(docs);
    const buildMs = performance.now() - tBuild0;
    expect(index.size()).toBe(10500);
    expect(buildMs).toBeLessThan(8000);

    // Exact O(1) barcode scan on item #10,499
    const tBar0 = performance.now();
    const barHits = index.search('8908200010499', 10);
    const barMs = performance.now() - tBar0;
    expect(barHits).toHaveLength(1);
    expect(barHits[0].id).toBe('sku_10499');
    expect(barHits[0].score).toBe(1000);
    expect(barMs).toBeLessThan(20);

    // Multi-token English prefix search across 10,500 products
    const tSearch0 = performance.now();
    const textHits = index.search('fortune edible', 30);
    const textMs = performance.now() - tSearch0;
    expect(textHits.length).toBeGreaterThan(0);
    expect(textMs).toBeLessThan(300);

    // Devanagari Hindi search across 10,500 products
    const hiHits = index.search('आटा', 20);
    expect(hiHits.length).toBeGreaterThan(0);
  });

  it('2. Runs real compareConnectedDistributorOffersForRetailer across 1,500 distributor listings & reconciles 1,000 B2B orders/invoices via computeSharedB2bReconciliation', () => {
    const conn: B2bBusinessConnection = {
      id: 'dist-perf__ret-perf',
      distributorTenantId: 'dist-perf',
      distributorBusinessName: 'Perf Distributors',
      retailerTenantId: 'ret-perf',
      retailerBusinessName: 'Perf Kirana',
      inviteCode: 'B2B-PERF-82',
      status: 'ACTIVE',
      terms: {
        priceListId: 'GEN',
        priceListName: 'General',
        creditLimitINR: 500000,
        paymentTermsDays: 14,
        deliveryTerritory: 'South',
        minOrderValueINR: 500,
        allowPartialFulfilment: true,
        allowedPaymentModes: ['UPI', 'BANK_TRANSFER', 'CASH'],
        updatedAtIst: '2026-12-01T10:00:00+05:30',
        updatedBy: 'Perf Owner'
      },
      connectedAtIst: '2026-12-01T10:00:00+05:30',
      updatedAtIst: '2026-12-01T10:00:00+05:30',
      history: [],
      dataMode: 'DEMO_SANDBOX'
    };

    const catItems: B2bCatalogItem[] = Array.from({ length: 1500 }, (_, i) => ({
      id: `dist-perf__SKU-${i + 1}`,
      distributorTenantId: 'dist-perf',
      distributorBusinessName: 'Perf Distributors',
      skuId: `sku-${i + 1}`,
      skuCode: `SKU-${i + 1}`,
      barcode: `890821${String(i + 1).padStart(7, '0')}`,
      name: `Trade Product ${i + 1}`,
      brand: i % 2 === 0 ? 'Fortune' : 'Aashirvaad',
      category: 'Staples',
      hsnCode: '1101',
      gstRate: 5,
      uom: 'PCS',
      mrp: 200,
      baseSellingPrice: 165,
      priceIncludesGst: false,
      distributorCostPrice: 145,
      moq: 5,
      packSize: 5,
      orderMultiple: 5,
      stockStatus: 'IN_STOCK',
      availableQty: 100,
      isNewLaunch: i < 20,
      isDiscontinued: false,
      published: true,
      updatedAtIst: '2026-12-24T10:00:00+05:30',
      updatedBy: 'Owner',
      dataMode: 'DEMO_SANDBOX'
    }));

    const tComp0 = performance.now();
    const offers = compareConnectedDistributorOffersForRetailer({
      retailerTenantId: 'ret-perf',
      connections: [conn],
      catalogItems: catItems,
      priceLists: [],
      schemes: [],
      searchQuery: 'Fortune',
      asOfDateIso: '2026-12-24'
    });
    const compMs = performance.now() - tComp0;
    expect(offers.length).toBe(750);
    expect('distributorCostPrice' in offers[0].catalogItem).toBe(false);
    expect(compMs).toBeLessThan(1500);

    // Reconcile 1,000 real B2bSharedOrder + B2bLinkedInvoice records
    const orders: B2bSharedOrder[] = [];
    const invoices: B2bLinkedInvoice[] = [];
    for (let i = 0; i < 1000; i++) {
      const ordId = `ord-p-${i}`;
      const txRef = `B2B-TX-20261224-${String(i + 1).padStart(5, '0')}`;
      orders.push({
        id: ordId, idempotencyKey: ordId, transactionRef: txRef,
        retailerPoNumber: `PO-${i}`, distributorSoNumber: `SO-${i}`,
        connectionId: conn.id, distributorTenantId: 'dist-perf', distributorBusinessName: 'Perf Distributors',
        retailerTenantId: 'ret-perf', retailerBusinessName: 'Perf Kirana', deliveryTerritory: 'South',
        orderDateIso: '2026-12-24', paymentMode: 'UPI', paymentTermsDays: 14, isCreditOrder: true,
        status: 'CLOSED', priceLocked: true, lines: [], subtotalTaxableINR: 1000, totalSchemeDiscountINR: 0,
        totalGstINR: 50, freightChargesINR: 0, grandTotalINR: 1050, isPartialFulfilment: false, backorderIds: [],
        timeline: [], createdAtIst: '2026-12-24T10:00:00+05:30', updatedAtIst: '2026-12-24T10:00:00+05:30',
        createdByUid: 'u1', createdByName: 'Owner', dataMode: 'DEMO_SANDBOX'
      });
      invoices.push({
        id: `b2binv_${ordId}`, idempotencyKey: `b2binv_${ordId}`, orderId: ordId, transactionRef: txRef,
        salesInvoiceNumber: `B2B-SINV-${i}`, purchaseInvoiceNumber: `B2B-PINV-${i}`, connectionId: conn.id,
        distributorTenantId: 'dist-perf', distributorBusinessName: 'Perf Distributors', distributorStateCode: '29',
        retailerTenantId: 'ret-perf', retailerBusinessName: 'Perf Kirana', retailerStateCode: '29',
        isInterState: false, invoiceDateIso: '2026-12-24', dueDateIso: '2027-01-07', lines: [], gstBreakup: [],
        subtotalTaxableINR: 1000, totalSchemeDiscountINR: 0, freightChargesINR: 0, totalCgstINR: 25, totalSgstINR: 25,
        totalIgstINR: 0, totalGstINR: 50, tcsRatePercent: 0, tcsAmountINR: 0, roundOffINR: 0, grandTotalINR: 1050,
        eInvoiceReady: false, eWayBillRequired: false, eWayBillThresholdUsedINR: 50000, grnVerified: true,
        distributorStockPosted: true, retailerStockPosted: true, amountPaidINR: 1050, tdsDeductedINR: 0,
        creditNotesAdjustedINR: 0, balanceDueINR: 0, paymentStatus: 'CLOSED',
        distributorJournalVoucher: `JV-D-${i}`, retailerJournalVoucher: `JV-R-${i}`,
        createdAtIst: '2026-12-24T10:00:00+05:30', updatedAtIst: '2026-12-24T10:00:00+05:30',
        createdBy: 'Owner', dataMode: 'DEMO_SANDBOX'
      });
    }

    const tRecon0 = performance.now();
    const recon = computeSharedB2bReconciliation({
      orders, invoices, payments: [], tenantId: 'dist-perf', todayIso: '2026-12-24'
    });
    const reconMs = performance.now() - tRecon0;
    expect(recon).toHaveLength(1000);
    expect(reconMs).toBeLessThan(1500);
  });

  it('3. Creates 100 consecutive RetailFlow POS bills with hash-chain integrity under performance budget', () => {
    const prods = buildThreeShopDemoProducts();
    const state = buildDefaultRetailLocalState('SHOP-PERF', 'Cashier Perf');
    let curTill = state.tills[0];
    const bills: RetailBill[] = [];

    const t0 = performance.now();
    for (let i = 0; i < 100; i++) {
      const res = createRetailPosBill({
        till: curTill,
        shiftId: state.shifts[0].id,
        gstStatus: 'REGULAR',
        priceTier: 'RETAIL_STANDARD',
        items: [{ sku: prods[(i % (prods.length - 1)) + 1], qty: 1 }],
        paymentMode: i % 2 === 0 ? 'CASH' : 'UPI',
        cashierUid: 'c-perf',
        cashierName: 'Cashier Perf'
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      curTill = res.updatedTill;
      bills.push(res.bill);
    }
    const billMs = performance.now() - t0;
    expect(bills).toHaveLength(100);
    expect(verifyRetailBillHashChain(bills).valid).toBe(true);
    expect(billMs).toBeLessThan(2000);
  });
});
