import { useEffect, useRef, useState } from 'react';
import {
  clearGenericFormDraft,
  loadGenericFormDraft,
  saveGenericFormDraft
} from '../lib/draftPersistenceEngine';

export function useFormAutoSave<T>(input: {
  tenantId: string;
  formId: string;
  value: T;
  enabled?: boolean;
  debounceMs?: number;
}): {
  restoredDraft: T | null;
  lastSavedAt: string | null;
  clearSavedDraft: () => void;
  dismissRestoredDraft: () => void;
} {
  const { tenantId, formId, value, enabled = true, debounceMs = 250 } = input;
  const [restoredDraft, setRestoredDraft] = useState<T | null>(() => {
    const loaded = loadGenericFormDraft<T>(tenantId, formId);
    return loaded ? loaded.data : null;
  });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const firstRenderRef = useRef(true);

  useEffect(() => {
    if (!enabled) return;
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const env = saveGenericFormDraft(tenantId, formId, value);
      setLastSavedAt(env.savedAt);
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [tenantId, formId, value, enabled, debounceMs]);

  return {
    restoredDraft,
    lastSavedAt,
    clearSavedDraft: () => {
      clearGenericFormDraft(tenantId, formId);
      setRestoredDraft(null);
      setLastSavedAt(null);
    },
    dismissRestoredDraft: () => setRestoredDraft(null)
  };
}
