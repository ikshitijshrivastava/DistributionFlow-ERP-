import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { ZeroTrainingChromeHost } from '../src/components/ZeroTrainingChromeHost';
import type { TenantOrganisation, UserProfile } from '../src/types/domain';

const RF_OWNER_92: UserProfile = {
  uid: 'rf-owner-92',
  email: 'shop92@retailflow.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'demo-kirana-annapurna',
  branchIds: ['shop-main-01'],
  territoryIds: [],
  active: true
};

const RF_ORG_92: TenantOrganisation = {
  tenantId: 'demo-kirana-annapurna',
  companyName: 'Annapurna Mart',
  ownerUid: 'rf-owner-92',
  ownerEmail: 'shop92@retailflow.in',
  gstin: '29ABCDE1234F1Z5',
  stateCode: '29',
  planId: 'ENTERPRISE',
  status: 'ACTIVE',
  createdAt: '2026-01-01',
  activeUsersCount: 2,
  warehousesCount: 1,
  monthlyInvoicesCount: 25
};

describe('Phase 92 (Mobile Phone Action-First UI: Collapsible Header Tools, Single-Row Menu Strip, Zero Duplicate Controls & Safe Bottom Feedback)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    window.sessionStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Eliminates duplicate Ready-for-Offline & Show-Me-How buttons in standalone RetailFlow mode and keeps center title bar non-sticky on phones', () => {
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="en"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_92}
          isSuperAdmin={true}
          user={RF_OWNER_92}
          standaloneMode={true}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });

    // Standalone mode must NOT duplicate OfflineReadyBadge or ShowMeHowClipButton inside the center workspace header
    expect(container.querySelector('[data-testid="offline-ready-badge"]')).toBeNull();
    expect(container.querySelector('[data-testid="retailflow-mobile-compact-bar"]')).not.toBeNull();

    // Center header uses md:sticky (NOT sticky on phone < md) so scrolled forms never clip behind a tall bar
    const centerHdr = container.querySelector('[data-testid="retailflow-center-header"]');
    expect(centerHdr?.className).toContain('md:sticky');
    expect(centerHdr?.className).not.toMatch(/(?:^|\s)sticky(?:\s|$)/);

    // Compact mobile toggle opens and closes the collapsible menu drawer cleanly
    const toggleBtn = container.querySelector('[data-testid="retailflow-mobile-utilities-toggle"]') as HTMLButtonElement;
    expect(toggleBtn.getAttribute('data-compact-touch')).toBe('true');
    act(() => { toggleBtn.click(); });
    expect(container.querySelector('[data-testid="retailflow-left-utility-rail"]')?.className).toContain('flex');
    act(() => { toggleBtn.click(); });
    expect(container.querySelector('[data-testid="retailflow-left-utility-rail"]')?.className).toContain('hidden');
  });

  it('2. Positions floating Feedback widget safely above the mobile bottom navigation bar (fab-safe-bottom) so Home tab is never blocked', () => {
    act(() => {
      root.render(
        <ZeroTrainingChromeHost
          user={RF_OWNER_92}
          lang="en"
          companyName="Annapurna Mart"
          isHomeScreen={false}
          onNavigate={() => {}}
          onNotify={() => {}}
        />
      );
    });

    const fbHost = container.querySelector('[data-testid="floating-feedback-host"]');
    expect(fbHost).not.toBeNull();
    expect(fbHost?.className).toContain('fab-safe-bottom');
    expect(fbHost?.className).not.toMatch(/(?:^|\s)bottom-4(?:\s|$)/);
  });

  it('3. Verifies RetailFlowCashierApp uses collapsible phone header tools drawer, compact Demo bar & standaloneMode={true}', () => {
    const rfcaSrc = readFileSync(resolve(process.cwd(), 'src/RetailFlowCashierApp.tsx'), 'utf-8');
    expect(rfcaSrc).toContain('data-testid="retailflow-header-tools-toggle"');
    expect(rfcaSrc).toContain('data-testid="retailflow-header-tools-drawer"');
    expect(rfcaSrc).toContain('standaloneMode={true}');
    const wfSrc = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wfSrc).toContain('npx vitest run --config vitest.config.ts');
    expect(wfSrc).toContain('vitest.emulator.config.ts');
  });
});
