import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Building2, Package, ShieldCheck, LogOut,
  ScanBarcode, AlertTriangle, Plus, ArrowRightLeft,
  FileText, ShoppingCart, IndianRupee, CheckCircle2, Printer, MapPin, Truck, Building, BarChart3, Database, Crown, Search, HelpCircle
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  UserRole, InventoryBatch, AuditLog, Retailer,
  PurchaseOrder, GSTInvoice, PaymentMode, PaymentReceipt, FieldVisit, DeliveryAssignment, PrincipalClaim, TenantOrganisation, AppLanguage
} from './types/domain';
import {
  DEMO_BRANCHES, DEMO_PRINCIPALS, DEMO_RETAILERS,
  DEMO_PRODUCTS, DEMO_BATCHES, DEMO_AUDIT_LOGS,
  DEMO_SCHEMES, DEMO_PURCHASE_ORDERS, DEMO_INVOICES, DEMO_PAYMENTS, DEMO_VISITS, DEMO_TARGETS, DEMO_DELIVERIES, DEMO_DISTRIBUTOR_SNAPSHOTS, DEMO_PRINCIPAL_CLAIMS, DEMO_ORGANISATIONS
} from './data/demoData';
import { formatINR, getIndianFinancialYear } from './lib/indianFormat';
import { allocateStockFEFO, getNearExpiryBatches, getReorderSuggestions } from './lib/fefoEngine';
import { calculateGSTInvoice } from './lib/gstEngine';
import { checkRetailerCreditLimit, calculateAgeingBuckets, applyPaymentToInvoices } from './lib/orderToCashEngine';
import { hasPermission } from './lib/rbac';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { LoginScreen } from './components/LoginScreen';
import { SfaDeliveryPanel } from './components/SfaDeliveryPanel';
import { PrincipalBiPanel } from './components/PrincipalBiPanel';
import { ErpIntegrationPanel } from './components/ErpIntegrationPanel';
import { SaasSuperAdminPanel } from './components/SaasSuperAdminPanel';
import { t } from './lib/i18n';
import { AppTabId } from './lib/helpIndex';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HelpCenterPanel } from './components/HelpCenterPanel';

type Tab = AppTabId;

export default function App() {
  const { user, loading, switchDemoRole, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [retailers, setRetailers] = useState<Retailer[]>(DEMO_RETAILERS);
  const [batches, setBatches] = useState<InventoryBatch[]>(DEMO_BATCHES);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(DEMO_PURCHASE_ORDERS);
  const [invoices, setInvoices] = useState<GSTInvoice[]>(DEMO_INVOICES);
  const [payments, setPayments] = useState<PaymentReceipt[]>(DEMO_PAYMENTS);
  const [visits, setVisits] = useState<FieldVisit[]>(DEMO_VISITS);
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>(DEMO_DELIVERIES);
  const [claims, setClaims] = useState<PrincipalClaim[]>(DEMO_PRINCIPAL_CLAIMS);
  const [organisations, setOrganisations] = useState<TenantOrganisation[]>(DEMO_ORGANISATIONS);
  const [lang, setLang] = useState<AppLanguage>('en');
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(DEMO_AUDIT_LOGS);
  const [showScanner, setShowScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Phase 2 Billing Form State
  const [selectedRetailerId, setSelectedRetailerId] = useState<string>(DEMO_RETAILERS[0].id);
  const [selectedSkuId, setSelectedSkuId] = useState<string>(DEMO_PRODUCTS[0].id);
  const [orderQty, setOrderQty] = useState<number>(12);

  // Phase 2 Collections Form State
  const [payRetailerId, setPayRetailerId] = useState<string>(DEMO_RETAILERS[0].id);
  const [payAmount, setPayAmount] = useState<number>(5000);
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState<string>('UPI-434299102');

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
    setAuditLogs((prev) => [
      {
        id: `aud-${Date.now()}`,
        actorUid: user.uid,
        actorName: user.displayName,
        actorRole: user.role,
        action,
        entityType,
        entityId,
        summary,
        createdAt: new Date().toISOString()
      },
      ...prev
    ]);
  };

  const nearExpiry = getNearExpiryBatches(batches, 60);
  const reorderList = getReorderSuggestions(DEMO_PRODUCTS, batches);
  const ageing = calculateAgeingBuckets(invoices);

  // Live GST Preview for selected retailer & SKU
  const selectedRetailer = retailers.find((r) => r.id === selectedRetailerId) ?? retailers[0];
  const selectedSku = DEMO_PRODUCTS.find((p) => p.id === selectedSkuId) ?? DEMO_PRODUCTS[0];
  const sellerBranch = DEMO_BRANCHES[0]; // Karnataka (29)
  const gstPreview = calculateGSTInvoice(
    [{ sku: selectedSku, qty: Math.max(1, orderQty) }],
    sellerBranch.stateCode,
    selectedRetailer.stateCode,
    DEMO_SCHEMES
  );
  const creditCheck = checkRetailerCreditLimit(selectedRetailer, gstPreview.grandTotal);

  const handleGenerateInvoice = () => {
    const totalNeeded = gstPreview.lines[0].qty + gstPreview.lines[0].freeQty;
    const fefo = allocateStockFEFO(batches, selectedSku.id, sellerBranch.id, totalNeeded);
    if (!fefo.fulfilled) {
      setStatusBanner(`Insufficient non-expired stock! Shortfall: ${fefo.shortfallQty} ${selectedSku.uom}. Receive a GRN first.`);
      return;
    }

    // Deduct FEFO batches
    const deductMap = new Map(fefo.allocations.map((a) => [a.batchId, a.allocatedQty]));
    setBatches((prev) =>
      prev.map((b) =>
        deductMap.has(b.id) ? { ...b, qtyAvailable: b.qtyAvailable - (deductMap.get(b.id) ?? 0) } : b
      )
    );

    const invNum = `INV/26-27/${String(invoices.length + 1).padStart(3, '0')}`;
    const today = new Date().toISOString().slice(0, 10);
    const newInv: GSTInvoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: invNum,
      salesOrderId: `so-${Date.now()}`,
      retailerId: selectedRetailer.id,
      retailerName: selectedRetailer.name,
      retailerGstin: selectedRetailer.gstin,
      sellerStateCode: sellerBranch.stateCode,
      buyerStateCode: selectedRetailer.stateCode,
      supplyType: gstPreview.supplyType,
      invoiceDate: today,
      dueDate: today,
      lines: gstPreview.lines,
      totalTaxableValue: gstPreview.totalTaxableValue,
      totalCgst: gstPreview.totalCgst,
      totalSgst: gstPreview.totalSgst,
      totalIgst: gstPreview.totalIgst,
      totalCess: gstPreview.totalCess,
      roundOff: gstPreview.roundOff,
      grandTotal: gstPreview.grandTotal,
      amountPaid: 0,
      balanceDue: gstPreview.grandTotal,
      status: 'UNPAID'
    };

    setInvoices((prev) => [newInv, ...prev]);
    setRetailers((prev) =>
      prev.map((r) =>
        r.id === selectedRetailer.id
          ? { ...r, outstandingBalance: r.outstandingBalance + newInv.grandTotal }
          : r
      )
    );
    pushAudit('GST_INVOICE_CREATED', 'invoice', newInv.id, `Generated ${invNum} for ${selectedRetailer.name} (${formatINR(newInv.grandTotal)}, ${newInv.supplyType})`);
    setStatusBanner(`Invoice ${invNum} generated for ${formatINR(newInv.grandTotal)} & FEFO stock deducted.`);
  };

  const handleReceiveGRN = (po: PurchaseOrder) => {
    if (po.status === 'RECEIVED') return;
    const newBatches: InventoryBatch[] = po.lines.map((line, idx) => {
      const sku = DEMO_PRODUCTS.find((p) => p.id === line.skuId)!;
      return {
        id: `bat-grn-${Date.now()}-${idx}`,
        skuId: line.skuId,
        warehouseId: po.warehouseId,
        batchNumber: `GRN${String(Date.now()).slice(-5)}`,
        mfgDate: new Date().toISOString().slice(0, 10),
        expiryDate: '2027-12-31',
        qtyAvailable: line.qtyOrdered,
        mrp: sku.mrp,
        purchasePrice: line.purchasePrice,
        sellingPrice: sku.sellingPrice
      };
    });

    setBatches((prev) => [...newBatches, ...prev]);
    setPurchaseOrders((prev) => prev.map((p) => (p.id === po.id ? { ...p, status: 'RECEIVED' } : p)));
    pushAudit('GRN_RECEIVED', 'purchase_order', po.id, `Received GRN for ${po.poNumber} into ${po.warehouseId}`);
    setStatusBanner(`GRN received for ${po.poNumber}. New stock batches added to inventory.`);
  };

  const handleRecordPayment = () => {
    if (payAmount <= 0) return;
    const { updatedInvoices } = applyPaymentToInvoices(invoices, payRetailerId, payAmount);
    setInvoices(updatedInvoices);
    setRetailers((prev) =>
      prev.map((r) =>
        r.id === payRetailerId
          ? { ...r, outstandingBalance: Math.max(0, r.outstandingBalance - payAmount) }
          : r
      )
    );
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
    pushAudit('PAYMENT_COLLECTED', 'payment', receipt.id, `Collected ${formatINR(payAmount)} via ${payMode} (${payRef})`);
    setStatusBanner(`Payment ${receipt.receiptNumber} of ${formatINR(payAmount)} reconciled against oldest open invoices.`);
  };

  const handleStockAdjustment = (batchId: string, delta: number, reason: string) => {
    setBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, qtyAvailable: Math.max(0, b.qtyAvailable + delta) } : b))
    );
    pushAudit(delta >= 0 ? 'STOCK_IN' : 'STOCK_ADJUST_OUT', 'inventory_batch', batchId, `${reason} (${delta > 0 ? '+' : ''}${delta} units)`);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">DistributionFlow-ERP</h1>
            <p className="text-xs text-slate-500">
              Sharma Distributors (BLR • State 29) • {getIndianFinancialYear()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowGlobalSearch(true)}
              className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              title="Global Search & Go-To (Ctrl+K or Alt+G)"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search / Go-To</span>
              <span className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-indigo-500 sm:inline">Alt+G</span>
            </button>
            <button
              onClick={() => setActiveTab('help')}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              title="Indexed Help Center"
              aria-label="Help Center"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => setLang(e.target.value as AppLanguage)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="en">EN</option>
              <option value="hi">हिन्दी</option>
            </select>
            <select
              aria-label="Switch Role"
              value={user.role}
              onChange={(e) => switchDemoRole(e.target.value as UserRole)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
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
            <button onClick={logout} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Logout">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4">
        {statusBanner && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900 print:hidden">
            <span>{statusBanner}</span>
            <button onClick={() => setStatusBanner(null)} className="font-semibold text-indigo-700">Dismiss</button>
          </div>
        )}

        <div className="mb-6 hidden flex-wrap gap-2 md:flex print:hidden">
          {([
            ['dashboard', 'Dashboard', LayoutDashboard],
            ['principal', 'Principal Portal', Building],
            ['analytics', 'BI & Reports', BarChart3],
            ['erp', t(lang, 'erp'), Database],
            ['saas', t(lang, 'saas'), Crown],
            ['sfa', 'Field Sales (SFA)', MapPin],
            ['delivery', 'Delivery & POD', Truck],
            ['billing', 'GST Billing & Schemes', FileText],
            ['procurement', 'Purchase & GRN', ShoppingCart],
            ['collections', 'Collections & Ageing', IndianRupee],
            ['inventory', 'FEFO Stock', Package],
            ['masters', 'Masters', Building2],
            ['audit', t(lang, 'audit'), ShieldCheck],
            ['help', t(lang, 'help'), HelpCircle]
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                activeTab === id ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" />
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
                      <span className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white">
                        Order +{r.suggestedOrderQty} {r.sku.uom}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {(activeTab === 'principal' || activeTab === 'analytics') && (
          <PrincipalBiPanel
            mode={activeTab}
            user={user}
            principals={DEMO_PRINCIPALS}
            snapshots={DEMO_DISTRIBUTOR_SNAPSHOTS}
            claims={claims}
            setClaims={setClaims}
            products={DEMO_PRODUCTS}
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
              retailers,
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
            products={DEMO_PRODUCTS}
            onAudit={pushAudit}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {(activeTab === 'sfa' || activeTab === 'delivery') && (
          <SfaDeliveryPanel
            mode={activeTab}
            user={user}
            retailers={retailers}
            products={DEMO_PRODUCTS}
            visits={visits}
            setVisits={setVisits}
            targets={DEMO_TARGETS}
            deliveries={deliveries}
            setDeliveries={setDeliveries}
            onAudit={pushAudit}
            onNotify={(msg) => setStatusBanner(msg)}
          />
        )}

        {activeTab === 'billing' && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
              <h2 className="font-semibold text-slate-900">Create GST Tax Invoice (Auto-Scheme + FEFO)</h2>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Retailer / Buyer</label>
                <select
                  value={selectedRetailerId}
                  onChange={(e) => setSelectedRetailerId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} (State {r.stateCode} • {r.stateCode === '29' ? 'Intra-State CGST+SGST' : 'Inter-State IGST'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Product SKU</label>
                  <select
                    value={selectedSkuId}
                    onChange={(e) => setSelectedSkuId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  >
                    {DEMO_PRODUCTS.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.gstRate}% GST)</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={orderQty}
                    onChange={(e) => setOrderQty(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-4 text-xs space-y-1.5">
                <div className="flex justify-between"><span>Supply Type:</span><strong>{gstPreview.supplyType}</strong></div>
                <div className="flex justify-between"><span>Auto Scheme Applied:</span><strong>{gstPreview.lines[0].discountPercent}% Off / +{gstPreview.lines[0].freeQty} Free</strong></div>
                <div className="flex justify-between"><span>Taxable Value:</span><span>{formatINR(gstPreview.totalTaxableValue)}</span></div>
                {gstPreview.supplyType === 'INTRA_STATE' ? (
                  <>
                    <div className="flex justify-between"><span>CGST ({selectedSku.gstRate / 2}%):</span><span>{formatINR(gstPreview.totalCgst)}</span></div>
                    <div className="flex justify-between"><span>SGST ({selectedSku.gstRate / 2}%):</span><span>{formatINR(gstPreview.totalSgst)}</span></div>
                  </>
                ) : (
                  <div className="flex justify-between"><span>IGST ({selectedSku.gstRate}%):</span><span>{formatINR(gstPreview.totalIgst)}</span></div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                  <span>Grand Total (Rounded):</span><span>{formatINR(gstPreview.grandTotal)}</span>
                </div>
              </div>

              {!creditCheck.allowed && (
                <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  Credit Limit Warning: Exceeds limit by {formatINR(creditCheck.excessAmount)}
                </div>
              )}

              {hasPermission(user, 'generate_gst_invoice') ? (
                <button
                  onClick={handleGenerateInvoice}
                  className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Generate GST Invoice &amp; Deduct FEFO Stock
                </button>
              ) : (
                <p className="text-xs text-rose-600">Current role ({user.role}) cannot finalize GST invoices.</p>
              )}
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Recent GST Invoices</h2>
                <button onClick={() => window.print()} className="flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 print:hidden">
                  <Printer className="h-3.5 w-3.5" /> Print / Save PDF
                </button>
              </div>
              {invoices.map((inv) => (
                <div key={inv.id} className="rounded-xl border border-slate-100 p-3 text-xs space-y-1">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{inv.invoiceNumber} • {inv.retailerName}</span>
                    <span>{formatINR(inv.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>{inv.invoiceDate} • {inv.supplyType}</span>
                    <span className={inv.status === 'PAID' ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                      {inv.status} (Due: {formatINR(inv.balanceDue)})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'procurement' && (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-slate-900">Purchase Orders &amp; Goods Receipt (GRN)</h2>
            {purchaseOrders.map((po) => {
              const principal = DEMO_PRINCIPALS.find((p) => p.id === po.principalId);
              return (
                <div key={po.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4">
                  <div>
                    <p className="font-semibold text-slate-900">{po.poNumber} — {principal?.name}</p>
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
                className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white"
              >
                <ScanBarcode className="h-4 w-4" /> Scan Barcode
              </button>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-900">Batch &amp; Expiry Ledger (FEFO Ready)</h2>
              {batches
                .filter((b) => {
                  const sku = DEMO_PRODUCTS.find((p) => p.id === b.skuId);
                  if (!searchQuery.trim()) return true;
                  const q = searchQuery.toLowerCase();
                  return sku?.name.toLowerCase().includes(q) || sku?.barcode.includes(q) || b.batchNumber.toLowerCase().includes(q);
                })
                .map((b) => {
                  const sku = DEMO_PRODUCTS.find((p) => p.id === b.skuId);
                  return (
                    <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                      <div>
                        <p className="font-medium text-slate-900">{sku?.name}</p>
                        <p className="text-xs text-slate-500">Batch: <span className="font-mono">{b.batchNumber}</span> • Exp: {b.expiryDate} • HSN: {sku?.hsnCode}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">{b.qtyAvailable} {sku?.uom}</span>
                        {hasPermission(user, 'adjust_stock') && (
                          <>
                            <button onClick={() => handleStockAdjustment(b.id, 10, 'Manual Receipt')} className="rounded-lg bg-indigo-50 p-2 text-indigo-700"><Plus className="h-4 w-4" /></button>
                            <button onClick={() => handleStockAdjustment(b.id, -5, 'Damage Write-off')} className="rounded-lg bg-rose-50 p-2 text-rose-700"><ArrowRightLeft className="h-4 w-4" /></button>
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
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-900">Branches &amp; Warehouses</h2>
              {DEMO_BRANCHES.map((b) => (
                <div key={b.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                  <p className="font-medium">{b.name} ({b.code})</p>
                  <p className="text-xs text-slate-500">{b.city} • State {b.stateCode}</p>
                </div>
              ))}
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-900">Retailers &amp; Credit Exposure</h2>
              {retailers.map((r) => (
                <div key={r.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-xs text-slate-500">Outstanding: {formatINR(r.outstandingBalance)} / Limit: {formatINR(r.creditLimit)}</p>
                </div>
              ))}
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
            <h2 className="font-semibold text-slate-900">Immutable Audit Trail</h2>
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

      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-slate-200 bg-white py-2 md:hidden print:hidden">
        {([
          ['dashboard', 'Home', LayoutDashboard],
          ['billing', 'GST Bill', FileText],
          ['sfa', 'SFA', MapPin],
          ['delivery', 'Deliver', Truck],
          ['collections', 'Collect', IndianRupee],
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

      <GlobalSearchModal
        isOpen={showGlobalSearch}
        onClose={() => setShowGlobalSearch(false)}
        data={{
          retailers,
          products: DEMO_PRODUCTS,
          invoices,
          purchaseOrders
        }}
        onNavigate={(tab, helpId) => {
          setActiveTab(tab);
          if (helpId) setActiveHelpId(helpId);
        }}
      />

      {showScanner && (
        <BarcodeScannerModal
          onDetected={(code) => setSearchQuery(code)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
