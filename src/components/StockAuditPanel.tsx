import React, { useState } from 'react';
import { ClipboardCheck, CheckCircle2, AlertTriangle, Package, Clock, XCircle } from 'lucide-react';
import {
  BranchWarehouse,
  InventoryBatch,
  ProductSKU,
  StockAdjustmentRequest,
  StockMovement,
  UserProfile
} from '../types/domain';
import {
  applyStockAuditAdjustments,
  computeStockAuditVariances,
  computeWarehouseValuation
} from '../lib/phase12Engine';
import { formatINR } from '../lib/indianFormat';
import { hasPermission } from '../lib/rbac';

interface Props {
  user: UserProfile;
  branches: BranchWarehouse[];
  products: ProductSKU[];
  batches: InventoryBatch[];
  stockAdjustments?: StockAdjustmentRequest[];
  onSubmitAdjustmentRequest?: (req: StockAdjustmentRequest) => void;
  onReviewAdjustmentRequest?: (
    req: StockAdjustmentRequest,
    decision: 'APPROVED' | 'REJECTED',
    updatedBatches?: InventoryBatch[],
    changedBatches?: InventoryBatch[],
    movements?: StockMovement[]
  ) => void;
  onApplyAuditAdjustments: (
    updatedBatches: InventoryBatch[],
    changedBatches: InventoryBatch[],
    movements: StockMovement[],
    netVarianceValueINR: number
  ) => void;
  onNotify: (msg: string) => void;
}

export const StockAuditPanel: React.FC<Props> = ({
  user,
  branches,
  products,
  batches,
  stockAdjustments = [],
  onSubmitAdjustmentRequest,
  onReviewAdjustmentRequest,
  onApplyAuditAdjustments,
  onNotify
}) => {
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number>>({});
  const [auditNote, setAuditNote] = useState<string>('Monthly Physical Cycle Count');

  const canAuditStock = hasPermission(user, 'adjust_stock');
  const canApproveAdjustment = hasPermission(user, 'approve_stock_adjustment');
  const valuation = computeWarehouseValuation(batches, warehouseFilter);
  const visibleBatches = batches.filter(
    (b) => warehouseFilter === 'ALL' || b.warehouseId === warehouseFilter
  );

  const { variances, netVarianceUnits, netVarianceValueINR } = computeStockAuditVariances(
    visibleBatches,
    products,
    physicalCounts
  );

  const handleSubmitOrPost = () => {
    if (variances.length === 0) return;

    // Warehouse Manager (without approval permission) submits a PENDING approval request
    if (!canApproveAdjustment && onSubmitAdjustmentRequest) {
      const req: StockAdjustmentRequest = {
        id: `sadj-${Date.now()}`,
        warehouseId: warehouseFilter,
        requestedByUid: user.uid,
        requestedByName: user.displayName,
        requestedAt: new Date().toISOString(),
        note: auditNote.trim() || 'Physical cycle count variance',
        status: 'PENDING',
        variances,
        netVarianceUnits,
        netVarianceValueINR
      };
      onSubmitAdjustmentRequest(req);
      setPhysicalCounts({});
      onNotify(`Submitted Stock Adjustment Request ${req.id} (${variances.length} batch(es)) for Owner/Accountant approval.`);
      return;
    }

    if (!canAuditStock && !canApproveAdjustment) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Post audited stock adjustment for ${variances.length} batch(es) (Cost impact: ${formatINR(netVarianceValueINR)})?`
      )
    ) {
      return;
    }

    const { updatedBatches, changedBatches, movements } = applyStockAuditAdjustments(
      batches,
      variances,
      user.displayName,
      auditNote.trim() || 'Physical Stock Audit'
    );
    onApplyAuditAdjustments(updatedBatches, changedBatches, movements, netVarianceValueINR);
    setPhysicalCounts({});
    onNotify(
      `Posted physical stock audit for ${variances.length} batch(es). Net variance: ${netVarianceUnits > 0 ? '+' : ''}${netVarianceUnits} units (${formatINR(netVarianceValueINR)}).`
    );
  };

  const handleReviewRequest = (req: StockAdjustmentRequest, decision: 'APPROVED' | 'REJECTED') => {
    if (!canApproveAdjustment || !onReviewAdjustmentRequest) return;
    if (decision === 'APPROVED') {
      const { updatedBatches, changedBatches, movements } = applyStockAuditAdjustments(
        batches,
        req.variances,
        `${user.displayName} (Approved req by ${req.requestedByName})`,
        req.note
      );
      onReviewAdjustmentRequest(req, 'APPROVED', updatedBatches, changedBatches, movements);
      onNotify(`Approved Stock Adjustment ${req.id} and reconciled ${req.variances.length} batch(es).`);
    } else {
      onReviewAdjustmentRequest(req, 'REJECTED');
      onNotify(`Rejected Stock Adjustment Request ${req.id}.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Warehouse Inventory Valuation Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Inventory at Purchase Cost</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(valuation.purchaseCostValue)}</p>
          <p className="text-[11px] text-slate-500">{valuation.activeBatchCount} Active Batch(es)</p>
        </div>
        <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
          <p className="text-xs text-indigo-700">Wholesale Selling Value</p>
          <p className="mt-1 text-xl font-bold text-indigo-900">{formatINR(valuation.wholesaleSellingValue)}</p>
          <p className="text-[11px] text-indigo-700">Total Units: {valuation.totalUnits}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs text-emerald-700">Total Retail MRP Value</p>
          <p className="mt-1 text-xl font-bold text-emerald-900">{formatINR(valuation.mrpValue)}</p>
        </div>
        <div className={`rounded-2xl p-4 shadow-sm ${netVarianceValueINR < 0 ? 'bg-rose-50' : 'bg-slate-100'}`}>
          <p className={`text-xs ${netVarianceValueINR < 0 ? 'text-rose-700' : 'text-slate-600'}`}>
            Pending Count Variance
          </p>
          <p className={`mt-1 text-xl font-bold ${netVarianceValueINR < 0 ? 'text-rose-900' : 'text-slate-900'}`}>
            {formatINR(netVarianceValueINR)}
          </p>
          <p className="text-[11px] text-slate-500">
            {variances.length} Batch(es) ({netVarianceUnits > 0 ? '+' : ''}{netVarianceUnits} units)
          </p>
        </div>
      </div>

      {/* Pending Stock Adjustment Approval Queue */}
      {stockAdjustments.length > 0 && (
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Clock className="h-4 w-4 text-amber-600" /> Approval-Based Stock Corrections ({stockAdjustments.length})
          </h2>
          {stockAdjustments.map((req) => (
            <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5">
              <div>
                <p className="font-semibold text-slate-900">
                  {req.note} — {req.variances.length} batch(es) ({req.netVarianceUnits > 0 ? '+' : ''}{req.netVarianceUnits} units, {formatINR(req.netVarianceValueINR)})
                </p>
                <p className="text-[11px] text-slate-500">
                  Requested by {req.requestedByName} • Status: <strong>{req.status}</strong>
                  {req.reviewedByName ? ` • Reviewed by ${req.reviewedByName}` : ''}
                </p>
              </div>
              {req.status === 'PENDING' && canApproveAdjustment ? (
                <div className="flex gap-2">
                  <button
                    onClick={() => handleReviewRequest(req, 'APPROVED')}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Apply
                  </button>
                  <button
                    onClick={() => handleReviewRequest(req, 'REJECTED')}
                    className="flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              ) : (
                <span className={`rounded-full px-2.5 py-0.5 font-bold ${req.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : req.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>
                  {req.status}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Physical Cycle Count Table */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="font-semibold text-slate-900">Physical Stock Count &amp; Variance Reconciliation</h2>
              <p className="text-xs text-slate-500">
                {canApproveAdjustment
                  ? 'Enter physical shelf count per batch to post audited variance adjustments.'
                  : 'Enter physical shelf counts to submit an approval request to Owner / Accountant.'}
              </p>
            </div>
          </div>
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
          >
            <option value="ALL">All Warehouses</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
            ))}
          </select>
        </div>

        {visibleBatches.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-5 text-xs text-slate-500">
            <Package className="h-4 w-4" /> No stock batches available in this warehouse.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-200 text-left text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="border border-slate-200 p-2.5">SKU / Batch / Warehouse</th>
                  <th className="border border-slate-200 p-2.5 text-right">Book Qty</th>
                  <th className="border border-slate-200 p-2.5 text-right">Physical Count</th>
                  <th className="border border-slate-200 p-2.5 text-right">Variance</th>
                  <th className="border border-slate-200 p-2.5 text-right">Cost Impact</th>
                </tr>
              </thead>
              <tbody>
                {visibleBatches.map((b) => {
                  const sku = products.find((p) => p.id === b.skuId);
                  const wh = branches.find((w) => w.id === b.warehouseId);
                  const phys = b.id in physicalCounts ? physicalCounts[b.id] : b.qtyAvailable;
                  const diff = phys - b.qtyAvailable;
                  const valImpact = diff * b.purchasePrice;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="border border-slate-200 p-2.5">
                        <p className="font-semibold text-slate-900">{sku?.name ?? b.skuId}</p>
                        <p className="text-[11px] text-slate-500">
                          Batch <span className="font-mono">{b.batchNumber}</span> • {wh?.code ?? b.warehouseId} • Exp {b.expiryDate}
                        </p>
                      </td>
                      <td className="border border-slate-200 p-2.5 text-right font-semibold">
                        {b.qtyAvailable} {sku?.uom}
                      </td>
                      <td className="border border-slate-200 p-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          disabled={!canAuditStock && !canApproveAdjustment}
                          value={phys}
                          onChange={(e) =>
                            setPhysicalCounts((prev) => ({
                              ...prev,
                              [b.id]: Math.max(0, Number(e.target.value))
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right font-semibold focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                        />
                      </td>
                      <td className={`border border-slate-200 p-2.5 text-right font-bold ${diff < 0 ? 'text-rose-700' : diff > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {diff === 0 ? 'Match' : `${diff > 0 ? '+' : ''}${diff}`}
                      </td>
                      <td className={`border border-slate-200 p-2.5 text-right font-semibold ${valImpact < 0 ? 'text-rose-700' : valImpact > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {diff === 0 ? '—' : formatINR(valImpact)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {(canAuditStock || canApproveAdjustment) && variances.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs">
            <div className="flex flex-1 items-center gap-2 min-w-[220px]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <input
                value={auditNote}
                onChange={(e) => setAuditNote(e.target.value)}
                placeholder="Audit remark / approver note"
                className="w-full rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleSubmitOrPost}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              {canApproveAdjustment
                ? `Post ${variances.length} Audited Adjustment(s)`
                : `Submit ${variances.length} Adjustment(s) for Approval`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
