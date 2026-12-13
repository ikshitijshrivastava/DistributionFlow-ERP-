import { useEffect, useState } from 'react';
import {
  AuditLog,
  BranchWarehouse,
  CompanySettings,
  CreditNote,
  DebitNote,
  DeliveryAssignment,
  FieldVisit,
  GSTInvoice,
  InventoryBatch,
  LicenseKey,
  OperatingExpense,
  PaymentReceipt,
  PlatformCommercialConfig,
  PrincipalClaim,
  PrincipalCompany,
  ProductSKU,
  PurchaseInvoice,
  PurchaseOrder,
  Retailer,
  SaasBillingInvoice,
  SalesOrder,
  StockMovement,
  SupplierPayment,
  TenantInvite,
  TenantOrganisation,
  TradeScheme,
  UserProfile
} from '../types/domain';
import {
  DEMO_AUDIT_LOGS,
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_DELIVERIES,
  DEMO_EXPENSES,
  DEMO_INVOICES,
  DEMO_ORGANISATIONS,
  DEMO_PAYMENTS,
  DEMO_PRINCIPAL_CLAIMS,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS,
  DEMO_SALES_ORDERS,
  DEMO_SCHEMES,
  DEMO_VISITS
} from '../data/demoData';
import {
  loadLocalState,
  loadPendingSyncQueue,
  PendingSyncItem,
  saveLocalState,
  savePendingSyncQueue,
  subscribeAllTenants,
  subscribeCurrentTenantOrg,
  subscribeFirestoreCollection,
  subscribeFirestoreDoc,
  subscribeLicenseKeys,
  subscribePlatformConfig,
  subscribeSaasBillingInvoices,
  subscribeTenantInvites,
  upsertFirestoreBatch,
  upsertFirestoreDoc
} from '../lib/storageService';
import {
  createCleanCompanySettings,
  DEFAULT_DEMO_COMPANY_SETTINGS
} from '../lib/teamCompanyEngine';
import { isFirebaseConfigured } from '../lib/firebase';
import { DEFAULT_PLATFORM_CONFIG } from '../lib/ownerConsoleEngine';

export function useTenantData(user: UserProfile | null, demoMode: boolean, fallbackCompanyName: string, isSuperAdmin: boolean = false) {
  const tenantId = user?.tenantId ?? 'guest';
  const liveCloud = Boolean(user && !demoMode && isFirebaseConfigured);

  const [branches, setBranches] = useState<BranchWarehouse[]>(demoMode ? DEMO_BRANCHES : []);
  const [principals, setPrincipals] = useState<PrincipalCompany[]>(demoMode ? DEMO_PRINCIPALS : []);
  const [retailers, setRetailers] = useState<Retailer[]>(demoMode ? DEMO_RETAILERS : []);
  const [products, setProducts] = useState<ProductSKU[]>(demoMode ? DEMO_PRODUCTS : []);
  const [batches, setBatches] = useState<InventoryBatch[]>(demoMode ? DEMO_BATCHES : []);
  const [schemes, setSchemes] = useState<TradeScheme[]>(demoMode ? DEMO_SCHEMES : []);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(demoMode ? DEMO_PURCHASE_ORDERS : []);
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>(demoMode ? DEMO_SALES_ORDERS : []);
  const [invoices, setInvoices] = useState<GSTInvoice[]>(demoMode ? DEMO_INVOICES : []);
  const [creditNotes, setCreditNotes] = useState<CreditNote[]>([]);
  const [payments, setPayments] = useState<PaymentReceipt[]>(demoMode ? DEMO_PAYMENTS : []);
  const [purchaseInvoices, setPurchaseInvoices] = useState<PurchaseInvoice[]>(demoMode ? DEMO_PURCHASE_INVOICES : []);
  const [debitNotes, setDebitNotes] = useState<DebitNote[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [expenses, setExpenses] = useState<OperatingExpense[]>(demoMode ? DEMO_EXPENSES : []);
  const [visits, setVisits] = useState<FieldVisit[]>(demoMode ? DEMO_VISITS : []);
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>(demoMode ? DEMO_DELIVERIES : []);
  const [claims, setClaims] = useState<PrincipalClaim[]>(demoMode ? DEMO_PRINCIPAL_CLAIMS : []);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(demoMode ? DEMO_AUDIT_LOGS : []);
  const [organisations, setOrganisations] = useState<TenantOrganisation[]>(DEMO_ORGANISATIONS);
  const [currentTenantOrg, setCurrentTenantOrg] = useState<TenantOrganisation | null>(DEMO_ORGANISATIONS[0]);
  const [licenseKeys, setLicenseKeys] = useState<LicenseKey[]>([]);
  const [saasBillingInvoices, setSaasBillingInvoices] = useState<SaasBillingInvoice[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformCommercialConfig>(DEFAULT_PLATFORM_CONFIG);
  const [teamMembers, setTeamMembers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<TenantInvite[]>([]);
  const [companySettings, setCompanySettings] = useState<CompanySettings>(
    demoMode
      ? DEFAULT_DEMO_COMPANY_SETTINGS
      : createCleanCompanySettings(fallbackCompanyName, user?.email ?? '')
  );

  const [syncStatus, setSyncStatus] = useState<'DEMO_LOCAL' | 'CLOUD_SYNCING' | 'CLOUD_LIVE' | 'SYNC_ERROR'>(
    liveCloud ? 'CLOUD_SYNCING' : 'DEMO_LOCAL'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingSyncs, setPendingSyncs] = useState<PendingSyncItem[]>([]);

  useEffect(() => {
    if (!user) return;
    setPendingSyncs(loadPendingSyncQueue(tenantId));

    if (!liveCloud) {
      setBranches(loadLocalState(`${tenantId}_branches`, DEMO_BRANCHES));
      setPrincipals(loadLocalState(`${tenantId}_principals`, DEMO_PRINCIPALS));
      setRetailers(loadLocalState(`${tenantId}_retailers`, DEMO_RETAILERS));
      setProducts(loadLocalState(`${tenantId}_products`, DEMO_PRODUCTS));
      setBatches(loadLocalState(`${tenantId}_inventory_batches`, DEMO_BATCHES));
      setSchemes(loadLocalState(`${tenantId}_schemes`, DEMO_SCHEMES));
      setStockMovements(loadLocalState(`${tenantId}_stock_movements`, []));
      setPurchaseOrders(loadLocalState(`${tenantId}_purchase_orders`, DEMO_PURCHASE_ORDERS));
      setSalesOrders(loadLocalState(`${tenantId}_sales_orders`, DEMO_SALES_ORDERS));
      setInvoices(loadLocalState(`${tenantId}_invoices`, DEMO_INVOICES));
      setCreditNotes(loadLocalState(`${tenantId}_credit_notes`, []));
      setPayments(loadLocalState(`${tenantId}_payments`, DEMO_PAYMENTS));
      setPurchaseInvoices(loadLocalState(`${tenantId}_purchase_invoices`, DEMO_PURCHASE_INVOICES));
      setDebitNotes(loadLocalState(`${tenantId}_debit_notes`, []));
      setSupplierPayments(loadLocalState(`${tenantId}_supplier_payments`, []));
      setExpenses(loadLocalState(`${tenantId}_expenses`, DEMO_EXPENSES));
      setVisits(loadLocalState(`${tenantId}_visits`, DEMO_VISITS));
      setDeliveries(loadLocalState(`${tenantId}_deliveries`, DEMO_DELIVERIES));
      setClaims(loadLocalState(`${tenantId}_claims`, DEMO_PRINCIPAL_CLAIMS));
      setAuditLogs(loadLocalState(`${tenantId}_audit_logs`, DEMO_AUDIT_LOGS));
      const localOrgs = loadLocalState(`${tenantId}_organisations`, DEMO_ORGANISATIONS);
      setOrganisations(localOrgs);
      setCurrentTenantOrg(localOrgs.find((o) => o.tenantId === tenantId) ?? localOrgs[0] ?? null);
      setLicenseKeys(loadLocalState(`${tenantId}_license_keys`, []));
      setSaasBillingInvoices(loadLocalState(`${tenantId}_saas_invoices`, []));
      setPlatformConfig(loadLocalState('platform_commercial_config', DEFAULT_PLATFORM_CONFIG));
      setInvites(loadLocalState(`${tenantId}_invites`, []));
      setTeamMembers(loadLocalState(`${tenantId}_team`, [user]));
      setCompanySettings(loadLocalState(`${tenantId}_company_settings`, DEFAULT_DEMO_COMPANY_SETTINGS));
      setSyncStatus('DEMO_LOCAL');
      setSyncError(null);
      return;
    }

    // Live Firebase Account: Clean empty workspace
    setBranches([]);
    setPrincipals([]);
    setRetailers([]);
    setProducts([]);
    setBatches([]);
    setSchemes([]);
    setStockMovements([]);
    setPurchaseOrders([]);
    setSalesOrders([]);
    setInvoices([]);
    setCreditNotes([]);
    setPayments([]);
    setPurchaseInvoices([]);
    setDebitNotes([]);
    setSupplierPayments([]);
    setExpenses([]);
    setVisits([]);
    setDeliveries([]);
    setAuditLogs([]);
    setTeamMembers([user]);
    setCompanySettings(createCleanCompanySettings(fallbackCompanyName, user.email));
    setSyncStatus('CLOUD_SYNCING');
    setSyncError(null);

    const onErr = (msg: string) => {
      setSyncError(msg);
      setSyncStatus('SYNC_ERROR');
    };

    const unsubs = [
      subscribeFirestoreCollection<BranchWarehouse>(tenantId, 'branches', (items) => {
        setBranches(items);
        setSyncStatus('CLOUD_LIVE');
      }, onErr),
      subscribeFirestoreCollection<PrincipalCompany>(tenantId, 'principals', setPrincipals, onErr),
      subscribeFirestoreCollection<Retailer>(tenantId, 'retailers', setRetailers, onErr),
      subscribeFirestoreCollection<ProductSKU>(tenantId, 'products', setProducts, onErr),
      subscribeFirestoreCollection<InventoryBatch>(tenantId, 'inventory_batches', setBatches, onErr),
      subscribeFirestoreCollection<TradeScheme>(tenantId, 'schemes', setSchemes, onErr),
      subscribeFirestoreCollection<StockMovement>(tenantId, 'stock_movements', (items) => {
        setStockMovements([...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      }, onErr),
      subscribeFirestoreCollection<PurchaseOrder>(tenantId, 'purchase_orders', (items) => {
        setPurchaseOrders([...items].sort((a, b) => b.orderDate.localeCompare(a.orderDate)));
      }, onErr),
      subscribeFirestoreCollection<SalesOrder>(tenantId, 'sales_orders', (items) => {
        setSalesOrders([...items].sort((a, b) => b.orderDate.localeCompare(a.orderDate)));
      }, onErr),
      subscribeFirestoreCollection<GSTInvoice>(tenantId, 'invoices', (items) => {
        setInvoices([...items].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate)));
      }, onErr),
      subscribeFirestoreCollection<CreditNote>(tenantId, 'credit_notes', (items) => {
        setCreditNotes([...items].sort((a, b) => b.date.localeCompare(a.date)));
      }, onErr),
      subscribeFirestoreCollection<PaymentReceipt>(tenantId, 'payments', (items) => {
        setPayments([...items].sort((a, b) => b.date.localeCompare(a.date)));
      }, onErr),
      subscribeFirestoreCollection<PurchaseInvoice>(tenantId, 'purchase_invoices', (items) => {
        setPurchaseInvoices([...items].sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate)));
      }, onErr),
      subscribeFirestoreCollection<DebitNote>(tenantId, 'debit_notes', (items) => {
        setDebitNotes([...items].sort((a, b) => b.date.localeCompare(a.date)));
      }, onErr),
      subscribeFirestoreCollection<SupplierPayment>(tenantId, 'supplier_payments', (items) => {
        setSupplierPayments([...items].sort((a, b) => b.date.localeCompare(a.date)));
      }, onErr),
      subscribeFirestoreCollection<OperatingExpense>(tenantId, 'expenses', (items) => {
        setExpenses([...items].sort((a, b) => b.date.localeCompare(a.date)));
      }, onErr),
      subscribeFirestoreCollection<FieldVisit>(tenantId, 'visits', setVisits, onErr),
      subscribeFirestoreCollection<DeliveryAssignment>(tenantId, 'deliveries', setDeliveries, onErr),
      subscribeFirestoreCollection<AuditLog>(tenantId, 'audit_logs', (items) => {
        setAuditLogs([...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      }, onErr),
      subscribeFirestoreCollection<UserProfile>(tenantId, 'users', setTeamMembers, onErr),
      subscribeFirestoreDoc<CompanySettings>(tenantId, 'settings', 'company', (docVal) => {
        if (docVal) setCompanySettings(docVal);
      }, onErr),
      subscribePlatformConfig(setPlatformConfig, onErr),
      subscribeCurrentTenantOrg(tenantId, setCurrentTenantOrg, onErr)
    ];

    if (isSuperAdmin) {
      unsubs.push(subscribeAllTenants(setOrganisations, onErr));
      unsubs.push(subscribeLicenseKeys(setLicenseKeys, onErr));
      unsubs.push(subscribeSaasBillingInvoices(setSaasBillingInvoices, onErr));
    }

    if (user.role === 'distributor_owner') {
      unsubs.push(subscribeTenantInvites(tenantId, setInvites, onErr));
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, tenantId, liveCloud, fallbackCompanyName, isSuperAdmin]);

  // Persist Demo Mode changes to localStorage
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_branches`, branches); }, [user, liveCloud, tenantId, branches]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_principals`, principals); }, [user, liveCloud, tenantId, principals]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_retailers`, retailers); }, [user, liveCloud, tenantId, retailers]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_products`, products); }, [user, liveCloud, tenantId, products]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_inventory_batches`, batches); }, [user, liveCloud, tenantId, batches]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_schemes`, schemes); }, [user, liveCloud, tenantId, schemes]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_stock_movements`, stockMovements); }, [user, liveCloud, tenantId, stockMovements]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_purchase_orders`, purchaseOrders); }, [user, liveCloud, tenantId, purchaseOrders]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_sales_orders`, salesOrders); }, [user, liveCloud, tenantId, salesOrders]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_invoices`, invoices); }, [user, liveCloud, tenantId, invoices]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_credit_notes`, creditNotes); }, [user, liveCloud, tenantId, creditNotes]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_payments`, payments); }, [user, liveCloud, tenantId, payments]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_purchase_invoices`, purchaseInvoices); }, [user, liveCloud, tenantId, purchaseInvoices]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_debit_notes`, debitNotes); }, [user, liveCloud, tenantId, debitNotes]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_supplier_payments`, supplierPayments); }, [user, liveCloud, tenantId, supplierPayments]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_expenses`, expenses); }, [user, liveCloud, tenantId, expenses]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_visits`, visits); }, [user, liveCloud, tenantId, visits]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_deliveries`, deliveries); }, [user, liveCloud, tenantId, deliveries]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_claims`, claims); }, [user, liveCloud, tenantId, claims]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_audit_logs`, auditLogs); }, [user, liveCloud, tenantId, auditLogs]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_organisations`, organisations); }, [user, liveCloud, tenantId, organisations]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_license_keys`, licenseKeys); }, [user, liveCloud, tenantId, licenseKeys]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_saas_invoices`, saasBillingInvoices); }, [user, liveCloud, tenantId, saasBillingInvoices]);
  useEffect(() => { if (user && !liveCloud) saveLocalState('platform_commercial_config', platformConfig); }, [user, liveCloud, platformConfig]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_invites`, invites); }, [user, liveCloud, tenantId, invites]);
  useEffect(() => { if (user && !liveCloud) saveLocalState(`${tenantId}_company_settings`, companySettings); }, [user, liveCloud, tenantId, companySettings]);

  const queueFailedSync = (collectionName: string, docId: string, record: Record<string, unknown>, errMsg: string) => {
    setSyncError(`Cloud sync failed for ${collectionName}/${docId}: ${errMsg}`);
    setSyncStatus('SYNC_ERROR');
    setPendingSyncs((prev) => {
      const next: PendingSyncItem[] = [
        {
          id: `${collectionName}_${docId}`,
          collectionName,
          docId,
          record,
          lastError: errMsg,
          failedAt: new Date().toISOString()
        },
        ...prev.filter((x) => x.id !== `${collectionName}_${docId}`)
      ];
      savePendingSyncQueue(tenantId, next);
      return next;
    });
  };

  const syncDoc = <T extends { id: string }>(col: string, record: T) => {
    if (!liveCloud) return;
    void upsertFirestoreDoc(tenantId, col, record).then((res) => {
      if (!res.ok) {
        queueFailedSync(col, record.id, record as unknown as Record<string, unknown>, res.error || 'Write rejected');
      } else {
        setSyncStatus('CLOUD_LIVE');
      }
    });
  };

  const syncMany = <T extends { id: string }>(col: string, records: T[]) => {
    if (!liveCloud || records.length === 0) return;
    void upsertFirestoreBatch(tenantId, col, records).then((res) => {
      if (!res.ok) {
        const msg = res.errors[0] || 'Batch write rejected';
        records.forEach((r) => queueFailedSync(col, r.id, r as unknown as Record<string, unknown>, msg));
      } else {
        setSyncStatus('CLOUD_LIVE');
      }
    });
  };

  const retryPendingSyncs = async (): Promise<number> => {
    if (!liveCloud || pendingSyncs.length === 0) return 0;
    const remaining: PendingSyncItem[] = [];
    let succeeded = 0;

    for (const item of pendingSyncs) {
      const res = await upsertFirestoreDoc(tenantId, item.collectionName, {
        ...(item.record as Record<string, unknown>),
        id: item.docId
      });
      if (res.ok) {
        succeeded += 1;
      } else {
        remaining.push({ ...item, lastError: res.error || 'Retry failed' });
      }
    }

    setPendingSyncs(remaining);
    savePendingSyncQueue(tenantId, remaining);
    if (remaining.length === 0) {
      setSyncError(null);
      setSyncStatus('CLOUD_LIVE');
    }
    return succeeded;
  };

  const loadSampleStarterData = async () => {
    setBranches(DEMO_BRANCHES);
    setPrincipals(DEMO_PRINCIPALS);
    setRetailers(DEMO_RETAILERS);
    setProducts(DEMO_PRODUCTS);
    setBatches(DEMO_BATCHES);
    setSchemes(DEMO_SCHEMES);
    setPurchaseOrders(DEMO_PURCHASE_ORDERS);
    setSalesOrders(DEMO_SALES_ORDERS);
    setPurchaseInvoices(DEMO_PURCHASE_INVOICES);
    setExpenses(DEMO_EXPENSES);
    setVisits(DEMO_VISITS);
    setDeliveries(DEMO_DELIVERIES);
    if (liveCloud) {
      await Promise.all([
        upsertFirestoreBatch(tenantId, 'branches', DEMO_BRANCHES),
        upsertFirestoreBatch(tenantId, 'principals', DEMO_PRINCIPALS),
        upsertFirestoreBatch(tenantId, 'retailers', DEMO_RETAILERS),
        upsertFirestoreBatch(tenantId, 'products', DEMO_PRODUCTS),
        upsertFirestoreBatch(tenantId, 'inventory_batches', DEMO_BATCHES),
        upsertFirestoreBatch(tenantId, 'schemes', DEMO_SCHEMES),
        upsertFirestoreBatch(tenantId, 'purchase_orders', DEMO_PURCHASE_ORDERS),
        upsertFirestoreBatch(tenantId, 'sales_orders', DEMO_SALES_ORDERS),
        upsertFirestoreBatch(tenantId, 'purchase_invoices', DEMO_PURCHASE_INVOICES),
        upsertFirestoreBatch(tenantId, 'expenses', DEMO_EXPENSES),
        upsertFirestoreBatch(tenantId, 'visits', DEMO_VISITS),
        upsertFirestoreBatch(tenantId, 'deliveries', DEMO_DELIVERIES)
      ]);
    }
  };

  const restoreFromBackupData = async (data: Record<string, unknown[]>) => {
    const writes: Array<Promise<unknown>> = [];
    const applyCol = <T extends { id: string }>(
      key: string,
      firestoreCol: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      const arr = data[key];
      if (Array.isArray(arr)) {
        const typed = arr as T[];
        setter(typed);
        if (liveCloud && typed.length > 0) {
          writes.push(upsertFirestoreBatch(tenantId, firestoreCol, typed));
        }
      }
    };

    if (Array.isArray(data.companySettings) && data.companySettings[0]) {
      const cs = data.companySettings[0] as CompanySettings;
      setCompanySettings(cs);
      if (liveCloud) writes.push(upsertFirestoreDoc(tenantId, 'settings', cs));
    }

    applyCol<BranchWarehouse>('branches', 'branches', setBranches);
    applyCol<PrincipalCompany>('principals', 'principals', setPrincipals);
    applyCol<Retailer>('retailers', 'retailers', setRetailers);
    applyCol<ProductSKU>('products', 'products', setProducts);
    applyCol<InventoryBatch>('batches', 'inventory_batches', setBatches);
    applyCol<TradeScheme>('schemes', 'schemes', setSchemes);
    applyCol<StockMovement>('stockMovements', 'stock_movements', setStockMovements);
    applyCol<PurchaseOrder>('purchaseOrders', 'purchase_orders', setPurchaseOrders);
    applyCol<SalesOrder>('salesOrders', 'sales_orders', setSalesOrders);
    applyCol<GSTInvoice>('invoices', 'invoices', setInvoices);
    applyCol<CreditNote>('creditNotes', 'credit_notes', setCreditNotes);
    applyCol<PaymentReceipt>('payments', 'payments', setPayments);
    applyCol<PurchaseInvoice>('purchaseInvoices', 'purchase_invoices', setPurchaseInvoices);
    applyCol<DebitNote>('debitNotes', 'debit_notes', setDebitNotes);
    applyCol<SupplierPayment>('supplierPayments', 'supplier_payments', setSupplierPayments);
    applyCol<OperatingExpense>('expenses', 'expenses', setExpenses);
    applyCol<FieldVisit>('visits', 'visits', setVisits);
    applyCol<DeliveryAssignment>('deliveries', 'deliveries', setDeliveries);
    applyCol<AuditLog>('auditLogs', 'audit_logs', setAuditLogs);

    if (writes.length > 0) {
      await Promise.all(writes);
    }
  };

  return {
    branches, setBranches,
    principals, setPrincipals,
    retailers, setRetailers,
    products, setProducts,
    batches, setBatches,
    schemes, setSchemes,
    stockMovements, setStockMovements,
    purchaseOrders, setPurchaseOrders,
    salesOrders, setSalesOrders,
    invoices, setInvoices,
    creditNotes, setCreditNotes,
    payments, setPayments,
    purchaseInvoices, setPurchaseInvoices,
    debitNotes, setDebitNotes,
    supplierPayments, setSupplierPayments,
    expenses, setExpenses,
    visits, setVisits,
    deliveries, setDeliveries,
    claims, setClaims,
    auditLogs, setAuditLogs,
    organisations, setOrganisations,
    currentTenantOrg, setCurrentTenantOrg,
    licenseKeys, setLicenseKeys,
    saasBillingInvoices, setSaasBillingInvoices,
    platformConfig, setPlatformConfig,
    teamMembers, setTeamMembers,
    invites, setInvites,
    companySettings, setCompanySettings,
    syncStatus,
    syncError,
    setSyncError,
    pendingSyncs,
    retryPendingSyncs,
    loadSampleStarterData,
    restoreFromBackupData,
    liveCloud,
    syncDoc,
    syncMany
  };
}
