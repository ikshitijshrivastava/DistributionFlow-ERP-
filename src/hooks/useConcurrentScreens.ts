import { useEffect, useState } from 'react';

const STORAGE_KEY_PREFIX = 'distflow_active_screens_';
const STALE_MS = 12000;
const HEARTBEAT_MS = 4000;

interface ScreenLease {
  screenId: string;
  lastSeen: number;
}

/**
 * Tracks active simultaneous browser screens/tabs for a tenant using localStorage heartbeats
 * (zero paid infrastructure; releases lease automatically on tab close).
 */
export function useConcurrentScreens(tenantId: string | undefined): number {
  const [activeScreens, setActiveScreens] = useState<number>(1);

  useEffect(() => {
    if (!tenantId || typeof window === 'undefined' || !window.localStorage) {
      setActiveScreens(1);
      return;
    }

    const storageKey = `${STORAGE_KEY_PREFIX}${tenantId}`;
    const screenId = `scr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const readFresh = (): ScreenLease[] => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return [];
        const parsed = JSON.parse(raw) as ScreenLease[];
        const now = Date.now();
        return Array.isArray(parsed)
          ? parsed.filter((l) => l && typeof l.screenId === 'string' && now - l.lastSeen < STALE_MS)
          : [];
      } catch {
        return [];
      }
    };

    const beat = () => {
      try {
        const now = Date.now();
        const fresh = readFresh().filter((l) => l.screenId !== screenId);
        const next = [...fresh, { screenId, lastSeen: now }];
        window.localStorage.setItem(storageKey, JSON.stringify(next));
        setActiveScreens(next.length);
      } catch {
        setActiveScreens(1);
      }
    };

    const release = () => {
      try {
        const remaining = readFresh().filter((l) => l.screenId !== screenId);
        window.localStorage.setItem(storageKey, JSON.stringify(remaining));
      } catch {
        // Ignore
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setActiveScreens(Math.max(1, readFresh().length));
      }
    };

    beat();
    const timer = window.setInterval(beat, HEARTBEAT_MS);
    window.addEventListener('storage', onStorage);
    window.addEventListener('beforeunload', release);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeunload', release);
      release();
    };
  }, [tenantId]);

  return activeScreens;
}
