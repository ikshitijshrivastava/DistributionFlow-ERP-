import React, { useState } from 'react';
import {
  Building, BarChart3, Download, Printer, CheckCircle2, XCircle, TrendingUp
} from 'lucide-react';
import {
  DistributorSnapshot, GSTInvoice, InventoryBatch, PrincipalAuthRequest, PrincipalClaim,
  PrincipalCompany, ProductSKU, UserProfile
} from '../types/domain';
import { formatINR } from '../lib/indianFormat';
import {
  analyzeProductProfitability,
  buildCsvReport,
  filterAuthorizedDistributors,
  summarizePrincipalNetwork
} from '../lib/principalBiEngine';
import { hasPermission } from '../lib/rbac';
import { aggregateSalesQtyBySku } from '../lib/grnAndFieldReconciliationEngine';

interface Props {
  mode: 'principal' | 'analytics';
  user: UserProfile;
  principals: PrincipalCompany[];
  snapshots: DistributorSnapshot[];
  claims: PrincipalClaim[];
  setClaims: React.Dispatch<React.SetStateAction<PrincipalClaim[]>>;
  authRequests?: PrincipalAuthRequest[];
  onSubmitAuthRequest?: (principalId: string) => void;
  onReviewAuthRequest?: (req: PrincipalAuthRequest, decision: 'APPROVED' | 'REJECTED') => void;
  onSyncClaim?: (claim: PrincipalClaim) => void;
  products: ProductSKU[];
  batches: InventoryBatch[];
  invoices?: GSTInvoice[];
  onAudit: (action: string, entityType: string, entityId: string, summary: string) => void;
  onNotify: (msg: string) => void;
}

export const PrincipalBiPanel: React.FC<Props> = ({
  mode, user, principals, snapshots, claims, setClaims, authRequests = [], onSubmitAuthRequest, onReviewAuthRequest, onSyncClaim,
  products, batches, invoices = [], onAudit, onNotify
}) => {
  const [selectedPrincipalId, setSelectedPrincipalId] = useState<string>(principals[0]?.id ?? 'pr-01');
  const [biFromDate, setBiFromDate] = useState<string>('');
  const [biToDate, setBiToDate] = useState<string>('');

  const triggerCsvDownload = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const csv = buildCsvReport(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filename} (Excel-compatible CSV).`);
  };

  if (mode === 'principal') {
    if (!hasPermission(user, 'view_principal_portal')) {
      return (
        <div className="rounded-2xl bg-white p-6 text-sm text-rose-600 shadow-sm">
          Access Denied: Switch to <strong>Principal Admin</strong> or <strong>Owner / Admin</strong> to view the Principal Company Portal.
        </div>
      );
    }

    const activePrincipalId = principals.some((p) => p.id === selectedPrincipalId)
      ? selectedPrincipalId
      : (principals[0]?.id ?? selectedPrincipalId);
    const authorized = filterAuthorizedDistributors(snapshots, activePrincipalId);
    const summary = summarizePrincipalNetwork(authorized);
    const principalClaims = claims.filter((c) => c.principalId === activePrincipalId);

    const canApproveClaims = hasPermission(user, 'approve_principal_claims');

    const handleClaimAction = (
      claim: PrincipalClaim,
      status: 'VERIFIED' | 'APPROVED' | 'REJECTED' | 'SETTLED'
    ) => {
      const allowedNext: Record<string, string[]> = {
        SUBMITTED: ['VERIFIED', 'REJECTED'],
        VERIFIED: ['APPROVED', 'REJECTED'],
        APPROVED: ['SETTLED', 'REJECTED']
      };
      if (!canApproveClaims || !(allowedNext[claim.status] ?? []).includes(status)) return;
      const historyEntry = {
        status,
        actorName: user.displayName,
        actorRole: user.role,
        timestamp: new Date().toISOString()
      };
      const updated: PrincipalClaim = {
        ...claim,
        status,
        reviewedBy: status === 'VERIFIED' ? user.displayName : claim.reviewedBy,
        approvedBy: status === 'APPROVED' || status === 'SETTLED' ? user.displayName : claim.approvedBy,
        approvalHistory: [...(claim.approvalHistory ?? []), historyEntry]
      };
      setClaims((prev) => prev.map((c) => (c.id === claim.id ? updated : c)));
      onSyncClaim?.(updated);
      onAudit(
        `CLAIM_${status}`,
        'principal_claim',
        claim.id,
        `${claim.claimNumber} (${claim.distributorName}, ${formatINR(claim.amount)}) marked ${status}`
      );
      onNotify(`Claim ${claim.claimNumber} marked ${status} (recorded in permanent approval history).`);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Building className="h-5 w-5 text-indigo-600" />
            <span className="font-semibold text-slate-900">Principal Company Portal</span>
          </div>
          <select
            value={activePrincipalId}
            onChange={(e) => setSelectedPrincipalId(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium"
          >
            {principals.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        {/* Network KPIs */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Primary Sales (MTD)</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(summary.totalPrimarySales)}</p>
          </div>
          <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
            <p className="text-xs text-indigo-700">Secondary Sales (MTD)</p>
            <p className="mt-1 text-xl font-bold text-indigo-900">{formatINR(summary.totalSecondarySales)}</p>
            <p className="text-[11px] text-indigo-600">Sell-through: {summary.sellThroughRatioPercent}%</p>
          </div>
          <div className="rounded-2xl bg-amber-50 p-4 shadow-sm">
            <p className="text-xs text-amber-700">Closing / Near-Expiry Stock</p>
            <p className="mt-1 text-xl font-bold text-amber-900">{formatINR(summary.totalClosingStock)}</p>
            <p className="text-[11px] text-amber-700">At Risk: {formatINR(summary.totalNearExpiryStock)}</p>
          </div>
          <div className="rounded-2xl bg-rose-50 p-4 shadow-sm">
            <p className="text-xs text-rose-700">Pending Claims</p>
            <p className="mt-1 text-xl font-bold text-rose-900">{formatINR(summary.totalPendingClaims)}</p>
          </div>
        </div>

        {/* Principal Authorization Governance (Distributor requests PENDING; Principal Admin approves) */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Distributor Authorization Governance</h2>
              <p className="text-slate-500">
                Distributor Owners submit PENDING authorization requests; ONLY Principal Administrators can approve or reject access.
              </p>
            </div>
            {user.role === 'distributor_owner' && onSubmitAuthRequest && (
              <button
                onClick={() => onSubmitAuthRequest(activePrincipalId)}
                className="rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                Submit Authorization Request
              </button>
            )}
          </div>
          {authRequests.filter((r) => r.principalId === activePrincipalId).length > 0 && (
            <div className="space-y-2">
              {authRequests
                .filter((r) => r.principalId === activePrincipalId)
                .map((req) => (
                  <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3">
                    <div>
                      <p className="font-semibold text-slate-900">{req.distributorName} ({req.gstin || 'No GSTIN'})</p>
                      <p className="text-[11px] text-slate-500">
                        Requested by {req.requestedByName} • Status: <strong>{req.status}</strong>
                        {req.reviewedBy ? ` • Reviewed by ${req.reviewedBy}` : ''}
                      </p>
                    </div>
                    {canApproveClaims && req.status === 'PENDING' && onReviewAuthRequest ? (
                      <div className="flex gap-2">
                        <button
                          onClick={() => onReviewAuthRequest(req, 'APPROVED')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => onReviewAuthRequest(req, 'REJECTED')}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-700">{req.status}</span>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Authorized Distributor Table */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">
              Authorised Distributors ({authorized.length}) — Primary vs Secondary
            </h2>
            <button
              onClick={() =>
                triggerCsvDownload(
                  `principal-network-${activePrincipalId}.csv`,
                  ['Distributor', 'Territory', 'Primary Sales', 'Secondary Sales', 'Target', 'Closing Stock', 'Near Expiry'],
                  authorized.map((d) => [
                    d.distributorName, d.territory, d.primarySalesMTD,
                    d.secondarySalesMTD, d.monthlyTarget, d.closingStockValue, d.nearExpiryStockValue
                  ])
                )
              }
              className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <Download className="h-3.5 w-3.5" /> Export Excel/CSV
            </button>
          </div>
          <div className="space-y-2.5">
            {authorized.map((d) => {
              const ach = Math.round((d.secondarySalesMTD / Math.max(1, d.monthlyTarget)) * 100);
              return (
                <div key={d.tenantId} className="rounded-xl border border-slate-100 p-4 text-xs space-y-1.5">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{d.distributorName} ({d.territory})</span>
                    <span className="text-indigo-700">{ach}% of Target</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-600 md:grid-cols-4">
                    <span>Primary: <strong>{formatINR(d.primarySalesMTD)}</strong></span>
                    <span>Secondary: <strong>{formatINR(d.secondarySalesMTD)}</strong></span>
                    <span>Stock: <strong>{formatINR(d.closingStockValue)}</strong></span>
                    <span className="text-amber-700">Near-Exp: <strong>{formatINR(d.nearExpiryStockValue)}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Distributor Claims Management */}
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-semibold text-slate-900">Scheme &amp; Expiry Claims Queue</h2>
          {principalClaims.length === 0 ? (
            <p className="text-xs text-slate-500">No pending claims for this principal.</p>
          ) : (
            principalClaims.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{c.claimNumber} — {c.distributorName}</p>
                  <p className="text-slate-500">{c.type} • {c.date} • <strong>{formatINR(c.amount)}</strong> • Status: <strong>{c.status}</strong></p>
                </div>
                {canApproveClaims && c.status !== 'SETTLED' && c.status !== 'REJECTED' ? (
                  <div className="flex flex-wrap gap-1.5">
                    {c.status === 'SUBMITTED' && (
                      <button
                        onClick={() => handleClaimAction(c, 'VERIFIED')}
                        className="rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700"
                      >
                        Verify
                      </button>
                    )}
                    {c.status === 'VERIFIED' && (
                      <button
                        onClick={() => handleClaimAction(c, 'APPROVED')}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}
                    {c.status === 'APPROVED' && (
                      <button
                        onClick={() => handleClaimAction(c, 'SETTLED')}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white"
                      >
                        Mark Settled
                      </button>
                    )}
                    <button
                      onClick={() => handleClaimAction(c, 'REJECTED')}
                      className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                ) : (
                  <span
                    className={`rounded-lg px-2.5 py-1 font-semibold ${
                      c.status === 'APPROVED' || c.status === 'SETTLED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : c.status === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {c.status}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // BI & Analytics Mode
  if (!hasPermission(user, 'view_bi_analytics')) {
    return (
      <div className="rounded-2xl bg-white p-6 text-sm text-rose-600 shadow-sm">
        Access Denied: BI Analytics requires Owner, Sales Manager, Accountant, or Principal Admin role.
      </div>
    );
  }

  const liveSalesBySku = aggregateSalesQtyBySku(invoices, biFromDate || undefined, biToDate || undefined);
  const productMetrics = analyzeProductProfitability(products, batches, liveSalesBySku);
  const totalRevenue = productMetrics.reduce((s, m) => s + m.revenue, 0);
  const totalMargin = productMetrics.reduce((s, m) => s + m.grossMargin, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <BarChart3 className="h-5 w-5 text-indigo-600" />
          <span className="font-semibold text-slate-900">Live BI &amp; Product Profitability</span>
          <input
            type="date"
            aria-label="BI From Date"
            value={biFromDate}
            onChange={(e) => setBiFromDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            aria-label="BI To Date"
            value={biToDate}
            onChange={(e) => setBiToDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
          />
        </div>
        <div className="flex gap-2 print:hidden">
          <button
            onClick={() =>
              triggerCsvDownload(
                'distributionflow-bi-profitability.csv',
                ['SKU', 'Brand', 'Category', 'Units Sold', 'Revenue', 'COGS', 'Gross Margin', 'Margin %', 'Stock Velocity'],
                productMetrics.map((m) => [
                  m.skuName, m.brand, m.category, m.unitsSold,
                  m.revenue, m.costOfGoods, m.grossMargin, m.marginPercent, m.stockClassification
                ])
              )
            }
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel (CSV)
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Analyzed Revenue</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatINR(totalRevenue)}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs text-emerald-700">Gross Profit Margin</p>
          <p className="mt-1 text-2xl font-bold text-emerald-800">{formatINR(totalMargin)}</p>
        </div>
        <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
          <p className="text-xs text-indigo-700">Blended Margin %</p>
          <p className="mt-1 text-2xl font-bold text-indigo-900">
            {totalRevenue > 0 ? ((totalMargin / totalRevenue) * 100).toFixed(1) : '0.0'}%
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <TrendingUp className="h-4 w-4 text-indigo-600" /> Product Profitability &amp; Stock Velocity
        </h2>
        {productMetrics.map((m) => (
          <div key={m.skuId} className="rounded-xl border border-slate-100 p-4 text-xs space-y-1.5">
            <div className="flex justify-between font-semibold text-slate-900">
              <span>{m.skuName} ({m.brand})</span>
              <span className={m.stockClassification === 'FAST_MOVING' ? 'text-emerald-700' : 'text-amber-700'}>
                {m.stockClassification}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-600 md:grid-cols-4">
              <span>Sold: <strong>{m.unitsSold}</strong></span>
              <span>Revenue: <strong>{formatINR(m.revenue)}</strong></span>
              <span>Margin: <strong>{formatINR(m.grossMargin)} ({m.marginPercent}%)</strong></span>
              <span>On Hand: <strong>{m.currentStockUnits}</strong></span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
