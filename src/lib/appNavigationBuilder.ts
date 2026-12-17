import React from 'react';
import {
  BarChart3, BookOpen, BookText, Building, Building2, ClipboardCheck, Crown,
  Database, FileText, HelpCircle, IndianRupee, Landmark, LayoutDashboard, Lock,
  MapPin, Package, Percent, Scale, Settings, ShieldAlert, ShieldCheck,
  ShoppingCart, Truck, Users, Wallet
} from 'lucide-react';
import { AppLanguage, TenantOrganisation, UserProfile } from '../types/domain';
import { AppTabId } from './helpIndex';
import { canAccessTab, TAB_FEATURE_REQUIREMENT } from './rbac';
import { hasEffectiveFeature } from './ownerConsoleEngine';
import { t } from './i18n';
import type { SidebarGroup } from '../components/AppSidebar';

export function buildEntitledNavigationGroups(input: {
  user: UserProfile;
  lang: AppLanguage;
  isSuperAdmin: boolean;
  currentTenantOrg: TenantOrganisation | null;
}): {
  sidebarGroups: SidebarGroup[];
  allowedTabsSet: Set<AppTabId>;
} {
  const { user, lang, isSuperAdmin, currentTenantOrg } = input;

  const rawSidebarGroups: SidebarGroup[] = [
    {
      id: 'sales',
      title: lang === 'hi' ? 'बिक्री और बिलिंग' : 'Daily Sales & Billing',
      subtitle: lang === 'hi' ? 'GST बिल, क्विक सेल, ऑर्डर और स्कीम' : 'Bills, Quick Sale, customer orders & schemes',
      items: [
        ['dashboard', t(lang, 'dashboard'), LayoutDashboard],
        ['billing', t(lang, 'billing'), FileText],
        ['orders', t(lang, 'orders'), ClipboardCheck],
        ['schemes', t(lang, 'schemes'), Percent]
      ]
    },
    {
      id: 'stock',
      title: lang === 'hi' ? 'खरीद और गोदाम स्टॉक' : 'Purchase & Stock',
      subtitle: lang === 'hi' ? 'खरीद बिल, e-Invoice QR, स्टॉक और गिनती' : 'Quick buy bills, e-Invoice QR, batches & rack count',
      items: [
        ['procurement', t(lang, 'procurement'), ShoppingCart],
        ['inventory', t(lang, 'inventory'), Package],
        ['stockAudit', t(lang, 'stockAudit'), Scale]
      ]
    },
    {
      id: 'money',
      title: lang === 'hi' ? 'वसूली, खाता और हिसाब' : 'Money & Accounts',
      subtitle: lang === 'hi' ? 'वसूली, पार्टी खाता, उधार और नफा-नुकसान' : 'Collections, party khata, payables & books',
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
      title: lang === 'hi' ? 'फील्ड सेल्स और डिलीवरी' : 'Field Team & Delivery',
      subtitle: lang === 'hi' ? 'दुकान विजिट, ऑफलाइन ऑर्डर और डिलीवरी' : 'Beat visits, offline orders & van POD',
      items: [
        ['sfa', t(lang, 'sfa'), MapPin],
        ['delivery', t(lang, 'delivery'), Truck]
      ]
    },
    {
      id: 'reports',
      title: lang === 'hi' ? 'रिपोर्ट, टैली और ब्रांड' : 'Reports, GST & Brands',
      subtitle: lang === 'hi' ? 'बिज़नेस रिपोर्ट, टैली, GSTR-1 और कंपनी क्लेम' : 'Analytics, Tally XML, GSTR-1 & principal portal',
      items: [
        ['analytics', t(lang, 'analytics'), BarChart3],
        ['erp', t(lang, 'erp'), Database],
        ['principal', t(lang, 'principal'), Building]
      ]
    },
    {
      id: 'setup',
      title: lang === 'hi' ? 'मास्टर्स, नियम और मदद' : 'Setup, Controls & Help',
      subtitle: lang === 'hi' ? 'पार्टी/आइटम, अपवाद, स्टाफ, बैकअप और मदद' : 'Parties, items, exceptions, team, settings & help',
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
      items: group.items.filter(([id]) => isTabEntitled(id))
    }))
    .filter((group) => group.items.length > 0);

  const allowedTabsSet = new Set<AppTabId>(
    sidebarGroups.flatMap((g) => g.items.map(([id]) => id))
  );

  return { sidebarGroups, allowedTabsSet };
}
