import React from 'react';
import {
  Activity,
  Crown,
  ExternalLink,
  FlaskConical,
  Headphones,
  Home,
  IndianRupee,
  Layers,
  ShieldCheck,
  Users
} from 'lucide-react';
import type { AppLanguage, VendorRole } from '../types/domain';
import { tUi } from '../lib/uiTextDictionary';
import { formatINR } from '../lib/indianFormat';
import { VENDOR_ROLE_LABELS } from '../lib/vendorConsoleEngine';
import type { computeSaasRevenueMetrics } from '../lib/ownerConsoleEngine';
import type { VendorSectionId } from '../lib/vendorConsoleEngine';
import { vText } from '../lib/vendorRedesignEngine';
import { buildVendorEnvironmentMeta } from '../lib/vendorSystemHealthEngine';

interface BannerProps {
  demoMode: boolean;
  lang: AppLanguage;
  healthStatus?: 'HEALTHY' | 'ATTENTION' | 'CRITICAL';
  onOpenSystemHealth?: () => void;
}

export const VendorEnvironmentBanner: React.FC<BannerProps> = ({
  demoMode,
  lang,
  healthStatus = 'HEALTHY',
  onOpenSystemHealth
}) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const meta = buildVendorEnvironmentMeta(demoMode);
  const isDemo = meta.mode === 'DEMO';

  const healthLabel =
    healthStatus === 'CRITICAL'
      ? vText(lang, 'System Health: Action Needed', 'सिस्टम हेल्थ: तुरंत जाँचें')
      : healthStatus === 'ATTENTION'
        ? vText(lang, 'System Health: Attention', 'सिस्टम हेल्थ: ध्यान दें')
        : vText(lang, 'System Health: All Green', 'सिस्टम हेल्थ: सब ठीक');

  const healthPillCls =
    healthStatus === 'CRITICAL'
      ? 'bg-rose-600 text-white'
      : healthStatus === 'ATTENTION'
        ? 'bg-amber-600 text-white'
        : 'bg-emerald-700 text-white';

  return (
    <div
      role="status"
      data-testid="vendor-environment-banner"
      data-env-mode={meta.mode}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-xs shadow-sm ${
        isDemo
          ? 'border-amber-400 bg-amber-50 text-amber-950'
          : 'border-emerald-400 bg-emerald-50 text-emerald-950'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isDemo ? 'bg-amber-500 text-slate-950' : 'bg-emerald-700 text-white'
          }`}
        >
          {isDemo ? <FlaskConical className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="vendor-environment-badge"
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-wide ${
                isDemo ? 'bg-amber-500 text-slate-950' : 'bg-emerald-700 text-white'
              }`}
            >
              {isHi ? meta.badgeHinglish : meta.badgeEn}
            </span>
            <p className="font-extrabold text-slate-900">
              {isHi ? meta.titleHinglish : meta.titleEn}
            </p>
          </div>
          <p className="text-[11px] font-semibold opacity-90">
            {isHi ? meta.descriptionHinglish : meta.descriptionEn}
          </p>
        </div>
      </div>

      {onOpenSystemHealth && (
        <button
          type="button"
          data-testid="vendor-env-health-jump-btn"
          onClick={onOpenSystemHealth}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-sm ${healthPillCls}`}
        >
          <Activity className="h-4 w-4" />
          <span>{healthLabel}</span>
        </button>
      )}
    </div>
  );
};

interface QuickNavProps {
  lang: AppLanguage;
  activeSection: VendorSectionId;
  allowedSections: VendorSectionId[];
  canViewRevenue: boolean;
  onSelectSection: (sec: VendorSectionId) => void;
}

export const VendorTabletQuickNav: React.FC<QuickNavProps> = ({
  lang,
  activeSection,
  allowedSections,
  canViewRevenue,
  onSelectSection
}) => {
  const items: Array<{
    id: VendorSectionId;
    labelEn: string;
    labelHi: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', labelEn: 'Home', labelHi: 'होम', Icon: Home },
    { id: 'customers', labelEn: 'Customers', labelHi: 'ग्राहक', Icon: Users },
    {
      id: 'plans_revenue',
      labelEn: canViewRevenue ? 'Revenue' : 'Plans',
      labelHi: canViewRevenue ? 'आय' : 'प्लान',
      Icon: canViewRevenue ? IndianRupee : Layers
    },
    { id: 'support_tools', labelEn: 'Support', labelHi: 'सपोर्ट', Icon: Headphones },
    { id: 'settings_safety', labelEn: 'Health', labelHi: 'हेल्थ', Icon: Activity }
  ];

  const visible = items.filter((it) => allowedSections.includes(it.id));
  if (visible.length === 0) return null;

  return (
    <nav
      aria-label={vText(lang, 'Tablet Quick Navigation', 'टैबलेट त्वरित नेविगेशन')}
      data-testid="vendor-tablet-quick-nav"
      className="sticky bottom-2 z-30 mx-auto flex w-full items-center justify-around gap-1 rounded-2xl border border-slate-300 bg-white/95 p-1.5 shadow-lg backdrop-blur lg:hidden"
    >
      {visible.map(({ id, labelEn, labelHi, Icon }) => {
        const active = activeSection === id;
        return (
          <button
            key={id}
            type="button"
            data-testid={`vendor-quick-nav-${id}`}
            onClick={() => onSelectSection(id)}
            className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-extrabold transition ${
              active
                ? 'bg-indigo-700 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="truncate">{vText(lang, labelEn, labelHi)}</span>
          </button>
        );
      })}
    </nav>
  );
};


interface ExecutiveHeaderProps {
  lang: AppLanguage;
  demoMode: boolean;
  activeVendorRole: VendorRole;
  canViewRevenue: boolean;
  canLaunchDemo: boolean;
  metrics: ReturnType<typeof computeSaasRevenueMetrics>;
  receiptCount: number;
  onSwitchDemoVendorRole?: (role: VendorRole) => void;
  onLaunchCustomerDemo?: () => void;
}

export const VendorExecutiveHeader: React.FC<ExecutiveHeaderProps> = ({
  lang,
  demoMode,
  activeVendorRole,
  canViewRevenue,
  canLaunchDemo,
  metrics,
  receiptCount,
  onSwitchDemoVendorRole,
  onLaunchCustomerDemo
}) => {
  const saasBillingInvoices = { length: receiptCount };
  return (
      <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500">
              <Crown className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold">{tUi(lang, 'ui_parent_company_vendor_console_a308')}</h2>
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                  {VENDOR_ROLE_LABELS[activeVendorRole]}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                {vText(
                  lang,
                  `Exclusive Software Vendor Operations — Customers, Subscriptions, Revenue, Support & System Health${demoMode ? ' • Vendor Demo Mode' : ' • Live Firestore Verified'}`,
                  `सॉफ़्टवेयर Vendor संचालन — ग्राहक, सदस्यता, राजस्व, सपोर्ट और सिस्टम हेल्थ${demoMode ? ' • डेमो मोड' : ' • लाइव Firestore सत्यापित'}`
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Demo Mode 5-Role Vendor Organization Switcher */}
            {demoMode && onSwitchDemoVendorRole && (
              <select
                aria-label="Switch Vendor Organization Role"
                value={activeVendorRole}
                onChange={(e) => onSwitchDemoVendorRole(e.target.value as VendorRole)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
              >
                {(Object.keys(VENDOR_ROLE_LABELS) as VendorRole[]).map((r) => (
                  <option key={r} value={r}>{VENDOR_ROLE_LABELS[r]}</option>
                ))}
              </select>
            )}

            {/* ONE-WAY VENDOR -> DISTRIBUTOR DEMO LAUNCHER (Sales Pitch Mode) */}
            {canLaunchDemo && onLaunchCustomerDemo && (
              <button
                type="button"
                onClick={onLaunchCustomerDemo}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <ExternalLink className="h-3.5 w-3.5" /> {tUi(lang, 'ui_launch_distributor_demo_pitch_46f7')}
              </button>
            )}
          </div>
        </div>

        {/* Role-Aware Executive KPI Strip (Hides Revenue KPIs from Sales & Support!) */}
        <div className={`grid grid-cols-2 gap-3 text-xs ${canViewRevenue ? 'md:grid-cols-5' : 'md:grid-cols-3'}`}>
          {canViewRevenue && (
            <div className="rounded-xl bg-white/10 p-3">
              <p className="text-slate-300">{tUi(lang, 'ui_monthly_recurring_mrr_ad79')}</p>
              <p className="mt-1 text-lg font-bold">{formatINR(metrics.mrrINR)}</p>
              <p className="text-[11px] text-indigo-300">ARR: {formatINR(metrics.arrINR)}</p>
            </div>
          )}
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">{tUi(lang, 'ui_paid_active_tenants_865a')}</p>
            <p className="mt-1 text-lg font-bold text-emerald-300">{metrics.activePaidTenants}</p>
            <p className="text-[11px] text-slate-300">Total Orgs: {metrics.totalTenants}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">{tUi(lang, 'ui_trial_suspended_9c8b')}</p>
            <p className="mt-1 text-lg font-bold text-amber-300">{metrics.trialTenants} / {metrics.suspendedTenants}</p>
            <p className="text-[11px] text-slate-300">{tUi(lang, 'ui_conversion_pipeline_d4c4')}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-3">
            <p className="text-slate-300">{tUi(lang, 'ui_active_platform_users_375f')}</p>
            <p className="mt-1 text-lg font-bold">{metrics.totalActiveUsers}</p>
            <p className="text-[11px] text-slate-300">Spark Load: {metrics.sparkCapacityUsedPercent}%</p>
          </div>
          {canViewRevenue && (
            <div className="rounded-xl bg-white/10 p-3">
              <p className="text-slate-300">{tUi(lang, 'ui_collected_saas_revenue_bb2a')}</p>
              <p className="mt-1 text-lg font-bold text-emerald-300">{formatINR(metrics.collectedRevenueINR)}</p>
              <p className="text-[11px] text-slate-300">{saasBillingInvoices.length} Receipt(s)</p>
            </div>
          )}
        </div>
      </div>
  );
};
