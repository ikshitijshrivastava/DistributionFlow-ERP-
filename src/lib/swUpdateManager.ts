const DRAFT_PREFIXES = ['distflow_draft_v1_', 'distflow_form_autosave_v60_'];
const RELOAD_GUARD_KEY = 'distflow_sw_reloaded_v60';

/** Checks if ANY unsaved billing, purchase, cart, or day-close draft is currently open on this device. */
export function hasAnyUnsavedDraftAnywhere(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && DRAFT_PREFIXES.some((p) => k.startsWith(p))) {
        return true;
      }
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

let waitingWorkerRef: ServiceWorker | null = null;
let watcherInstalled = false;

function activateWaitingWorker(worker: ServiceWorker): void {
  try {
    worker.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    // ignore postMessage errors
  }
}

function handleWaitingWorker(worker: ServiceWorker): void {
  waitingWorkerRef = worker;
  // On Login screen or whenever NO unsaved draft is open, apply update immediately so browser never stays stuck on old v56/cached HTML!
  if (!hasAnyUnsavedDraftAnywhere()) {
    activateWaitingWorker(worker);
    return;
  }
  // Draft is open -> defer reload and notify AppUpdateNoticeBar to show "Update available" once draft clears!
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('distflow-sw-update-waiting'));
  }
}

/**
 * Watches the PWA Service Worker registration:
 * - Checks for a newer deployment on boot and whenever the tab becomes visible.
 * - Immediately promotes a waiting SW when no unsaved draft is open (fixes stuck old versions on Login screen).
 * - Defers activation and notifies AppUpdateNoticeBar when a draft is open.
 */
export function installSwUpdateWatcher(): void {
  if (watcherInstalled || typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  watcherInstalled = true;

  let refreshing = false;
  navigator.serviceWorker.addEventListener?.('controllerchange', () => {
    if (refreshing) return;
    // Prevent any infinite reload loop within a 10-second window
    try {
      const lastMs = Number(window.sessionStorage?.getItem(RELOAD_GUARD_KEY) || '0');
      if (Date.now() - lastMs < 10_000) return;
      window.sessionStorage?.setItem(RELOAD_GUARD_KEY, String(Date.now()));
    } catch {
      // ignore sessionStorage errors
    }
    refreshing = true;
    window.location.reload();
  });

  const wireRegistration = (reg: ServiceWorkerRegistration | undefined) => {
    if (!reg) return;
    if (reg.waiting) {
      handleWaitingWorker(reg.waiting);
    }
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          handleWaitingWorker(installing);
        }
      });
    });
    void reg.update().catch(() => {});
  };

  void navigator.serviceWorker.getRegistration?.().then(wireRegistration).catch(() => {});

  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void navigator.serviceWorker.getRegistration?.().then((reg) => {
        if (reg?.waiting) handleWaitingWorker(reg.waiting);
        void reg?.update().catch(() => {});
      }).catch(() => {});
    }
  });
}

/** Explicitly activates any waiting Service Worker (called by "Tap to Refresh" button) and reloads cleanly. */
export async function applyPendingSwUpdateNow(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration?.();
      const target = waitingWorkerRef ?? reg?.waiting ?? null;
      if (target) {
        activateWaitingWorker(target);
        // Fallback reload in case controllerchange doesn't fire within 800ms
        window.setTimeout(() => window.location.reload(), 800);
        return;
      }
      await reg?.update().catch(() => {});
    }
  } catch {
    // ignore and reload directly
  }
  window.location.reload();
}
