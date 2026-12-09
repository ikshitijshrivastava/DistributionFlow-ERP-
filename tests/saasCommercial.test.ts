import { describe, it, expect } from 'vitest';
import {
  buildTenantBackupPayload,
  checkTenantQuotas,
  hasPlanFeature,
  SAAS_PLANS
} from '../src/lib/saasEngine';
import { t } from '../src/lib/i18n';
import { DEMO_ORGANISATIONS } from '../src/data/demoData';

describe('Phase 6: Commercial SaaS Plans, Quotas, Backup & i18n', () => {
  it('enforces feature flags per subscription tier', () => {
    expect(hasPlanFeature('TRIAL', 'GST_BILLING')).toBe(true);
    expect(hasPlanFeature('TRIAL', 'SAP_ADAPTER')).toBe(false);
    expect(hasPlanFeature('GROWTH', 'PRINCIPAL_PORTAL')).toBe(true);
    expect(hasPlanFeature('ENTERPRISE', 'SAP_ADAPTER')).toBe(true);
  });

  it('detects quota breaches and suspended organisations', () => {
    const healthy = checkTenantQuotas(DEMO_ORGANISATIONS[0]);
    expect(healthy.withinLimits).toBe(true);

    const overloaded = checkTenantQuotas({
      ...DEMO_ORGANISATIONS[0],
      activeUsersCount: SAAS_PLANS.GROWTH.maxUsers + 5
    });
    expect(overloaded.withinLimits).toBe(false);
    expect(overloaded.warnings[0]).toContain('User limit exceeded');
  });

  it('generates valid JSON tenant backup payload with record counts', () => {
    const raw = buildTenantBackupPayload('tenant-sharma-blr', {
      invoices: [{ id: '1' }, { id: '2' }],
      retailers: [{ id: 'r1' }]
    });
    const parsed = JSON.parse(raw);
    expect(parsed.schemaVersion).toBe('6.0.0');
    expect(parsed.recordCounts).toEqual({ invoices: 2, retailers: 1 });
  });

  it('translates UI keys for English and Hindi with English fallback', () => {
    expect(t('en', 'billing')).toBe('GST Billing & Returns');
    expect(t('hi', 'billing')).toBe('GST बिलिंग और रिटर्न');
    expect(t('en', 'team')).toBe('Team & Invites');
    expect(t('hi', 'team')).toBe('टीम और इनवाइट');
    expect(t('hi', 'nonexistent_key')).toBe('nonexistent_key');
  });
});
