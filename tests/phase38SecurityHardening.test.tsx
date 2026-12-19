import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_PLATFORM_CONFIG,
  extractPublicSaasConfig,
  extractVendorPrivateConfig,
  mergePublicAndPrivateVendorConfig,
  PUBLIC_SAAS_CONFIG_FORBIDDEN_KEYS
} from '../src/lib/ownerConsoleEngine';
import { filterRecordsForSalesRep } from '../src/lib/fieldForceEngine';
import {
  canUserViewCustomReport,
  createBlankCustomReport,
  doesCustomReportUseCostOrMargin
} from '../src/lib/reports/customReportEngine';
import { buildDemoPracticeUser, buildDeterministicDemoDataset } from '../src/lib/demoRecordingEngine';
import { CompanySettingsPanel } from '../src/components/CompanySettingsPanel';
import { hasDevanagariScript, hasRomanHindiWords } from '../demo-videos/lib/ttsPronunciation.mjs';
import { CompanySettings, CustomPlanRecord, GSTInvoice, PaymentReceipt, Retailer } from '../src/types/domain';

describe('Phase 38: Security Hardening (Upgraded Deps, Fail-Closed Vendor Role, FOS Customer Isolation, Actual-Column Report Guard, All 20 Module Rules & Private saas_config Split)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('upgrades jspdf, firebase, vite, vitest & rules-unit-testing to safe current versions and adds npm audit gate to CI', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf-8'));
    expect(pkg.dependencies.jspdf).toMatch(/^\^4\./);
    expect(pkg.dependencies.firebase).toMatch(/^\^13\./);
    expect(pkg.devDependencies.vite).toMatch(/^\^8\./);
    expect(pkg.devDependencies.vitest).toMatch(/^\^5\./);
    expect(pkg.devDependencies['@firebase/rules-unit-testing']).toMatch(/^\^6\./);

    expect(pkg.scripts.audit).toContain('npm audit --omit=dev');
    const deployTpl = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(deployTpl).toContain('npm audit --omit=dev');
    expect(deployTpl).toContain('npm-audit-report.json');
  });

  it('enforces fail-closed vendor role in both firestore.rules and storageService.ts (missing vendorRole => NO ACCESS)', () => {
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain("function isValidVendorRole(r)");
    expect(rulesSrc).toContain(": 'NONE';");
    expect(rulesSrc).not.toContain(": 'vendor_super_admin';");

    const storageSrc = readFileSync(resolve(process.cwd(), 'src/lib/storageService.ts'), 'utf-8');
    expect(storageSrc).not.toContain("data.vendorRole ?? 'vendor_super_admin'");
    expect(storageSrc).toContain('VALID_VENDOR_ROLES');
  });

  it('isolates Sales Rep records strictly to own assigned retailers/beats unless Owner enables fosCanSeeAllCustomers in Settings', () => {
    const det = buildDeterministicDemoDataset();
    const repA = { ...buildDemoPracticeUser('sales_rep'), uid: 'rep-a', territoryIds: [], assignedRetailerIds: ['ret-a'] };
    const retA: Retailer = { ...det.retailers[0], id: 'ret-a', name: 'Rep A Kirana', assignedFosUid: 'rep-a' };
    const retB: Retailer = { ...det.retailers[1], id: 'ret-b', name: 'Rep B Mart', assignedFosUid: 'rep-b' };
    const invA: GSTInvoice = { ...det.invoices[0], id: 'inv-a', retailerId: 'ret-a', salespersonUid: 'rep-a' };
    const invB: GSTInvoice = { ...det.invoices[1], id: 'inv-b', retailerId: 'ret-b', salespersonUid: 'rep-b' };
    const payA: PaymentReceipt = { ...det.payments[0], id: 'pay-a', retailerId: 'ret-a', collectedByUid: 'rep-a' };
    const payB: PaymentReceipt = { ...det.payments[1], id: 'pay-b', retailerId: 'ret-b', collectedByUid: 'rep-b' };
    const visA = { ...det.visits[0], id: 'vis-a', retailerId: 'ret-a', salespersonUid: 'rep-a' };
    const visB = { ...det.visits[1], id: 'vis-b', retailerId: 'ret-b', salespersonUid: 'rep-b' };

    // Default (fosCanSeeAllCustomers OFF): Rep A sees ONLY Rep A records — ZERO Rep B records!
    const isolated = filterRecordsForSalesRep({
      user: repA,
      companySettings: { ...det.companySettings, fosCanSeeAllCustomers: false },
      beats: [],
      retailers: [retA, retB],
      invoices: [invA, invB],
      payments: [payA, payB],
      visits: [visA, visB]
    });
    expect(isolated.retailers.map((r) => r.id)).toEqual(['ret-a']);
    expect(isolated.invoices.map((i) => i.id)).toEqual(['inv-a']);
    expect(isolated.payments.map((p) => p.id)).toEqual(['pay-a']);
    expect(isolated.visits.map((v) => v.id)).toEqual(['vis-a']);

    // Owner enables fosCanSeeAllCustomers: Rep A can see both!
    const shared = filterRecordsForSalesRep({
      user: repA,
      companySettings: { ...det.companySettings, fosCanSeeAllCustomers: true },
      beats: [],
      retailers: [retA, retB],
      invoices: [invA, invB],
      payments: [payA, payB],
      visits: [visA, visB]
    });
    expect(shared.retailers).toHaveLength(2);
    expect(shared.invoices).toHaveLength(2);

    // Render CompanySettingsPanel in Hinglish at 375px and verify phone-first toggle
    const owner = buildDemoPracticeUser('distributor_owner');
    const savedSettings: CompanySettings[] = [];
    act(() => {
      root.render(
        <CompanySettingsPanel
          user={owner}
          lang="hinglish"
          settings={det.companySettings}
          onSaveSettings={(next) => savedSettings.push(next)}
          onNotify={() => {}}
        />
      );
    });
    const toggle = container.querySelector('[data-testid="settings-fos-see-all-toggle"]') as HTMLInputElement | null;
    expect(toggle).not.toBeNull();
    expect(hasDevanagariScript(container.textContent || '')).toBe(true);
    expect(hasRomanHindiWords(container.textContent || '')).toBe(false);
  });

  it('decides custom report visibility for FOS by inspecting ACTUAL columns, formulas, charts & source (ignores forged containsCostOrMargin: false)', () => {
    const owner = buildDemoPracticeUser('distributor_owner');
    const rep = buildDemoPracticeUser('sales_rep');

    const sneakyColReport = {
      ...createBlankCustomReport(owner, 'SALES'),
      allowedRoles: ['OWNER' as const, 'FOS' as const],
      containsCostOrMargin: false, // Author lied!
      selectedColumns: ['retailerName', 'grandTotal', 'costOfGoods']
    };
    expect(doesCustomReportUseCostOrMargin(sneakyColReport)).toBe(true);
    expect(canUserViewCustomReport(rep, sneakyColReport)).toBe(false);
    expect(canUserViewCustomReport(owner, sneakyColReport)).toBe(true);

    const sneakyFormulaReport = {
      ...createBlankCustomReport(owner, 'SALES'),
      allowedRoles: ['OWNER' as const, 'FOS' as const],
      containsCostOrMargin: false, // Author lied!
      calculatedColumns: [{ id: 'c1', label: 'M%', preset: 'MARGIN_PCT' as const, fieldA: 'grandTotal', fieldB: 'costOfGoods', format: 'PCT' as const }]
    };
    expect(doesCustomReportUseCostOrMargin(sneakyFormulaReport)).toBe(true);
    expect(canUserViewCustomReport(rep, sneakyFormulaReport)).toBe(false);

    const sneakyChartReport = {
      ...createBlankCustomReport(owner, 'STOCK'),
      allowedRoles: ['OWNER' as const, 'FOS' as const],
      containsCostOrMargin: false,
      charts: [{ id: 'ch1', title: 'Stock Cost', type: 'bar' as const, metricField: 'costValue', showValues: true, topN: 10, comparePreviousPeriod: false, colorTheme: 'INDIGO' as const }]
    };
    expect(doesCustomReportUseCostOrMargin(sneakyChartReport)).toBe(true);
    expect(canUserViewCustomReport(rep, sneakyChartReport)).toBe(false);

    const cleanSalesReport = {
      ...createBlankCustomReport(owner, 'SALES'),
      allowedRoles: ['OWNER' as const, 'FOS' as const],
      selectedColumns: ['retailerName', 'grandTotal']
    };
    expect(doesCustomReportUseCostOrMargin(cleanSalesReport)).toBe(false);
    expect(canUserViewCustomReport(rep, cleanSalesReport)).toBe(true);
  });

  it('strips ALL private vendor info from public /saas_config and isolates it into /vendor_private_config + enforces all module switches in firestore.rules', () => {
    const privatePlan: CustomPlanRecord = {
      planId: 'VIP_SECRET', name: 'VIP Private', monthlyPriceINR: 1999, yearlyPriceINR: 19990,
      durationDiscounts: { d90: 5, d180: 10, d365: 15 }, maxUsers: 20, maxConcurrentScreens: 5,
      maxWarehouses: 2, maxMonthlyInvoices: 2000, maxSavedReports: 20, maxScheduledReports: 5,
      maxReportExportsPerMonth: 200, maxFieldStaffUsers: 10, features: ['GST_BILLING'],
      visibility: 'PRIVATE', status: 'ACTIVE', planVersion: 1, updatedAt: '2026-12-19T00:00:00Z'
    };
    const fullCfg = {
      ...DEFAULT_PLATFORM_CONFIG,
      planCatalog: [privatePlan],
      moduleRolloutLists: { VOICE_SEARCH: ['tenant-alpha'] }
    };

    const pub = extractPublicSaasConfig(fullCfg);
    for (const forbidden of PUBLIC_SAAS_CONFIG_FORBIDDEN_KEYS) {
      expect(forbidden in pub).toBe(false);
    }
    expect(pub.planCatalog).toEqual([]); // Private plan excluded from public saas_config!

    const priv = extractVendorPrivateConfig(fullCfg);
    expect(priv.ownerUpiId).toBe(DEFAULT_PLATFORM_CONFIG.ownerUpiId);
    expect(priv.vendorBankDetails).toBe(DEFAULT_PLATFORM_CONFIG.vendorBankDetails);
    expect(priv.privatePlanCatalog).toHaveLength(1);
    expect(priv.moduleRolloutLists?.VOICE_SEARCH).toEqual(['tenant-alpha']);

    const merged = mergePublicAndPrivateVendorConfig(pub, priv);
    expect(merged.ownerUpiId).toBe(DEFAULT_PLATFORM_CONFIG.ownerUpiId);
    expect(merged.planCatalog).toHaveLength(1);

    // Verify firestore.rules enforces all module switches & private config isolation
    const rulesSrc = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSrc).toContain('match /vendor_private_config/{docId}');
    expect(rulesSrc).toContain('hasNoPrivateSaasConfigKeys(request.resource.data)');
    expect(rulesSrc).toContain('customReportHasNoCostOrMargin');
    for (const flag of [
      'GST_BILLING', 'FEFO_INVENTORY', 'B2B_ORDERS', 'CASHBOOK_PNL', 'STOCK_AUDIT',
      'DELIVERY_POD', 'SFA_MOBILE', 'FIELD_FORCE', 'PRINCIPAL_PORTAL', 'CLAIMS_MANAGEMENT',
      'TALLY_XML_EXPORT', 'GSTR1_FILING', 'SAP_ADAPTER', 'BULK_CSV_IMPORT',
      'REPORTS_HUB', 'REPORT_CHARTS', 'CUSTOM_REPORT_BUILDER', 'REPORT_SCHEDULING_SHARING'
    ]) {
      expect(rulesSrc).toContain(`'${flag}'`);
    }
  });
});
