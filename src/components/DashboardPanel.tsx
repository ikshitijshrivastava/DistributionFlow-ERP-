import React from 'react';
import { Sparkles, Package, MapPin, ClipboardCheck, ArrowRight } from 'lucide-react';
import {
  CreditNote,
  FieldVisit,
  GSTInvoice,
  InventoryBatch,
  ProductSKU,
  PurchaseOrder,
  Retailer,
  SalesTarget,
  UserProfile
} from '../types/domain';
import { AgeingBuckets } from '../lib/orderToCashEngine';
import { Gstr3bSummary } from '../lib/phase11Engine';
import { ReorderSuggestion } from '../lib/fefoEngine';
import { AppTabId } from '../lib/helpIndex';
import { formatINR } from '../lib/indianFormat';
import { VisualChartsWidget } from './VisualChartsWidget';

interface Props {
  user: UserProfile;
  demoMode: boolean;
  retailers: Retailer[];
  products: ProductSKU[];
  batches: InventoryBatch[];
  purchaseOrders: PurchaseOrder[];
  invoices: GSTInvoice[];
  creditNotes: CreditNote[];
  visits: FieldVisit[];
  targets: SalesTarget[];
  nearExpiry: InventoryBatch[];
  reorderList: ReorderSuggestion[];
  ageing: AgeingBuckets;
  gstr3b: Gstr3bSummary;
  totalBilled: number;
  totalCollected: number;
  onGoToTab: (tab: AppTabId) => void;
  onLoadSampleData: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const DashboardPanel: React.FC<Props> = ({
  user,
  demoMode,
  retailers,
  products,
  batches,
  purchaseOrders,
  invoices,
  creditNotes,
  visits,
  targets,
  nearExpiry,
  reorderList,
  ageing,
  gstr3b,
  totalBilled,
  totalCollected,
  onGoToTab,
  onLoadSampleData,
  onNotify
}) => {
  const canViewFinanceOverview =
    user.role === 'distributor_owner' ||
    user.role === 'accountant' ||
    user.role === 'sales_manager';

  // ===== WAREHOUSE MANAGER DASHBOARD (Operational Inventory Only — No Company Receivables/GSTR-3B) =====
  if (user.role === 'warehouse_manager') {
    const openPos = purchaseOrders.filter((p) => p.status !== 'RECEIVED').length;
    const totalUnits = batches.reduce((s, b) => s + b.qtyAvailable, 0);

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Active Stock Units</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{totalUnits}</p>
            <p className="text-[11px] text-slate-500">{batches.length} FEFO Batch(es)</p>
          </div>
          <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
            <p className="text-xs text-indigo-700">Pending GRNs (Open POs)</p>
            <p className="mt-1 text-xl font-bold text-indigo-900">{openPos}</p>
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

        <div className="flex flex-wrap gap-2">
          <button onClick={() => onGoToTab('procurement')} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white">
            <Package className="h-4 w-4" /> Receive GRN <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => onGoToTab('inventory')} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white">
            Open FEFO Stock
          </button>
          <button onClick={() => onGoToTab('stockAudit')} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700">
            Physical Stock Audit
          </button>
        </div>

        {reorderList.length > 0 && (
          <div className="rounded-2xl border border-rose-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-rose-700">Auto-Reorder Stock Alerts</h2>
            <div className="space-y-2">
              {reorderList.map((r) => (
                <div key={r.sku.id} className="flex items-center justify-between rounded-xl bg-rose-50/60 px-3 py-2 text-xs">
                  <span className="font-medium text-slate-800">{r.sku.name} ({r.sku.skuCode})</span>
                  <span className="text-rose-700">
                    Stock: <strong>{r.currentStock}</strong> / Min: {r.reorderLevel} → Order <strong>{r.suggestedOrderQty}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== FIELD SALES REP DASHBOARD (Territory & Beat Progress Only — No Company P&L / GSTR-3B) =====
  if (user.role === 'sales_rep') {
    const myRetailers =
      user.territoryIds.length > 0
        ? retailers.filter((r) => user.territoryIds.includes(r.territory))
        : retailers;
    const myVisits =
      user.territoryIds.length > 0
        ? visits.filter((v) => user.territoryIds.includes(v.territory))
        : visits;
    const completedVisits = myVisits.filter((v) => v.status === 'CHECKED_IN' || v.status === 'ORDER_BOOKED').length;

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">My Territory Outlets</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{myRetailers.length}</p>
            <p className="text-[11px] text-slate-500">{user.territoryIds.join(', ') || 'Assigned Beats'}</p>
          </div>
          <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
            <p className="text-xs text-indigo-700">Today&apos;s Beat Progress</p>
            <p className="mt-1 text-xl font-bold text-indigo-900">{completedVisits} / {myVisits.length}</p>
            <p className="text-[11px] text-indigo-700">Visited outlets</p>
          </div>
          <div className="rounded-2xl bg-emerald-50 p-4 shadow-sm">
            <p className="text-xs text-emerald-700">Active Monthly Targets</p>
            <p className="mt-1 text-xl font-bold text-emerald-900">{targets.length}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={() => onGoToTab('sfa')} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white">
            <MapPin className="h-4 w-4" /> Start Today&apos;s Beat (SFA)
          </button>
          <button onClick={() => onGoToTab('orders')} className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white">
            <ClipboardCheck className="h-4 w-4" /> Book B2B Order
          </button>
          <button onClick={() => onGoToTab('collections')} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700">
            Submit Field Collection
          </button>
        </div>
      </div>
    );
  }

  // ===== EXECUTIVE MANAGEMENT DASHBOARD (Owner / Accountant / Sales Manager) =====
  return (
    <div className="space-y-6">
      {/* Clean New-Account Onboarding Banner (Load Sample Starter Data strictly locked to Distributor Owner) */}
      {!demoMode && user.role === 'distributor_owner' && retailers.length === 0 && products.length === 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-indigo-800 font-bold text-sm">
            <Sparkles className="h-5 w-5 text-indigo-600" />
            Welcome to Your Clean Production Workspace!
          </div>
          <p className="text-xs text-slate-600">
            No fake demo records were mixed into your books. Configure your <strong>Company &amp; GST Settings</strong>, add your real Retailers &amp; SKUs in <strong>Masters</strong>, or load optional starter sample data to test drive.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onGoToTab('settings')}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              1. Set Company GSTIN &amp; UPI
            </button>
            <button
              onClick={() => onGoToTab('masters')}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              2. Add Retailers &amp; Products
            </button>
            <button
              onClick={() =>
                void onLoadSampleData().then(() =>
                  onNotify('Loaded optional sample starter data into your workspace.')
                )
              }
              className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              Load Sample Starter Data
            </button>
          </div>
        </div>
      )}

      {canViewFinanceOverview && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">Total Receivables</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(ageing.totalOutstanding)}</p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">GST Invoices / CNs</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{invoices.length} / {creditNotes.length}</p>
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

          <VisualChartsWidget
            ageing={ageing}
            gstr3b={gstr3b}
            totalBilled={totalBilled}
            totalCollected={totalCollected}
          />
        </>
      )}

      {reorderList.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-rose-700">Auto-Reorder Stock Alerts</h2>
          <div className="space-y-2">
            {reorderList.map((r) => (
              <div key={r.sku.id} className="flex items-center justify-between rounded-xl bg-rose-50/60 px-3 py-2 text-xs">
                <span className="font-medium text-slate-800">{r.sku.name} ({r.sku.skuCode})</span>
                <span className="text-rose-700">
                  Stock: <strong>{r.currentStock}</strong> / Min: {r.reorderLevel} → Order <strong>{r.suggestedOrderQty}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
