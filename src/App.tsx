import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Building2, Package, ShieldCheck, LogOut,
  ScanBarcode, AlertTriangle, Plus, ArrowRightLeft,
  FileText, ShoppingCart, IndianRupee, CheckCircle2, MapPin, Truck,
  Building, BarChart3, Database, Crown, Search, HelpCircle,
  Menu, X, Phone, MessageCircle, Edit3, Cloud, HardDrive,
  Users, Settings, PanelLeftClose, PanelLeftOpen, UserCircle2, RefreshCw, Sparkles, Percent, BookText, Upload, ClipboardCheck, Wallet, Landmark, Bell, Scale, ShieldAlert, Megaphone, BookOpen, WifiOff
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
  StockAdjustmentRequest,
  StockMovement,
  SupplierPayment,
  TenantInvite,
  TenantOrganisation,
  TradeScheme,
  UserProfile,
  UserRole
} from './types/domain';
import { DEMO_DISTRIBUTOR_SNAPSHOTS } from './data/demoData';
import { formatINR, getIndianFinancialYear, normalizeIndianPhoneForLinks } from './lib/indianFormat';
import { getNearExpiryBatches, getReorderSuggestions } from './lib/fefoEngine';
import { applyPaymentToInvoices, calculateAgeingBuckets } from './lib/orderToCashEngine';
import {
  allocateNextInvoiceNumber,
  createLicenseKeyInFirestore,
  createSaasBillingInvoiceInFirestore,
  createTenantInviteInFirestore,
  redeemLicenseKeyInFirestore,
  revokeLicenseKeyInFirestore,
  revokeTenantInviteInFirestore,
  savePlatformConfigInFirestore,
  updateTeamMemberInFirestore,
  updateTenantOrganisationInFirestore
} from './lib/storageService';
import { canAccessTab, hasPermission, ROLE_HOME_TAB, ROLE_LABELS, TAB_FEATURE_REQUIREMENT } from './lib/rbac';
import { t } from './lib/i18n';
import { AppTabId } from './lib/helpIndex';
import { useTenantData } from './hooks/useTenantData';
import { useConcurrentScreens } from './hooks/useConcurrentScreens';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { LoginScreen } from './components/LoginScreen';
import { SfaDeliveryPanel } from './components/SfaDeliveryPanel';
import { PrincipalBiPanel } from './components/PrincipalBiPanel';
import { ErpIntegrationPanel } from './components/ErpIntegrationPanel';
import { SaasSuperAdminPanel } from './components/SaasSuperAdminPanel';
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
import { VisualChartsWidget } from './components/VisualChartsWidget';
import { computeGstr3bSummary, createPurchaseInvoiceFromPO } from './lib/phase11Engine';
import { buildOperationalAlerts } from './lib/phase12Engine';
import { CashbookPnlPanel } from './components/CashbookPnlPanel';
import { StockAuditPanel } from './components/StockAuditPanel';
import { SmartAlertsModal } from './components/SmartAlertsModal';
import { OwnerConsolePanel } from './components/OwnerConsolePanel';
import { SubscriptionLicenseWidget } from './components/SubscriptionLicenseWidget';
import { AccountingPanel } from './components/AccountingPanel';
import { NumericInput } from './components/NumericInput';
import {
  computeExtendedExpiry,
  evaluateTenantAccess,
  getEffectivePlans,
  hasEffectiveFeature,
  validateLicenseKey
} from './lib/ownerConsoleEngine';
import { buildWhatsAppPaymentReminderUrl } from './lib/enterpriseOpsEngine';

interface SidebarGroup {
  title: string;
  items: Array<[AppTabId, string, React.ComponentType<{ className?: string }>]>;
}

export default function App() {
  const { user, loading, demoMode, isSuperAdmin, companyName, switchDemoRole, logout } = useAuth();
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
    targets,
    visits, setVisits,
    deliveries, setDeliveries,
    claims, setClaims,
    principalAuthRequests, setPrincipalAuthRequests,
    auditLogs, setAuditLogs,
    organisations, setOrganisations,
    currentTenantOrg, setCurrentTenantOrg,
    licenseKeys, setLicenseKeys,
    saasBillingInvoices, setSaasBillingInvoices,
    platformConfig, setPlatformConfig,
    teamMembers, setTeamMembers,
    invites, setInvites,
    companySettings, setCompanySettings,
    isOnline,
    syncStatus,
    syncError,
    setSyncError,
    pendingSyncs,
    retryPendingSyncs,
    loadSampleStarterData,
    restoreFromBackupData,
    liveCloud,
    commitAtomic,
    syncAudit,
    syncDoc,
    syncMany
  } = useTenantData(user, demoMode, companyName, isSuperAdmin);

  const activeScreensCount = useConcurrentScreens(user?.tenantId);
  const [activeTab, setActiveTab] = useState<AppTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [lang, setLang] = useState<AppLanguage>('en');
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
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
      createdAt: new Date().toISOString()
    };
    setAuditLogs((prev) => [entry, ...prev]);
    syncAudit(entry);
  };

  const nearExpiry = getNearExpiryBatches(batches, 60);
  const reorderList = getReorderSuggestions(products, batches);
  const ageing = calculateAgeingBuckets(invoices);
  const gstr3b = computeGstr3bSummary(invoices, creditNotes, purchaseInvoices, debitNotes);
  const totalBilled = invoices.reduce((s, i) => s + i.grandTotal, 0);
  const totalCollected = payments.reduce((s, p) => s + p.amount, 0);
  const operationalAlerts = buildOperationalAlerts({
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
  const currentMonthInvoicesCount = invoices.filter((i) => i.invoiceDate.startsWith(currentMonthPrefix)).length;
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

  // Handlers
  const handleAllocateInvoiceNumber = async () => {
    return allocateNextInvoiceNumber(
      user.tenantId,
      companySettings.invoicePrefix,
      invoices.length + 1,
      liveCloud
    );
  };

  const handleCreateInvoice = (
    newInv: GSTInvoice,
    updatedBatches: InventoryBatch[],
    retailerId: string
  ) => {
    if (!tenantAccess.canCreateInvoice && !isSuperAdmin) {
      setStatusBanner(
        `Monthly GST Invoice quota reached (${liveTenantUsage.monthlyInvoices}/${tenantAccess.limits.maxMonthlyInvoices}). Redeem a License Key under Company & GST to upgrade.`
      );
      return;
    }
    setBatches(updatedBatches);
    setInvoices((prev) => [newInv, ...prev]);
    const nextRetailers = retailers.map((r) =>
      r.id === retailerId ? { ...r, outstandingBalance: r.outstandingBalance + newInv.grandTotal } : r
    );
    setRetailers(nextRetailers);
    const updatedRet = nextRetailers.find((r) => r.id === retailerId);
    commitAtomic([
      { collectionName: 'invoices', docId: newInv.id, record: newInv as unknown as Record<string, unknown> },
      ...updatedBatches.map((b) => ({
        collectionName: 'inventory_batches',
        docId: b.id,
        record: b as unknown as Record<string, unknown>
      })),
      ...(updatedRet ? [{ collectionName: 'retailers', docId: updatedRet.id, record: updatedRet as unknown as Record<string, unknown> }] : [])
    ]);
    pushAudit(
      'GST_INVOICE_CREATED',
      'invoice',
      newInv.id,
      `Generated ${newInv.invoiceNumber} (${newInv.lines.length} SKU) for ${newInv.retailerName} — ${formatINR(newInv.grandTotal)}`
    );
  };

  const handleCreateCreditNote = (note: CreditNote, originalInvoice: GSTInvoice) => {
    setCreditNotes((prev) => [note, ...prev]);
    const nextBalance = Math.max(0, Number((originalInvoice.balanceDue - note.totalCredit).toFixed(2)));
    const updatedInv: GSTInvoice = {
      ...originalInvoice,
      balanceDue: nextBalance,
      amountPaid: Number((originalInvoice.grandTotal - nextBalance).toFixed(2)),
      status: nextBalance <= 0 ? 'PAID' : 'PARTIAL'
    };
    setInvoices((prev) => prev.map((i) => (i.id === updatedInv.id ? updatedInv : i)));
    const nextRetailers = retailers.map((r) =>
      r.id === originalInvoice.retailerId
        ? { ...r, outstandingBalance: Math.max(0, Number((r.outstandingBalance - note.totalCredit).toFixed(2))) }
        : r
    );
    setRetailers(nextRetailers);
    const updatedRet = nextRetailers.find((r) => r.id === originalInvoice.retailerId);
    commitAtomic([
      { collectionName: 'credit_notes', docId: note.id, record: note as unknown as Record<string, unknown> },
      { collectionName: 'invoices', docId: updatedInv.id, record: updatedInv as unknown as Record<string, unknown> },
      ...(updatedRet ? [{ collectionName: 'retailers', docId: updatedRet.id, record: updatedRet as unknown as Record<string, unknown> }] : [])
    ]);
    pushAudit(
      'GST_CREDIT_NOTE_ISSUED',
      'credit_note',
      note.id,
      `Issued ${note.creditNoteNumber} (${formatINR(note.totalCredit)}, ${note.reason}) against ${originalInvoice.invoiceNumber}`
    );
  };

  const handleReceiveGRN = (po: PurchaseOrder) => {
    if (po.status === 'RECEIVED') return;
    const newBatches: InventoryBatch[] = po.lines.map((line, idx) => {
      const sku = products.find((p) => p.id === line.skuId) ?? products[0];
      return {
        id: `bat-grn-${Date.now()}-${idx}`,
        skuId: line.skuId,
        warehouseId: po.warehouseId,
        batchNumber: `GRN${String(Date.now()).slice(-5)}`,
        mfgDate: new Date().toISOString().slice(0, 10),
        expiryDate: '2027-12-31',
        qtyAvailable: line.qtyOrdered,
        mrp: sku?.mrp ?? line.purchasePrice * 1.25,
        purchasePrice: line.purchasePrice,
        sellingPrice: sku?.sellingPrice ?? line.purchasePrice * 1.15
      };
    });

    const updatedPo: PurchaseOrder = { ...po, status: 'RECEIVED' };
    setBatches((prev) => [...newBatches, ...prev]);
    setPurchaseOrders((prev) => prev.map((p) => (p.id === po.id ? updatedPo : p)));
    const principal = principals.find((p) => p.id === po.principalId);
    const newBill = createPurchaseInvoiceFromPO(po, principal, companySettings.stateCode || sellerBranch.stateCode);
    setPurchaseInvoices((prev) => [newBill, ...prev]);
    commitAtomic([
      { collectionName: 'purchase_orders', docId: updatedPo.id, record: updatedPo as unknown as Record<string, unknown> },
      { collectionName: 'purchase_invoices', docId: newBill.id, record: newBill as unknown as Record<string, unknown> },
      ...newBatches.map((b) => ({
        collectionName: 'inventory_batches',
        docId: b.id,
        record: b as unknown as Record<string, unknown>
      }))
    ]);
    pushAudit('GRN_RECEIVED', 'purchase_order', po.id, `Received GRN for ${po.poNumber} & recorded Supplier Bill ${newBill.supplierInvoiceNo} (ITC: ${formatINR(newBill.cgstAmount + newBill.sgstAmount + newBill.igstAmount)})`);
    setStatusBanner(`GRN received for ${po.poNumber}. Stock batches & Supplier ITC Bill ${newBill.supplierInvoiceNo} recorded.`);
  };

  const handleRecordPayment = () => {
    if (payAmount <= 0 || !payRetailerId) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const duplicate = payments.find(
      (p) =>
        p.retailerId === payRetailerId &&
        p.amount === payAmount &&
        p.referenceNo.trim().toUpperCase() === payRef.trim().toUpperCase() &&
        p.date === todayIso
    );
    if (duplicate) {
      setStatusBanner(`Duplicate payment blocked: Receipt ${duplicate.receiptNumber} already recorded today with reference ${payRef}.`);
      return;
    }
    const { updatedInvoices } = applyPaymentToInvoices(invoices, payRetailerId, payAmount);
    setInvoices(updatedInvoices);
    const nextRetailers = retailers.map((r) =>
      r.id === payRetailerId ? { ...r, outstandingBalance: Math.max(0, r.outstandingBalance - payAmount) } : r
    );
    setRetailers(nextRetailers);
    const receipt: PaymentReceipt = {
      id: `rcpt-${Date.now()}`,
      receiptNumber: `RCPT/26-27/${String(payments.length + 1).padStart(3, '0')}`,
      retailerId: payRetailerId,
      amount: payAmount,
      mode: payMode,
      referenceNo: payRef,
      date: new Date().toISOString().slice(0, 10),
      collectedBy: user.displayName
    };
    setPayments((prev) => [receipt, ...prev]);
    const updatedRet = nextRetailers.find((r) => r.id === payRetailerId);
    commitAtomic([
      { collectionName: 'payments', docId: receipt.id, record: receipt as unknown as Record<string, unknown> },
      ...updatedInvoices
        .filter((i) => i.retailerId === payRetailerId)
        .map((i) => ({
          collectionName: 'invoices',
          docId: i.id,
          record: i as unknown as Record<string, unknown>
        })),
      ...(updatedRet ? [{ collectionName: 'retailers', docId: updatedRet.id, record: updatedRet as unknown as Record<string, unknown> }] : [])
    ]);
    pushAudit('PAYMENT_COLLECTED', 'payment', receipt.id, `Collected ${formatINR(payAmount)} via ${payMode} (${payRef})`);
    setStatusBanner(`Payment ${receipt.receiptNumber} of ${formatINR(payAmount)} reconciled against oldest open invoices.`);
  };

  const handleStockAdjustment = (batchId: string, delta: number, reason: string) => {
    let updatedBatch: InventoryBatch | null = null;
    setBatches((prev) =>
      prev.map((b) => {
        if (b.id !== batchId) return b;
        updatedBatch = { ...b, qtyAvailable: Math.max(0, b.qtyAvailable + delta) };
        return updatedBatch;
      })
    );
    if (updatedBatch) syncDoc('inventory_batches', updatedBatch);
    pushAudit(delta >= 0 ? 'STOCK_IN' : 'STOCK_ADJUST_OUT', 'inventory_batch', batchId, `${reason} (${delta > 0 ? '+' : ''}${delta} units)`);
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
    syncDoc('products', p);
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
    invoicedOrder: SalesOrder,
    newInv: GSTInvoice,
    updatedBatches: InventoryBatch[],
    retailerId: string
  ) => {
    setSalesOrders((prev) => prev.map((o) => (o.id === invoicedOrder.id ? invoicedOrder : o)));
    syncDoc('sales_orders', invoicedOrder);
    handleCreateInvoice(newInv, updatedBatches, retailerId);
  };

  const handleCreateDebitNote = (dn: DebitNote, updatedBill: PurchaseInvoice) => {
    setDebitNotes((prev) => [dn, ...prev]);
    setPurchaseInvoices((prev) => prev.map((b) => (b.id === updatedBill.id ? updatedBill : b)));
    syncDoc('debit_notes', dn);
    syncDoc('purchase_invoices', updatedBill);
    pushAudit('GST_DEBIT_NOTE_ISSUED', 'debit_note', dn.id, `Issued ${dn.debitNoteNumber} (${formatINR(dn.totalDebit)}, ${dn.reason}) to ${dn.principalName}`);
  };

  const handleRecordSupplierPayment = (payment: SupplierPayment, updatedBills: PurchaseInvoice[]) => {
    setSupplierPayments((prev) => [payment, ...prev]);
    setPurchaseInvoices(updatedBills);
    syncDoc('supplier_payments', payment);
    syncMany('purchase_invoices', updatedBills.filter((b) => b.principalId === payment.principalId));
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
    setInvoices((prev) => prev.map((i) => (i.id === inv.id ? cancelled : i)));
    const nextRetailers = retailers.map((r) =>
      r.id === inv.retailerId
        ? { ...r, outstandingBalance: Math.max(0, Number((r.outstandingBalance - inv.grandTotal).toFixed(2))) }
        : r
    );
    setRetailers(nextRetailers);
    const updatedRet = nextRetailers.find((r) => r.id === inv.retailerId);
    commitAtomic([
      { collectionName: 'invoices', docId: cancelled.id, record: cancelled as unknown as Record<string, unknown> },
      ...(updatedRet ? [{ collectionName: 'retailers', docId: updatedRet.id, record: updatedRet as unknown as Record<string, unknown> }] : [])
    ]);
    pushAudit(
      'GST_INVOICE_CANCELLED',
      'invoice',
      inv.id,
      `Cancelled unpaid invoice ${inv.invoiceNumber} (${formatINR(inv.grandTotal)}). Reason: ${reason}`,
      `status=${inv.status},due=${inv.balanceDue}`,
      `status=CANCELLED,due=0`
    );
    setStatusBanner(`Invoice ${inv.invoiceNumber} cancelled and retailer balance adjusted.`);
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
    pushAudit('BULK_IMPORT_PRODUCTS', 'product', 'csv-import', `Bulk imported ${items.length} product SKU(s) via CSV`);
    setStatusBanner(`Imported ${items.length} product SKU(s) from CSV and synced.`);
  };

  const handleBulkImportBatches = (items: InventoryBatch[]) => {
    setBatches((prev) => [...items, ...prev]);
    syncMany('inventory_batches', items);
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
    pushAudit('COMPANY_SETTINGS_UPDATED', 'settings', 'company', `Updated Company Profile (${next.legalName}, State ${next.stateCode})`);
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
    pushAudit('STAFF_INVITE_CREATED', 'tenant_invite', invite.code, `Generated invite ${invite.code} for role ${invite.role}`);
  };

  const handleRevokeInvite = async (code: string) => {
    setInvites((prev) => prev.map((i) => (i.code === code ? { ...i, active: false } : i)));
    if (liveCloud) {
      const res = await revokeTenantInviteInFirestore(code);
      if (!res.ok) {
        setSyncError(`Failed to revoke invite code: ${res.error || 'Permission denied'}`);
      }
    }
    pushAudit('STAFF_INVITE_REVOKED', 'tenant_invite', code, `Revoked staff invite ${code}`);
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
              <p className="truncate text-[10px] text-slate-500">{getIndianFinancialYear()} • v14.0</p>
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
          {sidebarGroups.map((group) => (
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
              <span className="truncate">Search / Go-To...</span>
            </span>
            <span className="hidden rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-500 sm:inline">
              Alt+G
            </span>
          </button>

          {/* Smart Operational Alerts Bell + Offline Status */}
          <div className="flex items-center gap-1.5">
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

                {/* Role Switcher STRICTLY hidden in real Firebase accounts (Demo Mode only) */}
                {demoMode && (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">Demo Role Preview</label>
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
                )}

                <div className="space-y-1.5">
                  <span className="block font-medium text-slate-600">Language</span>
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-0.5">
                    {([
                      ['en', 'EN'],
                      ['hi', 'हिन्दी'],
                      ['kn', 'ಕನ್ನಡ'],
                      ['ta', 'தமிழ்']
                    ] as const).map(([code, label]) => (
                      <button
                        key={code}
                        onClick={() => setLang(code)}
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
                    <LogOut className="h-4 w-4" /> Sign Out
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
                {sidebarGroups.map((group) => (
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
              demoMode={demoMode}
              organisations={organisations}
              licenseKeys={licenseKeys}
              saasBillingInvoices={saasBillingInvoices}
              platformConfig={platformConfig}
              onUpdateTenant={handleOwnerUpdateTenant}
              onCreateLicenseKey={handleOwnerCreateLicenseKey}
              onRevokeLicenseKey={handleOwnerRevokeLicenseKey}
              onRecordSaasBilling={handleOwnerRecordSaasBilling}
              onSavePlatformConfig={handleOwnerSavePlatformConfig}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Clean New-Account Onboarding Banner (Only shown when real account has empty masters) */}
              {!demoMode && retailers.length === 0 && products.length === 0 && (
                <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center gap-2 text-indigo-800 font-bold text-sm">
                    <Sparkles className="h-5 w-5 text-indigo-600" />
                    Welcome to Your Clean Production Workspace!
                  </div>
                  <p className="text-xs text-slate-600">
                    No fake demo records were mixed into your books. Configure your <strong>Company &amp; GST Settings</strong>, add your real Retailers &amp; SKUs in <strong>Masters</strong>, or load optional starter sample data to test drive.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setActiveTab('settings')}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      1. Set Company GSTIN &amp; UPI
                    </button>
                    <button
                      onClick={() => setActiveTab('masters')}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      2. Add Retailers &amp; Products
                    </button>
                    <button
                      onClick={() =>
                        void loadSampleStarterData().then(() =>
                          setStatusBanner('Loaded optional sample starter data into your workspace.')
                        )
                      }
                      className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      Load Sample Starter Data
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <p className="text-xs text-slate-500">Total Receivables</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(ageing.totalOutstanding)}</p>
                </div>
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <p className="text-xs text-slate-500">GST Invoices / CNs</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{invoices.length} / {creditNotes.length}</p>
                </div>
                <div className="rounded-2xl bg-amber-50 p-4 shadow-sm">
                  <p className="text-xs text-amber-700">Near-Expiry (60d)</p>
                  <p className="mt-1 text-xl font-bold text-amber-800">{nearExpiry.length}</p>
                </div>
                <div className="rounded-2xl bg-rose-50 p-4 shadow-sm">
                  <p className="text-xs text-rose-700">Reorder Alerts</p>
                  <p className="mt-1 text-xl font-bold text-rose-800">{reorderList.length}</p>
                </div>
              </div>

              <VisualChartsWidget
                ageing={ageing}
                gstr3b={gstr3b}
                totalBilled={totalBilled}
                totalCollected={totalCollected}
              />

              {reorderList.length > 0 && (
                <div className="rounded-2xl border border-rose-200 bg-white p-5">
                  <h2 className="mb-3 flex items-center gap-2 font-semibold text-rose-700">
                    <AlertTriangle className="h-4 w-4" /> Automated Replenishment Suggestions
                  </h2>
                  <div className="space-y-2">
                    {reorderList.map((r) => (
                      <div key={r.sku.id} className="flex items-center justify-between rounded-xl bg-rose-50/60 px-4 py-3 text-sm">
                        <div>
                          <p className="font-medium text-slate-900">{r.sku.name}</p>
                          <p className="text-xs text-slate-500">Current Stock: {r.currentStock} • Reorder Level: {r.reorderLevel}</p>
                        </div>
                        <button
                          onClick={() => setCrudModal('po')}
                          className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Order +{r.suggestedOrderQty} {r.sku.uom}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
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
              onSaveOrder={handleSaveSalesOrder}
              onAllocateInvoiceNumber={handleAllocateInvoiceNumber}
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
              companySettings={companySettings}
              sellerBranch={sellerBranch}
              retailers={retailers}
              products={products}
              batches={batches}
              schemes={schemes}
              invoices={invoices}
              creditNotes={creditNotes}
              onAllocateInvoiceNumber={handleAllocateInvoiceNumber}
              onCreateInvoice={handleCreateInvoice}
              onCreateCreditNote={handleCreateCreditNote}
              onCancelInvoice={handleCancelInvoice}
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
              snapshots={DEMO_DISTRIBUTOR_SNAPSHOTS}
              claims={claims}
              setClaims={setClaims}
              authRequests={principalAuthRequests}
              onSubmitAuthRequest={handleSubmitPrincipalAuthRequest}
              onReviewAuthRequest={handleReviewPrincipalAuthRequest}
              onSyncClaim={(c) => syncDoc('principal_claims', c)}
              products={products}
              batches={batches}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'saas' && (
            <SaasSuperAdminPanel
              user={user}
              organisations={organisations}
              setOrganisations={setOrganisations}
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
              invoices={invoices}
              deliveries={deliveries}
              setDeliveries={setDeliveries}
              onSyncVisit={(v) => syncDoc('visits', v)}
              onSyncDelivery={(d) => syncDoc('deliveries', d)}
              onAudit={pushAudit}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'procurement' && (
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold text-slate-900">Purchase Orders &amp; Goods Receipt (GRN)</h2>
                {hasPermission(user, 'manage_purchases') && (
                  <button
                    onClick={() => setCrudModal('po')}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" /> Create Purchase Order
                  </button>
                )}
              </div>
              {purchaseOrders.length === 0 ? (
                <p className="text-xs text-slate-500">No purchase orders created yet.</p>
              ) : (
                purchaseOrders.map((po) => {
                  const principal = principals.find((p) => p.id === po.principalId);
                  return (
                    <div key={po.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4">
                      <div>
                        <p className="font-semibold text-slate-900">{po.poNumber} — {principal?.name ?? po.principalId}</p>
                        <p className="text-xs text-slate-500">Date: {po.orderDate} • Total: {formatINR(po.totalAmount)} • Status: <strong>{po.status}</strong></p>
                      </div>
                      {po.status !== 'RECEIVED' && hasPermission(user, 'manage_purchases') ? (
                        <button
                          onClick={() => handleReceiveGRN(po)}
                          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Receive GRN into Stock
                        </button>
                      ) : (
                        <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Stock Received</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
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
              companySettings={companySettings}
              retailers={retailers}
              invoices={invoices}
              payments={payments}
              creditNotes={creditNotes}
              onNotify={(msg) => setStatusBanner(msg)}
            />
          )}

          {activeTab === 'collections' && (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
                <h2 className="font-semibold text-slate-900">Record Retailer Collection</h2>
                <select
                  value={payRetailerId}
                  onChange={(e) => setPayRetailerId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  {retailers.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} (Due: {formatINR(r.outstandingBalance)})</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <NumericInput
                    min={1}
                    allowDecimal
                    value={payAmount}
                    onChange={setPayAmount}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold"
                    placeholder="Amount (INR)"
                  />
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="BANK_TRANSFER">Bank (NEFT/IMPS)</option>
                    <option value="CHEQUE">Cheque</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  placeholder="UTR / UPI Ref / Cheque No"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    onClick={handleRecordPayment}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Record &amp; Reconcile Payment
                  </button>
                  {(() => {
                    const targetRet = retailers.find((r) => r.id === payRetailerId);
                    if (!targetRet) return null;
                    return (
                      <a
                        href={buildWhatsAppPaymentReminderUrl(
                          targetRet.phone,
                          targetRet.name,
                          targetRet.outstandingBalance,
                          companySettings
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-4 w-4" /> WhatsApp Reminder
                      </a>
                    );
                  })()}
                </div>
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
                <h2 className="font-semibold text-slate-900">Receivables Ageing Report</h2>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-50 p-3"><p className="text-slate-500">0–30 Days</p><p className="mt-1 text-base font-bold">{formatINR(ageing.bucket0to30)}</p></div>
                  <div className="rounded-xl bg-amber-50 p-3"><p className="text-amber-700">31–60 Days</p><p className="mt-1 text-base font-bold text-amber-800">{formatINR(ageing.bucket31to60)}</p></div>
                  <div className="rounded-xl bg-orange-50 p-3"><p className="text-orange-700">61–90 Days</p><p className="mt-1 text-base font-bold text-orange-800">{formatINR(ageing.bucket61to90)}</p></div>
                  <div className="rounded-xl bg-rose-50 p-3"><p className="text-rose-700">90+ Days</p><p className="mt-1 text-base font-bold text-rose-800">{formatINR(ageing.bucket90Plus)}</p></div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, HSN, or Barcode..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm"
                />
                <button
                  onClick={() => setShowScanner(true)}
                  className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white"
                >
                  <ScanBarcode className="h-4 w-4" /> Scan Barcode
                </button>
                {hasPermission(user, 'manage_products') && (
                  <button
                    onClick={() => { setEditingProduct(null); setCrudModal('product'); }}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" /> Add Product SKU
                  </button>
                )}
                {hasPermission(user, 'adjust_stock') && (
                  <button
                    onClick={() => setBulkImportKind('batches')}
                    className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Upload className="h-4 w-4" /> Bulk CSV Import
                  </button>
                )}
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                <h2 className="font-semibold text-slate-900">Batch &amp; Expiry Ledger (FEFO Ready)</h2>
                {batches.length === 0 ? (
                  <p className="text-xs text-slate-500">No inventory batches yet. Create a Purchase Order and receive a GRN to add tracked stock.</p>
                ) : (
                  batches
                    .filter((b) => {
                      const sku = products.find((p) => p.id === b.skuId);
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.toLowerCase();
                      return sku?.name.toLowerCase().includes(q) || sku?.barcode.includes(q) || b.batchNumber.toLowerCase().includes(q);
                    })
                    .map((b) => {
                      const sku = products.find((p) => p.id === b.skuId);
                      return (
                        <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                          <div>
                            <p className="font-medium text-slate-900">{sku?.name ?? b.skuId}</p>
                            <p className="text-xs text-slate-500">Batch: <span className="font-mono">{b.batchNumber}</span> • Exp: {b.expiryDate} • HSN: {sku?.hsnCode}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">{b.qtyAvailable} {sku?.uom}</span>
                            {hasPermission(user, 'adjust_stock') && (
                              <>
                                <button onClick={() => handleStockAdjustment(b.id, 10, 'Manual Receipt')} className="rounded-lg bg-indigo-50 p-2 text-indigo-700" title="Add +10"><Plus className="h-4 w-4" /></button>
                                <button onClick={() => handleStockAdjustment(b.id, -5, 'Damage Write-off')} className="rounded-lg bg-rose-50 p-2 text-rose-700" title="Deduct -5"><ArrowRightLeft className="h-4 w-4" /></button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          )}

          {activeTab === 'masters' && (
            <div className="space-y-6">
              {(hasPermission(user, 'manage_retailers') || hasPermission(user, 'manage_products')) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs">
                  <div>
                    <p className="font-bold text-indigo-900">Migrating from Tally or Excel?</p>
                    <p className="text-indigo-700">Bulk import Retailers, Product SKUs, or Opening FEFO Stock Batches using validated CSV templates.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setBulkImportKind('retailers')}
                      className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-700"
                    >
                      <Upload className="h-3.5 w-3.5" /> Bulk Import Retailers CSV
                    </button>
                    <button
                      onClick={() => setBulkImportKind('products')}
                      className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50"
                    >
                      <Upload className="h-3.5 w-3.5" /> Bulk Import SKUs CSV
                    </button>
                  </div>
                </div>
              )}
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-slate-900">Branches &amp; Warehouses ({branches.length})</h2>
                    {hasPermission(user, 'manage_branches') && (
                      <button
                        onClick={() => { setEditingBranch(null); setCrudModal('branch'); }}
                        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Branch
                      </button>
                    )}
                  </div>
                  {branches.map((b) => (
                    <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-sm">
                      <div>
                        <p className="font-medium">{b.name} ({b.code})</p>
                        <p className="text-xs text-slate-500">{b.city} • State {b.stateCode} {b.gstin ? `• ${b.gstin}` : ''}</p>
                      </div>
                      {hasPermission(user, 'manage_branches') && (
                        <button
                          onClick={() => { setEditingBranch(b); setCrudModal('branch'); }}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                          title="Edit Branch"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-slate-900">Retailers &amp; Credit ({retailers.length})</h2>
                    {hasPermission(user, 'manage_retailers') && (
                      <button
                        onClick={() => { setEditingRetailer(null); setCrudModal('retailer'); }}
                        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Retailer
                      </button>
                    )}
                  </div>
                  {retailers.length === 0 ? (
                    <p className="text-xs text-slate-500">No retailers added yet.</p>
                  ) : (
                    retailers.map((r) => {
                      const waPhone = normalizeIndianPhoneForLinks(r.phone);
                      return (
                        <div key={r.id} className="rounded-xl border border-slate-100 p-3 text-sm space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium text-slate-900">{r.name}</p>
                              <p className="text-xs text-slate-500">{r.territory} • {r.city} (State {r.stateCode}) • {r.phone}</p>
                              <p className="text-xs font-medium text-slate-700">
                                Due: {formatINR(r.outstandingBalance)} / Limit: {formatINR(r.creditLimit)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <a href={`tel:+${waPhone}`} className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200" title="Call Retailer">
                                <Phone className="h-3.5 w-3.5" />
                              </a>
                              <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100" title="WhatsApp Retailer">
                                <MessageCircle className="h-3.5 w-3.5" />
                              </a>
                              {hasPermission(user, 'manage_retailers') && (
                                <button onClick={() => { setEditingRetailer(r); setCrudModal('retailer'); }} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit Retailer">
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">Principal Companies &amp; Suppliers ({principals.length})</h2>
                  {hasPermission(user, 'manage_principals') && (
                    <button
                      onClick={() => { setEditingPrincipal(null); setCrudModal('principal'); }}
                      className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Principal
                    </button>
                  )}
                </div>
                {principals.length === 0 ? (
                  <p className="text-xs text-slate-500">No principal suppliers added yet.</p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {principals.map((pr) => (
                      <div key={pr.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{pr.name}</p>
                          <p className="text-slate-500">
                            GSTIN: <span className="font-mono">{pr.gstin}</span> • {pr.contactName} ({pr.phone}) • {pr.paymentTermsDays}d Terms
                          </p>
                        </div>
                        {hasPermission(user, 'manage_principals') && (
                          <button
                            onClick={() => { setEditingPrincipal(pr); setCrudModal('principal'); }}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                            title="Edit Principal"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900">Product SKU Master ({products.length})</h2>
                  {hasPermission(user, 'manage_products') && (
                    <button
                      onClick={() => { setEditingProduct(null); setCrudModal('product'); }}
                      className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add SKU
                    </button>
                  )}
                </div>
                {products.length === 0 ? (
                  <p className="text-xs text-slate-500">No product SKUs added yet.</p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {products.map((p) => (
                      <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{p.name}</p>
                          <p className="text-slate-500">
                            {p.skuCode} • HSN {p.hsnCode} • {p.gstRate}% GST • Sell: {formatINR(p.sellingPrice)}
                          </p>
                        </div>
                        {hasPermission(user, 'manage_products') && (
                          <button onClick={() => { setEditingProduct(p); setCrudModal('product'); }} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit SKU">
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'help' && (
            <HelpCenterPanel
              initialArticleId={activeHelpId}
              onGoToTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'audit' && (
            <div className="rounded-2xl bg-white p-5 shadow-sm space-y-2">
              <h2 className="font-semibold text-slate-900">Immutable Audit Trail ({auditLogs.length})</h2>
              {!hasPermission(user, 'view_audit_logs') ? (
                <p className="text-sm text-rose-600">Access Denied: Only Distributor Owners &amp; Accountants can view audit logs.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-800">{log.action}</span>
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

      {showScanner && (
        <BarcodeScannerModal
          onDetected={(code) => setSearchQuery(code)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
