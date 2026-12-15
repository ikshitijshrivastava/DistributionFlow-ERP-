import React from 'react';
import {
  Building, ClipboardCheck, FileText, LayoutDashboard, MapPin, Package,
  PanelLeftClose, PanelLeftOpen, Truck, X
} from 'lucide-react';
import { AppLanguage, UserProfile } from '../types/domain';
import { AppTabId } from '../lib/helpIndex';
import { ROLE_LABELS } from '../lib/rbac';
import { getIndianFinancialYear } from '../lib/indianFormat';
import { t } from '../lib/i18n';

export interface SidebarGroup {
  title: string;
  items: Array<[AppTabId, string, React.ComponentType<{ className?: string }>]>;
}

interface SidebarProps {
  user: UserProfile;
  lang: AppLanguage;
  activeTab: AppTabId;
  setActiveTab: (tab: AppTabId) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  displayedSidebarGroups: SidebarGroup[];
  allowedTabsSet: Set<AppTabId>;
  advancedHiddenCount: number;
  showAdvancedNav: boolean;
  onToggleAdvancedNav: () => void;
}

export const AppSidebar: React.FC<SidebarProps> = ({
  user,
  lang,
  activeTab,
  setActiveTab,
  sidebarCollapsed,
  setSidebarCollapsed,
  mobileMenuOpen,
  setMobileMenuOpen,
  displayedSidebarGroups,
  allowedTabsSet,
  advancedHiddenCount,
  showAdvancedNav,
  onToggleAdvancedNav
}) => {
  return (
    <>
      {/* Collapsible Grouped Left Sidebar (Tablet & Desktop md:+) */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 md:flex print:hidden ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-100 px-3">
          {!sidebarCollapsed && (
            <div className="truncate">
              <p className="truncate text-sm font-bold text-slate-900">DistributionFlow-ERP</p>
              <p className="truncate text-[10px] text-slate-500">{getIndianFinancialYear()} • v21.2</p>
            </div>
          )}
          <button
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-2.5">
          {displayedSidebarGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              {!sidebarCollapsed && (
                <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
              )}
              {group.items.map(([id, label, Icon]) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    title={sidebarCollapsed ? label : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    } ${sidebarCollapsed ? 'justify-center' : ''}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {advancedHiddenCount > 0 && (
            <button
              type="button"
              onClick={onToggleAdvancedNav}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-left text-[11px] font-semibold text-indigo-300 hover:bg-slate-800"
            >
              {sidebarCollapsed
                ? (showAdvancedNav ? '−' : '+')
                : showAdvancedNav
                  ? `▾ ${t(lang, 'hideAdvanced')}`
                  : `▸ ${t(lang, 'showAdvanced')} (+${advancedHiddenCount})`}
            </button>
          )}
        </nav>
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/60 md:hidden print:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-72 flex-col bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="font-bold text-slate-900">DistributionFlow-ERP</p>
                <p className="text-[11px] text-slate-500">{ROLE_LABELS[user.role]} • {user.email}</p>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-1 text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto">
              {displayedSidebarGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </p>
                  {group.items.map(([id, label, Icon]) => (
                    <button
                      key={id}
                      onClick={() => { setActiveTab(id); setMobileMenuOpen(false); }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium ${
                        activeTab === id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              ))}
              {advancedHiddenCount > 0 && (
                <button
                  type="button"
                  onClick={onToggleAdvancedNav}
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  {showAdvancedNav
                    ? `▾ ${t(lang, 'hideAdvanced')}`
                    : `▸ ${t(lang, 'showAdvanced')} (+${advancedHiddenCount})`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-slate-200 bg-white py-2 md:hidden print:hidden">
        {([
          ['dashboard', 'Home', LayoutDashboard],
          ['orders', 'Orders', ClipboardCheck],
          ['billing', 'GST Bill', FileText],
          ['sfa', 'SFA', MapPin],
          ['delivery', 'POD', Truck],
          ['principal', 'Principal', Building],
          ['inventory', 'Stock', Package]
        ] as const).filter(([id]) => allowedTabsSet.has(id)).slice(0, 5).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center gap-1 px-2 py-1 text-xs ${
              activeTab === id ? 'font-semibold text-indigo-600' : 'text-slate-500'
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
};
