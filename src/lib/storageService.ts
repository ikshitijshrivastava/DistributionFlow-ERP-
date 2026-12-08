import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { OfflineOrderItem, UserProfile } from '../types/domain';

const LOCAL_PREFIX = 'distflow_erp_v7';

export function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function loadLocalState<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}_${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveLocalState<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${LOCAL_PREFIX}_${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private-mode errors gracefully
  }
}

export function clearLocalTenantState(tenantId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const prefix = `${LOCAL_PREFIX}_${tenantId}_`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

export function loadOfflineOrderQueue(tenantId: string): OfflineOrderItem[] {
  return loadLocalState<OfflineOrderItem[]>(`${tenantId}_sfa_offline_queue`, []);
}

export function saveOfflineOrderQueue(tenantId: string, queue: OfflineOrderItem[]): void {
  saveLocalState(`${tenantId}_sfa_offline_queue`, queue);
}

export async function provisionTenantInFirestore(
  user: UserProfile,
  companyName?: string
): Promise<boolean> {
  if (!isFirebaseConfigured || !db) return false;
  try {
    const tenantRef = doc(db, 'tenants', user.tenantId);
    const userRef = doc(db, 'tenants', user.tenantId, 'users', user.uid);
    const existingUser = await getDoc(userRef);

    if (!existingUser.exists()) {
      await setDoc(
        tenantRef,
        stripUndefined({
          tenantId: user.tenantId,
          companyName: companyName?.trim() || `${user.displayName} Distributors`,
          ownerUid: user.uid,
          ownerEmail: user.email,
          stateCode: '29',
          planId: 'TRIAL',
          status: 'ACTIVE',
          createdAt: new Date().toISOString()
        }),
        { merge: true }
      );

      await setDoc(userRef, stripUndefined({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        role: 'distributor_owner',
        tenantId: user.tenantId,
        branchIds: user.branchIds,
        territoryIds: user.territoryIds,
        active: true,
        createdAt: new Date().toISOString()
      }));
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadFirestoreCollection<T>(
  tenantId: string,
  collectionName: string
): Promise<T[] | null> {
  if (!isFirebaseConfigured || !db) return null;
  try {
    const snap = await getDocs(collection(db, 'tenants', tenantId, collectionName));
    if (snap.empty) return [];
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch {
    return null;
  }
}

export async function upsertFirestoreDoc<T extends { id: string }>(
  tenantId: string,
  collectionName: string,
  record: T
): Promise<boolean> {
  if (!isFirebaseConfigured || !db) return false;
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, collectionName, record.id),
      stripUndefined(record),
      { merge: true }
    );
    return true;
  } catch {
    return false;
  }
}

export async function upsertFirestoreBatch<T extends { id: string }>(
  tenantId: string,
  collectionName: string,
  records: T[]
): Promise<void> {
  if (!isFirebaseConfigured || !db || records.length === 0) return;
  await Promise.all(records.map((r) => upsertFirestoreDoc(tenantId, collectionName, r)));
}
