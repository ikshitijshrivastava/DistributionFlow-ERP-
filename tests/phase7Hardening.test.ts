import { describe, it, expect, beforeEach } from 'vitest';
import { amountToIndianWords, normalizeIndianPhoneForLinks } from '../src/lib/indianFormat';
import { calculateGSTInvoice, summarizeHSN } from '../src/lib/gstEngine';
import {
  loadLocalState,
  loadOfflineOrderQueue,
  saveLocalState,
  saveOfflineOrderQueue
} from '../src/lib/storageService';
import { DEMO_PRODUCTS, DEMO_SCHEMES } from '../src/data/demoData';
import { OfflineOrderItem } from '../src/types/domain';

describe('Phase 7: Production Hardening QA Suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('converts Indian Rupees into Lakhs & Crores words accurately', () => {
    expect(amountToIndianWords(0)).toBe('Rupees Zero Only');
    expect(amountToIndianWords(14800)).toBe('Rupees Fourteen Thousand Eight Hundred Only');
    expect(amountToIndianWords(125430.5)).toBe(
      'Rupees One Lakh Twenty Five Thousand Four Hundred Thirty and Fifty Paise Only'
    );
    expect(amountToIndianWords(10500000)).toBe('Rupees One Crore Five Lakh Only');
  });

  it('normalizes 10-digit Indian phone numbers for tel: and WhatsApp links', () => {
    expect(normalizeIndianPhoneForLinks('9845123456')).toBe('919845123456');
    expect(normalizeIndianPhoneForLinks('+91 98451-23456')).toBe('919845123456');
  });

  it('computes multi-line GST invoices across mixed rates and groups HSN summary accurately', () => {
    const res = calculateGSTInvoice(
      [
        { sku: DEMO_PRODUCTS[0], qty: 10 }, // 18% GST + 5% slab discount
        { sku: DEMO_PRODUCTS[1], qty: 10 }  // 12% GST + 1 free case
      ],
      '29',
      '29',
      DEMO_SCHEMES
    );

    expect(res.supplyType).toBe('INTRA_STATE');
    expect(res.lines).toHaveLength(2);
    expect(res.lines[0].discountPercent).toBe(5);
    expect(res.lines[1].freeQty).toBe(1);

    const hsnRows = summarizeHSN(res.lines);
    expect(hsnRows).toHaveLength(2);
    expect(hsnRows.map((r) => r.hsnCode)).toEqual(['22029920', '34011190']);
    const sumTaxable = Number(hsnRows.reduce((s, r) => s + r.taxableValue, 0).toFixed(2));
    expect(sumTaxable).toBe(res.totalTaxableValue);
  });

  it('persists SFA offline order queue and tenant state in localStorage across reloads', () => {
    const sampleOrder: OfflineOrderItem = {
      id: 'ord-offline-99',
      retailerId: 'ret-01',
      retailerName: 'Sri Venkateshwara Super Mart',
      skuId: 'sku-01',
      skuName: 'FreshGlow Bath Soap',
      qty: 6,
      estimatedTotal: 804,
      createdAt: '2026-12-08T12:00:00Z',
      synced: false
    };

    saveOfflineOrderQueue('tenant-sharma-blr', [sampleOrder]);
    const loadedQueue = loadOfflineOrderQueue('tenant-sharma-blr');
    expect(loadedQueue).toHaveLength(1);
    expect(loadedQueue[0].id).toBe('ord-offline-99');
    expect(loadedQueue[0].synced).toBe(false);

    saveLocalState('tenant-sharma-blr_test_flag', { ok: true, count: 42 });
    expect(loadLocalState('tenant-sharma-blr_test_flag', { ok: false, count: 0 })).toEqual({
      ok: true,
      count: 42
    });
  });
});
