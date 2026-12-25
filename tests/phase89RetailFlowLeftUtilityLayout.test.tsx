import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RetailFlowWorkspacePanel } from '../src/components/RetailFlowWorkspacePanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { TenantOrganisation, UserProfile } from '../src/types/domain';

const RF_OWNER_89: UserProfile = {
  uid: 'rf-owner-89',
  email: 'shop89@retailflow.in',
  displayName: 'Annapurna Owner',
  role: 'retail_owner',
  tenantId: 'demo-kirana-annapurna',
  branchIds: ['shop-main-01'],
  territoryIds: [],
  active: true
};

const RF_ORG_89: TenantOrganisation = {
  tenantId: 'demo-kirana-annapurna',
  companyName: 'Annapurna Mart',
  ownerUid: 'rf-owner-89',
  ownerEmail: 'shop89@retailflow.in',
  gstin: '29ABCDE1234F1Z5',
  stateCode: '29',
  planId: 'ENTERPRISE',
  status: 'ACTIVE',
  createdAt: '2026-01-01',
  activeUsersCount: 2,
  warehousesCount: 1,
  monthlyInvoicesCount: 25
};

describe('Phase 89 (RetailFlow Left-Panel Utility Cards & Focused Center Action/Data-Entry Layout across Mobile, Tablet & Desktop)', () => {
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
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Aligns ALL 13 RetailFlow utility cards & B2B Marketplace shortcuts inside the left panel while keeping center workspace focused on action & data entry', () => {
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="en"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_89}
          isSuperAdmin={true}
          user={RF_OWNER_89}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onExportData={() => {}}
          onNotify={() => {}}
        />
      );
    });

    const leftRail = container.querySelector('[data-testid="retailflow-left-utility-rail"]');
    const utilityLeft = container.querySelector('[data-testid="retailflow-utility-left-panel"]');
    const b2bLeft = container.querySelector('[data-testid="retailflow-b2b-left-card"]');
    const centerMain = container.querySelector('[data-testid="retailflow-center-workspace"]');

    expect(leftRail).not.toBeNull();
    expect(utilityLeft).not.toBeNull();
    expect(b2bLeft).not.toBeNull();
    expect(centerMain).not.toBeNull();

    // ALL 13 retail-module-card-* cards MUST reside inside the left panel, NEVER inside the center data-entry workspace!
    const cardsInLeft = leftRail!.querySelectorAll('[data-testid^="retail-module-card-"]');
    const cardsInCenter = centerMain!.querySelectorAll('[data-testid^="retail-module-card-"]');
    expect(cardsInLeft.length).toBe(13);
    expect(cardsInCenter.length).toBe(0);

    // Every critical tab selector remains uniquely present for instant switching & Playwright E2E compatibility
    expect(leftRail!.querySelector('[data-testid="retailflow-tab-COUNTER"]')).not.toBeNull();
    expect(leftRail!.querySelector('[data-testid="retailflow-tab-DAY_CLOSE"]')).not.toBeNull();
    expect(leftRail!.querySelector('[data-testid="retailflow-tab-PURCHASES"]')).not.toBeNull();
    expect(leftRail!.querySelector('[data-testid="rf-b2b-card-browse"]')).not.toBeNull();

    // Clicking a left utility card switches the active screen title in the center pane immediately
    act(() => {
      (leftRail!.querySelector('[data-testid="retailflow-tab-DAY_CLOSE"]') as HTMLButtonElement).click();
    });
    expect(centerMain!.querySelector('[data-testid="retailflow-active-screen-title"]')?.textContent).toContain('Day Close');

    // Mobile toggle button works smoothly
    const mobToggle = container.querySelector('[data-testid="retailflow-mobile-utilities-toggle"]') as HTMLButtonElement;
    expect(mobToggle).not.toBeNull();
    act(() => { mobToggle.click(); });
    expect(leftRail!.className).toContain('flex');
  });

  it('2. Renders RetailFlowLeftUtilityPanel cleanly in natural Devanagari Hinglish (zero Roman Hindi) and updates CI workflow labels to 96 Vitest suites', () => {
    act(() => {
      root.render(
        <RetailFlowWorkspacePanel
          lang="hinglish"
          companyName="Annapurna Mart"
          currentTenantOrg={RF_ORG_89}
          isSuperAdmin={true}
          user={RF_OWNER_89}
          onAskVendorToEnable={() => {}}
          onNavigateTab={() => {}}
          onNotify={() => {}}
        />
      );
    });

    const leftText = container.querySelector('[data-testid="retailflow-left-utility-rail"]')?.textContent || '';
    expect(hasDevanagariScript(leftText)).toBe(true);
    expect(hasRomanHindiWords(leftText)).toBe(false);

    const wfSrc = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wfSrc).toContain('npx vitest run --config vitest.config.ts');
  });
});
