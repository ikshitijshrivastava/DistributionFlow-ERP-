import React, { useEffect, useState } from 'react';
import {
  Crown, KeyRound, IndianRupee, Settings, ShieldAlert, CheckCircle2,
  Ban, Copy, MessageCircle, Download, Plus, Sliders, Calendar, Users, Monitor, Layers
} from 'lucide-react';
import {
  LicenseKey,
  PaymentMode,
  PlatformCommercialConfig,
  SaasBillingInvoice,
  SaasFeatureFlag,
  SubscriptionPlan,
  SubscriptionPlanId,
  TenantOrganisation,
  UserProfile
} from '../types/domain';
import {
  ALL_FEATURE_FLAGS,
  buildSaasRevenueCsv,
  buildWhatsAppLicenseDeliveryUrl,
  calculatePlanPrice,
  computeExtendedExpiry,
  computeSaasRevenueMetrics,
  createSaasBillingInvoice,
  generateLicenseKey,
  getEffectivePlans,
  hasEffectiveFeature
} from '../lib/ownerConsoleEngine';
import { formatINR } from '../lib/indianFormat';
import { NumericInput } from './NumericInput';

type ConsoleView = 'tenants' | 'plans' | 'licenses' | 'revenue' | 'platform';

interface Props {
  user: UserProfile;
  isSuperAdmin: boolean;
  demoMode: boolean;
  organisations: TenantOrganisation[];
  licenseKeys: LicenseKey[];
  saasBillingInvoices: SaasBillingInvoice[];
  platformConfig: PlatformCommercialConfig;
  onUpdateTenant: (org: TenantOrganisation) => Promise<void>;
  onCreateLicenseKey: (key: LicenseKey) => Promise<void>;
  onRevokeLicenseKey: (keyCode: string) => Promise<void>;
  onRecordSaasBilling: (inv: SaasBillingInvoice) => Promise<void>;
  onSavePlatformConfig: (cfg: PlatformCommercialConfig) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const OwnerConsolePanel: React.FC<Props> = ({
  user,
  isSuperAdmin,
  demoMode,
  organisations,
  licenseKeys,
  saasBillingInvoices,
  platformConfig,
  onUpdateTenant,
  onCreateLicenseKey,
  onRevokeLicenseKey,
  onRecordSaasBilling,
  onSavePlatformConfig,
  onNotify
}) => {
  const effectivePlans = getEffectivePlans(platformConfig);

  const [view, setView] = useState<ConsoleView>('tenants');
  const [expandedTenantId, setExpandedTenantId] = useState<string | null>(null);

  // Plan Designer State
  const [planDrafts, setPlanDrafts] = useState<Record<SubscriptionPlanId, SubscriptionPlan>>(effectivePlans);
  const [calcPlan, setCalcPlan] = useState<Exclude<SubscriptionPlanId, 'TRIAL'>>('GROWTH');
  const [calcDays, setCalcDays] = useState<number>(365);
  const [calcExtraUsers, setCalcExtraUsers] = useState<number>(0);
  const [calcExtraScreens, setCalcExtraScreens] = useState<number>(0);

  // License Key Studio State
  const [keyPlan, setKeyPlan] = useState<Exclude<SubscriptionPlanId, 'TRIAL'>>('STARTER');
  const [keyDays, setKeyDays] = useState<number>(365);
  const [keyPrice, setKeyPrice] = useState<number>(
    calculatePlanPrice(effectivePlans.STARTER, 365).netBaseINR
  );
  const [keyBuyerNote, setKeyBuyerNote] = useState<string>('');
  const [keyBuyerPhone, setKeyBuyerPhone] = useState<string>('');

  // SaaS Revenue Form State
  const [billTenantId, setBillTenantId] = useState<string>(organisations[0]?.tenantId ?? '');
  const [billPlan, setBillPlan] = useState<SubscriptionPlanId>('STARTER');
  const [billDays, setBillDays] = useState<number>(30);
  const [billBaseAmount, setBillBaseAmount] = useState<number>(effectivePlans.STARTER.monthlyPriceINR);
  const [billMode, setBillMode] = useState<PaymentMode>('UPI');
  const [billRef, setBillRef] = useState<string>('');

  // Platform Settings State
  const [cfgForm, setCfgForm] = useState<PlatformCommercialConfig>(platformConfig);

  useEffect(() => {
    setCfgForm(platformConfig);
    setPlanDrafts(getEffectivePlans(platformConfig));
  }, [platformConfig]);

  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm space-y-2">
        <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
          <ShieldAlert className="h-5 w-5" /> Restricted — Software Owner Console Only
        </div>
        <p className="text-xs text-slate-600">
          This commercial control center is restricted strictly to registered Platform Super-Admins (<code className="rounded bg-slate-100 px-1">/saas_admins/{'{uid}'}</code>). Customer distributor accounts cannot access other tenants, license keys, or platform revenue.
        </p>
      </div>
    );
  }

  const metrics = computeSaasRevenueMetrics(organisations, saasBillingInvoices);
  const liveQuote = calculatePlanPrice(planDrafts[calcPlan], calcDays, calcExtraUsers, calcExtraScreens);

  const handlePlanChange = (org: TenantOrganisation, planId: SubscriptionPlanId) => {
    const today = new Date().toISOString().slice(0, 10);
    const nextExp =
      planId === 'TRIAL'
        ? org.trialEndsAt || computeExtendedExpiry(undefined, platformConfig.defaultTrialDays || 14, today)
        : org.licenseExpiresAt || computeExtendedExpiry(undefined, 30, today);
    const updated: TenantOrganisation = {
      ...org,
      planId,
      status: planId === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
      licenseExpiresAt: planId === 'TRIAL' ? org.licenseExpiresAt : nextExp,
      accessExpiresAtMs: new Date(`${nextExp}T23:59:59Z`).getTime(),
      suspendedReason: ''
    };
    void onUpdateTenant(updated);
    onNotify(`Updated ${org.companyName} to ${effectivePlans[planId].name}.`);
  };

  const handleExtendDays = (org: TenantOrganisation, days: number) => {
    const today = new Date().toISOString().slice(0, 10);
    const isTrial = org.planId === 'TRIAL';
    const currentExp = isTrial ? org.trialEndsAt : org.licenseExpiresAt;
    const nextExp = computeExtendedExpiry(currentExp, days, today);
    const updated: TenantOrganisation = {
      ...org,
      status: isTrial ? 'TRIAL' : 'ACTIVE',
      trialEndsAt: isTrial ? nextExp : org.trialEndsAt,
      licenseExpiresAt: isTrial ? org.licenseExpiresAt : nextExp,
      accessExpiresAtMs: new Date(`${nextExp}T23:59:59Z`).getTime(),
      suspendedReason: ''
    };
    void onUpdateTenant(updated);
    onNotify(`Extended ${org.companyName} access by +${days} days (valid until ${nextExp}).`);
  };

  const handleToggleSuspend = (org: TenantOrganisation) => {
    const suspending = org.status !== 'SUSPENDED';
    if (
      suspending &&
      typeof window !== 'undefined' &&
      !window.confirm(`Suspend ${org.companyName}? All users in this workspace will be locked out immediately.`)
    ) {
      return;
    }
    const updated: TenantOrganisation = {
      ...org,
      status: suspending ? 'SUSPENDED' : org.planId === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
      suspendedReason: suspending ? 'Subscription payment pending — contact Software Owner.' : ''
    };
    void onUpdateTenant(updated);
    onNotify(
      suspending
        ? `Suspended ${org.companyName}. Access is now locked immediately.`
        : `Reactivated ${org.companyName}.`
    );
  };

  const handleToggleFeature = (org: TenantOrganisation, feature: SaasFeatureFlag) => {
    const currentlyEnabled = hasEffectiveFeature(org, feature);
    const updated: TenantOrganisation = {
      ...org,
      featureOverrides: {
        ...(org.featureOverrides ?? {}),
        [feature]: !currentlyEnabled
      }
    };
    void onUpdateTenant(updated);
    onNotify(`${feature} ${!currentlyEnabled ? 'ENABLED' : 'DISABLED'} for ${org.companyName}.`);
  };

  const handleQuotaOverride = (
    org: TenantOrganisation,
    field: 'customMaxUsers' | 'customMaxConcurrentScreens' | 'customMaxWarehouses' | 'customMaxMonthlyInvoices',
    rawValue: number
  ) => {
    const updated: TenantOrganisation = {
      ...org,
      [field]: rawValue > 0 ? Math.floor(rawValue) : undefined
    };
    void onUpdateTenant(updated);
  };

  const updatePlanField = (
    planId: SubscriptionPlanId,
    field: keyof SubscriptionPlan,
    val: string | number
  ) => {
    setPlanDrafts((prev) => ({
      ...prev,
      [planId]: {
        ...prev[planId],
        [field]: val
      }
    }));
  };

  const updatePlanDiscount = (
    planId: SubscriptionPlanId,
    key: 'd90' | 'd180' | 'd365',
    val: number
  ) => {
    setPlanDrafts((prev) => ({
      ...prev,
      [planId]: {
        ...prev[planId],
        durationDiscounts: {
          ...(prev[planId].durationDiscounts ?? { d90: 0, d180: 0, d365: 0 }),
          [key]: Math.min(80, Math.max(0, val))
        }
      }
    }));
  };

  const handlePublishPlans = () => {
    const updatedCfg: PlatformCommercialConfig = {
      ...cfgForm,
      customPlans: planDrafts
    };
    void onSavePlatformConfig(updatedCfg);
    onNotify('Published updated Commercial Plans (Users, Simultaneous Screens, Prices & Duration Discounts) live.');
  };

  const handleApplyQuoteToLicense = () => {
    setKeyPlan(calcPlan);
    setKeyDays(calcDays);
    setKeyPrice(liveQuote.netBaseINR);
    setKeyBuyerNote(
      `${planDrafts[calcPlan].name}${calcExtraUsers > 0 ? ` +${calcExtraUsers} Users` : ''}${calcExtraScreens > 0 ? ` +${calcExtraScreens} Screens` : ''}`
    );
    setView('licenses');
    onNotify(`Loaded ${formatINR(liveQuote.netBaseINR)} (${calcDays}d ${calcPlan}) into License Key Studio.`);
  };

  const handleApplyQuoteToBilling = () => {
    setBillPlan(calcPlan);
    setBillDays(calcDays);
    setBillBaseAmount(liveQuote.netBaseINR);
    setView('revenue');
    onNotify(`Loaded ${formatINR(liveQuote.netBaseINR)} (${calcDays}d ${calcPlan}) into Subscription Payment form.`);
  };

  const handleGenerateKey = (e: React.FormEvent) => {
    e.preventDefault();
    const keyCode = generateLicenseKey(keyPlan);
    const key: LicenseKey = {
      id: keyCode,
      keyCode,
      planId: keyPlan,
      durationDays: Math.max(1, keyDays),
      priceINR: Math.max(0, keyPrice),
      issuedToNote: keyBuyerNote.trim() || undefined,
      active: true,
      createdBy: user.displayName,
      createdAt: new Date().toISOString()
    };
    void onCreateLicenseKey(key);
    setKeyBuyerNote('');
    onNotify(`Commercial License Key ${keyCode} generated (${effectivePlans[keyPlan].name}, ${key.durationDays} days).`);
  };

  const handleCopyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      onNotify(`Copied ${label} to clipboard.`);
    }
  };

  const handleRecordBilling = (e: React.FormEvent) => {
    e.preventDefault();
    const targetOrg = organisations.find((o) => o.tenantId === (billTenantId || organisations[0]?.tenantId));
    if (!targetOrg || !billRef.trim()) {
      onNotify('Select a customer tenant and enter the UPI/NEFT UTR reference.');
      return;
    }
    if (billBaseAmount <= 0) {
      onNotify('Enter a valid Base SaaS Fee greater than ₹0.');
      return;
    }
    const inv = createSaasBillingInvoice({
      invoiceNumber: `DF-SUB/${String(saasBillingInvoices.length + 1).padStart(4, '0')}`,
      tenantId: targetOrg.tenantId,
      companyName: targetOrg.companyName,
      planId: billPlan,
      billingCycleDays: Math.max(1, billDays),
      baseAmountINR: billBaseAmount,
      paymentMode: billMode,
      referenceNo: billRef
    });
    void onRecordSaasBilling(inv);
    setBillRef('');
    onNotify(`Recorded SaaS Subscription Receipt ${inv.invoiceNumber} (${formatINR(inv.totalAmountINR)} incl. 18% GST).`);
  };

  const handleExportRevenueCsv = () => {
    const csv = buildSaasRevenueCsv(saasBillingInvoices);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `distributionflow-saas-revenue-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported SaaS Revenue & GST CSV.');
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    void onSavePlatformConfig({ ...cfgForm, customPlans: planDrafts });
    onNotify('Global Platform Commercial Settings published to all customer workspaces.');
  };

  return (
    <div className="space-y-6">
      {/* Executive Header & Mode Banner */}
      <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500">
              <Crown className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold">Software Owner Commercial Console</h2>
              <p className="text-xs text-slate-300">
                Design plans (Users, Durations &amp; Simultaneous Screens), mint License Keys &amp; control tenants
                {demoMode ? ' • Demo Preview Mode' : ' • Live Firestore Super-Admin'}
              </p>
            </div>
          </div>
          <span className="max-w-full rounded-xl bg-emerald-500/20 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 break-words">
            Parent Company Exclusive • Spark Load: {metrics.sparkCapacityUsedPercent}% ({metrics.activePaidTenants + metrics.trialTenants}/15 Pilot Tenants)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5 text-xs">
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">Monthly Recurring (MRR)</p>
            <p className="mt-1 text-lg font-bold">{formatINR(metrics.mrrINR)}</p>
            <p className="text-[11px] text-indigo-300">ARR: {formatINR(metrics.arrINR)}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">Paid Active Tenants</p>
            <p className="mt-1 text-lg font-bold text-emerald-300">{metrics.activePaidTenants}</p>
            <p className="text-[11px] text-slate-300">Total Orgs: {metrics.totalTenants}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">Trial / Suspended</p>
            <p className="mt-1 text-lg font-bold text-amber-300">{metrics.trialTenants} / {metrics.suspendedTenants}</p>
            <p className="text-[11px] text-slate-300">Conversion pipeline</p>
          </div>
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">Active Platform Users</p>
            <p className="mt-1 text-lg font-bold">{metrics.totalActiveUsers}</p>
            <p className="text-[11px] text-slate-300">{metrics.totalMonthlyInvoices} bills/mo</p>
          </div>
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">Collected SaaS Revenue</p>
            <p className="mt-1 text-lg font-bold text-emerald-300">{formatINR(metrics.collectedRevenueINR)}</p>
            <p className="text-[11px] text-slate-300">{saasBillingInvoices.length} Receipt(s)</p>
          </div>
        </div>
      </div>

      {/* Console Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {([
          ['tenants', 'Customer Tenants', Users],
          ['plans', 'Plan Designer (Users & Screens)', Layers],
          ['licenses', 'License Key Studio', KeyRound],
          ['revenue', 'SaaS Revenue Ledger', IndianRupee],
          ['platform', 'Global Controls & UPI', Settings]
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              view === id ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {/* TAB 1: CUSTOMER TENANTS & ACCESS CONTROL */}
      {view === 'tenants' && (
        <div className="space-y-3">
          {organisations.length === 0 ? (
            <div className="rounded-2xl bg-white p-6 text-xs text-slate-500 shadow-sm">
              No customer organisations registered yet.
            </div>
          ) : (
            organisations.map((org) => {
              const plan = effectivePlans[org.planId] ?? effectivePlans.TRIAL;
              const maxUsers = org.customMaxUsers ?? plan.maxUsers;
              const maxScreens = org.customMaxConcurrentScreens ?? plan.maxConcurrentScreens;
              const maxWh = org.customMaxWarehouses ?? plan.maxWarehouses;
              const maxInv = org.customMaxMonthlyInvoices ?? plan.maxMonthlyInvoices;
              const isExpanded = expandedTenantId === org.tenantId;
              const expiry = org.planId === 'TRIAL' ? org.trialEndsAt : org.licenseExpiresAt;

              return (
                <div key={org.tenantId} className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{org.companyName}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            org.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : org.status === 'SUSPENDED'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {org.status}
                        </span>
                        <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                          {org.planId}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-500">
                        Tenant ID: <span className="font-mono">{org.tenantId}</span> • Owner: {org.ownerEmail}
                        {expiry ? ` • Valid Until: ${expiry}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={org.planId}
                        onChange={(e) => handlePlanChange(org, e.target.value as SubscriptionPlanId)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-indigo-700"
                      >
                        {Object.values(effectivePlans).map((p) => (
                          <option key={p.id} value={p.id}>{p.name} ({formatINR(p.monthlyPriceINR)}/mo)</option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleExtendDays(org, 30)}
                        className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Calendar className="h-3.5 w-3.5" /> +30d
                      </button>
                      <button
                        onClick={() => handleExtendDays(org, 365)}
                        className="rounded-lg bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        +1 Yr
                      </button>
                      <button
                        onClick={() => handleToggleSuspend(org)}
                        className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold ${
                          org.status === 'SUSPENDED'
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {org.status === 'SUSPENDED' ? (
                          <><CheckCircle2 className="h-3.5 w-3.5" /> Reactivate</>
                        ) : (
                          <><Ban className="h-3.5 w-3.5" /> Suspend</>
                        )}
                      </button>
                      <button
                        onClick={() => setExpandedTenantId(isExpanded ? null : org.tenantId)}
                        className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        <Sliders className="h-3.5 w-3.5" /> {isExpanded ? 'Hide Controls' : 'Quotas & Modules'}
                      </button>
                    </div>
                  </div>

                  {/* Usage Meters (Users, Simultaneous Screens, Warehouses, Monthly Invoices) */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-4">
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>Named Users</span><strong>{org.activeUsersCount} / {maxUsers}</strong>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-indigo-600" style={{ width: `${Math.min(100, (org.activeUsersCount / Math.max(1, maxUsers)) * 100)}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>Simultaneous Screens</span><strong>{org.activeScreensCount ?? 1} / {maxScreens}</strong>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-violet-600" style={{ width: `${Math.min(100, ((org.activeScreensCount ?? 1) / Math.max(1, maxScreens)) * 100)}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>Warehouses</span><strong>{org.warehousesCount} / {maxWh}</strong>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, (org.warehousesCount / Math.max(1, maxWh)) * 100)}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>Monthly Invoices</span><strong>{org.monthlyInvoicesCount} / {maxInv}</strong>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-amber-600" style={{ width: `${Math.min(100, (org.monthlyInvoicesCount / Math.max(1, maxInv)) * 100)}%` }} />
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 pt-3 space-y-4">
                      <div>
                        <p className="mb-2 font-bold text-slate-700">Custom Quota Overrides (Leave 0 for Plan Default)</p>
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                          <div>
                            <label className="text-[10px] text-slate-500">Custom Max Users</label>
                            <NumericInput
                              min={0}
                              value={org.customMaxUsers ?? 0}
                              onChange={(v) => handleQuotaOverride(org, 'customMaxUsers', v)}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500">Custom Simultaneous Screens</label>
                            <NumericInput
                              min={0}
                              value={org.customMaxConcurrentScreens ?? 0}
                              onChange={(v) => handleQuotaOverride(org, 'customMaxConcurrentScreens', v)}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500">Custom Max Warehouses</label>
                            <NumericInput
                              min={0}
                              value={org.customMaxWarehouses ?? 0}
                              onChange={(v) => handleQuotaOverride(org, 'customMaxWarehouses', v)}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500">Custom Max Invoices/Mo</label>
                            <NumericInput
                              min={0}
                              value={org.customMaxMonthlyInvoices ?? 0}
                              onChange={(v) => handleQuotaOverride(org, 'customMaxMonthlyInvoices', v)}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 font-bold text-slate-700">Module Access Control (Feature Flags)</p>
                        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                          {ALL_FEATURE_FLAGS.map((f) => {
                            const enabled = hasEffectiveFeature(org, f.id);
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => handleToggleFeature(org, f.id)}
                                className={`rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                                  enabled
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                                }`}
                              >
                                {enabled ? '✓ ' : '✕ '}
                                {f.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: COMMERCIAL PLAN DESIGNER (USERS, DURATIONS & SIMULTANEOUS SCREENS) */}
      {view === 'plans' && (
        <div className="space-y-6 text-xs">
          {/* Interactive Quote Calculator */}
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Monitor className="h-5 w-5 text-indigo-600" />
                <div>
                  <h3 className="text-sm font-bold text-indigo-950">Commercial Plan Quote Calculator (Users × Duration × Simultaneous Screens)</h3>
                  <p className="text-indigo-800">Price custom customer deals with automatic duration discounts &amp; 18% GST</p>
                </div>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Base Plan Tier</label>
                <select
                  value={calcPlan}
                  onChange={(e) => setCalcPlan(e.target.value as Exclude<SubscriptionPlanId, 'TRIAL'>)}
                  className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 font-semibold"
                >
                  <option value="STARTER">{planDrafts.STARTER.name}</option>
                  <option value="GROWTH">{planDrafts.GROWTH.name}</option>
                  <option value="ENTERPRISE">{planDrafts.ENTERPRISE.name}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Subscription Duration</label>
                <select
                  value={calcDays}
                  onChange={(e) => setCalcDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 font-semibold"
                >
                  <option value={30}>30 Days (Monthly • 0% off)</option>
                  <option value={90}>90 Days (Quarterly • {planDrafts[calcPlan].durationDiscounts?.d90 ?? 5}% off)</option>
                  <option value={180}>180 Days (Half-Yearly • {planDrafts[calcPlan].durationDiscounts?.d180 ?? 10}% off)</option>
                  <option value={365}>365 Days (Annual • {planDrafts[calcPlan].durationDiscounts?.d365 ?? 17}% off)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Add-On Named Users (+{formatINR(planDrafts[calcPlan].extraUserPriceINR ?? 0)}/mo)
                </label>
                <NumericInput
                  min={0}
                  value={calcExtraUsers}
                  onChange={setCalcExtraUsers}
                  className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">
                  Add-On Simultaneous Screens (+{formatINR(planDrafts[calcPlan].extraScreenPriceINR ?? 0)}/mo)
                </label>
                <NumericInput
                  min={0}
                  value={calcExtraScreens}
                  onChange={setCalcExtraScreens}
                  className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 font-semibold"
                />
              </div>
            </div>

            <div className="grid gap-3 rounded-xl bg-white p-4 md:grid-cols-4">
              <div>
                <p className="text-[11px] text-slate-500">Included Capacity</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {planDrafts[calcPlan].maxUsers + calcExtraUsers} Users • {planDrafts[calcPlan].maxConcurrentScreens + calcExtraScreens} Screens
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Net Base Fee (After {liveQuote.discountPercent}% Off)</p>
                <p className="mt-0.5 text-sm font-bold text-indigo-700">{formatINR(liveQuote.netBaseINR)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">GST @18% (SAC 998314)</p>
                <p className="mt-0.5 font-bold text-slate-700">{formatINR(liveQuote.gst18INR)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Total Customer Payable</p>
                <p className="mt-0.5 text-base font-bold text-emerald-700">{formatINR(liveQuote.grandTotalINR)}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleApplyQuoteToLicense}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                Load Quote into License Key Studio
              </button>
              <button
                type="button"
                onClick={handleApplyQuoteToBilling}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
              >
                Load Quote into Subscription Payment
              </button>
            </div>
          </div>

          {/* Editable Commercial Plan Matrix */}
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Configure Commercial Plan Tiers</h3>
                <p className="text-slate-500">Edit base monthly rates, named user caps, simultaneous screen limits, and duration discounts live</p>
              </div>
              <button
                type="button"
                onClick={handlePublishPlans}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                Publish Plan Catalog to Live App
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {(['TRIAL', 'STARTER', 'GROWTH', 'ENTERPRISE'] as SubscriptionPlanId[]).map((pid) => {
                const p = planDrafts[pid];
                return (
                  <div key={pid} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono font-bold text-indigo-700">{pid}</span>
                      <span className="font-bold text-slate-900">{formatINR(p.monthlyPriceINR)} / mo</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="col-span-2">
                        <label className="text-[10px] text-slate-500">Plan Display Name</label>
                        <input
                          value={p.name}
                          onChange={(e) => updatePlanField(pid, 'name', e.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Monthly Price (₹ Excl. GST)</label>
                        <NumericInput
                          min={0}
                          value={p.monthlyPriceINR}
                          onChange={(v) => updatePlanField(pid, 'monthlyPriceINR', v)}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Max Named Users</label>
                        <NumericInput
                          min={1}
                          value={p.maxUsers}
                          onChange={(v) => updatePlanField(pid, 'maxUsers', v)}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-violet-700">Max Simultaneous Screens</label>
                        <NumericInput
                          min={1}
                          value={p.maxConcurrentScreens}
                          onChange={(v) => updatePlanField(pid, 'maxConcurrentScreens', v)}
                          className="w-full rounded-lg border border-violet-200 bg-violet-50/40 px-2.5 py-1.5 font-bold text-violet-900"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Max Warehouses</label>
                        <NumericInput
                          min={1}
                          value={p.maxWarehouses}
                          onChange={(v) => updatePlanField(pid, 'maxWarehouses', v)}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Max Invoices / Month</label>
                        <NumericInput
                          min={10}
                          value={p.maxMonthlyInvoices}
                          onChange={(v) => updatePlanField(pid, 'maxMonthlyInvoices', v)}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500">Add-On User / Screen (₹/mo)</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <NumericInput
                            min={0}
                            value={p.extraUserPriceINR ?? 0}
                            onChange={(v) => updatePlanField(pid, 'extraUserPriceINR', v)}
                            placeholder="User ₹"
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 font-semibold"
                          />
                          <NumericInput
                            min={0}
                            value={p.extraScreenPriceINR ?? 0}
                            onChange={(v) => updatePlanField(pid, 'extraScreenPriceINR', v)}
                            placeholder="Scr ₹"
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                    {pid !== 'TRIAL' && (
                      <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2">
                        <div>
                          <label className="text-[10px] text-slate-500">90d Disc %</label>
                          <NumericInput
                            min={0}
                            max={80}
                            value={p.durationDiscounts?.d90 ?? 5}
                            onChange={(v) => updatePlanDiscount(pid, 'd90', v)}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1 font-semibold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500">180d Disc %</label>
                          <NumericInput
                            min={0}
                            max={80}
                            value={p.durationDiscounts?.d180 ?? 10}
                            onChange={(v) => updatePlanDiscount(pid, 'd180', v)}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1 font-semibold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-500">365d Disc %</label>
                          <NumericInput
                            min={0}
                            max={80}
                            value={p.durationDiscounts?.d365 ?? 17}
                            onChange={(v) => updatePlanDiscount(pid, 'd365', v)}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1 font-semibold"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: COMMERCIAL LICENSE KEY STUDIO */}
      {view === 'licenses' && (
        <div className="space-y-5">
          <form onSubmit={handleGenerateKey} className="rounded-2xl bg-white p-5 shadow-sm space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-indigo-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Generate Commercial Activation License Key</h3>
                <p className="text-slate-500">
                  Sell subscriptions via UPI/NEFT (0% payment gateway fee) and issue single-use keys that automatically activate customer workspaces.
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-5">
              <div>
                <label className="mb-1 block font-medium text-slate-600">Commercial Tier</label>
                <select
                  value={keyPlan}
                  onChange={(e) => {
                    const p = e.target.value as Exclude<SubscriptionPlanId, 'TRIAL'>;
                    setKeyPlan(p);
                    setKeyPrice(calculatePlanPrice(effectivePlans[p], keyDays).netBaseINR);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
                >
                  <option value="STARTER">{effectivePlans.STARTER.name} ({formatINR(effectivePlans.STARTER.monthlyPriceINR)}/mo)</option>
                  <option value="GROWTH">{effectivePlans.GROWTH.name} ({formatINR(effectivePlans.GROWTH.monthlyPriceINR)}/mo)</option>
                  <option value="ENTERPRISE">{effectivePlans.ENTERPRISE.name} ({formatINR(effectivePlans.ENTERPRISE.monthlyPriceINR)}/mo)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Duration (Days)</label>
                <select
                  value={keyDays}
                  onChange={(e) => {
                    const d = Number(e.target.value);
                    setKeyDays(d);
                    setKeyPrice(calculatePlanPrice(effectivePlans[keyPlan], d).netBaseINR);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
                >
                  <option value={30}>30 Days (Monthly)</option>
                  <option value={90}>90 Days (Quarterly)</option>
                  <option value={180}>180 Days (Half-Yearly)</option>
                  <option value={365}>365 Days (Annual)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Sale Price (INR)</label>
                <NumericInput
                  min={0}
                  value={keyPrice}
                  onChange={setKeyPrice}
                  placeholder="Sale Price"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Buyer / Company Note</label>
                <input
                  value={keyBuyerNote}
                  onChange={(e) => setKeyBuyerNote(e.target.value)}
                  placeholder="e.g. Kaveri Agencies"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Buyer WhatsApp (Optional)</label>
                <input
                  value={keyBuyerPhone}
                  onChange={(e) => setKeyBuyerPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Mint Commercial License Key
            </button>
          </form>

          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs">
            <h3 className="font-bold text-slate-900">Issued License Keys ({licenseKeys.length})</h3>
            {licenseKeys.length === 0 ? (
              <p className="text-slate-500">No license keys generated yet.</p>
            ) : (
              licenseKeys.map((k) => (
                <div key={k.keyCode} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-sm font-bold text-indigo-800">
                        {k.keyCode}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">{k.planId} • {k.durationDays}d</span>
                      <span className="font-semibold text-slate-700">{formatINR(k.priceINR)}</span>
                      {k.active ? (
                        <span className="font-bold text-emerald-700">ACTIVE (Unused)</span>
                      ) : (
                        <span className="font-semibold text-slate-400">
                          {k.redeemedByTenantId ? `Redeemed by ${k.redeemedByTenantId}` : 'Revoked'}
                        </span>
                      )}
                    </div>
                    {k.issuedToNote && <p className="mt-1 text-[11px] text-slate-500">Issued for: {k.issuedToNote}</p>}
                  </div>

                  {k.active && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => handleCopyText(k.keyCode, k.keyCode)}
                        className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </button>
                      <a
                        href={buildWhatsAppLicenseDeliveryUrl(
                          keyBuyerPhone,
                          k.issuedToNote || 'Valued Partner',
                          k,
                          platformConfig.platformBrandName
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" /> Send via WhatsApp
                      </a>
                      <button
                        onClick={() => void onRevokeLicenseKey(k.keyCode)}
                        className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Ban className="h-3.5 w-3.5" /> Revoke
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SAAS REVENUE LEDGER */}
      {view === 'revenue' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <form onSubmit={handleRecordBilling} className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs lg:col-span-2">
            <h3 className="text-sm font-bold text-slate-900">Record Customer Subscription Payment</h3>
            <select
              value={billTenantId || organisations[0]?.tenantId || ''}
              onChange={(e) => setBillTenantId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            >
              {organisations.map((o) => (
                <option key={o.tenantId} value={o.tenantId}>{o.companyName} ({o.tenantId})</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={billPlan}
                onChange={(e) => {
                  const nextPlan = e.target.value as SubscriptionPlanId;
                  setBillPlan(nextPlan);
                  setBillBaseAmount(calculatePlanPrice(effectivePlans[nextPlan], billDays).netBaseINR);
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              >
                <option value="STARTER">{effectivePlans.STARTER.name}</option>
                <option value="GROWTH">{effectivePlans.GROWTH.name}</option>
                <option value="ENTERPRISE">{effectivePlans.ENTERPRISE.name}</option>
              </select>
              <NumericInput
                min={1}
                value={billDays}
                onChange={(d) => {
                  setBillDays(d);
                  if (d >= 1) {
                    setBillBaseAmount(calculatePlanPrice(effectivePlans[billPlan], d).netBaseINR);
                  }
                }}
                placeholder="Cycle Days"
                ariaLabel="Billing Cycle Days"
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <NumericInput
                min={0}
                allowDecimal
                value={billBaseAmount}
                onChange={setBillBaseAmount}
                placeholder="Base Fee (Excl. 18% GST)"
                ariaLabel="Base SaaS Fee"
                className="rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
              <select
                value={billMode}
                onChange={(e) => setBillMode(e.target.value as PaymentMode)}
                className="rounded-xl border border-slate-200 px-3 py-2"
              >
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">NEFT / IMPS</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <input
              required
              value={billRef}
              onChange={(e) => setBillRef(e.target.value)}
              placeholder="UPI UTR / Bank Ref No *"
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
            <div className="rounded-xl bg-slate-50 p-3 space-y-1">
              <div className="flex justify-between"><span>Base SaaS Fee:</span><span>{formatINR(billBaseAmount)}</span></div>
              <div className="flex justify-between"><span>GST @18% (SAC 998314):</span><span>{formatINR(billBaseAmount * 0.18)}</span></div>
              <div className="flex justify-between border-t border-slate-200 pt-1 font-bold text-slate-900">
                <span>Total Receipt:</span><span>{formatINR(billBaseAmount * 1.18)}</span>
              </div>
            </div>
            <button type="submit" className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
              Record SaaS Subscription Receipt
            </button>
          </form>

          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs lg:col-span-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">SaaS Billing &amp; Revenue Ledger ({saasBillingInvoices.length})</h3>
              <button
                onClick={handleExportRevenueCsv}
                className="flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
            {saasBillingInvoices.length === 0 ? (
              <p className="text-slate-500">No commercial subscription receipts recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {saasBillingInvoices.map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3">
                    <div>
                      <p className="font-bold text-slate-900">{inv.invoiceNumber} — {inv.companyName}</p>
                      <p className="text-[11px] text-slate-500">
                        {inv.paidDate} • {inv.planId} ({inv.billingCycleDays}d) • {inv.paymentMode} ({inv.referenceNo})
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-emerald-700">{formatINR(inv.totalAmountINR)}</p>
                      <p className="text-[10px] text-slate-500">Base {formatINR(inv.baseAmountINR)} + GST {formatINR(inv.gstAmountINR)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: PLATFORM GLOBAL CONTROLS */}
      {view === 'platform' && (
        <form onSubmit={handleSaveConfig} className="rounded-2xl bg-white p-6 shadow-sm space-y-4 text-xs">
          <h3 className="text-sm font-bold text-slate-900">Global Commercial Controls &amp; Payment Collection Details</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">SaaS Brand Name</label>
              <input
                value={cfgForm.platformBrandName}
                onChange={(e) => setCfgForm({ ...cfgForm, platformBrandName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Owner UPI ID (Shown to Customers for Renewals)</label>
              <input
                value={cfgForm.ownerUpiId}
                onChange={(e) => setCfgForm({ ...cfgForm, ownerUpiId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Owner WhatsApp Support Mobile</label>
              <input
                value={cfgForm.ownerSupportPhone}
                onChange={(e) => setCfgForm({ ...cfgForm, ownerSupportPhone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Owner Support Email</label>
              <input
                value={cfgForm.ownerSupportEmail}
                onChange={(e) => setCfgForm({ ...cfgForm, ownerSupportEmail: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Default Free Trial Duration (Days)</label>
              <NumericInput
                min={1}
                max={90}
                value={cfgForm.defaultTrialDays}
                onChange={(v) => setCfgForm({ ...cfgForm, defaultTrialDays: v })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              />
            </div>
            <div className="flex flex-col justify-center gap-2 pt-2">
              <label className="flex items-center gap-2 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={cfgForm.allowPublicSignups}
                  onChange={(e) => setCfgForm({ ...cfgForm, allowPublicSignups: e.target.checked })}
                />
                Allow Public Self-Service Company Sign-Ups (Uncheck for Invite-Only)
              </label>
              <label className="flex items-center gap-2 font-semibold text-rose-700">
                <input
                  type="checkbox"
                  checked={cfgForm.maintenanceMode}
                  onChange={(e) => setCfgForm({ ...cfgForm, maintenanceMode: e.target.checked })}
                />
                Enable Global Maintenance Notice
              </label>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block font-medium text-slate-700">Global Broadcast Banner (Shown to All Logged-In Customer Tenants)</label>
              <input
                value={cfgForm.globalAnnouncement}
                onChange={(e) => setCfgForm({ ...cfgForm, globalAnnouncement: e.target.value })}
                placeholder="e.g. GSTR-1 filing due on 11th! Annual plan 20% discount available via WhatsApp."
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Publish Global Platform Settings
          </button>
        </form>
      )}
    </div>
  );
};
