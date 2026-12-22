import React, { useEffect, useState } from 'react';
import {
  Crown, KeyRound, IndianRupee, Settings, ShieldAlert, CheckCircle2,
  Ban, Copy, MessageCircle, Download, Plus, Sliders, Calendar, Users,
  Monitor, Layers, Headphones, Shield, ExternalLink, Printer, Activity, Home, RotateCcw, Search
} from 'lucide-react';
import {
  AppLanguage,
  CustomerType,
  CustomPlanRecord,
  LicenseKey,
  PaymentMode,
  PlatformCommercialConfig,
  SaasBillingInvoice,
  SaasFeatureFlag,
  SubscriptionPlan,
  SubscriptionPlanId,
  TenantOrganisation,
  UserProfile,
  VendorLead,
  VendorMember,
  VendorRole,
  VendorChangeLog,
  VendorSupportTicket
} from '../types/domain';
import {
  ALL_FEATURE_FLAGS,
  buildSaasRevenueCsv,
  buildWhatsAppLicenseDeliveryUrl,
  calculatePlanPrice,
  computeExtendedExpiry,
  computeSaasRevenueMetrics,
  generateLicenseKey,
  getEffectivePlans,
  hasEffectiveFeature
} from '../lib/ownerConsoleEngine';
import {
  getAllowedVendorSections,
  getAllowedVendorTabs,
  hasVendorPermission,
  VENDOR_ROLE_LABELS,
  VendorSectionId,
  VendorTabId
} from '../lib/vendorConsoleEngine';
import { formatINR } from '../lib/indianFormat';
import { APP_VERSION_INFO, DEFAULT_WHATS_NEW } from '../lib/appVersion';
import { NumericInput } from './NumericInput';
import {
  buildWhatsAppRenewalNudgeUrl,
  computeTenantHealthAndRadar
} from '../lib/commercialGrowthEngine';
import {
  VendorDocModalState,
  VendorDocumentPreviewModal
} from './VendorDocumentPreviewModal';
import {
  VendorSalesCrmView,
  VendorSupportDeskView,
  VendorTeamView
} from './VendorOrgModules';
import { VendorPlanDesignerPro } from './VendorPlanDesignerPro';
import { VendorReleaseControlsHub } from './VendorReleaseControlsHub';
import { VendorSuiteCataloguePanel } from './VendorSuiteCataloguePanel';
import { VendorSuiteControlsPanel } from './VendorSuiteControlsPanel';
import { buildSuiteSubscriptionInvoice } from '../lib/vendorSuiteEngine';
import { resolveAddonPacks, resolvePlanCatalog } from '../lib/vendorUpgradeEngine';
import {
  buildEntitlementsForLicenseKey,
  buildEntitlementsMigrationPlan,
  computeEntitlementsFromLegacyTenant,
  rollbackTenantEntitlements
} from '../lib/entitlementsEngine';
import { getIstDateIso, getIstDateTimeIso, parseIstDateEndMs } from '../lib/istDate';
import {
  computeCustomerHealthScore,
  consumeVendorUndoSnapshot,
  filterVendorOrganisationsByQuery,
  loadActiveVendorUndoRecords,
  pushVendorUndoSnapshot,
  vText,
  type VendorUndoRecord
} from '../lib/vendorRedesignEngine';
import { VirtualList } from './VirtualList';
import { VendorHomeAndHealthView } from './VendorHomeAndHealthView';
import { VendorCustomer360Modal, type CustomerWizardKind } from './VendorCustomer360Modal';
import { VendorActionWizardsModal } from './VendorActionWizardsModal';
import {
  VendorRenewalsAndLedgerView,
  VendorSafetyAndFairUsePanel,
  VendorSupportToolsPanel
} from './VendorSupportAndFairUseTools';

interface Props {
  user: UserProfile;
  isSuperAdmin: boolean;
  vendorRole: VendorRole | null;
  demoMode: boolean;
  organisations: TenantOrganisation[];
  licenseKeys: LicenseKey[];
  saasBillingInvoices: SaasBillingInvoice[];
  platformConfig: PlatformCommercialConfig;
  vendorLeads: VendorLead[];
  vendorTickets: VendorSupportTicket[];
  lang?: AppLanguage;
  vendorTeam: VendorMember[];
  vendorChangeLogs?: VendorChangeLog[];
  onRecordVendorChangeLog?: (log: VendorChangeLog) => Promise<void> | void;
  onSwitchDemoVendorRole?: (role: VendorRole) => void;
  onLaunchCustomerDemo?: () => void;
  onUpdateTenant: (org: TenantOrganisation) => Promise<void>;
  onCreateLicenseKey: (key: LicenseKey) => Promise<void>;
  onRevokeLicenseKey: (keyCode: string) => Promise<void>;
  onRecordSaasBilling: (inv: SaasBillingInvoice) => Promise<void>;
  onSavePlatformConfig: (cfg: PlatformCommercialConfig) => Promise<void>;
  onSaveVendorLead: (lead: VendorLead) => Promise<void>;
  onSaveVendorTicket: (ticket: VendorSupportTicket) => Promise<void>;
  onSaveVendorMember: (member: VendorMember) => Promise<void>;
  onNotify: (msg: string) => void;
}

const EMPTY_CHANGE_LOGS: VendorChangeLog[] = [];

export const OwnerConsolePanel: React.FC<Props> = ({
  user,
  isSuperAdmin,
  vendorRole,
  demoMode,
  organisations,
  licenseKeys,
  saasBillingInvoices,
  platformConfig,
  vendorLeads,
  vendorTickets,
  lang = 'en',
  vendorTeam,
  vendorChangeLogs = EMPTY_CHANGE_LOGS,
  onRecordVendorChangeLog,
  onSwitchDemoVendorRole,
  onLaunchCustomerDemo,
  onUpdateTenant,
  onCreateLicenseKey,
  onRevokeLicenseKey,
  onRecordSaasBilling,
  onSavePlatformConfig,
  onSaveVendorLead,
  onSaveVendorTicket,
  onSaveVendorMember,
  onNotify
}) => {
  const effectivePlans = getEffectivePlans(platformConfig);
  const activeVendorRole: VendorRole = vendorRole ?? 'vendor_super_admin';
  const allowedTabs = getAllowedVendorTabs(activeVendorRole);
  const allowedSections = getAllowedVendorSections(activeVendorRole);

  const [activeSection, setActiveSection] = useState<VendorSectionId>('home');
  const [view, setView] = useState<VendorTabId>(allowedTabs[0] ?? 'tenants');
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [customerFilter, setCustomerFilter] = useState<'ALL' | 'ATTENTION' | 'TRIALS'>('ALL');
  const [customer360TenantId, setCustomer360TenantId] = useState<string | null>(null);
  const [activeWizard, setActiveWizard] = useState<{ kind: CustomerWizardKind; org: TenantOrganisation } | null>(null);
  const [undoRecords, setUndoRecords] = useState<VendorUndoRecord[]>(() => loadActiveVendorUndoRecords());
  const [expandedTenantId, setExpandedTenantId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<VendorDocModalState | null>(null);
  const [localChangeLogs, setLocalChangeLogs] = useState<VendorChangeLog[]>(vendorChangeLogs);
  useEffect(() => {
    setLocalChangeLogs((prev) => (prev === vendorChangeLogs ? prev : vendorChangeLogs));
  }, [vendorChangeLogs]);
  const handleRecordChangeUnified = async (log: VendorChangeLog) => {
    if (onRecordVendorChangeLog) await onRecordVendorChangeLog(log);
    else setLocalChangeLogs((prev) => [log, ...prev]);
  };
  const planCatalog = resolvePlanCatalog(platformConfig);
  const addonPacks = resolveAddonPacks(platformConfig);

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
  const [keyCustomerType, setKeyCustomerType] = useState<CustomerType>('DISTRIBUTOR');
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

  useEffect(() => {
    if (!allowedTabs.includes(view) && allowedTabs.length > 0) {
      setView(allowedTabs[0]);
    }
  }, [activeVendorRole, allowedTabs, view]);

  if (!isSuperAdmin || !vendorRole) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm space-y-2">
        <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
          <ShieldAlert className="h-5 w-5" /> Restricted — Parent Company Vendor Console Only
        </div>
        <p className="text-xs text-slate-600">
          This internal commercial control center is strictly exclusive to verified Parent Company Vendor staff. Customer distributor accounts cannot access vendor controls.
        </p>
      </div>
    );
  }

  const canManagePlans = hasVendorPermission(activeVendorRole, 'manage_tenant_plans');
  const canSuspendTenants = hasVendorPermission(activeVendorRole, 'suspend_tenants');
  const canExtendGrace = hasVendorPermission(activeVendorRole, 'extend_trial_grace');
  const canEditPlanCatalog = hasVendorPermission(activeVendorRole, 'edit_plan_catalog');
  const canMintKeys = hasVendorPermission(activeVendorRole, 'mint_license_keys');
  const canViewRevenue = hasVendorPermission(activeVendorRole, 'view_revenue');
  const canManageRevenue = hasVendorPermission(activeVendorRole, 'manage_revenue');
  const canLaunchDemo = hasVendorPermission(activeVendorRole, 'launch_distributor_demo');

  const metrics = computeSaasRevenueMetrics(organisations, saasBillingInvoices);
  const liveQuote = calculatePlanPrice(planDrafts[calcPlan], calcDays, calcExtraUsers, calcExtraScreens);
  const radar = computeTenantHealthAndRadar(organisations, effectivePlans);
  const healthByTenant = new Map(radar.insights.map((ins) => [ins.tenantId, ins]));

  const handleCustomerTypeChange = (org: TenantOrganisation, nextType: CustomerType) => {
    if (!canManagePlans) return;
    const nextOrg: TenantOrganisation = { ...org, customerType: nextType };
    const nextEntitlements = computeEntitlementsFromLegacyTenant(nextOrg, effectivePlans);
    void onUpdateTenant({ ...nextOrg, entitlements: nextEntitlements });
    onNotify(`Updated ${org.companyName} customer type to ${nextType} and refreshed resolved entitlements.`);
  };

  const handleMigrateAllTenantEntitlements = async () => {
    if (!canManagePlans) return;
    const plan = buildEntitlementsMigrationPlan(organisations, effectivePlans);
    for (const migrated of plan.migratedTenants) {
      await onUpdateTenant(migrated);
    }
    onNotify(`Migrated ${plan.newlyMigratedCount} tenant(s) to resolved entitlements (${plan.alreadyMigratedCount} refreshed).`);
  };

  const handleRollbackTenantEntitlements = async (org: TenantOrganisation) => {
    if (!canManagePlans) return;
    await onUpdateTenant(rollbackTenantEntitlements(org));
    onNotify(`Rolled back ${org.companyName} to legacy planId + featureOverrides mode.`);
  };

  const handlePlanChange = (org: TenantOrganisation, planId: SubscriptionPlanId) => {
    if (!canManagePlans) return;
    const today = getIstDateIso();
    const nextExp =
      planId === 'TRIAL'
        ? org.trialEndsAt || computeExtendedExpiry(undefined, platformConfig.defaultTrialDays || 14, today)
        : org.licenseExpiresAt || computeExtendedExpiry(undefined, 30, today);
    const updated: TenantOrganisation = {
      ...org,
      planId,
      status: planId === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
      licenseExpiresAt: planId === 'TRIAL' ? org.licenseExpiresAt : nextExp,
      accessExpiresAtMs: parseIstDateEndMs(nextExp),
      suspendedReason: ''
    };
    const synced = { ...updated, entitlements: computeEntitlementsFromLegacyTenant(updated, effectivePlans) };
    void onUpdateTenant(synced);
    onNotify(`Updated ${org.companyName} to ${effectivePlans[planId].name} (entitlements synced).`);
  };

  const handleExtendDays = (org: TenantOrganisation, days: number) => {
    if (!canManagePlans && !(canExtendGrace && days <= 14)) return;
    const today = getIstDateIso();
    const isTrial = org.planId === 'TRIAL';
    const currentExp = isTrial ? org.trialEndsAt : org.licenseExpiresAt;
    const nextExp = computeExtendedExpiry(currentExp, days, today);
    const updated: TenantOrganisation = {
      ...org,
      status: isTrial ? 'TRIAL' : 'ACTIVE',
      trialEndsAt: isTrial ? nextExp : org.trialEndsAt,
      licenseExpiresAt: isTrial ? org.licenseExpiresAt : nextExp,
      accessExpiresAtMs: parseIstDateEndMs(nextExp),
      suspendedReason: ''
    };
    void onUpdateTenant(updated);
    onNotify(`Extended ${org.companyName} access by +${days} days (valid until ${nextExp}).`);
  };

  const handleToggleSuspend = (org: TenantOrganisation) => {
    if (!canSuspendTenants) return;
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
      suspendedReason: suspending ? 'Subscription payment pending — contact Software Vendor.' : ''
    };
    void onUpdateTenant(updated);
    onNotify(
      suspending
        ? `Suspended ${org.companyName}. Access is now locked immediately.`
        : `Reactivated ${org.companyName}.`
    );
  };

  const handleToggleFeature = (org: TenantOrganisation, feature: SaasFeatureFlag) => {
    if (!canManagePlans) return;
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
    if (!canManagePlans) return;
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
    if (!canEditPlanCatalog) return;
    const updatedCfg: PlatformCommercialConfig = {
      ...cfgForm,
      customPlans: planDrafts
    };
    void onSavePlatformConfig(updatedCfg);
    onNotify('Published updated Commercial Plans (Users, Simultaneous Screens, Prices & Duration Discounts) live.');
  };

  const handleLoadLeadIntoQuote = (lead: VendorLead) => {
    const plan = planDrafts[lead.expectedPlan];
    setCalcPlan(lead.expectedPlan);
    setCalcDays(365);
    setCalcExtraUsers(Math.max(0, lead.expectedUsers - plan.maxUsers));
    setCalcExtraScreens(Math.max(0, lead.expectedScreens - plan.maxConcurrentScreens));
    setKeyBuyerNote(lead.companyName);
    setKeyBuyerPhone(lead.phone);
    setView('plans');
    onNotify(`Loaded ${lead.companyName} (${lead.expectedPlan}, ${lead.expectedUsers} Users / ${lead.expectedScreens} Screens) into Quote Calculator.`);
  };

  const handleApplyQuoteToLicense = () => {
    if (!canMintKeys) return;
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
    if (!canManageRevenue) return;
    setBillPlan(calcPlan);
    setBillDays(calcDays);
    setBillBaseAmount(liveQuote.netBaseINR);
    setView('revenue');
    onNotify(`Loaded ${formatINR(liveQuote.netBaseINR)} (${calcDays}d ${calcPlan}) into Subscription Payment form.`);
  };

  const handleGenerateKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canMintKeys) return;
    const keyCode = generateLicenseKey(keyPlan);
    const durationDays = Math.max(1, keyDays);
    const keyEntitlements = buildEntitlementsForLicenseKey({
      planId: keyPlan,
      durationDays,
      customerType: keyCustomerType,
      plansCatalog: effectivePlans
    });
    const key: LicenseKey = {
      id: keyCode,
      keyCode,
      planId: keyPlan,
      durationDays,
      priceINR: Math.max(0, keyPrice),
      issuedToNote: keyBuyerNote.trim() || undefined,
      customerType: keyCustomerType,
      entitlements: keyEntitlements,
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
    if (!canManageRevenue) return;
    const targetOrg = organisations.find((o) => o.tenantId === (billTenantId || organisations[0]?.tenantId));
    if (!targetOrg || !billRef.trim()) {
      onNotify('Select a customer tenant and enter the UPI/NEFT UTR reference.');
      return;
    }
    if (billBaseAmount <= 0) {
      onNotify('Enter a valid Base SaaS Fee greater than ₹0.');
      return;
    }
    const hasBoth = targetOrg.customerType === 'BOTH';
    const isRetailOnly = targetOrg.customerType === 'RETAILER';
    const productLines = hasBoth
      ? [
          {
            productId: 'DISTRIBUTIONFLOW' as const,
            label: `DistributionFlow — ${billPlan} License`,
            quantity: 1,
            unitPriceINR: Math.round(billBaseAmount * 0.7),
            lineTotalINR: Math.round(billBaseAmount * 0.7)
          },
          {
            productId: 'RETAILFLOW' as const,
            label: `RetailFlow — Counter POS Add-On`,
            quantity: 1,
            unitPriceINR: Math.max(0, billBaseAmount - Math.round(billBaseAmount * 0.7)),
            lineTotalINR: Math.max(0, billBaseAmount - Math.round(billBaseAmount * 0.7))
          }
        ]
      : [
          {
            productId: isRetailOnly ? ('RETAILFLOW' as const) : ('DISTRIBUTIONFLOW' as const),
            label: `${isRetailOnly ? 'RetailFlow' : 'DistributionFlow'} — ${billPlan} Subscription License`,
            quantity: 1,
            unitPriceINR: billBaseAmount,
            lineTotalINR: billBaseAmount
          }
        ];
    const inv = buildSuiteSubscriptionInvoice({
      invoiceNumber: `DF-SUB/${String(saasBillingInvoices.length + 1).padStart(4, '0')}`,
      tenantId: targetOrg.tenantId,
      companyName: targetOrg.companyName,
      customerGstin: targetOrg.gstin || undefined,
      customerStateCode: targetOrg.stateCode || undefined,
      planId: billPlan,
      billingCycleDays: Math.max(1, billDays),
      productLines,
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
    a.download = `distributionflow-saas-revenue-${getIstDateIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported SaaS Revenue & GST CSV.');
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    void onSavePlatformConfig({ ...cfgForm, customPlans: planDrafts });
    onNotify('Global Platform Commercial Settings published to all customer workspaces.');
  };

  const canManageSalesCrm = hasVendorPermission(activeVendorRole, 'manage_sales_crm');
  const canManageTeam = hasVendorPermission(activeVendorRole, 'manage_vendor_team');
  const canManagePlatform = hasVendorPermission(activeVendorRole, 'manage_platform_config');
  const canViewKeys = hasVendorPermission(activeVendorRole, 'view_license_keys');
  const canManageSupport = hasVendorPermission(activeVendorRole, 'manage_support_tickets');

  const sectionDefs: Array<{
    id: VendorSectionId;
    labelEn: string;
    labelHi: string;
    subHint?: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', labelEn: 'Home', labelHi: 'होम', Icon: Home },
    {
      id: 'customers',
      labelEn: 'Customers',
      labelHi: 'ग्राहक',
      subHint: canManageSalesCrm ? 'Sales CRM & Leads' : undefined,
      Icon: Users
    },
    {
      id: 'plans_revenue',
      labelEn: canViewRevenue ? 'Plans & Revenue' : 'Plans & Quotes',
      labelHi: canViewRevenue ? 'प्लान व आय' : 'प्लान व कोट',
      subHint: canViewRevenue ? 'Revenue & GST Ledger' : undefined,
      Icon: canViewRevenue ? IndianRupee : Layers
    },
    { id: 'support_tools', labelEn: 'Support & Tools', labelHi: 'सपोर्ट टूल्स', Icon: Headphones },
    {
      id: 'settings_safety',
      labelEn: 'Settings & Safety',
      labelHi: 'सेटिंग्स व सुरक्षा',
      subHint: canManageTeam && canManagePlatform ? 'Vendor Team & Roles • Global Controls & UPI' : undefined,
      Icon: Shield
    }
  ];
  const visibleSections = sectionDefs.filter((s) => allowedSections.includes(s.id));

  const openSection = (sec: VendorSectionId, presetFilter?: 'ALL' | 'ATTENTION' | 'TRIALS') => {
    setActiveSection(sec);
    if (presetFilter) setCustomerFilter(presetFilter);
    if (sec === 'customers') setView('tenants');
    else if (sec === 'plans_revenue') setView(canViewRevenue ? 'revenue' : 'plans');
    else if (sec === 'support_tools') setView('support');
    else if (sec === 'settings_safety') setView(canManagePlatform ? 'platform' : 'vendor_team');
  };

  const handleUpdateTenantWithUndo = async (
    nextOrg: TenantOrganisation,
    undoLabelEn: string,
    undoLabelHi: string
  ) => {
    const prev = organisations.find((o) => o.tenantId === nextOrg.tenantId);
    if (prev) {
      pushVendorUndoSnapshot({
        labelEn: undoLabelEn,
        labelHinglish: undoLabelHi,
        targetType: 'TENANT',
        previousTenant: prev
      });
      setUndoRecords(loadActiveVendorUndoRecords());
    }
    await onUpdateTenant(nextOrg);
  };

  const handleTriggerUndo = async (recId: string) => {
    const popped = consumeVendorUndoSnapshot(recId);
    setUndoRecords(loadActiveVendorUndoRecords());
    if (!popped) return;
    if (popped.targetType === 'TENANT' && popped.previousTenant) {
      await onUpdateTenant(popped.previousTenant);
      onNotify(vText(lang, `Undid: ${popped.labelEn}`, `वापस लिया गया: ${popped.labelHinglish}`));
    } else if (popped.targetType === 'PLATFORM_CONFIG' && popped.previousPlatformConfig) {
      await onSavePlatformConfig(popped.previousPlatformConfig);
      onNotify(vText(lang, `Undid: ${popped.labelEn}`, `वापस लिया गया: ${popped.labelHinglish}`));
    }
  };

  const filteredDirectoryOrgs = filterVendorOrganisationsByQuery(organisations, globalSearch).filter((org) => {
    if (customerFilter === 'ATTENTION') {
      const h = computeCustomerHealthScore(org, platformConfig.latestAppVersion, saasBillingInvoices);
      return h.status === 'AT_RISK' || org.status === 'SUSPENDED' || (org.syncErrorCount ?? 0) > 0;
    }
    if (customerFilter === 'TRIALS') {
      return org.status === 'TRIAL' || org.planId === 'TRIAL';
    }
    return true;
  });

  const customer360Org = customer360TenantId
    ? organisations.find((o) => o.tenantId === customer360TenantId) ?? null
    : null;

  return (
    <div className="space-y-6">
      {/* Parent Company Vendor Executive Header */}
      <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500">
              <Crown className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold">Parent Company Vendor Console</h2>
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                  {VENDOR_ROLE_LABELS[activeVendorRole]}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Exclusive Software Vendor Operations — Commercial, Sales, Finance, Support &amp; Platform Governance
                {demoMode ? ' • Vendor Demo Mode' : ' • Live Firestore Verified'}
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
                <ExternalLink className="h-3.5 w-3.5" /> Launch Distributor Demo (Pitch)
              </button>
            )}
          </div>
        </div>

        {/* Role-Aware Executive KPI Strip (Hides Revenue KPIs from Sales & Support!) */}
        <div className={`grid grid-cols-2 gap-3 text-xs ${canViewRevenue ? 'md:grid-cols-5' : 'md:grid-cols-3'}`}>
          {canViewRevenue && (
            <div className="rounded-xl bg-white/10 p-3">
              <p className="text-slate-300">Monthly Recurring (MRR)</p>
              <p className="mt-1 text-lg font-bold">{formatINR(metrics.mrrINR)}</p>
              <p className="text-[11px] text-indigo-300">ARR: {formatINR(metrics.arrINR)}</p>
            </div>
          )}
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
            <p className="text-[11px] text-slate-300">Spark Load: {metrics.sparkCapacityUsedPercent}%</p>
          </div>
          {canViewRevenue && (
            <div className="rounded-xl bg-white/10 p-3">
              <p className="text-slate-300">Collected SaaS Revenue</p>
              <p className="mt-1 text-lg font-bold text-emerald-300">{formatINR(metrics.collectedRevenueINR)}</p>
              <p className="text-[11px] text-slate-300">{saasBillingInvoices.length} Receipt(s)</p>
            </div>
          )}
        </div>
      </div>

      <div data-testid="vendor-five-sections-bar" className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {visibleSections.map(({ id, labelEn, labelHi, subHint, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`vendor-section-btn-${id}`}
                onClick={() => openSection(id)}
                className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  activeSection === id
                    ? 'bg-indigo-700 text-white shadow-sm'
                    : 'border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="h-4 w-4" />
                  <span>{vText(lang, labelEn, labelHi)}</span>
                </span>
                {subHint && (
                  <span className={`text-[10px] font-semibold ${activeSection === id ? 'text-indigo-100' : 'text-slate-500'}`}>
                    {subHint}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              data-testid="vendor-global-search-input"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={vText(lang, 'Search customers, GSTIN, plan, tickets...', 'ग्राहक, प्लान या टिकट खोजें...')}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-base focus:border-indigo-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {undoRecords.length > 0 && (
          <div data-testid="vendor-undo-banner" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950">
            <span>
              {vText(lang, `Recent change: ${undoRecords[0].labelEn}`, `हाल का बदलाव: ${undoRecords[0].labelHinglish}`)}
            </span>
            <button
              type="button"
              data-testid="vendor-undo-action-btn"
              onClick={() => void handleTriggerUndo(undoRecords[0].id)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-amber-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{vText(lang, 'Undo (10-min window)', 'Undo करें (10 मिनट)')}</span>
            </button>
          </div>
        )}
      </div>

      {activeSection === 'home' && (
        <VendorHomeAndHealthView
          lang={lang}
          organisations={organisations}
          tickets={vendorTickets}
          invoices={saasBillingInvoices}
          canViewRevenue={canViewRevenue}
          latestAppVersion={platformConfig.latestAppVersion}
          onJumpToSection={(sec, flt) => openSection(sec, flt)}
          onOpenCustomer360={(tid) => setCustomer360TenantId(tid)}
        />
      )}

      {activeSection === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="vendor-customers-sub-directory"
                onClick={() => setView('tenants')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'tenants' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
              >
                {vText(lang, `Customer 360 Directory (${filteredDirectoryOrgs.length})`, `ग्राहक 360 सूची (${filteredDirectoryOrgs.length})`)}
              </button>
              {canManageSalesCrm && (
                <button
                  type="button"
                  data-testid="vendor-customers-sub-crm"
                  onClick={() => setView('sales_crm')}
                  className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'sales_crm' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
                >
                  Sales CRM &amp; Leads ({vendorLeads.length})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {([
                ['ALL', vText(lang, 'All', 'सभी')],
                ['ATTENTION', vText(lang, 'Needs Attention', 'ध्यान दें')],
                ['TRIALS', vText(lang, 'Trials', 'ट्रायल')]
              ] as const).map(([fId, fLbl]) => (
                <button
                  key={fId}
                  type="button"
                  data-testid={`vendor-customer-filter-${fId}`}
                  onClick={() => setCustomerFilter(fId)}
                  className={`min-h-[40px] rounded-xl border px-3 py-1 text-xs font-bold ${
                    customerFilter === fId ? 'border-emerald-700 bg-emerald-50 text-emerald-950' : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {fLbl}
                </button>
              ))}
            </div>
          </div>

          {view === 'tenants' && (
            <div data-testid="vendor-virtual-customers-card" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 text-xs">
              <p className="font-extrabold text-slate-900">
                {vText(lang, 'Fast Virtual Customer List — Tap any customer for Customer 360° & Wizards', 'तेज़ वर्चुअल ग्राहक सूची — Customer 360° व विज़ार्ड के लिए टैप करें')}
              </p>
              <VirtualList
                testId="vendor-customers-virtual-list"
                items={filteredDirectoryOrgs}
                itemHeightPx={84}
                containerHeightPx={Math.min(360, Math.max(92, filteredDirectoryOrgs.length * 84))}
                getKey={(o) => o.tenantId}
                renderItem={(o) => {
                  const h = computeCustomerHealthScore(o, platformConfig.latestAppVersion, saasBillingInvoices);
                  return (
                    <div className="flex h-[78px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            h.status === 'HEALTHY' ? 'bg-emerald-100 text-emerald-900' : h.status === 'WATCH' ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-900'
                          }`}>
                            {h.score}/100
                          </span>
                          <p className="truncate font-extrabold text-slate-900">{o.companyName}</p>
                        </div>
                        <p className="truncate text-[11px] text-slate-600">
                          {o.planId} • {o.status} • {o.customerType || 'DISTRIBUTOR'} • {o.activeUsersCount} users
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          data-testid={`open-c360-btn-${o.tenantId}`}
                          onClick={() => setCustomer360TenantId(o.tenantId)}
                          className="min-h-[44px] rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-indigo-800"
                        >
                          {vText(lang, 'Customer 360°', '360° खोलें')}
                        </button>
                      </div>
                    </div>
                  );
                }}
              />
            </div>
          )}
        </div>
      )}

      {activeSection === 'plans_revenue' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {canViewRevenue && (
              <button
                type="button"
                data-testid="vendor-pr-sub-revenue"
                onClick={() => setView('revenue')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'revenue' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
              >
                {vText(lang, 'Renewals & Revenue Ledger', 'नवीनीकरण व राजस्व बही')}
              </button>
            )}
            <button
              type="button"
              data-testid="vendor-pr-sub-plans"
              onClick={() => setView('plans')}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'plans' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
            >
              {canEditPlanCatalog ? vText(lang, 'Plan Designer & Quotes', 'प्लान डिज़ाइनर') : vText(lang, 'Quote Calculator', 'कोट कैलकुलेटर')}
            </button>
            {canViewKeys && (
              <button
                type="button"
                data-testid="vendor-pr-sub-licenses"
                onClick={() => setView('licenses')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'licenses' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
              >
                {vText(lang, 'License Key Studio', 'लाइसेंस की स्टूडियो')}
              </button>
            )}
          </div>
          {activeSection === 'plans_revenue' && view === 'revenue' && (
            <VendorRenewalsAndLedgerView
              lang={lang}
              organisations={filteredDirectoryOrgs}
              invoices={saasBillingInvoices}
              canViewRevenue={canViewRevenue}
              onOpenCustomer360={(tid) => setCustomer360TenantId(tid)}
              onExportRevenueCsv={handleExportRevenueCsv}
            />
          )}
        </div>
      )}

      {activeSection === 'support_tools' && (
        <VendorSupportToolsPanel
          lang={lang}
          actorName={user.displayName}
          organisations={organisations}
          platformConfig={platformConfig}
          canPublishBroadcasts={canManagePlatform || canManagePlans || canManageSupport}
          onSavePlatformConfig={onSavePlatformConfig}
          onNotify={onNotify}
        />
      )}

      {activeSection === 'settings_safety' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {canManagePlatform && (
              <button
                type="button"
                data-testid="vendor-ss-sub-platform"
                onClick={() => setView('platform')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'platform' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
              >
                Global Controls &amp; UPI
              </button>
            )}
            {canManageTeam && (
              <button
                type="button"
                data-testid="vendor-ss-sub-team"
                onClick={() => setView('vendor_team')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-extrabold ${view === 'vendor_team' ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}
              >
                Vendor Team &amp; Roles
              </button>
            )}
          </div>
          <VendorSafetyAndFairUsePanel
            lang={lang}
            actorUid={user.uid}
            actorName={user.displayName}
            actorRole={activeVendorRole}
            organisations={filteredDirectoryOrgs}
            platformConfig={platformConfig}
            onUpdateTenant={onUpdateTenant}
            onSavePlatformConfig={onSavePlatformConfig}
            onNotify={onNotify}
          />
        </div>
      )}

      {activeSection === 'customers' && view === 'tenants' && (
        <div className="space-y-4">
          {canManagePlans && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
              <span className="font-bold text-indigo-950">Suite Entitlements &amp; Migration Controls</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="vendor-migrate-entitlements-btn"
                  onClick={() => void handleMigrateAllTenantEntitlements()}
                  className="min-h-[44px] rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  Migrate / Sync All Tenant Entitlements
                </button>
                <select
                  aria-label="Default License Key Customer Type"
                  data-testid="vendor-key-customer-type-select"
                  value={keyCustomerType}
                  onChange={(e) => setKeyCustomerType(e.target.value as CustomerType)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                >
                  <option value="DISTRIBUTOR">Key Mode: Distributor Only</option>
                  <option value="RETAILER">Key Mode: Retailer Only</option>
                  <option value="BOTH">Key Mode: Both Products</option>
                </select>
              </div>
            </div>
          )}
          <VendorSuiteControlsPanel
            user={user}
            vendorRole={activeVendorRole}
            lang={lang}
            organisations={organisations}
            planCatalog={planCatalog}
            vendorTickets={vendorTickets}
            changeLogs={localChangeLogs}
            onUpdateTenant={onUpdateTenant}
            onSaveVendorTicket={onSaveVendorTicket}
            onRecordChangeLog={handleRecordChangeUnified}
            onNotify={onNotify}
          />
          <VendorReleaseControlsHub
            user={user}
            vendorRole={activeVendorRole}
            lang={lang}
            canManageReleases={canManagePlans}
            organisations={organisations}
            planCatalog={planCatalog}
            platformConfig={platformConfig}
            vendorTickets={vendorTickets}
            changeLogs={localChangeLogs}
            onUpdateTenant={onUpdateTenant}
            onSavePlatformConfig={onSavePlatformConfig}
            onSaveVendorTicket={onSaveVendorTicket}
            onRecordChangeLog={handleRecordChangeUnified}
            onNotify={onNotify}
          />
          {organisations.length > 0 && (
            <div className="grid grid-cols-3 gap-3 rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm text-xs">
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-amber-700">Renewal / Expiring ≤7d</p>
                <p className="mt-0.5 text-lg font-bold text-amber-900">{radar.expiringSoonCount}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-emerald-700">Upsell Ready (≥85% Quota)</p>
                <p className="mt-0.5 text-lg font-bold text-emerald-900">{radar.upsellReadyCount}</p>
              </div>
              <div className="rounded-xl bg-rose-50 p-3">
                <p className="text-rose-700">At Risk / Suspended</p>
                <p className="mt-0.5 text-lg font-bold text-rose-900">{radar.atRiskCount}</p>
              </div>
            </div>
          )}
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
                        {(() => {
                          const ins = healthByTenant.get(org.tenantId);
                          if (!ins) return null;
                          const badgeColor =
                            ins.healthScore >= 80
                              ? 'bg-emerald-50 text-emerald-700'
                              : ins.healthScore >= 50
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-rose-50 text-rose-700';
                          return (
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeColor}`}>
                              <Activity className="h-3 w-3" /> Health {ins.healthScore}/100
                            </span>
                          );
                        })()}
                      </div>
                      {healthByTenant.get(org.tenantId) && (
                        <p className="mt-0.5 text-[11px] font-medium text-indigo-700">
                          {healthByTenant.get(org.tenantId)?.recommendedAction}
                        </p>
                      )}
                      <p className="mt-0.5 text-slate-500">
                        Tenant ID: <span className="font-mono">{org.tenantId}</span> • Owner: {org.ownerEmail}
                        {expiry ? ` • Valid Until: ${expiry}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {canManagePlans && (
                        <>
                          <select
                            value={org.planId}
                            onChange={(e) => handlePlanChange(org, e.target.value as SubscriptionPlanId)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-indigo-700"
                          >
                            {Object.values(effectivePlans).map((p) => (
                              <option key={p.id} value={p.id}>{p.name} ({formatINR(p.monthlyPriceINR)}/mo)</option>
                            ))}
                          </select>
                        <select
                          aria-label={`Customer type for ${org.companyName}`}
                          data-testid={`vendor-tenant-ctype-${org.tenantId}`}
                          value={org.customerType ?? 'DISTRIBUTOR'}
                          disabled={!canManagePlans}
                          onChange={(e) => handleCustomerTypeChange(org, e.target.value as CustomerType)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
                        >
                          <option value="DISTRIBUTOR">Distributor</option>
                          <option value="RETAILER">Retailer</option>
                          <option value="BOTH">Both Suite</option>
                        </select>
                        {org.entitlements && canManagePlans && (
                          <button
                            type="button"
                            data-testid={`vendor-rollback-entitlements-${org.tenantId}`}
                            onClick={() => void handleRollbackTenantEntitlements(org)}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                          >
                            Rollback Entitlements
                          </button>
                        )}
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
                        </>
                      )}
                      {!canManagePlans && canExtendGrace && org.planId === 'TRIAL' && (
                        <button
                          onClick={() => handleExtendDays(org, 7)}
                          className="flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          <Calendar className="h-3.5 w-3.5" /> +7d Trial Grace
                        </button>
                      )}
                      {canSuspendTenants && (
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
                      )}
                      {healthByTenant.get(org.tenantId) && (
                        <a
                          href={buildWhatsAppRenewalNudgeUrl(
                            healthByTenant.get(org.tenantId)!,
                            platformConfig.platformBrandName,
                            platformConfig.ownerUpiId,
                            plan.monthlyPriceINR
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> Nudge
                        </a>
                      )}
                      {canManagePlans && (
                        <button
                          onClick={() => setExpandedTenantId(isExpanded ? null : org.tenantId)}
                          className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
                        >
                          <Sliders className="h-3.5 w-3.5" /> {isExpanded ? 'Hide Controls' : 'Quotas & Modules'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Usage Meters */}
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

                  {isExpanded && canManagePlans && (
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

      {/* TAB 2: VENDOR SALES CRM & LEAD PIPELINE */}
      {activeSection === 'customers' && view === 'sales_crm' && (
        <VendorSalesCrmView
          actorName={user.displayName}
          leads={vendorLeads}
          plansCatalog={planDrafts}
          onSaveLead={onSaveVendorLead}
          onLoadLeadIntoQuote={handleLoadLeadIntoQuote}
          onNotify={onNotify}
        />
      )}

      {/* TAB 3: COMMERCIAL PLAN DESIGNER & QUOTE CALCULATOR */}
      {activeSection === 'plans_revenue' && view === 'plans' && (
        <div className="space-y-6 text-xs">
          <VendorSuiteCataloguePanel lang={lang} />
          <VendorPlanDesignerPro
            user={user}
            vendorRole={activeVendorRole}
            lang={lang}
            canEdit={canEditPlanCatalog}
            plans={planCatalog}
            addons={addonPacks}
            onSaveCatalog={async (nextPlans: CustomPlanRecord[], nextAddons, log) => {
              await onSavePlatformConfig({
                ...platformConfig,
                planCatalog: nextPlans,
                addonPacks: nextAddons
              });
              if (log) await handleRecordChangeUnified(log);
            }}
            onNotify={onNotify}
          />
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Monitor className="h-5 w-5 text-indigo-600" />
              <div>
                <h3 className="text-sm font-bold text-indigo-950">Commercial Plan Quote Calculator (Users × Duration × Simultaneous Screens)</h3>
                <p className="text-indigo-800">Price custom customer deals with automatic duration discounts &amp; 18% GST</p>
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
                onClick={() =>
                  setPreviewDoc({
                    kind: 'commercial_proposal',
                    prospectName: keyBuyerNote || 'Prospective Distributor',
                    plan: planDrafts[calcPlan],
                    extraUsers: calcExtraUsers,
                    extraScreens: calcExtraScreens,
                    quote: liveQuote
                  })
                }
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" /> Print / PDF Proposal
              </button>
              {canMintKeys && (
                <button
                  type="button"
                  onClick={handleApplyQuoteToLicense}
                  className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
                >
                  Load Quote into License Key Studio
                </button>
              )}
              {canManageRevenue && (
                <button
                  type="button"
                  onClick={handleApplyQuoteToBilling}
                  className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700"
                >
                  Load Quote into Subscription Payment
                </button>
              )}
            </div>
          </div>

          {canEditPlanCatalog && (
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
          )}
        </div>
      )}

      {/* TAB 4: COMMERCIAL LICENSE KEY STUDIO */}
      {activeSection === 'plans_revenue' && view === 'licenses' && (
        <div className="space-y-5">
          {canMintKeys && (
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
          )}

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

                  {k.active && canMintKeys && (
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
                        rel="noopener noreferrer"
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

      {/* TAB 5: SAAS REVENUE & GST LEDGER */}
      {view === 'revenue' && (
        <div className="grid gap-6 lg:grid-cols-5">
          {canManageRevenue && (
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
          )}

          <div className={`rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs ${canManageRevenue ? 'lg:col-span-3' : 'lg:col-span-5'}`}>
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
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-bold text-emerald-700">{formatINR(inv.totalAmountINR)}</p>
                        <p className="text-[10px] text-slate-500">Base {formatINR(inv.baseAmountINR)} + GST {formatINR(inv.gstAmountINR)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ kind: 'saas_invoice', invoice: inv })}
                        className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Printer className="h-3.5 w-3.5" /> GST Invoice
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: CUSTOMER SUPPORT & ONBOARDING DESK */}
      {activeSection === 'support_tools' && view === 'support' && (
        <VendorSupportDeskView
          actorName={user.displayName}
          organisations={organisations}
          tickets={vendorTickets}
          onSaveTicket={onSaveVendorTicket}
          onNotify={onNotify}
        />
      )}

      {/* TAB 7: VENDOR ORGANIZATION TEAM & ROLES */}
      {activeSection === 'settings_safety' && view === 'vendor_team' && (
        <VendorTeamView
          vendorTeam={vendorTeam}
          onSaveMember={onSaveVendorMember}
          onNotify={onNotify}
        />
      )}

      {/* TAB 8: PLATFORM GLOBAL CONTROLS */}
      {activeSection === 'settings_safety' && view === 'platform' && (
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
            <div>
              <label className="mb-1 block font-medium text-slate-700">Parent Company Legal Name (On SAC 998314 Invoices)</label>
              <input
                value={cfgForm.vendorLegalName ?? ''}
                onChange={(e) => setCfgForm({ ...cfgForm, vendorLegalName: e.target.value })}
                placeholder="e.g. FlowSoftwares Technologies"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-slate-700">Vendor GSTIN (15-Char)</label>
                <input
                  value={cfgForm.vendorGstin ?? ''}
                  onChange={(e) => setCfgForm({ ...cfgForm, vendorGstin: e.target.value.toUpperCase() })}
                  placeholder="29AABCF1234R1Z5"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">State Code</label>
                <input
                  value={cfgForm.vendorStateCode ?? '29'}
                  onChange={(e) => setCfgForm({ ...cfgForm, vendorStateCode: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Vendor Registered Address</label>
              <input
                value={cfgForm.vendorAddress ?? ''}
                onChange={(e) => setCfgForm({ ...cfgForm, vendorAddress: e.target.value })}
                placeholder="City, State - Pincode"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Vendor Bank Account (NEFT / IMPS Details)</label>
              <input
                value={cfgForm.vendorBankDetails ?? ''}
                onChange={(e) => setCfgForm({ ...cfgForm, vendorBankDetails: e.target.value })}
                placeholder="Bank Name • A/C No • IFSC"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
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

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-indigo-950">
                App Version &amp; Vendor-Controlled &ldquo;What&apos;s New&rdquo; Release Notes
              </p>
              <span className="font-mono text-[11px] font-semibold text-indigo-700">
                Current Build: {APP_VERSION_INFO.fullLabel}
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Latest Published Version (triggers Update Bar)</label>
                <input
                  data-testid="vendor-latest-version-input"
                  value={cfgForm.latestAppVersion ?? APP_VERSION_INFO.version}
                  onChange={(e) => setCfgForm({ ...cfgForm, latestAppVersion: e.target.value })}
                  placeholder={APP_VERSION_INFO.version}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">What&apos;s New Title (English)</label>
                <input
                  data-testid="vendor-whatsnew-title-en"
                  value={cfgForm.whatsNew?.titleEn ?? DEFAULT_WHATS_NEW.titleEn}
                  onChange={(e) =>
                    setCfgForm({
                      ...cfgForm,
                      whatsNew: {
                        ...(cfgForm.whatsNew ?? DEFAULT_WHATS_NEW),
                        version: cfgForm.latestAppVersion || APP_VERSION_INFO.version,
                        titleEn: e.target.value
                      }
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">What&apos;s New Title (Devanagari Hinglish)</label>
                <input
                  data-testid="vendor-whatsnew-title-hi"
                  value={cfgForm.whatsNew?.titleHinglish ?? DEFAULT_WHATS_NEW.titleHinglish}
                  onChange={(e) =>
                    setCfgForm({
                      ...cfgForm,
                      whatsNew: {
                        ...(cfgForm.whatsNew ?? DEFAULT_WHATS_NEW),
                        version: cfgForm.latestAppVersion || APP_VERSION_INFO.version,
                        titleHinglish: e.target.value
                      }
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={cfgForm.whatsNew?.enabled !== false}
                onChange={(e) =>
                  setCfgForm({
                    ...cfgForm,
                    whatsNew: {
                      ...(cfgForm.whatsNew ?? DEFAULT_WHATS_NEW),
                      enabled: e.target.checked
                    }
                  })
                }
              />
              Show &ldquo;What&apos;s New&rdquo; popup on first open after update
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">What&apos;s New Bullets (English — 1 per line)</label>
                <textarea
                  rows={4}
                  data-testid="vendor-whatsnew-bullets-en"
                  value={(cfgForm.whatsNew?.highlightsEn ?? DEFAULT_WHATS_NEW.highlightsEn).join('\n')}
                  onChange={(e) =>
                    setCfgForm({
                      ...cfgForm,
                      whatsNew: {
                        ...(cfgForm.whatsNew ?? DEFAULT_WHATS_NEW),
                        version: cfgForm.latestAppVersion || APP_VERSION_INFO.version,
                        highlightsEn: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)
                      }
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">What&apos;s New Bullets (Devanagari Hinglish — 1 per line)</label>
                <textarea
                  rows={4}
                  data-testid="vendor-whatsnew-bullets-hi"
                  value={(cfgForm.whatsNew?.highlightsHinglish ?? DEFAULT_WHATS_NEW.highlightsHinglish).join('\n')}
                  onChange={(e) =>
                    setCfgForm({
                      ...cfgForm,
                      whatsNew: {
                        ...(cfgForm.whatsNew ?? DEFAULT_WHATS_NEW),
                        version: cfgForm.latestAppVersion || APP_VERSION_INFO.version,
                        highlightsHinglish: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)
                      }
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
            <button
              type="button"
              data-testid="vendor-whatsnew-reset-default-btn"
              onClick={() =>
                setCfgForm({
                  ...cfgForm,
                  latestAppVersion: APP_VERSION_INFO.version,
                  whatsNew: { ...DEFAULT_WHATS_NEW }
                })
              }
              className="min-h-[40px] rounded-xl border border-indigo-300 bg-white px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
            >
              Reset What&apos;s New to Current Build ({APP_VERSION_INFO.shortTag})
            </button>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Publish Global Platform Settings
          </button>
        </form>
      )}

      {customer360Org && (
        <VendorCustomer360Modal
          org={customer360Org}
          allOrganisations={organisations}
          lang={lang}
          actorName={user.displayName}
          actorRole={activeVendorRole}
          canManagePlans={canManagePlans}
          canSuspend={canSuspendTenants}
          effectivePlans={effectivePlans}
          invoices={saasBillingInvoices}
          changeLogs={localChangeLogs}
          onClose={() => setCustomer360TenantId(null)}
          onLaunchWizard={(kind, targetOrg) => setActiveWizard({ kind, org: targetOrg })}
          onUpdateTenant={handleUpdateTenantWithUndo}
          onNotify={onNotify}
        />
      )}

      {activeWizard && (
        <VendorActionWizardsModal
          kind={activeWizard.kind}
          org={activeWizard.org}
          lang={lang}
          effectivePlans={effectivePlans}
          onClose={() => setActiveWizard(null)}
          onConfirmApply={async ({ updatedOrg, reason, changeField, oldSummary, newSummary, undoLabelEn, undoLabelHi }) => {
            await handleUpdateTenantWithUndo(updatedOrg, undoLabelEn, undoLabelHi);
            await handleRecordChangeUnified({
              id: `vcl-${Date.now()}`,
              actorUid: user.uid,
              actorName: user.displayName,
              actorRole: activeVendorRole,
              timestamp: getIstDateTimeIso(),
              targetType: activeWizard.kind === 'SUSPEND_REACTIVATE' ? 'TENANT_STATUS' : 'TENANT_MODULE',
              targetId: updatedOrg.tenantId,
              targetName: updatedOrg.companyName,
              field: changeField,
              oldValue: oldSummary,
              newValue: newSummary,
              reason
            });
            onNotify(vText(lang, `Applied change to ${updatedOrg.companyName} (Undo available for 10 min).`, `${updatedOrg.companyName} पर बदलाव लागू हुआ (10 मिनट Undo उपलब्ध)।`));
          }}
        />
      )}

      {previewDoc && (
        <VendorDocumentPreviewModal
          doc={previewDoc}
          platformConfig={platformConfig}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
};
