import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import {
  clearRetailFlowNavState,
  loadRetailFlowNavState,
  saveRetailFlowNavState
} from '../src/lib/retailFlowNavPersistence';
import { parseTabFromLocationHash } from '../src/hooks/useAppHistoryNavigation';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { TenantOrganisation, UserProfile } from '../src/types/domain';

const RF_OWNER_91: UserProfile = {
  uid: 'rf-owner-91',
  email: 'shop91@retailflow.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'demo-kirana-annapurna',
  branchIds: ['shop-main-01'],
  territoryIds: [],
  active: true
};

const RF_ORG_91: TenantOrganisation = {
  tenantId: 'demo-kirana-annapurna',
  companyName: 'Annapurna Mart',
  ownerUid: 'rf-owner-91',
  ownerEmail: 'shop91@retailflow.in',
  gstin: '29ABCDE1234F1Z5',
  stateCode: '29',
  planId: 'ENTERPRISE',
  status: 'ACTIVE',
  createdAt: '2026-01-01',
  activeUsersCount: 2,
  warehousesCount: 1,
  monthlyInvoicesCount: 25
};

describe('Phase 91 (RetailFlow Independent Menu/Main Scroll, Pull-to-Refresh Screen Persistence & Smart Multi-Device Space Utilization)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
    clearRetailFlowNavState(RF_OWNER_91.tenantId);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Gives Menu screen and Main screen completely independent scroll containers & overscroll isolation without scroll chaining', () => {
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="en"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_91}
          isSuperAdmin={true}
          user={RF_OWNER_91}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onExportData={() => {}}
          onNotify={() => {}}
        />
      );
    });

    const shell = container.querySelector('[data-testid="retailflow-workspace-panel"]');
    const menuRail = container.querySelector('[data-testid="retailflow-left-utility-rail"]');
    const centerMain = container.querySelector('[data-testid="retailflow-center-workspace"]');

    expect(shell?.className).toContain('overflow-hidden');
    expect(shell?.className).toContain('overscroll-y-contain');
    expect(menuRail?.className).toContain('overflow-y-auto');
    expect(menuRail?.className).toContain('rf-independent-scroll');
    expect(centerMain?.className).toContain('overflow-y-auto');
    expect(centerMain?.className).toContain('rf-independent-scroll');

    // Collapsing left menu gives maximum screen space to center workspace on tablets/laptops and expands cleanly back
    const collapseBtn = container.querySelector('[data-testid="retailflow-menu-collapse-btn"]') as HTMLButtonElement;
    expect(collapseBtn).not.toBeNull();
    act(() => { collapseBtn.click(); });
    expect(container.querySelector('[data-testid="retailflow-left-panel-wrapper"]')?.getAttribute('data-menu-collapsed')).toBe('true');
    expect(container.querySelector('[data-testid="retailflow-collapsed-rail"]')).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="retailflow-rail-expand-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="retailflow-left-panel-wrapper"]')?.getAttribute('data-menu-collapsed')).toBe('false');
  });

  it('2. Restores exact active RetailFlow screen, B2B sub-view & menu state after page refresh / accidental pull-to-refresh', () => {
    // Session 1: User navigates to B2B Supplier Bills & Payments (BUY_B2B -> FINANCE) and collapses menu
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="en"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_91}
          isSuperAdmin={true}
          user={RF_OWNER_91}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });

    act(() => {
      (container.querySelector('[data-testid="rf-b2b-card-finance"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="retailflow-workspace-panel"]')?.getAttribute('data-active-view')).toBe('BUY_B2B');

    // Persist scroll positions as if user had scrolled both panes independently
    saveRetailFlowNavState(RF_OWNER_91.tenantId, { mainScrollTop: 240, menuScrollTop: 180 });
    const persisted = loadRetailFlowNavState(RF_OWNER_91.tenantId);
    expect(persisted.viewMode).toBe('BUY_B2B');
    expect(persisted.retailerB2bSubView).toBe('FINANCE');
    expect(persisted.mainScrollTop).toBe(240);
    expect(persisted.menuScrollTop).toBe(180);

    // Simulate page refresh (full unmount + brand-new React mount!)
    act(() => { root.unmount(); });
    root = createRoot(container);
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="en"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_91}
          isSuperAdmin={true}
          user={RF_OWNER_91}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });

    // Returns directly to BUY_B2B instead of dropping back to COUNTER!
    expect(container.querySelector('[data-testid="retailflow-workspace-panel"]')?.getAttribute('data-active-view')).toBe('BUY_B2B');
    expect(container.querySelector('[data-testid="retailflow-active-screen-title"]')?.textContent).toContain('Distributors');
  });

  it('3. Recognizes #retail, #b2bTrade & #suiteHome in URL hash navigation, keeps natural Hinglish & updates CI workflow', () => {
    expect(parseTabFromLocationHash('#retail')).toBe('retail');
    expect(parseTabFromLocationHash('#retail?rfView=PURCHASES')).toBe('retail');
    expect(parseTabFromLocationHash('#b2bTrade')).toBe('b2bTrade');
    expect(parseTabFromLocationHash('#suiteHome')).toBe('suiteHome');

    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_91}
          isSuperAdmin={true}
          user={RF_OWNER_91}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });
    const leftText = container.querySelector('[data-testid="retailflow-left-utility-rail"]')?.textContent || '';
    expect(hasDevanagariScript(leftText)).toBe(true);
    expect(hasRomanHindiWords(leftText)).toBe(false);

    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('overscroll-behavior-y: contain');
    expect(css).toContain('.rf-independent-scroll');

    const wfSrc = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wfSrc).toContain('npx vitest run --config vitest.config.ts');
    expect(wfSrc).toContain('vitest.emulator.config.ts');
  });
});
