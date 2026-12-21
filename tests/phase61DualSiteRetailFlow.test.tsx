import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_DISTRIBUTIONFLOW_SITE_URL,
  DEFAULT_RETAILFLOW_SITE_URL,
  detectCrossSiteTillConflict,
  FIREBASE_AUTHORIZED_DOMAINS_LIST,
  getCurrentSiteBrand,
  getCurrentSiteId,
  getOtherSiteBrand,
  getRetailPublicOrigin,
  resolveRetailSiteLanding,
  SITE_BRAND_CONFIGS
} from '../src/lib/siteConfig';
import { getBuildModeBudgetKb } from '../src/lib/productBuildMode';
import { buildRetailUpiLinks } from '../src/lib/retailPaymentsEngine';
import { buildPublicShopCataloguePayload, buildShareableCatalogueUrl } from '../src/lib/retailOrderDeskEngine';
import { registerNewTabletTill } from '../src/lib/retailTillRegistryEngine';
import { buildVendorSiteTelemetryRows, recordSiteActivityInSummary } from '../src/lib/vendorSiteTelemetry';
import { resolveTenantEntitlements } from '../src/lib/entitlementsEngine';
import { SuiteHomePanel } from '../src/components/SuiteHomePanel';
import { LoginScreen } from '../src/components/LoginScreen';
import { AuthProvider } from '../src/context/AuthContext';
import { VendorSuiteControlsPanel } from '../src/components/VendorSuiteControlsPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import type { ProductSKU, TenantOrganisation, UserProfile } from '../src/types/domain';

function makeTenantOrg(customerType: 'DISTRIBUTOR' | 'RETAILER' | 'BOTH'): TenantOrganisation {
  const base: TenantOrganisation = {
    tenantId: `t61-${customerType.toLowerCase()}`,
    companyName: `Test ${customerType} Mart`,
    gstin: '29AABCU9603R1ZJ',
    stateCode: '29',
    ownerUid: 'own-61',
    ownerEmail: 'owner61@shop.in',
    planId: 'GROWTH',
    status: 'ACTIVE',
    accessExpiresAtMs: Date.now() + 30 * 86400000,
    activeUsersCount: 3,
    warehousesCount: 1,
    monthlyInvoicesCount: 40,
    customerType,
    createdAt: '2026-12-01T10:00:00+05:30'
  };
  return {
    ...base,
    entitlements: resolveTenantEntitlements(base) ?? undefined
  };
}

function makeSampleSku(): ProductSKU {
  return {
    id: 'sku-61-1',
    skuCode: 'S61',
    barcode: '890611',
    name: 'Kirana Sugar 1kg',
    brand: 'Annapurna',
    category: 'Staples',
    principalId: 'pr-1',
    hsnCode: '1701',
    gstRate: 5,
    cessRate: 0,
    uom: 'KG',
    mrp: 52,
    purchasePrice: 41,
    sellingPrice: 48,
    reorderLevel: 10,
    active: true,
    channels: ['retail']
  };
}

describe('Phase 61: Second Website for RetailFlow (retailflow-erp.pages.dev) — Build Modes, Locked-Card Flow, Separate Auth, Cross-Site Till Guard, pay/shop Hosting, Cloudflare Config & Vendor Telemetry', () => {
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

  it('verifies RetailFlow build mode branding, icons, manifest, start URL, scope, budget, Cloudflare _redirects/_headers & pay.html/shop.html hosted on retailflow-erp.pages.dev', () => {
    expect(getCurrentSiteId('retailflow')).toBe('retailflow');
    expect(getCurrentSiteId('distributionflow')).toBe('distributionflow');
    expect(getCurrentSiteId('suite', 'retailflow-erp.pages.dev')).toBe('retailflow');
    expect(getCurrentSiteId('suite', 'distributionflow-erp.pages.dev')).toBe('distributionflow');

    const rfBrand = getCurrentSiteBrand('retailflow');
    const dfBrand = getOtherSiteBrand('retailflow');
    expect(rfBrand.installName).toBe('RetailFlow');
    expect(rfBrand.themeColor).toBe('#047857');
    expect(rfBrand.startUrl).toBe('/?source=retailflow_pwa');
    expect(rfBrand.scope).toBe('/');
    expect(rfBrand.icon192).toBe('/retailflow-192x192.png');
    expect(rfBrand.icon512).toBe('/retailflow-512x512.png');
    expect(dfBrand.installName).toBe('DistributionFlow');
    expect(SITE_BRAND_CONFIGS.retailflow.siteUrl).toBe(DEFAULT_RETAILFLOW_SITE_URL);
    expect(SITE_BRAND_CONFIGS.distributionflow.siteUrl).toBe(DEFAULT_DISTRIBUTIONFLOW_SITE_URL);
    expect(getBuildModeBudgetKb('retailflow')).toBe(200);
    expect(getBuildModeBudgetKb('distributionflow')).toBe(250);

    // Separate icons & logo files exist in public/
    expect(existsSync(resolve(process.cwd(), 'public/retailflow-192x192.png'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'public/retailflow-512x512.png'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'public/retailflow-apple-touch-icon.png'))).toBe(true);
    expect(existsSync(resolve(process.cwd(), 'public/retailflow-logo.svg'))).toBe(true);

    // pay.html & shop.html default to RetailFlow site (retailflow-erp.pages.dev)!
    expect(getRetailPublicOrigin()).toBe('https://retailflow-erp.pages.dev');
    const qr = buildRetailUpiLinks({ upiId: 'kirana@upi', shopName: 'Annapurna Kirana', amountINR: 120 });
    expect(qr.hostedPayUrl).toContain('https://retailflow-erp.pages.dev/pay.html?');
    const catPayload = buildPublicShopCataloguePayload({
      shopName: 'Annapurna Kirana',
      whatsappPhone: '9845011223',
      selectedProducts: [makeSampleSku()]
    });
    expect(buildShareableCatalogueUrl(catPayload)).toContain('https://retailflow-erp.pages.dev/shop.html?data=');

    // Authorized domains list covers both sites + localhost
    expect(FIREBASE_AUTHORIZED_DOMAINS_LIST).toContain('distributionflow-erp.pages.dev');
    expect(FIREBASE_AUTHORIZED_DOMAINS_LIST).toContain('retailflow-erp.pages.dev');

    // Cloudflare SPA fallback _redirects, security _headers, package.json & vite.config.ts
    const redirects = readFileSync(resolve(process.cwd(), 'public/_redirects'), 'utf-8');
    expect(redirects).toContain('/* /index.html 200');
    const headers = readFileSync(resolve(process.cwd(), 'public/_headers'), 'utf-8');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('Strict-Transport-Security:');
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8')) as { scripts: Record<string, string> };
    expect(pkg.scripts['build:retailflow']).toContain('VITE_PRODUCT_MODE=retailflow');
    const viteCfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain('/retailflow-192x192.png');
    expect(viteCfg).toContain("id: '/retailflow-pos'");
    const deployTpl = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(deployTpl).toContain('retailflow-erp');
    expect(deployTpl).toContain('npm run build:retailflow');
  });

  it('enforces RetailFlow direct-open, dual-product/vendor Suite Home cross-site links & locked-card Ask vendor to enable flow', () => {
    const retailOnlyOrg = makeTenantOrg('RETAILER');
    const distOnlyOrg = makeTenantOrg('DISTRIBUTOR');
    const bothOrg = makeTenantOrg('BOTH');

    // 1. Landing decisions on RetailFlow site:
    expect(resolveRetailSiteLanding({ currentTenantOrg: retailOnlyOrg, isSuperAdmin: false }).decision).toBe('RETAILFLOW_DIRECT');
    expect(resolveRetailSiteLanding({ currentTenantOrg: bothOrg, isSuperAdmin: false }).decision).toBe('SUITE_HOME_BOTH');
    expect(resolveRetailSiteLanding({ currentTenantOrg: distOnlyOrg, isSuperAdmin: true }).decision).toBe('SUITE_HOME_BOTH');
    expect(resolveRetailSiteLanding({ currentTenantOrg: distOnlyOrg, isSuperAdmin: false }).decision).toBe('RETAILFLOW_LOCKED');

    // 2. Dual-product Suite Home renders BOTH cards with "Open in DistributionFlow" & "Open in RetailFlow" links!
    act(() => {
      root.render(
        <SuiteHomePanel
          lang="en"
          companyName={bothOrg.companyName}
          currentTenantOrg={bothOrg}
          activeProduct="RETAILFLOW"
          currentSiteId="retailflow"
          onSelectProduct={() => {}}
          onAskVendorToEnable={() => {}}
        />
      );
    });
    const dfLink = container.querySelector('[data-testid="suite-product-site-link-DISTRIBUTIONFLOW"]');
    const rfLink = container.querySelector('[data-testid="suite-product-site-link-RETAILFLOW"]');
    expect(dfLink?.textContent).toContain('Open in DistributionFlow');
    expect(dfLink?.getAttribute('href')).toBe('https://distributionflow-erp.pages.dev');
    expect(rfLink?.textContent).toContain('Open in RetailFlow');
    expect(rfLink?.getAttribute('href')).toBe('https://retailflow-erp.pages.dev');

    // 3. Locked-card flow: Distributor-only customer sees RetailFlow locked with "Ask vendor to enable"!
    const asked: Array<{ flag: string; title: string }> = [];
    act(() => {
      root.render(
        <SuiteHomePanel
          lang="en"
          companyName={distOnlyOrg.companyName}
          currentTenantOrg={distOnlyOrg}
          activeProduct="DISTRIBUTIONFLOW"
          currentSiteId="retailflow"
          onSelectProduct={() => {}}
          onAskVendorToEnable={(flag, title) => { asked.push({ flag, title }); }}
        />
      );
    });
    const askBtn = container.querySelector('[data-testid="suite-product-ask-vendor-RETAILFLOW"]') as HTMLButtonElement | null;
    expect(askBtn).not.toBeNull();
    expect(askBtn?.textContent).toContain('Ask vendor to enable');
    act(() => { askBtn!.click(); });
    expect(asked).toHaveLength(1);
    expect(asked[0].flag).toBe('PRODUCT_RETAILFLOW');
  });

  it('shows separate-site sign-in branding & switch link on LoginScreen, warns when the same till is opened on two sites & displays Vendor Console site/version telemetry', () => {
    // 1. LoginScreen in retailflow site mode shows RetailFlow branding + separate-session notice + switch link!
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen siteModeOverride="retailflow" />
        </AuthProvider>
      );
    });
    expect(container.textContent).toContain('RetailFlow');
    expect(container.textContent).toContain('Sign-in sessions are separate per website');
    const switchLink = container.querySelector('[data-testid="login-switch-site-link"]');
    expect(switchLink?.getAttribute('href')).toBe('https://distributionflow-erp.pages.dev');
    expect(switchLink?.textContent).toContain('Switch to DistributionFlow-ERP');

    // 2. Cross-site till conflict warning when a till bound to retailflow-erp.pages.dev is opened on distributionflow-erp.pages.dev!
    const reg = registerNewTabletTill({
      actorUid: 'own-61',
      actorName: 'Owner',
      actorRole: 'retail_owner',
      outletId: 'shop-1',
      tillName: 'Counter Till 1',
      deviceFingerprint: 'DEV-SITE-61',
      existingTills: []
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const tillOnRetail = { ...reg.till, boundSiteId: 'retailflow' as const, boundSiteOrigin: 'https://retailflow-erp.pages.dev' };
    expect(detectCrossSiteTillConflict(tillOnRetail, 'https://retailflow-erp.pages.dev')).toBeNull();
    const conflict = detectCrossSiteTillConflict(tillOnRetail, 'https://distributionflow-erp.pages.dev');
    expect(conflict).not.toBeNull();
    expect(conflict?.messageEn).toContain('retailflow-erp.pages.dev');
    expect(hasDevanagariScript(conflict?.messageHinglish || '')).toBe(true);
    expect(hasRomanHindiWords(conflict?.messageHinglish || '')).toBe(false);

    // 3. Vendor Console site & version telemetry tracking + UI rendering!
    const orgBoth = makeTenantOrg('BOTH');
    let summary = recordSiteActivityInSummary({
      siteId: 'retailflow',
      siteOrigin: 'https://retailflow-erp.pages.dev',
      appVersion: '61.0.0-retailflow-second-site',
      user: { uid: 'cashier-1', displayName: 'Ravi Cashier', role: 'retail_cashier' },
      till: { tillId: 'till-1', tillName: 'Counter 1', seriesPrefix: 'RF-T1', boundSiteId: 'retailflow', boundSiteOrigin: 'https://retailflow-erp.pages.dev' }
    });
    summary = recordSiteActivityInSummary({
      existing: summary,
      siteId: 'distributionflow',
      siteOrigin: 'https://distributionflow-erp.pages.dev',
      appVersion: '61.0.0-retailflow-second-site',
      user: { uid: 'owner-1', displayName: 'Anand Owner', role: 'distributor_owner' },
      till: { tillId: 'till-1', tillName: 'Counter 1', seriesPrefix: 'RF-T1' }
    });
    const orgWithTel: TenantOrganisation = { ...orgBoth, siteActivity: summary };
    const rows = buildVendorSiteTelemetryRows([orgWithTel]);
    expect(rows[0].retailFlowVersion).toBe('61.0.0-retailflow-second-site');
    expect(rows[0].distributionFlowVersion).toBe('61.0.0-retailflow-second-site');
    expect(rows[0].crossSiteTillConflictsCount).toBe(1);

    const vendorUser: UserProfile = {
      uid: 'v-admin',
      email: 'v@flow.in',
      displayName: 'Vendor Admin',
      role: 'distributor_owner',
      tenantId: 'vendor-parent-org',
      branchIds: [],
      territoryIds: [],
      active: true
    };
    act(() => {
      root.render(
        <VendorSuiteControlsPanel
          user={vendorUser}
          vendorRole="vendor_super_admin"
          lang="en"
          organisations={[orgWithTel]}
          planCatalog={[]}
          vendorTickets={[]}
          changeLogs={[]}
          onUpdateTenant={async () => {}}
          onSaveVendorTicket={async () => {}}
          onRecordChangeLog={() => {}}
          onNotify={() => {}}
        />
      );
    });
    act(() => {
      (container.querySelector('[data-testid="suite-hub-tab-SITES"]') as HTMLButtonElement).click();
    });
    const telPanel = container.querySelector('[data-testid="vendor-site-telemetry-panel"]');
    expect(telPanel).not.toBeNull();
    expect(telPanel?.textContent).toContain('61.0.0-retailflow-second-site');
    expect(telPanel?.textContent).toContain('Ravi Cashier');
    expect(telPanel?.textContent).toContain('Cross-Site Till Warning');
  });

  it('hides software version & vendor info on customer login, shows RetailFlow Kirana demo on RetailFlow login & shows BOTH product demos on Vendor login', () => {
    // 1. Customer RetailFlow Login: NO software version badge, NO Firebase/vendor jargon, shows RetailFlow Kirana Demo (NOT Distributor Demo!)
    window.history.replaceState({}, '', '/');
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen siteModeOverride="retailflow" />
        </AuthProvider>
      );
    });
    expect(container.querySelector('[data-testid="login-version-badge"]')).toBeNull();
    expect(container.querySelector('[data-testid="login-retailflow-demo-btn"]')).not.toBeNull();
    expect(container.textContent).toContain('Explore RetailFlow Demo');
    expect(container.textContent).not.toContain('Explore Distributor Demo Workspace');
    expect(container.textContent).not.toContain('Vendor');
    expect(container.textContent).not.toContain('Firebase');

    // 2. Customer DistributionFlow Login: NO software version badge, shows Distributor Demo (NOT RetailFlow Demo!)
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen siteModeOverride="distributionflow" />
        </AuthProvider>
      );
    });
    expect(container.querySelector('[data-testid="login-version-badge"]')).toBeNull();
    expect(container.querySelector('[data-testid="login-distflow-demo-btn"]')).not.toBeNull();
    expect(container.textContent).toContain('Explore Distributor Demo Workspace');
    expect(container.textContent).not.toContain('Explore RetailFlow Demo');

    // 3. Vendor Control Portal Login (?portal=vendor): SHOWS software version badge AND BOTH DistributionFlow & RetailFlow demo options!
    window.history.replaceState({}, '', '/?portal=vendor');
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen demoBuildOverride={false} />
        </AuthProvider>
      );
    });
    expect(container.querySelector('[data-testid="login-version-badge"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-product-demos-box"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-demo-distflow-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vendor-demo-retailflow-btn"]')).not.toBeNull();
    window.history.replaceState({}, '', '/');
  });
});
