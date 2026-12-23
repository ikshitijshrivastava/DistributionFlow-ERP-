import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { toFriendlyOneSentenceError } from '../src/lib/friendlyErrorEngine';
import { RetailHardeningPanel } from '../src/components/retail/RetailHardeningPanel';
import { RetailDemoDataPackPanel } from '../src/components/retail/RetailDemoDataPackPanel';
import { TeamManagementPanel } from '../src/components/TeamManagementPanel';
import { loadThreeShopDemoSandbox, resetThreeShopDemoSandbox } from '../src/lib/retailThreeShopDemoPack';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { BranchWarehouse, UserProfile } from '../src/types/domain';

const SHOP_OWNER: UserProfile = {
  uid: 'owner-ux-73',
  email: 'owner@kirana.in',
  displayName: 'Ramesh Owner',
  role: 'distributor_owner',
  tenantId: 'tenant-ux-73',
  branchIds: ['br-hq-01'],
  territoryIds: [],
  active: true
};

const STAFF_MEMBER: UserProfile = {
  uid: 'staff-ux-73',
  email: 'staff@kirana.in',
  displayName: 'Vikram Cashier',
  role: 'retail_cashier',
  tenantId: 'tenant-ux-73',
  branchIds: ['br-hq-01'],
  territoryIds: [],
  active: true
};

const BRANCHES: BranchWarehouse[] = [
  { id: 'br-hq-01', name: 'Main Shop', code: 'HQ', type: 'shop', city: 'Bengaluru', stateCode: '29', active: true }
];

describe('Phase 73: Final Usability Polish, Safe Confirmations, Shopkeeper Friendly Errors & Unified Documentation Audit', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
    resetThreeShopDemoSandbox();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root.unmount(); });
    container.remove();
  });

  it('1. Translates all 6 newly audited shopkeeper POS/return/credit/Day-Close/split errors into calm English & Devanagari Hinglish', () => {
    const cases = [
      'Over-return blocked for "Lux Soap": requested 3, remaining 2',
      'Cannot void a bill after a partial return',
      'Credit limit exceeded for this Khata customer',
      'Day Close for 2026-12-23 is already locked',
      'Split cash and UPI tender mismatch — must equal bill total',
      'Cross-site till conflict detected on retailflow'
    ];
    for (const raw of cases) {
      const en = toFriendlyOneSentenceError(raw, 'en');
      const hi = toFriendlyOneSentenceError(raw, 'hinglish');
      expect(en.text.length).toBeGreaterThan(20);
      expect(en.text).not.toMatch(/ERR|HTTP|FirebaseError/i);
      expect(hasDevanagariScript(hi.text)).toBe(true);
      expect(hasRomanHindiWords(hi.text)).toBe(false);
    }
  });

  it('2. Protects destructive actions with tablet-friendly inline safe confirmations & 1-tap Undo Demo Reset', () => {
    // (a) Customer PII Erase requires two-step inline confirmation (does NOT erase on first accidental tap!)
    act(() => {
      root.render(
        <RetailHardeningPanel
          user={SHOP_OWNER}
          lang="hinglish"
          unsyncedBillsCount={0}
          onNotify={() => {}}
        />
      );
    });
    expect(container.querySelector('[data-testid="privacy-delete-confirm-box"]')).toBeNull();
    act(() => { (container.querySelector('[data-testid="privacy-delete-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="privacy-delete-confirm-box"]')).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
    act(() => { (container.querySelector('[data-testid="privacy-delete-cancel-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="privacy-delete-confirm-box"]')).toBeNull();

    // (b) Demo Reset offers instant 1-tap Restore Demo Pack recovery!
    act(() => {
      root.render(<RetailDemoDataPackPanel lang="hinglish" />);
    });
    act(() => { (container.querySelector('[data-testid="retail-demo-data-import-btn"]') as HTMLButtonElement).click(); });
    expect(loadThreeShopDemoSandbox()).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="retail-demo-data-reset-btn"]') as HTMLButtonElement).click(); });
    expect(loadThreeShopDemoSandbox()).toBeNull();
    expect(container.querySelector('[data-testid="retail-demo-undo-reset-banner"]')).not.toBeNull();
    act(() => { (container.querySelector('[data-testid="retail-demo-undo-reset-btn"]') as HTMLButtonElement).click(); });
    expect(loadThreeShopDemoSandbox()).not.toBeNull();

    // (c) Team Suspend opens inline Safe Confirm modal instead of browser window.confirm!
    const updatedMembers: UserProfile[] = [];
    act(() => {
      root.render(
        <TeamManagementPanel
          user={SHOP_OWNER}
          companyName="Annapurna Distributors"
          branches={BRANCHES}
          teamMembers={[SHOP_OWNER, STAFF_MEMBER]}
          invites={[]}
          maxUsersAllowed={10}
          onCreateInvite={async () => {}}
          onRevokeInvite={async () => {}}
          onUpdateMember={async (m) => { updatedMembers.push(m); }}
          onNotify={() => {}}
        />
      );
    });
    const suspendBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Suspend'));
    expect(suspendBtn).toBeDefined();
    act(() => { suspendBtn?.click(); });
    expect(container.querySelector('[data-testid="team-suspend-confirm-modal"]')).not.toBeNull();
    expect(updatedMembers).toHaveLength(0);
    act(() => { (container.querySelector('[data-testid="team-suspend-confirm-btn"]') as HTMLButtonElement).click(); });
    expect(updatedMembers).toHaveLength(1);
    expect(updatedMembers[0].active).toBe(false);
  });

  it('3. Verifies Demo vs Live clarity, 44px+ cart touch targets, text-base setup inputs, Master README & Lenovo Tab P12 Handbook', () => {
    const rootDir = process.cwd();

    const cashierApp = readFileSync(resolve(rootDir, 'src/RetailFlowCashierApp.tsx'), 'utf-8');
    expect(cashierApp).toContain("syncStatus={demoMode ? 'DEMO_LOCAL' : 'CLOUD_LIVE'}");
    expect(cashierApp).toContain('retailflow-safe-logout-modal');
    expect(cashierApp).not.toContain('window.confirm(');

    const stockAudit = readFileSync(resolve(rootDir, 'src/components/StockAuditPanel.tsx'), 'utf-8');
    expect(stockAudit).toContain('stock-audit-confirm-modal');
    expect(stockAudit).not.toContain('window.confirm(');

    const cartPane = readFileSync(resolve(rootDir, 'src/components/retail/RetailPosCartPane.tsx'), 'utf-8');
    expect(cartPane).toContain('min-h-[44px] min-w-[44px]');
    expect(cartPane).toContain('flex h-11 w-11');

    const readme = readFileSync(resolve(rootDir, 'README.md'), 'utf-8');
    expect(readme).toContain('v73.0');
    expect(readme).toContain('LENOVO_TAB_P12_HANDBOOK.md');
    expect(readme).not.toContain('phase32-demo-videos.zip');
    expect(readme).not.toContain('44 Vitest suites');

    const handbook = readFileSync(resolve(rootDir, 'LENOVO_TAB_P12_HANDBOOK.md'), 'utf-8');
    expect(handbook).toContain('Demo Mode vs Live Mode');
    expect(handbook).toContain('First-Time Setup');
    expect(handbook).toContain('Safe Backup & Rollback Guide');
    expect(handbook).toContain('Lenovo Tab P12');
    expect(handbook).toContain('distributionflow-erp-phase73-usability-and-docs-final.zip');
  });
});
