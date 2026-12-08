import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Building2, Package, ShieldCheck, LogOut,
  ScanBarcode, AlertTriangle, Plus, ArrowRightLeft,
  FileText, ShoppingCart, IndianRupee, CheckCircle2, MapPin, Truck,
  Building, BarChart3, Database, Crown, Search, HelpCircle,
  Menu, X, Phone, MessageCircle, Edit3, Cloud, HardDrive
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  AppLanguage,
  AuditLog,
  BranchWarehouse,
  GSTInvoice,
  InventoryBatch,
  PaymentMode,
  PaymentReceipt,
  ProductSKU,
  PurchaseOrder,
  Retailer,
  UserRole
} from './types/domain';
import {
  DEMO_DISTRIBUTOR_SNAPSHOTS,
  DEMO_PRINCIPALS,
  DEMO_SCHEMES,
  DEMO_TARGETS
} from './data/demoData';
import { formatINR, getIndianFinancialYear, normalizeIndianPhoneForLinks } from './lib/indianFormat';
import { getNearExpiryBatches, getReorderSuggestions } from './lib/fefoEngine';
import { applyPaymentToInvoices, calculateAgeingBuckets } from './lib/orderToCashEngine';
import { hasPermission } from './lib/rbac';
import { t } from './lib/i18n';
import { AppTabId } from './lib/helpIndex';
import { useTenantData } from './hooks/useTenantData';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { LoginScreen } from './components/LoginScreen';
import { SfaDeliveryPanel } from './components/SfaDeliveryPanel';
import { PrincipalBiPanel } from './components/PrincipalBiPanel';
import { ErpIntegrationPanel } from './components/ErpIntegrationPanel';
import { SaasSuperAdminPanel } from './components/SaasSuperAdminPanel';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HelpCenterPanel } from './components/HelpCenterPanel';
import { GstBillingPanel } from './components/GstBillingPanel';
import { CrudModalType, MasterCrudModals } from './components/MasterCrudModals';

export default function App() {
  const { user, loading, demoMode, companyName, switchDemoRole, logout } = useAuth();
  const {
    branches, setBranches,
    retailers, setRetailers,
    products, setProducts,
    batches, setBatches,
    purchaseOrders, setPurchaseOrders,
    invoices, setInvoices,
    payments, setPayments,
    visits, setVisits,
    deliveries, setDeliveries,
    claims, setClaims,
    auditLogs, setAuditLogs,
    organisations, setOrganisations,
    syncStatus,
    syncDoc,
    syncMany
  } = useTenantData(user, demoMode);

  const [activeTab, setActiveTab] = useState<AppTabId>('dashboard');
  const [showScanner, setShowScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [lang, setLang] = useState<AppLanguage>('en');
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Master CRUD modal state
  const [crudModal, setCrudModal] = useState<CrudModalType | null>(null);
  const [editingRetailer, setEditingRetailer] = useState<Retailer | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductSKU | null>(null);
  const [editingBranch, setEditingBranch] = useState<BranchWarehouse | null>(null);

  // Collections Form State
  const [payRetailerId, setPayRetailerId] = useState<string>(retailers[0]?.id ?? '');
  const [payAmount, setPayAmount] = useState<number>(5000);
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState<string>('UPI-434299102');

  useEffect(() => {
    if (!payRetailerId && retailers[0]) {
      setPayRetailerId(retailers[0].id);
    }
  }, [payRetailerId, retailers]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setShowGlobalSearch(true);
      } else if (e.key === 'Escape') {
        setShowGlobalSearch(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
        Loading DistributionFlow-ERP...
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const pushAudit = (action: string, entityType: string, entityId: string, summary: string) => {
    const entry: AuditLog = {
      id: `aud-${Date.now()}`,
      actorUid: user.uid,
      actorName: user.displayName,
      actorRole: user.role,
      action,
      entityType,
      entityId,
      summary,
      createdAt: new Date().toISOString()
    };
    setAuditLogs((prev) => [entry, ...prev]);
    syncDoc('audit_logs', entry);
  };

  const nearExpiry = getNearExpiryBatches(batches, 60);
  const reorderList = getReorderSuggestions(products, batches);
  const ageing = calculateAgeingBuckets(invoices);
  const sellerBranch = branches[0] ?? {
    id: 'br-blr-01',
    name: 'Central Warehouse',
    code: 'HQ',
    type: 'both' as const,
    city: 'Bengaluru',
    stateCode: '29',
    gstin: '29AABCU9603R1ZM',
    active: true
  };

  const navItems: Array<[AppTabId, string, React.ComponentType<{ className?: string }>]> = [
    ['dashboard', t(lang, 'dashboard'), LayoutDashboard],
    ['billing', t(lang, 'billing'), FileText],
    ['procurement', t(lang, 'procurement'), ShoppingCart],
    ['collections', t(lang, 'collections'), IndianRupee],
    ['inventory', t(lang, 'inventory'), Package],
    ['sfa', t(lang, 'sfa'), MapPin],
    ['delivery', t(lang, 'delivery'), Truck],
    ['principal', t(lang, 'principal'), Building],
    ['analytics', t(lang, 'analytics'), BarChart3],
    ['erp', t(lang, 'erp'), Database],
    ['masters', t(lang, 'masters'), Building2],
    ['saas', t(lang, 'saas'), Crown],
    ['audit', t(lang, 'audit'), ShieldCheck],
    ['help', t(lang, 'help'), HelpCircle]
  ];

  // Handlers
  const handleCreateInvoice = (
    newInv: GSTInvoice,
    updatedBatches: InventoryBatch[],
    retailerId: string
  ) => {
    setBatches(updatedBatches);
    setInvoices((prev) => [newInv, ...prev]);
    const nextRetailers = retailers.map((r) =>
      r.id === retailerId ? { ...r, outstandingBalance: r.outstandingBalance + newInv.grandTotal } : r
    );
    setRetailers(nextRetailers);
    syncDoc('invoices', newInv);
    syncMany('inventory_batches', updatedBatches);
    const updatedRet = nextRetailers.find((r) => r.id === retailerId);
    if (updatedRet) syncDoc('retailers', updatedRet);
    pushAudit(
      'GST_INVOICE_CREATED',
      'invoice',
      newInv.id,
      `Generated ${newInv.invoiceNumber} (${newInv.lines.length} SKU) for ${newInv.retailerName} — ${formatINR(newInv.grandTotal)}`
    );
  };

  const handleReceiveGRN = (po: PurchaseOrder) => {
    if (po.status === 'RECEIVED') return;
    const newBatches: InventoryBatch[] = po.lines.map((line, idx) => {
      const sku = products.find((p) => p.id === line.skuId) ?? products[0];
      return {
        id: `bat-grn-${Date.now()}-${idx}`,
        skuId: line.skuId,
        warehouseId: po.warehouseId,
        batchNumber: `GRN${String(Date.now()).slice(-5)}`,
        mfgDate: new Date().toISOString().slice(0, 10),
        expiryDate: '2027-12-31',
        qtyAvailable: line.qtyOrdered,
        mrp: sku?.mrp ?? line.purchasePrice * 1.25,
        purchasePrice: line.purchasePrice,
        sellingPrice: sku?.sellingPrice ?? line.purchasePrice * 1.15
      };
    });

    const updatedPo: PurchaseOrder = { ...po, status: 'RECEIVED' };
    setBatches((prev) => [...newBatches, ...prev]);
    setPurchaseOrders((prev) => prev.map((p) => (p.id === po.id ? updatedPo : p)));
    syncMany('inventory_batches', newBatches);
    syncDoc('purchase_orders', updatedPo);
    pushAudit('GRN_RECEIVED', 'purchase_order', po.id, `Received GRN for ${po.poNumber} into ${po.warehouseId}`);
    setStatusBanner(`GRN received for ${po.poNumber}. New stock batches added and persisted.`);
  };

  const handleRecordPayment = () => {
    if (payAmount <= 0 || !payRetailerId) return;
    const { updatedInvoices } = applyPaymentToInvoices(invoices, payRetailerId, payAmount);
    setInvoices(updatedInvoices);
    const nextRetailers = retailers.map((r) =>
      r.id === payRetailerId ? { ...r, outstandingBalance: Math.max(0, r.outstandingBalance - payAmount) } : r
    );
    setRetailers(nextRetailers);
    const receipt: PaymentReceipt = {
      id: `rcpt-${Date.now()}`,
      receiptNumber: `RCPT/26-27/${String(payments.length + 1).padStart(3, '0')}`,
      retailerId: payRetailerId,
      amount: payAmount,
      mode: payMode,
      referenceNo: payRef,
      date: new Date().toISOString().slice(0, 10),
      collectedBy: user.displayName
    };
    setPayments((prev) => [receipt, ...prev]);
    syncDoc('payments', receipt);
    syncMany('invoices', updatedInvoices.filter((i) => i.retailerId === payRetailerId));
    const updatedRet = nextRetailers.find((r) => r.id === payRetailerId);
    if (updatedRet) syncDoc('retailers', updatedRet);
    pushAudit('PAYMENT_COLLECTED', 'payment', receipt.id, `Collected ${formatINR(payAmount)} via ${payMode} (${payRef})`);
    setStatusBanner(`Payment ${receipt.receiptNumber} of ${formatINR(payAmount)} reconciled against oldest open invoices.`);
  };

  const handleStockAdjustment = (batchId: string, delta: number, reason: string) => {
    let updatedBatch: InventoryBatch | null = null;
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== batchId) return b;
        updatedBatch = { ...b, qtyAvailable: Math.max(0, b.qtyAvailable + delta) };
        return updatedBatch;
      })
    );
    if (updatedBatch) syncDoc('inventory_batches', updatedBatch);
    pushAudit(delta >= 0 ? 'STOCK_IN' : 'STOCK_ADJUST_OUT', 'inventory_batch', batchId, `${reason} (${delta > 0 ? '+' : ''}${delta} units)`);
  };

  // Master CRUD Save Handlers
  const handleSaveRetailer = (r: Retailer) => {
    setRetailers((prev) => {
      const exists = prev.some((x) => x.id === r.id);
      return exists ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev];
    });
    syncDoc('retailers', r);
    pushAudit('RETAILER_SAVED', 'retailer', r.id, `Saved retailer ${r.name} (${r.territory})`);
    setStatusBanner(`Retailer "${r.name}" saved.`);
  };

  const handleSaveProduct = (p: ProductSKU) => {
    setProducts((prev) => {
      const exists = prev.some((x) => x.id === p.id);
      return exists ? prev.map((x) => (x.id === p.id ? p : x)) : [p, ...prev];
    });
    syncDoc('products', p);
    pushAudit('PRODUCT_SAVED', 'product', p.id, `Saved SKU ${p.skuCode} — ${p.name}`);
    setStatusBanner(`Product SKU "${p.name}" saved.`);
  };

  const handleSaveBranch = (b: BranchWarehouse) => {
    setBranches((prev) => {
      const exists = prev.some((x) => x.id === b.id);
      return exists ? prev.map((x) => (x.id === b.id ? b : x)) : [b, ...prev];
    });
    syncDoc('branches', b);
    pushAudit('BRANCH_SAVED', 'branch', b.id, `Saved branch ${b.name} (${b.code})`);
    setStatusBanner(`Branch "${b.name}" saved.`);
  };

  const handleSavePO = (po: PurchaseOrder) => {
    setPurchaseOrders((prev) => [po, ...prev]);
    syncDoc('purchase_orders', po);
    pushAudit('PO_CREATED', 'purchase_order', po.id, `Created ${po.poNumber} (${formatINR(po.totalAmount)})`);
    setStatusBanner(`Purchase Order ${po.poNumber} created.`);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
              aria-label="Open Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 sm:text-lg">DistributionFlow-ERP</h1>
                <span
                  className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${
                    syncStatus === 'CLOUD_LIVE'
                      ? 'bg-emerald-50 text-emerald-700'
                      : syncStatus === 'CLOUD_SYNCING'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {syncStatus === 'DEMO_LOCAL' ? (
                    <><HardDrive className="h-3 w-3" /> Local Persisted</>
                  ) : (
                    <><Cloud className="h-3 w-3" /> {syncStatus === 'CLOUD_LIVE' ? 'Firestore Live' : 'Syncing...'}</>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {companyName} • State {sellerBranch.stateCode} • {getIndianFinancialYear()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setShowGlobalSearch(true)}
              className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              title="Global Search & Go-To (Ctrl+K or Alt+G)"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search / Go-To</span>
              <span className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-indigo-500 lg:inline">Alt+G</span>
            </button>
            <button
              onClick={() => setActiveTab('help')}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              title="Indexed Help Center"
              aria-label="Help Center"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => setLang(e.target.value as AppLanguage)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="en">EN</option>
              <option value="hi">हिन्दी</option>
            </select>
            <select
              aria-label="Switch Role"
              value={user.role}
              onChange={(e) => switchDemoRole(e.target.value as UserRole)}
              className="max-w-[115px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 sm:max-w-none"
            >
              <option value="distributor_owner">Owner / Admin</option>
              <option value="warehouse_manager">Warehouse Mgr</option>
              <option value="sales_manager">Sales Mgr</option>
              <option value="accountant">Accountant</option>
              <option value="sales_rep">Sales Rep</option>
              <option value="delivery_exec">Delivery Exec</option>
              <option value="retailer">Retailer</option>
              <option value="principal_admin">Principal Admin</option>
            </select>
            <button onClick={() => void logout()} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Logout">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Out Drawer for ALL 14 Tabs */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/60 md:hidden print:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-72 flex-col bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="font-bold text-slate-900">All Modules (14)</p>
                <p className="text-[11px] text-slate-500">{user.email}</p>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-1 text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto">
              {navItems.map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => {
                    setActiveTab(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-medium ${
                    activeTab === id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-6xl p-4">
        {statusBanner && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-900 print:hidden">
            <span>{statusBanner}</span>
            <button onClick={() => setStatusBanner(null)} className="ml-3 font-semibold text-indigo-700">Dismiss</button>
          </div>
        )}

        {/* Desktop & Tablet Tab Strip */}
        <div className="mb-6 hidden flex-wrap gap-2 md:flex print:hidden">
          {navItems.map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                activeTab === id ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">Total Receivables</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(ageing.totalOutstanding)}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">GST Invoices</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{invoices.length}</p>
              </div>
              <div className="rounded-2xl bg-amber-50 p-4 shadow-sm">
                <p className="text-xs text-amber-700">Near-Expiry (60d)</p>
                <p className="mt-1 text-xl font-bold text-amber-800">{nearExpiry.length}</p>
              </div>
              <div className="rounded-2xl bg-rose-50 p-4 shadow-sm">
                <p className="text-xs text-rose-700">Reorder Alerts</p>
                <p className="mt-1 text-xl font-bold text-rose-800">{reorderList.length}</p>
              </div>
            </div>

            {reorderList.length > 0 && (
              <div className="rounded-2xl border border-rose-200 bg-white p-5">
                <h2 className="mb-3 flex items-center gap-2 font-semibold text-rose-700">
                  <AlertTriangle className="h-4 w-4" /> Automated Replenishment Suggestions
                </h2>
                <div className="space-y-2">
                  {reorderList.map((r) => (
                    <div key={r.sku.id} className="flex items-center justify-between rounded-xl bg-rose-50/60 px-4 py-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-900">{r.sku.name}</p>
                        <p className="text-xs text-slate-500">Current Stock: {r.currentStock} • Reorder Level: {r.reorderLevel}</p>
                      </div>
                      <button
                        onClick={() => setCrudModal('po')}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        Order +{r.suggestedOrderQty} {r.sku.uom}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'billing' && (
          <GstBillingPanel
            user={user}
            companyName={companyName}
            sellerBranch={sellerBranch}
            retailers={retailers}
            products={products}
            batches={batches}
            schemes={DEMO_SCHEMES}
            invoices={invoices}
            onCreateInvoice={handleCreateInvoice}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {(activeTab === 'principal' || activeTab === 'analytics') && (
          <PrincipalBiPanel
            mode={activeTab}
            user={user}
            principals={DEMO_PRINCIPALS}
            snapshots={DEMO_DISTRIBUTOR_SNAPSHOTS}
            claims={claims}
            setClaims={setClaims}
            products={products}
            batches={batches}
            onAudit={pushAudit}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {activeTab === 'saas' && (
          <SaasSuperAdminPanel
            user={user}
            organisations={organisations}
            setOrganisations={setOrganisations}
            backupCollections={{
              branches,
              retailers,
              products,
              batches,
              purchaseOrders,
              invoices,
              payments,
              visits,
              deliveries,
              claims,
              auditLogs
            }}
            onAudit={pushAudit}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {activeTab === 'erp' && (
          <ErpIntegrationPanel
            user={user}
            invoices={invoices}
            payments={payments}
            retailers={retailers}
            products={products}
            onAudit={pushAudit}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {(activeTab === 'sfa' || activeTab === 'delivery') && (
          <SfaDeliveryPanel
            mode={activeTab}
            user={user}
            retailers={retailers}
            products={products}
            visits={visits}
            setVisits={setVisits}
            targets={DEMO_TARGETS}
            deliveries={deliveries}
            setDeliveries={setDeliveries}
            onSyncVisit={(v) => syncDoc('visits', v)}
            onSyncDelivery={(d) => syncDoc('deliveries', d)}
            onAudit={pushAudit}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {activeTab === 'procurement' && (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-slate-900">Purchase Orders &amp; Goods Receipt (GRN)</h2>
              {hasPermission(user, 'manage_purchases') && (
                <button
                  onClick={() => setCrudModal('po')}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" /> Create Purchase Order
                </button>
              )}
            </div>
            {purchaseOrders.map((po) => {
              const principal = DEMO_PRINCIPALS.find((p) => p.id === po.principalId);
              return (
                <div key={po.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4">
                  <div>
                    <p className="font-semibold text-slate-900">{po.poNumber} — {principal?.name ?? po.principalId}</p>
                    <p className="text-xs text-slate-500">Date: {po.orderDate} • Total: {formatINR(po.totalAmount)} • Status: <strong>{po.status}</strong></p>
                  </div>
                  {po.status !== 'RECEIVED' && hasPermission(user, 'manage_purchases') ? (
                    <button
                      onClick={() => handleReceiveGRN(po)}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Receive GRN into Stock
                    </button>
                  ) : (
                    <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Stock Received</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'collections' && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
              <h2 className="font-semibold text-slate-900">Record Retailer Collection</h2>
              <select
                value={payRetailerId}
                onChange={(e) => setPayRetailerId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              >
                {retailers.map((r) => (
                  <option key={r.id} value={r.id}>{r.name} (Due: {formatINR(r.outstandingBalance)})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold"
                  placeholder="Amount (INR)"
                />
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank (NEFT/IMPS)</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                placeholder="UTR / UPI Ref / Cheque No"
              />
              <button
                onClick={handleRecordPayment}
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Record &amp; Reconcile Payment
              </button>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
              <h2 className="font-semibold text-slate-900">Receivables Ageing Report</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-slate-500">0–30 Days</p><p className="mt-1 text-base font-bold">{formatINR(ageing.bucket0to30)}</p></div>
                <div className="rounded-xl bg-amber-50 p-3"><p className="text-amber-700">31–60 Days</p><p className="mt-1 text-base font-bold text-amber-800">{formatINR(ageing.bucket31to60)}</p></div>
                <div className="rounded-xl bg-orange-50 p-3"><p className="text-orange-700">61–90 Days</p><p className="mt-1 text-base font-bold text-orange-800">{formatINR(ageing.bucket61to90)}</p></div>
                <div className="rounded-xl bg-rose-50 p-3"><p className="text-rose-700">90+ Days</p><p className="mt-1 text-base font-bold text-rose-800">{formatINR(ageing.bucket90Plus)}</p></div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search SKU, HSN, or Barcode..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm"
              />
              <button
                onClick={() => setShowScanner(true)}
                className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white"
              >
                <ScanBarcode className="h-4 w-4" /> Scan Barcode
              </button>
              {hasPermission(user, 'manage_products') && (
                <button
                  onClick={() => {
                    setEditingProduct(null);
                    setCrudModal('product');
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" /> Add Product SKU
                </button>
              )}
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-900">Batch &amp; Expiry Ledger (FEFO Ready)</h2>
              {batches
                .filter((b) => {
                  const sku = products.find((p) => p.id === b.skuId);
                  if (!searchQuery.trim()) return true;
                  const q = searchQuery.toLowerCase();
                  return sku?.name.toLowerCase().includes(q) || sku?.barcode.includes(q) || b.batchNumber.toLowerCase().includes(q);
                })
                .map((b) => {
                  const sku = products.find((p) => p.id === b.skuId);
                  return (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                      <div>
                        <p className="font-medium text-slate-900">{sku?.name ?? b.skuId}</p>
                        <p className="text-xs text-slate-500">Batch: <span className="font-mono">{b.batchNumber}</span> • Exp: {b.expiryDate} • HSN: {sku?.hsnCode}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">{b.qtyAvailable} {sku?.uom}</span>
                        {hasPermission(user, 'adjust_stock') && (
                          <>
                            <button onClick={() => handleStockAdjustment(b.id, 10, 'Manual Receipt')} className="rounded-lg bg-indigo-50 p-2 text-indigo-700" title="Add +10"><Plus className="h-4 w-4" /></button>
                            <button onClick={() => handleStockAdjustment(b.id, -5, 'Damage Write-off')} className="rounded-lg bg-rose-50 p-2 text-rose-700" title="Deduct -5"><ArrowRightLeft className="h-4 w-4" /></button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {activeTab === 'masters' && (
          <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Branches / Warehouses */}
              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">Branches &amp; Warehouses ({branches.length})</h2>
                  {hasPermission(user, 'manage_branches') && (
                    <button
                      onClick={() => { setEditingBranch(null); setCrudModal('branch'); }}
                      className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Branch
                    </button>
                  )}
                </div>
                {branches.map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-medium">{b.name} ({b.code})</p>
                      <p className="text-xs text-slate-500">{b.city} • State {b.stateCode} {b.gstin ? `• ${b.gstin}` : ''}</p>
                    </div>
                    {hasPermission(user, 'manage_branches') && (
                      <button
                        onClick={() => { setEditingBranch(b); setCrudModal('branch'); }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        title="Edit Branch"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Retailers with One-Tap Call & WhatsApp */}
              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">Retailers &amp; Credit ({retailers.length})</h2>
                  {hasPermission(user, 'manage_retailers') && (
                    <button
                      onClick={() => { setEditingRetailer(null); setCrudModal('retailer'); }}
                      className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Retailer
                    </button>
                  )}
                </div>
                {retailers.map((r) => {
                  const waPhone = normalizeIndianPhoneForLinks(r.phone);
                  return (
                    <div key={r.id} className="rounded-xl border border-slate-100 p-3 text-sm space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-slate-900">{r.name}</p>
                          <p className="text-xs text-slate-500">{r.territory} • {r.city} (State {r.stateCode}) • {r.phone}</p>
                          <p className="text-xs font-medium text-slate-700">
                            Due: {formatINR(r.outstandingBalance)} / Limit: {formatINR(r.creditLimit)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <a
                            href={`tel:+${waPhone}`}
                            className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200"
                            title="Call Retailer"
                          >
                            <Phone className="h-3.5 w-3.5" />
                          </a>
                          <a
                            href={`https://wa.me/${waPhone}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                            title="WhatsApp Retailer"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                          {hasPermission(user, 'manage_retailers') && (
                            <button
                              onClick={() => { setEditingRetailer(r); setCrudModal('retailer'); }}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                              title="Edit Retailer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Product Catalog Master */}
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Product SKU Master ({products.length})</h2>
                {hasPermission(user, 'manage_products') && (
                  <button
                    onClick={() => { setEditingProduct(null); setCrudModal('product'); }}
                    className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add SKU
                  </button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {products.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{p.name}</p>
                      <p className="text-slate-500">
                        {p.skuCode} • HSN {p.hsnCode} • {p.gstRate}% GST • Sell: {formatINR(p.sellingPrice)}
                      </p>
                    </div>
                    {hasPermission(user, 'manage_products') && (
                      <button
                        onClick={() => { setEditingProduct(p); setCrudModal('product'); }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        title="Edit SKU"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'help' && (
          <HelpCenterPanel
            initialArticleId={activeHelpId}
            onGoToTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'audit' && (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Immutable Audit Trail ({auditLogs.length})</h2>
            {!hasPermission(user, 'view_audit_logs') ? (
              <p className="text-sm text-rose-600">Access Denied: Only Distributor Owners &amp; Accountants can view audit logs.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="font-semibold text-slate-800">{log.action}</span>
                    <span className="text-xs text-slate-400">{new Date(log.createdAt).toLocaleString('en-IN')}</span>
                  </div>
                  <p className="text-slate-600">{log.summary}</p>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-slate-200 bg-white py-2 md:hidden print:hidden">
        {([
          ['dashboard', 'Home', LayoutDashboard],
          ['billing', 'GST Bill', FileText],
          ['sfa', 'SFA', MapPin],
          ['delivery', 'POD', Truck],
          ['inventory', 'Stock', Package]
        ] as const).map(([id, label, Icon]) => (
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

      {/* Global Search & Go-To Command Palette (Available on ALL screens) */}
      <GlobalSearchModal
        isOpen={showGlobalSearch}
        onClose={() => setShowGlobalSearch(false)}
        data={{
          retailers,
          products,
          invoices,
          purchaseOrders
        }}
        onNavigate={(tab, helpId) => {
          setActiveTab(tab);
          if (helpId) setActiveHelpId(helpId);
        }}
      />

      {/* Master CRUD Modal */}
      {crudModal && (
        <MasterCrudModals
          type={crudModal}
          editingRetailer={editingRetailer}
          editingProduct={editingProduct}
          editingBranch={editingBranch}
          principals={DEMO_PRINCIPALS}
          branches={branches}
          products={products}
          onClose={() => {
            setCrudModal(null);
            setEditingRetailer(null);
            setEditingProduct(null);
            setEditingBranch(null);
          }}
          onSaveRetailer={handleSaveRetailer}
          onSaveProduct={handleSaveProduct}
          onSaveBranch={handleSaveBranch}
          onSavePO={handleSavePO}
        />
      )}

      {showScanner && (
        <BarcodeScannerModal
          onDetected={(code) => setSearchQuery(code)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
