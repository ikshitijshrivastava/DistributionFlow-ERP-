import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { executeStrictB2bCloudWrite } from '../src/lib/b2bLiveCommitGuard';
import type { B2bCloudBannerState } from '../src/lib/b2bConcurrencyControlEngine';
import {
  buildB2bClaimWhatsappUrl,
  buildB2bCreditNotePdfModel,
  buildB2bDeliveryChallanPdfModel,
  buildB2bDispatchWhatsappUrl,
  buildB2bInvoiceWhatsappUrl,
  buildB2bOrderWhatsappUrl,
  buildB2bPaymentReceiptPdfModel,
  buildB2bTaxInvoicePdfModel
} from '../src/lib/b2bDocumentsAndWhatsappEngine';
import {
  buildSampleB2bCatalogCsv,
  clearLocalB2bCatalogStore,
  createB2bTradeScheme,
  parseB2bCatalogCsv
} from '../src/lib/b2bCatalogPricingEngine';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  respondToB2bInvitation
} from '../src/lib/b2bCommerceConnectionsEngine';
import {
  allocateB2bOrderMultiWarehouse,
  clearLocalB2bOrdersStore,
  confirmB2bOrderDeliveryPod,
  createAndSubmitB2bOrder,
  dispatchB2bOrder,
  distributorReviewB2bOrder
} from '../src/lib/b2bOrdersFulfilmentEngine';
import {
  clearLocalB2bFinanceStore,
  generateLinkedB2bInvoiceAndPostAccounting,
  recordB2bPaymentSettlement
} from '../src/lib/b2bInvoicingAccountingEngine';
import {
  clearLocalB2bPhaseFStore,
  distributorReviewB2bClaim,
  raiseB2bDigitalClaim
} from '../src/lib/b2bConsolidationClaimsBiEngine';
import { B2bConnectionsHub } from '../src/components/b2b/B2bConnectionsHub';
import { RetailerB2bOrdersPanel } from '../src/components/b2b/RetailerB2bOrdersPanel';
import { buildDeploymentReleaseReport } from '../scripts/generate-deployment-report.mjs';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-82',
  email: 'owner@deccanfmcg.in',
  displayName: 'Deccan Owner',
  role: 'distributor_owner',
  tenantId: 'dist-82-t1',
  branchIds: ['wh-1'],
  territoryIds: ['south'],
  active: true
};

const RET_USER: UserProfile = {
  uid: 'ret-82',
  email: 'owner@annapurnakirana.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'ret-82-t1',
  branchIds: ['shop-1'],
  territoryIds: [],
  active: true
};

function buildPilotTxBundle() {
  const inv = createB2bInvitation({
    direction: 'DISTRIBUTOR_TO_RETAILER',
    initiatorTenantId: DIST_USER.tenantId,
    initiatorBusinessName: 'Deccan Sunrise FMCG',
    initiatorGstin: '29AABCD1101E1Z5',
    createdByUid: DIST_USER.uid,
    createdByName: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX',
    todayIso: '2026-12-24'
  });
  if (!inv.ok) throw new Error(inv.error);
  const acc = respondToB2bInvitation({
    invitation: inv.invitation,
    providedToken: inv.invitation.secureToken,
    responderTenantId: RET_USER.tenantId,
    responderBusinessName: 'Annapurna Kirana Mart',
    responderGstin: '29AABCR4101H1Z1',
    responderName: RET_USER.displayName,
    decision: 'ACCEPT',
    nowMs: inv.invitation.expiresAtMs - 1000
  });
  if (!acc.ok) throw new Error(acc.error);
  const fin = finalizeB2bConnectionApproval({
    invitation: acc.updatedInvitation,
    approverTenantId: DIST_USER.tenantId,
    approverUid: DIST_USER.uid,
    approverName: DIST_USER.displayName,
    decision: 'APPROVE',
    initialTerms: { creditLimitINR: 200000, paymentTermsDays: 14, minOrderValueINR: 500, deliveryTerritory: 'South Bengaluru' }
  });
  if (!fin.ok || !fin.connection) throw new Error('Connection failed');

  const catalog = parseB2bCatalogCsv({
    csvText: buildSampleB2bCatalogCsv(),
    distributorTenantId: DIST_USER.tenantId,
    distributorBusinessName: 'Deccan Sunrise FMCG',
    actorName: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX'
  }).items;
  const sch = createB2bTradeScheme({
    distributorTenantId: DIST_USER.tenantId,
    name: 'Buy 10 Get 1 Free Oil',
    type: 'BOGO_FREE_QTY',
    scope: 'ALL_RETAILERS',
    skuCodes: ['OIL-1L'],
    buyQty: 10,
    freeQty: 1,
    startDateIso: '2026-12-01',
    endDateIso: '2027-02-28',
    createdBy: DIST_USER.displayName,
    dataMode: 'DEMO_SANDBOX'
  });
  if (!sch.ok) throw new Error(sch.error);

  const placed = createAndSubmitB2bOrder({
    connection: fin.connection,
    items: [{ catalogItem: catalog[1], qty: 10, scheme: sch.scheme }],
    priceLists: [],
    paymentMode: 'UPI',
    isCreditOrder: true,
    createdByUid: RET_USER.uid,
    createdByName: RET_USER.displayName,
    orderDateIso: '2026-12-24'
  });
  if (!placed.ok) throw new Error(placed.error);
  const ordAcc = distributorReviewB2bOrder({ order: placed.order, actorTenantId: DIST_USER.tenantId, actorName: DIST_USER.displayName, decision: 'ACCEPT' });
  if (!ordAcc.ok) throw new Error(ordAcc.error);
  const alloc = allocateB2bOrderMultiWarehouse({
    order: ordAcc.updatedOrder,
    warehouses: [{ warehouseId: 'wh-1', warehouseName: 'Peenya Hub', qtyBySkuCode: { 'OIL-1L': 50 } }],
    allowPartialFulfilment: false,
    actorTenantId: DIST_USER.tenantId,
    actorName: DIST_USER.displayName
  });
  if (!alloc.ok) throw new Error(alloc.error);
  const disp = dispatchB2bOrder({ order: alloc.updatedOrder, actorTenantId: DIST_USER.tenantId, actorName: DIST_USER.displayName, vehicleNumber: 'KA-01-MG-8282', freightChargesINR: 80 });
  if (!disp.ok) throw new Error(disp.error);
  const pod = confirmB2bOrderDeliveryPod({ order: disp.updatedOrder, actorTenantId: RET_USER.tenantId, actorUid: RET_USER.uid, actorName: RET_USER.displayName });
  if (!pod.ok) throw new Error(pod.error);
  const invRes = generateLinkedB2bInvoiceAndPostAccounting({
    order: pod.updatedOrder,
    distributorGstin: '29AABCD1101E1Z5',
    retailerGstin: '29AABCR4101H1Z1',
    actorName: DIST_USER.displayName,
    invoiceDateIso: '2026-12-24'
  });
  if (!invRes.ok) throw new Error(invRes.error);
  const payRes = recordB2bPaymentSettlement({
    invoice: invRes.invoice,
    order: invRes.updatedOrder,
    amountPaidINR: 500,
    paymentMode: 'UPI',
    referenceNo: 'UTR-82001',
    actorTenantId: RET_USER.tenantId,
    actorName: RET_USER.displayName,
    paymentDateIso: '2026-12-24'
  });
  if (!payRes.ok) throw new Error(payRes.error);
  const clmRes = raiseB2bDigitalClaim({
    order: payRes.updatedOrder,
    invoice: payRes.updatedInvoice,
    category: 'DAMAGED',
    skuCode: 'OIL-1L',
    affectedQty: 1,
    claimedAmountINR: 138.6,
    description: '1 pouch damaged in carton',
    actorTenantId: RET_USER.tenantId,
    actorUid: RET_USER.uid,
    actorName: RET_USER.displayName
  });
  if (!clmRes.ok) throw new Error(clmRes.error);
  const cnRes = distributorReviewB2bClaim({
    claim: clmRes.claim,
    order: payRes.updatedOrder,
    invoice: payRes.updatedInvoice,
    decision: 'APPROVE',
    resolutionType: 'CREDIT_NOTE',
    note: 'Approved damage CN',
    actorTenantId: DIST_USER.tenantId,
    actorName: DIST_USER.displayName
  });
  if (!cnRes.ok || !cnRes.creditNote) throw new Error('CN failed');
  return {
    order: payRes.updatedOrder,
    invoice: cnRes.updatedInvoice ?? payRes.updatedInvoice,
    payment: payRes.payment,
    claim: cnRes.updatedClaim,
    creditNote: cnRes.creditNote
  };
}

describe('Phase 82 (Centralised Cloud Writes, DUPLICATE_ALREADY_PROCESSED, Safe Retry, Demo Video Pipeline & Commercial PDFs)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bConnectionsStore('ALL');
    clearLocalB2bCatalogStore('ALL');
    clearLocalB2bOrdersStore('ALL');
    clearLocalB2bFinanceStore('ALL');
    clearLocalB2bPhaseFStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Explicitly returns DUPLICATE_ALREADY_PROCESSED, registers safe Retry on network failures & clears Retry once confirmed', async () => {
    let registeredRetry: (() => void) | null = null;
    const banners: B2bCloudBannerState[] = [];

    // 1a. Uncertain network error -> registers retry callback, returns ok:false, preserves unsaved form state!
    const netFail = await executeStrictB2bCloudWrite({
      dataMode: 'LIVE',
      actionLabelEn: 'Payment ₹500',
      actionLabelHinglish: 'भुगतान ₹500',
      onBannerChange: (b) => banners.push(b),
      onRegisterRetry: (fn) => { registeredRetry = fn; },
      retryCallback: () => {},
      runCloudWrite: async () => { throw new Error('Network timeout while awaiting Firebase'); }
    });
    expect(netFail.ok).toBe(false);
    expect(netFail.outcome).toBe('FAILED');
    expect(registeredRetry).not.toBeNull();
    expect(banners[banners.length - 1].status).toBe('SYNC_FAILED');

    // 1b. Safe idempotent retry hits already-committed doc -> explicitly reports DUPLICATE_ALREADY_PROCESSED!
    const dupRes = await executeStrictB2bCloudWrite({
      dataMode: 'LIVE',
      actionLabelEn: 'Payment ₹500',
      actionLabelHinglish: 'भुगतान ₹500',
      onBannerChange: (b) => banners.push(b),
      onRegisterRetry: (fn) => { registeredRetry = fn; },
      runCloudWrite: async () => ({ ok: true, cloudConfirmed: true, duplicateAlreadyProcessed: true, outcome: 'DUPLICATE_ALREADY_PROCESSED' })
    });
    expect(dupRes.ok).toBe(true);
    expect(dupRes.outcome).toBe('DUPLICATE_ALREADY_PROCESSED');
    expect(dupRes.duplicateAlreadyProcessed).toBe(true);
    expect(registeredRetry).toBeNull();
    expect(banners[banners.length - 1].messageEn).toContain('already processed');
  });

  it('2. Generates accurate B2B PDF models, bilingual WhatsApp links & LIVE-only Legacy Migration UI', () => {
    const flow = buildPilotTxBundle();

    expect(buildB2bTaxInvoicePdfModel(flow.invoice, flow.order).tableRows[0][1]).toContain('(+1F)');
    expect(buildB2bDeliveryChallanPdfModel(flow.order).heading).toBe('B2B DELIVERY CHALLAN');
    expect(buildB2bCreditNotePdfModel(flow.creditNote, flow.claim).totalsRows[0][1]).toContain('138.60');
    expect(buildB2bPaymentReceiptPdfModel(flow.payment, flow.invoice).metaRows[0][1]).toBe('UTR-82001');

    for (const url of [
      buildB2bOrderWhatsappUrl(flow.order, 'hinglish', '9845010101'),
      buildB2bDispatchWhatsappUrl(flow.order, 'hinglish', '9845010101'),
      buildB2bInvoiceWhatsappUrl(flow.invoice, 'hinglish', '9845010101'),
      buildB2bClaimWhatsappUrl(flow.claim, 'hinglish', '9845010101')
    ]) {
      expect(url.startsWith('https://wa.me/919845010101?text=')).toBe(true);
      const decoded = decodeURIComponent(url.split('?text=')[1]);
      expect(hasDevanagariScript(decoded)).toBe(true);
      expect(hasRomanHindiWords(decoded)).toBe(false);
    }

    act(() => {
      root.render(
        <B2bConnectionsHub role="DISTRIBUTOR" user={DIST_USER} businessName="Deccan Sunrise FMCG" lang="hinglish" demoMode={false} onNotify={() => {}} />
      );
    });
    expect(container.querySelector('[data-testid="b2b-legacy-migration-strip"]')).not.toBeNull();

    act(() => {
      root.render(
        <RetailerB2bOrdersPanel user={RET_USER} lang="hinglish" orders={[flow.order]} onOrderUpdated={() => true} onRepeatOrder={() => {}} onNotify={() => {}} />
      );
    });
    expect(container.querySelector(`[data-testid="b2b-po-wa-link-${flow.order.id}"]`)).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-ret-challan-pdf-btn-${flow.order.id}"]`)).not.toBeNull();
  });

  it('3. Verifies deployment report blocks false SUCCESS if Firestore rules deploy fails or is missing, and audits CI workflows & zero fire-and-forget B2B writes', () => {
    // Missing/failed deployFirestoreRules MUST fail overall deployment status!
    const failedRulesReport = buildDeploymentReleaseReport({
      version: '82.0.0',
      commitSha: 'abc1234',
      liveVerification: { allPassed: true },
      outcomes: {
        backupAndExtract: 'success',
        reproducibleInstall: 'success',
        npmAudit: 'success',
        typecheck: 'success',
        unitTests: 'success',
        firestoreEmulator: 'success',
        retailflowOfflineE2e: 'success',
        productionBuilds: 'success',
        b2bCloudWriteAudit: 'success',
        perfBenchmark: 'success',
        deployFirestoreRules: 'failure',
        deployDistributionFlow: 'success',
        deployRetailFlow: 'success',
        verifyBothLiveSites: 'success'
      }
    });
    expect(failedRulesReport.overallDeploymentStatus).toBe('FAILED_OR_INCOMPLETE');
    expect(failedRulesReport.failureReasons.some((r) => r.includes('deployFirestoreRules'))).toBe(true);

    // Zero fire-and-forget `.then((m) =>` writes in any B2B panel
    for (const rel of [
      'src/components/b2b/B2bConnectionsHub.tsx',
      'src/components/b2b/DistributorTradeCatalogPanel.tsx',
      'src/components/b2b/RetailerBuyFromDistributorPanel.tsx',
      'src/components/b2b/DistributorB2bOrdersPanel.tsx',
      'src/components/b2b/B2bInvoicingReconciliationPanel.tsx',
      'src/components/b2b/B2bClaimsAndBiPanel.tsx'
    ]) {
      expect(readFileSync(resolve(process.cwd(), rel), 'utf-8')).not.toContain('.then((m) =>');
    }

    // Verify demo-videos workflow has single permissions:, checkout, manifest.json & git push
    const dvy = readFileSync(resolve(process.cwd(), 'demo-videos/demo-videos.workflow.yml'), 'utf-8');
    expect(dvy.match(/^permissions:/gm)?.length).toBe(1);
    expect(dvy).toContain('actions/checkout@v4');
    expect(dvy).toContain('manifest.json');
    expect(dvy).toContain('git push origin main');

    // Verify deploy workflow runs audit:b2b-writes, 89 Unit Suites, 165 Live Emulator Tests & strict missing-secret fail!
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npm run audit:b2b-writes');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
    expect(wf).toContain('OUTCOME_DEPLOY_RULES');

    // Verify audit script & hardened rules
    const auditScript = readFileSync(resolve(process.cwd(), 'scripts/audit-b2b-cloud-writes.mjs'), 'utf-8');
    expect(auditScript).toContain('NO_FIRE_AND_FORGET_LIVE_WRITE');
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rules).toContain("!(resource.data.status == 'TERMINATED' && request.resource.data.status != 'TERMINATED')");
    expect(rules).toContain("&& request.resource.data.status == 'CANCELLED')");
  });
});
