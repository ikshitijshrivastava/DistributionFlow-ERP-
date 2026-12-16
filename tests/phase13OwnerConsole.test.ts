import { describe, it, expect } from 'vitest';
import {
  buildSaasRevenueCsv,
  buildWhatsAppLicenseDeliveryUrl,
  buildWhatsAppRenewalRequestUrl,
  computeExtendedExpiry,
  computeSaasRevenueMetrics,
  createSaasBillingInvoice,
  evaluateTenantAccess,
  generateLicenseKey,
  hasEffectiveFeature,
  validateLicenseKey
} from '../src/lib/ownerConsoleEngine';
import { DEMO_ORGANISATIONS } from '../src/data/demoData';
import { LicenseKey, TenantOrganisation } from '../src/types/domain';

describe('Phase 13: Software Owner Console — Commercial Access, Licensing, Quotas & Revenue', () => {
  it('generates and validates commercial License Keys (active, revoked, redeemed)', () => {
    const keyCode = generateLicenseKey('GROWTH');
    expect(keyCode).toMatch(/^DF-GRW-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const validKey: LicenseKey = {
      id: keyCode,
      keyCode,
      planId: 'GROWTH',
      durationDays: 365,
      priceINR: 34990,
      issuedToNote: 'Kaveri Agencies',
      active: true,
      createdBy: 'Software Owner',
      createdAt: '2026-12-01T00:00:00Z'
    };

    expect(validateLicenseKey(validKey).valid).toBe(true);
    expect(validateLicenseKey({ ...validKey, active: false }).valid).toBe(false);
    expect(validateLicenseKey({ ...validKey, redeemedByTenantId: 'tenant-xyz' }).valid).toBe(false);
    expect(validateLicenseKey(null).valid).toBe(false);

    const waUrl = buildWhatsAppLicenseDeliveryUrl('9845123456', 'Kaveri Agencies', validKey, 'DistributionFlow-ERP');
    expect(waUrl.startsWith('https://wa.me/919845123456?text=')).toBe(true);
    expect(decodeURIComponent(waUrl)).toContain(keyCode);

    const renewUrl = buildWhatsAppRenewalRequestUrl('9845000000', 'Apex Traders', 'tenant-01', 'ENTERPRISE');
    expect(decodeURIComponent(renewUrl)).toContain('tenant-01');
  });

  it('enforces suspension, trial/license expiry, custom quota overrides, and per-tenant feature overrides', () => {
    const activeOrg: TenantOrganisation = {
      ...DEMO_ORGANISATIONS[0],
      planId: 'STARTER',
      status: 'ACTIVE',
      licenseExpiresAt: '2026-12-31',
      customMaxUsers: 15,
      featureOverrides: { SAP_ADAPTER: true, PRINCIPAL_PORTAL: false }
    };

    // Active within limits on 2026-12-13
    const okDecision = evaluateTenantAccess(
      activeOrg,
      { activeUsers: 12, warehouses: 1, monthlyInvoices: 250 },
      '2026-12-13'
    );
    expect(okDecision.allowed).toBe(true);
    expect(okDecision.daysRemaining).toBe(18);
    expect(okDecision.limits.maxUsers).toBe(15); // Custom override honored over Starter default (10)
    expect(okDecision.canAddUser).toBe(true);
    expect(okDecision.canCreateInvoice).toBe(true);

    // Feature overrides honored over Starter plan defaults
    expect(hasEffectiveFeature(activeOrg, 'SAP_ADAPTER')).toBe(true);
    expect(hasEffectiveFeature(activeOrg, 'PRINCIPAL_PORTAL')).toBe(false);
    expect(hasEffectiveFeature(activeOrg, 'GST_BILLING')).toBe(true);

    // Suspended org is immediately locked out
    const suspended = evaluateTenantAccess(
      { ...activeOrg, status: 'SUSPENDED', suspendedReason: 'Overdue SaaS fee' },
      { activeUsers: 1, warehouses: 1, monthlyInvoices: 0 },
      '2026-12-13'
    );
    expect(suspended.allowed).toBe(false);
    expect(suspended.blockReason).toBe('SUSPENDED');
    expect(suspended.canCreateInvoice).toBe(false);

    // Expired license is locked out
    const expired = evaluateTenantAccess(
      activeOrg,
      { activeUsers: 1, warehouses: 1, monthlyInvoices: 0 },
      '2027-01-05'
    );
    expect(expired.allowed).toBe(false);
    expect(expired.blockReason).toBe('LICENSE_EXPIRED');

    // Extension adds onto future expiry or today if already expired
    expect(computeExtendedExpiry('2026-12-31', 30, '2026-12-13')).toBe('2027-01-30');
    expect(computeExtendedExpiry('2026-12-01', 30, '2026-12-13')).toBe('2027-01-12');
  });

  it('computes SaaS MRR, ARR, 18% GST SaaS invoices, and exports Revenue CSV', () => {
    const inv1 = createSaasBillingInvoice({
      invoiceNumber: 'DF-SUB/0001',
      tenantId: 'tenant-sharma-blr',
      companyName: 'Sharma Distributors',
      planId: 'GROWTH',
      billingCycleDays: 30,
      baseAmountINR: 3499,
      paymentMode: 'UPI',
      referenceNo: 'UTR-991002',
      paidDate: '2026-12-10'
    });
    expect(inv1.gstAmountINR).toBe(629.82);
    expect(inv1.totalAmountINR).toBe(4128.82);

    const metrics = computeSaasRevenueMetrics(DEMO_ORGANISATIONS, [inv1]);
    expect(metrics.totalTenants).toBe(2);
    expect(metrics.activePaidTenants).toBe(1);
    expect(metrics.trialTenants).toBe(1);
    expect(metrics.mrrINR).toBe(3499);
    expect(metrics.arrINR).toBe(41988);
    expect(metrics.collectedRevenueINR).toBe(4128.82);

    const csv = buildSaasRevenueCsv([inv1]);
    expect(csv).toContain('DF-SUB/0001');
    expect(csv).toContain('4128.82');
  });
});
