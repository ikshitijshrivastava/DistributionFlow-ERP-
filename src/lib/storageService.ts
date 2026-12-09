import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
  type Unsubscribe
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import {
  CompanySettings,
  OfflineOrderItem,
  TenantInvite,
  UserProfile
} from '../types/domain';
import { createCleanTenantBootstrap, validateInviteCode } from './teamCompanyEngine';

const LOCAL_PREFIX = 'distflow_erp_v8';

export interface PendingSyncItem {
  id: string;
  collectionName: string;
  docId: string;
  record: Record<string, unknown>;
  lastError: string;
  failedAt: string;
}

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

export function loadOfflineOrderQueue(tenantId: string): OfflineOrderItem[] {
  return loadLocalState<OfflineOrderItem[]>(`${tenantId}_sfa_offline_queue`, []);
}

export function saveOfflineOrderQueue(tenantId: string, queue: OfflineOrderItem[]): void {
  saveLocalState(`${tenantId}_sfa_offline_queue`, queue);
}

export function loadPendingSyncQueue(tenantId: string): PendingSyncItem[] {
  return loadLocalState<PendingSyncItem[]>(`${tenantId}_pending_cloud_sync`, []);
}

export function savePendingSyncQueue(tenantId: string, queue: PendingSyncItem[]): void {
  saveLocalState(`${tenantId}_pending_cloud_sync`, queue);
}

/**
 * Resolves a real Firebase user's locked tenantId and role from Firestore.
 */
export async function resolveUserProfileFromFirestore(
  uid: string,
  email: string,
  displayName: string
): Promise<{ profile: UserProfile; companyName: string } | null> {
  if (!isFirebaseConfigured || !db) return null;
  try {
    const dirSnap = await getDoc(doc(db, 'user_directory', uid));
    if (dirSnap.exists()) {
      const dirData = dirSnap.data() as { tenantId?: string };
      if (dirData.tenantId) {
        const userSnap = await getDoc(doc(db, 'tenants', dirData.tenantId, 'users', uid));
        if (userSnap.exists()) {
          const uData = userSnap.data() as UserProfile;
          const compSnap = await getDoc(doc(db, 'tenants', dirData.tenantId, 'settings', 'company'));
          const compName = compSnap.exists()
            ? ((compSnap.data() as Partial<CompanySettings>).legalName || 'My Distribution Workspace')
            : 'My Distribution Workspace';
          return { profile: uData, companyName: compName };
        }
      }
    }

    // Legacy fallback: check default tenant-${uid.slice(0,8)}
    const fallbackTenantId = `tenant-${uid.slice(0, 8)}`;
    const legacyUserSnap = await getDoc(doc(db, 'tenants', fallbackTenantId, 'users', uid));
    if (legacyUserSnap.exists()) {
      const uData = legacyUserSnap.data() as UserProfile;
      await setDoc(doc(db, 'user_directory', uid), { tenantId: fallbackTenantId, uid }, { merge: true });
      const compSnap = await getDoc(doc(db, 'tenants', fallbackTenantId, 'settings', 'company'));
      const compName = compSnap.exists()
        ? ((compSnap.data() as Partial<CompanySettings>).legalName || `${displayName} Distributors`)
        : `${displayName} Distributors`;
      return { profile: uData, companyName: compName };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Provisions a brand-new clean distributor tenant for a first-time Owner signup.
 */
export async function provisionOwnerTenantInFirestore(
  uid: string,
  email: string,
  displayName: string,
  companyName: string
): Promise<{ profile: UserProfile; companyName: string }> {
  const tenantId = `tenant-${uid.slice(0, 8)}`;
  const cleanCompany = companyName.trim() || `${displayName} Distributors`;
  const profile: UserProfile = {
    uid,
    email,
    displayName,
    role: 'distributor_owner',
    tenantId,
    branchIds: ['br-hq-01'],
    territoryIds: ['HQ'],
    active: true
  };

  if (!isFirebaseConfigured || !db) {
    return { profile, companyName: cleanCompany };
  }

  const bootstrap = createCleanTenantBootstrap(tenantId, cleanCompany, uid, displayName, email, '29');

  await setDoc(
    doc(db, 'tenants', tenantId),
    stripUndefined({
      tenantId,
      companyName: cleanCompany,
      ownerUid: uid,
      ownerEmail: email,
      stateCode: '29',
      planId: 'TRIAL',
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    }),
    { merge: true }
  );

  await setDoc(doc(db, 'tenants', tenantId, 'users', uid), stripUndefined(profile));
  await setDoc(doc(db, 'user_directory', uid), { uid, tenantId, email, role: 'distributor_owner' }, { merge: true });
  await setDoc(doc(db, 'tenants', tenantId, 'settings', 'company'), stripUndefined(bootstrap.companySettings), { merge: true });
  await setDoc(doc(db, 'tenants', tenantId, 'branches', bootstrap.branches[0].id), stripUndefined(bootstrap.branches[0]), { merge: true });
  await setDoc(doc(db, 'tenants', tenantId, 'audit_logs', bootstrap.auditLogs[0].id), stripUndefined(bootstrap.auditLogs[0]));

  return { profile, companyName: cleanCompany };
}

/**
 * Redeems a staff Invite Code to join an existing distributor tenant with the invite's locked role.
 */
export async function joinTenantWithInviteCode(
  uid: string,
  email: string,
  displayName: string,
  rawCode: string
): Promise<{ profile: UserProfile; companyName: string }> {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Cloud Firestore is required to redeem team invite codes.');
  }
  const code = rawCode.trim().toUpperCase();
  const inviteRef = doc(db, 'tenant_invites', code);
  const inviteSnap = await getDoc(inviteRef);
  const invite = inviteSnap.exists() ? (inviteSnap.data() as TenantInvite) : null;

  const check = validateInviteCode(invite);
  if (!check.valid || !invite) {
    throw new Error(check.reason || 'Invalid invite code.');
  }

  const profile: UserProfile & { inviteCode: string } = {
    uid,
    email,
    displayName,
    role: invite.role,
    tenantId: invite.tenantId,
    branchIds: invite.branchIds.length > 0 ? invite.branchIds : ['br-hq-01'],
    territoryIds: [],
    active: true,
    inviteCode: code
  };

  // Write user doc first (security rule validates active invite code)
  await setDoc(doc(db, 'tenants', invite.tenantId, 'users', uid), stripUndefined(profile));
  // Mark invite as redeemed
  await setDoc(
    inviteRef,
    { active: false, usedByUid: uid, usedByEmail: email, usedAt: new Date().toISOString() },
    { merge: true }
  );
  await setDoc(
    doc(db, 'user_directory', uid),
    { uid, tenantId: invite.tenantId, email, role: invite.role },
    { merge: true }
  );

  return { profile, companyName: invite.companyName };
}

export async function createTenantInviteInFirestore(invite: TenantInvite): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db) return { ok: true };
  try {
    await setDoc(doc(db, 'tenant_invites', invite.code), stripUndefined(invite));
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create invite.' };
  }
}

export async function revokeTenantInviteInFirestore(code: string): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db) return { ok: true };
  try {
    await setDoc(doc(db, 'tenant_invites', code), { active: false }, { merge: true });
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to revoke invite.' };
  }
}

export function subscribeTenantInvites(
  tenantId: string,
  onData: (invites: TenantInvite[]) => void,
  onError?: (err: string) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) return () => {};
  const q = query(collection(db, 'tenant_invites'), where('tenantId', '==', tenantId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as TenantInvite);
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (err) => onError?.(err.message)
  );
}

/**
 * Atomic sequential GST Invoice number generator using Firestore runTransaction.
 */
export async function allocateNextInvoiceNumber(
  tenantId: string,
  prefix: string,
  fallbackNextSeq: number,
  liveCloud: boolean
): Promise<string> {
  const cleanPrefix = prefix.trim() || 'INV/26-27/';
  if (!liveCloud || !isFirebaseConfigured || !db) {
    return `${cleanPrefix}${String(fallbackNextSeq).padStart(3, '0')}`;
  }

  try {
    const counterRef = doc(db, 'tenants', tenantId, 'settings', 'counters');
    const nextNumber = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const currentSeq = snap.exists() ? Number((snap.data() as { lastInvoiceSeq?: number }).lastInvoiceSeq ?? 0) : 0;
      const nextSeq = Math.max(currentSeq + 1, fallbackNextSeq);
      tx.set(counterRef, { lastInvoiceSeq: nextSeq, updatedAt: new Date().toISOString() }, { merge: true });
      return nextSeq;
    });
    return `${cleanPrefix}${String(nextNumber).padStart(3, '0')}`;
  } catch {
    return `${cleanPrefix}${String(fallbackNextSeq).padStart(3, '0')}`;
  }
}

export function subscribeFirestoreCollection<T>(
  tenantId: string,
  collectionName: string,
  onData: (items: T[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) return () => {};
  return onSnapshot(
    collection(db, 'tenants', tenantId, collectionName),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
      onData(items);
    },
    (err) => {
      onError?.(`Real-time sync error (${collectionName}): ${err.message}`);
    }
  );
}

export function subscribeFirestoreDoc<T>(
  tenantId: string,
  collectionName: string,
  docId: string,
  onData: (item: T | null) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) return () => {};
  return onSnapshot(
    doc(db, 'tenants', tenantId, collectionName, docId),
    (snap) => {
      if (snap.exists()) {
        onData({ id: snap.id, ...(snap.data() as Record<string, unknown>) } as T);
      } else {
        onData(null);
      }
    },
    (err) => {
      onError?.(`Real-time settings sync error: ${err.message}`);
    }
  );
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
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db) return { ok: true };
  try {
    await setDoc(
      doc(db, 'tenants', tenantId, collectionName, record.id),
      stripUndefined(record),
      { merge: true }
    );
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Cloud write failed.';
    return { ok: false, error: msg };
  }
}

export async function upsertFirestoreBatch<T extends { id: string }>(
  tenantId: string,
  collectionName: string,
  records: T[]
): Promise<{ ok: boolean; errors: string[] }> {
  if (!isFirebaseConfigured || !db || records.length === 0) return { ok: true, errors: [] };
  const results = await Promise.all(records.map((r) => upsertFirestoreDoc(tenantId, collectionName, r)));
  const errors = results.filter((r) => !r.ok).map((r) => r.error || 'Write error');
  return { ok: errors.length === 0, errors };
}
