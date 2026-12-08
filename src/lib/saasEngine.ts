import {
  SaasFeatureFlag,
  SubscriptionPlan,
  SubscriptionPlanId,
  TenantOrganisation
} from '../types/domain';

export const SAAS_PLANS: Record<SubscriptionPlanId, SubscriptionPlan> = {
  TRIAL: {
    id: 'TRIAL',
    name: '14-Day Free Trial',
    monthlyPriceINR: 0,
    maxUsers: 5,
    maxWarehouses: 1,
    maxMonthlyInvoices: 150,
    features: ['GST_BILLING', 'FEFO_INVENTORY', 'SFA_MOBILE', 'DELIVERY_POD']
  },
  STARTER: {
    id: 'STARTER',
    name: 'Starter Distributor',
    monthlyPriceINR: 1499,
    maxUsers: 10,
    maxWarehouses: 2,
    maxMonthlyInvoices: 1000,
    features: ['GST_BILLING', 'FEFO_INVENTORY', 'SFA_MOBILE', 'DELIVERY_POD', 'TALLY_XML_EXPORT']
  },
  GROWTH: {
    id: 'GROWTH',
    name: 'Growth Multi-Branch',
    monthlyPriceINR: 3499,
    maxUsers: 35,
    maxWarehouses: 5,
    maxMonthlyInvoices: 5000,
    features: [
      'GST_BILLING', 'FEFO_INVENTORY', 'SFA_MOBILE', 'DELIVERY_POD',
      'PRINCIPAL_PORTAL', 'TALLY_XML_EXPORT'
    ]
  },
  ENTERPRISE: {
    id: 'ENTERPRISE',
    name: 'Enterprise & Principal Network',
    monthlyPriceINR: 7999,
    maxUsers: 200,
    maxWarehouses: 25,
    maxMonthlyInvoices: 50000,
    features: [
      'GST_BILLING', 'FEFO_INVENTORY', 'SFA_MOBILE', 'DELIVERY_POD',
      'PRINCIPAL_PORTAL', 'TALLY_XML_EXPORT', 'SAP_ADAPTER'
    ]
  }
};

export function hasPlanFeature(planId: SubscriptionPlanId, feature: SaasFeatureFlag): boolean {
  return SAAS_PLANS[planId]?.features.includes(feature) ?? false;
}

export interface QuotaCheckResult {
  withinLimits: boolean;
  warnings: string[];
}

export function checkTenantQuotas(org: TenantOrganisation): QuotaCheckResult {
  const plan = SAAS_PLANS[org.planId];
  const warnings: string[] = [];

  if (org.status === 'SUSPENDED') {
    warnings.push('Organisation subscription is SUSPENDED.');
  }
  if (org.activeUsersCount > plan.maxUsers) {
    warnings.push(`User limit exceeded (${org.activeUsersCount}/${plan.maxUsers}).`);
  }
  if (org.warehousesCount > plan.maxWarehouses) {
    warnings.push(`Warehouse limit exceeded (${org.warehousesCount}/${plan.maxWarehouses}).`);
  }
  if (org.monthlyInvoicesCount > plan.maxMonthlyInvoices) {
    warnings.push(`Monthly invoice quota exceeded (${org.monthlyInvoicesCount}/${plan.maxMonthlyInvoices}).`);
  }

  return { withinLimits: warnings.length === 0, warnings };
}

export function buildTenantBackupPayload(
  tenantId: string,
  collections: Record<string, unknown[]>
): string {
  const payload = {
    schemaVersion: '6.0.0',
    exportedAt: new Date().toISOString(),
    tenantId,
    recordCounts: Object.fromEntries(
      Object.entries(collections).map(([k, v]) => [k, v.length])
    ),
    data: collections
  };
  return JSON.stringify(payload, null, 2);
}
