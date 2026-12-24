import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { recordFirestoreReads, recordFirestoreWrites } from './sparkQuotaEngine';
import { verifyOptimisticRecordVersion } from './b2bConcurrencyControlEngine';
import type {
  B2bAuditLogEntry,
  B2bBusinessConnection,
  B2bBusinessInvitation,
  B2bCatalogItem,
  B2bConsolidatedDispatchBatch,
  B2bDigitalClaim,
  B2bLinkedCreditNote,
  B2bLinkedInvoice,
  B2bPaymentSettlement,
  B2bPriceList,
  B2bSharedOrder,
  B2bSharedReconciliationRecord,
  B2bTradeScheme
} from '../types/domain';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export interface B2bCloudCommitResult {
  ok: boolean;
  cloudConfirmed: boolean;
  skippedDemoOrUnconfigured?: boolean;
  conflict?: boolean;
  nextVersion?: number;
  error?: string;
}

function ensureLiveCloudReady(dataMode: string): { ready: true } | { ready: false; result: B2bCloudCommitResult } {
  if (dataMode !== 'LIVE') {
    return { ready: false, result: { ok: true, cloudConfirmed: false, skippedDemoOrUnconfigured: true } };
  }
  if (!isFirebaseConfigured || !db) {
    return {
      ready: false,
      result: {
        ok: false,
        cloudConfirmed: false,
        error: 'Cloud database is not configured or offline — LIVE B2B changes cannot be confirmed until connected to Firebase.'
      }
    };
  }
  return { ready: true };
}

export function isB2bCloudLiveAvailable(): boolean {
  return Boolean(isFirebaseConfigured && db);
}

export async function saveB2bInvitationInFirestore(invitation: B2bBusinessInvitation): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(invitation.dataMode);
  if (!gate.ready) return gate.result;
  try {
    const payload = stripUndefined({ ...invitation, version: invitation.version ?? 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' });
    await setDoc(doc(db!, 'b2b_invitations', invitation.inviteCode), payload);
    recordFirestoreWrites(invitation.initiatorTenantId, 1);
    return { ok: true, cloudConfirmed: true, nextVersion: payload.version };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to save B2B invitation in cloud.' };
  }
}

export async function acceptB2bInvitationAtomicTx(updatedInvitation: B2bBusinessInvitation): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(updatedInvitation.dataMode);
  if (!gate.ready) return gate.result;
  try {
    const invRef = doc(db!, 'b2b_invitations', updatedInvitation.inviteCode);
    let finalVer = 2;
    await runTransaction(db!, async (tx) => {
      const snap = await tx.get(invRef);
      if (!snap.exists()) throw new Error(`Invitation ${updatedInvitation.inviteCode} does not exist in cloud.`);
      const cur = snap.data() as B2bBusinessInvitation;
      if (cur.status !== 'PENDING_INVITEE') throw new Error(`Invitation ${updatedInvitation.inviteCode} was already used (${cur.status}).`);
      if (Date.now() > cur.expiresAtMs) throw new Error(`Invitation ${updatedInvitation.inviteCode} expired on ${cur.expiresAtIso}.`);
      finalVer = (cur.version ?? 1) + 1;
      tx.set(invRef, stripUndefined({ ...updatedInvitation, version: finalVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
    });
    recordFirestoreReads(updatedInvitation.responderTenantId || 'b2b', 1);
    recordFirestoreWrites(updatedInvitation.responderTenantId || 'b2b', 1);
    return { ok: true, cloudConfirmed: true, nextVersion: finalVer };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to accept invitation atomically.' };
  }
}

export async function fetchB2bInvitationByCode(inviteCode: string): Promise<B2bBusinessInvitation | null> {
  if (!isFirebaseConfigured || !db) return null;
  const clean = inviteCode.trim().toUpperCase();
  if (!clean) return null;
  try {
    const snap = await getDoc(doc(db, 'b2b_invitations', clean));
    recordFirestoreReads('b2b', 1);
    return snap.exists() ? (snap.data() as B2bBusinessInvitation) : null;
  } catch {
    return null;
  }
}

export async function commitB2bConnectionApprovalInFirestore(input: {
  invitation: B2bBusinessInvitation;
  connection?: B2bBusinessConnection;
  auditLog: B2bAuditLogEntry;
}): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(input.invitation.dataMode);
  if (!gate.ready) return gate.result;
  try {
    await runTransaction(db!, async (tx) => {
      const invRef = doc(db!, 'b2b_invitations', input.invitation.inviteCode);
      const invSnap = await tx.get(invRef);
      const curInvVer = invSnap.exists() ? ((invSnap.data() as B2bBusinessInvitation).version ?? 1) : 1;
      tx.set(invRef, stripUndefined({ ...input.invitation, version: curInvVer + 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      if (input.connection) {
        const connRef = doc(db!, 'b2b_connections', input.connection.id);
        const connSnap = await tx.get(connRef);
        const curConnVer = connSnap.exists() ? ((connSnap.data() as B2bBusinessConnection).version ?? 0) : 0;
        tx.set(connRef, stripUndefined({ ...input.connection, version: curConnVer + 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      }
      tx.set(doc(db!, 'b2b_audit_logs', input.auditLog.id), stripUndefined(input.auditLog));
    });
    recordFirestoreWrites(input.auditLog.actorTenantId, input.connection ? 3 : 2);
    return { ok: true, cloudConfirmed: true };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to finalize B2B connection in cloud.' };
  }
}

export async function saveB2bConnectionUpdateInFirestore(input: {
  connection: B2bBusinessConnection;
  auditLog: B2bAuditLogEntry;
}): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(input.connection.dataMode);
  if (!gate.ready) return gate.result;
  try {
    let nextVer = (input.connection.version ?? 1) + 1;
    await runTransaction(db!, async (tx) => {
      const connRef = doc(db!, 'b2b_connections', input.connection.id);
      const snap = await tx.get(connRef);
      if (snap.exists()) {
        const curVer = (snap.data() as B2bBusinessConnection).version ?? 1;
        const check = verifyOptimisticRecordVersion({
          currentServerVersion: curVer,
          expectedClientVersion: input.connection.version ?? curVer,
          recordLabel: `Connection ${input.connection.id}`
        });
        if (!check.ok) throw new Error(check.conflictErrorEn || 'Version conflict');
        nextVer = check.nextVersion;
      }
      tx.set(connRef, stripUndefined({ ...input.connection, version: nextVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      tx.set(doc(db!, 'b2b_audit_logs', input.auditLog.id), stripUndefined(input.auditLog));
    });
    recordFirestoreWrites(input.auditLog.actorTenantId, 2);
    return { ok: true, cloudConfirmed: true, nextVersion: nextVer };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update B2B connection.';
    return { ok: false, cloudConfirmed: false, conflict: msg.includes('Conflict'), error: msg };
  }
}

export async function saveB2bCatalogItemsBatchInFirestore(items: B2bCatalogItem[]): Promise<B2bCloudCommitResult> {
  if (items.length === 0) return { ok: true, cloudConfirmed: true };
  const gate = ensureLiveCloudReady(items[0].dataMode);
  if (!gate.ready) return gate.result;
  const liveItems = items.filter((i) => i.dataMode === 'LIVE');
  if (liveItems.length === 0) return { ok: true, cloudConfirmed: false, skippedDemoOrUnconfigured: true };
  try {
    const batch = writeBatch(db!);
    for (const item of liveItems) {
      const { distributorCostPrice: _cost, ...publicItem } = item;
      void _cost;
      batch.set(doc(db!, 'b2b_catalog_items', item.id), stripUndefined({ ...publicItem, version: (item.version ?? 0) + 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
    }
    await batch.commit();
    recordFirestoreWrites(liveItems[0].distributorTenantId, liveItems.length);
    return { ok: true, cloudConfirmed: true };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to publish B2B catalog items.' };
  }
}

export async function saveB2bPriceListInFirestore(priceList: B2bPriceList): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(priceList.dataMode);
  if (!gate.ready) return gate.result;
  try {
    await setDoc(doc(db!, 'b2b_price_lists', priceList.id), stripUndefined(priceList));
    recordFirestoreWrites(priceList.distributorTenantId, 1);
    return { ok: true, cloudConfirmed: true, nextVersion: priceList.version };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to save B2B price list.' };
  }
}

export async function saveB2bTradeSchemeInFirestore(scheme: B2bTradeScheme): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(scheme.dataMode);
  if (!gate.ready) return gate.result;
  try {
    await setDoc(doc(db!, 'b2b_schemes', scheme.id), stripUndefined(scheme));
    recordFirestoreWrites(scheme.distributorTenantId, 1);
    return { ok: true, cloudConfirmed: true };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to save B2B scheme.' };
  }
}

export async function saveB2bOrderInFirestore(
  order: B2bSharedOrder,
  options?: { expectedVersion?: number; backorder?: B2bSharedOrder; decrementCatalogStock?: boolean }
): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(order.dataMode);
  if (!gate.ready) return gate.result;
  try {
    let nextVer = (order.version ?? 0) + 1;
    await runTransaction(db!, async (tx) => {
      const ordRef = doc(db!, 'b2b_orders', order.id);
      const snap = await tx.get(ordRef);
      if (snap.exists()) {
        const cur = snap.data() as B2bSharedOrder;
        const check = verifyOptimisticRecordVersion({
          currentServerVersion: cur.version ?? 1,
          expectedClientVersion: options?.expectedVersion ?? order.version ?? cur.version ?? 1,
          recordLabel: `Order ${order.transactionRef}`
        });
        if (!check.ok) throw new Error(check.conflictErrorEn || 'Order concurrency conflict');
        nextVer = check.nextVersion;
      } else {
        nextVer = 1;
      }
      if (options?.decrementCatalogStock) {
        for (const ln of order.lines) {
          const catId = `${order.distributorTenantId}__${ln.skuCode.toUpperCase()}`;
          const catRef = doc(db!, 'b2b_catalog_items', catId);
          const catSnap = await tx.get(catRef);
          if (catSnap.exists()) {
            const curCat = catSnap.data() as B2bCatalogItem;
            const deduct = ln.allocatedQty + ln.freeQty;
            if (curCat.availableQty < deduct) {
              throw new Error(`Insufficient cloud stock for ${ln.name}: available ${curCat.availableQty}, needed ${deduct}.`);
            }
            const nextQty = Math.max(0, curCat.availableQty - deduct);
            tx.set(catRef, stripUndefined({
              ...curCat,
              availableQty: nextQty,
              stockStatus: nextQty <= 0 ? 'OUT_OF_STOCK' : nextQty < Math.max(10, (curCat.moq || 1) * 2) ? 'LOW_STOCK' : 'IN_STOCK',
              version: (curCat.version ?? 1) + 1
            }));
          }
        }
      }
      tx.set(ordRef, stripUndefined({ ...order, version: nextVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      if (options?.backorder) {
        tx.set(doc(db!, 'b2b_orders', options.backorder.id), stripUndefined({ ...options.backorder, version: 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      }
    });
    recordFirestoreWrites(order.distributorTenantId, options?.backorder ? 2 : 1);
    return { ok: true, cloudConfirmed: true, nextVersion: nextVer };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to sync B2B order in cloud.';
    return { ok: false, cloudConfirmed: false, conflict: msg.includes('Conflict'), error: msg };
  }
}

export async function saveB2bLinkedInvoiceInFirestore(input: {
  invoice: B2bLinkedInvoice;
  updatedOrder: B2bSharedOrder;
  reconciliation?: B2bSharedReconciliationRecord;
}): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(input.invoice.dataMode);
  if (!gate.ready) return gate.result;
  try {
    await runTransaction(db!, async (tx) => {
      const invRef = doc(db!, 'b2b_invoices', input.invoice.id);
      if ((await tx.get(invRef)).exists()) return;
      const ordRef = doc(db!, 'b2b_orders', input.updatedOrder.id);
      const ordSnap = await tx.get(ordRef);
      const nextOrdVer = ordSnap.exists() ? ((ordSnap.data() as B2bSharedOrder).version ?? 1) + 1 : 1;
      tx.set(invRef, stripUndefined({ ...input.invoice, version: 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      tx.set(ordRef, stripUndefined({ ...input.updatedOrder, version: nextOrdVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      if (input.reconciliation) {
        tx.set(doc(db!, 'b2b_reconciliation', input.reconciliation.transactionRef), stripUndefined(input.reconciliation));
      }
    });
    recordFirestoreWrites(input.invoice.distributorTenantId, input.reconciliation ? 3 : 2);
    return { ok: true, cloudConfirmed: true, nextVersion: 1 };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to sync B2B linked invoice.' };
  }
}

export async function saveB2bPaymentSettlementInFirestore(input: {
  payment: B2bPaymentSettlement;
  updatedInvoice: B2bLinkedInvoice;
  updatedOrder: B2bSharedOrder;
}): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(input.payment.dataMode);
  if (!gate.ready) return gate.result;
  try {
    await runTransaction(db!, async (tx) => {
      const payRef = doc(db!, 'b2b_payments', input.payment.id);
      if ((await tx.get(payRef)).exists()) return;
      const invRef = doc(db!, 'b2b_invoices', input.updatedInvoice.id);
      const invSnap = await tx.get(invRef);
      if (invSnap.exists()) {
        const curInv = invSnap.data() as B2bLinkedInvoice;
        if (input.payment.totalSettledINR > curInv.balanceDueINR + 0.05) {
          throw new Error(`Payment ₹${input.payment.totalSettledINR.toFixed(2)} exceeds current cloud balance due ₹${curInv.balanceDueINR.toFixed(2)}.`);
        }
        tx.set(invRef, stripUndefined({ ...input.updatedInvoice, version: (curInv.version ?? 1) + 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      } else {
        tx.set(invRef, stripUndefined({ ...input.updatedInvoice, version: 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      }
      const ordRef = doc(db!, 'b2b_orders', input.updatedOrder.id);
      const ordSnap = await tx.get(ordRef);
      const nextOrdVer = ordSnap.exists() ? ((ordSnap.data() as B2bSharedOrder).version ?? 1) + 1 : 1;
      tx.set(payRef, stripUndefined(input.payment));
      tx.set(ordRef, stripUndefined({ ...input.updatedOrder, version: nextOrdVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
    });
    recordFirestoreWrites(input.payment.recordedByTenantId, 3);
    return { ok: true, cloudConfirmed: true };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to sync B2B payment settlement.' };
  }
}

export async function saveB2bClaimInFirestore(input: {
  claim: B2bDigitalClaim;
  creditNote?: B2bLinkedCreditNote;
  updatedInvoice?: B2bLinkedInvoice;
  replacementOrder?: B2bSharedOrder;
}): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(input.claim.dataMode);
  if (!gate.ready) return gate.result;
  try {
    let writes = 1;
    await runTransaction(db!, async (tx) => {
      const clmRef = doc(db!, 'b2b_claims', input.claim.id);
      const clmSnap = await tx.get(clmRef);
      const nextClmVer = clmSnap.exists() ? ((clmSnap.data() as B2bDigitalClaim).version ?? 1) + 1 : 1;
      tx.set(clmRef, stripUndefined({ ...input.claim, version: nextClmVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
      if (input.creditNote) {
        const cnRef = doc(db!, 'b2b_credit_notes', input.creditNote.id);
        if (!(await tx.get(cnRef)).exists()) { tx.set(cnRef, stripUndefined(input.creditNote)); writes += 1; }
      }
      if (input.updatedInvoice) {
        const invRef = doc(db!, 'b2b_invoices', input.updatedInvoice.id);
        const invSnap = await tx.get(invRef);
        const nextInvVer = invSnap.exists() ? ((invSnap.data() as B2bLinkedInvoice).version ?? 1) + 1 : 1;
        tx.set(invRef, stripUndefined({ ...input.updatedInvoice, version: nextInvVer, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
        writes += 1;
      }
      if (input.replacementOrder) {
        tx.set(doc(db!, 'b2b_orders', input.replacementOrder.id), stripUndefined({ ...input.replacementOrder, version: 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' }));
        writes += 1;
      }
    });
    recordFirestoreWrites(input.claim.distributorTenantId, writes);
    return { ok: true, cloudConfirmed: true };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to sync B2B claim.' };
  }
}

export async function saveB2bDispatchBatchInFirestore(dispatchBatch: B2bConsolidatedDispatchBatch): Promise<B2bCloudCommitResult> {
  const gate = ensureLiveCloudReady(dispatchBatch.dataMode);
  if (!gate.ready) return gate.result;
  try {
    await setDoc(doc(db!, 'b2b_dispatch_batches', dispatchBatch.id), stripUndefined(dispatchBatch));
    recordFirestoreWrites(dispatchBatch.distributorTenantId, 1);
    return { ok: true, cloudConfirmed: true };
  } catch (err: unknown) {
    return { ok: false, cloudConfirmed: false, error: err instanceof Error ? err.message : 'Failed to save dispatch batch.' };
  }
}

export function subscribeB2bInvitationsForTenant(tenantId: string, onData: (rows: B2bBusinessInvitation[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const map = new Map<string, B2bBusinessInvitation>();
  const emit = () => onData(Array.from(map.values()).sort((a, b) => b.createdAtIst.localeCompare(a.createdAtIst)));
  const u1 = onSnapshot(query(collection(db, 'b2b_invitations'), where('initiatorTenantId', '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    snap.docs.forEach((d) => map.set(d.id, { ...(d.data() as B2bBusinessInvitation), id: d.id }));
    emit();
  }, () => {});
  const u2 = onSnapshot(query(collection(db, 'b2b_invitations'), where('responderTenantId', '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    snap.docs.forEach((d) => map.set(d.id, { ...(d.data() as B2bBusinessInvitation), id: d.id }));
    emit();
  }, () => {});
  return () => { u1(); u2(); };
}

export function subscribeB2bConnectionsForTenant(tenantId: string, role: 'DISTRIBUTOR' | 'RETAILER', onData: (rows: B2bBusinessConnection[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  return onSnapshot(query(collection(db, 'b2b_connections'), where(field, '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bBusinessConnection), id: d.id })));
  }, () => {});
}

export function subscribeB2bCatalogForDistributors(distributorTenantIds: readonly string[], callerTenantId: string, onData: (rows: B2bCatalogItem[]) => void): Unsubscribe {
  const uniqueIds = Array.from(new Set(distributorTenantIds.filter(Boolean))).slice(0, 10);
  if (!isFirebaseConfigured || !db || uniqueIds.length === 0) return () => {};
  const q = uniqueIds.length === 1 ? query(collection(db, 'b2b_catalog_items'), where('distributorTenantId', '==', uniqueIds[0])) : query(collection(db, 'b2b_catalog_items'), where('distributorTenantId', 'in', uniqueIds));
  return onSnapshot(q, (snap) => {
    recordFirestoreReads(callerTenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bCatalogItem), id: d.id })));
  }, () => {});
}

export function subscribeB2bPriceListsForDistributors(distributorTenantIds: readonly string[], callerTenantId: string, onData: (rows: B2bPriceList[]) => void): Unsubscribe {
  const uniqueIds = Array.from(new Set(distributorTenantIds.filter(Boolean))).slice(0, 10);
  if (!isFirebaseConfigured || !db || uniqueIds.length === 0) return () => {};
  const q = uniqueIds.length === 1 ? query(collection(db, 'b2b_price_lists'), where('distributorTenantId', '==', uniqueIds[0])) : query(collection(db, 'b2b_price_lists'), where('distributorTenantId', 'in', uniqueIds));
  return onSnapshot(q, (snap) => {
    recordFirestoreReads(callerTenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bPriceList), id: d.id })));
  }, () => {});
}

export function subscribeB2bSchemesForDistributors(distributorTenantIds: readonly string[], callerTenantId: string, onData: (rows: B2bTradeScheme[]) => void): Unsubscribe {
  const uniqueIds = Array.from(new Set(distributorTenantIds.filter(Boolean))).slice(0, 10);
  if (!isFirebaseConfigured || !db || uniqueIds.length === 0) return () => {};
  const q = uniqueIds.length === 1 ? query(collection(db, 'b2b_schemes'), where('distributorTenantId', '==', uniqueIds[0])) : query(collection(db, 'b2b_schemes'), where('distributorTenantId', 'in', uniqueIds));
  return onSnapshot(q, (snap) => {
    recordFirestoreReads(callerTenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bTradeScheme), id: d.id })));
  }, () => {});
}

export function subscribeB2bOrdersForTenant(tenantId: string, role: 'DISTRIBUTOR' | 'RETAILER', onData: (rows: B2bSharedOrder[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  return onSnapshot(query(collection(db, 'b2b_orders'), where(field, '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bSharedOrder), id: d.id })));
  }, () => {});
}

export function subscribeB2bInvoicesForTenant(tenantId: string, role: 'DISTRIBUTOR' | 'RETAILER', onData: (rows: B2bLinkedInvoice[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  return onSnapshot(query(collection(db, 'b2b_invoices'), where(field, '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bLinkedInvoice), id: d.id })));
  }, () => {});
}

export function subscribeB2bPaymentsForTenant(tenantId: string, role: 'DISTRIBUTOR' | 'RETAILER', onData: (rows: B2bPaymentSettlement[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  return onSnapshot(query(collection(db, 'b2b_payments'), where(field, '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bPaymentSettlement), id: d.id })));
  }, () => {});
}

export function subscribeB2bClaimsForTenant(tenantId: string, role: 'DISTRIBUTOR' | 'RETAILER', onData: (rows: B2bDigitalClaim[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db || !tenantId) return () => {};
  const field = role === 'DISTRIBUTOR' ? 'distributorTenantId' : 'retailerTenantId';
  return onSnapshot(query(collection(db, 'b2b_claims'), where(field, '==', tenantId)), (snap) => {
    recordFirestoreReads(tenantId, Math.max(1, snap.size));
    onData(snap.docs.map((d) => ({ ...(d.data() as B2bDigitalClaim), id: d.id })));
  }, () => {});
}

export async function migrateLegacyLocalLiveB2bRecordsToCloud(input: {
  connections: readonly B2bBusinessConnection[];
  orders: readonly B2bSharedOrder[];
  invoices: readonly B2bLinkedInvoice[];
}): Promise<{ migratedCount: number; failedCount: number; errors: string[] }> {
  if (!isFirebaseConfigured || !db) return { migratedCount: 0, failedCount: 0, errors: ['Firebase is not configured.'] };
  let migratedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];
  for (const conn of input.connections.filter((c) => c.dataMode === 'LIVE')) {
    try {
      const ref = doc(db, 'b2b_connections', conn.id);
      if (!(await getDoc(ref)).exists()) { await setDoc(ref, stripUndefined({ ...conn, version: conn.version ?? 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' })); migratedCount += 1; }
    } catch (e) { failedCount += 1; errors.push(`Connection ${conn.id}: ${e instanceof Error ? e.message : 'failed'}`); }
  }
  for (const ord of input.orders.filter((o) => o.dataMode === 'LIVE')) {
    try {
      const ref = doc(db, 'b2b_orders', ord.id);
      if (!(await getDoc(ref)).exists()) { await setDoc(ref, stripUndefined({ ...ord, version: ord.version ?? 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' })); migratedCount += 1; }
    } catch (e) { failedCount += 1; errors.push(`Order ${ord.transactionRef}: ${e instanceof Error ? e.message : 'failed'}`); }
  }
  for (const inv of input.invoices.filter((i) => i.dataMode === 'LIVE')) {
    try {
      const ref = doc(db, 'b2b_invoices', inv.id);
      if (!(await getDoc(ref)).exists()) { await setDoc(ref, stripUndefined({ ...inv, version: inv.version ?? 1, cloudSyncStatus: 'CLOUD_SYNCHRONISED' })); migratedCount += 1; }
    } catch (e) { failedCount += 1; errors.push(`Invoice ${inv.salesInvoiceNumber}: ${e instanceof Error ? e.message : 'failed'}`); }
  }
  return { migratedCount, failedCount, errors };
}
