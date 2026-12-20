import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyOrderLineSubstitution,
  buildPublicShopCataloguePayload,
  buildRepeatLastOrderDraft,
  buildShareableCatalogueUrl,
  createRetailDeskOrder,
  extractAndroidSharedTextFromUrl,
  findLastOrderForCustomer,
  markOrderLineOutOfStock,
  parseWhatsAppOrderMessage,
  rememberParserCorrection,
  transitionRetailOrderStatus,
  validateAndCreateOrderAttachment
} from '../src/lib/retailOrderDeskEngine';
import {
  buildDeliveryLinks,
  buildOrderWhatsAppNotification,
  calculateDeliveryChargeAndEligibility,
  completeDeliveryWithPartialItems,
  computeDeliveryBoyRunningCashBalances,
  createDeliveryFromOrderAndBill,
  settleDeliveryBoyCashHandover
} from '../src/lib/retailHomeDeliveryEngine';
import { computeEntitlementsFromLegacyTenant } from '../src/lib/entitlementsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { RetailOrderDeskPanel } from '../src/components/retail/RetailOrderDeskPanel';
import { RetailHomeDeliveryPanel } from '../src/components/retail/RetailHomeDeliveryPanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type {
  JournalEntry,
  ProductSKU,
  StockMovement,
  TenantOrganisation,
  UserProfile
} from '../src/types/domain';

function makeProducts(): ProductSKU[] {
  return [
    {
      id: 'sku-sugar',
      skuCode: 'SUG-1',
      barcode: '890101',
      name: 'Loose Sugar (Fine)',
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
      reorderLevel: 20,
      active: true,
      channels: ['distribution', 'retail'],
      isLooseItem: true,
      looseUnit: 'KG',
      localNicknames: ['चीनी', 'शक्कर']
    },
    {
      id: 'sku-atta',
      skuCode: 'ATT-5',
      barcode: '890102',
      name: 'Whole Wheat Chakki Atta 5kg',
      brand: 'Shakti',
      category: 'Staples',
      principalId: 'pr-1',
      hsnCode: '1101',
      gstRate: 5,
      cessRate: 0,
      uom: 'PKT',
      mrp: 250,
      purchasePrice: 205,
      sellingPrice: 240,
      reorderLevel: 10,
      active: true,
      channels: ['distribution', 'retail'],
      localNicknames: ['आटा']
    },
    {
      id: 'sku-tea',
      skuCode: 'TEA-250',
      barcode: '890103',
      name: 'Assam Gold Tea 250g',
      brand: 'AssamGold',
      category: 'Beverages',
      principalId: 'pr-1',
      hsnCode: '0902',
      gstRate: 5,
      cessRate: 0,
      uom: 'PKT',
      mrp: 140,
      purchasePrice: 105,
      sellingPrice: 135,
      reorderLevel: 10,
      active: true,
      channels: ['distribution', 'retail'],
      localNicknames: ['चाय', 'पत्ती']
    },
    {
      id: 'sku-tea-alt',
      skuCode: 'TEA-RED',
      barcode: '890104',
      name: 'Red Leaf Tea 250g',
      brand: 'RedLeaf',
      category: 'Beverages',
      principalId: 'pr-1',
      hsnCode: '0902',
      gstRate: 5,
      cessRate: 0,
      uom: 'PKT',
      mrp: 130,
      purchasePrice: 98,
      sellingPrice: 125,
      reorderLevel: 10,
      active: true,
      channels: ['retail']
    }
  ];
}

function makeOwner(): UserProfile {
  return {
    uid: 'rf-owner-54',
    email: 'shop54@retailflow.in',
    displayName: 'Shop Owner 54',
    role: 'retail_owner',
    tenantId: 'tenant-rf-54',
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

describe('Phase 54: RetailFlow Order Desk (RETAIL_ORDER_DESK) & Home Delivery (RETAIL_HOME_DELIVERY)', () => {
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

  it('parses WhatsApp messages ("2 kg cheeni, 1 packet atta", Hindi, Hinglish, grams, remembered corrections & unmatched lines), supports repeat-last-order, attachments, substitutions, out-of-stock & zero-private-data public catalogue', () => {
    const products = makeProducts();
    const [sugar, atta, tea, teaAlt] = products;

    // 1. Parse multi-line & comma-separated English + Hinglish + Devanagari Hindi + unmatched item!
    const rawMsg = '2 kg cheeni, 1 packet atta\n500 gm चाय\n1 box exotic dragonfruit';
    const res1 = parseWhatsAppOrderMessage({ rawMessage: rawMsg, products });
    expect(res1.matchedLines).toHaveLength(3);
    expect(res1.matchedLines.find((l) => l.skuId === sugar.id)?.qty).toBe(2);
    expect(res1.matchedLines.find((l) => l.skuId === atta.id)?.qty).toBe(1);
    expect(res1.matchedLines.find((l) => l.skuId === tea.id)?.qty).toBe(0.5); // 500 gm -> 0.5 KG
    expect(res1.unmatchedLines).toEqual(['1 box exotic dragonfruit']);

    // 2. Remembered correction: map "lal patti" -> Red Leaf Tea, then re-parse!
    const corrs = rememberParserCorrection([], 'lal patti', teaAlt);
    const res2 = parseWhatsAppOrderMessage({
      rawMessage: '2 pkt lal patti',
      products,
      rememberedCorrections: corrs
    });
    expect(res2.matchedLines).toHaveLength(1);
    expect(res2.matchedLines[0].skuId).toBe(teaAlt.id);
    expect(res2.matchedLines[0].qty).toBe(2);
    expect(res2.details[0].matchedBy).toBe('REMEMBERED_CORRECTION');

    // 3. Android Web Share Target URL extraction
    expect(extractAndroidSharedTextFromUrl('?sharedText=2+kg+cheeni')).toBe('2 kg cheeni');

    // 4. Photo & Voice Note attachments validation
    const photoOk = validateAndCreateOrderAttachment({
      kind: 'PHOTO',
      label: 'handwritten.jpg',
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,AAAA'
    });
    const voiceOk = validateAndCreateOrderAttachment({
      kind: 'VOICE_NOTE',
      label: 'order.webm',
      mimeType: 'audio/webm',
      dataUrl: 'data:audio/webm;base64,BBBB'
    });
    const badPhoto = validateAndCreateOrderAttachment({
      kind: 'PHOTO',
      label: 'bad.txt',
      mimeType: 'text/plain',
      dataUrl: 'data:text/plain;base64,CCCC'
    });
    expect(photoOk.ok).toBe(true);
    expect(voiceOk.ok).toBe(true);
    expect(badPhoto.ok).toBe(false);

    // 5. Order creation, substitution, out-of-stock, statuses & Repeat Last Order!
    const ord = createRetailDeskOrder({
      orderSeq: 1,
      outletId: 'shop-1',
      customerName: 'Meera Nair',
      customerPhone: '9845077777',
      deliveryAddress: 'Flat 302, HSR Layout',
      areaName: 'Local (Within 2 km)',
      source: 'WHATSAPP_PASTE',
      lines: res1.matchedLines,
      unmatchedLines: res1.unmatchedLines,
      deliveryChargeINR: 20,
      attachments: photoOk.ok && voiceOk.ok ? [photoOk.attachment, voiceOk.attachment] : [],
      createdBy: 'Owner'
    });
    expect(ord.status).toBe('RECEIVED');
    expect(ord.attachments).toHaveLength(2);

    // Substitute tea with teaAlt (0.5 * 125 = 62.5) and mark sugar out of stock!
    const subOrd = applyOrderLineSubstitution(ord, tea.id, teaAlt, 'Assam Gold out, sent Red Leaf');
    const oosOrd = markOrderLineOutOfStock(subOrd, sugar.id, 'Sugar restocking tomorrow');
    expect(oosOrd.lines.find((l) => l.skuId === sugar.id)?.status).toBe('OUT_OF_STOCK');
    expect(oosOrd.lines.find((l) => l.skuId === tea.id)?.status).toBe('SUBSTITUTED');
    expect(oosOrd.subtotalINR).toBe(302.5); // 240 atta + 62.5 red leaf tea
    expect(oosOrd.grandTotalINR).toBe(322.5); // + 20 delivery

    const packed = transitionRetailOrderStatus(oosOrd, 'PACKED');
    expect(packed.status).toBe('PACKED');

    // Repeat Last Order picks up non-OOS lines with substituted SKU automatically!
    const foundLast = findLastOrderForCustomer([packed], '9845077777');
    expect(foundLast?.id).toBe(ord.id);
    const repeatDraft = buildRepeatLastOrderDraft(foundLast!);
    expect(repeatDraft.lines).toHaveLength(2);
    expect(repeatDraft.lines.some((l) => l.skuId === teaAlt.id)).toBe(true);

    // 6. Free shareable catalogue publisher: ONLY owner-selected items & ZERO private data!
    const pubPayload = buildPublicShopCataloguePayload({
      shopName: 'Sharma Kirana',
      whatsappPhone: '9845011111',
      selectedProducts: [sugar, atta], // Owner publishes ONLY 2 of 4 items!
      minOrderINR: 150
    });
    expect(pubPayload.items).toHaveLength(2);
    const serialized = JSON.stringify(pubPayload);
    expect(serialized).not.toContain('purchasePrice');
    expect(serialized).not.toContain('gstin');
    expect(serialized).not.toContain('reorderLevel');
    const url = buildShareableCatalogueUrl(pubPayload, 'https://distributionflow-erp.pages.dev');
    expect(url).toContain('https://distributionflow-erp.pages.dev/shop.html?data=');
  });

  it('enforces delivery charges by area/amount, min order, partial delivery with rejected items, running cash balance per delivery boy, cash handover clearance & WhatsApp notifications', () => {
    const [sugar, atta] = makeProducts();

    // 1. Area delivery charge & minimum order rules
    const tooSmall = calculateDeliveryChargeAndEligibility({ orderSubtotalINR: 100, areaName: 'Local (Within 2 km)' });
    expect(tooSmall.eligible).toBe(false);
    const charged = calculateDeliveryChargeAndEligibility({ orderSubtotalINR: 300, areaName: 'Local (Within 2 km)' });
    expect(charged.eligible).toBe(true);
    expect(charged.deliveryChargeINR).toBe(20);
    const freeLocal = calculateDeliveryChargeAndEligibility({ orderSubtotalINR: 550, areaName: 'Local (Within 2 km)' });
    expect(freeLocal.eligible).toBe(true);
    expect(freeLocal.deliveryChargeINR).toBe(0);

    // 2. Call, Map & 3 one-tap WhatsApp messages (Received, Out for Delivery, Bill with Pay Link)
    const links = buildDeliveryLinks({ customerPhone: '9845077777', deliveryAddress: 'HSR Layout, Bengaluru' });
    expect(links.callUrl).toBe('tel:+919845077777');
    expect(links.mapUrl).toContain('https://www.google.com/maps/search/?api=1&query=');

    const waRec = buildOrderWhatsAppNotification({ kind: 'RECEIVED', shopName: 'My Shop', customerName: 'Meera', customerPhone: '9845077777', orderNumber: 'ORD-00001', amountINR: 356, lang: 'hinglish' });
    const waOut = buildOrderWhatsAppNotification({ kind: 'OUT_FOR_DELIVERY', shopName: 'My Shop', customerName: 'Meera', customerPhone: '9845077777', orderNumber: 'ORD-00001', amountINR: 356, deliveryBoyName: 'Ravi', lang: 'en' });
    const waPay = buildOrderWhatsAppNotification({ kind: 'BILL_WITH_PAY_LINK', shopName: 'My Shop', customerName: 'Meera', customerPhone: '9845077777', orderNumber: 'ORD-00001', billNumber: 'RF-T1-00001', amountINR: 356, upiId: 'myshop@upi', lang: 'en' });
    expect(waRec.url).toContain('https://wa.me/919845077777');
    expect(waOut.messageText).toContain('Out for Delivery');
    expect(waPay.messageText).toContain('/pay.html?');

    // 3. Create 2 deliveries matched to Order & Bill for Delivery Boy 'boy-ravi'
    const ord1 = createRetailDeskOrder({
      orderSeq: 1,
      outletId: 'shop-1',
      customerName: 'Meera',
      customerPhone: '9845077777',
      deliveryAddress: 'Flat 302',
      areaName: 'Local (Within 2 km)',
      source: 'WHATSAPP_PASTE',
      lines: [
        { skuId: sugar.id, skuName: sugar.name, qty: 2, unit: 'KG', unitPriceINR: 48, lineTotalINR: 96, status: 'OK' },
        { skuId: atta.id, skuName: atta.name, qty: 1, unit: 'PKT', unitPriceINR: 240, lineTotalINR: 240, status: 'OK' }
      ],
      deliveryChargeINR: 20,
      createdBy: 'Owner'
    });
    const del1 = createDeliveryFromOrderAndBill({
      order: ord1,
      billId: 'rbill-1',
      billNumber: 'RF-T1-00001',
      deliverySeq: 1,
      assignedBoyUid: 'boy-ravi',
      assignedBoyName: 'Ravi Kumar'
    });

    const ord2 = createRetailDeskOrder({
      orderSeq: 2,
      outletId: 'shop-1',
      customerName: 'Kiran',
      customerPhone: '9845088888',
      deliveryAddress: 'Flat 105',
      areaName: 'Local (Within 2 km)',
      source: 'PHONE_CALL',
      lines: [{ skuId: atta.id, skuName: atta.name, qty: 1, unit: 'PKT', unitPriceINR: 240, lineTotalINR: 240, status: 'OK' }],
      deliveryChargeINR: 20,
      createdBy: 'Owner'
    });
    const del2 = createDeliveryFromOrderAndBill({
      order: ord2,
      billId: 'rbill-2',
      billNumber: 'RF-T1-00002',
      deliverySeq: 2,
      assignedBoyUid: 'boy-ravi',
      assignedBoyName: 'Ravi Kumar'
    });

    // 4. Partial Delivery on del1: customer rejects 1 kg sugar (needs rejection reason!) -> payable drops from ₹356 to ₹308!
    const missingReason = completeDeliveryWithPartialItems({
      delivery: del1,
      lineOutcomes: [
        { ...del1.lines[0], deliveredQty: 1, rejectedQty: 1, rejectionReason: '' },
        del1.lines[1]
      ],
      collectedAmountINR: 308,
      paymentMode: 'CASH'
    });
    expect(missingReason.ok).toBe(false);

    const partial1 = completeDeliveryWithPartialItems({
      delivery: del1,
      lineOutcomes: [
        { ...del1.lines[0], deliveredQty: 1, rejectedQty: 1, rejectionReason: 'Torn sugar packet' },
        del1.lines[1]
      ],
      collectedAmountINR: 308,
      paymentMode: 'CASH',
      podSignatureDataUrl: 'data:image/png;base64,AAAA'
    });
    expect(partial1.ok).toBe(true);
    if (!partial1.ok) return;
    expect(partial1.updatedDelivery.status).toBe('PARTIAL_DELIVERED');
    expect(partial1.updatedDelivery.adjustedPayableINR).toBe(308);
    expect(partial1.updatedDelivery.reconciliationStatus).toBe('MATCHED_BILL_AND_PAYMENT');
    expect(partial1.rejectedValueINR).toBe(48);
    expect(partial1.rejectedReturnMovements).toHaveLength(1);
    expect(partial1.rejectedReturnMovements[0].quantityDelta).toBe(1);

    // Full Cash delivery on del2 (₹260)
    const full2 = completeDeliveryWithPartialItems({
      delivery: del2,
      lineOutcomes: del2.lines,
      collectedAmountINR: 260,
      paymentMode: 'CASH'
    });
    expect(full2.ok).toBe(true);
    if (!full2.ok) return;

    // 5. Running Cash Balance per Delivery Boy: ₹308 + ₹260 = ₹568!
    const runningBefore = computeDeliveryBoyRunningCashBalances([partial1.updatedDelivery, full2.updatedDelivery]);
    expect(runningBefore[0].pendingCashBalanceINR).toBe(568);
    expect(runningBefore[0].pendingDeliveryIds).toHaveLength(2);

    // 6. Cash Handover clears running balance to ₹0 & posts balanced JournalEntry!
    const handoverRes = settleDeliveryBoyCashHandover({
      deliveryBoyUid: 'boy-ravi',
      deliveryBoyName: 'Ravi Kumar',
      deliveries: [partial1.updatedDelivery, full2.updatedDelivery],
      handedOverCashINR: 568,
      receivedByManager: 'Shop Owner',
      dateIso: '2026-12-20'
    });
    expect(handoverRes.ok).toBe(true);
    if (!handoverRes.ok) return;
    expect(handoverRes.handover.varianceINR).toBe(0);
    expect(handoverRes.journalEntry.totalDebit).toBe(568);
    expect(handoverRes.journalEntry.totalCredit).toBe(568);

    const runningAfter = computeDeliveryBoyRunningCashBalances(handoverRes.updatedDeliveries);
    expect(runningAfter[0].pendingCashBalanceINR).toBe(0);
    expect(handoverRes.updatedDeliveries.every((d) => d.reconciliationStatus === 'CASH_HANDED_OVER')).toBe(true);
  });

  it('renders Order Desk & Home Delivery panels at 375/390/768px in Devanagari Hinglish, enforces RETAIL_ORDER_DESK & RETAIL_HOME_DELIVERY gates & checks rules/public shop.html', () => {
    const owner = makeOwner();
    const products = makeProducts();
    const journals: JournalEntry[] = [];
    const movements: StockMovement[] = [];

    for (const w of [375, 390, 768]) {
      setViewportWidth(w);
      act(() => {
        root.render(
          <div>
            <RetailOrderDeskPanel
              user={owner}
              lang="hinglish"
              companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
              products={products}
              outletId="shop-main-01"
              onNotify={() => {}}
            />
            <RetailHomeDeliveryPanel
              user={owner}
              lang="hinglish"
              companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
              outletId="shop-main-01"
              onPostSharedStockMovements={(mvs) => movements.push(...mvs)}
              onPostSharedJournal={(j) => journals.push(j)}
              onNotify={() => {}}
            />
          </div>
        );
      });
      expect(container.querySelector('[data-testid="retail-order-desk-panel"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="retail-home-delivery-panel"]')).not.toBeNull();
      expect(hasDevanagariScript(container.textContent || '')).toBe(true);
      expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    }

    // Strict Gating: RETAIL_ORDER_DESK & RETAIL_HOME_DELIVERY OFF -> show LockedModuleGate!
    const orgBase: TenantOrganisation = {
      tenantId: 't-gate-54',
      companyName: 'Gated Shop 54',
      gstin: '',
      stateCode: '29',
      ownerEmail: 'g54@shop.in',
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
        RETAIL_ORDER_DESK: false,
        RETAIL_HOME_DELIVERY: false
      }
    };
    const gatedOrg = { ...orgBase, entitlements: computeEntitlementsFromLegacyTenant(orgBase, undefined, '2026-12-20') };
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Gated Shop 54"
          currentTenantOrg={gatedOrg}
          user={owner}
          products={products}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="retailflow-tab-ORDER_DESK"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="locked-module-gate-RETAIL_ORDER_DESK"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-order-desk-panel"]')).toBeNull();

    act(() => {
      (container.querySelector('[data-testid="retailflow-tab-HOME_DELIVERY"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="locked-module-gate-RETAIL_HOME_DELIVERY"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="retail-home-delivery-panel"]')).toBeNull();

    // Verify firestore.rules & public/shop.html
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /retail_order_aliases/{aliasId}');
    expect(rulesSrc).toContain('match /retail_delivery_handovers/{handoverId}');
    const shopHtml = readFileSync(resolve(process.cwd(), 'public/shop.html'), 'utf-8');
    expect(shopHtml).toContain('Send Order on WhatsApp');
    expect(shopHtml).toContain('https://wa.me/');
    expect(movements).toHaveLength(0);
    expect(journals).toHaveLength(0);
  });
});
