import { describe, it, expect } from 'vitest';
import { parseSanitizedNumber, sanitizeNumericString } from '../src/lib/numericInputUtils';
import {
  calculatePlanPrice,
  DEFAULT_PLATFORM_CONFIG,
  evaluateTenantAccess,
  getEffectivePlans
} from '../src/lib/ownerConsoleEngine';
import { SAAS_PLANS } from '../src/lib/saasEngine';
import { DEMO_ORGANISATIONS } from '../src/data/demoData';

describe('Phase 14 Fix 2: Numeric Input Sanitization & Commercial Plans (Users, Durations, Simultaneous Screens)', () => {
  it('eliminates leading zeros (0499 -> 499) and strips odd non-numeric characters cleanly', () => {
    expect(sanitizeNumericString('0499')).toBe('499');
    expect(sanitizeNumericString('0007')).toBe('7');
    expect(sanitizeNumericString('0')).toBe('0');
    expect(sanitizeNumericString('')).toBe('');
    expect(sanitizeNumericString('₹ 1,499abc')).toBe('1499');
    expect(sanitizeNumericString('0499.50', true)).toBe('499.50');
    expect(sanitizeNumericString('0.75', true)).toBe('0.75');
    expect(sanitizeNumericString('.5', true)).toBe('0.5');
    expect(parseSanitizedNumber('', 1)).toBe(1);
    expect(parseSanitizedNumber('0499', 1)).toBe(499);
  });

  it('merges Owner Console custom plan overrides cleanly over default plans', () => {
    const customPlans = getEffectivePlans({
      ...DEFAULT_PLATFORM_CONFIG,
      customPlans: {
        STARTER: {
          ...SAAS_PLANS.STARTER,
          monthlyPriceINR: 999,
          maxUsers: 8,
          maxConcurrentScreens: 2
        }
      }
    });
    expect(customPlans.STARTER.monthlyPriceINR).toBe(999);
    expect(customPlans.STARTER.maxUsers).toBe(8);
    expect(customPlans.STARTER.maxConcurrentScreens).toBe(2);
    expect(customPlans.GROWTH.monthlyPriceINR).toBe(3499);
  });

  it('calculates commercial plan pricing across durations, add-on users, add-on screens & 18% GST', () => {
    // Starter: 1499/mo + 2 extra users (2*149=298) + 1 extra screen (299) = 2096/mo
    // 365 days => 365/30 = 12.166667 months => gross = 25501.33; 17% annual discount = 4335.23 => net = Math.round(21166.10) = 21166
    const annual = calculatePlanPrice(SAAS_PLANS.STARTER, 365, 2, 1);
    expect(annual.discountPercent).toBe(17);
    expect(annual.addOnMonthlyINR).toBe(597);
    expect(annual.netBaseINR).toBe(21166);
    expect(annual.gst18INR).toBe(3809.88);
    expect(annual.grandTotalINR).toBe(24975.88);

    // Monthly (30 days) has 0% duration discount
    const monthly = calculatePlanPrice(SAAS_PLANS.STARTER, 30, 0, 0);
    expect(monthly.discountPercent).toBe(0);
    expect(monthly.netBaseINR).toBe(1499);
  });

  it('enforces simultaneous screen caps and custom screen overrides', () => {
    const starterOrg = { ...DEMO_ORGANISATIONS[1], planId: 'STARTER' as const, status: 'ACTIVE' as const, licenseExpiresAt: '2027-12-31' };
    // Starter default = 3 simultaneous screens
    const within = evaluateTenantAccess(starterOrg, { activeUsers: 4, activeScreens: 3, warehouses: 1, monthlyInvoices: 50 }, '2026-12-13');
    expect(within.allowed).toBe(true);
    expect(within.withinScreenLimit).toBe(true);

    const exceeded = evaluateTenantAccess(starterOrg, { activeUsers: 4, activeScreens: 4, warehouses: 1, monthlyInvoices: 50 }, '2026-12-13');
    expect(exceeded.allowed).toBe(false);
    expect(exceeded.blockReason).toBe('SCREEN_LIMIT_EXCEEDED');

    // Custom screen override unlocks 6 simultaneous screens
    const overridden = evaluateTenantAccess(
      { ...starterOrg, customMaxConcurrentScreens: 6 },
      { activeUsers: 4, activeScreens: 5, warehouses: 1, monthlyInvoices: 50 },
      '2026-12-13'
    );
    expect(overridden.allowed).toBe(true);
    expect(overridden.limits.maxConcurrentScreens).toBe(6);
  });
});
