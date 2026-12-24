import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  listIncomingInvitesForUser,
  respondToB2bInvitation,
  saveLocalB2bConnectionsStore
} from '../src/lib/b2bCommerceConnectionsEngine';
import {
  buildRetailerMasterFromB2bConnection,
  DEFAULT_B2B_KYC_REQUIREMENTS,
  isValidIndianIfsc,
  isValidIndianPan,
  isValidIndianPincode,
  validateB2bCommercialKycProfile
} from '../src/lib/b2bKycOnboardingEngine';
import {
  clearPendingB2bDeepLink,
  parseB2bInviteFromSearch,
  readPendingB2bDeepLink,
  storePendingB2bDeepLink
} from '../src/lib/b2bInviteDeepLink';
import { B2bConnectionsHub } from '../src/components/b2b/B2bConnectionsHub';
import { SalesOrderPortalPanel } from '../src/components/SalesOrderPortalPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import type { B2bCommercialKycProfile, BranchWarehouse, Retailer, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-83',
  email: 'dist83@deccanfmcg.in',
  displayName: 'Deccan Owner',
  role: 'distributor_owner',
  tenantId: 'demo-dist-83',
  branchIds: ['wh-83'],
  territoryIds: ['south'],
  active: true
};

const RET_USER: UserProfile = {
  uid: 'ret-83',
  email: 'shop83@annapurnakirana.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'demo-ret-83',
  branchIds: ['shop-83'],
  territoryIds: [],
  active: true
};

const SELLER_BRANCH: BranchWarehouse = {
  id: 'wh-83',
  name: 'Main Depot',
  code: 'WH83',
  type: 'warehouse',
  city: 'Bengaluru',
  stateCode: '29',
  active: true
};

function makeValidKyc(): B2bCommercialKycProfile {
  return {
    firmLegalName: 'Annapurna Kirana Mart',
    tradeShopName: 'Annapurna Supermart',
    entityConstitution: 'PROPRIETORSHIP',
    ownerContactName: 'Ramesh Gupta',
    mobile: '9845012345',
    email: 'shop83@annapurnakirana.in',
    incomeTaxPan: 'ABCDE1234F',
    gstRegistered: true,
    gstin: '29AABCR4101H1ZO',
    tradeLicenceNumber: 'KA-BLR-2026-991',
    billingAddress: '12 Main Road, HSR Layout Sector 2',
    deliveryAddress: '12 Main Road, HSR Layout Sector 2',
    city: 'Bengaluru',
    stateCode: '29',
    pincode: '560102',
    bankAccountHolderName: 'Annapurna Kirana Mart',
    bankName: 'State Bank of India',
    bankAccountNumber: '123456789012',
    bankIfscCode: 'SBIN0001234',
    upiId: 'annapurna@sbi',
    documents: [
      {
        id: 'doc-pan-1',
        docType: 'PAN_CARD',
        label: 'PAN Card Photo',
        fileName: 'pan-card.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 240,
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        uploadedAtIst: '2026-12-24T22:00:00+05:30'
      },
      {
        id: 'doc-gst-1',
        docType: 'GST_CERTIFICATE',
        label: 'GST Registration Certificate',
        fileName: 'gst-cert.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 280,
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        uploadedAtIst: '2026-12-24T22:00:00+05:30'
      },
      {
        id: 'doc-other-1',
        docType: 'OTHER_DOCUMENT',
        label: 'Shop Rental Agreement',
        fileName: 'rent.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 310,
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
        uploadedAtIst: '2026-12-24T22:00:00+05:30'
      }
    ],
    submittedAtIst: '2026-12-24T22:00:00+05:30',
    submittedBy: 'Ramesh Gupta'
  };
}

describe('Phase 83 (Zero-Masters B2B Invites, Commercial KYC & Documents, Two-Way Inbox & ?b2bInvite Deep-Link Auto-Prefill)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearPendingB2bDeepLink();
    clearLocalB2bConnectionsStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
    clearPendingB2bDeepLink();
  });

  it('1. Validates Indian Commercial KYC (PAN, GSTIN checksum, Bank A/C, IFSC, Pincode & required doc uploads) and auto-builds a Masters Retailer on approval', () => {
    expect(isValidIndianPan('ABCDE1234F')).toBe(true);
    expect(isValidIndianPan('INVALID123')).toBe(false);
    expect(isValidIndianIfsc('SBIN0001234')).toBe(true);
    expect(isValidIndianIfsc('BADIFSC')).toBe(false);
    expect(isValidIndianPincode('560102')).toBe(true);
    expect(isValidIndianPincode('056102')).toBe(false);

    const kyc = makeValidKyc();
    const ok = validateB2bCommercialKycProfile(kyc, DEFAULT_B2B_KYC_REQUIREMENTS, 'en');
    expect(ok.ok).toBe(true);

    // Missing PAN photo must fail validation when requirePanDetails=true
    const missingPanDoc = validateB2bCommercialKycProfile(
      { ...kyc, documents: kyc.documents.filter((d) => d.docType !== 'PAN_CARD') },
      DEFAULT_B2B_KYC_REQUIREMENTS,
      'hinglish'
    );
    expect(missingPanDoc.ok).toBe(false);
    if (!missingPanDoc.ok) {
      expect(hasDevanagariScript(missingPanDoc.errors[0])).toBe(true);
      expect(hasRomanHindiWords(missingPanDoc.errors[0])).toBe(false);
    }

    // Complete 3-step onboarding carries KYC onto connection & auto-builds a ready Retailer master!
    const inv = createB2bInvitation({
      direction: 'DISTRIBUTOR_TO_RETAILER',
      initiatorTenantId: DIST_USER.tenantId,
      initiatorBusinessName: 'Deccan Sunrise FMCG',
      targetEmailHint: RET_USER.email,
      requestedKycFields: DEFAULT_B2B_KYC_REQUIREMENTS,
      createdByUid: DIST_USER.uid,
      createdByName: DIST_USER.displayName,
      dataMode: 'DEMO_SANDBOX',
      todayIso: '2026-12-24'
    });
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;

    const acc = respondToB2bInvitation({
      invitation: inv.invitation,
      providedToken: inv.invitation.secureToken,
      responderTenantId: RET_USER.tenantId,
      responderBusinessName: kyc.firmLegalName,
      responderName: RET_USER.displayName,
      responderKyc: kyc,
      decision: 'ACCEPT',
      nowMs: inv.invitation.expiresAtMs - 1000
    });
    expect(acc.ok).toBe(true);
    if (!acc.ok) return;
    expect(acc.updatedInvitation.responderKyc?.incomeTaxPan).toBe('ABCDE1234F');
    expect(acc.updatedInvitation.responderKyc?.documents).toHaveLength(3);

    const fin = finalizeB2bConnectionApproval({
      invitation: acc.updatedInvitation,
      approverTenantId: DIST_USER.tenantId,
      approverUid: DIST_USER.uid,
      approverName: DIST_USER.displayName,
      decision: 'APPROVE'
    });
    expect(fin.ok && Boolean(fin.connection)).toBe(true);
    if (!fin.ok || !fin.connection) return;
    expect(fin.connection.retailerKyc?.bankIfscCode).toBe('SBIN0001234');

    const masterRet: Retailer = buildRetailerMasterFromB2bConnection(fin.connection, fin.connection.retailerKyc);
    expect(masterRet.name).toBe('Annapurna Kirana Mart');
    expect(masterRet.gstin).toBe('29AABCR4101H1ZO');
    expect(masterRet.phone).toBe('9845012345');
    expect(masterRet.city).toBe('Bengaluru');
    expect(masterRet.detailsPending).toBe(false);
  });

  it('2. Supports Two-Way Incoming Invites Inbox (Distributor sees Retailer invites & vice versa) + Accept / Decline + Deep-Link ?b2bInvite auto-prefill', () => {
    // Retailer sends invite TO Distributor's email
    const retToDist = createB2bInvitation({
      direction: 'RETAILER_TO_DISTRIBUTOR',
      initiatorTenantId: RET_USER.tenantId,
      initiatorBusinessName: 'Annapurna Kirana Mart',
      targetEmailHint: DIST_USER.email,
      createdByUid: RET_USER.uid,
      createdByName: RET_USER.displayName,
      dataMode: 'DEMO_SANDBOX',
      todayIso: '2026-12-24'
    });
    if (!retToDist.ok) throw new Error(retToDist.error);

    // Distributor sees it in inbox; unrelated tenant does NOT
    const distInbox = listIncomingInvitesForUser(
      [retToDist.invitation],
      { tenantId: DIST_USER.tenantId, email: DIST_USER.email, role: 'DISTRIBUTOR' },
      retToDist.invitation.expiresAtMs - 1000
    );
    expect(distInbox).toHaveLength(1);
    const strangerInbox = listIncomingInvitesForUser(
      [retToDist.invitation],
      { tenantId: 'other-dist', email: 'other@dist.in', role: 'DISTRIBUTOR' },
      retToDist.invitation.expiresAtMs - 1000
    );
    expect(strangerInbox).toHaveLength(0);

    // Save into DEMO_SANDBOX store and render Distributor B2bConnectionsHub -> Inbox appears with Fill KYC & Accept + Decline!
    saveLocalB2bConnectionsStore('DEMO_SANDBOX', {
      invitations: [retToDist.invitation],
      connections: [],
      auditLogs: []
    });

    // Also test deep-link parsing & auto-prefill
    const parsed = parseB2bInviteFromSearch('?b2bInvite=B2B-DIST-83TEST&t=TOK83XYZ');
    expect(parsed).toEqual({ inviteCode: 'B2B-DIST-83TEST', secureToken: 'TOK83XYZ' });
    storePendingB2bDeepLink(parsed!);
    expect(readPendingB2bDeepLink()?.inviteCode).toBe('B2B-DIST-83TEST');

    act(() => {
      root.render(
        <B2bConnectionsHub
          role="DISTRIBUTOR"
          user={DIST_USER}
          businessName="Deccan Sunrise FMCG"
          lang="hinglish"
          demoMode={true}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-incoming-invites-inbox"]')).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-inbox-accept-${retToDist.invitation.inviteCode}"]`)).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-inbox-decline-${retToDist.invitation.inviteCode}"]`)).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-deeplink-prefilled-banner"]')).not.toBeNull();
    expect((container.querySelector('[data-testid="b2b-accept-code-input"]') as HTMLInputElement).value).toBe('B2B-DIST-83TEST');
    expect((container.querySelector('[data-testid="b2b-accept-token-input"]') as HTMLInputElement).value).toBe('TOK83XYZ');
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Tapping Fill KYC & Accept opens the KYC modal cleanly!
    act(() => {
      (container.querySelector(`[data-testid="b2b-inbox-accept-${retToDist.invitation.inviteCode}"]`) as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="b2b-kyc-submit-modal"]')).not.toBeNull();
  });

  it('3. Allows a brand-new Distributor with ZERO Retailers and ZERO Product SKUs in Masters to immediately open B2B Retailer Network & send invites', () => {
    act(() => {
      root.render(
        <SalesOrderPortalPanel
          user={DIST_USER}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={SELLER_BRANCH}
          retailers={[]}
          products={[]}
          batches={[]}
          schemes={[]}
          salesOrders={[]}
          invoices={[]}
          onSaveOrder={() => {}}
          onConvertToInvoice={async () => null}
          onQuickCreateRetailer={() => {}}
          onNotify={() => {}}
        />
      );
    });
    // Trade portal bar + Manage Connected Retailers button MUST render even with 0 retailers and 0 SKUs!
    expect(container.querySelector('[data-testid="df-toggle-b2b-network-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sop-no-masters-notice"]')).not.toBeNull();

    // Verify firestore.rules, Vite exclusions & CI workflow v83 sync
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rules).toContain("resource.data.targetEmailHint == request.auth.token.email.lower()");
    expect(rules).toContain("isTenantMember(resource.data.targetTenantIdHint)");
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('b2bKycOnboardingEngine');
    expect(viteCfg).toContain('B2bKycOnboardingModal');
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
  });
});
