import React, { useState } from 'react';
import { Plus, CheckCircle2, MessageCircle, Clock } from 'lucide-react';
import {
  CompanySettings,
  GrnLineInput,
  PaymentMode,
  PaymentReceipt,
  PrincipalCompany,
  ProductSKU,
  PurchaseOrder,
  Retailer,
  UserProfile
} from '../types/domain';
import { AgeingBuckets } from '../lib/orderToCashEngine';
import { canDirectlyReconcileCollections } from '../lib/phase15Engine';
import { buildWhatsAppPaymentReminderUrl } from '../lib/enterpriseOpsEngine';
import { formatINR } from '../lib/indianFormat';
import { hasPermission } from '../lib/rbac';
import { NumericInput } from './NumericInput';
import { ReceiveGrnModal } from './ReceiveGrnModal';

interface ProcurementProps {
  user: UserProfile;
  principals: PrincipalCompany[];
  products: ProductSKU[];
  purchaseOrders: PurchaseOrder[];
  onOpenCreatePO: () => void;
  onConfirmGrn: (po: PurchaseOrder, supplierInvoiceNo: string, lines: GrnLineInput[]) => void;
}

export const ProcurementPanel: React.FC<ProcurementProps> = ({
  user,
  principals,
  products,
  purchaseOrders,
  onOpenCreatePO,
  onConfirmGrn
}) => {
  const [grnPo, setGrnPo] = useState<PurchaseOrder | null>(null);

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-900">Purchase Orders &amp; Goods Receipt (GRN)</h2>
        {hasPermission(user, 'manage_purchases') && (
          <button
            onClick={onOpenCreatePO}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Create Purchase Order
          </button>
        )}
      </div>

      {purchaseOrders.length === 0 ? (
        <p className="text-xs text-slate-500">No purchase orders created yet.</p>
      ) : (
        purchaseOrders.map((po) => {
          const principal = principals.find((p) => p.id === po.principalId);
          return (
            <div key={po.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4">
              <div>
                <p className="font-semibold text-slate-900">
                  {po.poNumber} — {principal?.name ?? po.principalId}
                </p>
                <p className="text-xs text-slate-500">
                  Date: {po.orderDate} • Total: {formatINR(po.totalAmount)} • Status: <strong>{po.status}</strong>
                </p>
              </div>
              {po.status !== 'RECEIVED' && hasPermission(user, 'manage_purchases') ? (
                <button
                  onClick={() => setGrnPo(po)}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> Receive GRN (Enter Batches)
                </button>
              ) : (
                <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Stock Received
                </span>
              )}
            </div>
          );
        })
      )}

      {grnPo && (
        <ReceiveGrnModal
          po={grnPo}
          principalName={principals.find((p) => p.id === grnPo.principalId)?.name ?? grnPo.principalId}
          products={products}
          onClose={() => setGrnPo(null)}
          onConfirmGrn={onConfirmGrn}
        />
      )}
    </div>
  );
};

interface CollectionsProps {
  user: UserProfile;
  companySettings: CompanySettings;
  retailers: Retailer[];
  payments: PaymentReceipt[];
  ageing: AgeingBuckets;
  payRetailerId: string;
  setPayRetailerId: (id: string) => void;
  payAmount: number;
  setPayAmount: (amt: number) => void;
  payMode: PaymentMode;
  setPayMode: (mode: PaymentMode) => void;
  payRef: string;
  setPayRef: (ref: string) => void;
  onRecordPayment: () => void;
  onReconcilePendingReceipt: (receipt: PaymentReceipt) => void;
}

export const CollectionsPanel: React.FC<CollectionsProps> = ({
  user,
  companySettings,
  retailers,
  payments,
  ageing,
  payRetailerId,
  setPayRetailerId,
  payAmount,
  setPayAmount,
  payMode,
  setPayMode,
  payRef,
  setPayRef,
  onRecordPayment,
  onReconcilePendingReceipt
}) => {
  const canDirectReconcile = canDirectlyReconcileCollections(user);
  const pendingReceipts = payments.filter((p) => p.reconciliationStatus === 'PENDING_RECONCILIATION');

  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
          <div>
            <h2 className="font-semibold text-slate-900">Record Retailer Collection</h2>
            {!canDirectReconcile && (
              <p className="mt-0.5 text-[11px] text-amber-700">
                Field receipts are saved immediately as <strong>Pending Reconciliation</strong> for your Accountant/Owner to settle against invoices.
              </p>
            )}
          </div>
          <select
            value={payRetailerId || retailers[0]?.id || ''}
            onChange={(e) => setPayRetailerId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
          >
            {retailers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} (Due: {formatINR(r.outstandingBalance)})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <NumericInput
              min={1}
              allowDecimal
              value={payAmount}
              onChange={setPayAmount}
              className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold"
              placeholder="Amount (INR)"
              ariaLabel="Collection Amount"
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
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              onClick={onRecordPayment}
              className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {canDirectReconcile ? 'Record & Reconcile Payment' : 'Submit Field Collection Receipt'}
            </button>
            {(() => {
              const targetRet = retailers.find((r) => r.id === (payRetailerId || retailers[0]?.id));
              if (!targetRet) return null;
              return (
                <a
                  href={buildWhatsAppPaymentReminderUrl(
                    targetRet.phone,
                    targetRet.name,
                    targetRet.outstandingBalance,
                    companySettings
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp Reminder
                </a>
              );
            })()}
          </div>
        </div>

        {canDirectReconcile ? (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-slate-900">Receivables Ageing Report</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">0–30 Days</p>
                <p className="mt-1 text-base font-bold">{formatINR(ageing.bucket0to30)}</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-amber-700">31–60 Days</p>
                <p className="mt-1 text-base font-bold text-amber-800">{formatINR(ageing.bucket31to60)}</p>
              </div>
              <div className="rounded-xl bg-orange-50 p-3">
                <p className="text-orange-700">61–90 Days</p>
                <p className="mt-1 text-base font-bold text-orange-800">{formatINR(ageing.bucket61to90)}</p>
              </div>
              <div className="rounded-xl bg-rose-50 p-3">
                <p className="text-rose-700">90+ Days</p>
                <p className="mt-1 text-base font-bold text-rose-800">{formatINR(ageing.bucket90Plus)}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">My Submitted Field Collections</h2>
            {payments.filter((p) => p.collectedBy === user.displayName).length === 0 ? (
              <p className="text-slate-500">Receipts you collect on beat or delivery appear here with reconciliation status.</p>
            ) : (
              payments
                .filter((p) => p.collectedBy === user.displayName)
                .slice(0, 6)
                .map((p) => (
                  <div key={p.id} className="flex justify-between rounded-xl border border-slate-100 p-3">
                    <div>
                      <p className="font-semibold text-slate-900">{p.receiptNumber} • {p.mode}</p>
                      <p className="text-[11px] text-slate-500">{p.date} • Ref: {p.referenceNo}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-emerald-700">{formatINR(p.amount)}</p>
                      <p className="text-[10px] font-semibold text-slate-500">{p.reconciliationStatus ?? 'RECONCILED'}</p>
                    </div>
                  </div>
                ))
            )}
          </div>
        )}
      </div>

      {/* Pending Field Collections Queue (Visible to all; 1-click Reconcile for Owner / Accountant / Sales Manager) */}
      {pendingReceipts.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <Clock className="h-4 w-4 text-amber-600" /> Pending Field Collections ({pendingReceipts.length})
            </h2>
            <span className="text-[11px] text-slate-500">Submitted by Sales Reps &amp; Delivery Execs</span>
          </div>
          {pendingReceipts.map((rcpt) => {
            const ret = retailers.find((r) => r.id === rcpt.retailerId);
            return (
              <div key={rcpt.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/40 p-3.5">
                <div>
                  <p className="font-semibold text-slate-900">
                    {rcpt.receiptNumber} — {ret?.name ?? rcpt.retailerId} ({formatINR(rcpt.amount)})
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {rcpt.date} • {rcpt.mode} ({rcpt.referenceNo}) • Collected by {rcpt.collectedBy}
                  </p>
                </div>
                {canDirectReconcile ? (
                  <button
                    onClick={() => onReconcilePendingReceipt(rcpt)}
                    className="flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Confirm &amp; Reconcile FIFO
                  </button>
                ) : (
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800">
                    Awaiting Accounts Confirmation
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
