import React, { Suspense, lazy, useState } from 'react';
import { LogOut, Store } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { APP_VERSION_INFO } from './lib/appVersion';
import { buildKiranaDemoBatches, buildKiranaDemoProducts, KIRANA_DEMO_COMPANY_SETTINGS, KIRANA_DEMO_OUTLETS } from './lib/retailKiranaDemoData';
import { getCachedRetailSummary } from './lib/retailIndexedDbStore';
import { evaluateUnsyncedBillsGuard } from './lib/retailHardeningEngine';
import { AppUpdateNoticeBar } from './components/AppUpdateNoticeBar';
import { UnifiedStatusDot } from './components/UnifiedStatusDot';
import { ShowMeHowClipButton } from './components/ShowMeHowClipButton';
import { UndoActionBanner } from './components/UndoActionBanner';
import type { AppLanguage } from './types/domain';

const LoginScreen = lazy(() => import('./components/LoginScreen').then((m) => ({ default: m.LoginScreen })));
const RetailFlowWorkspacePanel = lazy(() =>
  import('./components/RetailFlowWorkspacePanel').then((m) => ({ default: m.RetailFlowWorkspacePanel }))
);

export default function RetailFlowCashierApp() {
  const { user, loading, isSuperAdmin, companyName, logout } = useAuth();
  const [lang, setLang] = useState<AppLanguage>('hinglish');
  const [toast, setToast] = useState<string | null>(null);
  const kiranaProducts = React.useMemo(() => buildKiranaDemoProducts(), []);
  const kiranaBatches = React.useMemo(() => buildKiranaDemoBatches(kiranaProducts), [kiranaProducts]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-xs font-bold text-slate-600">
        Loading RetailFlow POS ({APP_VERSION_INFO.version})...
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading Sign-In...</div>}>
        <LoginScreen />
      </Suspense>
    );
  }

  return (
    <div data-testid="retailflow-standalone-shell" className="min-h-screen bg-slate-50 text-slate-900 pb-10">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <Store className="h-5 w-5 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-slate-900">{companyName || 'RetailFlow POS'}</p>
            <p className="text-[10px] font-semibold text-slate-500">RetailFlow Cashier • v{APP_VERSION_INFO.version}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <UnifiedStatusDot
            lang={lang}
            isOnline={typeof navigator !== 'undefined' ? navigator.onLine : true}
            syncStatus="CLOUD_LIVE"
            unsyncedBillsCount={getCachedRetailSummary(user.tenantId)?.pendingSyncCount ?? 0}
          />
          <ShowMeHowClipButton tab="retail" lang={lang} compact={true} />
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'hinglish' : 'en'))}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            {lang === 'en' ? 'हिंदी' : 'EN'}
          </button>
          <button
            type="button"
            onClick={() => {
              const pend = getCachedRetailSummary(user.tenantId)?.pendingSyncCount ?? 0;
              const guard = evaluateUnsyncedBillsGuard(pend);
              if (guard.warnBeforeLogout && typeof window !== 'undefined' && !window.confirm(lang === 'hinglish' ? guard.logoutWarningHinglish : guard.logoutWarningEn)) {
                return;
              }
              void logout();
            }}
            aria-label="Sign out"
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-800"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-3 sm:p-4 space-y-3">
        <AppUpdateNoticeBar tenantId={user.tenantId} lang={lang} />
        {toast && (
          <div role="status" className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow">
            {toast}
          </div>
        )}
        <Suspense fallback={<div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Opening Counter POS...</div>}>
          <RetailFlowWorkspacePanel
            lang={lang}
            companyName={companyName || KIRANA_DEMO_COMPANY_SETTINGS.legalName}
            currentTenantOrg={null}
            isSuperAdmin={isSuperAdmin}
            user={user}
            companySettings={KIRANA_DEMO_COMPANY_SETTINGS}
            products={kiranaProducts}
            batches={kiranaBatches}
            branches={KIRANA_DEMO_OUTLETS}
            outletId={KIRANA_DEMO_OUTLETS[0]?.id ?? 'shop-main-01'}
            isOnline={typeof navigator !== 'undefined' ? navigator.onLine : true}
            onAskVendorToEnable={(_, title) => setToast(`Requested vendor to enable ${title}.`)}
            onNavigateTab={() => {}}
            onNotify={(m) => setToast(m)}
          />
        </Suspense>
      </main>

      <UndoActionBanner lang={lang} />
      <footer className="mt-6 border-t border-slate-200 py-3 text-center text-[11px] font-medium text-slate-500">
        RetailFlow • {APP_VERSION_INFO.exportFooter}
      </footer>
    </div>
  );
}
