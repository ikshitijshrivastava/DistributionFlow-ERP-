import React from 'react';
import { AlertTriangle, CheckCircle2, Cloud, FlaskConical, RefreshCw } from 'lucide-react';
import type { AppLanguage, B2bDataMode } from '../../types/domain';
import { describeB2bSyncStatus, type B2bCloudBannerState } from '../../lib/b2bConcurrencyControlEngine';
import { b2bText } from '../../lib/b2bCommerceConnectionsEngine';

interface Props {
  dataMode: B2bDataMode;
  syncState: B2bCloudBannerState;
  lang: AppLanguage;
  onRetry?: () => void;
}

export const B2bCloudSyncStatusBanner: React.FC<Props> = ({ dataMode, syncState, lang, onRetry }) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const info = describeB2bSyncStatus(syncState.status, dataMode, lang);
  const message = isHi ? syncState.messageHinglish : syncState.messageEn;

  const toneCls =
    info.tone === 'demo'
      ? 'border-amber-300 bg-amber-50 text-amber-950'
      : info.tone === 'bad'
        ? 'border-rose-400 bg-rose-50 text-rose-950'
        : info.tone === 'warn'
          ? 'border-amber-400 bg-amber-50 text-amber-950'
          : 'border-emerald-300 bg-emerald-50 text-emerald-950';

  return (
    <div
      data-testid="b2b-cloud-sync-banner"
      data-sync-status={syncState.status}
      className={`flex w-full max-w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${toneCls}`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {info.tone === 'demo' ? (
          <FlaskConical className="h-4 w-4 shrink-0" />
        ) : info.tone === 'bad' ? (
          <AlertTriangle className="h-4 w-4 shrink-0" />
        ) : info.tone === 'warn' ? (
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
        ) : syncState.status === 'CLOUD_SYNCHRONISED' ? (
          <CheckCircle2 className="h-4 w-4 shrink-0" />
        ) : (
          <Cloud className="h-4 w-4 shrink-0" />
        )}
        <span className="min-w-0 whitespace-normal break-words leading-snug">
          {info.label}
          {message ? ` — ${message}` : ''}
        </span>
      </div>
      {syncState.status === 'SYNC_FAILED' && onRetry && (
        <button
          type="button"
          data-testid="b2b-cloud-retry-btn"
          onClick={onRetry}
          className="min-h-[40px] rounded-xl bg-rose-700 px-3 py-1 font-extrabold text-white"
        >
          {b2bText(lang, 'Retry Sync', 'फिर से सिंक करें')}
        </button>
      )}
    </div>
  );
};
