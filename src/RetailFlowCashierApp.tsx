import React, { Suspense, lazy, useEffect, useState } from 'react';
import { tUi } from './lib/uiTextDictionary';
import { ExternalLink, Grid, LogOut, Store } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { APP_VERSION_INFO } from './lib/appVersion';
import { buildKiranaDemoBatches, buildKiranaDemoProducts, buildKiranaDemoTenantOrg, KIRANA_DEMO_COMPANY_SETTINGS, KIRANA_DEMO_OUTLETS } from './lib/retailKiranaDemoData';
import { getCachedRetailSummary } from './lib/retailIndexedDbStore';
import { evaluateUnsyncedBillsGuard } from './lib/retailHardeningEngine';
import { loadStandaloneRetailScreen, saveStandaloneRetailScreen } from './lib/retailFlowNavPersistence';
import {
  DISTRIBUTIONFLOW_SITE_URL,
  getCurrentSiteBrand,
  getCurrentSiteOrigin,
  resolveRetailSiteLanding
} from './lib/siteConfig';
import { recordSiteActivityInSummary } from './lib/vendorSiteTelemetry';
import {
  applyAccessibilityAttributes,
  loadPerUserLanguageAndTextSize,
  savePerUserLanguageAndTextSize,
  type UserTextSize
} from './lib/accessibilitySettingsEngine';
import { AppUpdateNoticeBar } from './components/AppUpdateNoticeBar';
import { UnifiedStatusDot } from './components/UnifiedStatusDot';
import { OfflineReadyBadge } from './components/OfflineReadyBadge';
import { ShowMeHowClipButton } from './components/ShowMeHowClipButton';
import { PilotFeedbackWidget } from './components/PilotFeedbackWidget';
import { SendDiagnosticsWhatsAppButton } from './components/SendDiagnosticsWhatsAppButton';
import { UndoActionBanner } from './components/UndoActionBanner';
import { SuiteHomePanel } from './components/SuiteHomePanel';
import type { AppLanguage, TenantOrganisation } from './types/domain';

const LoginScreen = lazy(() => import('./components/LoginScreen').then((m) => ({ default: m.LoginScreen })));
const RetailFlowWorkspacePanel = lazy(() =>
  import('./components/RetailFlowWorkspacePanel').then((m) => ({ default: m.RetailFlowWorkspacePanel }))
);

interface RetailFlowAppProps {
  orgOverrideForTests?: TenantOrganisation | null;
}

export default function RetailFlowCashierApp({ orgOverrideForTests }: RetailFlowAppProps = {}) {
  const { user, loading, demoMode, isSuperAdmin, companyName, switchDemoRole, logout } = useAuth();
  const [lang, setLang] = useState<AppLanguage>('hinglish');
  const [textSize, setTextSize] = useState<UserTextSize>('normal');
  const [toast, setToast] = useState<string | null>(null);
  const [currentTenantOrg, setCurrentTenantOrg] = useState<TenantOrganisation | null>(orgOverrideForTests ?? null);
  const [viewScreen, setViewScreen] = useState<'AUTO' | 'RETAIL' | 'SUITE_HOME'>(() => loadStandaloneRetailScreen());
  useEffect(() => { saveStandaloneRetailScreen(viewScreen); }, [viewScreen]);
  const [logoutWarningMsg, setLogoutWarningMsg] = useState<string | null>(null);

  const siteBrand = getCurrentSiteBrand('retailflow');
  const kiranaProducts = React.useMemo(() => buildKiranaDemoProducts(), []);
  const kiranaBatches = React.useMemo(() => buildKiranaDemoBatches(kiranaProducts), [kiranaProducts]);
  const demoKiranaOrg = React.useMemo<TenantOrganisation>(() => buildKiranaDemoTenantOrg(), []);
  const effectiveTenantOrg =
    orgOverrideForTests !== undefined
      ? orgOverrideForTests
      : demoMode || user?.tenantId === 'demo-kirana-annapurna'
        ? demoKiranaOrg
        : currentTenantOrg;

  useEffect(() => {
    if (!user) return;
    const saved = loadPerUserLanguageAndTextSize(user.uid, user.role);
    setLang(saved.language);
    setTextSize(saved.textSize);
    applyAccessibilityAttributes(saved.prefs);
  }, [user?.uid, user?.role]);

  // Subscribe to live tenant organisation in cloud mode (lazy import keeps initial boot <= 200 KB gz!)
  useEffect(() => {
    if (orgOverrideForTests !== undefined) {
      setCurrentTenantOrg(orgOverrideForTests);
      return;
    }
    if (!user || demoMode) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    void import('./lib/storageService').then(({ subscribeCurrentTenantOrg, updateTenantOrganisationInFirestore }) => {
      if (cancelled) return;
      unsub = subscribeCurrentTenantOrg(user.tenantId, (org) => {
        setCurrentTenantOrg(org);
        // Record site & version telemetry safely on first load for Owner/Manager
        if (org && (user.role === 'distributor_owner' || user.role === 'retail_owner')) {
          const updatedSummary = recordSiteActivityInSummary({
            existing: org.siteActivity,
            siteId: 'retailflow',
            siteOrigin: getCurrentSiteOrigin('retailflow'),
            appVersion: APP_VERSION_INFO.version,
            user: { uid: user.uid, displayName: user.displayName, role: user.role }
          });
          if (org.siteActivity?.appVersionBySite?.retailflow !== APP_VERSION_INFO.version) {
            void updateTenantOrganisationInFirestore({ ...org, siteActivity: updatedSummary }).catch(() => {});
          }
        }
      });
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [user?.uid, user?.tenantId, demoMode, orgOverrideForTests]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-emerald-50 p-6 text-xs font-bold text-emerald-900">
        {tUi(lang, 'ui_loading_retailflow_96bf')}
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<div className="p-8 text-center text-xs text-emerald-800">{tUi(lang, 'ui_loading_retailflow_sign_in_daf1')}</div>}>
        <LoginScreen siteModeOverride="retailflow" />
      </Suspense>
    );
  }

  const landing = resolveRetailSiteLanding({
    currentTenantOrg: effectiveTenantOrg,
    isSuperAdmin,
    demoMode
  });

  const effectiveView: 'RETAIL' | 'SUITE_HOME' | 'LOCKED' =
    landing.decision === 'RETAILFLOW_LOCKED'
      ? 'LOCKED'
      : viewScreen === 'SUITE_HOME'
        ? 'SUITE_HOME'
        : viewScreen === 'RETAIL'
          ? 'RETAIL'
          : landing.decision === 'SUITE_HOME_BOTH'
            ? 'SUITE_HOME'
            : 'RETAIL';

  const handleRequestEnable = async (_feature: string, title: string) => {
    setToast(`Your activation request for ${title} has been submitted.`);
  };

  return (
    <div data-testid="retailflow-standalone-shell" className="flex h-[100dvh] flex-col overflow-hidden overscroll-y-contain bg-emerald-50/40 text-slate-900">
      <header className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-emerald-200 bg-white px-3 py-2 shadow-sm sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
            <Store className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-slate-900">{companyName || siteBrand.appName}</p>
            <p className="text-[10px] font-bold text-emerald-800">
              {demoMode ? 'RetailFlow Practice Demo • Annapurna Kirana' : siteBrand.appName}{isSuperAdmin ? ` • v${APP_VERSION_INFO.version}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(landing.hasDistributionFlow || isSuperAdmin) && (
            <button
              type="button"
              data-testid="retailflow-site-suite-home-btn"
              onClick={() => setViewScreen((v) => (v === 'SUITE_HOME' ? 'RETAIL' : 'SUITE_HOME'))}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-extrabold text-emerald-900"
            >
              <Grid className="h-4 w-4" />
              <span>{effectiveView === 'SUITE_HOME' ? 'Open RetailFlow' : 'Suite Home'}</span>
            </button>
          )}
          <a
            href={DISTRIBUTIONFLOW_SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="retailflow-header-switch-df-link"
            title="Sessions are separate per site — sign in on DistributionFlow when switching."
            className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:bg-slate-100"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{tUi(lang, 'ui_open_in_distributionflow_55ca')}</span>
          </a>
          <OfflineReadyBadge lang={lang} />
          <UnifiedStatusDot
            lang={lang}
            isOnline={typeof navigator !== 'undefined' ? navigator.onLine : true}
            syncStatus={demoMode ? 'DEMO_LOCAL' : 'CLOUD_LIVE'}
            unsyncedBillsCount={getCachedRetailSummary(user.tenantId)?.pendingSyncCount ?? 0}
          />
          <ShowMeHowClipButton tab="retail" lang={lang} compact={true} />
          <PilotFeedbackWidget lang={lang} screen="retail-counter" product="RETAILFLOW" role={user.role} syncCloud={!demoMode} compact={true} />
          <SendDiagnosticsWhatsAppButton lang={lang} tenantId={user.tenantId} compact={true} />
          <button
            type="button"
            data-testid="per-user-text-size-btn"
            onClick={() => {
              const order: UserTextSize[] = ['normal', 'large', 'extra_large'];
              const nextSize = order[(order.indexOf(textSize) + 1) % order.length];
              setTextSize(nextSize);
              savePerUserLanguageAndTextSize(user.uid, user.role, { textSize: nextSize });
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-extrabold text-slate-900"
            title="Per-user text size"
          >
            {textSize === 'normal' ? 'A' : textSize === 'large' ? 'A+' : 'A++'}
          </button>
          <button
            type="button"
            data-testid="per-user-lang-btn"
            onClick={() => {
              const nextLang: 'en' | 'hinglish' = lang === 'en' ? 'hinglish' : 'en';
              setLang(nextLang);
              savePerUserLanguageAndTextSize(user.uid, user.role, { language: nextLang });
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800"
          >
            {lang === 'en' ? 'हिंदी' : 'EN'}
          </button>
          <button
            type="button"
            onClick={() => {
              const pend = getCachedRetailSummary(user.tenantId)?.pendingSyncCount ?? 0;
              const guard = evaluateUnsyncedBillsGuard(pend);
              if (guard.warnBeforeLogout) {
                setLogoutWarningMsg(lang === 'hinglish' ? guard.logoutWarningHinglish : guard.logoutWarningEn);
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

      <main className={`mx-auto flex w-full max-w-[1680px] min-h-0 flex-1 flex-col gap-2 px-2 py-2 sm:px-3 ${(effectiveView === 'SUITE_HOME' || effectiveView === 'LOCKED') ? 'overflow-y-auto rf-independent-scroll pb-8' : 'overflow-hidden'}`}>
        {isSuperAdmin && <AppUpdateNoticeBar tenantId={user.tenantId} lang={lang} />}
        {demoMode && (
          <div data-testid="retailflow-demo-practice-banner" className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-950">
            <span>
              {lang === 'hinglish' || lang === 'hi'
                ? 'डेमो मोड – अन्नपूर्णा किराना (अभ्यास डेटा — असली ग्राहक या पेमेंट नहीं)'
                : 'DEMO MODE – Annapurna Kirana & General Store (Practice Data — Not Real Sales)'}
            </span>
            <select
              aria-label="Switch RetailFlow Demo Role"
              data-testid="retailflow-demo-role-select"
              value={user.role}
              onChange={(e) => switchDemoRole(e.target.value as 'retail_owner' | 'retail_manager' | 'retail_cashier' | 'retail_delivery_boy')}
              className="min-h-[40px] rounded-xl border border-emerald-300 bg-white px-3 py-1 text-xs font-extrabold text-emerald-950"
            >
              <option value="retail_owner">{tUi(lang, 'ui_shop_owner_demo_9dfa')}</option>
              <option value="retail_manager">{tUi(lang, 'ui_shop_manager_demo_22d9')}</option>
              <option value="retail_cashier">{tUi(lang, 'ui_cashier_demo_129b')}</option>
              <option value="retail_delivery_boy">{tUi(lang, 'ui_delivery_boy_demo_3842')}</option>
            </select>
          </div>
        )}
        {toast && (
          <div role="status" className="shrink-0 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow">
            {toast}
          </div>
        )}

        {(effectiveView === 'SUITE_HOME' || effectiveView === 'LOCKED') ? (
          <SuiteHomePanel
            lang={lang}
            companyName={companyName || KIRANA_DEMO_COMPANY_SETTINGS.legalName}
            currentTenantOrg={effectiveTenantOrg}
            activeProduct="RETAILFLOW"
            currentSiteId="retailflow"
            onSelectProduct={(prodId) => {
              if (prodId === 'RETAILFLOW') {
                setViewScreen('RETAIL');
              } else if (typeof window !== 'undefined') {
                window.open(DISTRIBUTIONFLOW_SITE_URL, '_blank', 'noopener,noreferrer');
              }
            }}
            onAskVendorToEnable={handleRequestEnable}
          />
        ) : (
          <Suspense fallback={<div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center text-xs text-emerald-800">{tUi(lang, 'ui_opening_counter_pos_b044')}</div>}>
            <RetailFlowWorkspacePanel
              lang={lang}
              companyName={companyName || KIRANA_DEMO_COMPANY_SETTINGS.legalName}
              currentTenantOrg={effectiveTenantOrg}
              isSuperAdmin={isSuperAdmin}
              user={user}
              companySettings={KIRANA_DEMO_COMPANY_SETTINGS}
              products={kiranaProducts}
              batches={kiranaBatches}
              branches={KIRANA_DEMO_OUTLETS}
              outletId={KIRANA_DEMO_OUTLETS[0]?.id ?? 'shop-main-01'}
              isOnline={typeof navigator !== 'undefined' ? navigator.onLine : true}
              onAskVendorToEnable={handleRequestEnable}
              onNavigateTab={() => {}}
              onNotify={(m) => setToast(m)}
            />
          </Suspense>
        )}
      </main>

      {logoutWarningMsg && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="retailflow-safe-logout-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-extrabold text-rose-900">
              {lang === 'hinglish' || lang === 'hi' ? 'अधूरे बिल बाकी हैं — साइन आउट से पहले जाँचें' : 'Unsynced Bills Waiting — Check Before Signing Out'}
            </h3>
            <p className="text-sm font-semibold text-slate-700">{logoutWarningMsg}</p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="retailflow-logout-cancel-btn"
                onClick={() => setLogoutWarningMsg(null)}
                className="min-h-[48px] rounded-xl bg-emerald-700 px-4 py-2 text-sm font-extrabold text-white"
              >
                {lang === 'hinglish' || lang === 'hi' ? 'रुकें और पहले Sync करें' : 'Stay & Sync First'}
              </button>
              <button
                type="button"
                data-testid="retailflow-logout-confirm-btn"
                onClick={() => { setLogoutWarningMsg(null); void logout(); }}
                className="min-h-[48px] rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-bold text-rose-800"
              >
                {lang === 'hinglish' || lang === 'hi' ? 'फिर भी बाहर जाएँ' : 'Sign Out Anyway'}
              </button>
            </div>
          </div>
        </div>
      )}

      <UndoActionBanner lang={lang} />
      <footer className="mt-6 border-t border-emerald-200 py-3 text-center text-[11px] font-medium text-slate-600">
        {siteBrand.appName} ({siteBrand.hostLabel}){isSuperAdmin ? ` • ${APP_VERSION_INFO.exportFooter}` : ''}
      </footer>
    </div>
  );
}
