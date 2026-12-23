import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { recordFirestoreReads, recordFirestoreWrites } from './sparkQuotaEngine';
import type {
  B2bAuditLogEntry,
  B2bBusinessConnection,
  B2bBusinessInvitation,
  B2bCatalogItem,
  B2bPriceList,
  B2bConsolidatedDispatchBatch,
  B2bDigitalClaim,
  B2bLinkedCreditNote,
  B2bLinkedInvoice,
  B2bPaymentSettlement,
  B2bSharedOrder,
  B2bSharedReconciliationRecord,
  B2bTradeScheme
} from '../types/domain';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export async function saveB2bInvitationInFirestore(
  invitation: B2bBusinessInvitation
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db) return { ok: true };
  if (invitation.dataMode !== 'LIVE') return { ok: true }; // Never push DEMO_SANDBOX to live Firestore
  try {
    await setDoc(doc(db, 'b2b_invitations', invitation.inviteCode), stripUndefined(invitation));
    recordFirestoreWrites(invitation.initiatorTenantId, 1);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save B2B invitation.' };
  }
}

export async function fetchB2bInvitationByCode(
  inviteCode: string
): Promise<B2bBusinessInvitation | null> {
  if (!isFirebaseConfigured || !db) return null;
  const clean = inviteCode.trim().toUpperCase();
  if (!clean) return null;
  try {
    const snap = await getDoc(doc(db, 'b2b_invitations', clean));
    recordFirestoreReads('b2b', 1);
    if (!snap.exists()) return null;
    return snap.data() as B2bBusinessInvitation;
  } catch {
    return null;
  }
}

export async function commitB2bConnectionApprovalInFirestore(input: {
  invitation: B2bBusinessInvitation;
  connection?: B2bBusinessConnection;
  auditLog: B2bAuditLogEntry;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db) return { ok: true };
  if (input.invitation.dataMode !== 'LIVE') return { ok: true };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'b2b_invitations', input.invitation.inviteCode), stripUndefined(input.invitation));
    if (input.connection) {
      batch.set(doc(db, 'b2b_connections', input.connection.id), stripUndefined(input.connection));
    }
    batch.set(doc(db, 'b2b_audit_logs', input.auditLog.id), stripUndefined(input.auditLog));
    await batch.commit();
    recordFirestoreWrites(input.auditLog.actorTenantId, input.connection ? 3 : 2);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to finalize B2B connection.' };
  }
}

export async function saveB2bConnectionUpdateInFirestore(input: {
  connection: B2bBusinessConnection;
  auditLog: B2bAuditLogEntry;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db) return { ok: true };
  if (input.connection.dataMode !== 'LIVE') return { ok: true };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'b2b_connections', input.connection.id), stripUndefined(input.connection));
    batch.set(doc(db, 'b2b_audit_logs', input.auditLog.id), stripUndefined(input.auditLog));
    await batch.commit();
    recordFirestoreWrites(input.auditLog.actorTenantId, 2);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update B2B connection.' };
  }
}

export function subscribeB2bConnectionsForTenant(
  tenantId: string,
  role: 'DISTRIBUTOR' | 'RETAILER',
  onData: (rows: B2bBusinessConnection[]) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  const q = query(collection(db, 'b2b_connections'), where(field, '==', tenantId));
  return onSnapshot(
    q,
    (snap) => {
      recordFirestoreReads(tenantId, Math.max(1, snap.size));
      onData(snap.docs.map((d) => ({ ...(d.data() as B2bBusinessConnection), id: d.id })));
    },
    () => {}
  );
}


export async function saveB2bCatalogItemsBatchInFirestore(
  items: B2bCatalogItem[]
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || items.length === 0) return { ok: true };
  const liveItems = items.filter((i) => i.dataMode === 'LIVE');
  if (liveItems.length === 0) return { ok: true };
  try {
    const batch = writeBatch(db);
    for (const item of liveItems) {
      // Never write confidential distributorCostPrice into shared cross-party catalog docs!
      const { distributorCostPrice: _cost, ...publicItem } = item;
      void _cost;
      batch.set(doc(db, 'b2b_catalog_items', item.id), stripUndefined(publicItem));
    }
    await batch.commit();
    recordFirestoreWrites(liveItems[0].distributorTenantId, liveItems.length);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to publish B2B catalog items.' };
  }
}

export async function saveB2bPriceListInFirestore(
  priceList: B2bPriceList
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || priceList.dataMode !== 'LIVE') return { ok: true };
  try {
    await setDoc(doc(db, 'b2b_price_lists', priceList.id), stripUndefined(priceList));
    recordFirestoreWrites(priceList.distributorTenantId, 1);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save B2B price list.' };
  }
}

export async function saveB2bTradeSchemeInFirestore(
  scheme: B2bTradeScheme
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || scheme.dataMode !== 'LIVE') return { ok: true };
  try {
    await setDoc(doc(db, 'b2b_schemes', scheme.id), stripUndefined(scheme));
    recordFirestoreWrites(scheme.distributorTenantId, 1);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save B2B scheme.' };
  }
}


export async function saveB2bOrderInFirestore(
  order: B2bSharedOrder
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || order.dataMode !== 'LIVE') return { ok: true };
  try {
    await setDoc(doc(db, 'b2b_orders', order.id), stripUndefined(order));
    recordFirestoreWrites(order.distributorTenantId, 1);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to sync B2B order.' };
  }
}

export function subscribeB2bOrdersForTenant(
  tenantId: string,
  role: 'DISTRIBUTOR' | 'RETAILER',
  onData: (rows: B2bSharedOrder[]) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  const q = query(collection(db, 'b2b_orders'), where(field, '==', tenantId));
  return onSnapshot(
    q,
    (snap) => {
      recordFirestoreReads(tenantId, Math.max(1, snap.size));
      onData(snap.docs.map((d) => ({ ...(d.data() as B2bSharedOrder), id: d.id })));
    },
    () => {}
  );
}


export async function saveB2bLinkedInvoiceInFirestore(input: {
  invoice: B2bLinkedInvoice;
  updatedOrder: B2bSharedOrder;
  reconciliation?: B2bSharedReconciliationRecord;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || input.invoice.dataMode !== 'LIVE') return { ok: true };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'b2b_invoices', input.invoice.id), stripUndefined(input.invoice));
    batch.set(doc(db, 'b2b_orders', input.updatedOrder.id), stripUndefined(input.updatedOrder));
    if (input.reconciliation) {
      batch.set(doc(db, 'b2b_reconciliation', input.reconciliation.transactionRef), stripUndefined(input.reconciliation));
    }
    await batch.commit();
    recordFirestoreWrites(input.invoice.distributorTenantId, input.reconciliation ? 3 : 2);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to sync B2B linked invoice.' };
  }
}

export async function saveB2bPaymentSettlementInFirestore(input: {
  payment: B2bPaymentSettlement;
  updatedInvoice: B2bLinkedInvoice;
  updatedOrder: B2bSharedOrder;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || input.payment.dataMode !== 'LIVE') return { ok: true };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'b2b_payments', input.payment.id), stripUndefined(input.payment));
    batch.set(doc(db, 'b2b_invoices', input.updatedInvoice.id), stripUndefined(input.updatedInvoice));
    batch.set(doc(db, 'b2b_orders', input.updatedOrder.id), stripUndefined(input.updatedOrder));
    await batch.commit();
    recordFirestoreWrites(input.payment.recordedByTenantId, 3);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to sync B2B payment settlement.' };
  }
}


export async function saveB2bClaimInFirestore(input: {
  claim: B2bDigitalClaim;
  creditNote?: B2bLinkedCreditNote;
  updatedInvoice?: B2bLinkedInvoice;
  replacementOrder?: B2bSharedOrder;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || input.claim.dataMode !== 'LIVE') return { ok: true };
  try {
    const batch = writeBatch(db);
    let writes = 1;
    batch.set(doc(db, 'b2b_claims', input.claim.id), stripUndefined(input.claim));
    if (input.updatedInvoice) {
      batch.set(doc(db, 'b2b_invoices', input.updatedInvoice.id), stripUndefined(input.updatedInvoice));
      writes += 1;
    }
    if (input.replacementOrder) {
      batch.set(doc(db, 'b2b_orders', input.replacementOrder.id), stripUndefined(input.replacementOrder));
      writes += 1;
    }
    await batch.commit();
    recordFirestoreWrites(input.claim.distributorTenantId, writes);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to sync B2B claim.' };
  }
}

export async function saveB2bDispatchBatchInFirestore(
  dispatchBatch: B2bConsolidatedDispatchBatch
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || dispatchBatch.dataMode !== 'LIVE') return { ok: true };
  try {
    await setDoc(doc(db, 'b2b_dispatch_batches', dispatchBatch.id), stripUndefined(dispatchBatch));
    recordFirestoreWrites(dispatchBatch.distributorTenantId, 1);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save dispatch batch.' };
  }
}
