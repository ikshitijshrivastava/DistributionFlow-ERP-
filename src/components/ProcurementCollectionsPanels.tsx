import React, { useState } from 'react';
import { Plus, CheckCircle2, MessageCircle, Clock, RotateCcw, History, QrCode, Zap } from 'lucide-react';
import {
  AppLanguage,
  BranchWarehouse,
  CompanySettings,
  ExceptionPolicyMap,
  ExceptionRecord,
  InventoryBatch,
  GrnLineInput,
  PaymentMode,
  PaymentReceipt,
  PrincipalCompany,
  ProductSKU,
  PurchaseInvoice,
  PurchaseOrder,
  StockMovement,
  Retailer,
  UserProfile
} from '../types/domain';
import { AgeingBuckets } from '../lib/orderToCashEngine';
import { canDirectlyReconcileCollections } from '../lib/phase15Engine';
import { buildWhatsAppPaymentReminderUrl } from '../lib/enterpriseOpsEngine';
import { formatINR } from '../lib/indianFormat';
import { hasPermission } from '../lib/rbac';
import { t } from '../lib/i18n';
import { NumericInput } from './NumericInput';
import { formatHistoryWindowLabel, formatLoadOlderButtonLabel } from '../lib/sparkQuotaEngine';
import { ReceiveGrnModal } from './ReceiveGrnModal';
import { QuickPurchaseBillPanel } from './QuickPurchaseBillPanel';

interface ProcurementProps {
  user: UserProfile;
  lang?: AppLanguage;
  companySettings?: CompanySettings;
  branches?: BranchWarehouse[];
  principals: PrincipalCompany[];
  products: ProductSKU[];
  purchaseOrders: PurchaseOrder[];
  purchaseInvoices?: PurchaseInvoice[];
  exceptionPolicies?: ExceptionPolicyMap;
  onOpenCreatePO: () => void;
  onConfirmGrn: (po: PurchaseOrder, supplierInvoiceNo: string, lines: GrnLineInput[]) => Promise<boolean> | boolean | void;
  onSaveQuickPurchaseBill?: (payload: {
    purchaseInvoice: PurchaseInvoice;
    newBatches: InventoryBatch[];
    stockMovements: StockMovement[];
    inlineSupplier?: PrincipalCompany;
    inlineProducts?: ProductSKU[];
  }) => void;
  onRecordException?: (record: ExceptionRecord) => void;
  onNotify?: (msg: string) => void;
}

export const ProcurementPanel: React.FC<ProcurementProps> = ({
  user,
  lang = 'en',
  companySettings,
  branches = [],
  principals,
  products,
  purchaseOrders,
  purchaseInvoices = [],
  exceptionPolicies,
  onOpenCreatePO,
  onConfirmGrn,
  onSaveQuickPurchaseBill,
  onRecordException,
  onNotify
}) => {
  const [grnPo, setGrnPo] = useState<PurchaseOrder | null>(null);
  const [procMode, setProcMode] = useState<'PO_GRN' | 'QUICK_BILL'>('PO_GRN');
  const [autoOpenEInvoice, setAutoOpenEInvoice] = useState<boolean>(false);

  return (
    <div className="space-y-4">
      {hasPermission(user, 'manage_purchases') && onSaveQuickPurchaseBill && companySettings && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setProcMode('PO_GRN')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              procMode === 'PO_GRN'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            Purchase Orders &amp; GRN ({purchaseOrders.length})
          </button>
          <button
            type="button"
            data-testid="tab-quick-purchase-bill"
            onClick={() => {
              setAutoOpenEInvoice(false);
              setProcMode('QUICK_BILL');
            }}
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
              procMode === 'QUICK_BILL'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white text-amber-800 hover:bg-amber-50'
            }`}
          >
            <Zap className="h-3.5 w-3.5" /> Quick Purchase Bill (No PO)
          </button>
          <button
            type="button"
            data-testid="shortcut-scan-einvoice-qr"
            onClick={() => {
              setAutoOpenEInvoice(true);
              setProcMode('QUICK_BILL');
            }}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            <QrCode className="h-3.5 w-3.5" /> Scan e-Invoice QR
          </button>
        </div>
      )}

      {procMode === 'QUICK_BILL' && onSaveQuickPurchaseBill && companySettings ? (
        <QuickPurchaseBillPanel
          user={user}
          companySettings={companySettings}
          branches={branches}
          principals={principals}
          products={products}
          purchaseInvoices={purchaseInvoices}
          exceptionPolicies={exceptionPolicies}
          initialOpenEInvoiceScanner={autoOpenEInvoice}
          onSaveQuickPurchaseBill={onSaveQuickPurchaseBill}
          onRecordException={onRecordException}
          onNotify={(msg) => onNotify?.(msg)}
        />
      ) : (
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">{t(lang, 'procurementTitle')}</h2>
          <p className="text-xs text-slate-500">{t(lang, 'procurementHint')}</p>
        </div>
        {hasPermission(user, 'manage_purchases') && (
          <button
            onClick={onOpenCreatePO}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> {t(lang, 'createPoBtn')}
          </button>
        )}
      </div>

      {purchaseOrders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500 space-y-2">
          <p>{t(lang, 'noPoYet')}</p>
          {hasPermission(user, 'manage_purchases') && (
            <button
              onClick={onOpenCreatePO}
              className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              + {t(lang, 'createPoBtn')}
            </button>
          )}
        </div>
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
                  {po.orderDate} • {formatINR(po.totalAmount)} • <strong>{po.status}</strong>
                </p>
              </div>
              {po.status !== 'RECEIVED' && hasPermission(user, 'manage_purchases') ? (
                <button
                  onClick={() => setGrnPo(po)}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> {t(lang, 'receiveGrnBtn')}
                </button>
              ) : (
                <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  {t(lang, 'stockReceivedBadge')}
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
      )}
    </div>
  );
};

interface CollectionsProps {
  user: UserProfile;
  lang?: AppLanguage;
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
  onRecordPayment: () => Promise<void> | void;
  onReconcilePendingReceipt: (receipt: PaymentReceipt) => Promise<void> | void;
  onReversePayment?: (receipt: PaymentReceipt, reason: string) => void;
  historyWindowDays?: number | null;
  onLoadOlderHistory?: () => void;
}

export const CollectionsPanel: React.FC<CollectionsProps> = ({
  user,
  lang = 'en',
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
  onReconcilePendingReceipt,
  onReversePayment,
  historyWindowDays = 90,
  onLoadOlderHistory
}) => {
  const canDirectReconcile = canDirectlyReconcileCollections(user);
  const canReversePayment =
    Boolean(onReversePayment) &&
    (user.role === 'distributor_owner' || user.role === 'accountant');
  const pendingReceipts = payments.filter((p) => p.reconciliationStatus === 'PENDING_RECONCILIATION');
  const reconciledOrReversed = payments.filter((p) => p.reconciliationStatus !== 'PENDING_RECONCILIATION');

  const handleRequestReversal = (rcpt: PaymentReceipt) => {
    if (!onReversePayment || rcpt.reconciliationStatus === 'REVERSED') return;
    const reason =
      typeof window !== 'undefined'
        ? window.prompt(
            `Reason for reversing ${rcpt.receiptNumber} (${formatINR(rcpt.amount)}) — payment history is preserved for audit:`,
            'Wrong amount / Cheque bounced'
          )
        : 'Reversal';
    if (!reason || reason.trim().length < 3) return;
    onReversePayment(rcpt, reason.trim());
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
          <div>
            <h2 className="font-semibold text-slate-900">{t(lang, 'recordCollectionTitle')}</h2>
            {!canDirectReconcile && (
              <p className="mt-0.5 text-[11px] text-amber-700">
                {t(lang, 'fieldReceiptPendingHint')}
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
              placeholder={t(lang, 'amountInrPlaceholder')}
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
            placeholder={t(lang, 'utrPlaceholder')}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              onClick={() => void onRecordPayment()}
              className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {canDirectReconcile ? t(lang, 'reconcilePayBtn') : t(lang, 'submitFieldPayBtn')}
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
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-4 w-4" /> {t(lang, 'whatsappReminderBtn')}
                </a>
              );
            })()}
          </div>
        </div>

        {canDirectReconcile ? (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-slate-900">{t(lang, 'ageingReportTitle')}</h2>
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
            {payments.filter((p) => p.collectedByUid === user.uid || p.collectedBy === user.displayName).length === 0 ? (
              <p className="text-slate-500">Receipts you collect on beat or delivery appear here with reconciliation status.</p>
            ) : (
              payments
                .filter((p) => p.collectedByUid === user.uid || p.collectedBy === user.displayName)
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
                    onClick={() => void onReconcilePendingReceipt(rcpt)}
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

      {canDirectReconcile && reconciledOrReversed.length > 0 && (
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Posted Collection Receipts ({reconciledOrReversed.length})
              </h2>
              <p className="text-[11px] text-slate-500">Window: {formatHistoryWindowLabel(historyWindowDays)}</p>
            </div>
            {onLoadOlderHistory && formatLoadOlderButtonLabel(historyWindowDays) && (
              <button
                type="button"
                onClick={onLoadOlderHistory}
                className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <History className="h-3.5 w-3.5" /> {formatLoadOlderButtonLabel(historyWindowDays)}
              </button>
            )}
          </div>
          {reconciledOrReversed.slice(0, 12).map((rcpt) => {
            const ret = retailers.find((r) => r.id === rcpt.retailerId);
            const isReversed = rcpt.reconciliationStatus === 'REVERSED';
            return (
              <div key={rcpt.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${isReversed ? 'border-rose-200 bg-rose-50/40' : 'border-slate-100'}`}>
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono">{rcpt.receiptNumber}</span> — {ret?.name ?? rcpt.retailerId}
                    {isReversed && (
                      <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        REVERSED
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {rcpt.date} • {rcpt.mode} ({rcpt.referenceNo}) • By {rcpt.collectedBy}
                    {rcpt.reversalReason ? ` • Reversal: ${rcpt.reversalReason}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`font-bold ${isReversed ? 'text-rose-600 line-through' : 'text-emerald-700'}`}>
                    {formatINR(rcpt.amount)}
                  </span>
                  {canReversePayment && !isReversed && (
                    <button
                      type="button"
                      onClick={() => handleRequestReversal(rcpt)}
                      className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <RotateCcw className="h-3 w-3" /> {t(lang, 'reverseBtn')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
