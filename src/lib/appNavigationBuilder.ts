import React from 'react';
import {
  BarChart3, BookOpen, BookText, Building, Building2, ClipboardCheck, Crown,
  Database, FileText, HelpCircle, IndianRupee, Landmark, LayoutDashboard, Lock,
  MapPin, Package, Percent, Scale, Settings, ShieldAlert, ShieldCheck,
  ShoppingCart, Truck, Users, Wallet
} from 'lucide-react';
import { AppLanguage, SaasFeatureFlag, TenantOrganisation, UserProfile } from '../types/domain';
import { AppTabId } from './helpIndex';
import { canAccessTab, TAB_FEATURE_REQUIREMENT } from './rbac';
import { hasEffectiveFeature } from './ownerConsoleEngine';
import { t } from './i18n';
import { getGroupSubtitleForLang, getGroupTitleForLang, NAV_GROUP_META } from './navigationMeta';
import type { SidebarGroup } from '../components/AppSidebar';

export function buildEntitledNavigationGroups(input: {
  user: UserProfile;
  lang: AppLanguage;
  isSuperAdmin: boolean;
  currentTenantOrg: TenantOrganisation | null;
}): {
  sidebarGroups: SidebarGroup[];
  allowedTabsSet: Set<AppTabId>;
  lockedTabsMap: Partial<Record<AppTabId, SaasFeatureFlag>>;
} {
  const { user, lang, isSuperAdmin, currentTenantOrg } = input;

  const rawSidebarGroups: SidebarGroup[] = [
    {
      id: 'sales',
      title: getGroupTitleForLang(NAV_GROUP_META.sales, lang),
      subtitle: getGroupSubtitleForLang(NAV_GROUP_META.sales, lang),
      items: [
        ['dashboard', t(lang, 'dashboard'), LayoutDashboard],
        ['billing', t(lang, 'billing'), FileText],
        ['orders', t(lang, 'orders'), ClipboardCheck],
        ['schemes', t(lang, 'schemes'), Percent]
      ]
    },
    {
      id: 'stock',
      title: getGroupTitleForLang(NAV_GROUP_META.stock, lang),
      subtitle: getGroupSubtitleForLang(NAV_GROUP_META.stock, lang),
      items: [
        ['procurement', t(lang, 'procurement'), ShoppingCart],
        ['inventory', t(lang, 'inventory'), Package],
        ['stockAudit', t(lang, 'stockAudit'), Scale]
      ]
    },
    {
      id: 'money',
      title: getGroupTitleForLang(NAV_GROUP_META.money, lang),
      subtitle: getGroupSubtitleForLang(NAV_GROUP_META.money, lang),
      items: [
        ['collections', t(lang, 'collections'), IndianRupee],
        ['dayClose', t(lang, 'dayClose'), Lock],
        ['ledger', t(lang, 'ledger'), BookText],
        ['payables', t(lang, 'payables'), Wallet],
        ['cashbook', t(lang, 'cashbook'), Landmark],
        ['accounting', t(lang, 'accounting'), BookOpen]
      ]
    },
    {
      id: 'field',
      title: getGroupTitleForLang(NAV_GROUP_META.field, lang),
      subtitle: getGroupSubtitleForLang(NAV_GROUP_META.field, lang),
      items: [
        ['sfa', t(lang, 'sfa'), MapPin],
        ['delivery', t(lang, 'delivery'), Truck]
      ]
    },
    {
      id: 'reports',
      title: getGroupTitleForLang(NAV_GROUP_META.reports, lang),
      subtitle: getGroupSubtitleForLang(NAV_GROUP_META.reports, lang),
      items: [
        ['analytics', t(lang, 'analytics'), BarChart3],
        ['erp', t(lang, 'erp'), Database],
        ['principal', t(lang, 'principal'), Building]
      ]
    },
    {
      id: 'setup',
      title: getGroupTitleForLang(NAV_GROUP_META.setup, lang),
      subtitle: getGroupSubtitleForLang(NAV_GROUP_META.setup, lang),
      items: [
        ['masters', t(lang, 'masters'), Building2],
        ['exceptions', t(lang, 'exceptions'), ShieldAlert],
        ['settings', t(lang, 'settings'), Settings],
        ['team', t(lang, 'team'), Users],
        ['saas', t(lang, 'saas'), Database],
        ...(isSuperAdmin
          ? [['ownerConsole', t(lang, 'ownerConsole'), Crown] as [AppTabId, string, React.ComponentType<{ className?: string }>]]
          : []),
        ['audit', t(lang, 'audit'), ShieldCheck],
        ['help', t(lang, 'help'), HelpCircle]
      ]
    }
  ];

  const lockedTabsMap: Partial<Record<AppTabId, SaasFeatureFlag>> = {};

  const isTabEntitled = (tabId: AppTabId): boolean => {
    if (!canAccessTab(user, tabId, isSuperAdmin)) return false;
    if (isSuperAdmin) return true;
    const reqFeature = TAB_FEATURE_REQUIREMENT[tabId];
    if (!reqFeature) return true;
    return hasEffectiveFeature(currentTenantOrg, reqFeature);
  };

  const sidebarGroups: SidebarGroup[] = rawSidebarGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(([id]) => {
        if (!canAccessTab(user, id, isSuperAdmin)) return false;
        if (!isTabEntitled(id)) {
          const req = TAB_FEATURE_REQUIREMENT[id];
          if (req) lockedTabsMap[id] = req;
        }
        return true;
      })
    }))
    .filter((group) => group.items.length > 0);

  const allowedTabsSet = new Set<AppTabId>(
    sidebarGroups.flatMap((g) => g.items.map(([id]) => id)).filter((id) => !lockedTabsMap[id])
  );

  return { sidebarGroups, allowedTabsSet, lockedTabsMap };
}
