import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildB2bConnectionId,
  buildB2bInviteShareLinks,
  canTenantAccessB2bConnection,
  clearLocalB2bConnectionsStore,
  createB2bInvitation,
  finalizeB2bConnectionApproval,
  listConnectionsForTenant,
  loadLocalB2bConnectionsStore,
  respondToB2bInvitation,
  transitionB2bConnectionStatus,
  updateB2bConnectionCommercialTerms
} from '../src/lib/b2bCommerceConnectionsEngine';
import { B2bConnectionsHub } from '../src/components/b2b/B2bConnectionsHub';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bBusinessConnection, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-u1',
  email: 'owner@sharmafmcg.in',
  displayName: 'Sharma Dist Owner',
  role: 'distributor_owner',
  tenantId: 'tenant-dist-1',
  branchIds: ['wh-1'],
  territoryIds: ['south'],
  active: true
};

const RET_USER: UserProfile = {
  uid: 'ret-u1',
  email: 'owner@annapurnakirana.in',
  displayName: 'Annapurna Shop Owner',
  role: 'retail_owner',
  tenantId: 'tenant-ret-1',
  branchIds: ['shop-1'],
  territoryIds: [],
  active: true
};

describe('Phase 74 (B2B Commerce Phases A & B): Architecture, Two-Way Expiring Invitations, Mandatory Two-Party Approval, Commercial Terms & Strict Isolation', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    clearLocalB2bConnectionsStore('ALL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Supports two-way invitations (Distributor->Retailer AND Retailer->Distributor) with QR/WhatsApp links, token checks, expiry guards & mandatory two-party approval', () => {
    // Direction A: Distributor invites Retailer
    const invRes = createB2bInvitation({
      direction: 'DISTRIBUTOR_TO_RETAILER',
      initiatorTenantId: 'tenant-dist-1',
      initiatorBusinessName: 'Sharma FMCG Distributors',
      initiatorCity: 'Bengaluru',
      targetPhoneHint: '9845011223',
      expiryDays: 7,
      createdByUid: 'dist-u1',
      createdByName: 'Sharma Owner',
      todayIso: '2026-12-23'
    });
    expect(invRes.ok).toBe(true);
    if (!invRes.ok) return;
    expect(invRes.invitation.inviteCode).toMatch(/^B2B-DIST-/);
    expect(invRes.invitation.expiresAtIso).toBe('2026-12-30');

    const links = buildB2bInviteShareLinks(invRes.invitation, 'hinglish');
    expect(links.inviteUrl).toContain('https://retailflow-erp.pages.dev/?b2bInvite=');
    expect(links.whatsappUrl).toContain('https://wa.me/919845011223');

    // Wrong token -> BLOCKED
    expect(
      respondToB2bInvitation({
        invitation: invRes.invitation,
        providedToken: 'WRONGTKN',
        responderTenantId: 'tenant-ret-1',
        responderBusinessName: 'Annapurna Kirana',
        responderName: 'Kirana Owner',
        decision: 'ACCEPT',
        nowMs: invRes.invitation.expiresAtMs - 1000
      }).ok
    ).toBe(false);

    // Expired invite -> BLOCKED
    expect(
      respondToB2bInvitation({
        invitation: invRes.invitation,
        providedToken: invRes.invitation.secureToken,
        responderTenantId: 'tenant-ret-1',
        responderBusinessName: 'Annapurna Kirana',
        responderName: 'Kirana Owner',
        decision: 'ACCEPT',
        nowMs: invRes.invitation.expiresAtMs + 60_000
      }).ok
    ).toBe(false);

    // Self-connection -> BLOCKED
    expect(
      respondToB2bInvitation({
        invitation: invRes.invitation,
        providedToken: invRes.invitation.secureToken,
        responderTenantId: 'tenant-dist-1',
        responderBusinessName: 'Sharma Self',
        responderName: 'Owner',
        decision: 'ACCEPT',
        nowMs: invRes.invitation.expiresAtMs - 1000
      }).ok
    ).toBe(false);

    // Step 2: Retailer accepts with valid token -> AWAITING_INITIATOR_APPROVAL
    const accepted = respondToB2bInvitation({
      invitation: invRes.invitation,
      providedToken: invRes.invitation.secureToken,
      responderTenantId: 'tenant-ret-1',
      responderBusinessName: 'Annapurna Kirana Mart',
      responderCity: 'Bengaluru',
      responderName: 'Annapurna Owner',
      decision: 'ACCEPT',
      nowMs: invRes.invitation.expiresAtMs - 1000
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.updatedInvitation.status).toBe('AWAITING_INITIATOR_APPROVAL');

    // Unauthorized party cannot finalize approval -> BLOCKED
    expect(
      finalizeB2bConnectionApproval({
        invitation: accepted.updatedInvitation,
        approverTenantId: 'tenant-ret-1',
        approverUid: 'ret-u1',
        approverName: 'Ret',
        decision: 'APPROVE'
      }).ok
    ).toBe(false);

    // Step 3: Initiator approves -> ACTIVE connection created with full history & audit log!
    const finalized = finalizeB2bConnectionApproval({
      invitation: accepted.updatedInvitation,
      approverTenantId: 'tenant-dist-1',
      approverUid: 'dist-u1',
      approverName: 'Sharma Owner',
      decision: 'APPROVE',
      initialTerms: { creditLimitINR: 75000, paymentTermsDays: 21, deliveryTerritory: 'HSR Route' }
    });
    expect(finalized.ok).toBe(true);
    if (!finalized.ok || !finalized.connection) return;
    expect(finalized.connection.id).toBe(buildB2bConnectionId('tenant-dist-1', 'tenant-ret-1'));
    expect(finalized.connection.status).toBe('ACTIVE');
    expect(finalized.connection.terms.creditLimitINR).toBe(75000);
    expect(finalized.connection.history).toHaveLength(3);

    // Direction B: Retailer invites Distributor -> targets distributionflow-erp.pages.dev!
    const retInv = createB2bInvitation({
      direction: 'RETAILER_TO_DISTRIBUTOR',
      initiatorTenantId: 'tenant-ret-1',
      initiatorBusinessName: 'Annapurna Kirana Mart',
      createdByUid: 'ret-u1',
      createdByName: 'Annapurna Owner',
      todayIso: '2026-12-23'
    });
    expect(retInv.ok).toBe(true);
    if (!retInv.ok) return;
    expect(retInv.invitation.inviteCode).toMatch(/^B2B-RETL-/);
    expect(buildB2bInviteShareLinks(retInv.invitation).inviteUrl).toContain('https://distributionflow-erp.pages.dev/?b2bInvite=');
  });

  it('2. Supports multi-distributor & multi-retailer networks (3 distributors x 5 retailers), enforces distributor-only pricing edits, suspend/terminate & tenant isolation', () => {
    const connections: B2bBusinessConnection[] = [];
    for (let d = 1; d <= 3; d++) {
      for (let r = 1; r <= 5; r++) {
        const inv = createB2bInvitation({
          direction: 'DISTRIBUTOR_TO_RETAILER',
          initiatorTenantId: `demo-dist-${d}`,
          initiatorBusinessName: `Distributor ${d}`,
          createdByUid: `du-${d}`,
          createdByName: `Dist Owner ${d}`,
          dataMode: 'DEMO_SANDBOX',
          todayIso: '2026-12-23'
        });
        if (!inv.ok) continue;
        const acc = respondToB2bInvitation({
          invitation: inv.invitation,
          providedToken: inv.invitation.secureToken,
          responderTenantId: `demo-ret-${r}`,
          responderBusinessName: `Kirana Shop ${r}`,
          responderName: `Shop Owner ${r}`,
          decision: 'ACCEPT',
          nowMs: inv.invitation.expiresAtMs - 1000
        });
        if (!acc.ok) continue;
        const fin = finalizeB2bConnectionApproval({
          invitation: acc.updatedInvitation,
          approverTenantId: `demo-dist-${d}`,
          approverUid: `du-${d}`,
          approverName: `Dist Owner ${d}`,
          decision: 'APPROVE',
          existingConnections: connections
        });
        if (fin.ok && fin.connection) connections.push(fin.connection);
      }
    }

    expect(connections).toHaveLength(15);
    expect(listConnectionsForTenant(connections, 'demo-dist-1', 'DISTRIBUTOR')).toHaveLength(5);
    expect(listConnectionsForTenant(connections, 'demo-ret-1', 'RETAILER')).toHaveLength(3);

    // Tenant Isolation: unrelated tenant CANNOT access conn[0]
    const conn0 = connections[0];
    expect(canTenantAccessB2bConnection('demo-dist-1', conn0)).toBe(true);
    expect(canTenantAccessB2bConnection('demo-ret-1', conn0)).toBe(true);
    expect(canTenantAccessB2bConnection('demo-dist-2', conn0)).toBe(false);
    expect(canTenantAccessB2bConnection('demo-ret-2', conn0)).toBe(false);

    // Commercial Terms: Retailer CANNOT change own credit limit; Distributor CAN!
    expect(
      updateB2bConnectionCommercialTerms({
        connection: conn0,
        actorTenantId: 'demo-ret-1',
        actorUid: 'ru-1',
        actorName: 'Retailer',
        patch: { creditLimitINR: 999999 }
      }).ok
    ).toBe(false);

    const termsOk = updateB2bConnectionCommercialTerms({
      connection: conn0,
      actorTenantId: 'demo-dist-1',
      actorUid: 'du-1',
      actorName: 'Dist Owner 1',
      patch: { creditLimitINR: 120000, paymentTermsDays: 30, priceListName: 'VIP Kirana Rates' },
      reason: 'Prompt payer upgrade'
    });
    expect(termsOk.ok).toBe(true);
    if (!termsOk.ok) return;
    expect(termsOk.updatedConnection.terms.creditLimitINR).toBe(120000);

    // Suspend -> Reactivate -> Terminate -> Cannot reactivate terminated!
    const susp = transitionB2bConnectionStatus({
      connection: termsOk.updatedConnection,
      actorTenantId: 'demo-dist-1',
      actorUid: 'du-1',
      actorName: 'Dist Owner 1',
      nextStatus: 'SUSPENDED',
      reason: 'Payment overdue beyond 30 days'
    });
    expect(susp.ok).toBe(true);
    if (!susp.ok) return;
    expect(susp.updatedConnection.status).toBe('SUSPENDED');

    const term = transitionB2bConnectionStatus({
      connection: susp.updatedConnection,
      actorTenantId: 'demo-ret-1',
      actorUid: 'ru-1',
      actorName: 'Shop Owner 1',
      nextStatus: 'TERMINATED',
      reason: 'Switched to local supplier'
    });
    expect(term.ok).toBe(true);
    if (!term.ok) return;
    expect(term.updatedConnection.status).toBe('TERMINATED');
    expect(
      transitionB2bConnectionStatus({
        connection: term.updatedConnection,
        actorTenantId: 'demo-dist-1',
        actorUid: 'du-1',
        actorName: 'Dist Owner 1',
        nextStatus: 'ACTIVE',
        reason: 'Trying to reactivate terminated link'
      }).ok
    ).toBe(false);
  });

  it('3. Renders B2bConnectionsHub cleanly in Hinglish & English (zero Roman Hindi), isolates DEMO_SANDBOX from LIVE, and verifies Architecture Doc & Firestore Rules', () => {
    act(() => {
      root.render(
        <B2bConnectionsHub
          role="RETAILER"
          user={RET_USER}
          businessName="Annapurna Kirana Mart"
          lang="hinglish"
          demoMode={true}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-connections-hub"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);

    // Creating a demo invite stays strictly in DEMO_SANDBOX store — LIVE store stays empty!
    act(() => {
      (container.querySelector('[data-testid="b2b-create-invite-btn"]') as HTMLButtonElement).click();
    });
    expect(loadLocalB2bConnectionsStore('DEMO_SANDBOX').invitations).toHaveLength(1);
    expect(loadLocalB2bConnectionsStore('LIVE').invitations).toHaveLength(0);

    // Distributor view renders cleanly
    act(() => {
      root.render(
        <B2bConnectionsHub
          role="DISTRIBUTOR"
          user={DIST_USER}
          businessName="Sharma FMCG Distributors"
          lang="en"
          demoMode={false}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-hub-mode-badge"]')?.textContent).toContain('LIVE');

    // Verify Phase A Architecture doc, Firestore rules & Vite exclusion!
    const archDoc = readFileSync(resolve(process.cwd(), 'B2B_COMMERCE_ARCHITECTURE_AND_COMPATIBILITY.md'), 'utf-8');
    expect(archDoc).toContain('COMPLETE-BACKUP-PRE-B2B-COMMERCE-v73.0.1.zip');
    expect(archDoc).toContain('b2b_connections');
    expect(archDoc).toContain('b2b_invitations');

    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /b2b_invitations/{inviteCode}');
    expect(rulesSrc).toContain('match /b2b_connections/{connectionId}');
    expect(rulesSrc).toContain('match /b2b_audit_logs/{auditId}');

    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('B2bConnectionsHub');
    expect(viteCfg).toContain('storageB2bCommerceService');
  });
});
