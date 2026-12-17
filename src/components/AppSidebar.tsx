import React, { useState } from 'react';
import {
  Building, ClipboardCheck, FileText, Grid, IndianRupee, LayoutDashboard,
  MapPin, Package, PanelLeftClose, PanelLeftOpen, Search, Sliders, Truck, X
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
  allSidebarGroups?: SidebarGroup[];
  allowedTabsSet: Set<AppTabId>;
  unresolvedExceptionsCount?: number;
  advancedHiddenCount: number;
  simpleMode: boolean;
  canToggleSimpleMode: boolean;
  onToggleSimpleMode: () => void;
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
  allSidebarGroups,
  allowedTabsSet,
  unresolvedExceptionsCount = 0,
  advancedHiddenCount,
  simpleMode,
  canToggleSimpleMode,
  onToggleSimpleMode
}) => {
  const [moreGridOpen, setMoreGridOpen] = useState(false);
  const [moreSearch, setMoreSearch] = useState('');

  // Primary 4 mobile bottom-bar tabs: Home, Bill, Stock, Collect (plus role-specific fallbacks for specialized roles) + 5th slot = "More"
  const preferredBottomTabs: Array<[AppTabId, string, React.ComponentType<{ className?: string }>]> = [
    ['dashboard', 'Home', LayoutDashboard],
    ['billing', 'Bill', FileText],
    ['inventory', 'Stock', Package],
    ['collections', 'Collect', IndianRupee],
    ['orders', 'Orders', ClipboardCheck],
    ['sfa', 'SFA', MapPin],
    ['delivery', 'POD', Truck],
    ['principal', 'Principal', Building]
  ];
  const primaryBottomFour = preferredBottomTabs
    .filter(([id]) => allowedTabsSet.has(id))
    .slice(0, 4);
  const primaryBottomSet = new Set<AppTabId>(primaryBottomFour.map(([id]) => id));

  const fullRoleGroups = allSidebarGroups ?? displayedSidebarGroups;
  const allRoleScreens = fullRoleGroups.flatMap((g) =>
    g.items.map(([id, label, Icon]) => ({ id, label, Icon, groupTitle: g.title }))
  );
  const filteredMoreScreens = allRoleScreens.filter((item) => {
    if (!moreSearch.trim()) return true;
    const q = moreSearch.trim().toLowerCase();
    return (
      item.label.toLowerCase().includes(q) ||
      item.groupTitle.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    );
  });

  const isMoreTabActive = !primaryBottomSet.has(activeTab);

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
              <p className="truncate text-[10px] text-slate-500">{getIndianFinancialYear()} • v26.0</p>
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

        {/* Simple Mode / Advanced Mode Switch */}
        {canToggleSimpleMode && (
          <div className="border-b border-slate-100 p-2.5">
            <button
              type="button"
              data-testid="sidebar-simple-mode-toggle"
              onClick={onToggleSimpleMode}
              title={simpleMode ? 'Turn on Advanced Mode to see all ERP modules' : 'Switch back to Simple Mode (5 core screens)'}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition ${
                simpleMode
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                  : 'border-slate-200 bg-slate-900 text-white hover:bg-slate-800'
              } ${sidebarCollapsed ? 'justify-center' : ''}`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <Sliders className="h-3.5 w-3.5 shrink-0" />
                {!sidebarCollapsed && (
                  <span>{simpleMode ? 'Simple Mode' : 'Advanced Mode'}</span>
                )}
              </span>
              {!sidebarCollapsed && (
                <span className={`rounded-md px-1.5 py-0.5 text-[10px] ${simpleMode ? 'bg-white text-indigo-700' : 'bg-slate-700 text-slate-200'}`}>
                  {simpleMode ? `+${advancedHiddenCount}` : 'All'}
                </span>
              )}
            </button>
            {!sidebarCollapsed && (
              <p className="mt-1 px-1 text-[10px] text-slate-500">
                {simpleMode
                  ? 'Tap above to turn on Advanced Mode.'
                  : 'All ERP modules visible. Tap to return to Simple Mode.'}
              </p>
            )}
          </div>
        )}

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
                const showExcBadge = id === 'exceptions' && unresolvedExceptionsCount > 0;
                return (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    title={sidebarCollapsed ? label : undefined}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    } ${sidebarCollapsed ? 'justify-center' : ''}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="flex-1 truncate text-left">{label}</span>}
                    {showExcBadge && (
                      <span
                        data-testid="exceptions-menu-badge"
                        className={`flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white ${
                          sidebarCollapsed ? 'absolute -right-0.5 -top-0.5 h-4 min-w-[16px] px-1 text-[9px]' : ''
                        }`}
                      >
                        {unresolvedExceptionsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Mobile Slide-Out Drawer (opened via top-left Menu icon) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/60 md:hidden print:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-72 flex-col bg-white p-4 shadow-2xl safe-area-top safe-area-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="font-bold text-slate-900">DistributionFlow-ERP</p>
                <p className="text-[11px] text-slate-500">{ROLE_LABELS[user.role]} • {user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close Navigation Drawer"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {canToggleSimpleMode && (
              <button
                type="button"
                onClick={onToggleSimpleMode}
                className={`mb-3 flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold ${
                  simpleMode
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                    : 'border-slate-800 bg-slate-900 text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5" />
                  {simpleMode ? 'Simple Mode (5 Screens)' : 'Advanced Mode (All)'}
                </span>
                <span className="text-[10px] underline">
                  {simpleMode ? `Turn on Advanced (+${advancedHiddenCount})` : 'Simple Mode'}
                </span>
              </button>
            )}
            <div className="flex-1 space-y-4 overflow-y-auto">
              {displayedSidebarGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </p>
                  {group.items.map(([id, label, Icon]) => {
                    const showExcBadge = id === 'exceptions' && unresolvedExceptionsCount > 0;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => { setActiveTab(id); setMobileMenuOpen(false); }}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium ${
                          activeTab === id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="flex-1 truncate">{label}</span>
                        {showExcBadge && (
                          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            {unresolvedExceptionsCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen "More" Grid Modal for Phones (All Role-Allowed Screens + Icons + Search Box) */}
      {moreGridOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All Screens"
          data-testid="mobile-more-grid"
          className="fixed inset-0 z-50 flex flex-col bg-slate-50 md:hidden print:hidden safe-area-top safe-area-bottom"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t(lang, 'allScreensTitle')}</h2>
              <p className="text-[11px] text-slate-500">
                {ROLE_LABELS[user.role]} • {allRoleScreens.length} screens available
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setMoreGridOpen(false); setMoreSearch(''); }}
              aria-label="Close All Screens Grid"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Search Box */}
          <div className="border-b border-slate-200 bg-white px-4 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                aria-label="Search screens"
                data-testid="mobile-more-search-input"
                value={moreSearch}
                onChange={(e) => setMoreSearch(e.target.value)}
                placeholder={t(lang, 'searchScreensPlaceholder')}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-base focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Full-Screen Icon Grid */}
          <div className="flex-1 overflow-y-auto p-4">
            {filteredMoreScreens.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                No screens match &ldquo;{moreSearch}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {filteredMoreScreens.map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
                  const showExcBadge = id === 'exceptions' && unresolvedExceptionsCount > 0;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`more-grid-item-${id}`}
                      onClick={() => {
                        setActiveTab(id);
                        setMoreGridOpen(false);
                        setMoreSearch('');
                      }}
                      className={`relative flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition ${
                        isActive
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-md'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50'
                      }`}
                    >
                      <Icon className={`h-6 w-6 ${isActive ? 'text-white' : 'text-indigo-600'}`} />
                      <span className="line-clamp-2 text-[11px] font-bold leading-tight">{label}</span>
                      {showExcBadge && (
                        <span
                          data-testid="more-grid-exceptions-badge"
                          className="absolute right-2 top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white shadow"
                        >
                          {unresolvedExceptionsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar: Home, Bill, Stock, Collect + More (Safe-Area Padded, 44px+ Targets) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        data-testid="mobile-bottom-nav"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-stretch justify-around border-t border-slate-200 bg-white/95 backdrop-blur md:hidden print:hidden safe-area-bottom"
      >
        {primaryBottomFour.map(([id, label, Icon]) => {
          const isActive = activeTab === id && !moreGridOpen;
          return (
            <button
              key={id}
              type="button"
              data-testid={`bottom-nav-${id}`}
              onClick={() => {
                setMoreGridOpen(false);
                setActiveTab(id);
              }}
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] transition ${
                isActive ? 'font-bold text-indigo-600' : 'font-medium text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          data-testid="mobile-bottom-more-btn"
          onClick={() => setMoreGridOpen((v) => !v)}
          className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] transition ${
            moreGridOpen || isMoreTabActive ? 'font-bold text-indigo-600' : 'font-medium text-slate-500'
          }`}
        >
          <div className="relative">
            <Grid className="h-5 w-5" />
            {unresolvedExceptionsCount > 0 && (
              <span
                data-testid="mobile-more-badge"
                className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white"
              >
                {unresolvedExceptionsCount}
              </span>
            )}
          </div>
          <span>{t(lang, 'moreTabLabel')}</span>
        </button>
      </nav>
    </>
  );
};
