import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { isDynamicChunkLoadError } from '../src/lib/chunkErrorRecovery';
import {
  AppUpdateNoticeBar,
  shouldShowVendorControlledUpdateBanner
} from '../src/components/AppUpdateNoticeBar';
import { UnifiedStatusDot } from '../src/components/UnifiedStatusDot';
import { SuiteHomePanel } from '../src/components/SuiteHomePanel';
import { FloatingNewBillButton } from '../src/components/FloatingNewBillButton';
import { ZeroTrainingChromeHost } from '../src/components/ZeroTrainingChromeHost';
import type { PlatformCommercialConfig, TenantOrganisation, UserProfile } from '../src/types/domain';

const OWNER_94: UserProfile = {
  uid: 'owner-94',
  email: 'owner94@distflow.in',
  displayName: 'Anand Owner',
  role: 'distributor_owner',
  tenantId: 'tenant-94',
  branchIds: ['br-1'],
  territoryIds: ['*'],
  active: true
};

const ORG_94: TenantOrganisation = {
  tenantId: 'tenant-94',
  companyName: 'Test Distributors',
  ownerUid: 'owner-94',
  ownerEmail: 'owner94@distflow.in',
  gstin: '29ABCDE1234F1Z5',
  stateCode: '29',
  planId: 'GROWTH',
  status: 'ACTIVE',
  createdAt: '2026-01-01',
  activeUsersCount: 3,
  warehousesCount: 1,
  monthlyInvoicesCount: 40
};

const BASE_CFG_94: PlatformCommercialConfig = {
  id: 'global',
  platformBrandName: 'DistributionFlow Suite',
  ownerSupportPhone: '9876543210',
  ownerSupportEmail: 'support@distflow.in',
  ownerUpiId: 'distflow@upi',
  defaultTrialDays: 14,
  allowPublicSignups: true,
  maintenanceMode: false,
  globalAnnouncement: '',
  latestAppVersion: '99.0.0-next-release',
  customerUpdatePromptEnabled: false
};

describe('Phase 94 (Chunk Error Recovery, Suite Home Click, Movable Floating Buttons, Click-Outside Popovers, Allocate Stock Feedback & Vendor-Controlled Update Prompt)', () => {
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

  it('1. Detects stale dynamic module chunk load errors cleanly and guards normal runtime errors', () => {
    expect(
      isDynamicChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module: https://distributionflow-erp.pages.dev/assets/DashboardPanel-Bc1YdxTc.js')
      )
    ).toBe(true);
    expect(isDynamicChunkLoadError('Importing a module script failed.')).toBe(true);
    expect(isDynamicChunkLoadError('ChunkLoadError: Loading chunk 12 failed')).toBe(true);
    expect(isDynamicChunkLoadError(new Error('Normal business validation error'))).toBe(false);
  });

  it('2. Enforces Vendor Console control over the customer Update Available banner (hidden when OFF, shown with custom text when ON)', () => {
    // Customer with Vendor control OFF -> hidden even when latestAppVersion is newer
    expect(
      shouldShowVendorControlledUpdateBanner({
        platformConfig: { ...BASE_CFG_94, customerUpdatePromptEnabled: false },
        isSuperAdmin: false,
        currentVersion: '94.0.0'
      })
    ).toBe(false);

    // Customer with Vendor control ON -> shown!
    expect(
      shouldShowVendorControlledUpdateBanner({
        platformConfig: { ...BASE_CFG_94, customerUpdatePromptEnabled: true },
        isSuperAdmin: false,
        currentVersion: '94.0.0'
      })
    ).toBe(true);

    // Render AppUpdateNoticeBar with Vendor control OFF -> null
    act(() => {
      root.render(
        <AppUpdateNoticeBar
          tenantId="tenant-94"
          lang="en"
          isSuperAdmin={false}
          platformConfig={{ ...BASE_CFG_94, customerUpdatePromptEnabled: false }}
          hasUnsavedDraftOverride={false}
        />
      );
    });
    expect(container.querySelector('[data-testid="app-update-notice-bar"]')).toBeNull();

    // Render AppUpdateNoticeBar with Vendor control ON + custom message -> visible & dismissible
    act(() => {
      root.render(
        <AppUpdateNoticeBar
          tenantId="tenant-94"
          lang="en"
          isSuperAdmin={false}
          platformConfig={{
            ...BASE_CFG_94,
            customerUpdatePromptEnabled: true,
            customerUpdateNoticeEn: 'New faster billing update is ready — tap Update Now.'
          }}
          hasUnsavedDraftOverride={false}
        />
      );
    });
    const bar = container.querySelector('[data-testid="app-update-notice-bar"]');
    expect(bar).not.toBeNull();
    expect(bar?.textContent).toContain('New faster billing update is ready');

    act(() => { (container.querySelector('[data-testid="app-update-dismiss-btn"]') as HTMLButtonElement).click(); });
    expect(container.querySelector('[data-testid="app-update-notice-bar"]')).toBeNull();
  });

  it('3. Renders SuiteHomePanel clickable purple banner, draggable floating + New Bill & Feedback buttons, and phone-safe click-outside UnifiedStatusDot', () => {
    let selectedProd = '';
    act(() => {
      root.render(
        <SuiteHomePanel
          lang="en"
          companyName="Test Distributors"
          currentTenantOrg={ORG_94}
          activeProduct="DISTRIBUTIONFLOW"
          onSelectProduct={(pid) => { selectedProd = pid; }}
          onAskVendorToEnable={() => {}}
        />
      );
    });
    act(() => { (container.querySelector('[data-testid="suite-product-open-DISTRIBUTIONFLOW"]') as HTMLButtonElement).click(); });
    expect(selectedProd).toBe('DISTRIBUTIONFLOW');

    // Draggable floating + New Bill & Feedback buttons
    let newBillClicks = 0;
    act(() => {
      root.render(
        <>
          <FloatingNewBillButton
            activeTab="dashboard"
            allowedTabsSet={new Set(['dashboard', 'billing'])}
            user={OWNER_94}
            lang="en"
            onStartNewBill={() => { newBillClicks += 1; }}
          />
          <ZeroTrainingChromeHost
            user={OWNER_94}
            lang="en"
            companyName="Test Distributors"
            isHomeScreen={false}
            onNavigate={() => {}}
            onNotify={() => {}}
          />
        </>
      );
    });
    expect(container.querySelector('[data-testid="floating-new-bill-host"]')?.getAttribute('data-draggable-floating')).toBe('true');
    expect(container.querySelector('[data-testid="floating-feedback-host"]')?.getAttribute('data-draggable-floating')).toBe('true');
    act(() => { (container.querySelector('[data-testid="floating-new-bill-btn"]') as HTMLButtonElement).click(); });
    expect(newBillClicks).toBe(1);

    // UnifiedStatusDot uses phone-safe fixed inset-x-3 and closes on click outside
    act(() => {
      root.render(
        <div>
          <div data-testid="outside-click-target">Outside</div>
          <UnifiedStatusDot lang="en" isOnline={true} syncStatus="CLOUD_LIVE" unsyncedBillsCount={0} />
        </div>
      );
    });
    act(() => { (container.querySelector('[data-testid="unified-header-status-dot"]') as HTMLButtonElement).click(); });
    const pop = container.querySelector('[data-testid="unified-status-popover"]');
    expect(pop).not.toBeNull();
    expect(pop?.className).toContain('fixed inset-x-3');

    act(() => {
      container.querySelector('[data-testid="outside-click-target"]')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(container.querySelector('[data-testid="unified-status-popover"]')).toBeNull();
  });

  it('4. Verifies App.tsx wires onSelectProduct, AppTopHeader closes profile on outside click, VendorPlatformSettingsForm exposes update toggle & DistributorB2bOrdersPanel shows inline allocation fallback', () => {
    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('onSelectProduct={handleSelectProduct}');

    const athSrc = readFileSync(resolve(process.cwd(), 'src/components/AppTopHeader.tsx'), 'utf-8');
    expect(athSrc).toContain('data-testid="header-profile-dropdown"');
    expect(athSrc).toContain("document.addEventListener('mousedown', handleOutside)");

    const vpsfSrc = readFileSync(resolve(process.cwd(), 'src/components/VendorPlatformSettingsForm.tsx'), 'utf-8');
    expect(vpsfSrc).toContain('data-testid="vendor-update-prompt-toggle"');
    expect(vpsfSrc).toContain('data-testid="vendor-sync-current-version-btn"');

    const dboSrc = readFileSync(resolve(process.cwd(), 'src/components/b2b/DistributorB2bOrdersPanel.tsx'), 'utf-8');
    expect(dboSrc).toContain('b2b-allocate-inline-alert-');
    expect(dboSrc).toContain('b2b-allocate-direct-fallback-');

    const mainSrc = readFileSync(resolve(process.cwd(), 'src/main.tsx'), 'utf-8');
    expect(mainSrc).toContain('installVitePreloadErrorGuard()');
  });
});
