import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { B2bCloudSyncStatusBanner } from '../src/components/b2b/B2bCloudSyncStatusBanner';
import { B2bHistoricalRequestsPanel } from '../src/components/b2b/B2bHistoricalRequestsPanel';
import { B2bTradeHubPanel } from '../src/components/b2b/B2bTradeHubPanel';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { buildEntitledNavigationGroups } from '../src/lib/appNavigationBuilder';
import { clearLocalB2bConnectionsStore, createB2bInvitation } from '../src/lib/b2bCommerceConnectionsEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { B2bAuditLogEntry, BranchWarehouse, UserProfile } from '../src/types/domain';

const DIST_USER: UserProfile = {
  uid: 'dist-84',
  email: 'dist84@deccanfmcg.in',
  displayName: 'Deccan Owner',
  role: 'distributor_owner',
  tenantId: 'demo-dist-84',
  branchIds: ['wh-84'],
  territoryIds: ['south'],
  active: true
};

const RET_USER: UserProfile = {
  uid: 'ret-84',
  email: 'shop84@kirana.in',
  displayName: 'Kirana Owner',
  role: 'retail_owner',
  tenantId: 'demo-ret-84',
  branchIds: ['shop-84'],
  territoryIds: [],
  active: true
};

const BRANCH_84: BranchWarehouse = {
  id: 'wh-84',
  name: 'Main Depot',
  code: 'WH84',
  type: 'warehouse',
  city: 'Bengaluru',
  stateCode: '29',
  active: true
};

describe('Phase 84 (Zero Read-After-Write Firestore Tx, Responsive Auto-Alignment & Separate Left-Panel B2B Hub for Distributor & Retailer)', () => {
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

  it('1. Verifies ZERO Firestore runTransaction read-after-write defects in storageB2bCommerceService.ts & enforces CI audit rule', () => {
    const svc = readFileSync(resolve(process.cwd(), 'src/lib/storageB2bCommerceService.ts'), 'utf-8');
    const lines = svc.split('\n');
    let inTx = false;
    let depth = 0;
    let sawWrite = false;
    for (const raw of lines) {
      const line = raw.split('//')[0];
      if (line.includes('runTransaction') && line.includes('=>')) {
        inTx = true;
        depth = (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
        sawWrite = false;
        continue;
      }
      if (inTx) {
        depth += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
        if (/\btx\.(set|update|delete)\s*\(/.test(line)) sawWrite = true;
        if (/\btx\.get\s*\(/.test(line)) {
          expect(sawWrite).toBe(false);
        }
        if (depth <= 0) inTx = false;
      }
    }

    const auditScript = readFileSync(resolve(process.cwd(), 'scripts/audit-b2b-cloud-writes.mjs'), 'utf-8');
    expect(auditScript).toContain('FIRESTORE_TX_READS_BEFORE_WRITES');
  });

  it('2. Renders non-truncated wrapping error messages in B2bCloudSyncStatusBanner and full Historical Requests & Commercial Actions ledger', () => {
    const longError = 'Firestore transactions require all reads to be executed before all writes — full diagnostic message must never clip on tablet.';
    act(() => {
      root.render(
        <B2bCloudSyncStatusBanner
          dataMode="LIVE"
          syncState={{ status: 'SYNC_FAILED', messageEn: longError, messageHinglish: longError }}
          lang="en"
          onRetry={() => {}}
        />
      );
    });
    const bannerHtml = container.innerHTML;
    expect(bannerHtml).toContain('break-words');
    expect(bannerHtml).not.toContain('class="truncate"');
    expect(container.textContent).toContain(longError);

    const inv1 = createB2bInvitation({
      direction: 'DISTRIBUTOR_TO_RETAILER',
      initiatorTenantId: DIST_USER.tenantId,
      initiatorBusinessName: 'Deccan Sunrise FMCG',
      targetBusinessNameHint: 'Retail Test Outlet',
      createdByUid: DIST_USER.uid,
      createdByName: DIST_USER.displayName,
      dataMode: 'DEMO_SANDBOX',
      todayIso: '2026-12-24'
    });
    if (!inv1.ok) throw new Error(inv1.error);
    const audits: B2bAuditLogEntry[] = [
      {
        id: 'aud-84-1',
        timestampIst: '2026-12-24T22:45:00+05:30',
        actorTenantId: DIST_USER.tenantId,
        actorUid: DIST_USER.uid,
        actorName: DIST_USER.displayName,
        action: 'APPROVED',
        distributorTenantId: DIST_USER.tenantId,
        retailerTenantId: RET_USER.tenantId,
        summary: 'Approved Retail Test Outlet connection',
        dataMode: 'DEMO_SANDBOX'
      }
    ];

    act(() => {
      root.render(
        <B2bHistoricalRequestsPanel
          tenantId={DIST_USER.tenantId}
          invitations={[inv1.invitation]}
          auditLogs={audits}
          lang="hinglish"
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-historical-requests-panel"]')).not.toBeNull();
    expect(container.querySelector(`[data-testid="b2b-hist-row-${inv1.invitation.inviteCode}"]`)).not.toBeNull();
    expect(container.textContent).toContain('Approved Retail Test Outlet connection');
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('3. Provides separate Left-Panel B2B Trade Hub card for BOTH Distributor & Retailer while keeping 6 sidebarGroups intact and universal layout responsive', () => {
    // 3a. Entitled nav includes b2bTrade while keeping exact 6 sidebarGroups for backward compatibility
    const nav = buildEntitledNavigationGroups({
      user: DIST_USER,
      lang: 'en',
      isSuperAdmin: false,
      currentTenantOrg: null
    });
    expect(nav.sidebarGroups).toHaveLength(6);
    expect(nav.allowedTabsSet.has('b2bTrade')).toBe(true);

    // 3b. Distributor B2B Trade Hub renders dedicated left-panel card
    act(() => {
      root.render(
        <B2bTradeHubPanel
          role="DISTRIBUTOR"
          user={DIST_USER}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          branches={[BRANCH_84]}
          products={[]}
          batches={[]}
          lang="hinglish"
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="b2b-hub-left-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-hub-nav-CONNECTIONS"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-hub-nav-ORDERS"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="b2b-hub-nav-FINANCE"]')).not.toBeNull();

    // 3c. Retailer RetailFlowWorkspacePanel renders its own dedicated left-panel B2B Trade Network card!
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Kirana Test Shop"
          currentTenantOrg={null}
          user={RET_USER}
          products={[]}
          batches={[]}
          branches={[BRANCH_84]}
          onAskVendorToEnable={async () => {}}
          onNavigateTab={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="retailflow-b2b-left-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rf-b2b-card-connections"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rf-b2b-card-browse"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rf-b2b-card-finance"]')).not.toBeNull();

    // 3d. Verify CSS global guard, App overflow-x-auto, Vite exclusion & v84 CI workflow
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('Universal Auto-Alignment Guard');
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('overflow-x-auto');
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('B2bTradeHubPanel');
    expect(viteCfg).toContain('B2bHistoricalRequestsPanel');
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).toContain('vitest.emulator.config.ts');
  });
});
