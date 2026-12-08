import { useEffect, useRef, useState } from 'react';
import {
  AuditLog,
  BranchWarehouse,
  DeliveryAssignment,
  FieldVisit,
  GSTInvoice,
  InventoryBatch,
  PaymentReceipt,
  PrincipalClaim,
  ProductSKU,
  PurchaseOrder,
  Retailer,
  TenantOrganisation,
  UserProfile
} from '../types/domain';
import {
  DEMO_AUDIT_LOGS,
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_DELIVERIES,
  DEMO_INVOICES,
  DEMO_ORGANISATIONS,
  DEMO_PAYMENTS,
  DEMO_PRINCIPAL_CLAIMS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS,
  DEMO_VISITS
} from '../data/demoData';
import {
  loadFirestoreCollection,
  loadLocalState,
  saveLocalState,
  upsertFirestoreBatch,
  upsertFirestoreDoc
} from '../lib/storageService';
import { isFirebaseConfigured } from '../lib/firebase';

export function useTenantData(user: UserProfile | null, demoMode: boolean) {
  const tenantId = user?.tenantId ?? 'guest';
  const liveCloud = Boolean(user && !demoMode && isFirebaseConfigured);

  const [branches, setBranches] = useState<BranchWarehouse[]>(DEMO_BRANCHES);
  const [retailers, setRetailers] = useState<Retailer[]>(DEMO_RETAILERS);
  const [products, setProducts] = useState<ProductSKU[]>(DEMO_PRODUCTS);
  const [batches, setBatches] = useState<InventoryBatch[]>(DEMO_BATCHES);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(DEMO_PURCHASE_ORDERS);
  const [invoices, setInvoices] = useState<GSTInvoice[]>(DEMO_INVOICES);
  const [payments, setPayments] = useState<PaymentReceipt[]>(DEMO_PAYMENTS);
  const [visits, setVisits] = useState<FieldVisit[]>(DEMO_VISITS);
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>(DEMO_DELIVERIES);
  const [claims, setClaims] = useState<PrincipalClaim[]>(DEMO_PRINCIPAL_CLAIMS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(DEMO_AUDIT_LOGS);
  const [organisations, setOrganisations] = useState<TenantOrganisation[]>(DEMO_ORGANISATIONS);
  const [syncStatus, setSyncStatus] = useState<'DEMO_LOCAL' | 'CLOUD_SYNCING' | 'CLOUD_LIVE'>(
    liveCloud ? 'CLOUD_SYNCING' : 'DEMO_LOCAL'
  );

  const hydratedTenantRef = useRef<string | null>(null);

  // Hydrate tenant state from localStorage first, then live Cloud Firestore if signed in
  useEffect(() => {
    if (!user) return;
    if (hydratedTenantRef.current === `${tenantId}_${liveCloud}`) return;
    hydratedTenantRef.current = `${tenantId}_${liveCloud}`;

    // Instant load from localStorage
    setBranches(loadLocalState(`${tenantId}_branches`, DEMO_BRANCHES));
    setRetailers(loadLocalState(`${tenantId}_retailers`, DEMO_RETAILERS));
    setProducts(loadLocalState(`${tenantId}_products`, DEMO_PRODUCTS));
    setBatches(loadLocalState(`${tenantId}_inventory_batches`, DEMO_BATCHES));
    setPurchaseOrders(loadLocalState(`${tenantId}_purchase_orders`, DEMO_PURCHASE_ORDERS));
    setInvoices(loadLocalState(`${tenantId}_invoices`, DEMO_INVOICES));
    setPayments(loadLocalState(`${tenantId}_payments`, DEMO_PAYMENTS));
    setVisits(loadLocalState(`${tenantId}_visits`, DEMO_VISITS));
    setDeliveries(loadLocalState(`${tenantId}_deliveries`, DEMO_DELIVERIES));
    setClaims(loadLocalState(`${tenantId}_claims`, DEMO_PRINCIPAL_CLAIMS));
    setAuditLogs(loadLocalState(`${tenantId}_audit_logs`, DEMO_AUDIT_LOGS));
    setOrganisations(loadLocalState(`${tenantId}_organisations`, DEMO_ORGANISATIONS));

    if (!liveCloud) {
      setSyncStatus('DEMO_LOCAL');
      return;
    }

    let cancelled = false;
    setSyncStatus('CLOUD_SYNCING');

    const hydrateFromCloud = async () => {
      const [
        cBranches,
        cRetailers,
        cProducts,
        cBatches,
        cPOs,
        cInvoices,
        cPayments,
        cVisits,
        cDeliveries,
        cAudit
      ] = await Promise.all([
        loadFirestoreCollection<BranchWarehouse>(tenantId, 'branches'),
        loadFirestoreCollection<Retailer>(tenantId, 'retailers'),
        loadFirestoreCollection<ProductSKU>(tenantId, 'products'),
        loadFirestoreCollection<InventoryBatch>(tenantId, 'inventory_batches'),
        loadFirestoreCollection<PurchaseOrder>(tenantId, 'purchase_orders'),
        loadFirestoreCollection<GSTInvoice>(tenantId, 'invoices'),
        loadFirestoreCollection<PaymentReceipt>(tenantId, 'payments'),
        loadFirestoreCollection<FieldVisit>(tenantId, 'visits'),
        loadFirestoreCollection<DeliveryAssignment>(tenantId, 'deliveries'),
        loadFirestoreCollection<AuditLog>(tenantId, 'audit_logs')
      ]);

      if (cancelled) return;

      if (cBranches && cBranches.length > 0) setBranches(cBranches);
      if (cRetailers && cRetailers.length > 0) setRetailers(cRetailers);
      if (cProducts && cProducts.length > 0) setProducts(cProducts);
      if (cBatches && cBatches.length > 0) setBatches(cBatches);
      if (cPOs && cPOs.length > 0) setPurchaseOrders(cPOs);
      if (cInvoices && cInvoices.length > 0) setInvoices(cInvoices);
      if (cPayments && cPayments.length > 0) setPayments(cPayments);
      if (cVisits && cVisits.length > 0) setVisits(cVisits);
      if (cDeliveries && cDeliveries.length > 0) setDeliveries(cDeliveries);
      if (cAudit && cAudit.length > 0) {
        setAuditLogs(cAudit.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      }
      setSyncStatus('CLOUD_LIVE');
    };

    void hydrateFromCloud();
    return () => {
      cancelled = true;
    };
  }, [user, tenantId, liveCloud]);

  // Mirror state changes to localStorage automatically
  useEffect(() => { if (user) saveLocalState(`${tenantId}_branches`, branches); }, [user, tenantId, branches]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_retailers`, retailers); }, [user, tenantId, retailers]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_products`, products); }, [user, tenantId, products]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_inventory_batches`, batches); }, [user, tenantId, batches]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_purchase_orders`, purchaseOrders); }, [user, tenantId, purchaseOrders]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_invoices`, invoices); }, [user, tenantId, invoices]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_payments`, payments); }, [user, tenantId, payments]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_visits`, visits); }, [user, tenantId, visits]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_deliveries`, deliveries); }, [user, tenantId, deliveries]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_claims`, claims); }, [user, tenantId, claims]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_audit_logs`, auditLogs); }, [user, tenantId, auditLogs]);
  useEffect(() => { if (user) saveLocalState(`${tenantId}_organisations`, organisations); }, [user, tenantId, organisations]);

  // Cloud write helpers (no-op in Demo Mode, instant Firestore persistence when signed in)
  const syncDoc = <T extends { id: string }>(col: string, record: T) => {
    if (liveCloud) {
      void upsertFirestoreDoc(tenantId, col, record);
    }
  };

  const syncMany = <T extends { id: string }>(col: string, records: T[]) => {
    if (liveCloud) {
      void upsertFirestoreBatch(tenantId, col, records);
    }
  };

  return {
    branches, setBranches,
    retailers, setRetailers,
    products, setProducts,
    batches, setBatches,
    purchaseOrders, setPurchaseOrders,
    invoices, setInvoices,
    payments, setPayments,
    visits, setVisits,
    deliveries, setDeliveries,
    claims, setClaims,
    auditLogs, setAuditLogs,
    organisations, setOrganisations,
    syncStatus,
    syncDoc,
    syncMany
  };
}
