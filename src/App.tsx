import React, { useState } from 'react';
import {
  LayoutDashboard, Building2, Package, ShieldCheck, LogOut,
  ScanBarcode, AlertTriangle, Plus, ArrowRightLeft
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { UserRole, InventoryBatch, AuditLog } from './types/domain';
import {
  DEMO_BRANCHES, DEMO_PRINCIPALS, DEMO_RETAILERS,
  DEMO_PRODUCTS, DEMO_BATCHES, DEMO_AUDIT_LOGS
} from './data/demoData';
import { formatINR, getIndianFinancialYear } from './lib/indianFormat';
import { allocateStockFEFO, getNearExpiryBatches, getReorderSuggestions } from './lib/fefoEngine';
import { hasPermission } from './lib/rbac';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';

type Tab = 'dashboard' | 'masters' | 'inventory' | 'audit';

export default function App() {
  const { user, loginDemo, switchDemoRole, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [batches, setBatches] = useState<InventoryBatch[]>(DEMO_BATCHES);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(DEMO_AUDIT_LOGS);
  const [showScanner, setShowScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fefoQty, setFefoQty] = useState(50);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
          <div className="mb-6">
            <span className="inline-block rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700">
              Phase 1 • Indian DMS
            </span>
            <h1 className="mt-3 text-2xl font-bold text-slate-900">DistributionFlow-ERP</h1>
            <p className="mt-1 text-sm text-slate-500">
              Multi-tenant Distribution Management System with FEFO Inventory &amp; 8-Role RBAC.
            </p>
          </div>
          <button
            onClick={() => loginDemo('distributor_owner')}
            className="w-full rounded-xl bg-indigo-600 py-3.5 font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            Enter Distributor Workspace (Demo Mode)
          </button>
          <p className="mt-4 text-center text-xs text-slate-400">
            Configure Firebase Secrets in GitHub to enable live cloud sync.
          </p>
        </div>
      </div>
    );
  }

  const nearExpiry = getNearExpiryBatches(batches, 60);
  const reorderList = getReorderSuggestions(DEMO_PRODUCTS, batches);
  const fefoPreview = allocateStockFEFO(batches, 'sku-01', 'br-blr-01', fefoQty);

  const handleStockAdjustment = (batchId: string, delta: number, reason: string) => {
    setBatches((prev) =>
      prev.map((b) => (b.id === batchId ? { ...b, qtyAvailable: Math.max(0, b.qtyAvailable + delta) } : b))
    );
    setAuditLogs((prev) => [
      {
        id: `aud-${Date.now()}`,
        actorUid: user.uid,
        actorName: user.displayName,
        actorRole: user.role,
        action: delta >= 0 ? 'STOCK_IN' : 'STOCK_ADJUST_OUT',
        entityType: 'inventory_batch',
        entityId: batchId,
        summary: `${reason} (${delta > 0 ? '+' : ''}${delta} units)`,
        createdAt: new Date().toISOString()
      },
      ...prev
    ]);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">DistributionFlow-ERP</h1>
            <p className="text-xs text-slate-500">
              Sharma Distributors (BLR) • {getIndianFinancialYear()}
            </p>
          </div>
          <div className="flex items-center gap-2">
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

      {/* Main Content */}
      <main className="mx-auto max-w-6xl p-4">
        {/* Desktop Navigation */}
        <div className="mb-6 hidden gap-2 md:flex">
          {([
            ['dashboard', 'Dashboard', LayoutDashboard],
            ['masters', 'Masters (Branches / Retailers)', Building2],
            ['inventory', 'Products & FEFO Inventory', Package],
            ['audit', 'Audit Trail', ShieldCheck]
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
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
                <p className="text-xs text-slate-500">Active SKUs</p>
                <p className="mt-1 text-2xl font-bold">{DEMO_PRODUCTS.length}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <p className="text-xs text-slate-500">Active Retailers</p>
                <p className="mt-1 text-2xl font-bold">{DEMO_RETAILERS.length}</p>
              </div>
              <div className="rounded-2xl bg-amber-50 p-4 shadow-sm">
                <p className="text-xs text-amber-700">Near-Expiry Batches (60d)</p>
                <p className="mt-1 text-2xl font-bold text-amber-800">{nearExpiry.length}</p>
              </div>
              <div className="rounded-2xl bg-rose-50 p-4 shadow-sm">
                <p className="text-xs text-rose-700">Reorder Alerts</p>
                <p className="mt-1 text-2xl font-bold text-rose-800">{reorderList.length}</p>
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

        {activeTab === 'masters' && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 font-semibold text-slate-900">Branches &amp; Warehouses</h2>
              <div className="space-y-3">
                {DEMO_BRANCHES.map((b) => (
                  <div key={b.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex justify-between">
                      <span className="font-medium">{b.name}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono">{b.code}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{b.city} • State Code {b.stateCode} {b.gstin ? `• GSTIN: ${b.gstin}` : ''}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 font-semibold text-slate-900">Retailers &amp; Credit Exposure</h2>
              <div className="space-y-3">
                {DEMO_RETAILERS.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex justify-between">
                      <span className="font-medium">{r.name}</span>
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">{r.segment}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{r.territory} • {r.phone}</p>
                    <p className="mt-1 text-xs font-medium text-slate-700">
                      Outstanding: {formatINR(r.outstandingBalance)} / Limit: {formatINR(r.creditLimit)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-6">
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

            <div className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="mb-3 font-semibold text-slate-900">Batch &amp; Expiry Ledger (FEFO Ready)</h2>
              <div className="space-y-3">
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
                          <p className="text-xs text-slate-500">
                            Batch: <span className="font-mono">{b.batchNumber}</span> • Exp: {b.expiryDate} • HSN: {sku?.hsnCode} ({sku?.gstRate}% GST)
                          </p>
                          <p className="text-xs text-slate-600">
                            MRP: {formatINR(b.mrp)} • Sell: {formatINR(b.sellingPrice)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">
                            {b.qtyAvailable} {sku?.uom}
                          </span>
                          {hasPermission(user, 'adjust_stock') && (
                            <>
                              <button
                                onClick={() => handleStockAdjustment(b.id, 10, 'Manual Stock Receipt')}
                                className="rounded-lg bg-indigo-50 p-2 text-indigo-700 hover:bg-indigo-100"
                                title="Add +10"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleStockAdjustment(b.id, -5, 'Damage / Sample Write-off')}
                                className="rounded-lg bg-rose-50 p-2 text-rose-700 hover:bg-rose-100"
                                title="Deduct -5"
                              >
                                <ArrowRightLeft className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="rounded-2xl bg-indigo-50/70 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-indigo-950">FEFO Allocation Preview (FreshGlow Soap)</h3>
                  <p className="text-xs text-indigo-700">Automatically picks earliest non-expired batch first</p>
                </div>
                <input
                  type="number"
                  min={1}
                  value={fefoQty}
                  onChange={(e) => setFefoQty(Number(e.target.value))}
                  className="w-24 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm font-semibold"
                />
              </div>
              <div className="mt-3 space-y-1 text-xs text-indigo-900">
                {fefoPreview.allocations.map((a) => (
                  <div key={a.batchId}>
                    • Batch <strong>{a.batchNumber}</strong> (Exp {a.expiryDate}): Allocate <strong>{a.allocatedQty}</strong> units
                  </div>
                ))}
                {!fefoPreview.fulfilled && (
                  <div className="font-semibold text-rose-700">Shortfall: {fefoPreview.shortfallQty} units</div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="mb-3 font-semibold text-slate-900">Immutable Audit Trail</h2>
            {!hasPermission(user, 'view_audit_logs') ? (
              <p className="text-sm text-rose-600">Access Denied: Only Distributor Owners &amp; Accountants can view audit logs.</p>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div key={log.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-800">{log.action}</span>
                      <span className="text-xs text-slate-400">{new Date(log.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="text-slate-600">{log.summary}</p>
                    <p className="mt-1 text-xs text-slate-400">By {log.actorName} ({log.actorRole})</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-slate-200 bg-white py-2 md:hidden">
        {([
          ['dashboard', 'Home', LayoutDashboard],
          ['masters', 'Masters', Building2],
          ['inventory', 'Stock', Package],
          ['audit', 'Audit', ShieldCheck]
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center gap-1 px-3 py-1 text-xs ${
              activeTab === id ? 'font-semibold text-indigo-600' : 'text-slate-500'
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>

      {showScanner && (
        <BarcodeScannerModal
          onDetected={(code) => setSearchQuery(code)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
