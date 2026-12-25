import React, { Suspense, lazy, useEffect, useState } from 'react';
import { tUi } from '../lib/uiTextDictionary';
import { preloadModuleOnce, scheduleIdlePreload } from '../lib/modulePreloader';
import { CheckCircle2, Download, Link2, Lock, Send, ShieldCheck, ShoppingBag, Store, WifiOff } from 'lucide-react';
import type {
  AppLanguage,
  BranchWarehouse,
  CompanySettings,
  InventoryBatch,
  JournalEntry,
  ProductSKU,
  RetailDelivery,
  RetailPurchaseBill,
  SaasFeatureFlag,
  SalesOrder,
  StockMovement,
  TenantOrganisation,
  UserProfile
} from '../types/domain';
import { getModulesForProduct } from '../lib/productCatalogue';
import { isFlagEntitled } from '../lib/entitlementsEngine';
import { AppTabId } from '../lib/helpIndex';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../lib/teamCompanyEngine';
import { buildKiranaDemoBatches, buildKiranaDemoProducts, KIRANA_DEMO_COMPANY_SETTINGS } from '../lib/retailKiranaDemoData';
import { RetailPosCounterPanel } from './retail/RetailPosCounterPanel';
import { captureB2bInviteFromWindowLocation } from '../lib/b2bInviteDeepLink';

const loadOffersPanel = () => import('./retail/RetailOffersLoyaltyPanel');
const loadPaymentsPanel = () => import('./retail/RetailPaymentsKhataPanel');
const loadOrderDeskPanel = () => import('./retail/RetailOrderDeskPanel');
const loadHomeDeliveryPanel = () => import('./retail/RetailHomeDeliveryPanel');
const loadPurchasesPanel = () => import('./retail/RetailPurchasesPanel');
const loadPurchaseScanPanel = () => import('./retail/RetailPurchaseScanPanel');
const loadStockControlPanel = () => import('./retail/RetailStockControlPanel');
const loadDayClosePanel = () => import('./retail/RetailDayClosePanel');
const loadBankReconPanel = () => import('./retail/RetailBankReconPanel');
const loadRetailReportsPanel = () => import('./retail/RetailReportsPanel');
const loadMultiOutletPanel = () => import('./retail/RetailMultiOutletPanel');
const loadDistLinkPanel = () => import('./retail/RetailDistributorLinkPanel');
const loadTillRegPanel = () => import('./retail/RetailTillRegistrationPanel');
const loadHardeningPanel = () => import('./retail/RetailHardeningPanel');
const loadUsabilityKitPanel = () => import('./retail/RetailUsabilityTestKitPanel');
const loadDemoPackPanel = () => import('./retail/RetailDemoDataPackPanel');
const loadBuyFromDistPanel = () => import('./b2b/RetailerBuyFromDistributorPanel');

const RetailOffersLoyaltyPanel = lazy(() => loadOffersPanel().then((m) => ({ default: m.RetailOffersLoyaltyPanel })));
const RetailPaymentsKhataPanel = lazy(() => loadPaymentsPanel().then((m) => ({ default: m.RetailPaymentsKhataPanel })));
const RetailOrderDeskPanel = lazy(() => loadOrderDeskPanel().then((m) => ({ default: m.RetailOrderDeskPanel })));
const RetailHomeDeliveryPanel = lazy(() => loadHomeDeliveryPanel().then((m) => ({ default: m.RetailHomeDeliveryPanel })));
const RetailPurchasesPanel = lazy(() => loadPurchasesPanel().then((m) => ({ default: m.RetailPurchasesPanel })));
const RetailPurchaseScanPanel = lazy(() => loadPurchaseScanPanel().then((m) => ({ default: m.RetailPurchaseScanPanel })));
const RetailStockControlPanel = lazy(() => loadStockControlPanel().then((m) => ({ default: m.RetailStockControlPanel })));
const RetailDayClosePanel = lazy(() => loadDayClosePanel().then((m) => ({ default: m.RetailDayClosePanel })));
const RetailBankReconPanel = lazy(() => loadBankReconPanel().then((m) => ({ default: m.RetailBankReconPanel })));
const RetailReportsPanel = lazy(() => loadRetailReportsPanel().then((m) => ({ default: m.RetailReportsPanel })));
const RetailMultiOutletPanel = lazy(() => loadMultiOutletPanel().then((m) => ({ default: m.RetailMultiOutletPanel })));
const RetailDistributorLinkPanel = lazy(() => loadDistLinkPanel().then((m) => ({ default: m.RetailDistributorLinkPanel })));
const RetailTillRegistrationPanel = lazy(() => loadTillRegPanel().then((m) => ({ default: m.RetailTillRegistrationPanel })));
const RetailHardeningPanel = lazy(() => loadHardeningPanel().then((m) => ({ default: m.RetailHardeningPanel })));
const RetailUsabilityTestKitPanel = lazy(() => loadUsabilityKitPanel().then((m) => ({ default: m.RetailUsabilityTestKitPanel })));
const RetailDemoDataPackPanel = lazy(() => loadDemoPackPanel().then((m) => ({ default: m.RetailDemoDataPackPanel })));
const RetailerBuyFromDistributorPanel = lazy(() => loadBuyFromDistPanel().then((m) => ({ default: m.RetailerBuyFromDistributorPanel })));
import { createDeliveryFromOrderAndBill } from '../lib/retailHomeDeliveryEngine';
import { LockedModuleGate } from './LockedModuleGate';
import { ShowMeHowClipButton } from './ShowMeHowClipButton';
import { OfflineReadyBadge } from './OfflineReadyBadge';
import { RetailOwnerTodayHome } from './retail/RetailOwnerTodayHome';
import { RetailVoiceCommandButton } from './retail/RetailVoiceCommandButton';

interface Props {
  lang: AppLanguage;
  companyName: string;
  currentTenantOrg: TenantOrganisation | null;
  isSuperAdmin?: boolean;
  user?: UserProfile;
  companySettings?: CompanySettings;
  products?: ProductSKU[];
  batches?: InventoryBatch[];
  branches?: BranchWarehouse[];
  outletId?: string;
  isOnline?: boolean;
  onSyncRetailDoc?: (collectionName: string, docId: string, record: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
  onPostSharedStockMovements?: (movements: StockMovement[]) => void;
  onPostSharedJournal?: (entry: JournalEntry) => void;
  onSubmitLinkedB2BOrder?: (order: SalesOrder) => void;
  onAskVendorToEnable: (feature: SaasFeatureFlag, moduleTitle: string) => Promise<void> | void;
  onNavigateTab: (tab: AppTabId) => void;
  onExportData?: () => void;
  onNotify?: (msg: string) => void;
}

const EMPTY_PRODUCTS: ProductSKU[] = [];
const EMPTY_BATCHES: InventoryBatch[] = [];
const EMPTY_BRANCHES: BranchWarehouse[] = [];

export const RetailFlowWorkspacePanel: React.FC<Props> = ({
  lang,
  companyName,
  currentTenantOrg,
  isSuperAdmin = false,
  user,
  companySettings,
  products = EMPTY_PRODUCTS,
  batches = EMPTY_BATCHES,
  branches = EMPTY_BRANCHES,
  outletId = 'shop-main-01',
  isOnline = true,
  onSyncRetailDoc,
  onPostSharedStockMovements,
  onPostSharedJournal,
  onSubmitLinkedB2BOrder,
  onAskVendorToEnable,
  onNavigateTab,
  onExportData,
  onNotify
}) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const c1 = scheduleIdlePreload('rf-payments', loadPaymentsPanel, 2500);
    const c2 = scheduleIdlePreload('rf-dayclose', loadDayClosePanel, 4000);
    return () => { c1(); c2(); };
  }, []);
  type RfViewMode = 'COUNTER' | 'TODAY' | 'TILLS_SYNC' | 'OFFERS' | 'PAYMENTS' | 'ORDER_DESK' | 'HOME_DELIVERY' | 'PURCHASES' | 'SCAN_BILL' | 'STOCK_CONTROL' | 'DAY_CLOSE' | 'BANK_RECON' | 'REPORTS' | 'MULTI_OUTLET' | 'BUY_B2B' | 'DIST_LINK' | 'SAFETY_BACKUP' | 'USABILITY_KIT' | 'DEMO_PACK' | 'MODULES';
  const [viewMode, setViewMode] = useState<RfViewMode>(() => (captureB2bInviteFromWindowLocation() ? 'DIST_LINK' : 'COUNTER'));
  const [retailerB2bSubView, setRetailerB2bSubView] = useState<'BROWSE' | 'MY_ORDERS' | 'FINANCE' | 'CLAIMS_BI' | 'DEMO_NET'>('BROWSE');
  const [counterSubReq, setCounterSubReq] = useState<'POS' | 'BILLS' | 'MISSED' | 'TILLS' | undefined>(undefined);
  const [extraImportedProducts, setExtraImportedProducts] = useState<ProductSKU[]>([]);
  const [extraDemoBatches, setExtraDemoBatches] = useState<InventoryBatch[]>([]);
  const [confirmedScannedBill, setConfirmedScannedBill] = useState<RetailPurchaseBill | null>(null);
  const [dispatchedDeliveries, setDispatchedDeliveries] = useState<RetailDelivery[]>([]);
  const retailModules = getModulesForProduct('RETAILFLOW');

  const isModEnabled = (modId: SaasFeatureFlag) =>
    isSuperAdmin || isFlagEntitled(currentTenantOrg, modId);

  const coreBillingEnabled = isModEnabled('RETAIL_CORE_BILLING');
  const offersEnabled = isModEnabled('RETAIL_OFFERS_LOYALTY');
  const paymentsKhataEnabled = isModEnabled('RETAIL_PAYMENTS_KHATA');
  const orderDeskEnabled = isModEnabled('RETAIL_ORDER_DESK');
  const homeDeliveryEnabled = isModEnabled('RETAIL_HOME_DELIVERY');
  const purchasesEnabled = isModEnabled('RETAIL_PURCHASES');
  const purchaseScanEnabled = isModEnabled('RETAIL_PURCHASE_SCAN');
  const stockControlEnabled = isModEnabled('RETAIL_STOCK_CONTROL');
  const dayCloseEnabled = isModEnabled('RETAIL_DAY_CLOSE');
  const bankReconEnabled = isModEnabled('RETAIL_BANK_RECON');
  const retailReportsEnabled = isModEnabled('RETAIL_REPORTS');
  const multiOutletEnabled = isModEnabled('RETAIL_MULTI_OUTLET');
  const distLinkEnabled = isModEnabled('RETAIL_DISTRIBUTOR_LINK');

  const fallbackUser: UserProfile = user ?? {
    uid: 'rf-default-user',
    email: 'owner@retailflow.local',
    displayName: 'Shop Owner',
    role: 'retail_owner',
    tenantId: currentTenantOrg?.tenantId ?? 'retail-local',
    branchIds: [outletId],
    territoryIds: ['*'],
    active: true
  };

  const isKiranaPracticeSession = fallbackUser.tenantId === 'demo-kirana-annapurna';
  const baseEffectiveProducts = isKiranaPracticeSession ? buildKiranaDemoProducts() : products;
  const effectiveProducts = extraImportedProducts.length > 0 ? [...extraImportedProducts, ...baseEffectiveProducts] : baseEffectiveProducts;
  const effectiveBatches = isKiranaPracticeSession ? buildKiranaDemoBatches(effectiveProducts) : batches;
  const effectiveCompanySettings = isKiranaPracticeSession ? KIRANA_DEMO_COMPANY_SETTINGS : (companySettings ?? { ...DEFAULT_DEMO_COMPANY_SETTINGS, legalName: companyName });

  return (
    <div data-testid="retailflow-workspace-panel" className="flex w-full min-w-0 max-w-full flex-col gap-4 lg:flex-row">
      <aside
        data-testid="retailflow-b2b-left-card"
        className="w-full shrink-0 rounded-2xl border-2 border-cyan-300 bg-white p-3 shadow-sm lg:w-60 lg:self-start lg:sticky lg:top-16"
      >
        <div className="mb-2.5 rounded-xl border-l-4 border-l-cyan-600 bg-cyan-50 px-2.5 py-2">
          <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-cyan-950">
            <Link2 className="h-3.5 w-3.5 text-cyan-700 shrink-0" />
            <span>{isHi ? 'B2B मार्केटप्लेस' : 'B2B Marketplace'}</span>
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-cyan-800">
            {isHi ? 'डिस्ट्रीब्यूटर आमंत्रण, KYC, इतिहास व ऑर्डर' : 'Distributor Invites, KYC, History & Orders'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
          <button
            type="button"
            data-testid="rf-b2b-card-connections"
            onMouseEnter={() => preloadModuleOnce('rf-DIST_LINK', loadDistLinkPanel)}
            onClick={() => setViewMode('DIST_LINK')}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
              viewMode === 'DIST_LINK' ? 'border-cyan-700 bg-cyan-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-cyan-50'
            }`}
          >
            {isHi ? 'कनेक्शन, KYC व इतिहास' : 'Connections, KYC & History'}
          </button>
          <button
            type="button"
            data-testid="rf-b2b-card-browse"
            onMouseEnter={() => preloadModuleOnce('rf-BUY_B2B', loadBuyFromDistPanel)}
            onClick={() => { setRetailerB2bSubView('BROWSE'); setViewMode('BUY_B2B'); }}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
              viewMode === 'BUY_B2B' && retailerB2bSubView === 'BROWSE' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-emerald-50'
            }`}
          >
            {isHi ? 'खरीदें — Buy from Distributor' : 'Buy from Distributor'}
          </button>
          <button
            type="button"
            data-testid="rf-b2b-card-orders"
            onClick={() => { setRetailerB2bSubView('MY_ORDERS'); setViewMode('BUY_B2B'); }}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
              viewMode === 'BUY_B2B' && retailerB2bSubView === 'MY_ORDERS' ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-indigo-50'
            }`}
          >
            {isHi ? 'ऑर्डर ट्रैक करें — Track Orders' : 'Track Orders & Delivery'}
          </button>
          <button
            type="button"
            data-testid="rf-b2b-card-finance"
            onClick={() => { setRetailerB2bSubView('FINANCE'); setViewMode('BUY_B2B'); }}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
              viewMode === 'BUY_B2B' && retailerB2bSubView === 'FINANCE' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
            }`}
          >
            {isHi ? 'सप्लायर के बिल और भुगतान' : 'Supplier Bills & Payments'}
          </button>
          <button
            type="button"
            data-testid="rf-b2b-card-claims"
            onClick={() => { setRetailerB2bSubView('CLAIMS_BI'); setViewMode('BUY_B2B'); }}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
              viewMode === 'BUY_B2B' && retailerB2bSubView === 'CLAIMS_BI' ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-rose-50'
            }`}
          >
            {isHi ? 'खराब या कम आए माल की शिकायत' : 'Damage/Shortage Claims'}
          </button>
          <button
            type="button"
            data-testid="rf-b2b-card-demo"
            onClick={() => { setRetailerB2bSubView('DEMO_NET'); setViewMode('BUY_B2B'); }}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-extrabold transition ${
              viewMode === 'BUY_B2B' && retailerB2bSubView === 'DEMO_NET' ? 'border-amber-500 bg-amber-500 text-slate-950' : 'border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100'
            }`}
          >
            {isHi ? 'B2B डेमो सैंडबॉक्स' : 'B2B Demo Sandbox'}
          </button>
        </div>
      </aside>

      <div className="min-w-0 max-w-full flex-1 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
              RetailFlow • {companyName}
            </span>
            <h1 className="mt-1 text-base font-extrabold text-slate-900 sm:text-lg">
              {isHi ? 'RetailFlow दुकान काउंटर Suite' : 'RetailFlow Counter & Shop Suite'}
            </h1>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'Offline-first billing (कभी नहीं रुकती), printed MRP सुरक्षा और साझा Items, Stock व GST कोर।'
                : 'Offline-first device-saved billing, printed MRP protection, and shared Items, Parties, Stock & GST core.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {coreBillingEnabled && (
            <>
              <button
                type="button"
                data-testid="retailflow-tab-COUNTER"
                onClick={() => setViewMode('COUNTER')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'COUNTER' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                <span>{isHi ? 'काउंटर POS' : 'Counter POS'}</span>
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-TODAY"
                onClick={() => setViewMode('TODAY')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'TODAY' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-300 bg-emerald-50 text-emerald-950'
                }`}
              >
                <span>{isHi ? 'आज का हाल (Today)' : 'Today'}</span>
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-TILLS_SYNC" onMouseEnter={() => preloadModuleOnce("rf-TILLS_SYNC", loadTillRegPanel)} onFocus={() => preloadModuleOnce("rf-TILLS_SYNC", loadTillRegPanel)}
                onClick={() => setViewMode('TILLS_SYNC')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'TILLS_SYNC' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'Tills व Sync' : 'Tills & Sync'}</span>
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-OFFERS" onMouseEnter={() => preloadModuleOnce("rf-OFFERS", loadOffersPanel)} onFocus={() => preloadModuleOnce("rf-OFFERS", loadOffersPanel)}
                onClick={() => setViewMode('OFFERS')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'OFFERS' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'ऑफ़र व Loyalty' : 'Offers & Loyalty'}</span>
                {!offersEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-PAYMENTS" onMouseEnter={() => preloadModuleOnce("rf-PAYMENTS", loadPaymentsPanel)} onFocus={() => preloadModuleOnce("rf-PAYMENTS", loadPaymentsPanel)}
                onClick={() => setViewMode('PAYMENTS')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'PAYMENTS' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'Payments व खाता' : 'Payments & Khata'}</span>
                {!paymentsKhataEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-ORDER_DESK" onMouseEnter={() => preloadModuleOnce("rf-ORDER_DESK", loadOrderDeskPanel)} onFocus={() => preloadModuleOnce("rf-ORDER_DESK", loadOrderDeskPanel)}
                onClick={() => setViewMode('ORDER_DESK')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'ORDER_DESK' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'Order Desk' : 'Order Desk'}</span>
                {!orderDeskEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-HOME_DELIVERY" onMouseEnter={() => preloadModuleOnce("rf-HOME_DELIVERY", loadHomeDeliveryPanel)} onFocus={() => preloadModuleOnce("rf-HOME_DELIVERY", loadHomeDeliveryPanel)}
                onClick={() => setViewMode('HOME_DELIVERY')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'HOME_DELIVERY' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'होम डिलीवरी' : 'Home Delivery'}</span>
                {!homeDeliveryEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-PURCHASES" onMouseEnter={() => preloadModuleOnce("rf-PURCHASES", loadPurchasesPanel)} onFocus={() => preloadModuleOnce("rf-PURCHASES", loadPurchasesPanel)}
                onClick={() => setViewMode('PURCHASES')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'PURCHASES' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'खरीद Bills' : 'Purchases'}</span>
                {!purchasesEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-SCAN_BILL" onMouseEnter={() => preloadModuleOnce("rf-SCAN_BILL", loadPurchaseScanPanel)} onFocus={() => preloadModuleOnce("rf-SCAN_BILL", loadPurchaseScanPanel)}
                onClick={() => setViewMode('SCAN_BILL')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'SCAN_BILL' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'बिल स्कैन OCR' : 'Scan Bill'}</span>
                {!purchaseScanEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-STOCK_CONTROL" onMouseEnter={() => preloadModuleOnce("rf-STOCK_CONTROL", loadStockControlPanel)} onFocus={() => preloadModuleOnce("rf-STOCK_CONTROL", loadStockControlPanel)}
                onClick={() => setViewMode('STOCK_CONTROL')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'STOCK_CONTROL' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'Stock कंट्रोल' : 'Stock Control'}</span>
                {!stockControlEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button type="button" data-testid="retailflow-tab-DAY_CLOSE" onMouseEnter={() => preloadModuleOnce("rf-DAY_CLOSE", loadDayClosePanel)} onFocus={() => preloadModuleOnce("rf-DAY_CLOSE", loadDayClosePanel)} onClick={() => setViewMode('DAY_CLOSE')} className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${viewMode === 'DAY_CLOSE' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                <span>{isHi ? 'Day Close' : 'Day Close'}</span>
                {!dayCloseEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button type="button" data-testid="retailflow-tab-BANK_RECON" onMouseEnter={() => preloadModuleOnce("rf-BANK_RECON", loadBankReconPanel)} onFocus={() => preloadModuleOnce("rf-BANK_RECON", loadBankReconPanel)} onClick={() => setViewMode('BANK_RECON')} className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${viewMode === 'BANK_RECON' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                <span>{isHi ? 'बैंक मिलान' : 'Bank Recon'}</span>
                {!bankReconEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button type="button" data-testid="retailflow-tab-REPORTS" onMouseEnter={() => preloadModuleOnce("rf-REPORTS", loadRetailReportsPanel)} onFocus={() => preloadModuleOnce("rf-REPORTS", loadRetailReportsPanel)} onClick={() => setViewMode('REPORTS')} className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${viewMode === 'REPORTS' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                <span>{isHi ? 'POS रिपोर्ट्स' : 'POS Reports'}</span>
                {!retailReportsEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button type="button" data-testid="retailflow-tab-MULTI_OUTLET" onMouseEnter={() => preloadModuleOnce("rf-MULTI_OUTLET", loadMultiOutletPanel)} onFocus={() => preloadModuleOnce("rf-MULTI_OUTLET", loadMultiOutletPanel)} onClick={() => setViewMode('MULTI_OUTLET')} className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${viewMode === 'MULTI_OUTLET' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                <span>{isHi ? 'Multi-Outlet' : 'Multi-Outlet'}</span>
                {!multiOutletEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-BUY_B2B"
                onMouseEnter={() => preloadModuleOnce('rf-BUY_B2B', loadBuyFromDistPanel)}
                onFocus={() => preloadModuleOnce('rf-BUY_B2B', loadBuyFromDistPanel)}
                onClick={() => setViewMode('BUY_B2B')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold ${
                  viewMode === 'BUY_B2B' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-emerald-300 bg-emerald-50 text-emerald-950'
                }`}
              >
                <span>{isHi ? 'खरीदें — Buy from Distributor' : 'Buy from Distributor'}</span>
              </button>
              <button type="button" data-testid="retailflow-tab-DIST_LINK" onMouseEnter={() => preloadModuleOnce("rf-DIST_LINK", loadDistLinkPanel)} onFocus={() => preloadModuleOnce("rf-DIST_LINK", loadDistLinkPanel)} onClick={() => setViewMode('DIST_LINK')} className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${viewMode === 'DIST_LINK' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                <span>{isHi ? 'डिस्ट्रीब्यूटर लिंक' : 'Distributor Link'}</span>
                {!distLinkEnabled && <Lock className="h-3.5 w-3.5 text-amber-600" />}
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-SAFETY_BACKUP"
                onMouseEnter={() => preloadModuleOnce('rf-SAFETY_BACKUP', loadHardeningPanel)}
                onFocus={() => preloadModuleOnce('rf-SAFETY_BACKUP', loadHardeningPanel)}
                onClick={() => setViewMode('SAFETY_BACKUP')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  viewMode === 'SAFETY_BACKUP' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'सुरक्षा व Backup' : 'Safety & Backup'}</span>
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-USABILITY_KIT"
                onClick={() => setViewMode('USABILITY_KIT')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                  viewMode === 'USABILITY_KIT' ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                <span>{isHi ? 'टेस्ट किट' : 'Usability Kit'}</span>
              </button>
              <button
                type="button"
                data-testid="retailflow-tab-DEMO_PACK"
                onMouseEnter={() => preloadModuleOnce('rf-DEMO_PACK', loadDemoPackPanel)}
                onFocus={() => preloadModuleOnce('rf-DEMO_PACK', loadDemoPackPanel)}
                onClick={() => setViewMode('DEMO_PACK')}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                  viewMode === 'DEMO_PACK' ? 'border-amber-600 bg-amber-600 text-white' : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                <span>{isHi ? '3-दुकान डेमो पैक' : '3-Shop Demo Pack'}</span>
              </button>
              <RetailVoiceCommandButton
                lang={lang}
                onExecuteCommand={(match) => {
                  if (match.commandId === 'OPEN_HELP') {
                    onNavigateTab('help');
                    return;
                  }
                  if (match.retailSubView) {
                    setViewMode(match.retailSubView as RfViewMode);
                  }
                  if (match.counterSubView) {
                    setCounterSubReq(match.counterSubView);
                  }
                  onNotify?.(isHi ? match.feedbackHinglish : match.feedbackEn);
                }}
              />
              <OfflineReadyBadge lang={lang} />
              <ShowMeHowClipButton tab="retail" retailSubView={viewMode} lang={lang} compact={true} />
            </>
          )}
          {onExportData && (
            <button
              type="button"
              data-testid="retailflow-export-data-btn"
              onClick={onExportData}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              <Download className="h-4 w-4" />
              <span>{isHi ? 'डेटा Export करें' : 'Export Data'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="retailflow-open-reports-btn"
            onClick={() => onNavigateTab('analytics')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <span>{isHi ? 'Reports Hub खोलें' : 'Open Reports Hub'}</span>
          </button>
        </div>
      </div>

      {/* Live RetailFlow Counter POS (Strictly Gated by RETAIL_CORE_BILLING!) */}
      {coreBillingEnabled && viewMode === 'COUNTER' && (
        <RetailPosCounterPanel
          user={fallbackUser}
          lang={lang}
          companySettings={effectiveCompanySettings}
          products={effectiveProducts}
          outletId={outletId}
          isOnline={isOnline}
          onSyncRetailDoc={onSyncRetailDoc}
          onPostSharedStockMovements={onPostSharedStockMovements}
          onPostSharedJournal={onPostSharedJournal}
          onOpenOffers={() => setViewMode('OFFERS')}
          requestedSubView={counterSubReq}
          onImportedSetupItems={(items) => setExtraImportedProducts((prev) => [...items, ...prev])}
          onNotify={(m) => onNotify?.(m)}
        />
      )}

      {coreBillingEnabled && viewMode === 'TODAY' && (
        <RetailOwnerTodayHome
          user={fallbackUser}
          lang={lang}
          outletId={outletId}
          products={effectiveProducts}
          batches={effectiveBatches}
          onJumpToView={(target) => setViewMode(target)}
        />
      )}

      <Suspense fallback={<div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs font-semibold text-slate-500">{tUi(lang, 'ui_loading_retailflow_module_3046')}</div>}>
      {coreBillingEnabled && viewMode === 'TILLS_SYNC' && (
        <RetailTillRegistrationPanel
          user={fallbackUser}
          lang={lang}
          outletId={outletId}
          outlets={branches}
          isOnline={isOnline}
          onNotify={(m) => onNotify?.(m)}
        />
      )}

      {viewMode === 'OFFERS' && (
        offersEnabled ? (
          <RetailOffersLoyaltyPanel
            user={fallbackUser}
            lang={lang}
            products={effectiveProducts}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_OFFERS_LOYALTY"
            moduleTitle={isHi ? 'RetailFlow ऑफ़र और Loyalty' : 'RetailFlow Offers & Loyalty'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'PAYMENTS' && (
        paymentsKhataEnabled ? (
          <RetailPaymentsKhataPanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            outletId={outletId}
            onPostSharedJournal={onPostSharedJournal}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_PAYMENTS_KHATA"
            moduleTitle={isHi ? 'RetailFlow Payments और ग्राहक खाता' : 'RetailFlow Payments & Khata'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'ORDER_DESK' && (
        orderDeskEnabled ? (
          <RetailOrderDeskPanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            products={effectiveProducts}
            outletId={outletId}
            onDispatchOrderToDelivery={(ord) => {
              const del = createDeliveryFromOrderAndBill({
                order: ord,
                billId: ord.linkedBillId || `rbill-${ord.id}`,
                billNumber: ord.linkedBillNumber || `RF-ORD-${ord.orderNumber}`,
                deliverySeq: dispatchedDeliveries.length + 2,
                assignedBoyUid: 'boy-ravi',
                assignedBoyName: 'Ravi Kumar (Delivery)'
              });
              setDispatchedDeliveries((prev) => [del, ...prev]);
              if (homeDeliveryEnabled) setViewMode('HOME_DELIVERY');
            }}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_ORDER_DESK"
            moduleTitle={isHi ? 'RetailFlow Order Desk' : 'RetailFlow Order Desk'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'HOME_DELIVERY' && (
        homeDeliveryEnabled ? (
          <RetailHomeDeliveryPanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            outletId={outletId}
            incomingDeliveries={dispatchedDeliveries}
            onPostSharedStockMovements={onPostSharedStockMovements}
            onPostSharedJournal={onPostSharedJournal}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_HOME_DELIVERY"
            moduleTitle={isHi ? 'RetailFlow लोकल होम डिलीवरी' : 'RetailFlow Home Delivery'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'PURCHASES' && (
        purchasesEnabled ? (
          <RetailPurchasesPanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            products={effectiveProducts}
            outletId={outletId}
            incomingConfirmedBill={confirmedScannedBill}
            onPostSharedStockMovements={onPostSharedStockMovements}
            onPostSharedJournal={onPostSharedJournal}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_PURCHASES"
            moduleTitle={isHi ? 'RetailFlow खरीद Bills' : 'RetailFlow Purchases'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'SCAN_BILL' && (
        purchaseScanEnabled ? (
          <RetailPurchaseScanPanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            products={effectiveProducts}
            outletId={outletId}
            monthlyScanLimit={currentTenantOrg?.entitlements?.quotas.maxScannedPurchaseBillsPerMonth ?? 100}
            initialScansUsed={currentTenantOrg?.suiteUsage?.scannedPurchaseBillsThisMonth ?? 0}
            onBillConfirmed={(b) => {
              setConfirmedScannedBill(b);
              if (purchasesEnabled) setViewMode('PURCHASES');
            }}
            onPostSharedStockMovements={onPostSharedStockMovements}
            onPostSharedJournal={onPostSharedJournal}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_PURCHASE_SCAN"
            moduleTitle={isHi ? 'खरीद बिल स्कैन (OCR)' : 'Scan Purchase Bill (OCR)'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'STOCK_CONTROL' && (
        stockControlEnabled ? (
          <RetailStockControlPanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            products={effectiveProducts}
            batches={effectiveBatches}
            outletId={outletId}
            onPostSharedStockMovements={onPostSharedStockMovements}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate
            feature="RETAIL_STOCK_CONTROL"
            moduleTitle={isHi ? 'दुकान Stock कंट्रोल' : 'RetailFlow Stock Control'}
            lang={lang}
            onAskVendorToEnable={onAskVendorToEnable}
            onExportExistingData={onExportData}
            onGoBack={() => setViewMode('COUNTER')}
          />
        )
      )}

      {viewMode === 'DAY_CLOSE' && (
        dayCloseEnabled ? (
          <RetailDayClosePanel
            user={fallbackUser}
            lang={lang}
            companySettings={effectiveCompanySettings}
            outletId={outletId}
            onPostSharedJournal={onPostSharedJournal}
            onNotify={(m) => onNotify?.(m)}
          />
        ) : (
          <LockedModuleGate feature="RETAIL_DAY_CLOSE" moduleTitle={isHi ? 'दुकान Day Close' : 'RetailFlow Day Close'} lang={lang} onAskVendorToEnable={onAskVendorToEnable} onExportExistingData={onExportData} onGoBack={() => setViewMode('COUNTER')} />
        )
      )}

      {viewMode === 'BANK_RECON' && (
        bankReconEnabled ? (
          <RetailBankReconPanel user={fallbackUser} lang={lang} onPostSharedJournal={onPostSharedJournal} onNotify={(m) => onNotify?.(m)} />
        ) : (
          <LockedModuleGate feature="RETAIL_BANK_RECON" moduleTitle={isHi ? 'बैंक स्टेटमेंट मिलान' : 'Bank Reconciliation'} lang={lang} onAskVendorToEnable={onAskVendorToEnable} onExportExistingData={onExportData} onGoBack={() => setViewMode('COUNTER')} />
        )
      )}

      {viewMode === 'REPORTS' && (
        retailReportsEnabled ? (
          <RetailReportsPanel user={fallbackUser} lang={lang} companyName={companyName} outlets={branches} products={effectiveProducts} batches={effectiveBatches} onNotify={(m) => onNotify?.(m)} />
        ) : (
          <LockedModuleGate feature="RETAIL_REPORTS" moduleTitle={isHi ? 'RetailFlow रिपोर्ट्स' : 'RetailFlow Reports'} lang={lang} onAskVendorToEnable={onAskVendorToEnable} onExportExistingData={onExportData} onGoBack={() => setViewMode('COUNTER')} />
        )
      )}

      {viewMode === 'MULTI_OUTLET' && (
        multiOutletEnabled ? (
          <RetailMultiOutletPanel user={fallbackUser} lang={lang} outlets={branches} products={effectiveProducts} batches={effectiveBatches} onPostSharedStockMovements={onPostSharedStockMovements} onNotify={(m) => onNotify?.(m)} />
        ) : (
          <LockedModuleGate feature="RETAIL_MULTI_OUTLET" moduleTitle={isHi ? 'Multi-Outlet कंट्रोल' : 'RetailFlow Multi-Outlet'} lang={lang} onAskVendorToEnable={onAskVendorToEnable} onExportExistingData={onExportData} onGoBack={() => setViewMode('COUNTER')} />
        )
      )}

      {coreBillingEnabled && viewMode === 'BUY_B2B' && (
        <RetailerBuyFromDistributorPanel
          user={fallbackUser}
          lang={lang}
          demoMode={fallbackUser.tenantId.includes('demo')}
          initialSubView={retailerB2bSubView}
          onOpenConnections={() => setViewMode('DIST_LINK')}
          onNotify={(m) => onNotify?.(m)}
        />
      )}

      {viewMode === 'DIST_LINK' && (
        distLinkEnabled ? (
          <RetailDistributorLinkPanel user={fallbackUser} lang={lang} companyName={companyName} currentTenantOrg={currentTenantOrg} outlets={branches} products={effectiveProducts} batches={effectiveBatches} onSubmitLinkedB2BOrder={onSubmitLinkedB2BOrder} onPostSharedStockMovements={onPostSharedStockMovements} onNotify={(m) => onNotify?.(m)} />
        ) : (
          <LockedModuleGate feature="RETAIL_DISTRIBUTOR_LINK" moduleTitle={isHi ? 'डिस्ट्रीब्यूटर लिंक' : 'Distributor Link'} lang={lang} onAskVendorToEnable={onAskVendorToEnable} onExportExistingData={onExportData} onGoBack={() => setViewMode('COUNTER')} />
        )
      )}

      {coreBillingEnabled && viewMode === 'DEMO_PACK' && (
        <RetailDemoDataPackPanel
          lang={lang}
          onImportDemoCatalogIntoSession={(demoProds, demoBats) => {
            setExtraImportedProducts(demoProds);
            setExtraDemoBatches(demoBats);
          }}
          onResetDemoSession={() => {
            setExtraImportedProducts([]);
            setExtraDemoBatches([]);
          }}
          onNotify={(m) => onNotify?.(m)}
        />
      )}

      {coreBillingEnabled && viewMode === 'USABILITY_KIT' && (
        <RetailUsabilityTestKitPanel
          lang={lang}
          onJumpToRetailView={(sub) => setViewMode(sub as RfViewMode)}
          onNotify={(m) => onNotify?.(m)}
        />
      )}

      {coreBillingEnabled && viewMode === 'SAFETY_BACKUP' && (
        <RetailHardeningPanel
          user={fallbackUser}
          lang={lang}
          onNotify={(m) => onNotify?.(m)}
        />
      )}

      </Suspense>

      {/* Guarantees + All 13 Modules Matrix (Always shown below or when toggled) */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <p>
            <strong>{isHi ? 'कभी न रुकने वाली Billing:' : 'Unstoppable Device-First Billing:'}</strong>{' '}
            {isHi
              ? 'हर रिटेल bill पहले डिवाइस पर सेव होता है और idempotency key के साथ बाद में sync होता है।'
              : 'Bills save on your device first and sync later with an idempotency key (~3 Firestore writes/bill).'}
          </p>
        </div>
        <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
          <p>
            <strong>{isHi ? 'Printed MRP सुरक्षा:' : 'Printed MRP Guard:'}</strong>{' '}
            {isHi
              ? 'पैक्ड आइटम कभी भी printed MRP से ऊपर नहीं बिकता जब तक कारण दर्ज न हो।'
              : 'Packaged items are never sold above printed MRP without a recorded exception.'}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {retailModules.map((mod) => {
          const enabled = isModEnabled(mod.id);
          return (
            <div
              key={mod.id}
              data-testid={`retail-module-card-${mod.id}`}
              className={`flex flex-col justify-between rounded-2xl border-2 p-4 text-xs transition ${
                enabled ? 'border-emerald-200 bg-white shadow-sm' : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-extrabold text-slate-900">{isHi ? mod.labelHinglish : mod.labelEn}</p>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {enabled ? <CheckCircle2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    {enabled ? (isHi ? 'चालू' : 'Active') : (isHi ? 'बंद' : 'Locked')}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  {isHi ? mod.descriptionHinglish : mod.descriptionEn}
                </p>
              </div>

              <div className="mt-3 pt-2 border-t border-slate-100">
                {enabled ? (
                  <button
                    type="button"
                    data-testid={`retail-module-open-${mod.id}`}
                    onClick={() => {
                      if (mod.id === 'RETAIL_CORE_BILLING') setViewMode('COUNTER');
                      else if (mod.id === 'RETAIL_OFFERS_LOYALTY') setViewMode('OFFERS');
                      else if (mod.id === 'RETAIL_PAYMENTS_KHATA') setViewMode('PAYMENTS');
                      else if (mod.id === 'RETAIL_ORDER_DESK') setViewMode('ORDER_DESK');
                      else if (mod.id === 'RETAIL_HOME_DELIVERY') setViewMode('HOME_DELIVERY');
                      else if (mod.id === 'RETAIL_PURCHASES') setViewMode('PURCHASES');
                      else if (mod.id === 'RETAIL_PURCHASE_SCAN') setViewMode('SCAN_BILL');
                      else if (mod.id === 'RETAIL_STOCK_CONTROL') setViewMode('STOCK_CONTROL');
                      else if (mod.id === 'RETAIL_DAY_CLOSE') setViewMode('DAY_CLOSE');
                      else if (mod.id === 'RETAIL_BANK_RECON') setViewMode('BANK_RECON');
                      else if (mod.id === 'RETAIL_REPORTS') setViewMode('REPORTS');
                      else if (mod.id === 'RETAIL_MULTI_OUTLET') setViewMode('MULTI_OUTLET');
                      else if (mod.id === 'RETAIL_DISTRIBUTOR_LINK') setViewMode('DIST_LINK');
                      else onNavigateTab('billing');
                    }}
                    className="min-h-[44px] w-full rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    {mod.id === 'RETAIL_CORE_BILLING' ? (isHi ? 'काउंटर खोलें' : 'Open Counter POS') : (isHi ? 'खोलें' : 'Open Shared Core')}
                  </button>
                ) : requested[mod.id] ? (
                  <p className="text-center text-[11px] font-bold text-emerald-700 py-2">
                    {isHi ? 'Vendor को अनुरोध भेजा गया' : 'Requested from Vendor'}
                  </p>
                ) : (
                  <button
                    type="button"
                    data-testid={`retail-module-ask-${mod.id}`}
                    onClick={() => {
                      void onAskVendorToEnable(mod.id, mod.labelEn);
                      setRequested((prev) => ({ ...prev, [mod.id]: true }));
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isHi ? 'Vendor से चालू करवाएँ' : 'Ask vendor to enable'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
};
