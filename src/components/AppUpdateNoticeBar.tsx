import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppLanguage, PlatformCommercialConfig } from '../types/domain';
import { APP_VERSION_INFO, isVersionNewer } from '../lib/appVersion';
import { hasAnyUnsavedDraft } from '../lib/draftPersistenceEngine';
import { applyPendingSwUpdateNow } from '../lib/swUpdateManager';

interface Props {
  tenantId: string;
  lang: AppLanguage;
  platformConfig?: PlatformCommercialConfig | null;
  forceUpdateAvailable?: boolean;
  hasUnsavedDraftOverride?: boolean;
  onRefreshNow?: () => void;
}

export const AppUpdateNoticeBar: React.FC<Props> = ({
  tenantId,
  lang,
  platformConfig,
  forceUpdateAvailable = false,
  hasUnsavedDraftOverride,
  onRefreshNow
}) => {
  const isHi = lang === 'hinglish' || lang === 'hi';
  const [swUpdateDetected, setSwUpdateDetected] = useState(false);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onControllerChange = () => setSwUpdateDetected(true);
    const onSwWaiting = () => setSwUpdateDetected(true);
    navigator.serviceWorker.addEventListener?.('controllerchange', onControllerChange);
    window.addEventListener('distflow-sw-update-waiting', onSwWaiting);
    return () => {
      navigator.serviceWorker.removeEventListener?.('controllerchange', onControllerChange);
      window.removeEventListener('distflow-sw-update-waiting', onSwWaiting);
    };
  }, []);

  const remoteNewer = isVersionNewer(platformConfig?.latestAppVersion, APP_VERSION_INFO.version);
  const updateAvailable = forceUpdateAvailable || swUpdateDetected || remoteNewer;
  if (!updateAvailable) return null;

  // Only show the refresh bar AFTER any unsaved billing/purchase draft is safely cleared/saved!
  const unsavedDraftActive =
    typeof hasUnsavedDraftOverride === 'boolean'
      ? hasUnsavedDraftOverride
      : hasAnyUnsavedDraft(tenantId);

  if (unsavedDraftActive) return null;

  const targetVer = platformConfig?.latestAppVersion || 'new version';

  const handleRefresh = () => {
    if (onRefreshNow) {
      onRefreshNow();
      return;
    }
    void applyPendingSwUpdateNow();
  };

  return (
    <div
      role="status"
      data-testid="app-update-notice-bar"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-indigo-300 bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-md print:hidden"
    >
      <span className="flex items-center gap-2">
        <RefreshCw className="h-4 w-4 shrink-0" />
        <span>
          {isHi
            ? `नया अपडेट उपलब्ध है (${targetVer}) — ताज़ा करने के लिए यहाँ टैप करें`
            : `Update available (${targetVer}) – tap to refresh`}
        </span>
      </span>
      <button
        type="button"
        data-testid="app-update-refresh-btn"
        onClick={handleRefresh}
        className="min-h-[44px] rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-indigo-700 shadow-sm hover:bg-indigo-50"
      >
        {isHi ? 'अभी Refresh करें' : 'Tap to Refresh'}
      </button>
    </div>
  );
};
