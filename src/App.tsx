import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Building2, Package, ShieldCheck, LogOut, AlertTriangle, FileText, ShoppingCart, IndianRupee, MapPin, Truck, Building, BarChart3, Database, Crown, Search, HelpCircle, Menu, X, Phone, Cloud, HardDrive, Users, Settings, PanelLeftClose, PanelLeftOpen, UserCircle2, RefreshCw, Percent, BookText, ClipboardCheck, Wallet, Landmark, Bell, Scale, ShieldAlert, Megaphone, BookOpen, WifiOff
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import {
  AppLanguage,
  AuditLog,
  BankReconciliationRecord,
  BranchWarehouse,
  CompanySettings,
  CreditNote,
  DebitNote,
  GrnLineInput,
  GSTInvoice,
  InventoryBatch,
  JournalEntry,
  LicenseKey,
  OperatingExpense,
  PaymentMode,
  PaymentReceipt,
  PlatformCommercialConfig,
  PrincipalAuthRequest,
  PrincipalCompany,
  ProductSKU,
  PurchaseInvoice,
  PurchaseOrder,
  Retailer,
  SaasBillingInvoice,
  SalesOrder,
  SalesTarget,
  StockAdjustmentRequest,
  StockMovement,
  SupplierPayment,
  SupportTicketCategory,
  DeliveryAssignment,
  SupportTicketPriority,
  TenantInvite,
  TenantOrganisation,
  TradeScheme,
  UserProfile,
  UserRole,
  VendorLead,
  VendorMember,
  VendorSupportTicket
} from './types/domain';
import { DEMO_DISTRIBUTOR_SNAPSHOTS } from './data/demoData';
import { formatINR, getIndianFinancialYear } from './lib/indianFormat';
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
  createGstInvoiceAtomicInFirestore,
  createLicenseKeyInFirestore,
  receiveGrnAtomicInFirestore,
  reconcilePendingReceiptAtomicInFirestore,
  recordPaymentAtomicInFirestore,
  createSaasBillingInvoiceInFirestore,
  createTenantInviteInFirestore,
  redeemLicenseKeyInFirestore,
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
import { canAccessTab, hasPermission, ROLE_HOME_TAB, ROLE_LABELS, TAB_FEATURE_REQUIREMENT } from './lib/rbac';
import { loadSavedLanguage, saveLanguage, t } from './lib/i18n';
import { AppTabId } from './lib/helpIndex';
import { useTenantData } from './hooks/useTenantData';
import { useConcurrentScreens } from './hooks/useConcurrentScreens';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { LoginScreen } from './components/LoginScreen';
import { SfaDeliveryPanel } from './components/SfaDeliveryPanel';
import { PrincipalBiPanel } from './components/PrincipalBiPanel';
import { ErpIntegrationPanel } from './components/ErpIntegrationPanel';
import { TenantBackupPanel } from './components/TenantBackupPanel';
import { DashboardPanel } from './components/DashboardPanel';
import { InventoryPanel } from './components/InventoryPanel';
import { MastersPanel } from './components/MastersPanel';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HelpCenterPanel } from './components/HelpCenterPanel';
import { GstBillingPanel } from './components/GstBillingPanel';
import { CrudModalType, MasterCrudModals } from './components/MasterCrudModals';
import { TeamManagementPanel } from './components/TeamManagementPanel';
import { CompanySettingsPanel } from './components/CompanySettingsPanel';
import { SchemesAndTransferPanel } from './components/SchemesAndTransferPanel';
import { PartyLedgerPanel } from './components/PartyLedgerPanel';
import { BulkImportKind, BulkImportModal } from './components/BulkImportModal';
import { SalesOrderPortalPanel } from './components/SalesOrderPortalPanel';
import { SupplierPayablesPanel } from './components/SupplierPayablesPanel';
import { computeGstr3bSummary } from './lib/phase11Engine';
import { buildOperationalAlerts } from './lib/phase12Engine';
import { CashbookPnlPanel } from './components/CashbookPnlPanel';
import { StockAuditPanel } from './components/StockAuditPanel';
import { SmartAlertsModal } from './components/SmartAlertsModal';
import { OwnerConsolePanel } from './components/OwnerConsolePanel';
import { SubscriptionLicenseWidget } from './components/SubscriptionLicenseWidget';
import { AccountingPanel } from './components/AccountingPanel';
import { CollectionsPanel, ProcurementPanel } from './components/ProcurementCollectionsPanels';
import {
  buildFieldCollectionReceipt,
  canDirectlyReconcileCollections,
  restockCancelledInvoiceBatches
} from './lib/phase15Engine';
import {
  buildLiveDistributorSnapshots,
  filterAlertsForUser,
  toProductCatalogItem,
  toStockAvailabilityItem
} from './lib/phase16Engine';
import {
  computeExtendedExpiry,
  evaluateTenantAccess,
  getEffectivePlans,
  hasEffectiveFeature,
  validateLicenseKey
} from './lib/ownerConsoleEngine';

interface SidebarGroup {
  title: string;
  items: Array<[AppTabId, string, React.ComponentType<{ className?: string }>]>;
}

export default function App() {
  const { user, loading, demoMode, demoVendorMode, vendorOriginSession, vendorRole, isSuperAdmin, companyName, switchDemoRole, switchDemoVendorRole, launchCustomerDemoFromVendor, returnToVendorConsole, logout } = useAuth();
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
    invoices, setInvoices,
    creditNotes, setCreditNotes,
    payments, setPayments,
    purchaseInvoices, setPurchaseInvoices,
    debitNotes, setDebitNotes,
    supplierPayments, setSupplierPayments,
    expenses, setExpenses,
    manualJournals, setManualJournals,
    bankReconciliations, setBankReconciliations,
    targets, setTargets,
    visits, setVisits,
    deliveries, setDeliveries,
    claims, setClaims,
    principalAuthRequests, setPrincipalAuthRequests,
    auditLogs, setAuditLogs,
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
    retryPendingSyncs,
    loadSampleStarterData,
    restoreFromBackupData,
    liveCloud,
    commitAtomic,
    syncAudit,
    syncDoc,
    syncMany
  } = useTenantData(user, demoMode, companyName, isSuperAdmin);

  const { activeScreens: activeScreensCount } = useConcurrentScreens(user, liveCloud);
  const [activeTab, setActiveTab] = useState<AppTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [lang, setLang] = useState<AppLanguage>(() => loadSavedLanguage());
  const [showAdvancedNav, setShowAdvancedNav] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('distflow_nav_advanced') === '1';
    } catch {
      return false;
    }
  });
  const handleChangeLang = (next: AppLanguage) => {
    setLang(next);
    saveLanguage(next);
  };
  const handleToggleAdvancedNav = () => {
    setShowAdvancedNav((prev) => {
      const next = !prev;
      try {
        window.localStorage?.setItem('distflow_nav_advanced', next ? '1' : '0');
      } catch {
        // Ignore
      }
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
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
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

  const rawSidebarGroups: SidebarGroup[] = [
    {
      title: 'Operations',
      items: [
        ['dashboard', t(lang, 'dashboard'), LayoutDashboard],
        ['orders', t(lang, 'orders'), ClipboardCheck],
        ['billing', t(lang, 'billing'), FileText],
        ['procurement', t(lang, 'procurement'), ShoppingCart],
        ['payables', t(lang, 'payables'), Wallet],
        ['collections', t(lang, 'collections'), IndianRupee],
        ['ledger', t(lang, 'ledger'), BookText],
        ['cashbook', t(lang, 'cashbook'), Landmark],
        ['accounting', t(lang, 'accounting'), BookOpen],
        ['inventory', t(lang, 'inventory'), Package],
        ['stockAudit', t(lang, 'stockAudit'), Scale],
        ['schemes', t(lang, 'schemes'), Percent]
      ]
    },
    {
      title: 'Field & Logistics',
      items: [
        ['sfa', t(lang, 'sfa'), MapPin],
        ['delivery', t(lang, 'delivery'), Truck]
      ]
    },
    {
      title: 'Insights & ERP',
      items: [
        ['principal', t(lang, 'principal'), Building],
        ['analytics', t(lang, 'analytics'), BarChart3],
        ['erp', t(lang, 'erp'), Database]
      ]
    },
    {
      title: 'Admin',
      items: [
        ['masters', t(lang, 'masters'), Building2],
        ['team', t(lang, 'team'), Users],
        ['settings', t(lang, 'settings'), Settings],
        ...(isSuperAdmin ? [['ownerConsole', t(lang, 'ownerConsole'), Crown] as [AppTabId, string, React.ComponentType<{ className?: string }>]] : []),
        ['saas', t(lang, 'saas'), Database],
        ['audit', t(lang, 'audit'), ShieldCheck],
        ['help', t(lang, 'help'), HelpCircle]
      ]
    }
  ];

  const isTabEntitled = (tabId: AppTabId): boolean => {
    if (!canAccessTab(user, tabId, isSuperAdmin)) return false;
    if (isSuperAdmin) return true;
    const reqFeature = TAB_FEATURE_REQUIREMENT[tabId];
    if (!reqFeature) return true;
    return hasEffectiveFeature(currentTenantOrg, reqFeature);
  };

  const sidebarGroups: SidebarGroup[] = rawSidebarGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(([id]) => isTabEntitled(id))
    }))
    .filter((group) => group.items.length > 0);

  const allowedTabsSet = new Set<AppTabId>(
    sidebarGroups.flatMap((g) => g.items.map(([id]) => id))
  );

  // Progressive Disclosure: Simple Mode highlights Daily Essentials first; 1-tap unlocks all Advanced modules
  const ESSENTIAL_TABS = new Set<AppTabId>([
    'dashboard', 'orders', 'billing', 'procurement', 'collections',
    'ledger', 'inventory', 'sfa', 'delivery', 'masters', 'settings', 'ownerConsole', 'help'
  ]);
  const advancedHiddenCount = sidebarGroups
    .flatMap((g) => g.items)
    .filter(([id]) => !ESSENTIAL_TABS.has(id)).length;
  const displayedSidebarGroups: SidebarGroup[] = showAdvancedNav
    ? sidebarGroups
    : sidebarGroups
        .map((group) => ({
          ...group,
          items: group.items.filter(([id]) => ESSENTIAL_TABS.has(id) || id === activeTab)
        }))
        .filter((group) => group.items.length > 0);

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
      linkedSalesOrder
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
    if (user.role !== 'distributor_owner' && user.role !== 'accountant') return;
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
      id: `mov-adj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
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
      id: `vtkt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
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

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Collapsible Grouped Left Sidebar (Tablet & Desktop md:+) */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 md:flex print:hidden ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-100 px-3">
          {!sidebarCollapsed && (
            <div className="truncate">
              <p className="truncate text-sm font-bold text-slate-900">DistributionFlow-ERP</p>
              <p className="truncate text-[10px] text-slate-500">{getIndianFinancialYear()} • v21.0</p>
            </div>
          )}
          <button
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-2.5">
          {displayedSidebarGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              {!sidebarCollapsed && (
                <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
              )}
              {group.items.map(([id, label, Icon]) => {
                const isActive = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    title={sidebarCollapsed ? label : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    } ${sidebarCollapsed ? 'justify-center' : ''}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
          {advancedHiddenCount > 0 && (
            <button
              type="button"
              onClick={handleToggleAdvancedNav}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-left text-[11px] font-semibold text-indigo-300 hover:bg-slate-800"
            >
              {sidebarCollapsed
                ? (showAdvancedNav ? '−' : '+')
                : showAdvancedNav
                  ? `▾ ${t(lang, 'hideAdvanced')}`
                  : `▸ ${t(lang, 'showAdvanced')} (+${advancedHiddenCount})`}
            </button>
          )}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Decluttered Top Header (Phone-friendly) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-5 print:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
              aria-label="Open Navigation Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{activeCompanyTitle}</p>
              <p className="truncate text-[10px] text-slate-500">
                State {companySettings.stateCode || '29'} • {ROLE_LABELS[user.role]}
                {demoMode ? ' (Demo)' : ''}
              </p>
            </div>
          </div>

          {/* Prominent Global Search / Go-To Bar */}
          <button
            onClick={() => setShowGlobalSearch(true)}
            className="flex max-w-xs flex-1 items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 sm:max-w-sm"
            title="Global Search & Go-To (Ctrl+K or Alt+G)"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t(lang, 'searchPlaceholder')}</span>
            </span>
            <span className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-500 sm:inline">
              Alt+G
            </span>
          </button>

          {/* Smart Operational Alerts Bell + Offline Status */}
          <div className="flex items-center gap-1.5">
            {vendorOriginSession && !isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  returnToVendorConsole();
                  setActiveTab('ownerConsole');
                }}
                className="rounded-xl bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                ← Vendor Console
              </button>
            )}
            {!isOnline && (
              <span className="hidden items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-800 sm:inline-flex">
                <WifiOff className="h-3 w-3" /> Offline
              </span>
            )}
            <button
              onClick={() => setShowAlerts(true)}
              className="relative rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-700 hover:bg-slate-100"
              title="Smart Operational Alerts Center"
              aria-label="Operational Alerts"
            >
              <Bell className="h-4 w-4 text-indigo-600" />
              {operationalAlerts.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {operationalAlerts.length}
                </span>
              )}
            </button>

          {/* Compact Profile Popover Trigger */}
          <div className="relative">
            <button
              onClick={() => setProfileMenuOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              aria-label="User Profile & Preferences"
            >
              <UserCircle2 className="h-4 w-4 text-indigo-600" />
              <span className="hidden max-w-[90px] truncate sm:inline">{user.displayName}</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  syncStatus === 'CLOUD_LIVE'
                    ? 'bg-emerald-500'
                    : syncStatus === 'SYNC_ERROR'
                      ? 'bg-rose-500'
                      : syncStatus === 'CLOUD_SYNCING'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                }`}
              />
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-3 text-xs z-50">
                <div className="border-b border-slate-100 pb-2.5">
                  <p className="font-bold text-slate-900">{user.displayName}</p>
                  <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {ROLE_LABELS[user.role]}
                    </span>
                    <span className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                      {syncStatus === 'DEMO_LOCAL' ? (
                        <><HardDrive className="h-3 w-3" /> Local</>
                      ) : (
                        <><Cloud className="h-3 w-3 text-emerald-600" /> {syncStatus === 'CLOUD_LIVE' ? 'Live Sync' : syncStatus === 'SYNC_ERROR' ? 'Sync Error' : 'Syncing'}</>
                      )}
                    </span>
                  </div>
                </div>

                {/* Demo Role Preview — STRICTLY customer roles only; NEVER shows Vendor button to distributors! */}
                {demoMode && !demoVendorMode && (
                  <div className="space-y-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Distributor Role Preview (Customer View)
                      </label>
                      <select
                        aria-label="Switch Demo Role"
                        value={user.role}
                        onChange={(e) => switchDemoRole(e.target.value as UserRole)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium"
                      >
                        {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </select>
                    </div>
                    {vendorOriginSession && (
                      <button
                        type="button"
                        onClick={() => {
                          returnToVendorConsole();
                          setActiveTab('ownerConsole');
                          setProfileMenuOpen(false);
                        }}
                        className="w-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        ← Return to Vendor Console
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <span className="block font-medium text-slate-600">{t(lang, 'languageLabel')}</span>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-0.5">
                    {([
                      ['en', 'EN'],
                      ['hi', 'हिन्दी'],
                      ['kn', 'ಕನ್ನಡ'],
                      ['ta', 'தமிழ்']
                    ] as const).map(([code, label]) => (
                      <button
                        key={code}
                        onClick={() => handleChangeLang(code)}
                        className={`rounded-md py-1 text-[11px] font-semibold ${lang === code ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-2.5">
                  <button
                    onClick={() => { setActiveTab('help'); setProfileMenuOpen(false); }}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <HelpCircle className="h-4 w-4 text-indigo-600" /> Indexed Help Center
                  </button>
                  <button
                    onClick={() => { setProfileMenuOpen(false); void logout(); }}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" /> {t(lang, 'signOut')}
                  </button>
                </div>
              </div>
            )}
          </div>
          </div>
        </header>

        {/* Mobile Slide-Out Drawer (Grouped 16 Modules) */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/60 md:hidden print:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="flex h-full w-72 flex-col bg-white p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <p className="font-bold text-slate-900">DistributionFlow-ERP</p>
                  <p className="text-[11px] text-slate-500">{ROLE_LABELS[user.role]} • {user.email}</p>
                </div>
                <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-1 text-slate-500">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto">
                {displayedSidebarGroups.map((group) => (
                  <div key={group.title} className="space-y-1">
                    <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {group.title}
                    </p>
                    {group.items.map(([id, label, Icon]) => (
                      <button
                        key={id}
                        onClick={() => { setActiveTab(id); setMobileMenuOpen(false); }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium ${
                          activeTab === id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                ))}
                {advancedHiddenCount > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleAdvancedNav}
                    className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    {showAdvancedNav
                      ? `▾ ${t(lang, 'hideAdvanced')}`
                      : `▸ ${t(lang, 'showAdvanced')} (+${advancedHiddenCount})`}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace Container */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4">
          {/* Global Platform Maintenance or Announcement Banner */}
          {(platformConfig.maintenanceMode || platformConfig.globalAnnouncement) && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium print:hidden ${
                platformConfig.maintenanceMode
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-900'
              }`}
            >
              {platformConfig.maintenanceMode ? (
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
              ) : (
                <Megaphone className="h-4 w-4 shrink-0 text-indigo-600" />
              )}
              <span>
                {platformConfig.maintenanceMode
                  ? 'Scheduled Platform Maintenance Mode is active. '
                  : ''}
                {platformConfig.globalAnnouncement}
              </span>
            </div>
          )}
          {/* Visible Cloud Sync Error Banner + Retry */}
          {(syncError || pendingSyncs.length > 0) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 print:hidden">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  {syncError || `${pendingSyncs.length} pending change(s) waiting to sync to Firestore.`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {pendingSyncs.length > 0 && (
                  <button
                    onClick={() =>
                      void retryPendingSyncs().then((n) =>
                        setStatusBanner(n > 0 ? `Retried and synced ${n} pending record(s).` : 'Cloud retry failed — check network or Firestore rules.')
                      )
                    }
                    className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Retry Sync ({pendingSyncs.length})
                  </button>
                )}
                <button onClick={() => setSyncError(null)} className="font-semibold text-rose-700">
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {statusBanner && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-900 print:hidden">
              <span>{statusBanner}</span>
              <button onClick={() => setStatusBanner(null)} className="ml-3 font-semibold text-indigo-700">Dismiss</button>
            </div>
          )}

          {workspaceLocked ? (
            <SubscriptionLicenseWidget
              org={currentTenantOrg}
              companyName={activeCompanyTitle}
              tenantId={user.tenantId}
              usage={liveTenantUsage}
              access={tenantAccess}
              platformConfig={platformConfig}
              lockoutMode
              onRedeemKey={handleRedeemLicenseKey}
              onLogout={() => void logout()}
            />
          ) : (
          <>
          {activeTab === 'ownerConsole' && (
            <OwnerConsolePanel
              user={user}
              isSuperAdmin={isSuperAdmin}
              vendorRole={vendorRole}
              demoMode={demoMode}
              organisations={organisations}
              licenseKeys={licenseKeys}
              saasBillingInvoices={saasBillingInvoices}
              platformConfig={platformConfig}
              vendorLeads={vendorLeads}
              vendorTickets={vendorTickets}
              vendorTeam={vendorTeam}
              onSwitchDemoVendorRole={switchDemoVendorRole}
              onLaunchCustomerDemo={() => {
                launchCustomerDemoFromVendor();
                setActiveTab('dashboard');
              }}
              onUpdateTenant={handleOwnerUpdateTenant}
              onCreateLicenseKey={handleOwnerCreateLicenseKey}
              onRevokeLicenseKey={handleOwnerRevokeLicenseKey}
              onRecordSaasBilling={handleOwnerRecordSaasBilling}
              onSavePlatformConfig={handleOwnerSavePlatformConfig}
              onSaveVendorLead={handleSaveVendorLead}
              onSaveVendorTicket={handleSaveVendorTicket}
              onSaveVendorMember={handleSaveVendorMember}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardPanel
              user={user}
              lang={lang}
              demoMode={demoMode}
              companySettings={companySettings}
              branches={branches}
              retailers={retailers}
              products={products}
              batches={batches}
              purchaseOrders={purchaseOrders}
              invoices={invoices}
              creditNotes={creditNotes}
              visits={visits}
              targets={targets}
              nearExpiry={nearExpiry}
              reorderList={reorderList}
              ageing={ageing}
              gstr3b={gstr3b}
              totalBilled={totalBilled}
              totalCollected={totalCollected}
              onGoToTab={(tab) => setActiveTab(tab)}
              onLoadSampleData={loadSampleStarterData}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'orders' && (
            <SalesOrderPortalPanel
              user={user}
              companySettings={companySettings}
              sellerBranch={sellerBranch}
              retailers={retailers}
              products={products}
              batches={batches}
              schemes={schemes}
              salesOrders={salesOrders}
              invoices={invoices}
              onSaveOrder={handleSaveSalesOrder}
              onConvertToInvoice={handleConvertOrderToInvoice}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'payables' && (
            <SupplierPayablesPanel
              user={user}
              principals={principals}
              salesInvoices={invoices}
              creditNotes={creditNotes}
              purchaseInvoices={purchaseInvoices}
              debitNotes={debitNotes}
              supplierPayments={supplierPayments}
              onCreateDebitNote={handleCreateDebitNote}
              onRecordSupplierPayment={handleRecordSupplierPayment}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'schemes' && (
            <SchemesAndTransferPanel
              user={user}
              branches={branches}
              products={products}
              batches={batches}
              schemes={schemes}
              stockMovements={stockMovements}
              onSaveScheme={handleSaveScheme}
              onExecuteTransfer={handleExecuteTransfer}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'billing' && (
            <GstBillingPanel
              user={user}
              lang={lang}
              companySettings={companySettings}
              sellerBranch={sellerBranch}
              retailers={retailers}
              products={products}
              batches={batches}
              schemes={schemes}
              invoices={invoices}
              creditNotes={creditNotes}
              onCreateInvoice={handleCreateInvoice}
              onCreateCreditNote={handleCreateCreditNote}
              onCancelInvoice={handleCancelInvoice}
              onQuickCollect={handleQuickCollect}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'team' && (
            <TeamManagementPanel
              user={user}
              companyName={activeCompanyTitle}
              branches={branches}
              teamMembers={teamMembers}
              invites={invites}
              maxUsersAllowed={tenantAccess.limits.maxUsers}
              onCreateInvite={handleCreateInvite}
              onRevokeInvite={handleRevokeInvite}
              onUpdateMember={handleUpdateTeamMember}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6">
              <SubscriptionLicenseWidget
                org={currentTenantOrg}
                companyName={activeCompanyTitle}
                tenantId={user.tenantId}
                usage={liveTenantUsage}
                access={tenantAccess}
                platformConfig={platformConfig}
                onRedeemKey={handleRedeemLicenseKey}
              />
              <CompanySettingsPanel
                user={user}
                settings={companySettings}
                onSaveSettings={handleSaveCompanySettings}
                onNotify={(msg) => setStatusBanner(msg)}
              />
            </div>
          )}

          {(activeTab === 'principal' || activeTab === 'analytics') && (
            <PrincipalBiPanel
              mode={activeTab}
              user={user}
              principals={principals}
              snapshots={livePrincipalSnapshots}
              claims={claims}
              setClaims={setClaims}
              authRequests={principalAuthRequests}
              onSubmitAuthRequest={handleSubmitPrincipalAuthRequest}
              onReviewAuthRequest={handleReviewPrincipalAuthRequest}
              onSyncClaim={(c) => syncDoc('principal_claims', c)}
              products={products}
              batches={batches}
              invoices={invoices}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'saas' && (
            <TenantBackupPanel
              user={user}
              companyName={activeCompanyTitle}
              currentTenantOrg={currentTenantOrg}
              usage={liveTenantUsage}
              access={tenantAccess}
              platformConfig={platformConfig}
              backupCollections={{
                companySettings: [companySettings],
                branches,
                principals,
                retailers,
                products,
                batches,
                schemes,
                stockMovements,
                purchaseOrders,
                salesOrders,
                invoices,
                creditNotes,
                payments,
                purchaseInvoices,
                debitNotes,
                supplierPayments,
                expenses,
                journalEntries: manualJournals,
                bankReconciliations,
                stockAdjustments,
                targets,
                visits,
                deliveries,
                claims,
                auditLogs
              }}
              onRedeemKey={handleRedeemLicenseKey}
              onRestoreBackup={restoreFromBackupData}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'erp' && (
            <ErpIntegrationPanel
              user={user}
              companySettings={companySettings}
              invoices={invoices}
              creditNotes={creditNotes}
              payments={payments}
              retailers={retailers}
              products={products}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {(activeTab === 'sfa' || activeTab === 'delivery') && (
            <SfaDeliveryPanel
              mode={activeTab}
              user={user}
              retailers={retailers}
              products={products}
              visits={visits}
              setVisits={setVisits}
              targets={targets}
              onSaveTarget={handleSaveTarget}
              teamMembers={teamMembers}
              invoices={invoices}
              deliveries={deliveries}
              setDeliveries={setDeliveries}
              onSyncVisit={(v) => syncDoc('visits', v)}
              onSyncDelivery={(d) => syncDoc('deliveries', d)}
              onDeliveryCashCollected={handleDeliveryCashCollected}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'procurement' && (
            <ProcurementPanel
              user={user}
              lang={lang}
              principals={principals}
              products={products}
              purchaseOrders={purchaseOrders}
              onOpenCreatePO={() => setCrudModal('po')}
              onConfirmGrn={handleConfirmGrn}
            />
          )}

          {activeTab === 'accounting' && (
            <AccountingPanel
              user={user}
              principals={principals}
              retailers={retailers}
              products={products}
              invoices={invoices}
              creditNotes={creditNotes}
              payments={payments}
              purchaseInvoices={purchaseInvoices}
              debitNotes={debitNotes}
              supplierPayments={supplierPayments}
              expenses={expenses}
              manualJournals={manualJournals}
              bankReconciliations={bankReconciliations}
              onAddManualJournal={handleAddManualJournal}
              onToggleBankCleared={handleToggleBankCleared}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'cashbook' && (
            <CashbookPnlPanel
              user={user}
              companySettings={companySettings}
              retailers={retailers}
              products={products}
              invoices={invoices}
              creditNotes={creditNotes}
              payments={payments}
              supplierPayments={supplierPayments}
              expenses={expenses}
              onRecordExpense={handleRecordExpense}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'stockAudit' && (
            <StockAuditPanel
              user={user}
              branches={branches}
              products={products}
              batches={batches}
              stockAdjustments={stockAdjustments}
              onSubmitAdjustmentRequest={handleSubmitStockAdjustmentRequest}
              onReviewAdjustmentRequest={handleReviewStockAdjustmentRequest}
              onApplyAuditAdjustments={handleApplyAuditAdjustments}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'ledger' && (
            <PartyLedgerPanel
              user={user}
              lang={lang}
              companySettings={companySettings}
              retailers={retailers}
              invoices={invoices}
              payments={payments}
              creditNotes={creditNotes}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'collections' && (
            <CollectionsPanel
              user={user}
              lang={lang}
              companySettings={companySettings}
              retailers={retailers}
              payments={payments}
              ageing={ageing}
              payRetailerId={payRetailerId}
              setPayRetailerId={setPayRetailerId}
              payAmount={payAmount}
              setPayAmount={setPayAmount}
              payMode={payMode}
              setPayMode={setPayMode}
              payRef={payRef}
              setPayRef={setPayRef}
              onRecordPayment={handleRecordPayment}
              onReconcilePendingReceipt={handleReconcilePendingReceipt}
              onReversePayment={handleReversePayment}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryPanel
              user={user}
              lang={lang}
              branches={branches}
              products={products}
              batches={batches}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              onOpenScanner={() => setShowScanner(true)}
              onOpenAddSku={() => { setEditingProduct(null); setCrudModal('product'); }}
              onOpenBulkImportBatches={() => setBulkImportKind('batches')}
              onStockAdjustment={handleStockAdjustment}
            />
          )}

          {activeTab === 'masters' && (
            <MastersPanel
              user={user}
              lang={lang}
              branches={branches}
              retailers={retailers}
              principals={principals}
              products={products}
              onOpenBulkImport={(kind) => setBulkImportKind(kind)}
              onAddBranch={() => { setEditingBranch(null); setCrudModal('branch'); }}
              onEditBranch={(b) => { setEditingBranch(b); setCrudModal('branch'); }}
              onAddRetailer={() => { setEditingRetailer(null); setCrudModal('retailer'); }}
              onEditRetailer={(r) => { setEditingRetailer(r); setCrudModal('retailer'); }}
              onAddPrincipal={() => { setEditingPrincipal(null); setCrudModal('principal'); }}
              onEditPrincipal={(pr) => { setEditingPrincipal(pr); setCrudModal('principal'); }}
              onAddProduct={() => { setEditingProduct(null); setCrudModal('product'); }}
              onEditProduct={(p) => { setEditingProduct(p); setCrudModal('product'); }}
            />
          )}

          {activeTab === 'help' && (
            <HelpCenterPanel
              initialArticleId={activeHelpId}
              isSuperAdmin={isSuperAdmin}
              allowedTabs={allowedTabsSet}
              mySupportTickets={mySupportTickets}
              onSubmitSupportTicket={handleCustomerRaiseSupportTicket}
              onGoToTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'audit' && (
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">Append-Only Audit Trail ({auditLogs.length})</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">{t(lang, 'auditHonestyBanner')}</p>
                </div>
                {liveCloud && auditLogs.length >= recordLimit && (
                  <button
                    onClick={loadMoreRecords}
                    className="rounded-lg bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Load More (+250)
                  </button>
                )}
              </div>
              {!hasPermission(user, 'view_audit_logs') ? (
                <p className="text-sm text-rose-600">Access Denied: Only Distributor Owners &amp; Accountants can view audit logs.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                    <div className="flex justify-between">
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
                        {log.action}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500">
                          {log.verificationSource === 'SERVER_VERIFIED' ? 'Server Verified' : 'Client Session + Server Time'}
                        </span>
                      </span>
                      <span className="text-xs text-slate-400">{new Date(log.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="text-slate-600">{log.summary}</p>
                  </div>
                ))
              )}
            </div>
          )}
          </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-slate-200 bg-white py-2 md:hidden print:hidden">
        {([
          ['dashboard', 'Home', LayoutDashboard],
          ['orders', 'Orders', ClipboardCheck],
          ['billing', 'GST Bill', FileText],
          ['sfa', 'SFA', MapPin],
          ['delivery', 'POD', Truck],
          ['principal', 'Principal', Building],
          ['inventory', 'Stock', Package]
        ] as const).filter(([id]) => allowedTabsSet.has(id)).slice(0, 5).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`flex flex-col items-center gap-1 px-2 py-1 text-xs ${
              activeTab === id ? 'font-semibold text-indigo-600' : 'text-slate-500'
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>

      {/* Global Search & Go-To Command Palette (Keyboard ↑/↓/Enter on ALL screens) */}
      <GlobalSearchModal
        isOpen={showGlobalSearch}
        onClose={() => setShowGlobalSearch(false)}
        data={{
          retailers,
          products,
          invoices,
          purchaseOrders
        }}
        allowedTabs={allowedTabsSet}
        onNavigate={(tab, helpId) => {
          setActiveTab(tab);
          if (helpId) setActiveHelpId(helpId);
        }}
      />

      {/* Master CRUD Modal */}
      {crudModal && (
        <MasterCrudModals
          type={crudModal}
          editingRetailer={editingRetailer}
          editingProduct={editingProduct}
          editingBranch={editingBranch}
          editingPrincipal={editingPrincipal}
          principals={principals}
          branches={branches}
          products={products}
          onClose={() => {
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
        />
      )}

      {bulkImportKind && (
        <BulkImportModal
          initialKind={bulkImportKind}
          principals={principals}
          branches={branches}
          products={products}
          onClose={() => setBulkImportKind(null)}
          onImportRetailers={handleBulkImportRetailers}
          onImportProducts={handleBulkImportProducts}
          onImportBatches={handleBulkImportBatches}
        />
      )}

      <SmartAlertsModal
        isOpen={showAlerts}
        alerts={operationalAlerts}
        onClose={() => setShowAlerts(false)}
        onJumpToTab={(tab) => setActiveTab(tab)}
      />

      {showLogoutGuard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setShowLogoutGuard(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-rose-700">{t(lang, 'logoutPendingTitle')}</h3>
            <p className="text-slate-600">
              {t(lang, 'logoutPendingDesc')} (<strong>{pendingSyncs.length}</strong> record(s) queued locally).
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void retryPendingSyncs().then((count) => {
                    if (count > 0) setStatusBanner(`Synced ${count} pending record(s) cleanly.`);
                    setShowLogoutGuard(false);
                  });
                }}
                className="flex-1 rounded-xl bg-indigo-600 px-3.5 py-2.5 font-semibold text-white hover:bg-indigo-700"
              >
                {t(lang, 'syncNowBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutGuard(false);
                  void logout();
                }}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 font-semibold text-rose-700 hover:bg-rose-100"
              >
                {t(lang, 'logoutAnywayBtn')}
              </button>
              <button
                type="button"
                onClick={() => setShowLogoutGuard(false)}
                className="rounded-xl bg-slate-100 px-3.5 py-2.5 font-semibold text-slate-700"
              >
                {t(lang, 'cancelBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showScanner && (
        <BarcodeScannerModal
          onDetected={(code) => setSearchQuery(code)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
