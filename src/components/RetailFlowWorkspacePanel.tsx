import React, { useState } from 'react';
import { CheckCircle2, Download, Lock, Send, ShieldCheck, Store, WifiOff } from 'lucide-react';
import { AppLanguage, SaasFeatureFlag, TenantOrganisation } from '../types/domain';
import { getModulesForProduct } from '../lib/productCatalogue';
import { isFlagEntitled } from '../lib/entitlementsEngine';
import { AppTabId } from '../lib/helpIndex';

interface Props {
  lang: AppLanguage;
  companyName: string;
  currentTenantOrg: TenantOrganisation | null;
  isSuperAdmin?: boolean;
  onAskVendorToEnable: (feature: SaasFeatureFlag, moduleTitle: string) => Promise<void> | void;
  onNavigateTab: (tab: AppTabId) => void;
  onExportData?: () => void;
}

export const RetailFlowWorkspacePanel: React.FC<Props> = ({
  lang,
  companyName,
  currentTenantOrg,
  isSuperAdmin = false,
  onAskVendorToEnable,
  onNavigateTab,
  onExportData
}) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  const retailModules = getModulesForProduct('RETAILFLOW');

  const isModEnabled = (modId: SaasFeatureFlag) =>
    isSuperAdmin || isFlagEntitled(currentTenantOrg, modId);

  return (
    <div data-testid="retailflow-workspace-panel" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
              RetailFlow • {companyName}
            </span>
            <h1 className="mt-1 text-base font-extrabold text-slate-900 sm:text-lg">
              {isHi ? 'RetailFlow दुकान काउंटर Suite' : 'RetailFlow Counter & Shop Suite'}
            </h1>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'Offline-first billing (कभी नहीं रुकती), printed MRP सुरक्षा और साझा Items, Stock व GST कोर।'
                : 'Offline-first device-saved billing, printed MRP protection, and shared Items, Parties, Stock & GST core.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {onExportData && (
            <button
              type="button"
              data-testid="retailflow-export-data-btn"
              onClick={onExportData}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              <Download className="h-4 w-4" />
              <span>{isHi ? 'डेटा Export करें' : 'Export Data'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="retailflow-open-reports-btn"
            onClick={() => onNavigateTab('analytics')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <span>{isHi ? 'Reports Hub खोलें' : 'Open Reports Hub'}</span>
          </button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <p>
            <strong>{isHi ? 'कभी न रुकने वाली Billing:' : 'Unstoppable Device-First Billing:'}</strong>{' '}
            {isHi
              ? 'हर रिटेल bill पहले डिवाइस पर सेव होता है और idempotency key के साथ बाद में sync होता है।'
              : 'Bills save on your device first and sync later with an idempotency key (~3 Firestore writes/bill).'}
          </p>
        </div>
        <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
          <p>
            <strong>{isHi ? 'Printed MRP सुरक्षा:' : 'Printed MRP Guard:'}</strong>{' '}
            {isHi
              ? 'पैक्ड आइटम कभी भी printed MRP से ऊपर नहीं बिकता जब तक कारण दर्ज न हो।'
              : 'Packaged items are never sold above printed MRP without a recorded exception.'}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {retailModules.map((mod) => {
          const enabled = isModEnabled(mod.id);
          return (
            <div
              key={mod.id}
              data-testid={`retail-module-card-${mod.id}`}
              className={`flex flex-col justify-between rounded-2xl border-2 p-4 text-xs transition ${
                enabled ? 'border-emerald-200 bg-white shadow-sm' : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-extrabold text-slate-900">{isHi ? mod.labelHinglish : mod.labelEn}</p>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {enabled ? <CheckCircle2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    {enabled ? (isHi ? 'चालू' : 'Active') : (isHi ? 'बंद' : 'Locked')}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  {isHi ? mod.descriptionHinglish : mod.descriptionEn}
                </p>
              </div>

              <div className="mt-3 pt-2 border-t border-slate-100">
                {enabled ? (
                  <button
                    type="button"
                    data-testid={`retail-module-open-${mod.id}`}
                    onClick={() => onNavigateTab(mod.id === 'RETAIL_REPORTS' ? 'analytics' : mod.id === 'RETAIL_MULTI_OUTLET' ? 'masters' : 'billing')}
                    className="min-h-[44px] w-full rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    {isHi ? 'खोलें' : 'Open Shared Core'}
                  </button>
                ) : requested[mod.id] ? (
                  <p className="text-center text-[11px] font-bold text-emerald-700 py-2">
                    {isHi ? 'Vendor को अनुरोध भेजा गया' : 'Requested from Vendor'}
                  </p>
                ) : (
                  <button
                    type="button"
                    data-testid={`retail-module-ask-${mod.id}`}
                    onClick={() => {
                      void onAskVendorToEnable(mod.id, mod.labelEn);
                      setRequested((prev) => ({ ...prev, [mod.id]: true }));
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isHi ? 'Vendor से चालू करवाएँ' : 'Ask vendor to enable'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
