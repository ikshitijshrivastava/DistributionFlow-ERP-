import React, { useState } from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert, X } from 'lucide-react';
import type {
  AppLanguage,
  JournalEntry,
  RetailBill,
  RetailCreditNote,
  RetailPinCredential,
  StockMovement
} from '../../types/domain';
import { processRetailReturnOrVoid } from '../../lib/retailFlowEngine';
import { rText } from '../../lib/retailFlowConfig';
import { toFriendlyOneSentenceError } from '../../lib/friendlyErrorEngine';
import { formatINR } from '../../lib/indianFormat';

interface Props {
  bill: RetailBill;
  credentials: RetailPinCredential[];
  nextCreditNoteSeq: number;
  lang: AppLanguage;
  onComplete: (result: {
    updatedBill: RetailBill;
    creditNote: RetailCreditNote;
    returnMovements: StockMovement[];
    reversingJournal: JournalEntry;
    startExchange: boolean;
  }) => void;
  onClose: () => void;
}

export const RetailReturnsVoidModal: React.FC<Props> = ({
  bill,
  credentials,
  nextCreditNoteSeq,
  lang,
  onComplete,
  onClose
}) => {
  const [kind, setKind] = useState<'RETURN' | 'EXCHANGE' | 'VOID'>('RETURN');
  const [reason, setReason] = useState('');
  const [managerPin, setManagerPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = processRetailReturnOrVoid({
      originalBill: bill,
      kind,
      reason,
      managerPin,
      credentials,
      creditNoteSeq: nextCreditNoteSeq
    });
    if (!res.ok) {
      setError(toFriendlyOneSentenceError(res.error, lang).text);
      return;
    }
    onComplete({
      ...res,
      startExchange: kind === 'EXCHANGE'
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Return Exchange or Void Bill"
      data-testid="retail-return-void-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 print:hidden"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-amber-600" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                {rText(lang, 'Return / Exchange / Void', 'वापसी / एक्सचेंज / Void')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {bill.billNumber} • {formatINR(bill.grandTotal)} ({rText(lang, 'Bills are never deleted', 'बिल कभी डिलीट नहीं होते')})
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {([
            ['RETURN', rText(lang, 'Return', 'वापसी (Return)')],
            ['EXCHANGE', rText(lang, 'Exchange', 'एक्सचेंज')],
            ['VOID', rText(lang, 'Void Bill', 'रद्द (Void)')]
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              data-testid={`retail-return-kind-${k}`}
              onClick={() => setKind(k)}
              className={`min-h-[44px] rounded-xl border-2 text-xs font-extrabold ${
                kind === k
                  ? 'border-amber-600 bg-amber-50 text-amber-950'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            {rText(lang, 'Mandatory Reason (>= 5 chars)', 'कारण लिखें (ज़रूरी)')}
          </label>
          <input
            type="text"
            data-testid="retail-return-reason-input"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={rText(lang, 'e.g. Wrong size / Customer exchanged item', 'जैसे: गलत साइज़ / ग्राहक ने आइटम बदला')}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 text-base"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            {rText(lang, 'Owner / Manager PIN (Demo: 1234)', 'Owner / Manager PIN (Demo: 1234)')}
          </label>
          <input
            type="password"
            inputMode="numeric"
            data-testid="retail-return-manager-pin-input"
            value={managerPin}
            onChange={(e) => setManagerPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••"
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-base tracking-widest"
          />
        </div>

        {error && (
          <p data-testid="retail-return-error" className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        <button
          type="submit"
          data-testid="retail-return-confirm-btn"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-xs font-extrabold text-white hover:bg-amber-700"
        >
          <ShieldAlert className="h-4 w-4" />
          <span>{rText(lang, `Confirm ${kind} & Issue Credit Note`, `${kind} कन्फर्म करें और Credit Note बनाएँ`)}</span>
        </button>
      </form>
    </div>
  );
};
