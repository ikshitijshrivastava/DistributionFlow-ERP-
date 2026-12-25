import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  LayoutGrid,
  Link2,
  Lock,
  Search,
  Send,
  ShoppingBag
} from 'lucide-react';
import type {
  AppLanguage,
  SaasFeatureFlag
} from '../../types/domain';
import type { SuiteModuleCatalogEntry } from '../../lib/productCatalogue';
import type { AppTabId } from '../../lib/helpIndex';

export type RfViewMode =
  | 'COUNTER'
  | 'TODAY'
  | 'TILLS_SYNC'
  | 'OFFERS'
  | 'PAYMENTS'
  | 'ORDER_DESK'
  | 'HOME_DELIVERY'
  | 'PURCHASES'
  | 'SCAN_BILL'
  | 'STOCK_CONTROL'
  | 'DAY_CLOSE'
  | 'BANK_RECON'
  | 'REPORTS'
  | 'MULTI_OUTLET'
  | 'BUY_B2B'
  | 'DIST_LINK'
  | 'SAFETY_BACKUP'
  | 'USABILITY_KIT'
  | 'DEMO_PACK'
  | 'MODULES';

export type RfB2bSubView = 'BROWSE' | 'MY_ORDERS' | 'FINANCE' | 'CLAIMS_BI' | 'DEMO_NET';

export const RETAIL_MODULE_TO_VIEW: Partial<Record<SaasFeatureFlag, RfViewMode>> = {
  RETAIL_CORE_BILLING: 'COUNTER',
  RETAIL_OFFERS_LOYALTY: 'OFFERS',
  RETAIL_PAYMENTS_KHATA: 'PAYMENTS',
  RETAIL_ORDER_DESK: 'ORDER_DESK',
  RETAIL_HOME_DELIVERY: 'HOME_DELIVERY',
  RETAIL_PURCHASES: 'PURCHASES',
  RETAIL_PURCHASE_SCAN: 'SCAN_BILL',
  RETAIL_STOCK_CONTROL: 'STOCK_CONTROL',
  RETAIL_DAY_CLOSE: 'DAY_CLOSE',
  RETAIL_BANK_RECON: 'BANK_RECON',
  RETAIL_REPORTS: 'REPORTS',
  RETAIL_MULTI_OUTLET: 'MULTI_OUTLET',
  RETAIL_DISTRIBUTOR_LINK: 'DIST_LINK'
};

interface Props {
  lang: AppLanguage;
  viewMode: RfViewMode;
  retailerB2bSubView: RfB2bSubView;
  coreBillingEnabled: boolean;
  retailModules: readonly SuiteModuleCatalogEntry[];
  isModEnabled: (modId: SaasFeatureFlag) => boolean;
  requested: Record<string, boolean>;
  mobileOpen: boolean;
  onToggleMobileOpen: () => void;
  onSelectView: (mode: RfViewMode) => void;
  onSelectB2bView: (sub: RfB2bSubView) => void;
  onPreloadView: (mode: RfViewMode) => void;
  onAskVendorToEnable: (feature: SaasFeatureFlag, moduleTitle: string) => void;
  onNavigateTab: (tab: AppTabId) => void;
  onExportData?: () => void;
}

export const RetailFlowLeftUtilityPanel: React.FC<Props> = ({
  lang,
  viewMode,
  retailerB2bSubView,
  coreBillingEnabled,
  retailModules,
  isModEnabled,
  requested,
  mobileOpen,
  onToggleMobileOpen,
  onSelectView,
  onSelectB2bView,
  onPreloadView,
  onAskVendorToEnable,
  onNavigateTab,
  onExportData
}) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const [utilityQuery, setUtilityQuery] = useState('');

  const filteredModules = useMemo(() => {
    const q = utilityQuery.trim().toLowerCase();
    if (!q) return retailModules;
    return retailModules.filter((m) =>
      `${m.labelEn} ${m.labelHinglish} ${m.descriptionEn} ${m.descriptionHinglish}`.toLowerCase().includes(q)
    );
  }, [retailModules, utilityQuery]);

  const quickTools: Array<{
    mode: RfViewMode;
    labelEn: string;
    labelHi: string;
    highlight?: 'emerald' | 'amber' | 'indigo';
  }> = [
    { mode: 'TODAY', labelEn: 'Today', labelHi: 'आज का हाल', highlight: 'emerald' },
    { mode: 'TILLS_SYNC', labelEn: 'Tills & Sync', labelHi: 'टिल्स व सिंक', highlight: 'indigo' },
    { mode: 'BUY_B2B', labelEn: 'Buy from Distributor', labelHi: 'खरीदें (B2B)', highlight: 'emerald' },
    { mode: 'SAFETY_BACKUP', labelEn: 'Safety & Backup', labelHi: 'सुरक्षा व बैकअप', highlight: 'emerald' },
    { mode: 'USABILITY_KIT', labelEn: 'Usability Kit', labelHi: 'टेस्ट किट', highlight: 'indigo' },
    { mode: 'DEMO_PACK', labelEn: '3-Shop Demo Pack', labelHi: '3-दुकान डेमो', highlight: 'amber' }
  ];

  const mobileQuickStrip: Array<{ mode: RfViewMode; en: string; hi: string }> = [
    { mode: 'COUNTER', en: 'Counter POS', hi: 'काउंटर POS' },
    { mode: 'TODAY', en: 'Today', hi: 'आज का हाल' },
    { mode: 'BUY_B2B', en: 'Buy B2B', hi: 'खरीदें B2B' },
    { mode: 'PURCHASES', en: 'Purchases', hi: 'खरीद बिल' },
    { mode: 'DAY_CLOSE', en: 'Day Close', hi: 'दिन बंद' }
  ];

  return (
    <div className="w-full shrink-0 md:w-64 lg:w-72 xl:w-80 md:sticky md:top-16 md:self-start">
      {/* Mobile-only Sticky Compact Bar + Collapsible Utilities Toggle (< md screens) */}
      <div className="mb-3 flex flex-col gap-2 rounded-2xl border-2 border-emerald-200 bg-white p-2.5 shadow-sm md:hidden">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-black text-emerald-950">
            <LayoutGrid className="h-4 w-4 text-emerald-700" />
            <span>{isHi ? 'त्वरित उपयोगिताएँ' : 'Shop Utilities & Navigation'}</span>
          </span>
          <button
            type="button"
            data-testid="retailflow-mobile-utilities-toggle"
            onClick={onToggleMobileOpen}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-extrabold text-emerald-950"
          >
            <span>
              {mobileOpen
                ? (isHi ? 'पैनल छिपाएँ' : 'Hide Utilities')
                : (isHi ? `सभी कार्ड (${retailModules.length})` : `All Utilities (${retailModules.length})`)}
            </span>
            {mobileOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {mobileQuickStrip.map((item) => (
            <button
              key={item.mode}
              type="button"
              onClick={() => onSelectView(item.mode)}
              className={`min-h-[36px] shrink-0 rounded-xl border px-3 py-1 text-[11px] font-extrabold ${
                viewMode === item.mode
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              {isHi ? item.hi : item.en}
            </button>
          ))}
        </div>
      </div>

      {/* Left Panel Rail (Always visible & independently scrollable on Tablets md+ & Desktop; toggleable on Mobile) */}
      <aside
        data-testid="retailflow-left-utility-rail"
        className={`${
          mobileOpen ? 'flex' : 'hidden md:flex'
        } flex-col gap-3 md:max-h-[calc(100vh-5rem)] md:overflow-y-auto md:pr-1`}
      >
        {/* 1. B2B Marketplace Shortcuts Card */}
        <div
          data-testid="retailflow-b2b-left-card"
          className="w-full rounded-2xl border-2 border-cyan-300 bg-white p-3 shadow-sm"
        >
          <div className="mb-2 rounded-xl border-l-4 border-l-cyan-600 bg-cyan-50 px-2.5 py-1.5">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-cyan-950">
              <Link2 className="h-3.5 w-3.5 text-cyan-700 shrink-0" />
              <span>{isHi ? 'B2B मार्केटप्लेस' : 'B2B Marketplace'}</span>
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-cyan-800">
              {isHi ? 'डिस्ट्रीब्यूटर आमंत्रण, KYC, इतिहास व ऑर्डर' : 'Distributor Invites, KYC, History & Orders'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 md:grid-cols-1">
            <button
              type="button"
              data-testid="rf-b2b-card-connections"
              onMouseEnter={() => onPreloadView('DIST_LINK')}
              onClick={() => onSelectView('DIST_LINK')}
              className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
                viewMode === 'DIST_LINK' ? 'border-cyan-700 bg-cyan-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-cyan-50'
              }`}
            >
              {isHi ? 'कनेक्शन, KYC व इतिहास' : 'Connections, KYC & History'}
            </button>
            <button
              type="button"
              data-testid="rf-b2b-card-browse"
              onMouseEnter={() => onPreloadView('BUY_B2B')}
              onClick={() => onSelectB2bView('BROWSE')}
              className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
                viewMode === 'BUY_B2B' && retailerB2bSubView === 'BROWSE' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-emerald-50'
              }`}
            >
              {isHi ? 'खरीदें — Buy from Distributor' : 'Buy from Distributor'}
            </button>
            <button
              type="button"
              data-testid="rf-b2b-card-orders"
              onClick={() => onSelectB2bView('MY_ORDERS')}
              className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
                viewMode === 'BUY_B2B' && retailerB2bSubView === 'MY_ORDERS' ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-indigo-50'
              }`}
            >
              {isHi ? 'ऑर्डर ट्रैक करें — Track Orders' : 'Track Orders & Delivery'}
            </button>
            <button
              type="button"
              data-testid="rf-b2b-card-finance"
              onClick={() => onSelectB2bView('FINANCE')}
              className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
                viewMode === 'BUY_B2B' && retailerB2bSubView === 'FINANCE' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              {isHi ? 'सप्लायर के बिल और भुगतान' : 'Supplier Bills & Payments'}
            </button>
            <button
              type="button"
              data-testid="rf-b2b-card-claims"
              onClick={() => onSelectB2bView('CLAIMS_BI')}
              className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
                viewMode === 'BUY_B2B' && retailerB2bSubView === 'CLAIMS_BI' ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-rose-50'
              }`}
            >
              {isHi ? 'खराब या कम आए माल की शिकायत' : 'Damage/Shortage Claims'}
            </button>
            <button
              type="button"
              data-testid="rf-b2b-card-demo"
              onClick={() => onSelectB2bView('DEMO_NET')}
              className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
                viewMode === 'BUY_B2B' && retailerB2bSubView === 'DEMO_NET' ? 'border-amber-500 bg-amber-500 text-slate-950' : 'border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100'
              }`}
            >
              {isHi ? 'B2B डेमो सैंडबॉक्स' : 'B2B Demo Sandbox'}
            </button>
          </div>
        </div>

        {/* 2. Quick Daily Counter & Shop Tools */}
        {coreBillingEnabled && (
          <div data-testid="retailflow-quick-utilities-card" className="w-full rounded-2xl border-2 border-emerald-200 bg-white p-3 shadow-sm space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-emerald-950">
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              <span>{isHi ? 'दैनिक काउंटर और टूल्स' : 'Quick Counter & Tools'}</span>
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {quickTools.map((qt) => {
                const active = viewMode === qt.mode;
                const activeCls =
                  qt.highlight === 'amber'
                    ? 'border-amber-600 bg-amber-600 text-white'
                    : qt.highlight === 'indigo'
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-emerald-700 bg-emerald-700 text-white';
                const idleCls =
                  qt.highlight === 'amber'
                    ? 'border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-emerald-50';
                return (
                  <button
                    key={qt.mode}
                    type="button"
                    data-testid={`retailflow-tab-${qt.mode}`}
                    onMouseEnter={() => onPreloadView(qt.mode)}
                    onFocus={() => onPreloadView(qt.mode)}
                    onClick={() => onSelectView(qt.mode)}
                    className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold leading-tight transition ${
                      active ? activeCls : idleCls
                    }`}
                  >
                    {isHi ? qt.labelHi : qt.labelEn}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
              {onExportData && (
                <button
                  type="button"
                  data-testid="retailflow-export-data-btn"
                  onClick={onExportData}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>{isHi ? 'डेटा Export' : 'Export Data'}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="retailflow-open-reports-btn"
                onClick={() => onNavigateTab('analytics')}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl bg-emerald-700 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800"
              >
                <span>{isHi ? 'Reports Hub' : 'Reports Hub'}</span>
              </button>
            </div>
          </div>
        )}

        {/* 3. All 13 RetailFlow Shop Utility Cards (Aligned Vertically on Left Panel!) */}
        <div
          data-testid="retailflow-utility-left-panel"
          className="w-full rounded-2xl border-2 border-slate-200 bg-white p-3 shadow-sm space-y-2.5"
        >
          <div className="space-y-1.5">
            <p className="flex items-center justify-between text-[11px] font-black uppercase tracking-wide text-slate-900">
              <span className="flex items-center gap-1.5">
                <LayoutGrid className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                <span>{isHi ? `दुकान उपयोगिता कार्ड (${retailModules.length})` : `Shop Utility Cards (${retailModules.length})`}</span>
              </span>
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                data-testid="retailflow-utility-search"
                value={utilityQuery}
                onChange={(e) => setUtilityQuery(e.target.value)}
                placeholder={isHi ? 'उपयोगिता खोजें...' : 'Filter utilities...'}
                className="min-h-[36px] w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-[11px] font-semibold text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            {filteredModules.map((mod) => {
              const enabled = isModEnabled(mod.id);
              const mappedView = RETAIL_MODULE_TO_VIEW[mod.id] ?? 'COUNTER';
              const isCurrent = viewMode === mappedView;
              return (
                <div
                  key={mod.id}
                  data-testid={`retail-module-card-${mod.id}`}
                  className={`rounded-xl border-2 p-2.5 text-xs transition ${
                    isCurrent
                      ? 'border-emerald-600 bg-emerald-50/90 shadow-sm'
                      : enabled
                        ? 'border-emerald-100 bg-white hover:border-emerald-300'
                        : 'border-slate-200 bg-slate-50/80'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`retailflow-tab-${mappedView}`}
                    onMouseEnter={() => onPreloadView(mappedView)}
                    onFocus={() => onPreloadView(mappedView)}
                    onClick={() => onSelectView(mappedView)}
                    className="w-full text-left space-y-1"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className={`text-[12px] font-extrabold leading-snug ${isCurrent ? 'text-emerald-950' : 'text-slate-900'}`}>
                        {isHi ? mod.labelHinglish : mod.labelEn}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                          enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {enabled ? <CheckCircle2 className="h-2.5 w-2.5" /> : <Lock className="h-2.5 w-2.5" />}
                        <span>{enabled ? (isHi ? 'चालू' : 'Active') : (isHi ? 'बंद' : 'Locked')}</span>
                      </span>
                    </div>
                    <p className="text-[10px] leading-snug text-slate-600 line-clamp-2">
                      {isHi ? mod.descriptionHinglish : mod.descriptionEn}
                    </p>
                  </button>

                  <div className="mt-2 pt-1.5 border-t border-slate-100">
                    {enabled ? (
                      <button
                        type="button"
                        data-testid={`retail-module-open-${mod.id}`}
                        onMouseEnter={() => onPreloadView(mappedView)}
                        onClick={() => onSelectView(mappedView)}
                        className={`min-h-[36px] w-full rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                          isCurrent
                            ? 'bg-emerald-800 text-white'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {isCurrent
                          ? (isHi ? 'खुला है ✓' : 'Open Now ✓')
                          : mod.id === 'RETAIL_CORE_BILLING'
                            ? (isHi ? 'काउंटर POS खोलें' : 'Open Counter POS')
                            : (isHi ? 'खोलें' : 'Open Utility')}
                      </button>
                    ) : requested[mod.id] ? (
                      <p className="py-1 text-center text-[10px] font-bold text-emerald-700">
                        {isHi ? 'Vendor को अनुरोध भेजा गया' : 'Requested from Vendor'}
                      </p>
                    ) : (
                      <button
                        type="button"
                        data-testid={`retail-module-ask-${mod.id}`}
                        onClick={() => onAskVendorToEnable(mod.id, mod.labelEn)}
                        className="flex min-h-[36px] w-full items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                      >
                        <Send className="h-3 w-3 shrink-0" />
                        <span>{isHi ? 'Vendor से चालू करवाएँ' : 'Ask vendor to enable'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
};
