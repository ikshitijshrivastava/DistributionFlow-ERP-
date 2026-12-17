import React, { useEffect, useRef, useState } from 'react';
import { generateDocumentId } from './lib/idGenerator';
import { Cloud, Megaphone, Plus } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  AppLanguage, AuditLog, BankReconciliationRecord, BranchWarehouse, ChequeStatus, CompanySettings, CreditNote, DayCloseRecord, DebitNote, DoorstepAdjustmentReasonCode, EstimateChallan, ExceptionPolicyMap, ExceptionRecord, GrnLineInput, GSTInvoice, InventoryBatch, JournalEntry, LicenseKey, OfflineOrderItem, OperatingExpense, PaymentMode, PaymentReceipt, PaymentReceiptType, RecordExceptionFlag, PlatformCommercialConfig, PrincipalAuthRequest, PrincipalCompany, ProductSKU, PurchaseInvoice, PurchaseOrder, Retailer, SaasBillingInvoice, SalesOrder, SalesTarget, StockAdjustmentRequest, StockMovement, SupplierPayment, SupportTicketCategory, DeliveryAssignment, SupportTicketPriority, TenantInvite, TenantOrganisation, TradeScheme, UserProfile, VendorLead, VendorMember, VendorSupportTicket
} from './types/domain';
import { DEMO_DISTRIBUTOR_SNAPSHOTS } from './data/demoData';
import {
  formatINR
} from './lib/indianFormat';
import { getNearExpiryBatches, getReorderSuggestions } from './lib/fefoEngine';
import { buildPaymentIdempotencyKey, calculateAgeingBuckets, reversePaymentReceipt } from './lib/orderToCashEngine';
import { subMoney, sumMoney } from './lib/moneyMath';
import {
  executeCreditNoteTransactionCore,
  executeGrnTransactionCore,
  executeInvoiceTransactionCore,
  executePaymentTransactionCore,
  executeReconcilePendingReceiptCore,
  runSimulatedTransaction,
  SimulatedTenantStoreState
} from './lib/transactionEngine';
import {
  createCreditNoteAtomicInFirestore,
  deleteFirestoreDoc,
  createGstInvoiceAtomicInFirestore,
  createLicenseKeyInFirestore,
  receiveGrnAtomicInFirestore,
  reconcilePendingReceiptAtomicInFirestore,
  recordPaymentAtomicInFirestore,
  createSaasBillingInvoiceInFirestore,
  createTenantInviteInFirestore,
  loadOfflineOrderQueue,
  redeemLicenseKeyInFirestore,
  saveOfflineOrderQueue,
  revokeLicenseKeyInFirestore,
  revokeTenantInviteInFirestore,
  reviewPrincipalAuthRequestInFirestore,
  savePlatformConfigInFirestore,
  submitPrincipalAuthRequestInFirestore,
  updateTeamMemberInFirestore,
  updateTenantOrganisationInFirestore,
  upsertVendorLeadInFirestore,
  upsertVendorMemberInFirestore,
  upsertVendorTicketInFirestore
} from './lib/storageService';
import {
  canAccessTab, hasPermission, isOwnerLevelRole, ROLE_HOME_TAB
} from './lib/rbac';
import { loadSavedLanguage, saveLanguage, t } from './lib/i18n';
import { AppTabId } from './lib/helpIndex';
import { useTenantData } from './hooks/useTenantData';
import { useConcurrentScreens } from './hooks/useConcurrentScreens';
import { LoginScreen } from './components/LoginScreen';
import { AppSidebar } from './components/AppSidebar';
import { AppTopHeader } from './components/AppTopHeader';
import { AppWorkspaceViews } from './components/AppWorkspaceViews';
import { AppModalsHost } from './components/AppModalsHost';
import type { CrudModalType } from './components/MasterCrudModals';
import type { BulkImportKind } from './components/BulkImportModal';
import { computeGstr3bSummary } from './lib/payablesAndGstr3bEngine';
import { buildOperationalAlerts } from './lib/cashbookAndStockAuditEngine';
import { SubscriptionLicenseWidget } from './components/SubscriptionLicenseWidget';
import {
  buildFieldCollectionReceipt,
  canDirectlyReconcileCollections,
  restockCancelledInvoiceBatches
} from './lib/grnAndFieldReconciliationEngine';
import {
  buildLiveDistributorSnapshots,
  filterAlertsForUser,
  toProductCatalogItem,
  toStockAvailabilityItem
} from './lib/stakeholderIsolationEngine';
import {
  adjustConflictOrderQty,
  countOfflineOrderQueue,
  enqueueOfflineOrderIdempotent,
  getEffectiveSyncStatus,
  getOfflineOrderIdempotencyId,
  removeOfflineOrderItem,
  syncOfflineOrdersWithStockCheck
} from './lib/offlineOrderSyncEngine';
import {
  computeFirstLoginWizardProgress,
  isSetupWizardDismissed,
  setSetupWizardDismissed,
  SetupWizardStepId
} from './lib/setupWizardEngine';
import {
  filterSidebarGroupsForMode,
  loadSimpleModePreference,
  saveSimpleModePreference
} from './lib/simpleModeConfig';
import { applySameDayInvoiceEdit } from './lib/quickSaleEngine';
import { buildEntitledNavigationGroups } from './lib/appNavigationBuilder';
import { buildInvoiceDraftFromSalesOrder } from './lib/invoiceWorkflowHelpers';
import { downloadLocalCsvBackup, downloadLocalJsonBackup } from './lib/localBackupEngine';
import {
  consumeUndoDeletion,
  getActiveUndoDeletions,
  recordUndoableDeletion,
  UndoDeletionEntry
} from './lib/undoDeletionEngine';
import { UndoDeletionToast } from './components/UndoDeletionToast';
import { applyChallanDoorstepAdjustment, DoorstepLineEdit } from './lib/challanDoorstepEngine';
import {
  applyNegativeStockClearance,
  detectNegativeStockClearanceCandidates,
  NegativeStockClearanceOffer
} from './lib/selfHealingEngine';
import {
  isPracticeModeEnabled,
  setPracticeModeEnabled,
  wipePracticeModeData
} from './lib/practiceModeEngine';
import {
  applyAdvanceReceiptToOldestInvoices,
  buildEnhancedPaymentSettlement,
  markChequeAsBounced,
  markChequeAsCleared,
  markChequeAsDeposited
} from './lib/enhancedPaymentsEngine';
import {
  computeExtendedExpiry,
  evaluateTenantAccess,
  getEffectivePlans,
  validateLicenseKey
} from './lib/ownerConsoleEngine';


export default function App() {
  const { user, loading, demoMode, demoVendorMode, vendorOriginSession, vendorRole, isSuperAdmin, companyName, switchDemoRole, switchDemoVendorRole, launchCustomerDemoFromVendor, returnToVendorConsole, logout } = useAuth();
  const [practiceMode, setPracticeMode] = useState<boolean>(false);

  useEffect(() => {
    if (!user) {
      setPracticeMode(false);
      return;
    }
    setPracticeMode(isPracticeModeEnabled(user.tenantId));
    setRecentDeletions(getActiveUndoDeletions(user.tenantId));
  }, [user]);
  const {
    branches, setBranches,
    principals, setPrincipals,
    retailers, setRetailers,
    products, setProducts,
    batches, setBatches,
    schemes, setSchemes,
    stockMovements, setStockMovements,
    stockAdjustments, setStockAdjustments,
    purchaseOrders, setPurchaseOrders,
    salesOrders, setSalesOrders,
    estimates, setEstimates,
    invoices, setInvoices,
    creditNotes, setCreditNotes,
    payments, setPayments,
    purchaseInvoices, setPurchaseInvoices,
    debitNotes, setDebitNotes,
    supplierPayments, setSupplierPayments,
    expenses, setExpenses,
    manualJournals, setManualJournals,
    bankReconciliations, setBankReconciliations,
    dayCloses, setDayCloses,
    targets, setTargets,
    visits, setVisits,
    deliveries, setDeliveries,
    claims, setClaims,
    principalAuthRequests, setPrincipalAuthRequests,
    auditLogs, setAuditLogs,
    exceptions, setExceptions,
    exceptionPolicies,
    saveExceptionPolicies,
    saveExceptionRecord,
    organisations, setOrganisations,
    currentTenantOrg, setCurrentTenantOrg,
    licenseKeys, setLicenseKeys,
    saasBillingInvoices, setSaasBillingInvoices,
    vendorLeads, setVendorLeads,
    vendorTickets, setVendorTickets,
    vendorTeam, setVendorTeam,
    mySupportTickets, setMySupportTickets,
    platformConfig, setPlatformConfig,
    teamMembers, setTeamMembers,
    invites, setInvites,
    companySettings, setCompanySettings,
    isOnline,
    syncStatus,
    syncError,
    setSyncError,
    pendingSyncs,
    recordLimit,
    loadMoreRecords,
    historyWindowDays,
    loadOlderHistory,
    dailyReads,
    retryPendingSyncs,
    loadSampleStarterData,
    resetPracticeSampleData,
    restoreFromBackupData,
    liveCloud,
    commitAtomic,
    syncAudit,
    syncDoc,
    syncMany
  } = useTenantData(user, demoMode, companyName, isSuperAdmin, practiceMode);

  const { activeScreens: activeScreensCount } = useConcurrentScreens(user, liveCloud);
  const [activeTab, setActiveTab] = useState<AppTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [lang, setLang] = useState<AppLanguage>(() => loadSavedLanguage());
  const [simpleMode, setSimpleMode] = useState<boolean>(() => loadSimpleModePreference());
  const [hiddenTestOfflineUnlocked, setHiddenTestOfflineUnlocked] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      return new URLSearchParams(window.location.search).get('testOffline') === '1';
    } catch {
      return false;
    }
  });
  const [testOfflineOverride, setTestOfflineOverride] = useState<boolean>(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineOrderItem[]>([]);
  const [showSetupWizard, setShowSetupWizard] = useState<boolean>(false);
  const [negativeStockOffer, setNegativeStockOffer] = useState<NegativeStockClearanceOffer | null>(null);
  const [recentDeletions, setRecentDeletions] = useState<UndoDeletionEntry[]>([]);
  const [dismissedUndoId, setDismissedUndoId] = useState<string | null>(null);
  const setupWizardAutoCheckedRef = useRef<string | null>(null);

  const effectiveOnline = isOnline && !testOfflineOverride;

  const handleChangeLang = (next: AppLanguage) => {
    setLang(next);
    saveLanguage(next);
  };
  const handleToggleSimpleMode = () => {
    setSimpleMode((prev) => {
      const next = !prev;
      saveSimpleModePreference(next);
      return next;
    });
  };
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [showLogoutGuard, setShowLogoutGuard] = useState(false);
  const inFlightPaymentRef = useRef<boolean>(false);
  const demoInvoiceSeqRef = useRef<number>(1);
  const [activeHelpId, setActiveHelpId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Master CRUD modal state
  const [crudModal, setCrudModal] = useState<CrudModalType | null>(null);
  const [editingRetailer, setEditingRetailer] = useState<Retailer | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductSKU | null>(null);
  const [editingBranch, setEditingBranch] = useState<BranchWarehouse | null>(null);
  const [editingPrincipal, setEditingPrincipal] = useState<PrincipalCompany | null>(null);
  const [bulkImportKind, setBulkImportKind] = useState<BulkImportKind | null>(null);

  // Collections Form State
  const [payRetailerId, setPayRetailerId] = useState<string>(retailers[0]?.id ?? '');
  const [payAmount, setPayAmount] = useState<number>(5000);
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState<string>('UPI-434299102');

  useEffect(() => {
    if (!payRetailerId && retailers[0]) {
      setPayRetailerId(retailers[0].id);
    }
  }, [payRetailerId, retailers]);

  // Load persisted offline order queue whenever the active tenant changes
  useEffect(() => {
    if (!user) return;
    setOfflineQueue(loadOfflineOrderQueue(user.tenantId));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    saveOfflineOrderQueue(user.tenantId, offlineQueue);
  }, [user, offlineQueue]);

  // First-Login Setup Wizard progress & auto-open for newly signed-up distributors
  const setupWizardProgress = computeFirstLoginWizardProgress({
    companySettings,
    branches,
    products,
    retailers,
    invoices
  });

  useEffect(() => {
    if (!user || demoMode || user.role !== 'distributor_owner') return;
    if (setupWizardAutoCheckedRef.current === user.tenantId) return;
    setupWizardAutoCheckedRef.current = user.tenantId;
    if (!setupWizardProgress.isComplete && !isSetupWizardDismissed(user.tenantId)) {
      setShowSetupWizard(true);
    }
  }, [user, demoMode, setupWizardProgress.isComplete]);

  // Auto-sync pending offline orders as soon as connection returns (waits for cloud hydration so live stock & masters are loaded!)
  useEffect(() => {
    if (!user || !effectiveOnline) return;
    if (liveCloud && (syncStatus === 'CLOUD_SYNCING' || (retailers.length === 0 && products.length === 0))) return;
    const hasPending = offlineQueue.some((q) => getEffectiveSyncStatus(q) === 'PENDING');
    if (!hasPending) return;

    const defaultWh = branches[0]?.id ?? 'br-blr-01';
    const res = syncOfflineOrdersWithStockCheck({
      queue: offlineQueue,
      batches,
      products,
      retailers,
      existingSalesOrders: salesOrders,
      defaultWarehouseId: defaultWh,
      actorName: user.displayName,
      includeConflicts: false
    });

    const changed =
      res.syncedCount > 0 ||
      res.conflictCount > 0 ||
      res.skippedDuplicateCount > 0;
    if (!changed) return;

    setOfflineQueue(res.updatedQueue);
    if (res.createdSalesOrders.length > 0) {
      setSalesOrders((prev) => {
        const existingIds = new Set(prev.map((o) => o.id));
        const fresh = res.createdSalesOrders.filter((o) => !existingIds.has(o.id));
        return [...fresh, ...prev];
      });
      commitAtomic(
        res.createdSalesOrders.map((o) => ({
          collectionName: 'sales_orders',
          docId: o.id,
          record: o as unknown as Record<string, unknown>
        }))
      );
    }

    if (res.conflictCount > 0 && res.syncedCount > 0) {
      setStatusBanner(
        `Auto-synced ${res.syncedCount} offline order(s). ${res.conflictCount} order(s) need attention due to stock conflicts.`
      );
    } else if (res.conflictCount > 0) {
      setStatusBanner(
        `${res.conflictCount} offline order(s) need attention due to insufficient live stock at sync time.`
      );
    } else if (res.syncedCount > 0) {
      setStatusBanner(
        `Auto-synced ${res.syncedCount} offline order(s) to Sales Orders after verifying live stock.`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveOnline, offlineQueue, user, liveCloud, syncStatus, retailers.length, products.length, batches.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setShowGlobalSearch(true);
      } else if (e.key === 'Escape') {
        setShowGlobalSearch(false);
        setMobileMenuOpen(false);
        setProfileMenuOpen(false);
        setShowAlerts(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!canAccessTab(user, activeTab, isSuperAdmin)) {
      setActiveTab(ROLE_HOME_TAB[user.role] ?? 'dashboard');
    }
  }, [user, activeTab, isSuperAdmin]);

  useEffect(() => {
    if ((demoMode && demoVendorMode) || (isSuperAdmin && user?.tenantId === 'vendor-parent-org')) {
      setActiveTab('ownerConsole');
    }
  }, [demoMode, demoVendorMode, isSuperAdmin, user?.tenantId]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">
        Loading DistributionFlow-ERP...
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const activeCompanyTitle = companySettings.legalName || companyName;

  const pushAudit = (
    action: string,
    entityType: string,
    entityId: string,
    summary: string,
    beforeSnapshot?: string,
    afterSnapshot?: string
  ) => {
    const entry: AuditLog = {
      id: generateDocumentId('aud'),
      tenantId: user.tenantId,
      actorUid: user.uid,
      actorName: user.displayName,
      actorRole: user.role,
      action,
      entityType,
      entityId,
      summary,
      beforeSnapshot,
      afterSnapshot,
      verificationSource: 'CLIENT_VERIFIED_SESSION',
      createdAt: new Date().toISOString()
    };
    setAuditLogs((prev) => [entry, ...prev]);
    syncAudit(entry);
  };

  const nearExpiry = getNearExpiryBatches(batches, 60);
  const reorderList = getReorderSuggestions(products, batches);
  const ageing = calculateAgeingBuckets(invoices);
  const gstr3b = computeGstr3bSummary(invoices, creditNotes, purchaseInvoices, debitNotes);
  const totalBilled = sumMoney(invoices.filter((i) => i.status !== 'CANCELLED').map((i) => i.grandTotal));
  const totalCollected = sumMoney(
    payments
      .filter((p) => p.reconciliationStatus !== 'PENDING_RECONCILIATION' && p.reconciliationStatus !== 'REVERSED')
      .map((p) => p.amount)
  );
  const rawOperationalAlerts = buildOperationalAlerts({
    batches,
    products,
    retailers,
    salesOrders,
    invoices,
    deliveries,
    purchaseInvoices,
    pendingSyncCount: pendingSyncs.length
  });

  const currentMonthPrefix = new Date().toISOString().slice(0, 7);
  const currentMonthInvoicesCount = invoices.filter((i) => i.status !== 'CANCELLED' && i.invoiceDate.startsWith(currentMonthPrefix)).length;
  const effectivePlans = getEffectivePlans(platformConfig);
  const liveTenantUsage = {
    activeUsers: Math.max(1, teamMembers.filter((m) => m.active).length),
    activeScreens: activeScreensCount,
    warehouses: Math.max(1, branches.length),
    monthlyInvoices: currentMonthInvoicesCount
  };
  const tenantAccess = evaluateTenantAccess(currentTenantOrg, liveTenantUsage, undefined, effectivePlans);
  const workspaceLocked = !tenantAccess.allowed && !isSuperAdmin;
  const sellerBranch = branches[0] ?? {
    id: 'br-hq-01',
    name: `${activeCompanyTitle} — Main Warehouse`,
    code: 'HQ-01',
    type: 'both' as const,
    city: companySettings.city || 'Head Office',
    stateCode: companySettings.stateCode || '29',
    gstin: companySettings.gstin || undefined,
    active: true
  };

  const { sidebarGroups, allowedTabsSet } = buildEntitledNavigationGroups({
    user,
    lang,
    isSuperAdmin,
    currentTenantOrg
  });

  const {
    displayedGroups: displayedSidebarGroups,
    advancedHiddenCount,
    canToggleSimpleMode
  } = filterSidebarGroupsForMode(sidebarGroups, simpleMode, user.role, isSuperAdmin);

  const offlineQueueCounts = countOfflineOrderQueue(offlineQueue);
  const totalHeaderPendingCount = pendingSyncs.length + offlineQueueCounts.pendingCount;

  // Zero-leak Smart Alerts: every role sees ONLY alerts for their authorized screens
  const operationalAlerts = filterAlertsForUser(rawOperationalAlerts, allowedTabsSet);

  // Live Principal Network Snapshots (no static demo snapshots in live accounts)
  const livePrincipalSnapshots = demoMode
    ? DEMO_DISTRIBUTOR_SNAPSHOTS
    : buildLiveDistributorSnapshots({
        tenantId: user.tenantId,
        companyName: activeCompanyTitle,
        city: companySettings.city || sellerBranch.city,
        stateCode: companySettings.stateCode || sellerBranch.stateCode,
        principals,
        purchaseInvoices,
        salesInvoices: invoices,
        batches,
        retailers,
        claims
      });

  // Helper to construct a simulated optimistic-concurrency store for Demo Mode
  const buildDemoSimState = (): SimulatedTenantStoreState => {
    const existingNums = invoices
      .map((i) => {
        const m = i.invoiceNumber.match(/(\d+)$/);
        return m ? Number(m[1]) : 0;
      })
      .filter((n) => Number.isFinite(n));
    const currentSeq = Math.max(demoInvoiceSeqRef.current, ...existingNums, 0);
    demoInvoiceSeqRef.current = currentSeq;
    const idemKeys = new Set<string>(
      payments
        .filter((p) => p.reconciliationStatus !== 'REVERSED')
        .map((p) => p.idempotencyKey || buildPaymentIdempotencyKey(p.retailerId, p.amount, p.referenceNo, p.date))
    );
    return {
      lastInvoiceSeq: currentSeq,
      retailers: retailers.map((r) => ({ ...r })),
      batches: batches.map((b) => ({ ...b })),
      invoices: invoices.map((i) => ({ ...i })),
      salesOrders: salesOrders.map((o) => ({ ...o })),
      purchaseOrders: purchaseOrders.map((p) => ({ ...p })),
      principals: principals.map((pr) => ({ ...pr })),
      purchaseInvoices: purchaseInvoices.map((pi) => ({ ...pi })),
      creditNotes: creditNotes.map((cn) => ({ ...cn })),
      payments: payments.map((p) => ({ ...p })),
      paymentIdempotencyKeys: idemKeys,
      stockMovements: stockMovements.map((m) => ({ ...m }))
    };
  };

  // Handlers (Phase 21: Single-Transaction Atomic Integrity — ZERO fallback invoice numbers!)
  const handleCreateInvoice = async (
    invoiceDraft: Omit<GSTInvoice, 'invoiceNumber'>,
    _previewBatches: InventoryBatch[],
    retailerId: string,
    linkedSalesOrder?: SalesOrder
  ): Promise<GSTInvoice | null> => {
    if (!tenantAccess.canCreateInvoice && !isSuperAdmin) {
      setStatusBanner(
        `Monthly GST Invoice quota reached (${liveTenantUsage.monthlyInvoices}/${tenantAccess.limits.maxMonthlyInvoices}). Redeem a License Key under Company & GST to upgrade.`
      );
      return null;
    }

    const warehouseId = linkedSalesOrder?.warehouseId || sellerBranch.id;
    const neededSkuIds = new Set(invoiceDraft.lines.map((l) => l.skuId));
    const candidateBatchIds = batches
      .filter((b) => b.warehouseId === warehouseId && neededSkuIds.has(b.skuId))
      .map((b) => b.id);

    if (candidateBatchIds.length === 0) {
      setStatusBanner('Error: No matching warehouse inventory batches found. Receive GRN before billing.');
      return null;
    }

    const txParams = {
      invoiceDraft: { ...invoiceDraft, retailerId },
      invoicePrefix: companySettings.invoicePrefix,
      warehouseId,
      candidateBatchIds,
      actorName: user.displayName,
      linkedSalesOrder,
      exceptionOverride: invoiceDraft.exceptionOverride
    };

    if (liveCloud) {
      if (!isOnline) {
        setStatusBanner(
          'Cannot create GST Invoice offline: live sequential invoice number & stock check require an active cloud connection. No fallback invoice was created.'
        );
        return null;
      }
      const res = await createGstInvoiceAtomicInFirestore(user.tenantId, txParams);
      if (!res.ok) {
        setStatusBanner(`Invoice creation blocked: ${res.error}`);
        return null;
      }
      const { invoice, changedBatches, updatedRetailer, movements, updatedSalesOrder } = res.data;
      const changedMap = new Map(changedBatches.map((b) => [b.id, b]));
      setBatches((prev) => prev.map((b) => changedMap.get(b.id) ?? b));
      setInvoices((prev) => [invoice, ...prev.filter((i) => i.id !== invoice.id)]);
      setRetailers((prev) => prev.map((r) => (r.id === updatedRetailer.id ? updatedRetailer : r)));
      if (movements.length > 0) {
        setStockMovements((prev) => [...movements, ...prev]);
      }
      if (updatedSalesOrder) {
        setSalesOrders((prev) => prev.map((o) => (o.id === updatedSalesOrder.id ? updatedSalesOrder : o)));
      }
      pushAudit(
        'GST_INVOICE_CREATED',
        'invoice',
        invoice.id,
        `Atomically billed ${invoice.invoiceNumber} (${invoice.lines.length} SKU) for ${invoice.retailerName} — ${formatINR(invoice.grandTotal)}`
      );
      return invoice;
    }

    // Demo Mode: same transactional core with optimistic concurrency
    try {
      const simState = buildDemoSimState();
      const out = await runSimulatedTransaction(simState, (tx) =>
        executeInvoiceTransactionCore(tx, txParams)
      );
      demoInvoiceSeqRef.current = out.nextSeq;
      setBatches(simState.batches);
      setInvoices(simState.invoices);
      setRetailers(simState.retailers);
      setStockMovements(simState.stockMovements);
      if (out.updatedSalesOrder) {
        setSalesOrders(simState.salesOrders);
      }
      pushAudit(
        'GST_INVOICE_CREATED',
        'invoice',
        out.invoice.id,
        `Generated ${out.invoice.invoiceNumber} (${out.invoice.lines.length} SKU) for ${out.invoice.retailerName} — ${formatINR(out.invoice.grandTotal)}`
      );
      return out.invoice;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invoice transaction failed.';
      setStatusBanner(`Invoice creation blocked: ${msg}`);
      return null;
    }
  };

  const handleCreateCreditNote = async (
    note: CreditNote,
    originalInvoice: GSTInvoice
  ): Promise<boolean> => {
    const txParams = { note, originalInvoiceId: originalInvoice.id };

    if (liveCloud) {
      if (!isOnline) {
        setStatusBanner('Cannot issue Credit Note offline: live invoice balance verification requires an active connection.');
        return false;
      }
      const res = await createCreditNoteAtomicInFirestore(user.tenantId, txParams);
      if (!res.ok) {
        setStatusBanner(`Credit Note blocked: ${res.error}`);
        return false;
      }
      const { updatedInvoice, updatedRetailer } = res.data;
      setCreditNotes((prev) => [note, ...prev.filter((c) => c.id !== note.id)]);
      setInvoices((prev) => prev.map((i) => (i.id === updatedInvoice.id ? updatedInvoice : i)));
      setRetailers((prev) => prev.map((r) => (r.id === updatedRetailer.id ? updatedRetailer : r)));
      pushAudit(
        'GST_CREDIT_NOTE_ISSUED',
        'credit_note',
        note.id,
        `Atomically issued ${note.creditNoteNumber} (${formatINR(note.totalCredit)}, ${note.reason}) against ${originalInvoice.invoiceNumber}`
      );
      return true;
    }

    try {
      const simState = buildDemoSimState();
      await runSimulatedTransaction(simState, (tx) =>
        executeCreditNoteTransactionCore(tx, txParams)
      );
      setCreditNotes(simState.creditNotes);
      setInvoices(simState.invoices);
      setRetailers(simState.retailers);
      pushAudit(
        'GST_CREDIT_NOTE_ISSUED',
        'credit_note',
        note.id,
        `Issued ${note.creditNoteNumber} (${formatINR(note.totalCredit)}, ${note.reason}) against ${originalInvoice.invoiceNumber}`
      );
      return true;
    } catch (err) {
      setStatusBanner(`Credit Note blocked: ${err instanceof Error ? err.message : 'Transaction failed.'}`);
      return false;
    }
  };

  const handleConfirmGrn = async (
    po: PurchaseOrder,
    supplierInvoiceNo: string,
    grnLines: GrnLineInput[]
  ): Promise<boolean> => {
    const principal = principals.find((p) => p.id === po.principalId);
    const txParams = {
      po,
      supplierInvoiceNo,
      grnLines,
      products,
      fallbackPrincipal: principal,
      buyerStateCode: companySettings.stateCode || sellerBranch.stateCode,
      actorName: user.displayName
    };

    if (liveCloud) {
      if (!isOnline) {
        setStatusBanner('Cannot receive GRN offline: live Purchase Order verification requires an active connection.');
        return false;
      }
      const res = await receiveGrnAtomicInFirestore(user.tenantId, txParams);
      if (!res.ok) {
        setStatusBanner(`GRN blocked: ${res.error}`);
        return false;
      }
      const { updatedPo, newBill, newBatches, movements } = res.data;
      setBatches((prev) => [...newBatches, ...prev]);
      setPurchaseOrders((prev) => prev.map((p) => (p.id === updatedPo.id ? updatedPo : p)));
      setPurchaseInvoices((prev) => [newBill, ...prev]);
      setStockMovements((prev) => [...movements, ...prev]);
      pushAudit(
        'GRN_RECEIVED',
        'purchase_order',
        po.id,
        `Atomically received GRN for ${po.poNumber} (${newBatches.length} batch(es), Bill ${newBill.supplierInvoiceNo})`
      );
      const healOffer = detectNegativeStockClearanceCandidates({
        newBatches,
        existingBatches: batches,
        products,
        billNumber: newBill.supplierInvoiceNo
      });
      if (healOffer) setNegativeStockOffer(healOffer);
      setStatusBanner(`GRN received for ${po.poNumber}. Tracked FEFO batches & Supplier ITC Bill ${newBill.supplierInvoiceNo} saved.`);
      return true;
    }

    try {
      const simState = buildDemoSimState();
      const out = await runSimulatedTransaction(simState, (tx) =>
        executeGrnTransactionCore(tx, txParams)
      );
      setBatches(simState.batches);
      setPurchaseOrders(simState.purchaseOrders);
      setPurchaseInvoices(simState.purchaseInvoices);
      setStockMovements(simState.stockMovements);
      pushAudit(
        'GRN_RECEIVED',
        'purchase_order',
        po.id,
        `Received GRN for ${po.poNumber} (${out.newBatches.length} batch(es), Bill ${out.newBill.supplierInvoiceNo})`
      );
      const healOffer = detectNegativeStockClearanceCandidates({
        newBatches: out.newBatches,
        existingBatches: batches,
        products,
        billNumber: out.newBill.supplierInvoiceNo
      });
      if (healOffer) setNegativeStockOffer(healOffer);
      setStatusBanner(`GRN received for ${po.poNumber}. Tracked FEFO batches & Supplier ITC Bill ${out.newBill.supplierInvoiceNo} saved.`);
      return true;
    } catch (err) {
      setStatusBanner(`GRN blocked: ${err instanceof Error ? err.message : 'Transaction failed.'}`);
      return false;
    }
  };

  const handleRecordPayment = async () => {
    if (inFlightPaymentRef.current) return;
    const activeRetailerId = payRetailerId || retailers[0]?.id || '';
    if (payAmount <= 0 || !activeRetailerId) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const directReconcile = canDirectlyReconcileCollections(user);
    const candidateOpenInvoiceIds = invoices
      .filter((i) => i.retailerId === activeRetailerId && i.status !== 'CANCELLED' && i.balanceDue > 0)
      .map((i) => i.id);

    const txParams = {
      receiptNumber: `RCPT/26-27/${String(payments.length + 1).padStart(3, '0')}`,
      retailerId: activeRetailerId,
      candidateOpenInvoiceIds,
      amount: payAmount,
      mode: payMode,
      referenceNo: payRef,
      date: todayIso,
      collectedBy: user.displayName,
      collectedByUid: user.uid,
      directReconcile
    };

    inFlightPaymentRef.current = true;
    try {
      if (liveCloud) {
        if (!isOnline) {
          setStatusBanner('Cannot record verified payment offline: live duplicate & invoice-balance check requires an active connection.');
          return;
        }
        const res = await recordPaymentAtomicInFirestore(user.tenantId, txParams);
        if (!res.ok) {
          setStatusBanner(`Payment blocked: ${res.error}`);
          return;
        }
        const { receipt, allocatedInvoices, updatedRetailer } = res.data;
        setPayments((prev) => [receipt, ...prev.filter((p) => p.id !== receipt.id)]);
        if (allocatedInvoices.length > 0) {
          const allocMap = new Map(allocatedInvoices.map((i) => [i.id, i]));
          setInvoices((prev) => prev.map((i) => allocMap.get(i.id) ?? i));
        }
        if (updatedRetailer) {
          setRetailers((prev) => prev.map((r) => (r.id === updatedRetailer.id ? updatedRetailer : r)));
        }
        pushAudit(
          directReconcile ? 'PAYMENT_COLLECTED' : 'FIELD_PAYMENT_SUBMITTED',
          'payment',
          receipt.id,
          directReconcile
            ? `Atomically collected & reconciled ${formatINR(payAmount)} via ${payMode} (${payRef})`
            : `Field receipt ${receipt.receiptNumber} (${formatINR(payAmount)} via ${payMode}) submitted for Accounts reconciliation`
        );
        setStatusBanner(
          directReconcile
            ? `Payment ${receipt.receiptNumber} of ${formatINR(payAmount)} reconciled against live open invoices.`
            : `Field receipt ${receipt.receiptNumber} (${formatINR(payAmount)}) saved as Pending Reconciliation.`
        );
        return;
      }

      const simState = buildDemoSimState();
      const out = await runSimulatedTransaction(simState, (tx) =>
        executePaymentTransactionCore(tx, txParams)
      );
      setPayments(simState.payments);
      setInvoices(simState.invoices);
      setRetailers(simState.retailers);
      pushAudit(
        directReconcile ? 'PAYMENT_COLLECTED' : 'FIELD_PAYMENT_SUBMITTED',
        'payment',
        out.receipt.id,
        directReconcile
          ? `Collected & reconciled ${formatINR(payAmount)} via ${payMode} (${payRef})`
          : `Field receipt ${out.receipt.receiptNumber} (${formatINR(payAmount)} via ${payMode}) submitted`
      );
      setStatusBanner(
        directReconcile
          ? `Payment ${out.receipt.receiptNumber} of ${formatINR(payAmount)} reconciled against oldest open invoices.`
          : `Field receipt ${out.receipt.receiptNumber} (${formatINR(payAmount)}) saved as Pending Reconciliation.`
      );
    } catch (err) {
      setStatusBanner(`Payment blocked: ${err instanceof Error ? err.message : 'Transaction failed.'}`);
    } finally {
      window.setTimeout(() => {
        inFlightPaymentRef.current = false;
      }, 400);
    }
  };

  const handleReversePayment = (receipt: PaymentReceipt, reason: string) => {
    if (receipt.reconciliationStatus === 'REVERSED') return;
    if (!isOwnerLevelRole(user.role) && user.role !== 'accountant') return;
    const { reversedReceipt, updatedInvoices, changedInvoices, updatedRetailer } = reversePaymentReceipt(
      receipt,
      invoices,
      retailers,
      user.displayName,
      reason
    );
    setPayments((prev) => prev.map((p) => (p.id === reversedReceipt.id ? reversedReceipt : p)));
    setInvoices(updatedInvoices);
    if (updatedRetailer) {
      setRetailers((prev) => prev.map((r) => (r.id === updatedRetailer.id ? updatedRetailer : r)));
    }
    commitAtomic([
      { collectionName: 'payments', docId: reversedReceipt.id, record: reversedReceipt as unknown as Record<string, unknown> },
      ...changedInvoices.map((i) => ({
        collectionName: 'invoices',
        docId: i.id,
        record: i as unknown as Record<string, unknown>
      })),
      ...(updatedRetailer ? [{ collectionName: 'retailers', docId: updatedRetailer.id, record: updatedRetailer as unknown as Record<string, unknown> }] : [])
    ]);
    pushAudit(
      'PAYMENT_REVERSED',
      'payment',
      reversedReceipt.id,
      `Reversed ${reversedReceipt.receiptNumber} (${formatINR(reversedReceipt.amount)}). Reason: ${reason}`,
      `status=RECONCILED`,
      `status=REVERSED`
    );
    setStatusBanner(`Reversed receipt ${reversedReceipt.receiptNumber}. Invoice balances and retailer dues updated.`);
  };

  const handleDeliveryCashCollected = (delivery: DeliveryAssignment, amount: number) => {
    if (amount <= 0) return;
    const receipt = buildFieldCollectionReceipt({
      receiptNumber: `RCPT/POD/${String(payments.length + 1).padStart(3, '0')}`,
      retailerId: delivery.retailerId,
      invoiceId: delivery.invoiceId,
      amount,
      mode: 'CASH',
      referenceNo: `POD-${delivery.invoiceNumber}`,
      collectedBy: user.displayName,
      collectedByUid: user.uid,
      directReconcile: false
    });
    setPayments((prev) => [receipt, ...prev]);
    syncDoc('payments', receipt);
    pushAudit(
      'DELIVERY_CASH_PENDING',
      'payment',
      receipt.id,
      `POD cash ${formatINR(amount)} on ${delivery.invoiceNumber} recorded as Pending Reconciliation`
    );
  };

  const handleReconcilePendingReceipt = async (pending: PaymentReceipt) => {
    if (!canDirectlyReconcileCollections(user)) return;
    const candidateOpenInvoiceIds = invoices
      .filter((i) => i.retailerId === pending.retailerId && i.status !== 'CANCELLED' && i.balanceDue > 0)
      .map((i) => i.id);
    const txParams = {
      pendingReceiptId: pending.id,
      candidateOpenInvoiceIds,
      reconciledBy: user.displayName
    };

    if (liveCloud) {
      if (!isOnline) {
        setStatusBanner('Cannot reconcile field receipt offline: live invoice balance check requires an active connection.');
        return;
      }
      const res = await reconcilePendingReceiptAtomicInFirestore(user.tenantId, txParams);
      if (!res.ok) {
        setStatusBanner(`Reconciliation blocked: ${res.error}`);
        return;
      }
      const { receipt, allocatedInvoices, updatedRetailer } = res.data;
      setPayments((prev) => prev.map((p) => (p.id === receipt.id ? receipt : p)));
      if (allocatedInvoices.length > 0) {
        const allocMap = new Map(allocatedInvoices.map((i) => [i.id, i]));
        setInvoices((prev) => prev.map((i) => allocMap.get(i.id) ?? i));
      }
      if (updatedRetailer) {
        setRetailers((prev) => prev.map((r) => (r.id === updatedRetailer.id ? updatedRetailer : r)));
      }
      pushAudit(
        'FIELD_PAYMENT_RECONCILED',
        'payment',
        receipt.id,
        `Atomically reconciled field receipt ${receipt.receiptNumber} (${formatINR(receipt.amount)})`
      );
      setStatusBanner(`Reconciled field collection ${receipt.receiptNumber} (${formatINR(receipt.amount)}) against live open invoices.`);
      return;
    }

    try {
      const simState = buildDemoSimState();
      const out = await runSimulatedTransaction(simState, (tx) =>
        executeReconcilePendingReceiptCore(tx, txParams)
      );
      setPayments(simState.payments);
      setInvoices(simState.invoices);
      setRetailers(simState.retailers);
      pushAudit(
        'FIELD_PAYMENT_RECONCILED',
        'payment',
        out.receipt.id,
        `Reconciled field receipt ${out.receipt.receiptNumber} (${formatINR(out.receipt.amount)})`
      );
      setStatusBanner(`Reconciled field collection ${out.receipt.receiptNumber} (${formatINR(out.receipt.amount)}) against open invoices.`);
    } catch (err) {
      setStatusBanner(`Reconciliation blocked: ${err instanceof Error ? err.message : 'Transaction failed.'}`);
    }
  };

  const handleStockAdjustment = (batchId: string, delta: number, reason: string) => {
    const existing = batches.find((b) => b.id === batchId);
    if (!existing) return;
    const updatedBatch: InventoryBatch = {
      ...existing,
      qtyAvailable: Math.max(0, existing.qtyAvailable + delta)
    };
    const actualDelta = updatedBatch.qtyAvailable - existing.qtyAvailable;
    const movement: StockMovement = {
      id: generateDocumentId('mov-adj'),
      skuId: updatedBatch.skuId,
      batchId: updatedBatch.id,
      warehouseId: updatedBatch.warehouseId,
      type: delta >= 0 ? 'ADJUSTMENT' : 'DAMAGE',
      quantityDelta: actualDelta,
      reason,
      createdBy: user.displayName,
      createdAt: new Date().toISOString()
    };
    setBatches((prev) => prev.map((b) => (b.id === batchId ? updatedBatch : b)));
    setStockMovements((prev) => [movement, ...prev]);
    commitAtomic([
      { collectionName: 'inventory_batches', docId: updatedBatch.id, record: updatedBatch as unknown as Record<string, unknown> },
      { collectionName: 'stock_availability', docId: updatedBatch.id, record: toStockAvailabilityItem(updatedBatch) as unknown as Record<string, unknown> },
      { collectionName: 'stock_movements', docId: movement.id, record: movement as unknown as Record<string, unknown> }
    ]);
    pushAudit(delta >= 0 ? 'STOCK_IN' : 'STOCK_ADJUST_OUT', 'inventory_batch', batchId, `${reason} (${actualDelta > 0 ? '+' : ''}${actualDelta} units)`);
  };

  const handleSaveRetailer = (r: Retailer) => {
    setRetailers((prev) => {
      const exists = prev.some((x) => x.id === r.id);
      return exists ? prev.map((x) => (x.id === r.id ? r : x)) : [r, ...prev];
    });
    syncDoc('retailers', r);
    pushAudit('RETAILER_SAVED', 'retailer', r.id, `Saved retailer ${r.name} (${r.territory})`);
    setStatusBanner(`Retailer "${r.name}" saved.`);
  };

  const handleSaveProduct = (p: ProductSKU) => {
    setProducts((prev) => {
      const exists = prev.some((x) => x.id === p.id);
      return exists ? prev.map((x) => (x.id === p.id ? p : x)) : [p, ...prev];
    });
    commitAtomic([
      { collectionName: 'products', docId: p.id, record: p as unknown as Record<string, unknown> },
      { collectionName: 'product_catalog', docId: p.id, record: toProductCatalogItem(p) as unknown as Record<string, unknown> }
    ]);
    pushAudit('PRODUCT_SAVED', 'product', p.id, `Saved SKU ${p.skuCode} — ${p.name}`);
    setStatusBanner(`Product SKU "${p.name}" saved.`);
  };

  const handleSavePrincipal = (pr: PrincipalCompany) => {
    setPrincipals((prev) => {
      const exists = prev.some((x) => x.id === pr.id);
      return exists ? prev.map((x) => (x.id === pr.id ? pr : x)) : [pr, ...prev];
    });
    syncDoc('principals', pr);
    pushAudit('PRINCIPAL_SAVED', 'principal', pr.id, `Saved principal ${pr.name} (${pr.gstin})`);
    setStatusBanner(`Principal "${pr.name}" saved.`);
  };

  const handleSaveScheme = (sch: TradeScheme) => {
    setSchemes((prev) => {
      const exists = prev.some((x) => x.id === sch.id);
      return exists ? prev.map((x) => (x.id === sch.id ? sch : x)) : [sch, ...prev];
    });
    syncDoc('schemes', sch);
    pushAudit('SCHEME_SAVED', 'scheme', sch.id, `Saved trade scheme "${sch.name}" (${sch.active ? 'ACTIVE' : 'PAUSED'})`);
  };

  const handleExecuteTransfer = (
    updatedBatches: InventoryBatch[],
    changedBatches: InventoryBatch[],
    movements: StockMovement[]
  ) => {
    setBatches(updatedBatches);
    setStockMovements((prev) => [...movements, ...prev]);
    syncMany('inventory_batches', changedBatches);
    syncMany('stock_availability', changedBatches.map(toStockAvailabilityItem));
    syncMany('stock_movements', movements);
    const outMov = movements[0];
    if (outMov) {
      pushAudit(
        'STOCK_TRANSFER',
        'stock_movement',
        outMov.id,
        `Transferred ${Math.abs(outMov.quantityDelta)} units from ${outMov.warehouseId} to ${outMov.targetWarehouseId}`
      );
    }
  };

  const handleQuickCollect = (retailerId: string, balanceDue: number) => {
    setPayRetailerId(retailerId);
    setPayAmount(Math.max(1, Math.round(balanceDue)));
    setActiveTab('collections');
    setStatusBanner(`Pre-filled collection form (${formatINR(balanceDue)} due). Enter UTR/Ref and confirm.`);
  };

  const handleSaveBranch = (b: BranchWarehouse) => {
    const isNewBranch = !branches.some((x) => x.id === b.id);
    if (isNewBranch && !tenantAccess.canAddWarehouse && !isSuperAdmin) {
      setStatusBanner(
        `Warehouse limit reached (${liveTenantUsage.warehouses}/${tenantAccess.limits.maxWarehouses}). Upgrade your plan under Company & GST to add more branches.`
      );
      return;
    }
    setBranches((prev) => {
      const exists = prev.some((x) => x.id === b.id);
      return exists ? prev.map((x) => (x.id === b.id ? b : x)) : [b, ...prev];
    });
    syncDoc('branches', b);
    pushAudit('BRANCH_SAVED', 'branch', b.id, `Saved branch ${b.name} (${b.code})`);
    setStatusBanner(`Branch "${b.name}" saved.`);
  };

  const handleSaveSalesOrder = (order: SalesOrder) => {
    setSalesOrders((prev) => {
      const exists = prev.some((x) => x.id === order.id);
      return exists ? prev.map((x) => (x.id === order.id ? order : x)) : [order, ...prev];
    });
    syncDoc('sales_orders', order);
    pushAudit('SALES_ORDER_UPDATED', 'sales_order', order.id, `Sales Order ${order.orderNumber} (${order.status}) — ${formatINR(order.estimatedTotal)}`);
  };

  const handleConvertOrderToInvoice = (
    order: SalesOrder,
    invoiceDraft: Omit<GSTInvoice, 'invoiceNumber'>,
    updatedBatches: InventoryBatch[],
    retailerId: string
  ): Promise<GSTInvoice | null> => {
    // Single Firestore runTransaction: live stock check + invoice number allocation + SO -> INVOICED + retailer balance
    return handleCreateInvoice(invoiceDraft, updatedBatches, retailerId, order);
  };

  const handleCreateDebitNote = (dn: DebitNote, updatedBill: PurchaseInvoice) => {
    setDebitNotes((prev) => [dn, ...prev]);
    setPurchaseInvoices((prev) => prev.map((b) => (b.id === updatedBill.id ? updatedBill : b)));
    commitAtomic([
      { collectionName: 'debit_notes', docId: dn.id, record: dn as unknown as Record<string, unknown> },
      { collectionName: 'purchase_invoices', docId: updatedBill.id, record: updatedBill as unknown as Record<string, unknown> }
    ]);
    pushAudit('GST_DEBIT_NOTE_ISSUED', 'debit_note', dn.id, `Issued ${dn.debitNoteNumber} (${formatINR(dn.totalDebit)}, ${dn.reason}) to ${dn.principalName}`);
  };

  const handleRecordSupplierPayment = (payment: SupplierPayment, updatedBills: PurchaseInvoice[]) => {
    const prevBillMap = new Map(purchaseInvoices.map((b) => [b.id, b]));
    const changedBills = updatedBills.filter((b) => {
      const prev = prevBillMap.get(b.id);
      return !prev || prev.amountPaid !== b.amountPaid || prev.balanceDue !== b.balanceDue || prev.status !== b.status;
    });
    setSupplierPayments((prev) => [payment, ...prev]);
    setPurchaseInvoices(updatedBills);
    commitAtomic([
      { collectionName: 'supplier_payments', docId: payment.id, record: payment as unknown as Record<string, unknown> },
      ...changedBills.map((b) => ({
        collectionName: 'purchase_invoices',
        docId: b.id,
        record: b as unknown as Record<string, unknown>
      }))
    ]);
    pushAudit('SUPPLIER_PAYMENT_RECORDED', 'supplier_payment', payment.id, `Paid ${formatINR(payment.amount)} to ${payment.principalName} via ${payment.mode} (${payment.referenceNo})`);
  };

  const handleRecordExpense = (expense: OperatingExpense) => {
    setExpenses((prev) => [expense, ...prev]);
    syncDoc('expenses', expense);
    pushAudit('EXPENSE_RECORDED', 'expense', expense.id, `Recorded ${expense.voucherNumber}: ${expense.payeeName} (${formatINR(expense.amount)})`);
  };

  const handleCancelInvoice = (inv: GSTInvoice, reason: string) => {
    if (inv.status !== 'UNPAID') return;
    const cancelled: GSTInvoice = {
      ...inv,
      status: 'CANCELLED',
      balanceDue: 0,
      cancelledAt: new Date().toISOString(),
      cancelledBy: user.displayName,
      cancelReason: reason
    };
    const restock = restockCancelledInvoiceBatches(
      batches,
      inv,
      sellerBranch.id,
      user.displayName,
      reason
    );
    setInvoices((prev) => prev.map((i) => (i.id === inv.id ? cancelled : i)));
    if (restock.changedBatches.length > 0) {
      setBatches(restock.updatedBatches);
      setStockMovements((prev) => [...restock.movements, ...prev]);
    }
    const nextRetailers = retailers.map((r) =>
      r.id === inv.retailerId
        ? { ...r, outstandingBalance: Math.max(0, subMoney(r.outstandingBalance, inv.grandTotal)) }
        : r
    );
    setRetailers(nextRetailers);
    const updatedRet = nextRetailers.find((r) => r.id === inv.retailerId);
    commitAtomic([
      { collectionName: 'invoices', docId: cancelled.id, record: cancelled as unknown as Record<string, unknown> },
      ...restock.changedBatches.map((b) => ({
        collectionName: 'inventory_batches',
        docId: b.id,
        record: b as unknown as Record<string, unknown>
      })),
      ...restock.changedBatches.map((b) => ({
        collectionName: 'stock_availability',
        docId: b.id,
        record: toStockAvailabilityItem(b) as unknown as Record<string, unknown>
      })),
      ...restock.movements.map((m) => ({
        collectionName: 'stock_movements',
        docId: m.id,
        record: m as unknown as Record<string, unknown>
      })),
      ...(updatedRet ? [{ collectionName: 'retailers', docId: updatedRet.id, record: updatedRet as unknown as Record<string, unknown> }] : [])
    ]);
    pushAudit(
      'GST_INVOICE_CANCELLED',
      'invoice',
      inv.id,
      `Cancelled unpaid invoice ${inv.invoiceNumber} (${formatINR(inv.grandTotal)}), restocked ${restock.totalUnitsRestocked} unit(s). Reason: ${reason}`,
      `status=${inv.status},due=${inv.balanceDue}`,
      `status=CANCELLED,due=0,restocked=${restock.totalUnitsRestocked}`
    );
    setStatusBanner(`Invoice ${inv.invoiceNumber} cancelled, ${restock.totalUnitsRestocked} unit(s) restocked to FEFO inventory, and retailer balance adjusted.`);
  };

  const handleSaveTarget = (target: SalesTarget) => {
    setTargets((prev) => [target, ...prev]);
    syncDoc('targets', target);
    pushAudit('SALES_TARGET_SAVED', 'target', target.id, `Set monthly target ${formatINR(target.targetAmount)} for ${target.salespersonName}`);
  };

  const handleAddManualJournal = (entry: JournalEntry) => {
    setManualJournals((prev) => [entry, ...prev]);
    syncDoc('journal_entries', entry);
    pushAudit(
      entry.sourceType === 'REVERSAL_JOURNAL' ? 'REVERSAL_JOURNAL_POSTED' : 'MANUAL_JOURNAL_POSTED',
      'journal_entry',
      entry.id,
      `Posted ${entry.voucherNumber} (${formatINR(entry.totalDebit)}): ${entry.narration}`
    );
  };

  const handleToggleBankCleared = (record: BankReconciliationRecord) => {
    setBankReconciliations((prev) => {
      const exists = prev.some((r) => r.id === record.id);
      return exists ? prev.map((r) => (r.id === record.id ? record : r)) : [record, ...prev];
    });
    syncDoc('bank_reconciliations', record);
    pushAudit('BANK_RECON_UPDATED', 'bank_reconciliation', record.id, `${record.voucherNumber} marked ${record.cleared ? 'CLEARED' : 'PENDING'}`);
  };

  const handleSubmitStockAdjustmentRequest = (req: StockAdjustmentRequest) => {
    setStockAdjustments((prev) => [req, ...prev]);
    syncDoc('stock_adjustments', req);
    pushAudit('STOCK_ADJ_REQUESTED', 'stock_adjustment', req.id, `Requested adjustment for ${req.variances.length} batch(es): ${req.note}`);
  };

  const handleReviewStockAdjustmentRequest = (
    req: StockAdjustmentRequest,
    decision: 'APPROVED' | 'REJECTED',
    updatedBatches?: InventoryBatch[],
    changedBatches?: InventoryBatch[],
    movements?: StockMovement[]
  ) => {
    const reviewed: StockAdjustmentRequest = {
      ...req,
      status: decision,
      reviewedByName: user.displayName,
      reviewedAt: new Date().toISOString()
    };
    setStockAdjustments((prev) => prev.map((r) => (r.id === req.id ? reviewed : r)));

    if (decision === 'APPROVED' && updatedBatches && changedBatches && movements) {
      setBatches(updatedBatches);
      setStockMovements((prev) => [...movements, ...prev]);
      commitAtomic([
        { collectionName: 'stock_adjustments', docId: reviewed.id, record: reviewed as unknown as Record<string, unknown> },
        ...changedBatches.map((b) => ({
          collectionName: 'inventory_batches',
          docId: b.id,
          record: b as unknown as Record<string, unknown>
        })),
        ...changedBatches.map((b) => ({
          collectionName: 'stock_availability',
          docId: b.id,
          record: toStockAvailabilityItem(b) as unknown as Record<string, unknown>
        })),
        ...movements.map((m) => ({
          collectionName: 'stock_movements',
          docId: m.id,
          record: m as unknown as Record<string, unknown>
        }))
      ]);
    } else {
      syncDoc('stock_adjustments', reviewed);
    }
    pushAudit(`STOCK_ADJ_${decision}`, 'stock_adjustment', req.id, `${decision} stock adjustment request (${req.variances.length} batch(es))`);
  };

  const handleSubmitPrincipalAuthRequest = (principalId: string) => {
    const existing = principalAuthRequests.find((r) => r.principalId === principalId && r.status === 'PENDING');
    if (existing) {
      setStatusBanner('An authorization request for this Principal is already PENDING review.');
      return;
    }
    const nowIso = new Date().toISOString();
    const req: PrincipalAuthRequest = {
      id: `${principalId}_${user.tenantId}`,
      tenantId: user.tenantId,
      principalId,
      distributorName: activeCompanyTitle,
      gstin: companySettings.gstin,
      requestedByUid: user.uid,
      requestedByName: user.displayName,
      status: 'PENDING',
      requestedAt: nowIso,
      approvalHistory: [{ status: 'PENDING', actorName: user.displayName, timestamp: nowIso }]
    };
    setPrincipalAuthRequests((prev) => [req, ...prev]);
    if (liveCloud) {
      void submitPrincipalAuthRequestInFirestore(req).then((res) => {
        if (!res.ok) setSyncError(`Failed to submit principal auth request: ${res.error}`);
      });
    }
    pushAudit('PRINCIPAL_AUTH_REQUESTED', 'principal_auth', req.id, `Submitted distributor authorization request to Principal ${principalId}`);
    setStatusBanner('Distributor Authorization Request submitted (PENDING Principal Admin approval).');
  };

  const handleReviewPrincipalAuthRequest = (req: PrincipalAuthRequest, decision: 'APPROVED' | 'REJECTED') => {
    const nowIso = new Date().toISOString();
    const updated: PrincipalAuthRequest = {
      ...req,
      status: decision,
      reviewedBy: user.displayName,
      reviewedAt: nowIso,
      approvalHistory: [...req.approvalHistory, { status: decision, actorName: user.displayName, timestamp: nowIso }]
    };
    setPrincipalAuthRequests((prev) => prev.map((r) => (r.id === req.id ? updated : r)));
    if (liveCloud) {
      void reviewPrincipalAuthRequestInFirestore(updated).then((res) => {
        if (!res.ok) setSyncError(`Failed to persist authorization decision: ${res.error}`);
      });
    }
    pushAudit(`PRINCIPAL_AUTH_${decision}`, 'principal_auth', req.id, `Principal Admin marked ${req.distributorName} authorization ${decision}`);
    setStatusBanner(`Authorization request for ${req.distributorName} marked ${decision}.`);
  };

  const handleApplyAuditAdjustments = (
    updatedBatches: InventoryBatch[],
    changedBatches: InventoryBatch[],
    movements: StockMovement[],
    netVarianceValueINR: number
  ) => {
    setBatches(updatedBatches);
    setStockMovements((prev) => [...movements, ...prev]);
    syncMany('inventory_batches', changedBatches);
    syncMany('stock_availability', changedBatches.map(toStockAvailabilityItem));
    syncMany('stock_movements', movements);
    pushAudit(
      'PHYSICAL_STOCK_AUDIT',
      'inventory_batch',
      'cycle-count',
      `Reconciled ${changedBatches.length} batch(es); net cost impact ${formatINR(netVarianceValueINR)}`
    );
  };

  const handleBulkImportRetailers = (items: Retailer[]) => {
    setRetailers((prev) => [...items, ...prev]);
    syncMany('retailers', items);
    pushAudit('BULK_IMPORT_RETAILERS', 'retailer', 'csv-import', `Bulk imported ${items.length} retailer(s) via CSV`);
    setStatusBanner(`Imported ${items.length} retailer(s) from CSV and synced.`);
  };

  const handleBulkImportProducts = (items: ProductSKU[]) => {
    setProducts((prev) => [...items, ...prev]);
    syncMany('products', items);
    syncMany('product_catalog', items.map(toProductCatalogItem));
    pushAudit('BULK_IMPORT_PRODUCTS', 'product', 'csv-import', `Bulk imported ${items.length} product SKU(s) via CSV`);
    setStatusBanner(`Imported ${items.length} product SKU(s) from CSV and synced.`);
  };

  const handleBulkImportBatches = (items: InventoryBatch[]) => {
    setBatches((prev) => [...items, ...prev]);
    syncMany('inventory_batches', items);
    syncMany('stock_availability', items.map(toStockAvailabilityItem));
    pushAudit('BULK_IMPORT_BATCHES', 'inventory_batch', 'csv-import', `Bulk imported ${items.length} opening stock batch(es) via CSV`);
    setStatusBanner(`Imported ${items.length} opening stock batch(es) from CSV and synced.`);
  };

  const handleSavePO = (po: PurchaseOrder) => {
    setPurchaseOrders((prev) => [po, ...prev]);
    syncDoc('purchase_orders', po);
    pushAudit('PO_CREATED', 'purchase_order', po.id, `Created ${po.poNumber} (${formatINR(po.totalAmount)})`);
    setStatusBanner(`Purchase Order ${po.poNumber} created.`);
  };

  const handleSaveCompanySettings = (next: CompanySettings) => {
    setCompanySettings(next);
    syncDoc('settings', next);
    pushAudit('COMPANY_SETTINGS_UPDATED', 'company_settings', 'company', `Updated Company Profile (${next.legalName}, State ${next.stateCode})`);
  };

  const handleUpdateTeamMember = async (member: UserProfile) => {
    setTeamMembers((prev) => prev.map((m) => (m.uid === member.uid ? member : m)));
    if (liveCloud) {
      const res = await updateTeamMemberInFirestore(user.tenantId, member);
      if (!res.ok) {
        setSyncError(`Failed to update team member: ${res.error || 'Permission denied'}`);
      }
    }
    pushAudit(
      'TEAM_MEMBER_UPDATED',
      'user',
      member.uid,
      `Updated ${member.displayName}: role=${member.role}, active=${member.active}`
    );
  };

  const handleOwnerUpdateTenant = async (org: TenantOrganisation) => {
    setOrganisations((prev) => {
      const exists = prev.some((o) => o.tenantId === org.tenantId);
      return exists ? prev.map((o) => (o.tenantId === org.tenantId ? org : o)) : [org, ...prev];
    });
    if (org.tenantId === user.tenantId) {
      setCurrentTenantOrg(org);
    }
    if (liveCloud) {
      const res = await updateTenantOrganisationInFirestore(org);
      if (!res.ok) setSyncError(`Failed to update tenant ${org.tenantId}: ${res.error || 'Permission denied'}`);
    }
    pushAudit(
      'OWNER_TENANT_UPDATED',
      'tenant',
      org.tenantId,
      `Owner Console updated ${org.companyName}: plan=${org.planId}, status=${org.status}`
    );
  };

  const handleOwnerCreateLicenseKey = async (key: LicenseKey) => {
    setLicenseKeys((prev) => [key, ...prev]);
    if (liveCloud) {
      const res = await createLicenseKeyInFirestore(key);
      if (!res.ok) setSyncError(`Failed to save license key: ${res.error || 'Permission denied'}`);
    }
    pushAudit('LICENSE_KEY_MINTED', 'license_key', key.keyCode, `Minted ${key.keyCode} (${key.planId}, ${key.durationDays}d)`);
  };

  const handleOwnerRevokeLicenseKey = async (keyCode: string) => {
    setLicenseKeys((prev) => prev.map((k) => (k.keyCode === keyCode ? { ...k, active: false } : k)));
    if (liveCloud) {
      const res = await revokeLicenseKeyInFirestore(keyCode);
      if (!res.ok) setSyncError(`Failed to revoke license key: ${res.error || 'Permission denied'}`);
    }
    pushAudit('LICENSE_KEY_REVOKED', 'license_key', keyCode, `Revoked license key ${keyCode}`);
    setStatusBanner(`License key ${keyCode} revoked.`);
  };

  const handleOwnerRecordSaasBilling = async (inv: SaasBillingInvoice) => {
    setSaasBillingInvoices((prev) => [inv, ...prev]);
    if (liveCloud) {
      const res = await createSaasBillingInvoiceInFirestore(inv);
      if (!res.ok) setSyncError(`Failed to save SaaS receipt: ${res.error || 'Permission denied'}`);
    }
    pushAudit('SAAS_REVENUE_RECORDED', 'subscription_invoice', inv.id, `Recorded ${inv.invoiceNumber} (${formatINR(inv.totalAmountINR)}) from ${inv.companyName}`);
  };

  const handleOwnerSavePlatformConfig = async (cfg: PlatformCommercialConfig) => {
    setPlatformConfig(cfg);
    if (liveCloud) {
      const res = await savePlatformConfigInFirestore(cfg);
      if (!res.ok) setSyncError(`Failed to save platform settings: ${res.error || 'Permission denied'}`);
    }
    pushAudit('PLATFORM_CONFIG_UPDATED', 'saas_config', 'global', `Updated global platform controls (signups=${cfg.allowPublicSignups}, maintenance=${cfg.maintenanceMode})`);
  };

  const handleSaveVendorLead = async (lead: VendorLead) => {
    setVendorLeads((prev) => {
      const exists = prev.some((l) => l.id === lead.id);
      return exists ? prev.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...prev];
    });
    if (liveCloud) {
      const res = await upsertVendorLeadInFirestore(lead);
      if (!res.ok) setSyncError(`Failed to save vendor lead: ${res.error}`);
    }
  };

  const handleSaveVendorTicket = async (ticket: VendorSupportTicket) => {
    setVendorTickets((prev) => {
      const exists = prev.some((t) => t.id === ticket.id);
      return exists ? prev.map((t) => (t.id === ticket.id ? ticket : t)) : [ticket, ...prev];
    });
    if (liveCloud) {
      const res = await upsertVendorTicketInFirestore(ticket);
      if (!res.ok) setSyncError(`Failed to save support ticket: ${res.error}`);
    }
  };

  const handleSaveVendorMember = async (member: VendorMember) => {
    setVendorTeam((prev) => {
      const exists = prev.some((m) => m.id === member.id);
      return exists ? prev.map((m) => (m.id === member.id ? member : m)) : [...prev, member];
    });
    if (liveCloud) {
      const res = await upsertVendorMemberInFirestore(member);
      if (!res.ok) setSyncError(`Failed to save vendor staff: ${res.error}`);
    }
  };

  const handleCustomerRaiseSupportTicket = async (input: {
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    subject: string;
    reporterPhone?: string;
  }) => {
    const today = new Date().toISOString().slice(0, 10);
    const ticket: VendorSupportTicket = {
      id: generateDocumentId('vtkt'),
      ticketNumber: `SUP/26-27/${String(mySupportTickets.length + vendorTickets.length + 1).padStart(3, '0')}`,
      tenantId: user.tenantId,
      companyName: activeCompanyTitle,
      reporterName: user.displayName,
      reporterPhone: input.reporterPhone,
      category: input.category,
      priority: input.priority,
      status: 'OPEN',
      subject: input.subject,
      assignedTo: 'Support Queue',
      createdAt: today,
      updatedAt: today
    };
    setMySupportTickets((prev) => [ticket, ...prev]);
    if (liveCloud) {
      const res = await upsertVendorTicketInFirestore(ticket);
      if (!res.ok) {
        setSyncError(`Failed to submit support ticket: ${res.error}`);
      }
    }
    pushAudit('SUPPORT_TICKET_RAISED', 'support_ticket', ticket.id, `Submitted support ticket ${ticket.ticketNumber}: ${ticket.subject}`);
    setStatusBanner(`Support ticket ${ticket.ticketNumber} submitted to DistributionFlow Support Desk.`);
  };

  const handleRedeemLicenseKey = async (keyCode: string): Promise<{ ok: boolean; message: string }> => {
    const cleanCode = keyCode.trim().toUpperCase();
    if (liveCloud) {
      const res = await redeemLicenseKeyInFirestore(
        user.tenantId,
        user.email,
        cleanCode,
        currentTenantOrg?.licenseExpiresAt ?? currentTenantOrg?.trialEndsAt
      );
      if (!res.ok) {
        return { ok: false, message: res.error || 'Invalid or already used license key.' };
      }
      pushAudit('LICENSE_KEY_REDEEMED', 'license_key', cleanCode, `Activated ${res.planId} plan until ${res.newExpiry}`);
      setStatusBanner(`License activated! Plan upgraded to ${res.planId} (valid until ${res.newExpiry}).`);
      return { ok: true, message: `Activated ${res.planId} plan — valid until ${res.newExpiry}.` };
    }

    // Demo Mode local redemption
    const found = licenseKeys.find((k) => k.keyCode === cleanCode);
    const check = validateLicenseKey(found);
    if (!check.valid || !found) {
      return { ok: false, message: check.reason || 'Key not found. Generate one in Owner Console -> License Key Studio first!' };
    }
    const newExpiry = computeExtendedExpiry(
      currentTenantOrg?.licenseExpiresAt ?? currentTenantOrg?.trialEndsAt,
      found.durationDays
    );
    setLicenseKeys((prev) =>
      prev.map((k) =>
        k.keyCode === cleanCode
          ? { ...k, active: false, redeemedByTenantId: user.tenantId, redeemedByEmail: user.email, redeemedAt: new Date().toISOString() }
          : k
      )
    );
    const updatedOrg: TenantOrganisation = {
      ...(currentTenantOrg ?? {
        tenantId: user.tenantId,
        companyName: activeCompanyTitle,
        gstin: companySettings.gstin,
        stateCode: companySettings.stateCode,
        ownerEmail: user.email,
        activeUsersCount: liveTenantUsage.activeUsers,
        warehousesCount: liveTenantUsage.warehouses,
        monthlyInvoicesCount: liveTenantUsage.monthlyInvoices,
        createdAt: new Date().toISOString().slice(0, 10)
      }),
      planId: found.planId,
      status: 'ACTIVE',
      licenseExpiresAt: newExpiry,
      activeLicenseKey: cleanCode,
      suspendedReason: ''
    };
    setCurrentTenantOrg(updatedOrg);
    setOrganisations((prev) => prev.map((o) => (o.tenantId === updatedOrg.tenantId ? updatedOrg : o)));
    pushAudit('LICENSE_KEY_REDEEMED', 'license_key', cleanCode, `Activated ${found.planId} plan until ${newExpiry}`);
    return { ok: true, message: `Activated ${found.planId} plan — valid until ${newExpiry}.` };
  };

  const handleCreateInvite = async (invite: TenantInvite) => {
    setInvites((prev) => [invite, ...prev]);
    if (liveCloud) {
      const res = await createTenantInviteInFirestore(invite);
      if (!res.ok) {
        setSyncError(`Failed to save invite code to cloud: ${res.error || 'Permission denied'}`);
      }
    }
    pushAudit('STAFF_INVITE_CREATED', 'invite', invite.code, `Generated invite ${invite.code} for role ${invite.role}`);
  };

  const handleRevokeInvite = async (code: string) => {
    setInvites((prev) => prev.map((i) => (i.code === code ? { ...i, active: false } : i)));
    if (liveCloud) {
      const res = await revokeTenantInviteInFirestore(code);
      if (!res.ok) {
        setSyncError(`Failed to revoke invite code: ${res.error || 'Permission denied'}`);
      }
    }
    pushAudit('STAFF_INVITE_REVOKED', 'invite', code, `Revoked staff invite ${code}`);
    setStatusBanner(`Invite code ${code} revoked.`);
  };

  const handleSyncOfflineOrders = (includeConflicts: boolean = true) => {
    if (!effectiveOnline) {
      setStatusBanner('Currently offline. Orders are saved safely and will auto-sync when connection returns.');
      return;
    }
    const res = syncOfflineOrdersWithStockCheck({
      queue: offlineQueue,
      batches,
      products,
      retailers,
      existingSalesOrders: salesOrders,
      defaultWarehouseId: sellerBranch.id,
      actorName: user.displayName,
      includeConflicts
    });
    setOfflineQueue(res.updatedQueue);
    if (res.createdSalesOrders.length > 0) {
      setSalesOrders((prev) => {
        const existingIds = new Set(prev.map((o) => o.id));
        const fresh = res.createdSalesOrders.filter((o) => !existingIds.has(o.id));
        return [...fresh, ...prev];
      });
      commitAtomic(
        res.createdSalesOrders.map((o) => ({
          collectionName: 'sales_orders',
          docId: o.id,
          record: o as unknown as Record<string, unknown>
        }))
      );
      pushAudit(
        'OFFLINE_ORDERS_SYNCED',
        'sales_order',
        res.createdSalesOrders[0].id,
        `Synced ${res.syncedCount} offline field order(s) after live stock re-check`
      );
    }

    if (res.conflictCount > 0) {
      setStatusBanner(
        `Synced ${res.syncedCount} order(s). ${res.conflictCount} order(s) need attention due to live stock conflicts.`
      );
    } else if (res.syncedCount > 0) {
      setStatusBanner(`Synced ${res.syncedCount} offline order(s) cleanly after verifying live stock.`);
    } else if (res.skippedDuplicateCount > 0) {
      setStatusBanner(`Verified ${res.skippedDuplicateCount} already-synced order(s) — duplicate submission prevented.`);
    } else {
      setStatusBanner('All field orders are already synced.');
    }
  };

  const handleCaptureOfflineOrder = (item: OfflineOrderItem) => {
    const { queue: nextQueue, added } = enqueueOfflineOrderIdempotent(offlineQueue, item);
    if (!added) {
      setStatusBanner(`Duplicate offline order blocked (ID: ${getOfflineOrderIdempotencyId(item)}).`);
      return;
    }
    setOfflineQueue(nextQueue);
    if (!effectiveOnline) {
      pushAudit(
        'OFFLINE_ORDER_QUEUED',
        'sales_order',
        item.id,
        `Queued offline order for ${item.retailerName}: ${item.qty} x ${item.skuName} [${getOfflineOrderIdempotencyId(item)}]`
      );
      setStatusBanner(
        `Saved offline order for ${item.retailerName} (ID: ${getOfflineOrderIdempotencyId(item)}). Will auto-sync when online.`
      );
    }
  };

  const handleAdjustConflictQty = (itemId: string, newQty: number, unitPrice: number) => {
    setOfflineQueue((prev) => adjustConflictOrderQty(prev, itemId, newQty, unitPrice));
    setStatusBanner(`Adjusted conflicted order quantity to ${newQty} unit(s) — syncing now.`);
  };

  const handleDismissConflictOrder = (itemId: string) => {
    setOfflineQueue((prev) => removeOfflineOrderItem(prev, itemId));
    setStatusBanner('Removed conflicted offline order from the Needs Attention list.');
  };

  const handleSetupWizardStepAction = (stepId: SetupWizardStepId) => {
    setShowSetupWizard(false);
    if (stepId === 'company_gstin') {
      setActiveTab('settings');
    } else if (stepId === 'first_warehouse') {
      setEditingBranch(null);
      setCrudModal('branch');
    } else if (stepId === 'first_products') {
      setBulkImportKind('products');
    } else if (stepId === 'first_retailer') {
      setEditingRetailer(null);
      setCrudModal('retailer');
    } else if (stepId === 'first_invoice') {
      setActiveTab('billing');
    }
  };

  const handleSaveExceptionPolicies = async (next: ExceptionPolicyMap) => {
    const res = await saveExceptionPolicies(next, user.displayName);
    if (!res.ok) {
      setStatusBanner(`Could not save exception policies: ${res.error || 'Permission denied'}`);
      return;
    }
    pushAudit('EXCEPTION_POLICIES_UPDATED', 'company_settings', 'exceptions', 'Updated Proceed-with-Exception policy rules');
  };

  const handleRecordException = (record: ExceptionRecord) => {
    void saveExceptionRecord(record);
    pushAudit(
      record.status === 'PENDING_APPROVAL' ? 'EXCEPTION_APPROVAL_REQUESTED' : 'EXCEPTION_OVERRIDDEN',
      'exception',
      record.id,
      `[${record.type}] ${record.title} — Reason: ${record.reason}`
    );
  };

  const handleApproveException = (record: ExceptionRecord) => {
    if (!isOwnerLevelRole(user.role)) return;
    const updated: ExceptionRecord = {
      ...record,
      status: 'APPROVED',
      approvedBy: user.displayName,
      approvedByUid: user.uid,
      reviewedAt: new Date().toISOString()
    };
    void saveExceptionRecord(updated);
    pushAudit('EXCEPTION_APPROVED', 'exception', record.id, `Owner approved ${record.type} (${record.entityReference ?? record.entityId})`);
    setStatusBanner(`Approved exception ${record.type} requested by ${record.requestedBy}.`);
  };

  const handleRejectException = (record: ExceptionRecord) => {
    if (!isOwnerLevelRole(user.role)) return;
    const updated: ExceptionRecord = {
      ...record,
      status: 'REJECTED',
      resolved: true,
      approvedBy: user.displayName,
      approvedByUid: user.uid,
      reviewedAt: new Date().toISOString()
    };
    void saveExceptionRecord(updated);
    pushAudit('EXCEPTION_REJECTED', 'exception', record.id, `Owner rejected ${record.type} (${record.entityReference ?? record.entityId})`);
    setStatusBanner(`Rejected exception request from ${record.requestedBy}.`);
  };

  const handleToggleExceptionResolved = (record: ExceptionRecord) => {
    if (!isOwnerLevelRole(user.role) && user.role !== 'accountant') return;
    const updated: ExceptionRecord = {
      ...record,
      resolved: !record.resolved,
      reviewedAt: new Date().toISOString()
    };
    void saveExceptionRecord(updated);
    setStatusBanner(updated.resolved ? 'Marked exception as Resolved.' : 'Reopened exception in register.');
  };

  const handleCreateDirectPurchaseBill = (bill: PurchaseInvoice) => {
    setPurchaseInvoices((prev) => [bill, ...prev]);
    syncDoc('purchase_invoices', bill);
    pushAudit(
      'DIRECT_SUPPLIER_BILL_CREATED',
      'purchase_invoice',
      bill.id,
      `Recorded direct supplier bill ${bill.supplierInvoiceNo} (${formatINR(bill.grandTotal)}) without PO`
    );
  };

  const handleSaveQuickPurchaseBill = (payload: {
    purchaseInvoice: PurchaseInvoice;
    newBatches: InventoryBatch[];
    stockMovements: StockMovement[];
    inlineSupplier?: PrincipalCompany;
    inlineProducts?: ProductSKU[];
  }) => {
    const ops: Array<{ collectionName: string; docId: string; record: Record<string, unknown> }> = [];

    if (payload.inlineSupplier) {
      const sup = payload.inlineSupplier;
      setPrincipals((prev) => (prev.some((p) => p.id === sup.id) ? prev : [sup, ...prev]));
      ops.push({ collectionName: 'principals', docId: sup.id, record: sup as unknown as Record<string, unknown> });
    }
    if (payload.inlineProducts && payload.inlineProducts.length > 0) {
      const freshProds = payload.inlineProducts;
      setProducts((prev) => {
        const ids = new Set(prev.map((p) => p.id));
        return [...freshProds.filter((p) => !ids.has(p.id)), ...prev];
      });
      for (const p of freshProds) {
        ops.push({ collectionName: 'products', docId: p.id, record: p as unknown as Record<string, unknown> });
        ops.push({ collectionName: 'product_catalog', docId: p.id, record: toProductCatalogItem(p) as unknown as Record<string, unknown> });
      }
    }

    setPurchaseInvoices((prev) => [payload.purchaseInvoice, ...prev]);
    setBatches((prev) => [...payload.newBatches, ...prev]);
    setStockMovements((prev) => [...payload.stockMovements, ...prev]);

    ops.push({
      collectionName: 'purchase_invoices',
      docId: payload.purchaseInvoice.id,
      record: payload.purchaseInvoice as unknown as Record<string, unknown>
    });
    for (const b of payload.newBatches) {
      ops.push({ collectionName: 'inventory_batches', docId: b.id, record: b as unknown as Record<string, unknown> });
      ops.push({ collectionName: 'stock_availability', docId: b.id, record: toStockAvailabilityItem(b) as unknown as Record<string, unknown> });
    }
    for (const m of payload.stockMovements) {
      ops.push({ collectionName: 'stock_movements', docId: m.id, record: m as unknown as Record<string, unknown> });
    }

    commitAtomic(ops);
    const allProdsForCheck = payload.inlineProducts ? [...payload.inlineProducts, ...products] : products;
    const healOffer = detectNegativeStockClearanceCandidates({
      newBatches: payload.newBatches,
      existingBatches: batches,
      products: allProdsForCheck,
      billNumber: payload.purchaseInvoice.supplierInvoiceNo
    });
    if (healOffer) setNegativeStockOffer(healOffer);

    pushAudit(
      'QUICK_PURCHASE_BILL_SAVED',
      'purchase_invoice',
      payload.purchaseInvoice.id,
      `Saved Quick Purchase Bill ${payload.purchaseInvoice.supplierInvoiceNo} (${formatINR(payload.purchaseInvoice.grandTotal)}, ${payload.newBatches.length} batch(es)) from ${payload.purchaseInvoice.principalName}`
    );
  };

  const handleUpdateBatchRack = (batchId: string, rackLocation: string) => {
    const existing = batches.find((b) => b.id === batchId);
    if (!existing) return;
    const updated: InventoryBatch = {
      ...existing,
      rackLocation: rackLocation || undefined
    };
    setBatches((prev) => prev.map((b) => (b.id === batchId ? updated : b)));
    commitAtomic([
      { collectionName: 'inventory_batches', docId: updated.id, record: updated as unknown as Record<string, unknown> },
      { collectionName: 'stock_availability', docId: updated.id, record: toStockAvailabilityItem(updated) as unknown as Record<string, unknown> }
    ]);
  };

  const handleCompleteQuickSale = async (params: {
    invoiceDraft: Omit<GSTInvoice, 'invoiceNumber'>;
    paymentMode: 'CASH' | 'UPI' | 'CREDIT';
    walkInRetailer?: Retailer;
  }): Promise<GSTInvoice | null> => {
    if (params.walkInRetailer) {
      const walkIn = params.walkInRetailer;
      setRetailers((prev) => (prev.some((r) => r.id === walkIn.id) ? prev : [walkIn, ...prev]));
      syncDoc('retailers', walkIn);
    }

    const created = await handleCreateInvoice(
      params.invoiceDraft,
      batches,
      params.invoiceDraft.retailerId
    );
    if (!created) return null;

    // For instant Cash / UPI Quick Sale, automatically post the matching receipt & mark invoice PAID!
    if (params.paymentMode === 'CASH' || params.paymentMode === 'UPI') {
      const receiptNo = `RCPT/QS/${String(payments.length + 1).padStart(3, '0')}`;
      const payRes = buildEnhancedPaymentSettlement({
        receiptNumber: receiptNo,
        retailerId: created.retailerId,
        invoices: [created, ...invoices.filter((i) => i.id !== created.id)],
        retailers: params.walkInRetailer
          ? [params.walkInRetailer, ...retailers.filter((r) => r.id !== params.walkInRetailer!.id)]
          : retailers,
        amount: created.grandTotal,
        settlementDiscount: 0,
        receiptType: 'INVOICE_SETTLEMENT',
        mode: params.paymentMode,
        referenceNo: `${params.paymentMode}-${created.invoiceNumber}`,
        date: created.invoiceDate,
        collectedBy: user.displayName,
        collectedByUid: user.uid,
        directReconcile: true
      });
      const paidInv = payRes.changedInvoices.find((i) => i.id === created.id) ?? {
        ...created,
        amountPaid: created.grandTotal,
        balanceDue: 0,
        status: 'PAID' as const
      };
      setPayments((prev) => [payRes.receipt, ...prev]);
      setInvoices((prev) => prev.map((i) => (i.id === paidInv.id ? paidInv : i)));
      if (payRes.updatedRetailer) {
        setRetailers((prev) => prev.map((r) => (r.id === payRes.updatedRetailer!.id ? payRes.updatedRetailer! : r)));
      }
      commitAtomic([
        { collectionName: 'payments', docId: payRes.receipt.id, record: payRes.receipt as unknown as Record<string, unknown> },
        { collectionName: 'invoices', docId: paidInv.id, record: paidInv as unknown as Record<string, unknown> },
        ...(payRes.updatedRetailer
          ? [{ collectionName: 'retailers', docId: payRes.updatedRetailer.id, record: payRes.updatedRetailer as unknown as Record<string, unknown> }]
          : [])
      ]);
      setStatusBanner(`Quick Sale ${paidInv.invoiceNumber} (${formatINR(paidInv.grandTotal)}) paid via ${params.paymentMode}.`);
      return paidInv;
    }

    setStatusBanner(`Quick Sale ${created.invoiceNumber} (${formatINR(created.grandTotal)}) billed on Credit.`);
    return created;
  };

  const handleSaveEstimate = (estimate: EstimateChallan, walkInRetailer?: Retailer) => {
    if (walkInRetailer) {
      setRetailers((prev) => (prev.some((r) => r.id === walkInRetailer.id) ? prev : [walkInRetailer, ...prev]));
      syncDoc('retailers', walkInRetailer);
    }
    setEstimates((prev) => [estimate, ...prev]);
    syncDoc('estimates', estimate);
    pushAudit(
      'ESTIMATE_CHALLAN_CREATED',
      'estimate',
      estimate.id,
      `Created ${estimate.documentLabel} ${estimate.estimateNumber} for ${estimate.retailerName} (${formatINR(estimate.grandTotal)})`
    );
  };

  const handleConvertEstimateToInvoice = async (
    estimate: EstimateChallan,
    invoiceDraft: Omit<GSTInvoice, 'invoiceNumber'>
  ): Promise<GSTInvoice | null> => {
    const created = await handleCreateInvoice(invoiceDraft, batches, invoiceDraft.retailerId);
    if (!created) return null;
    const updatedEst: EstimateChallan = {
      ...estimate,
      status: 'CONVERTED',
      convertedInvoiceNumber: created.invoiceNumber,
      convertedInvoiceId: created.id,
      convertedAt: new Date().toISOString()
    };
    setEstimates((prev) => prev.map((e) => (e.id === updatedEst.id ? updatedEst : e)));
    syncDoc('estimates', updatedEst);
    pushAudit(
      'ESTIMATE_CONVERTED_TO_INVOICE',
      'estimate',
      estimate.id,
      `Converted ${estimate.estimateNumber} into ${created.invoiceNumber} (${formatINR(created.grandTotal)})`
    );
    setStatusBanner(`Converted ${estimate.estimateNumber} into ${created.invoiceNumber} (${formatINR(created.grandTotal)}).`);
    return created;
  };

  const handleSameDayEditInvoice = (
    invoice: GSTInvoice,
    payload: {
      editedItems: Array<{ sku: ProductSKU; qty: number; customRate: number; discountPercent: number }>;
      manualRoundOff: number | null;
      reason: string;
    }
  ): boolean => {
    const res = applySameDayInvoiceEdit({
      invoice,
      editedItems: payload.editedItems,
      manualRoundOff: payload.manualRoundOff,
      reason: payload.reason,
      editedBy: user.displayName,
      batches,
      retailers,
      warehouseId: sellerBranch.id,
      schemes
    });
    if (!res.ok) {
      setStatusBanner(`Same-day edit blocked: ${res.error}`);
      return false;
    }

    setInvoices((prev) => prev.map((i) => (i.id === res.updatedInvoice.id ? res.updatedInvoice : i)));
    setBatches(res.updatedBatches);
    if (res.movements.length > 0) {
      setStockMovements((prev) => [...res.movements, ...prev]);
    }
    if (res.updatedRetailer) {
      setRetailers((prev) => prev.map((r) => (r.id === res.updatedRetailer!.id ? res.updatedRetailer! : r)));
    }
    commitAtomic([
      { collectionName: 'invoices', docId: res.updatedInvoice.id, record: res.updatedInvoice as unknown as Record<string, unknown> },
      ...res.changedBatches.map((b) => ({
        collectionName: 'inventory_batches',
        docId: b.id,
        record: b as unknown as Record<string, unknown>
      })),
      ...res.changedBatches.map((b) => ({
        collectionName: 'stock_availability',
        docId: b.id,
        record: toStockAvailabilityItem(b) as unknown as Record<string, unknown>
      })),
      ...res.movements.map((m) => ({
        collectionName: 'stock_movements',
        docId: m.id,
        record: m as unknown as Record<string, unknown>
      })),
      ...(res.updatedRetailer
        ? [{ collectionName: 'retailers', docId: res.updatedRetailer.id, record: res.updatedRetailer as unknown as Record<string, unknown> }]
        : [])
    ]);
    pushAudit(
      'INVOICE_SAME_DAY_EDITED',
      'invoice',
      res.updatedInvoice.id,
      `Same-day edited ${res.updatedInvoice.invoiceNumber} (${formatINR(invoice.grandTotal)} → ${formatINR(res.updatedInvoice.grandTotal)}). Reason: ${payload.reason}`
    );
    setStatusBanner(`Edited ${res.updatedInvoice.invoiceNumber} cleanly (New Total: ${formatINR(res.updatedInvoice.grandTotal)}). Full edit history saved.`);
    return true;
  };

  const handleRecordEnhancedPayment = async (payload: {
    retailerId: string;
    amount: number;
    settlementDiscount: number;
    receiptType: PaymentReceiptType;
    mode: PaymentMode;
    referenceNo: string;
    date: string;
    chequeDate?: string;
    chequeBankName?: string;
    chequeStatus?: ChequeStatus;
    notes?: string;
    exceptionOverride?: RecordExceptionFlag;
  }) => {
    const directReconcile = canDirectlyReconcileCollections(user);
    const receiptNumber = `RCPT/26-27/${String(payments.length + 1).padStart(3, '0')}`;
    const res = buildEnhancedPaymentSettlement({
      receiptNumber,
      retailerId: payload.retailerId,
      invoices,
      retailers,
      amount: payload.amount,
      settlementDiscount: payload.settlementDiscount,
      receiptType: payload.receiptType,
      mode: payload.mode,
      referenceNo: payload.referenceNo,
      date: payload.date,
      chequeDate: payload.chequeDate,
      chequeBankName: payload.chequeBankName,
      chequeStatus: payload.chequeStatus,
      notes: payload.notes,
      collectedBy: user.displayName,
      collectedByUid: user.uid,
      directReconcile,
      exceptionOverride: payload.exceptionOverride
    });

    // Block exact duplicate receipt key
    if (payments.some((p) => p.reconciliationStatus !== 'REVERSED' && p.idempotencyKey === res.receipt.idempotencyKey)) {
      setStatusBanner(`Duplicate payment blocked: ${payload.referenceNo} for ${formatINR(payload.amount)} on ${payload.date} already exists.`);
      return;
    }

    setPayments((prev) => [res.receipt, ...prev]);
    if (res.changedInvoices.length > 0) {
      setInvoices(res.updatedInvoices);
    }
    if (res.updatedRetailer) {
      setRetailers((prev) => prev.map((r) => (r.id === res.updatedRetailer!.id ? res.updatedRetailer! : r)));
    }
    commitAtomic([
      { collectionName: 'payments', docId: res.receipt.id, record: res.receipt as unknown as Record<string, unknown> },
      ...res.changedInvoices.map((i) => ({
        collectionName: 'invoices',
        docId: i.id,
        record: i as unknown as Record<string, unknown>
      })),
      ...(res.updatedRetailer
        ? [{ collectionName: 'retailers', docId: res.updatedRetailer.id, record: res.updatedRetailer as unknown as Record<string, unknown> }]
        : [])
    ]);
    pushAudit(
      res.receipt.reconciliationStatus === 'RECONCILED' ? 'PAYMENT_COLLECTED' : 'CHEQUE_OR_FIELD_PAYMENT_PENDING',
      'payment',
      res.receipt.id,
      `Recorded ${res.receipt.receiptNumber} (${formatINR(payload.amount)}${payload.settlementDiscount > 0 ? ` + Disc ${formatINR(payload.settlementDiscount)}` : ''}, ${payload.mode}${res.receipt.chequeStatus ? `/${res.receipt.chequeStatus}` : ''}, ${payload.receiptType})`
    );
    setStatusBanner(
      res.receipt.chequeStatus === 'POST_DATED' || res.receipt.chequeStatus === 'DEPOSITED'
        ? `Saved ${res.receipt.chequeStatus} Cheque ${res.receipt.receiptNumber} (${formatINR(payload.amount)}). Mark Cleared when bank credits it.`
        : res.receipt.receiptType === 'ADVANCE'
          ? `Recorded Advance Receipt ${res.receipt.receiptNumber} (${formatINR(payload.amount)}). Tap Auto-Adjust once invoices are billed.`
          : `Recorded ${res.receipt.receiptNumber} (${formatINR(payload.amount)}${payload.settlementDiscount > 0 ? ` + ${formatINR(payload.settlementDiscount)} disc` : ''}) and auto-adjusted ${res.changedInvoices.length} oldest invoice(s).`
    );
  };

  const handleMarkChequeCleared = (receipt: PaymentReceipt) => {
    const res = markChequeAsCleared({
      receipt,
      invoices,
      retailers,
      clearedBy: user.displayName
    });
    setPayments((prev) => prev.map((p) => (p.id === res.receipt.id ? res.receipt : p)));
    if (res.changedInvoices.length > 0) setInvoices(res.updatedInvoices);
    if (res.updatedRetailer) {
      setRetailers((prev) => prev.map((r) => (r.id === res.updatedRetailer!.id ? res.updatedRetailer! : r)));
    }
    commitAtomic([
      { collectionName: 'payments', docId: res.receipt.id, record: res.receipt as unknown as Record<string, unknown> },
      ...res.changedInvoices.map((i) => ({
        collectionName: 'invoices',
        docId: i.id,
        record: i as unknown as Record<string, unknown>
      })),
      ...(res.updatedRetailer
        ? [{ collectionName: 'retailers', docId: res.updatedRetailer.id, record: res.updatedRetailer as unknown as Record<string, unknown> }]
        : [])
    ]);
    pushAudit('CHEQUE_CLEARED', 'payment', res.receipt.id, `Cleared cheque ${res.receipt.receiptNumber} (${formatINR(res.receipt.amount)}) & adjusted ${res.changedInvoices.length} invoice(s)`);
    setStatusBanner(`Cheque ${res.receipt.receiptNumber} marked CLEARED & auto-adjusted against ${res.changedInvoices.length} oldest open invoice(s).`);
  };

  const handleMarkChequeBounced = (receipt: PaymentReceipt, reason: string, charges: number) => {
    const res = markChequeAsBounced({
      receipt,
      invoices,
      retailers,
      actorName: user.displayName,
      bounceReason: reason,
      bounceCharges: charges
    });
    setPayments((prev) => prev.map((p) => (p.id === res.bouncedReceipt.id ? res.bouncedReceipt : p)));
    if (res.changedInvoices.length > 0) setInvoices(res.updatedInvoices);
    if (res.updatedRetailer) {
      setRetailers((prev) => prev.map((r) => (r.id === res.updatedRetailer!.id ? res.updatedRetailer! : r)));
    }
    commitAtomic([
      { collectionName: 'payments', docId: res.bouncedReceipt.id, record: res.bouncedReceipt as unknown as Record<string, unknown> },
      ...res.changedInvoices.map((i) => ({
        collectionName: 'invoices',
        docId: i.id,
        record: i as unknown as Record<string, unknown>
      })),
      ...(res.updatedRetailer
        ? [{ collectionName: 'retailers', docId: res.updatedRetailer.id, record: res.updatedRetailer as unknown as Record<string, unknown> }]
        : [])
    ]);
    pushAudit('CHEQUE_BOUNCED', 'payment', res.bouncedReceipt.id, `Marked cheque ${receipt.receiptNumber} BOUNCED (${reason}${charges > 0 ? `, charges ${formatINR(charges)}` : ''})`);
    setStatusBanner(`Marked cheque ${receipt.receiptNumber} as BOUNCED and restored party balances.`);
  };

  const handleApplyAdvanceToInvoices = (receipt: PaymentReceipt) => {
    const res = applyAdvanceReceiptToOldestInvoices({ receipt, invoices });
    if (res.allocatedNow <= 0) {
      setStatusBanner('No open unpaid invoices found for this party to adjust against right now.');
      return;
    }
    setPayments((prev) => prev.map((p) => (p.id === res.updatedReceipt.id ? res.updatedReceipt : p)));
    setInvoices(res.updatedInvoices);
    commitAtomic([
      { collectionName: 'payments', docId: res.updatedReceipt.id, record: res.updatedReceipt as unknown as Record<string, unknown> },
      ...res.changedInvoices.map((i) => ({
        collectionName: 'invoices',
        docId: i.id,
        record: i as unknown as Record<string, unknown>
      }))
    ]);
    pushAudit('ADVANCE_AUTO_ADJUSTED', 'payment', res.updatedReceipt.id, `Auto-adjusted ${formatINR(res.allocatedNow)} from ${receipt.receiptNumber} against ${res.changedInvoices.length} oldest invoice(s)`);
    setStatusBanner(`Auto-adjusted ${formatINR(res.allocatedNow)} from ${receipt.receiptNumber} against ${res.changedInvoices.length} oldest invoice(s).`);
  };

  const handleStartPracticeMode = () => {
    setPracticeModeEnabled(user.tenantId, true);
    setPracticeMode(true);
    setStatusBanner('Practice Mode started with sample data (unit conversion BOX→PCS, overdue bills & racks). Your real data is 100% untouched.');
  };

  const handleWipePracticeMode = () => {
    wipePracticeModeData(user.tenantId);
    setPracticeMode(false);
    setStatusBanner('All Practice Mode sample data wiped cleanly. Back in your real workspace.');
  };

  const handleResetPracticeData = () => {
    resetPracticeSampleData();
    setStatusBanner('Practice Mode sample data reset to fresh defaults.');
  };

  const handleMarkChequeDeposited = (receipt: PaymentReceipt) => {
    const deposited = markChequeAsDeposited({ receipt, depositedBy: user.displayName });
    setPayments((prev) => prev.map((p) => (p.id === deposited.id ? deposited : p)));
    syncDoc('payments', deposited);
    pushAudit('CHEQUE_DEPOSITED', 'payment', deposited.id, `Marked cheque ${deposited.receiptNumber} (${formatINR(deposited.amount)}) DEPOSITED`);
    setStatusBanner(`Marked cheque ${deposited.receiptNumber} as DEPOSITED.`);
  };

  const handleLockDayClose = (record: DayCloseRecord) => {
    setDayCloses((prev) => [record, ...prev.filter((d) => d.date !== record.date)]);
    syncDoc('day_closes', record);
    pushAudit(
      'DAY_CLOSE_LOCKED',
      'day_close',
      record.id,
      `Locked Day Close ${record.date} (Cash in Hand ${formatINR(record.cashInHandINR)}, Variance ${formatINR(record.cashVarianceINR)}, UPI ${formatINR(record.upiTotalINR)})`
    );
  };

  const handleConvertSalesOrderQuick = async (order: SalesOrder): Promise<GSTInvoice | null> => {
    const ret = retailers.find((r) => r.id === order.retailerId);
    if (!ret) {
      setStatusBanner('Retailer not found for this Sales Order.');
      return null;
    }
    const built = buildInvoiceDraftFromSalesOrder({
      order,
      retailer: ret,
      products,
      schemes,
      companySettings,
      sellerBranch
    });
    if (!built.ok) {
      setStatusBanner(built.error);
      return null;
    }
    return handleConvertOrderToInvoice(order, built.draft, batches, ret.id);
  };

  const handleDoorstepAdjustChallan = (
    challan: EstimateChallan,
    payload: { edits: DoorstepLineEdit[]; reasonCode: DoorstepAdjustmentReasonCode; notes: string }
  ) => {
    const linkedInv =
      invoices.find(
        (i) =>
          (challan.convertedInvoiceId && i.id === challan.convertedInvoiceId) ||
          (challan.convertedInvoiceNumber && i.invoiceNumber === challan.convertedInvoiceNumber) ||
          i.salesOrderId === challan.id
      ) ?? null;

    const cnNumber = `CN/DOOR/${String(creditNotes.length + 1).padStart(3, '0')}`;
    const res = applyChallanDoorstepAdjustment({
      challan,
      edits: payload.edits,
      reasonCode: payload.reasonCode,
      notes: payload.notes,
      actorName: user.displayName,
      linkedInvoice: linkedInv,
      creditNoteNumber: cnNumber
    });
    if (!res.ok) {
      setStatusBanner(res.error);
      return;
    }

    setEstimates((prev) => prev.map((e) => (e.id === res.updatedChallan.id ? res.updatedChallan : e)));
    syncDoc('estimates', res.updatedChallan);

    if (res.autoCreditNote && linkedInv) {
      void handleCreateCreditNote(res.autoCreditNote, linkedInv);
      setStatusBanner(
        `Adjusted Challan ${challan.estimateNumber} at doorstep and auto-created Credit Note ${res.autoCreditNote.creditNoteNumber} (${formatINR(res.autoCreditNote.totalCredit)}).`
      );
    } else {
      pushAudit(
        'CHALLAN_DOORSTEP_ADJUSTED',
        'estimate',
        challan.id,
        `Doorstep adjusted ${challan.estimateNumber} (${formatINR(res.previousTotalINR)} → ${formatINR(res.newTotalINR)}): ${payload.notes}`
      );
      setStatusBanner(
        `Updated Challan ${challan.estimateNumber} (${formatINR(res.previousTotalINR)} → ${formatINR(res.newTotalINR)}).`
      );
    }
  };

  const getBackupCollectionsMap = (): Record<string, unknown[]> => ({
    branches, principals, retailers, products, batches, schemes,
    purchaseOrders, salesOrders, estimates, invoices, creditNotes, payments,
    purchaseInvoices, debitNotes, supplierPayments, expenses,
    journalEntries: manualJournals, bankReconciliations, dayCloses,
    targets, visits, deliveries, claims, auditLogs, exceptions
  });

  const handleDownloadJsonBackup = () => {
    const filename = downloadLocalJsonBackup(user.tenantId, getBackupCollectionsMap());
    pushAudit('TENANT_BACKUP_EXPORTED', 'tenant', user.tenantId, `Downloaded JSON backup ${filename}`);
    setStatusBanner(`Downloaded JSON backup (${filename}) to Downloads.`);
  };

  const handleDownloadCsvBackup = () => {
    const filename = downloadLocalCsvBackup(user.tenantId, getBackupCollectionsMap());
    pushAudit('TENANT_CSV_BACKUP_EXPORTED', 'tenant', user.tenantId, `Downloaded CSV backup ${filename}`);
    setStatusBanner(`Downloaded CSV backup (${filename}) to Downloads.`);
  };

  const handleDeleteRetailer = (r: Retailer) => {
    if (!isOwnerLevelRole(user.role)) return;
    recordUndoableDeletion({
      tenantId: user.tenantId,
      entityKind: 'retailer',
      entityId: r.id,
      label: r.name,
      payload: r as unknown as Record<string, unknown>,
      deletedBy: user.displayName
    });
    setRecentDeletions(getActiveUndoDeletions(user.tenantId));
    setDismissedUndoId(null);
    setRetailers((prev) => prev.filter((x) => x.id !== r.id));
    if (liveCloud) void deleteFirestoreDoc(user.tenantId, 'retailers', r.id);
    pushAudit('RETAILER_DELETED', 'retailer', r.id, `Deleted retailer ${r.name} (10-min undo available)`);
  };

  const handleDeleteProduct = (p: ProductSKU) => {
    if (!isOwnerLevelRole(user.role)) return;
    recordUndoableDeletion({
      tenantId: user.tenantId,
      entityKind: 'product',
      entityId: p.id,
      label: p.name,
      payload: p as unknown as Record<string, unknown>,
      deletedBy: user.displayName
    });
    setRecentDeletions(getActiveUndoDeletions(user.tenantId));
    setDismissedUndoId(null);
    setProducts((prev) => prev.filter((x) => x.id !== p.id));
    if (liveCloud) {
      void deleteFirestoreDoc(user.tenantId, 'products', p.id);
      void deleteFirestoreDoc(user.tenantId, 'product_catalog', p.id);
    }
    pushAudit('PRODUCT_DELETED', 'product', p.id, `Deleted product ${p.name} (10-min undo available)`);
  };

  const handleDeleteBranch = (b: BranchWarehouse) => {
    if (!isOwnerLevelRole(user.role) || branches.length <= 1) return;
    recordUndoableDeletion({
      tenantId: user.tenantId,
      entityKind: 'branch',
      entityId: b.id,
      label: b.name,
      payload: b as unknown as Record<string, unknown>,
      deletedBy: user.displayName
    });
    setRecentDeletions(getActiveUndoDeletions(user.tenantId));
    setDismissedUndoId(null);
    setBranches((prev) => prev.filter((x) => x.id !== b.id));
    if (liveCloud) void deleteFirestoreDoc(user.tenantId, 'branches', b.id);
    pushAudit('BRANCH_DELETED', 'branch', b.id, `Deleted branch ${b.name} (10-min undo available)`);
  };

  const handleDeletePrincipal = (pr: PrincipalCompany) => {
    if (!isOwnerLevelRole(user.role)) return;
    recordUndoableDeletion({
      tenantId: user.tenantId,
      entityKind: 'principal',
      entityId: pr.id,
      label: pr.name,
      payload: pr as unknown as Record<string, unknown>,
      deletedBy: user.displayName
    });
    setRecentDeletions(getActiveUndoDeletions(user.tenantId));
    setDismissedUndoId(null);
    setPrincipals((prev) => prev.filter((x) => x.id !== pr.id));
    if (liveCloud) void deleteFirestoreDoc(user.tenantId, 'principals', pr.id);
    pushAudit('PRINCIPAL_DELETED', 'principal', pr.id, `Deleted principal ${pr.name} (10-min undo available)`);
  };

  const handleUndoDeletion = (undoId: string) => {
    const restored = consumeUndoDeletion(user.tenantId, undoId);
    setRecentDeletions(getActiveUndoDeletions(user.tenantId));
    if (!restored) {
      setStatusBanner('Undo window (10 minutes) has expired for this deletion.');
      return;
    }
    if (restored.entityKind === 'retailer') {
      const rec = restored.payload as unknown as Retailer;
      setRetailers((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);
      syncDoc('retailers', rec);
    } else if (restored.entityKind === 'product') {
      const rec = restored.payload as unknown as ProductSKU;
      setProducts((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);
      commitAtomic([
        { collectionName: 'products', docId: rec.id, record: rec as unknown as Record<string, unknown> },
        { collectionName: 'product_catalog', docId: rec.id, record: toProductCatalogItem(rec) as unknown as Record<string, unknown> }
      ]);
    } else if (restored.entityKind === 'branch') {
      const rec = restored.payload as unknown as BranchWarehouse;
      setBranches((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);
      syncDoc('branches', rec);
    } else if (restored.entityKind === 'principal') {
      const rec = restored.payload as unknown as PrincipalCompany;
      setPrincipals((prev) => [rec, ...prev.filter((x) => x.id !== rec.id)]);
      syncDoc('principals', rec);
    }
    pushAudit('ENTITY_DELETE_UNDONE', restored.entityKind, restored.entityId, `Restored deleted ${restored.entityKind}: ${restored.label}`);
    setStatusBanner(`Restored ${restored.entityKind} "${restored.label}" cleanly.`);
  };

  const activeUndoList = recentDeletions.filter((e) => e.expiresAtMs > Date.now());
  const latestUndoToast = activeUndoList[0] && activeUndoList[0].undoId !== dismissedUndoId ? activeUndoList[0] : null;

  const unresolvedExceptionsCount = exceptions.filter((e) => !e.resolved).length;

  const handleConfirmClearNegativeStock = (offer: NegativeStockClearanceOffer) => {
    const res = applyNegativeStockClearance({
      offer,
      batches,
      exceptions,
      actorName: user.displayName,
      actorUid: user.uid
    });
    setBatches(res.updatedBatches);
    if (res.movements.length > 0) {
      setStockMovements((prev) => [...res.movements, ...prev]);
    }
    if (res.resolvedExceptions.length > 0) {
      setExceptions(res.updatedExceptions);
    }
    commitAtomic([
      ...res.changedBatches.map((b) => ({
        collectionName: 'inventory_batches',
        docId: b.id,
        record: b as unknown as Record<string, unknown>
      })),
      ...res.changedBatches.map((b) => ({
        collectionName: 'stock_availability',
        docId: b.id,
        record: toStockAvailabilityItem(b) as unknown as Record<string, unknown>
      })),
      ...res.movements.map((m) => ({
        collectionName: 'stock_movements',
        docId: m.id,
        record: m as unknown as Record<string, unknown>
      })),
      ...res.resolvedExceptions.map((exc) => ({
        collectionName: 'exceptions',
        docId: exc.id,
        record: exc as unknown as Record<string, unknown>
      }))
    ]);
    pushAudit(
      'NEGATIVE_STOCK_SELF_HEALED',
      'inventory_batch',
      offer.billNumber,
      `Cleared ${res.clearedUnitsTotal} negative-stock unit(s) via Purchase Bill ${offer.billNumber} and resolved ${res.resolvedExceptions.length} exception(s)`
    );
    setNegativeStockOffer(null);
    setStatusBanner(
      `Cleared ${res.clearedUnitsTotal} negative-stock unit(s) from Bill ${offer.billNumber} and marked ${res.resolvedExceptions.length} exception(s) Resolved!`
    );
  };

  const showFloatingNewBill =
    (activeTab === 'dashboard' || activeTab === 'inventory' || activeTab === 'collections') &&
    allowedTabsSet.has('billing') &&
    hasPermission(user, 'generate_gst_invoice');

  return (
    <div className="flex min-h-screen w-full max-w-[100vw] overflow-x-clip bg-slate-50">
      <AppSidebar
        user={user}
        lang={lang}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        sidebarCollapsed={sidebarCollapsed}
        setSidebarCollapsed={setSidebarCollapsed}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        displayedSidebarGroups={displayedSidebarGroups}
        allSidebarGroups={sidebarGroups}
        allowedTabsSet={allowedTabsSet}
        unresolvedExceptionsCount={unresolvedExceptionsCount}
        advancedHiddenCount={advancedHiddenCount}
        simpleMode={simpleMode}
        canToggleSimpleMode={canToggleSimpleMode}
        onToggleSimpleMode={handleToggleSimpleMode}
        onChangeLang={handleChangeLang}
      />

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col safe-area-main-bottom">
        <AppTopHeader
          user={user}
          lang={lang}
          activeCompanyTitle={activeCompanyTitle}
          stateCode={companySettings.stateCode || '29'}
          demoMode={demoMode}
          demoVendorMode={demoVendorMode}
          vendorOriginSession={vendorOriginSession}
          isSuperAdmin={isSuperAdmin}
          isOnline={effectiveOnline}
          syncStatus={syncStatus}
          dailyReads={dailyReads}
          pendingCount={totalHeaderPendingCount}
          offlineConflictCount={offlineQueueCounts.conflictCount}
          hiddenTestOfflineUnlocked={hiddenTestOfflineUnlocked}
          testOfflineOverride={testOfflineOverride}
          onUnlockHiddenOfflineTest={() => {
            setHiddenTestOfflineUnlocked(true);
            setStatusBanner('Hidden QA Offline Test control unlocked in top bar.');
          }}
          onToggleTestOffline={setTestOfflineOverride}
          onOpenOfflineOrders={() => setActiveTab('sfa')}
          practiceMode={practiceMode}
          onStartPracticeMode={isOwnerLevelRole(user.role) ? handleStartPracticeMode : undefined}
          onWipePracticeMode={handleWipePracticeMode}
          simpleMode={simpleMode}
          canToggleSimpleMode={canToggleSimpleMode}
          onToggleSimpleMode={handleToggleSimpleMode}
          alertsCount={operationalAlerts.length}
          profileMenuOpen={profileMenuOpen}
          setProfileMenuOpen={setProfileMenuOpen}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenGlobalSearch={() => setShowGlobalSearch(true)}
          onOpenAlerts={() => setShowAlerts(true)}
          onReturnToVendor={() => {
            returnToVendorConsole();
            setActiveTab('ownerConsole');
          }}
          onSwitchDemoRole={switchDemoRole}
          onChangeLang={handleChangeLang}
          onOpenHelp={() => setActiveTab('help')}
          onRequestLogout={() => {
            setProfileMenuOpen(false);
            if (totalHeaderPendingCount > 0) {
              setShowLogoutGuard(true);
            } else {
              void logout();
            }
          }}
        />

        {/* Main Workspace Container */}
        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-hidden px-3 py-3 sm:p-4">
          {practiceMode && (
            <div
              data-testid="practice-mode-top-banner"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-purple-300 bg-purple-50 px-4 py-3 text-xs font-bold text-purple-950 shadow-sm print:hidden"
            >
              <span>{t(lang, 'practiceModeActiveBanner')}</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleResetPracticeData}
                  className="min-h-[40px] rounded-xl border border-purple-300 bg-white px-3.5 py-2 text-xs font-bold text-purple-900 hover:bg-purple-100"
                >
                  {t(lang, 'resetPracticeDataBtn')}
                </button>
                <button
                  type="button"
                  data-testid="wipe-practice-mode-btn"
                  onClick={handleWipePracticeMode}
                  className="min-h-[40px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  {t(lang, 'wipePracticeDataBtn')}
                </button>
              </div>
            </div>
          )}
          {(platformConfig.maintenanceMode || platformConfig.globalAnnouncement) && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium print:hidden ${
                platformConfig.maintenanceMode
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-900'
              }`}
            >
              <Megaphone className="h-4 w-4 shrink-0" />
              <span>
                {platformConfig.maintenanceMode
                  ? `Scheduled Maintenance: ${platformConfig.globalAnnouncement || 'Platform maintenance is currently active.'}`
                  : platformConfig.globalAnnouncement}
              </span>
            </div>
          )}

          {(syncError || pendingSyncs.length > 0) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 print:hidden">
              <span>
                {syncError || `${pendingSyncs.length} local write(s) queued offline waiting to sync to Cloud Firestore.`}
              </span>
              <div className="flex items-center gap-2">
                {pendingSyncs.length > 0 && isOnline && (
                  <button
                    onClick={() =>
                      void retryPendingSyncs().then((count) => {
                        if (count > 0) setStatusBanner(`Synced ${count} queued offline record(s) to Cloud Firestore.`);
                      })
                    }
                    className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                  >
                    Retry Sync ({pendingSyncs.length})
                  </button>
                )}
                {syncError && (
                  <button onClick={() => setSyncError(null)} className="text-amber-700 underline">
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          {statusBanner && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 print:hidden">
              <span>{statusBanner}</span>
              <button onClick={() => setStatusBanner(null)} className="text-emerald-600 hover:underline">
                Dismiss
              </button>
            </div>
          )}

          {!tenantAccess.allowed && !isSuperAdmin ? (
            <SubscriptionLicenseWidget
              lockoutMode
              org={currentTenantOrg}
              companyName={activeCompanyTitle}
              tenantId={user.tenantId}
              usage={liveTenantUsage}
              access={tenantAccess}
              platformConfig={platformConfig}
              onRedeemKey={handleRedeemLicenseKey}
              onLogout={() => void logout()}
            />
          ) : (
            <AppWorkspaceViews
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              user={user}
              lang={lang}
              demoMode={demoMode}
              practiceMode={practiceMode}
              onStartPracticeMode={isOwnerLevelRole(user.role) ? handleStartPracticeMode : undefined}
              onWipePracticeMode={handleWipePracticeMode}
              liveCloud={liveCloud}
              isOnline={effectiveOnline}
              hiddenTestOfflineUnlocked={hiddenTestOfflineUnlocked}
              testOfflineOverride={testOfflineOverride}
              onToggleTestOffline={setTestOfflineOverride}
              offlineQueue={offlineQueue}
              onCaptureOfflineOrder={handleCaptureOfflineOrder}
              onSyncOfflineOrders={handleSyncOfflineOrders}
              onAdjustConflictQty={handleAdjustConflictQty}
              onDismissConflictOrder={handleDismissConflictOrder}
              onOpenSetupWizard={isOwnerLevelRole(user.role) ? () => setShowSetupWizard(true) : undefined}
              isSuperAdmin={isSuperAdmin}
              vendorRole={vendorRole}
              activeCompanyTitle={activeCompanyTitle}
              companySettings={companySettings}
              sellerBranch={sellerBranch}
              branches={branches}
              principals={principals}
              retailers={retailers}
              products={products}
              batches={batches}
              schemes={schemes}
              stockMovements={stockMovements}
              stockAdjustments={stockAdjustments}
              purchaseOrders={purchaseOrders}
              salesOrders={salesOrders}
              estimates={estimates}
              invoices={invoices}
              creditNotes={creditNotes}
              payments={payments}
              purchaseInvoices={purchaseInvoices}
              debitNotes={debitNotes}
              supplierPayments={supplierPayments}
              expenses={expenses}
              manualJournals={manualJournals}
              bankReconciliations={bankReconciliations}
              dayCloses={dayCloses}
              targets={targets}
              visits={visits}
              setVisits={setVisits}
              deliveries={deliveries}
              setDeliveries={setDeliveries}
              claims={claims}
              setClaims={setClaims}
              principalAuthRequests={principalAuthRequests}
              livePrincipalSnapshots={livePrincipalSnapshots}
              auditLogs={auditLogs}
              exceptions={exceptions}
              exceptionPolicies={exceptionPolicies}
              onSaveExceptionPolicies={handleSaveExceptionPolicies}
              onRecordException={handleRecordException}
              onApproveException={handleApproveException}
              onRejectException={handleRejectException}
              onToggleExceptionResolved={handleToggleExceptionResolved}
              onCreateDirectPurchaseBill={handleCreateDirectPurchaseBill}
              onSaveQuickPurchaseBill={handleSaveQuickPurchaseBill}
              onQuickCreateRetailer={handleSaveRetailer}
              onQuickCreateProduct={handleSaveProduct}
              onUpdateBatchRack={handleUpdateBatchRack}
              onCompleteQuickSale={handleCompleteQuickSale}
              onSaveEstimate={handleSaveEstimate}
              onConvertEstimateToInvoice={handleConvertEstimateToInvoice}
              onSameDayEditInvoice={handleSameDayEditInvoice}
              onRecordEnhancedPayment={handleRecordEnhancedPayment}
              onMarkChequeDeposited={handleMarkChequeDeposited}
              onMarkChequeCleared={handleMarkChequeCleared}
              onMarkChequeBounced={handleMarkChequeBounced}
              onApplyAdvanceToInvoices={handleApplyAdvanceToInvoices}
              onLockDayClose={handleLockDayClose}
              onSavePartyPrice={handleSaveRetailer}
              onConvertSalesOrderQuick={handleConvertSalesOrderQuick}
              onDoorstepAdjustChallan={handleDoorstepAdjustChallan}
              onDownloadJsonBackup={handleDownloadJsonBackup}
              onDownloadCsvBackup={handleDownloadCsvBackup}
              onDeleteRetailer={handleDeleteRetailer}
              onDeleteProduct={handleDeleteProduct}
              onDeleteBranch={handleDeleteBranch}
              onDeletePrincipal={handleDeletePrincipal}
              recentDeletions={activeUndoList}
              onUndoDeletion={handleUndoDeletion}
              organisations={organisations}
              currentTenantOrg={currentTenantOrg}
              licenseKeys={licenseKeys}
              saasBillingInvoices={saasBillingInvoices}
              vendorLeads={vendorLeads}
              vendorTickets={vendorTickets}
              vendorTeam={vendorTeam}
              mySupportTickets={mySupportTickets}
              platformConfig={platformConfig}
              teamMembers={teamMembers}
              invites={invites}
              nearExpiry={nearExpiry}
              reorderList={reorderList}
              ageing={ageing}
              gstr3b={gstr3b}
              totalBilled={totalBilled}
              totalCollected={totalCollected}
              liveTenantUsage={liveTenantUsage}
              tenantAccess={tenantAccess}
              allowedTabsSet={allowedTabsSet}
              activeHelpId={activeHelpId}
              recordLimit={recordLimit}
              historyWindowDays={historyWindowDays}
              onLoadMoreRecords={loadMoreRecords}
              onLoadOlderHistory={loadOlderHistory}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              payRetailerId={payRetailerId}
              setPayRetailerId={setPayRetailerId}
              payAmount={payAmount}
              setPayAmount={setPayAmount}
              payMode={payMode}
              setPayMode={setPayMode}
              payRef={payRef}
              setPayRef={setPayRef}
              onSwitchDemoVendorRole={switchDemoVendorRole}
              onLaunchCustomerDemo={() => {
                launchCustomerDemoFromVendor();
                setActiveTab('dashboard');
              }}
              onOwnerUpdateTenant={handleOwnerUpdateTenant}
              onOwnerCreateLicenseKey={handleOwnerCreateLicenseKey}
              onOwnerRevokeLicenseKey={handleOwnerRevokeLicenseKey}
              onOwnerRecordSaasBilling={handleOwnerRecordSaasBilling}
              onOwnerSavePlatformConfig={handleOwnerSavePlatformConfig}
              onSaveVendorLead={handleSaveVendorLead}
              onSaveVendorTicket={handleSaveVendorTicket}
              onSaveVendorMember={handleSaveVendorMember}
              onCustomerRaiseSupportTicket={handleCustomerRaiseSupportTicket}
              onLoadSampleData={loadSampleStarterData}
              onSaveSalesOrder={handleSaveSalesOrder}
              onConvertOrderToInvoice={handleConvertOrderToInvoice}
              onCreateDebitNote={handleCreateDebitNote}
              onRecordSupplierPayment={handleRecordSupplierPayment}
              onSaveScheme={handleSaveScheme}
              onExecuteTransfer={handleExecuteTransfer}
              onCreateInvoice={handleCreateInvoice}
              onCreateCreditNote={handleCreateCreditNote}
              onCancelInvoice={handleCancelInvoice}
              onQuickCollect={handleQuickCollect}
              onCreateInvite={handleCreateInvite}
              onRevokeInvite={handleRevokeInvite}
              onUpdateTeamMember={handleUpdateTeamMember}
              onRedeemLicenseKey={handleRedeemLicenseKey}
              onSaveCompanySettings={handleSaveCompanySettings}
              onSubmitPrincipalAuthRequest={handleSubmitPrincipalAuthRequest}
              onReviewPrincipalAuthRequest={handleReviewPrincipalAuthRequest}
              onSyncClaim={(c) => syncDoc('principal_claims', c)}
              onRestoreBackup={restoreFromBackupData}
              onSaveTarget={handleSaveTarget}
              onSyncVisit={(v) => syncDoc('visits', v)}
              onSyncDelivery={(d) => syncDoc('deliveries', d)}
              onDeliveryCashCollected={handleDeliveryCashCollected}
              onOpenCrudModal={(type) => setCrudModal(type)}
              onConfirmGrn={handleConfirmGrn}
              onAddManualJournal={handleAddManualJournal}
              onToggleBankCleared={handleToggleBankCleared}
              onRecordExpense={handleRecordExpense}
              onSubmitStockAdjustmentRequest={handleSubmitStockAdjustmentRequest}
              onReviewStockAdjustmentRequest={handleReviewStockAdjustmentRequest}
              onApplyAuditAdjustments={handleApplyAuditAdjustments}
              onRecordPayment={handleRecordPayment}
              onReconcilePendingReceipt={handleReconcilePendingReceipt}
              onReversePayment={handleReversePayment}
              onOpenScanner={() => setShowScanner(true)}
              onOpenBulkImport={(kind) => setBulkImportKind(kind)}
              onStockAdjustment={handleStockAdjustment}
              onAddBranch={() => { setEditingBranch(null); setCrudModal('branch'); }}
              onEditBranch={(b) => { setEditingBranch(b); setCrudModal('branch'); }}
              onAddRetailer={() => { setEditingRetailer(null); setCrudModal('retailer'); }}
              onEditRetailer={(r) => { setEditingRetailer(r); setCrudModal('retailer'); }}
              onAddPrincipal={() => { setEditingPrincipal(null); setCrudModal('principal'); }}
              onEditPrincipal={(pr) => { setEditingPrincipal(pr); setCrudModal('principal'); }}
              onAddProduct={() => { setEditingProduct(null); setCrudModal('product'); }}
              onEditProduct={(p) => { setEditingProduct(p); setCrudModal('product'); }}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}
        </main>
      </div>

      <AppModalsHost
        lang={lang}
        showGlobalSearch={showGlobalSearch}
        setShowGlobalSearch={setShowGlobalSearch}
        retailers={retailers}
        products={products}
        invoices={invoices}
        purchaseOrders={purchaseOrders}
        principals={principals}
        branches={branches}
        allowedTabsSet={allowedTabsSet}
        onNavigate={(tab, helpId) => {
          setActiveTab(tab);
          if (helpId) setActiveHelpId(helpId);
        }}
        crudModal={crudModal}
        editingRetailer={editingRetailer}
        editingProduct={editingProduct}
        editingBranch={editingBranch}
        editingPrincipal={editingPrincipal}
        onCloseCrud={() => {
          setCrudModal(null);
          setEditingRetailer(null);
          setEditingProduct(null);
          setEditingBranch(null);
          setEditingPrincipal(null);
        }}
        onSaveRetailer={handleSaveRetailer}
        onSaveProduct={handleSaveProduct}
        onSaveBranch={handleSaveBranch}
        onSavePrincipal={handleSavePrincipal}
        onSavePO={handleSavePO}
        bulkImportKind={bulkImportKind}
        setBulkImportKind={setBulkImportKind}
        onImportRetailers={handleBulkImportRetailers}
        onImportProducts={handleBulkImportProducts}
        onImportBatches={handleBulkImportBatches}
        showAlerts={showAlerts}
        setShowAlerts={setShowAlerts}
        operationalAlerts={operationalAlerts}
        onJumpToTab={(tab) => setActiveTab(tab)}
        showLogoutGuard={showLogoutGuard}
        setShowLogoutGuard={setShowLogoutGuard}
        pendingSyncsCount={totalHeaderPendingCount}
        onSyncNowAndClose={() => {
          void retryPendingSyncs().then((count) => {
            if (count > 0) setStatusBanner(`Synced ${count} pending record(s) cleanly.`);
            setShowLogoutGuard(false);
          });
        }}
        onConfirmLogoutAnyway={() => {
          setShowLogoutGuard(false);
          void logout();
        }}
        showScanner={showScanner}
        setShowScanner={setShowScanner}
        onBarcodeDetected={(code) => setSearchQuery(code)}
        showSetupWizard={showSetupWizard}
        setupWizardCompanyName={activeCompanyTitle}
        setupWizardProgress={setupWizardProgress}
        onSetupWizardStepAction={handleSetupWizardStepAction}
        onCloseSetupWizard={() => {
          setShowSetupWizard(false);
          setSetupWizardDismissed(user.tenantId, true);
        }}
        negativeStockOffer={negativeStockOffer}
        onConfirmClearNegativeStock={handleConfirmClearNegativeStock}
        onDismissNegativeStockOffer={() => setNegativeStockOffer(null)}
      />

      <UndoDeletionToast
        latestEntry={latestUndoToast}
        totalActiveCount={activeUndoList.length}
        lang={lang}
        onUndo={handleUndoDeletion}
        onDismissToast={() => {
          if (latestUndoToast) setDismissedUndoId(latestUndoToast.undoId);
        }}
      />

      {/* Floating "+ New Bill" Button on Home (Dashboard), Stock & Collections */}
      {showFloatingNewBill && (
        <button
          type="button"
          data-testid="floating-new-bill-btn"
          onClick={() => {
            setActiveTab('billing');
            if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          className="fixed right-4 z-30 flex min-h-[48px] items-center gap-1.5 rounded-full bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-xl transition hover:bg-indigo-700 active:scale-95 print:hidden fab-safe-bottom md:right-6"
        >
          <Plus className="h-4 w-4" />
          <span>{t(lang, 'floatingNewBillBtn').replace(/^\+\s*/, '')}</span>
        </button>
      )}
    </div>
  );
}
