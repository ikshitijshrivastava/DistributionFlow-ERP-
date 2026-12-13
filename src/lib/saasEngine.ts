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
    features: ['GST_BILLING', 'FEFO_INVENTORY', 'SFA_MOBILE', 'DELIVERY_POD', 'B2B_ORDERS']
  },
  STARTER: {
    id: 'STARTER',
    name: 'Starter Distributor',
    monthlyPriceINR: 1499,
    maxUsers: 10,
    maxWarehouses: 2,
    maxMonthlyInvoices: 1000,
    features: [
      'GST_BILLING', 'FEFO_INVENTORY', 'SFA_MOBILE', 'DELIVERY_POD',
      'TALLY_XML_EXPORT', 'GSTR1_FILING', 'B2B_ORDERS', 'CASHBOOK_PNL', 'BULK_CSV_IMPORT'
    ]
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
      'PRINCIPAL_PORTAL', 'TALLY_XML_EXPORT', 'GSTR1_FILING', 'B2B_ORDERS',
      'CASHBOOK_PNL', 'STOCK_AUDIT', 'BULK_CSV_IMPORT'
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
      'PRINCIPAL_PORTAL', 'TALLY_XML_EXPORT', 'SAP_ADAPTER', 'GSTR1_FILING',
      'B2B_ORDERS', 'CASHBOOK_PNL', 'STOCK_AUDIT', 'BULK_CSV_IMPORT'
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
  const maxUsers = org.customMaxUsers ?? plan.maxUsers;
  const maxWarehouses = org.customMaxWarehouses ?? plan.maxWarehouses;
  const maxInvoices = org.customMaxMonthlyInvoices ?? plan.maxMonthlyInvoices;
  const warnings: string[] = [];

  if (org.status === 'SUSPENDED') {
    warnings.push('Organisation subscription is SUSPENDED.');
  }
  if (org.activeUsersCount > maxUsers) {
    warnings.push(`User limit exceeded (${org.activeUsersCount}/${maxUsers}).`);
  }
  if (org.warehousesCount > maxWarehouses) {
    warnings.push(`Warehouse limit exceeded (${org.warehousesCount}/${maxWarehouses}).`);
  }
  if (org.monthlyInvoicesCount > maxInvoices) {
    warnings.push(`Monthly invoice quota exceeded (${org.monthlyInvoicesCount}/${maxInvoices}).`);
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
