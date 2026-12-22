export type UserRole =
  | 'distributor_owner'
  | 'owner_accountant'
  | 'sales_manager'
  | 'accountant'
  | 'warehouse_manager'
  | 'sales_rep'
  | 'delivery_exec'
  | 'retailer'
  | 'principal_admin'
  | 'retail_owner'
  | 'retail_manager'
  | 'retail_cashier'
  | 'retail_delivery_boy';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  tenantId: string;
  branchIds: string[];
  territoryIds: string[];
  assignedRetailerIds?: string[];
  retailerId?: string;
  active: boolean;
}

export interface BranchWarehouse {
  id: string;
  name: string;
  code: string;
  type: 'branch' | 'warehouse' | 'both' | 'shop';
  city: string;
  stateCode: string;
  gstin?: string;
  active: boolean;
}

export interface PrincipalCompany {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  contactName: string;
  phone: string;
  paymentTermsDays: number;
  active: boolean;
}

export type RetailerSegment = 'A_KEY' | 'B_REGULAR' | 'C_SMALL' | 'WHOLESALE';
export type RetailerOutletClass = 'A' | 'B' | 'C';
export type RetailerChannel =
  | 'KIRANA'
  | 'SUPERMARKET'
  | 'WHOLESALE'
  | 'CHEMIST'
  | 'HORECA'
  | 'GENERAL_STORE'
  | 'OTHER';

export interface Retailer {
  id: string;
  name: string;
  gstin?: string;
  phone: string;
  address: string;
  city: string;
  stateCode: string;
  territory: string;
  segment: RetailerSegment;
  creditLimit: number;
  outstandingBalance: number;
  active: boolean;
  version?: number;
  detailsPending?: boolean;
  customPrices?: Record<string, number>;
  defaultDiscountPercent?: number;
  // Phase 33: Field-force productivity retailer classification & recency
  outletClass?: RetailerOutletClass;
  channel?: RetailerChannel;
  lastVisitDate?: string;   // YYYY-MM-DD
  lastOrderDate?: string;   // YYYY-MM-DD
  assignedFosUid?: string;
  importSource?: 'MANUAL' | 'BULK_CSV';
  partyKind?: 'retailer' | 'consumer' | 'supplier';
}

export interface ProductSKU {
  id: string;
  skuCode: string;
  barcode: string;
  name: string;
  brand: string;
  category: string;
  principalId: string;
  hsnCode: string;
  gstRate: number; // 0, 5, 12, 18, 28
  cessRate: number;
  uom: 'PCS' | 'BOX' | 'CASE' | 'KG' | 'LTR';
  mrp: number;
  purchasePrice: number;
  sellingPrice: number;
  reorderLevel: number;
  active: boolean;
  version?: number;
  rackLocation?: string;
  purchaseUom?: 'PCS' | 'BOX' | 'CASE' | 'KG' | 'LTR';
  conversionFactor?: number;
  importSource?: 'MANUAL' | 'BULK_CSV';
  channels?: Array<'distribution' | 'retail'>;
  // Phase 52: RetailFlow POS catalogue extensions (shared core)
  localNicknames?: string[];
  isLooseItem?: boolean;
  looseUnit?: 'KG' | 'LTR';
  quickKeyFavorite?: boolean;
  quantitySlabs?: Array<{ minQty: number; discountPercent: number }>;
  tierPrices?: Partial<Record<RetailPriceTier, number>>;
}

export interface InventoryBatch {
  id: string;
  skuId: string;
  warehouseId: string;
  batchNumber: string;
  mfgDate: string;    // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  qtyAvailable: number;
  mrp: number;
  purchasePrice: number;
  sellingPrice: number;
  exceptionOverride?: RecordExceptionFlag;
  rackLocation?: string;
  importSource?: 'MANUAL' | 'BULK_CSV';
}

export type StockMovementType =
  | 'OPENING'
  | 'PURCHASE_IN'
  | 'SALES_OUT'
  | 'SALES_RETURN_IN'
  | 'PURCHASE_RETURN_OUT'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'DAMAGE'
  | 'EXPIRY_WRITE_OFF'
  | 'ADJUSTMENT';

export interface StockMovement {
  id: string;
  skuId: string;
  batchId: string;
  warehouseId: string;
  targetWarehouseId?: string;
  type: StockMovementType;
  quantityDelta: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  tenantId?: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  beforeSnapshot?: string;
  afterSnapshot?: string;
  verificationSource?: 'CLIENT_VERIFIED_SESSION' | 'SERVER_VERIFIED';
  createdAt: string;
}

// ===== PHASE 2: PROCUREMENT, SCHEMES, ORDER-TO-CASH, GST & COLLECTIONS =====

export type SchemeType = 'SLAB_DISCOUNT' | 'FREE_QTY';

export interface TradeScheme {
  id: string;
  name: string;
  skuId: string;
  type: SchemeType;
  minQty: number;
  discountPercent?: number; // For SLAB_DISCOUNT
  freeQty?: number;         // For FREE_QTY (e.g., Buy 10 Get 1 Free)
  active: boolean;
}

export interface PurchaseOrderLine {
  skuId: string;
  qtyOrdered: number;
  purchasePrice: number;
  gstRate: number;
}

export type PurchaseOrderStatus = 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'CANCELLED';

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  principalId: string;
  warehouseId: string;
  orderDate: string;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  totalAmount: number;
  exceptionOverride?: RecordExceptionFlag;
}

export interface GSTLineItem {
  skuId: string;
  skuName: string;
  hsnCode: string;
  qty: number;
  freeQty: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  taxableValue: number;
  gstRate: number;
  cessRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  lineTotal: number;
  soldUom?: 'PCS' | 'BOX' | 'CASE' | 'KG' | 'LTR';
  soldQtyInUom?: number;
}

export type SalesOrderStatus = 'DRAFT' | 'APPROVED' | 'INVOICED' | 'CANCELLED';

export interface SalesOrder {
  id: string;
  idempotencyId?: string;
  orderNumber: string;
  retailerId: string;
  retailerName?: string;
  warehouseId: string;
  orderDate: string;
  status: SalesOrderStatus;
  source?: 'B2B_PORTAL' | 'SFA_FIELD' | 'BACKOFFICE';
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  convertedInvoiceNumber?: string;
  notes?: string;
  lines: Array<{
    skuId: string;
    qty: number;
    unitPrice: number;
    discountPercent?: number;
  }>;
  estimatedTotal: number;
  exceptionOverride?: RecordExceptionFlag;
}

export interface GSTInvoice {
  id: string;
  invoiceNumber: string;
  salesOrderId: string;
  retailerId: string;
  retailerName: string;
  retailerGstin?: string;
  sellerName?: string;
  sellerGstin?: string;
  sellerStateCode: string;
  buyerStateCode: string;
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
  invoiceDate: string;
  dueDate: string;
  lines: GSTLineItem[];
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED';
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  exceptionOverride?: RecordExceptionFlag;
  documentType?: 'TAX_INVOICE' | 'BILL_OF_SUPPLY';
  paymentMode?: 'CASH' | 'UPI' | 'CREDIT';
  editHistory?: InvoiceEditHistoryEntry[];
  lastEditedAt?: string;
  lastEditedBy?: string;
  lastEditReason?: string;
  salespersonUid?: string;
}

export interface CreditNote {
  id: string;
  creditNoteNumber: string;
  invoiceId: string;
  invoiceNumber?: string;
  retailerId: string;
  retailerName?: string;
  supplyType?: 'INTRA_STATE' | 'INTER_STATE';
  reason: 'SALES_RETURN' | 'RATE_DIFFERENCE' | 'DAMAGE_CLAIM';
  date: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalCredit: number;
  notes?: string;
}

export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';

export interface PaymentReceipt {
  id: string;
  receiptNumber: string;
  retailerId: string;
  invoiceId?: string;
  amount: number;
  mode: PaymentMode;
  referenceNo: string;
  date: string;
  collectedBy: string;
  collectedByUid?: string;
  allocatedInvoiceIds?: string[];
  idempotencyKey?: string;
  reconciliationStatus?: 'RECONCILED' | 'PENDING_RECONCILIATION' | 'REVERSED';
  reconciledBy?: string;
  reconciledAt?: string;
  reversedBy?: string;
  reversedAt?: string;
  reversalReason?: string;
  exceptionOverride?: RecordExceptionFlag;
  receiptType?: PaymentReceiptType;
  settlementDiscount?: number;
  unallocatedAmount?: number;
  chequeDate?: string;
  chequeBankName?: string;
  chequeStatus?: ChequeStatus;
  bounceReason?: string;
  bounceCharges?: number;
  notes?: string;
}

// ===== PHASE 3: SALES FORCE AUTOMATION (SFA) & DELIVERY =====

export type VisitStatus = 'PLANNED' | 'CHECKED_IN' | 'ORDER_BOOKED' | 'NO_ORDER';

export type BeatDayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export interface BeatPlan {
  id: string;
  name: string;
  dayOfWeek: BeatDayOfWeek;
  retailerIds: string[];
  assignedFosUid: string;
  assignedFosName: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type VisitOutcome =
  | 'ORDER_TAKEN'
  | 'NO_ORDER'
  | 'PAYMENT_COLLECTED'
  | 'COMPLAINT'
  | 'NOT_VISITED';

export type NoOrderReason =
  | 'STOCK_AVAILABLE'
  | 'OWES_PAYMENT'
  | 'SHOP_CLOSED'
  | 'COMPETITOR'
  | 'PRICE_ISSUE';

export interface FieldVisit {
  id: string;
  retailerId: string;
  retailerName: string;
  territory: string;
  salespersonUid: string;
  salespersonName?: string;
  beatId?: string;
  beatName?: string;
  date: string;
  status: VisitStatus;
  gpsConsent: boolean;
  gpsSkipped?: boolean;
  lat?: number;
  lng?: number;
  checkInTime?: string;
  outcome?: VisitOutcome;
  noOrderReason?: NoOrderReason;
  orderAmount?: number;
  collectionAmount?: number;
  linesCount?: number;
  complaintNote?: string;
  notes?: string;
  offlineQueued?: boolean;
  syncedAt?: string;
}

export type AttendanceStatus = 'PRESENT' | 'LEAVE';

export interface FosAttendanceRecord {
  id: string;
  salespersonUid: string;
  salespersonName: string;
  date: string;
  status: AttendanceStatus;
  dayStartTime?: string;
  dayEndTime?: string;
  gpsSkipped?: boolean;
  startLat?: number;
  startLng?: number;
  leaveReason?: string;
  offlineQueued?: boolean;
  updatedAt: string;
}

export interface SalesTarget {
  id: string;
  salespersonUid: string;
  salespersonName: string;
  month: string; // YYYY-MM
  targetAmount: number;
  achievedAmount: number;
  baseIncentivePercent: number;
  collectionTargetAmount?: number;
  collectionAchievedAmount?: number;
  newRetailersTarget?: number;
  newRetailersAchieved?: number;
  linesPerCallTarget?: number;
  linesPerCallAchieved?: number;
  updatedAt?: string;
}

export type OfflineOrderSyncStatus = 'PENDING' | 'SYNCED' | 'CONFLICT';

export interface OfflineOrderItem {
  id: string;
  idempotencyId?: string;
  retailerId: string;
  retailerName: string;
  skuId: string;
  skuName: string;
  warehouseId?: string;
  qty: number;
  estimatedTotal: number;
  createdAt: string;
  synced: boolean;
  syncStatus?: OfflineOrderSyncStatus;
  conflictReason?: string;
  availableQtyAtSync?: number;
  syncedSalesOrderId?: string;
  syncedAt?: string;
  lastAttemptAt?: string;
}

export type DeliveryStatus = 'DISPATCHED' | 'DELIVERED' | 'PARTIAL' | 'FAILED';

export interface DeliveryAssignment {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  retailerId: string;
  retailerName: string;
  routeName: string;
  assignedTo: string;
  assignedUid?: string;
  invoiceAmount: number;
  status: DeliveryStatus;
  podReceiverName?: string;
  podSignatureDataUrl?: string;
  failureReason?: string;
  cashCollected: number;
  updatedAt: string;
}

// ===== PHASE 4: PRINCIPAL COMPANY PORTAL & BI ANALYTICS =====

export interface DistributorSnapshot {
  tenantId: string;
  distributorName: string;
  city: string;
  stateCode: string;
  territory: string;
  authorizedPrincipalIds: string[];
  primarySalesMTD: number;    // Principal -> Distributor
  secondarySalesMTD: number;  // Distributor -> Retailers
  monthlyTarget: number;
  closingStockValue: number;
  nearExpiryStockValue: number;
  outstandingReceivables: number;
  pendingClaimsAmount: number;
}

export type ClaimStatus = 'SUBMITTED' | 'VERIFIED' | 'APPROVED' | 'SETTLED' | 'REJECTED';

export type PrincipalClaimType =
  | 'SCHEME_REIMBURSEMENT'
  | 'DAMAGE_CLAIM'
  | 'EXPIRY_RETURN'
  | 'FREIGHT_CLAIM'
  | 'DISPLAY_CLAIM';

export interface PrincipalClaim {
  id: string;
  claimNumber: string;
  principalId: string;
  tenantId: string;
  distributorName: string;
  type: PrincipalClaimType;
  amount: number;
  date: string;
  status: ClaimStatus;
  period?: string;
  schemeReference?: string;
  supportingDocNote?: string;
  submittedDate?: string;
  expectedDate?: string;
  settledAmount?: number;
  rejectionReason?: string;
  submittedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  approvalHistory?: Array<{
    status: ClaimStatus;
    actorName: string;
    actorRole: UserRole;
    note?: string;
    timestamp: string;
  }>;
}

export interface ProductPerformanceMetric {
  skuId: string;
  skuName: string;
  brand: string;
  category: string;
  unitsSold: number;
  revenue: number;
  costOfGoods: number;
  grossMargin: number;
  marginPercent: number;
  currentStockUnits: number;
  stockClassification: 'FAST_MOVING' | 'SLOW_MOVING' | 'DEAD_STOCK';
}

// ===== PHASE 5: TALLYPRIME, SAP & NIC E-INVOICE INTEGRATIONS =====

export type ErpTargetSystem = 'TALLY_PRIME' | 'SAP_B1' | 'SAP_S4HANA' | 'NIC_EINVOICE';

export interface SapFieldMapping {
  entity: 'INVOICE' | 'CUSTOMER' | 'PRODUCT';
  sourceField: string;
  sapB1Field: string;
  sapS4Field: string;
}

export interface IntegrationLogEntry {
  id: string;
  targetSystem: ErpTargetSystem;
  direction: 'EXPORT' | 'IMPORT' | 'MOCK_SYNC';
  recordCount: number;
  status: 'SUCCESS' | 'PARTIAL_ERROR' | 'FAILED';
  errors: string[];
  createdAt: string;
}

// ===== PHASE 6: COMMERCIAL SAAS, SUBSCRIPTIONS & I18N =====

export type SubscriptionPlanId = 'TRIAL' | 'STARTER' | 'GROWTH' | 'ENTERPRISE';

export type SuiteProductId = 'DISTRIBUTIONFLOW' | 'RETAILFLOW';

export type ProductMasterSwitch =
  | 'PRODUCT_DISTRIBUTIONFLOW'
  | 'PRODUCT_RETAILFLOW';

export type DistributionModuleId =
  | 'GST_BILLING'
  | 'FEFO_INVENTORY'
  | 'SFA_MOBILE'
  | 'DELIVERY_POD'
  | 'PRINCIPAL_PORTAL'
  | 'TALLY_XML_EXPORT'
  | 'SAP_ADAPTER'
  | 'GSTR1_FILING'
  | 'B2B_ORDERS'
  | 'CASHBOOK_PNL'
  | 'STOCK_AUDIT'
  | 'BULK_CSV_IMPORT'
  | 'REPORTS_HUB'
  | 'REPORT_CHARTS'
  | 'CUSTOM_REPORT_BUILDER'
  | 'REPORT_SCHEDULING_SHARING'
  | 'FIELD_FORCE'
  | 'CLAIMS_MANAGEMENT'
  | 'DEMO_STUDIO'
  | 'VOICE_SEARCH';

export type RetailModuleId =
  | 'RETAIL_CORE_BILLING'
  | 'RETAIL_OFFERS_LOYALTY'
  | 'RETAIL_PAYMENTS_KHATA'
  | 'RETAIL_ORDER_DESK'
  | 'RETAIL_HOME_DELIVERY'
  | 'RETAIL_PURCHASES'
  | 'RETAIL_PURCHASE_SCAN'
  | 'RETAIL_STOCK_CONTROL'
  | 'RETAIL_DAY_CLOSE'
  | 'RETAIL_BANK_RECON'
  | 'RETAIL_REPORTS'
  | 'RETAIL_MULTI_OUTLET'
  | 'RETAIL_DISTRIBUTOR_LINK';

export type SuiteModuleId = DistributionModuleId | RetailModuleId;

export type SaasFeatureFlag =
  | ProductMasterSwitch
  | DistributionModuleId
  | RetailModuleId;

export type CustomerType = 'DISTRIBUTOR' | 'RETAILER' | 'BOTH';

export interface TenantEntitlementQuotas {
  maxUsers: number;
  maxConcurrentScreens: number;
  maxWarehouses: number;
  maxMonthlyInvoices: number;
  maxSavedReports: number;
  maxScheduledReports: number;
  maxReportExportsPerMonth: number;
  maxFieldStaffUsers: number;
  // Phase 51: Suite & RetailFlow Quotas (-1 = Unlimited, 0 = Explicit Off)
  maxOutlets?: number;
  maxTills?: number;
  maxRetailUsers?: number;
  maxDeliveryBoys?: number;
  maxRetailBillsPerMonth?: number;
  maxScannedPurchaseBillsPerMonth?: number;
  maxBankStatementImportsPerMonth?: number;
  maxSavedOffers?: number;
  maxLoyaltyCustomers?: number;
}

export interface TillVersionTelemetry {
  tillId: string;
  label: string;
  appVersion: string;
  lastSyncAt: string;
  unsyncedBills: number;
}

export interface TenantSuiteUsageSnapshot {
  distributionBillsThisMonth?: number;
  retailBillsThisMonth?: number;
  scannedPurchaseBillsThisMonth?: number;
  bankStatementImportsThisMonth?: number;
  unsyncedBillsCount?: number;
  outletsUsed?: number;
  tillsUsed?: number;
  retailUsersUsed?: number;
  deliveryBoysUsed?: number;
  savedOffersUsed?: number;
  loyaltyCustomersUsed?: number;
  tillVersions?: TillVersionTelemetry[];
}

export interface SaasBillingProductLine {
  productId: SuiteProductId | 'ADDON';
  label: string;
  quantity: number;
  unitPriceINR: number;
  lineTotalINR: number;
  sacCode?: string;
}

export interface TenantEntitlements {
  schemaVersion: 1;
  products: Record<ProductMasterSwitch, boolean>;
  modules: Record<SuiteModuleId, boolean>;
  quotas: TenantEntitlementQuotas;
  startDate: string;          // YYYY-MM-DD (IST)
  expiryDate: string;         // YYYY-MM-DD (IST)
  expiryAtMs: number;
  releaseChannel: ReleaseChannel;
  resolvedAt: string;
  resolvedFromPlanId: SubscriptionPlanId;
}

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  monthlyPriceINR: number;
  maxUsers: number;
  maxConcurrentScreens: number;
  maxWarehouses: number;
  maxMonthlyInvoices: number;
  yearlyPriceINR?: number;
  maxSavedReports?: number;
  maxScheduledReports?: number;
  maxReportExportsPerMonth?: number;
  maxFieldStaffUsers?: number;
  extraUserPriceINR?: number;
  extraScreenPriceINR?: number;
  durationDiscounts?: {
    d90: number;  // Quarterly discount %
    d180: number; // Half-yearly discount %
    d365: number; // Annual discount %
  };
  features: SaasFeatureFlag[];
}

export interface TenantOrganisation {
  id?: string;
  tenantId: string;
  companyName: string;
  gstin: string;
  stateCode: string;
  ownerUid?: string;
  ownerEmail: string;
  ownerPhone?: string;
  planId: SubscriptionPlanId;
  status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED';
  trialEndsAt?: string;
  licenseExpiresAt?: string;
  accessExpiresAtMs?: number;
  activeLicenseKey?: string;
  suspendedReason?: string;
  activeUsersCount: number;
  activeScreensCount?: number;
  warehousesCount: number;
  monthlyInvoicesCount: number;
  customMaxUsers?: number;
  customMaxConcurrentScreens?: number;
  customMaxWarehouses?: number;
  customMaxMonthlyInvoices?: number;
  customMaxSavedReports?: number;
  customMaxScheduledReports?: number;
  customMaxReportExportsPerMonth?: number;
  customMaxFieldStaffUsers?: number;
  featureOverrides?: Partial<Record<SaasFeatureFlag, boolean>>;
  featureOverrideExpiries?: Partial<Record<SaasFeatureFlag, string>>;
  featureOverrideReasons?: Partial<Record<SaasFeatureFlag, string>>;
  quotaOverrideExpiries?: Record<string, string>;
  releaseChannel?: 'STABLE' | 'EARLY_ACCESS' | 'BETA';
  customPlanId?: string;
  lockedPlanVersion?: number;
  lockedMonthlyPriceINR?: number;
  lockedYearlyPriceINR?: number;
  activeAddonIds?: string[];
  appVersion?: string;
  lastActiveAt?: string;
  lastSyncAt?: string;
  lastOverrideReason?: string;
  createdAt: string;
  customerType?: CustomerType;
  entitlements?: TenantEntitlements;
  featureOverrideStarts?: Partial<Record<SaasFeatureFlag, string>>;
  productReleaseChannels?: Partial<Record<SuiteProductId, ReleaseChannel>>;
  suiteUsage?: TenantSuiteUsageSnapshot;
  siteActivity?: TenantSiteActivitySummary;
  fairUseConfig?: TenantFairUseConfig;
  fairUseUsage?: TenantFairUseUsage;
  supportNotes?: TenantSupportNote[];
  syncErrorCount?: number;
  unsyncedBillsCount?: number;
}

export type AppLanguage = 'en' | 'hi' | 'hinglish' | 'kn' | 'ta';

// ===== PHASE 8: COMMERCIAL LAUNCH, TEAM INVITES & COMPANY GST SETTINGS =====

export type StaffInviteRole =
  | 'owner_accountant'
  | 'sales_manager'
  | 'accountant'
  | 'warehouse_manager'
  | 'sales_rep'
  | 'delivery_exec'
  | 'retail_manager'
  | 'retail_cashier'
  | 'retail_delivery_boy';

export interface TenantInvite {
  id: string; // Uppercase invite code
  code: string;
  tenantId: string;
  companyName: string;
  role: StaffInviteRole;
  branchIds: string[];
  active: boolean;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  expiresAtMs?: number;
  usedByUid?: string;
  usedByEmail?: string;
  usedAt?: string;
}

export interface CompanySettings {
  id: string; // 'company'
  legalName: string;
  gstin: string;
  stateCode: string;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  email: string;
  invoicePrefix: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  upiId: string;
  termsAndConditions: string;
  taxScheme?: TaxSchemeMode;
  defaultBillOfSupply?: boolean;
  fosCanSeeAllCustomers?: boolean;
  holidays?: string[]; // YYYY-MM-DD company holidays excluded from working-day target pace
}

// ===== PHASE 11: SUPPLIER PAYABLES (AP), ITC / GSTR-3B & DEBIT NOTES =====

export interface PurchaseInvoice {
  id: string;
  supplierInvoiceNo: string;
  poId?: string;
  poNumber?: string;
  principalId: string;
  principalName: string;
  principalGstin?: string;
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
  invoiceDate: string;
  dueDate: string;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID';
  exceptionOverride?: RecordExceptionFlag;
  irn?: string;
  einvoiceQrVerified?: boolean;
  mainHsnCode?: string;
  buyerGstin?: string;
}

export interface DebitNote {
  id: string;
  debitNoteNumber: string;
  purchaseInvoiceId: string;
  supplierInvoiceNo?: string;
  principalId: string;
  principalName: string;
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
  reason: 'PURCHASE_RETURN' | 'EXPIRY_CLAIM' | 'RATE_DIFFERENCE';
  date: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalDebit: number;
  notes?: string;
}

export interface SupplierPayment {
  id: string;
  voucherNumber: string;
  principalId: string;
  principalName: string;
  amount: number;
  mode: PaymentMode;
  referenceNo: string;
  date: string;
  paidBy: string;
}

// ===== PHASE 12: OPERATING EXPENSES, CASHBOOK, P&L & PHYSICAL STOCK AUDIT =====

export type ExpenseCategory =
  | 'FUEL_FREIGHT'
  | 'WAREHOUSE_RENT'
  | 'STAFF_SALARY'
  | 'UTILITIES'
  | 'LOADING_HANDLING'
  | 'MARKETING_PROMO'
  | 'MISC_ADMIN';

export interface OperatingExpense {
  id: string;
  voucherNumber: string;
  category: ExpenseCategory;
  description: string;
  payeeName: string;
  amount: number;
  mode: PaymentMode;
  referenceNo: string;
  date: string;
  recordedBy: string;
  exceptionOverride?: RecordExceptionFlag;
}

export interface StockAuditVariance {
  batchId: string;
  skuId: string;
  skuCode: string;
  skuName: string;
  warehouseId: string;
  batchNumber: string;
  systemQty: number;
  physicalQty: number;
  varianceQty: number; // physicalQty - systemQty
  unitCost: number;
  varianceValueINR: number;
}

// ===== PHASE 13: SOFTWARE OWNER CONSOLE — COMMERCIAL ACCESS, LICENSING & USAGE =====

export interface LicenseKey {
  id: string; // Uppercase key code e.g. DF-GROWTH-8K4P-2X9M
  keyCode: string;
  planId: Exclude<SubscriptionPlanId, 'TRIAL'>;
  durationDays: number;
  priceINR: number;
  issuedToNote?: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  redeemedByTenantId?: string;
  redeemedByEmail?: string;
  redeemedAt?: string;
  customerType?: CustomerType;
  entitlements?: TenantEntitlements;
}

export interface SaasBillingInvoice {
  id: string;
  invoiceNumber: string;
  tenantId: string;
  companyName: string;
  customerGstin?: string;
  customerStateCode?: string;
  planId: SubscriptionPlanId;
  billingCycleDays: number;
  baseAmountINR: number;
  gstAmountINR: number; // 18% GST on SaaS services (SAC 998314)
  totalAmountINR: number;
  paymentMode: PaymentMode;
  referenceNo: string;
  paidDate: string;
  status: 'PAID' | 'PENDING';
  productLines?: SaasBillingProductLine[];
}

export interface PlatformCommercialConfig {
  id: string; // 'global'
  platformBrandName: string;
  ownerSupportPhone: string;
  ownerSupportEmail: string;
  ownerUpiId: string;
  defaultTrialDays: number;
  allowPublicSignups: boolean;
  maintenanceMode: boolean;
  globalAnnouncement: string;
  vendorLegalName?: string;
  vendorGstin?: string;
  vendorStateCode?: string;
  vendorAddress?: string;
  vendorBankDetails?: string;
  customPlans?: Partial<Record<SubscriptionPlanId, SubscriptionPlan>>;
  latestAppVersion?: string;
  whatsNew?: {
    version: string;
    enabled: boolean;
    titleEn: string;
    titleHinglish: string;
    highlightsEn: string[];
    highlightsHinglish: string[];
  };
  planCatalog?: CustomPlanRecord[];
  addonPacks?: AddonPackDefinition[];
  moduleRolloutLists?: Partial<Record<SaasFeatureFlag, string[]>>;
  targetedAnnouncements?: VendorTargetedAnnouncement[];
  scheduledMaintenance?: ScheduledMaintenanceNotice | null;
  pendingSecondAdminApprovals?: VendorSecondAdminApproval[];
}

export interface VendorPrivateConfig {
  id: string; // 'global'
  ownerSupportPhone: string;
  ownerSupportEmail: string;
  ownerUpiId: string;
  vendorLegalName?: string;
  vendorGstin?: string;
  vendorStateCode?: string;
  vendorAddress?: string;
  vendorBankDetails?: string;
  privatePlanCatalog?: CustomPlanRecord[];
  moduleRolloutLists?: Partial<Record<SaasFeatureFlag, string[]>>;
}

export type PlanVisibility = 'PUBLIC' | 'PRIVATE';
export type PlanLifecycleStatus = 'ACTIVE' | 'HIDDEN' | 'RETIRED';
export type ReleaseChannel = 'STABLE' | 'EARLY_ACCESS' | 'BETA';

export interface CustomPlanRecord {
  planId: string;
  basePlanId?: SubscriptionPlanId;
  name: string;
  monthlyPriceINR: number;
  yearlyPriceINR: number;
  durationDiscounts: {
    d90: number;
    d180: number;
    d365: number;
  };
  maxUsers: number;
  maxConcurrentScreens: number;
  maxWarehouses: number;
  maxMonthlyInvoices: number;
  maxSavedReports: number;
  maxScheduledReports: number;
  maxReportExportsPerMonth: number;
  maxFieldStaffUsers: number;
  extraUserPriceINR?: number;
  extraScreenPriceINR?: number;
  includedProducts?: SuiteProductId[];
  suiteQuotas?: Partial<TenantEntitlementQuotas>;
  features: SaasFeatureFlag[];
  visibility: PlanVisibility;
  status: PlanLifecycleStatus;
  planVersion: number;
  updatedAt: string;
  updatedBy?: string;
}

export interface AddonPackDefinition {
  id: string;
  name: string;
  description: string;
  category: 'REPORTS' | 'USERS' | 'WAREHOUSES' | 'MODULES' | 'OUTLETS' | 'TILLS' | 'SCANS';
  priceMonthlyINR: number;
  priceYearlyINR: number;
  active: boolean;
  grantedFeatures?: SaasFeatureFlag[];
  quotaBoost?: {
    users?: number;
    warehouses?: number;
    savedReports?: number;
    scheduledReports?: number;
    reportExportsPerMonth?: number;
    fieldStaffUsers?: number;
    outlets?: number;
    tills?: number;
    retailUsers?: number;
    deliveryBoys?: number;
    scannedPurchaseBillsPerMonth?: number;
  };
}

export type VendorChangeTargetType =
  | 'PLAN'
  | 'ADDON'
  | 'TENANT_MODULE'
  | 'TENANT_QUOTA'
  | 'RELEASE_CHANNEL'
  | 'ROLLOUT_LIST'
  | 'BULK_APPLY'
  | 'MODULE_REQUEST'
  | 'SUPPORT_PREVIEW'
  | 'TRIAL_GRANT'
  | 'UPSELL_TRIAL'
  | 'CUSTOMER_TYPE'
  | 'BILLING_INVOICE'
  | 'FAIR_USE'
  | 'SECOND_ADMIN_APPROVAL'
  | 'ANNOUNCEMENT'
  | 'MAINTENANCE'
  | 'TENANT_STATUS';

export interface VendorChangeLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: VendorRole;
  timestamp: string;
  targetType: VendorChangeTargetType;
  targetId: string;
  targetName: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  expiryDate?: string;
}

// ===== PHASE 14: DOUBLE-ENTRY ACCOUNTING, APPROVAL WORKFLOWS & PRINCIPAL AUTH =====

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export type AccountCode =
  | '1000' // Cash in Hand
  | '1010' // Bank & UPI Accounts
  | '1100' // Accounts Receivable (Retailers)
  | '1200' // Merchandise Inventory
  | '1300' // Input GST Receivable (ITC)
  | '2000' // Accounts Payable (Principals)
  | '2100' // Output GST Payable
  | '3000' // Owner Capital & Opening Equity
  | '4000' // Sales Revenue (Taxable)
  | '4100' // Sales Returns & Credit Notes
  | '5000' // Cost of Goods Sold (COGS)
  | '5100'; // Operating Expenses

export interface JournalLine {
  accountCode: AccountCode;
  accountName: string;
  accountType: AccountType;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  voucherNumber: string;
  date: string;
  sourceType:
    | 'OPENING_STOCK'
    | 'GST_INVOICE'
    | 'CREDIT_NOTE'
    | 'RETAILER_PAYMENT'
    | 'PURCHASE_BILL'
    | 'DEBIT_NOTE'
    | 'SUPPLIER_PAYMENT'
    | 'OPERATING_EXPENSE'
    | 'MANUAL_JOURNAL'
    | 'REVERSAL_JOURNAL';
  sourceId: string;
  reversedEntryId?: string;
  narration: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  createdBy?: string;
  exceptionOverride?: RecordExceptionFlag;
}

export interface BankReconciliationRecord {
  id: string;
  voucherNumber: string;
  date: string;
  cleared: boolean;
  bankStatementDate?: string;
  bankRemarks?: string;
  reconciledBy?: string;
  updatedAt: string;
}

export interface StockAdjustmentRequest {
  id: string;
  warehouseId: string;
  requestedByUid: string;
  requestedByName: string;
  requestedAt: string;
  note: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  variances: StockAuditVariance[];
  netVarianceUnits: number;
  netVarianceValueINR: number;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface PrincipalAuthRequest {
  id: string; // tenantId
  tenantId: string;
  principalId: string;
  distributorName: string;
  gstin: string;
  requestedByUid: string;
  requestedByName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  approvalHistory: Array<{
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    actorName: string;
    note?: string;
    timestamp: string;
  }>;
}

// ===== PHASE 15: CROSS-DEVICE ACTIVE SESSIONS & GRN BATCH CAPTURE =====

export interface ActiveScreenSession {
  id: string;
  uid: string;
  displayName: string;
  deviceLabel: string;
  lastSeenMs: number;
}

export interface GrnLineInput {
  skuId: string;
  batchNumber: string;
  mfgDate: string;    // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  qtyReceived: number;
  purchasePrice: number;
}

// ===== PHASE 17: MULTI-ROLE PARENT COMPANY VENDOR CONSOLE =====

export type VendorRole =
  | 'vendor_super_admin'
  | 'vendor_commercial'
  | 'vendor_sales'
  | 'vendor_finance'
  | 'vendor_support';

export interface VendorMember {
  id: string;
  uid?: string;
  displayName: string;
  email: string;
  phone?: string;
  vendorRole: VendorRole;
  department: string;
  active: boolean;
  createdAt: string;
}

export type VendorLeadStage =
  | 'NEW'
  | 'DEMO_SCHEDULED'
  | 'TRIAL_ACTIVE'
  | 'NEGOTIATION'
  | 'WON'
  | 'LOST';

export interface VendorLead {
  id: string;
  companyName: string;
  contactName: string;
  phone: string;
  city: string;
  stateCode: string;
  expectedPlan: Exclude<SubscriptionPlanId, 'TRIAL'>;
  expectedUsers: number;
  expectedScreens: number;
  stage: VendorLeadStage;
  assignedTo: string;
  estimatedAnnualValueINR: number;
  nextFollowUpDate: string;
  notes?: string;
  createdAt: string;
}

export type SupportTicketCategory =
  | 'ONBOARDING'
  | 'GST_FILING'
  | 'BILLING_SYNC'
  | 'LICENSE_QUOTA'
  | 'BUG_REPORT';

export type SupportTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface VendorSupportTicket {
  id: string;
  ticketNumber: string;
  tenantId: string;
  companyName: string;
  reporterName: string;
  reporterPhone?: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  subject: string;
  resolutionNote?: string;
  assignedTo: string;
  requestType?: 'SUPPORT' | 'MODULE_ENABLE_REQUEST';
  requestedFeature?: SaasFeatureFlag;
  requestedModuleTitle?: string;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'DECLINED';
  approvedExpiryDate?: string;
  vendorReplyMessage?: string;
  createdAt: string;
  updatedAt: string;
}

// ===== PHASE 20: NON-COST PRODUCT CATALOG & STOCK AVAILABILITY PROJECTIONS =====

export interface ProductCatalogItem {
  id: string;
  skuCode: string;
  barcode: string;
  name: string;
  brand: string;
  category: string;
  principalId: string;
  hsnCode: string;
  gstRate: number;
  cessRate: number;
  uom: ProductSKU['uom'];
  mrp: number;
  sellingPrice: number;
  reorderLevel: number;
  active: boolean;
  rackLocation?: string;
  purchaseUom?: 'PCS' | 'BOX' | 'CASE' | 'KG' | 'LTR';
  conversionFactor?: number;
}

export interface StockAvailabilityItem {
  id: string;
  skuId: string;
  warehouseId: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  qtyAvailable: number;
  mrp: number;
  sellingPrice: number;
  exceptionOverride?: RecordExceptionFlag;
  rackLocation?: string;
}

// ===== PHASE 22: UNIVERSAL "PROCEED WITH EXCEPTION" GOVERNANCE =====

export type ExceptionType =
  | 'NEGATIVE_STOCK'
  | 'CREDIT_LIMIT_EXCEEDED'
  | 'BELOW_COST_RATE'
  | 'MISSING_GSTIN'
  | 'NO_PO'
  | 'BACKDATED_ENTRY'
  | 'EXPIRED_BATCH'
  | 'DUPLICATE_BILL_NUMBER'
  | 'CLOSED_DAY_LATE_BILL';

export type ExceptionPolicyMode = 'ALLOWED' | 'NEEDS_APPROVAL' | 'BLOCKED';

export type ExceptionPolicyMap = Record<ExceptionType, ExceptionPolicyMode>;

export interface ExceptionPolicySettings {
  id: 'exceptions';
  policies: ExceptionPolicyMap;
  updatedAt: string;
  updatedBy?: string;
}

export type ExceptionStatus = 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED';

export interface RecordExceptionFlag {
  exceptionId: string;
  type: ExceptionType;
  reason: string;
  status: ExceptionStatus;
  requestedBy: string;
  requestedByUid: string;
  approvedBy?: string;
  approvedByUid?: string;
  createdAt: string;
}

export type ExceptionEntityType =
  | 'invoice'
  | 'purchase_invoice'
  | 'purchase_order'
  | 'sales_order'
  | 'payment'
  | 'inventory_batch'
  | 'expense'
  | 'journal_entry';

export interface ExceptionRecord {
  id: string;
  type: ExceptionType;
  title: string;
  problemSummary: string;
  reason: string;
  entityType: ExceptionEntityType;
  entityId: string;
  entityReference?: string;
  amountINR?: number;
  status: ExceptionStatus;
  resolved: boolean;
  requestedBy: string;
  requestedByUid: string;
  requestedByRole: UserRole;
  approvedBy?: string;
  approvedByUid?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
  date: string;
}

export type PhysicalCountReason =
  | 'DAMAGE'
  | 'THEFT'
  | 'COUNTING_ERROR'
  | 'UNRECORDED_PURCHASE'
  | 'UNRECORDED_SALE';

// ===== PHASE 24: QUICK SALE, BILL OF SUPPLY, ESTIMATE/CHALLAN, SAME-DAY EDIT & ENHANCED PAYMENTS =====

export type QuickSaleDocumentType = 'TAX_INVOICE' | 'BILL_OF_SUPPLY' | 'ESTIMATE_CHALLAN';

export interface InvoiceEditHistoryEntry {
  editedAt: string;
  editedBy: string;
  reason: string;
  previousGrandTotal: number;
  newGrandTotal: number;
  previousLineCount: number;
  newLineCount: number;
  previousLines: GSTLineItem[];
}

export interface EstimateChallan {
  id: string;
  estimateNumber: string;
  documentLabel: 'ESTIMATE' | 'DELIVERY_CHALLAN';
  retailerId: string;
  retailerName: string;
  retailerPhone?: string;
  retailerGstin?: string;
  sellerStateCode: string;
  buyerStateCode: string;
  warehouseId: string;
  date: string;
  lines: GSTLineItem[];
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalCess: number;
  roundOff: number;
  grandTotal: number;
  notes?: string;
  status: 'OPEN' | 'CONVERTED' | 'CANCELLED';
  convertedInvoiceNumber?: string;
  convertedAt?: string;
  createdBy: string;
  createdAt: string;
  exceptionOverride?: RecordExceptionFlag;
  convertedInvoiceId?: string;
  doorstepAdjustedAt?: string;
  doorstepAdjustedBy?: string;
  doorstepAdjustmentReason?: string;
  linkedCreditNoteNumber?: string;
}

export type PaymentReceiptType = 'INVOICE_SETTLEMENT' | 'ADVANCE' | 'ON_ACCOUNT';

export type ChequeStatus = 'POST_DATED' | 'DEPOSITED' | 'CLEARED' | 'BOUNCED';

// ===== PHASE 28: COMPOSITION SCHEME, DAY CLOSE, OWNER-ACCOUNTANT & DOORSTEP CHALLAN =====

export type TaxSchemeMode = 'REGULAR_GST' | 'COMPOSITION' | 'UNREGISTERED';

export type DoorstepAdjustmentReasonCode =
  | 'SHORT_DELIVERY'
  | 'DAMAGED_AT_DOOR'
  | 'RATE_DIFFERENCE';

export interface DayCloseRecord {
  id: string; // e.g. dayclose-2026-12-17
  date: string; // YYYY-MM-DD
  systemCashINR: number;
  cashInHandINR: number;
  cashVarianceINR: number; // cashInHandINR - systemCashINR
  upiTotalINR: number;
  bankChequeTotalINR: number;
  creditGivenINR: number;
  totalSalesINR: number;
  invoiceCount: number;
  pendingExceptionsCount: number;
  locked: boolean;
  lockedAt: string;
  lockedBy: string;
  lockedByUid: string;
  ownerNote: string;
}


// ===== PHASE 52: RETAILFLOW BASE (SETUP WIZARD, TILLS, SHIFTS, HASH-CHAIN BILLS, PIN AUTH, RETURNS & MISSED SALES) =====

export type RetailShopType =
  | 'GENERAL_KIRANA'
  | 'GARMENTS_FOOTWEAR'
  | 'MOBILE_ELECTRONICS'
  | 'HARDWARE_ELECTRICAL';

export type RetailShopSize = 'MICRO' | 'SMALL' | 'MEDIUM' | 'LARGE';

export type RetailGstStatus = 'UNREGISTERED' | 'COMPOSITION' | 'REGULAR';

export type RetailDocumentType = 'CASH_MEMO' | 'BILL_OF_SUPPLY' | 'TAX_INVOICE';

export type RetailPriceTier = 'RETAIL_STANDARD' | 'VIP_REGULAR' | 'WHOLESALE_BULK';

export type RetailScreenKey =
  | 'counter_pos'
  | 'quick_keys'
  | 'weighed_loose'
  | 'serial_imei'
  | 'size_color_tags'
  | 'hold_resume'
  | 'returns_voids'
  | 'missed_sales'
  | 'shifts_tills'
  | 'thermal_receipts'
  | 'customer_tiers';

export interface RetailShopConfig {
  shopType: RetailShopType;
  shopSize: RetailShopSize;
  gstStatus: RetailGstStatus;
  language: 'en' | 'hinglish';
  documentType: RetailDocumentType;
  enabledScreens: RetailScreenKey[];
  wizardCompleted: boolean;
  updatedAt: string;
}

export interface RetailTill {
  id: string;
  outletId: string;
  name: string;
  deviceFingerprint: string;
  seriesPrefix: string; // e.g. RF-T1
  lastBillSeq: number;
  lastBillHash: string;
  idleLockMinutes: number;
  active: boolean;
  registeredAt: string;
  registeredBy: string;
  boundSiteId?: 'distributionflow' | 'retailflow';
  boundSiteOrigin?: string;
  lastUsedSiteId?: 'distributionflow' | 'retailflow';
  lastUsedSiteOrigin?: string;
  lastUsedAppVersion?: string;
}

export interface RetailPinCredential {
  uid: string;
  displayName: string;
  role: 'retail_owner' | 'retail_manager' | 'retail_cashier' | 'retail_delivery_boy';
  pinSalt: string;
  pinHash: string;
  allowedTillIds: string[]; // empty or ['*'] = any registered till
  failedAttempts: number;
  lockedUntilMs?: number;
  active: boolean;
}

export interface RetailShift {
  id: string;
  outletId: string;
  tillId: string;
  cashierUid: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingFloatINR: number;
  cashSalesINR: number;
  upiSalesINR: number;
  cardSalesINR: number;
  creditSalesINR: number;
  returnsINR: number;
  billsCount: number;
  closingCashINR?: number;
  varianceINR?: number;
  status: 'OPEN' | 'CLOSED';
}

export interface RetailBillLine {
  skuId: string;
  skuCode: string;
  barcode: string;
  skuName: string;
  hsnCode: string;
  qty: number;
  uom: string;
  isLooseItem?: boolean;
  weightGrams?: number;
  mrp: number;
  unitPriceInclusive: number; // shelf/applied MRP-inclusive price per unit
  slabDiscountPercent: number;
  lineDiscountINR: number;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  mrpOverrideReason?: string;
}

export interface RetailBill {
  id: string;
  idempotencyKey: string;
  billNumber: string; // Never repeats per till, e.g. RF-T1-00001
  billSeq: number;
  outletId: string;
  tillId: string;
  shiftId: string;
  documentType: RetailDocumentType;
  gstStatus: RetailGstStatus;
  billDate: string; // YYYY-MM-DD IST
  createdAt: string; // IST timestamp
  cashierUid: string;
  cashierName: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  priceTier: RetailPriceTier;
  lines: RetailBillLine[];
  subtotalInclusive: number;
  totalDiscountINR: number;
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  roundOff: number;
  grandTotal: number;
  paymentMode: PaymentMode;
  amountTendered?: number;
  changeReturned?: number;
  previousBillHash: string;
  billHash: string;
  status: 'ACTIVE' | 'VOIDED' | 'PARTIAL_RETURN' | 'RETURNED';
  voidReason?: string;
  voidedByManager?: string;
  voidedAt?: string;
  linkedCreditNoteIds?: string[];
  exchangeCreditNoteId?: string;
  exchangeCreditAppliedINR?: number;
  exceptionOverride?: RecordExceptionFlag;
  syncStatus: 'LOCAL_ONLY' | 'SYNCING' | 'SYNCED' | 'SYNC_ERROR';
  originalOfflineBillDate?: string;
  rolledFromClosedDay?: boolean;
  syncAttempts?: number;
  nextSyncRetryAtMs?: number;
  syncedAt?: string;
  syncError?: string;
}

export interface RetailHeldBill {
  id: string;
  heldAt: string;
  label: string;
  customerName: string;
  customerPhone?: string;
  priceTier: RetailPriceTier;
  items: Array<{
    skuId: string;
    qty: number;
    customUnitPrice?: number;
    mrpOverrideReason?: string;
    weightGrams?: number;
  }>;
}

export interface RetailCreditNote {
  id: string;
  creditNoteNumber: string;
  originalBillId: string;
  originalBillNumber: string;
  outletId: string;
  tillId: string;
  kind: 'RETURN' | 'EXCHANGE' | 'VOID';
  date: string;
  createdAt: string;
  reason: string;
  approvedByManagerUid: string;
  approvedByManagerName: string;
  returnedLines: RetailBillLine[];
  taxableRefund: number;
  gstRefund: number;
  totalCreditINR: number;
  redeemedOnBillId?: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailMissedSale {
  id: string;
  outletId: string;
  tillId: string;
  date: string;
  createdAt: string;
  itemNameRequested: string;
  requestedQty: number;
  customerNote?: string;
  loggedBy: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface PaidMessagingAdapter {
  providerName: string;
  sendReceiptMessage: (input: {
    phone: string;
    messageText: string;
    pdfBase64?: string;
  }) => Promise<{ ok: boolean; externalId?: string; error?: string }>;
}


// ===== PHASE 53: RETAILFLOW OFFERS, LOYALTY, VOUCHERS, SPLIT TENDER & CONSUMER KHATA =====

export type RetailOfferType =
  | 'PERCENT_OFF'
  | 'RUPEE_OFF'
  | 'BUY_X_GET_Y'
  | 'COMBO'
  | 'BILL_VALUE'
  | 'QUANTITY_SLAB'
  | 'TIME_BASED'
  | 'CUSTOMER_GROUP'
  | 'SCHEME_FREE_GOODS';

export type RetailOfferScope = 'ITEM' | 'BRAND' | 'CATEGORY' | 'BILL';
export type RetailOfferOverlapRule = 'EXCLUSIVE' | 'STACKABLE' | 'BEST_OF_GROUP';
export type RetailOfferCostBearer = 'SHOP' | 'DISTRIBUTOR' | 'MANUFACTURER';
export type RetailCustomerGroup = 'ALL' | 'WALKIN' | 'VIP_REGULAR' | 'WHOLESALE_BULK' | 'MONTHLY_ACCOUNT';

export interface RetailOffer {
  id: string;
  name: string;
  nameHinglish?: string;
  type: RetailOfferType;
  scope: RetailOfferScope;
  overlapRule: RetailOfferOverlapRule;
  priority: number; // Higher wins for EXCLUSIVE or tie-breaks
  costBearer: RetailOfferCostBearer;
  active: boolean;
  // Scope targets
  skuIds?: string[];
  brands?: string[];
  categories?: string[];
  comboSkuIds?: string[];
  // Discount / Scheme params
  discountPercent?: number;
  discountRupees?: number;
  comboFixedPriceINR?: number;
  buyQty?: number;
  getFreeQty?: number;
  freeSkuId?: string;
  minBillAmountINR?: number;
  slabTiers?: Array<{ minQty: number; discountPercent: number }>;
  // Time & Customer targeting (IST)
  startDate?: string;        // YYYY-MM-DD
  endDate?: string;          // YYYY-MM-DD
  validDaysOfWeek?: BeatDayOfWeek[];
  startTimeHHMM?: string;    // e.g. '14:00'
  endTimeHHMM?: string;      // e.g. '17:00'
  customerGroups?: RetailCustomerGroup[];
  createdAt: string;
  createdBy: string;
}

export interface RetailVoucher {
  id: string;
  code: string;
  kind: 'COUPON' | 'GIFT_VOUCHER' | 'STORE_CREDIT';
  initialValueINR: number;
  balanceINR: number;
  minBillAmountINR?: number;
  expiryDate: string; // YYYY-MM-DD IST
  customerMobile?: string;
  status: 'ACTIVE' | 'REDEEMED' | 'EXPIRED';
  issuedAt: string;
  issuedBy: string;
  redemptions: Array<{
    billId: string;
    billNumber: string;
    amountUsedINR: number;
    date: string;
  }>;
}

export interface RetailLoyaltyPointLot {
  id: string;
  earnedDate: string;  // YYYY-MM-DD IST
  expiryDate: string;  // YYYY-MM-DD IST
  pointsEarned: number;
  pointsRemaining: number;
  billId?: string;
}

export interface RetailLoyaltyAccount {
  id: string; // Normalized 10-digit mobile
  mobile: string;
  customerName: string;
  consentGiven: boolean;
  anonymized?: boolean;
  anonymizedAt?: string;
  consentAt?: string;
  pointsBalance: number;
  lifetimeEarned: number;
  lifetimeBurned: number;
  lots: RetailLoyaltyPointLot[];
  updatedAt: string;
}

export interface AppliedOfferLineDetail {
  offerId: string;
  offerName: string;
  offerType: RetailOfferType;
  costBearer: RetailOfferCostBearer;
  discountINR: number;
  freeQty?: number;
  freeSkuId?: string;
  affectedSkuIds: string[];
}

export interface RetailMarginGuardWarning {
  skuId: string;
  skuName: string;
  purchasePrice: number;
  netUnitPrice: number;
  effectiveUnitAfterSubsidy: number;
  marginPercent: number;
  belowCost: boolean;
  message: string;
}

export interface OfferPerformanceSummary {
  offerId: string;
  offerName: string;
  offerType: RetailOfferType;
  costBearer: RetailOfferCostBearer;
  billsCount: number;
  salesDrivenINR: number;
  totalDiscountINR: number;
  shopBorneCostINR: number;
  partnerBorneCostINR: number;
  roiRatio: number;
}

export type RetailTenderMode =
  | 'CASH'
  | 'UPI'
  | 'CARD'
  | 'WALLET'
  | 'VOUCHER'
  | 'CHEQUE'
  | 'ADVANCE'
  | 'KHATA';

export interface RetailTenderLine {
  id: string;
  mode: RetailTenderMode;
  amountINR: number;
  // CASH
  cashTenderedINR?: number;
  cashChangeINR?: number;
  // UPI (Cashier confirms "Received" -> stays UNCONFIRMED until matched with bank statement!)
  upiType?: 'SHOP_QR' | 'BILL_QR';
  upiCashierConfirmed?: boolean;
  bankMatchStatus?: 'UNCONFIRMED' | 'MATCHED';
  upiRef?: string;
  // CARD (Shop's own EDC machine: ONLY amount, approvalCode & last 4 digits — NEVER full card # or CVV!)
  cardApprovalCode?: string;
  cardLast4Digits?: string;
  // WALLET / CHEQUE / VOUCHER / ADVANCE
  walletProvider?: string;
  referenceNo?: string;
  voucherCode?: string;
  chequeNumber?: string;
  chequeBankName?: string;
  chequeDate?: string;
  chequeStatus?: ChequeStatus;
}

export interface RetailPaymentRecord {
  id: string;
  billId?: string;
  billNumber?: string;
  outletId: string;
  tillId: string;
  date: string;
  createdAt: string;
  customerMobile?: string;
  customerName: string;
  totalBillAmountINR: number;
  tenders: RetailTenderLine[];
  totalPaidNowINR: number;
  khataCreditAddedINR: number;
  cashChangeReturnedINR: number;
  cashierUid: string;
  cashierName: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailKhataCustomer {
  id: string; // Normalized mobile or generated ID
  mobile: string;
  name: string;
  accountType: 'STANDARD' | 'MONTHLY_PAY_LATER';
  billingDayOfMonth?: number; // e.g. 1 or 5 for monthly pay-later accounts
  creditLimitINR: number;
  currentBalanceINR: number;
  unallocatedAdvanceINR: number;
  lastPaymentDate?: string;
  oldestUnpaidDueDate?: string;
  active: boolean;
  mobileConsentGiven?: boolean;
  mobileConsentAt?: string;
  anonymized?: boolean;
  anonymizedAt?: string;
  version?: number;
  createdAt: string;
}

export interface RetailKhataBillItem {
  billId: string;
  billNumber: string;
  date: string;
  dueDate: string;
  originalAmountINR: number;
  paidAmountINR: number;
  balanceDueINR: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'WRITTEN_OFF';
}

export interface RetailKhataLedgerEntry {
  id: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  date: string;
  createdAt: string;
  kind: 'CREDIT_BILL' | 'PAYMENT' | 'ADVANCE_BOOKING' | 'SETTLEMENT_DISCOUNT' | 'WRITE_OFF';
  amountINR: number;
  paymentMode?: RetailTenderMode;
  referenceNo?: string;
  allocatedBillIds?: string[];
  unallocatedAmountINR?: number;
  settlementDiscountINR?: number;
  exceptionNote?: string;
  runningBalanceINR: number;
  recordedBy: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}


// ===== PHASE 54: RETAILFLOW ORDER DESK & HOME DELIVERY =====

export type RetailOrderStatus =
  | 'RECEIVED'
  | 'PACKED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export type RetailOrderSource =
  | 'WHATSAPP_PASTE'
  | 'ANDROID_SHARE'
  | 'CATALOGUE_LINK'
  | 'PHONE_CALL'
  | 'REPEAT_ORDER';

export interface RetailOrderLineItem {
  skuId: string;
  skuName: string;
  qty: number;
  unit: string;
  unitPriceINR: number;
  lineTotalINR: number;
  status: 'OK' | 'OUT_OF_STOCK' | 'SUBSTITUTED';
  substituteSkuId?: string;
  substituteSkuName?: string;
  substituteUnitPriceINR?: number;
  note?: string;
  rawParsedLine?: string;
}

export interface RetailOrderAttachment {
  id: string;
  kind: 'PHOTO' | 'VOICE_NOTE';
  label: string;
  mimeType: string;
  dataUrl: string;
  createdAt: string;
}

export interface RetailOrder {
  id: string;
  orderNumber: string;
  outletId: string;
  date: string; // YYYY-MM-DD IST
  createdAt: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  areaName?: string;
  timeSlot?: string;
  source: RetailOrderSource;
  rawMessage?: string;
  lines: RetailOrderLineItem[];
  unmatchedLines: string[];
  subtotalINR: number;
  deliveryChargeINR: number;
  grandTotalINR: number;
  status: RetailOrderStatus;
  attachments: RetailOrderAttachment[];
  linkedBillId?: string;
  linkedBillNumber?: string;
  linkedDeliveryId?: string;
  notes?: string;
  createdBy: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailParserCorrection {
  phrase: string; // normalized lowercase customer phrase
  skuId: string;
  skuName: string;
  savedAt: string;
}

export interface RetailPublicCatalogueItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  priceINR: number;
  mrpINR: number;
}

export interface RetailPublicCataloguePayload {
  shopName: string;
  whatsappPhone: string;
  minOrderINR: number;
  items: RetailPublicCatalogueItem[];
}

export interface RetailDeliveryAreaRule {
  id: string;
  areaName: string;
  minOrderINR: number;
  chargeINR: number;
  freeDeliveryAboveINR: number;
}

export interface RetailDeliveryTimeSlot {
  id: string;
  label: string;
  startHHMM: string;
  endHHMM: string;
}

export interface RetailDeliveryLineOutcome {
  skuId: string;
  skuName: string;
  orderedQty: number;
  deliveredQty: number;
  rejectedQty: number;
  unitPriceINR: number;
  rejectionReason?: string;
}

export type RetailDeliveryStatus =
  | 'ASSIGNED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'PARTIAL_DELIVERED'
  | 'FAILED'
  | 'CANCELLED';

export type RetailDeliveryReconciliationStatus =
  | 'PENDING'
  | 'MATCHED_BILL_AND_PAYMENT'
  | 'SHORT_PAID'
  | 'CASH_HANDED_OVER';

export interface RetailDelivery {
  id: string;
  deliveryNumber: string;
  outletId: string;
  orderId: string;
  orderNumber: string;
  billId: string;
  billNumber: string;
  paymentId?: string;
  sequenceNo: number;
  date: string;
  timeSlot: string;
  areaName: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  assignedBoyUid: string;
  assignedBoyName: string;
  lines: RetailDeliveryLineOutcome[];
  originalBillAmountINR: number;
  deliveryChargeINR: number;
  adjustedPayableINR: number;
  collectedAmountINR: number;
  paymentMode?: 'CASH' | 'UPI' | 'KHATA';
  upiBankMatchStatus?: 'UNCONFIRMED' | 'MATCHED';
  status: RetailDeliveryStatus;
  podPhotoDataUrl?: string;
  podSignatureDataUrl?: string;
  failureReason?: string;
  reconciliationStatus: RetailDeliveryReconciliationStatus;
  handoverId?: string;
  updatedAt: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailDeliveryCashHandover {
  id: string;
  date: string;
  createdAt: string;
  deliveryBoyUid: string;
  deliveryBoyName: string;
  deliveryIds: string[];
  expectedCashINR: number;
  handedOverCashINR: number;
  varianceINR: number;
  receivedByManager: string;
  note?: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}


// ===== PHASE 55: RETAILFLOW PURCHASES, SCAN PURCHASE BILL (OCR) & STOCK CONTROL =====

export interface RetailSupplier {
  id: string;
  name: string;
  phone: string;
  gstin?: string;
  stateCode?: string;
  creditDays: number;
  leadTimeDays: number;
  address?: string;
  active: boolean;
  createdAt: string;
}

export interface RetailPurchaseLine {
  skuId: string;
  skuName: string;
  hsnCode: string;
  billedQty: number;
  freeQty: number; // Free goods / scheme qty
  receivedGoodQty: number;
  shortQty: number;
  damagedQty: number;
  unitRate: number; // Purchase rate before trade discount
  tradeDiscountPercent: number;
  gstRate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  mrp: number;
  previousPurchaseRate?: number;
  rateChangeINR?: number;
  rateChangePercent?: number;
  previousMrp?: number;
  mrpChanged?: boolean;
  currentSellingPrice?: number;
  marginOnCurrentPricePercent?: number;
  suggestedNewSellingPrice?: number;
  batchNumber?: string;
  expiryDate?: string; // YYYY-MM-DD
  shelfCode?: string;
}

export interface RetailPurchaseBill {
  id: string;
  supplierInvoiceNo: string;
  supplierId: string;
  supplierName: string;
  supplierGstin?: string;
  outletId: string;
  invoiceDate: string; // YYYY-MM-DD IST
  dueDate: string;     // YYYY-MM-DD IST
  supplyType: 'INTRA_STATE' | 'INTER_STATE';
  lines: RetailPurchaseLine[];
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  debitNoteDeductionINR: number;
  netPayableINR: number;
  amountPaidINR: number;
  balanceDueINR: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID';
  scanVerified?: boolean;
  scanSource?: PurchaseBillExtractorSource;
  irn?: string;
  linkedDebitNoteId?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailPurchaseDebitNote {
  id: string;
  debitNoteNumber: string;
  purchaseBillId: string;
  supplierInvoiceNo: string;
  supplierId: string;
  supplierName: string;
  date: string;
  reason: 'SHORT_RECEIPT' | 'DAMAGED_ON_ARRIVAL' | 'RATE_DIFFERENCE';
  items: Array<{
    skuId: string;
    skuName: string;
    shortQty: number;
    damagedQty: number;
    unitRate: number;
    taxableAmount: number;
    gstAmount: number;
    totalAmount: number;
  }>;
  totalDebitINR: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailExpiryDamageReturn {
  id: string;
  returnNumber: string;
  supplierId: string;
  supplierName: string;
  outletId: string;
  date: string;
  kind: 'EXPIRY' | 'DAMAGE';
  items: Array<{
    skuId: string;
    skuName: string;
    batchNumber?: string;
    expiryDate?: string;
    qty: number;
    unitCostINR: number;
    totalValueINR: number;
  }>;
  totalReturnValueINR: number;
  creditNoteStatus: 'PENDING_CN' | 'CN_RECEIVED' | 'ADJUSTED';
  supplierCreditNoteNo?: string;
  creditNoteAmountINR?: number;
  receivedDate?: string;
  createdBy: string;
  createdAt: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailSupplierPayment {
  id: string;
  voucherNumber: string;
  supplierId: string;
  supplierName: string;
  date: string;
  amountINR: number;
  mode: 'CASH' | 'UPI' | 'CHEQUE';
  referenceNo?: string;
  chequeNumber?: string;
  chequeDate?: string;
  matchedBillIds: string[];
  unallocatedINR: number;
  recordedBy: string;
  createdAt: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export interface RetailSupplierPriceHistoryPoint {
  date: string;
  supplierId: string;
  supplierName: string;
  invoiceNo: string;
  skuId: string;
  skuName: string;
  unitRate: number;
  tradeDiscountPercent: number;
  effectiveUnitCost: number;
  mrp: number;
}

export type PurchaseBillExtractorSource = 'EINVOICE_QR' | 'PDF_TEXT' | 'TESSERACT_OCR' | 'PAID_ADAPTER';
export type FieldConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ExtractedFieldValue<T> {
  value: T;
  confidence: FieldConfidenceLevel;
  note?: string;
}

export interface ExtractedPurchaseLine {
  id: string;
  rawDescription: string;
  matchedSkuId?: string;
  matchedSkuName?: string;
  matchedBy?: 'SUPPLIER_ALIAS' | 'SKU_NAME' | 'UNMATCHED';
  qty: number;
  freeQty: number;
  unitRate: number;
  mrp: number;
  gstRate: number;
  lineTotal: number;
  batchNumber?: string;
  expiryDate?: string;
  confidence: FieldConfidenceLevel;
}

export interface ExtractedPurchaseBillDraft {
  draftId: string;
  status: 'DRAFT' | 'CONFIRMED';
  source: PurchaseBillExtractorSource;
  sourceFileName?: string;
  sourcePreviewDataUrl?: string;
  rawExtractedText: string;
  supplierName: ExtractedFieldValue<string>;
  supplierGstin: ExtractedFieldValue<string> & { checksumValid: boolean };
  invoiceNo: ExtractedFieldValue<string>;
  invoiceDate: ExtractedFieldValue<string>;
  lines: ExtractedPurchaseLine[];
  extractedTaxableTotal: ExtractedFieldValue<number>;
  extractedTaxTotal: ExtractedFieldValue<number>;
  extractedGrandTotal: ExtractedFieldValue<number>;
  computedLinesPlusTaxTotal: number;
  mathDifferenceINR: number;
  mathValid: boolean;
  lowConfidenceFields: string[];
  irn?: string;
  createdAt: string;
}

export interface RetailSupplierItemAlias {
  id: string;
  supplierKey: string; // supplier GSTIN or normalized supplier name
  rawDescription: string; // normalized lowercase supplier item text
  skuId: string;
  skuName: string;
  savedAt: string;
}

export interface PurchaseBillExtractorAdapter {
  providerName: string;
  extractFromInput: (input: {
    fileName?: string;
    mimeType?: string;
    rawText?: string;
    imageDataUrl?: string;
    pdfBytes?: Uint8Array;
  }) => Promise<{
    ok: boolean;
    rawText?: string;
    structured?: Partial<ExtractedPurchaseBillDraft>;
    error?: string;
  }>;
}

export type RetailStockCountMode = 'MINI_10' | 'FULL_SHELF';

export interface RetailStockCountLine {
  skuId: string;
  skuName: string;
  shelfCode: string;
  systemQty: number;
  physicalQty: number;
  varianceQty: number; // physicalQty - systemQty
  unitCostINR: number;
  varianceValueINR: number;
  reason?: PhysicalCountReason;
  note?: string;
}

export interface RetailStockCountSession {
  id: string;
  mode: RetailStockCountMode;
  outletId: string;
  shelfFilter?: string;
  date: string;
  createdAt: string;
  lines: RetailStockCountLine[];
  totalVarianceValueINR: number;
  status: 'PENDING_APPROVAL' | 'APPROVED';
  countedByUid: string;
  countedByName: string;
  approvedByName?: string;
  approvedAt?: string;
  ownerSelfApproved?: boolean;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export type RetailStockAgeingBucket = '0_30' | '31_60' | '61_90' | '90_PLUS';
export type RetailDeadStockAction = 'CLEARANCE_DISCOUNT' | 'COMBO_BUNDLE' | 'SUPPLIER_RETURN' | 'HOLD';

export interface RetailStockAgeingRow {
  batchId: string;
  skuId: string;
  skuName: string;
  batchNumber: string;
  shelfCode: string;
  qtyAvailable: number;
  ageDays: number;
  bucket: RetailStockAgeingBucket;
  stockValueINR: number;
  suggestedAction: RetailDeadStockAction;
}

export interface RetailExpiryBucketSummary {
  bucket: 'EXPIRED' | '0_30_DAYS' | '31_60_DAYS' | '61_90_DAYS' | '90_PLUS_DAYS';
  labelEn: string;
  labelHinglish: string;
  batchCount: number;
  totalQty: number;
  totalValueINR: number;
  batches: Array<{
    batchId: string;
    skuId: string;
    skuName: string;
    batchNumber: string;
    expiryDate: string;
    daysLeft: number;
    qtyAvailable: number;
    valueINR: number;
  }>;
}

export interface RetailMissedSaleSummary {
  itemKey: string;
  itemName: string;
  askCount: number;
  totalRequestedQty: number;
  lastAskedDate: string;
}

export interface RetailReorderSuggestion {
  skuId: string;
  skuName: string;
  supplierId: string;
  supplierName: string;
  avgDailySales: number;
  leadTimeDays: number;
  currentStock: number;
  pendingOrderQty: number;
  suggestedOrderQty: number;
  estimatedUnitCostINR: number;
  estimatedLineTotalINR: number;
}

export interface RetailSupplierReorderDraft {
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  items: RetailReorderSuggestion[];
  totalEstimatedINR: number;
  whatsappUrl: string;
  whatsappMessage: string;
}

export interface RetailWastageShrinkageRow {
  reason: PhysicalCountReason | 'EXPIRY_RETURN' | 'DAMAGE_RETURN';
  incidentCount: number;
  totalQtyLost: number;
  totalLossValueINR: number;
}


// ===== PHASE 56: RETAILFLOW DAY CLOSE, BANK RECONCILIATION, REPORTS, MULTI-OUTLET & DISTRIBUTOR LINK =====

export interface RetailCashDenomination {
  denomination: 500 | 200 | 100 | 50 | 20 | 10 | 5 | 2 | 1;
  count: number;
}

export interface RetailQuickExpense {
  id: string;
  outletId: string;
  date: string;
  category: ExpenseCategory;
  description: string;
  amountINR: number;
  mode: 'CASH' | 'UPI';
  recordedBy: string;
  createdAt: string;
}

export interface RetailDayCloseRecord {
  id: string;
  outletId: string;
  tillId: string;
  shiftId?: string;
  date: string;
  openingFloatINR: number;
  cashSalesINR: number;
  cashCollectionsINR: number;
  cashExpensesINR: number;
  supplierCashPaymentsINR: number;
  ownerDrawingsINR: number;
  bankDepositsINR: number;
  cashWithDeliveryBoysINR: number;
  expectedCashINR: number;
  denominations: RetailCashDenomination[];
  countedCashINR: number;
  cashVarianceINR: number;
  varianceReason?: string;
  posUpiTotalINR: number;
  soundboxUpiTotalINR: number;
  upiVarianceINR: number;
  posCardTotalINR: number;
  edcSlipCardTotalINR: number;
  cardVarianceINR: number;
  locked: boolean;
  ownerSelfApproved: boolean;
  approvedByUid: string;
  approvedByName: string;
  lockedAt: string;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export type BankStatementFileFormat = 'CSV' | 'XLSX' | 'PDF_TEXT';

export type BankNarrationCategory =
  | 'UPI'
  | 'NEFT'
  | 'IMPS'
  | 'RTGS'
  | 'CARD_SETTLEMENT'
  | 'CASH_DEPOSIT'
  | 'BANK_CHARGE'
  | 'BANK_INTEREST'
  | 'OTHER';

export interface BankColumnMapping {
  bankAccountKey: string;
  dateCol: string;
  narrationCol: string;
  referenceCol?: string;
  debitCol: string;
  creditCol: string;
  balanceCol?: string;
  savedAt: string;
}

export interface BankStatementRow {
  id: string;
  rowHash: string;
  bankAccountKey: string;
  date: string;
  narration: string;
  extractedRef?: string;
  category: BankNarrationCategory;
  debitINR: number;
  creditINR: number;
  runningBalanceINR?: number;
  matchStatus: 'UNMATCHED' | 'SUGGESTED' | 'RECONCILED';
  matchedTargetType?:
    | 'POS_UPI'
    | 'POS_CARD_GROUP'
    | 'DAY_CLOSE_DEPOSIT'
    | 'CUSTOMER_RECEIPT'
    | 'SUPPLIER_PAYMENT'
    | 'BANK_CHARGE'
    | 'BANK_INTEREST'
    | 'MANUAL_ALLOCATION';
  matchedTargetIds?: string[];
  impliedChargeINR?: number;
  locked: boolean;
  reconciledBy?: string;
  reconciledAt?: string;
  auditNote?: string;
}

export interface BankNarrationRule {
  id: string;
  containsText: string;
  direction: 'DEBIT' | 'CREDIT' | 'BOTH';
  targetAccountCode: AccountCode;
  targetCategory: 'BANK_CHARGE' | 'BANK_INTEREST' | 'MANUAL_ALLOCATION';
  label: string;
  active: boolean;
  createdAt: string;
}

export interface BankReconLearningConfig {
  learningStartDate: string;
  learningDays: number;
  autoApproveExactAfterLearning: boolean;
}

export interface RetailOutletPriceOverride {
  outletId: string;
  skuId: string;
  overrideSellingPriceINR: number;
  updatedAt: string;
  updatedBy: string;
  version?: number;
}

export type RetailOutletTransferStatus = 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';

export interface RetailOutletTransferLine {
  skuId: string;
  skuName: string;
  sentQty: number;
  receivedQty?: number;
  unitCostINR: number;
}

export interface RetailOutletTransfer {
  id: string;
  transferNumber: string;
  fromOutletId: string;
  fromOutletName: string;
  toOutletId: string;
  toOutletName: string;
  date: string;
  lines: RetailOutletTransferLine[];
  totalValueINR: number;
  status: RetailOutletTransferStatus;
  createdBy: string;
  createdAt: string;
  confirmedBy?: string;
  confirmedAt?: string;
  discrepancyNote?: string;
  isWarehouseToShop?: boolean;
  syncStatus: 'LOCAL_ONLY' | 'SYNCED';
}

export type RetailLinkedOrderStage = 'ORDERED' | 'DELIVERED' | 'BILLED' | 'PAID';

export interface RetailDistributorLinkRecord {
  id: string;
  mode: 'SAME_TENANT_BOTH' | 'SEPARATE_DISTRIBUTOR_INVITE';
  inviteCode?: string;
  retailTenantId: string;
  retailShopName: string;
  distributorTenantId: string;
  distributorName: string;
  distributorPhone?: string;
  linkedAt: string;
  active: boolean;
}

export interface RetailLinkedDistributorOrder {
  id: string;
  linkId: string;
  salesOrderId: string;
  orderNumber: string;
  date: string;
  distributorName: string;
  itemCount: number;
  totalAmountINR: number;
  stage: RetailLinkedOrderStage;
  deliveredAt?: string;
  billedInvoiceNumber?: string;
  paidAt?: string;
}


// ===== PHASE 57: MULTI-DEVICE SAFETY (TILL REGISTRY, INDEXEDDB, ATOMIC SYNC, CHECKPOINTS & OPTIMISTIC LOCKING) =====

export interface RetailSeriesRegistryEntry {
  seriesPrefix: string;
  tillId: string;
  outletId: string;
  deviceFingerprint: string;
  claimedByUid: string;
  claimedByName: string;
  claimedAt: string;
}

export interface RetailConsolidatedStockMovementDoc {
  id: string;
  idempotencyKey: string;
  billId: string;
  billNumber: string;
  outletId: string;
  tillId: string;
  date: string;
  type: 'SALES_OUT' | 'SALES_RETURN_IN';
  lines: Array<{
    skuId: string;
    skuName: string;
    batchId: string;
    quantityDelta: number;
    unitCostINR: number;
  }>;
  totalQtyDelta: number;
  createdBy: string;
  createdAt: string;
}

export interface RetailTillCheckpoint {
  id: string;
  tillId: string;
  outletId: string;
  seriesPrefix: string;
  deviceFingerprint: string;
  lastBillSeq: number;
  lastBillNumber: string;
  lastBillDate: string;
  totalBillsSynced: number;
  totalSalesSyncedINR: number;
  reason: 'EVERY_10_BILLS' | 'SHIFT_CLOSE' | 'MANUAL_SYNC';
  updatedBy: string;
  updatedAt: string;
}

export type RetailAtomicSyncStatus = 'LOCAL_ONLY' | 'SYNCING' | 'SYNCED' | 'FAILED';

export interface RetailAtomicSyncBundle {
  idempotencyKey: string;
  tillId: string;
  outletId: string;
  billSeq: number;
  billDocId: string;
  bill: RetailBill;
  stockBatchDocId: string;
  stockBatchDoc: RetailConsolidatedStockMovementDoc;
  journalDocId: string;
  journalEntry: JournalEntry;
  checkpointDoc?: RetailTillCheckpoint;
  status: RetailAtomicSyncStatus;
  attempts: number;
  nextRetryAtMs: number;
  lastError?: string;
  createdAt: string;
  syncedAt?: string;
}

export interface RetailInMemorySummary {
  totalBillsCount: number;
  todayBillsCount: number;
  todaySalesINR: number;
  pendingSyncCount: number;
  syncingCount: number;
  failedSyncCount: number;
  syncedBillsCount: number;
  lastBillSeqByTill: Record<string, number>;
  lastUpdatedAt: string;
}

export interface RetailStorageHealth {
  engine: 'INDEXED_DB' | 'MEMORY_FALLBACK';
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  localBillCount: number;
  warningLevel: 'OK' | 'WARN' | 'CRITICAL';
  warningMessage?: string;
}

export interface OptimisticVersionConflict<T> {
  entityType: 'PRODUCT' | 'OUTLET_PRICE' | 'RETAILER' | 'KHATA_CUSTOMER';
  entityId: string;
  entityLabel: string;
  expectedVersion: number;
  serverVersion: number;
  serverRecord: T;
  localDraft: Partial<T>;
  messageEn: string;
  messageHinglish: string;
}


// ===== PHASE 59: RETAILFLOW HARDENING (AUDIT, PRIVACY, CRASH RECOVERY, DRY-RUN RESTORE & KIRANA DEMO) =====

export type RetailAuditActionType =
  | 'RETAIL_DISCOUNT'
  | 'RETAIL_VOID'
  | 'RETAIL_RETURN'
  | 'RETAIL_PRICE_CHANGE'
  | 'RETAIL_STOCK_ADJUSTMENT'
  | 'RETAIL_TILL_OPEN'
  | 'RETAIL_TILL_CLOSE'
  | 'RETAIL_PIN_FAILURE'
  | 'RETAIL_EXCEPTION'
  | 'RETAIL_CUSTOMER_EXPORT'
  | 'RETAIL_CUSTOMER_ERASE'
  | 'RETAIL_BACKUP_RESTORE';

export interface RetailAuditEntry {
  id: string;
  tenantId: string;
  outletId: string;
  tillId?: string;
  action: RetailAuditActionType;
  entityType: string;
  entityId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  reason: string;
  amountINR?: number;
  metadata?: Record<string, string | number | boolean>;
  idempotencyKey?: string;
  syncStatus?: 'LOCAL_ONLY' | 'SYNCING' | 'SYNCED' | 'FAILED';
  syncedAt?: string;
  createdAt: string;
}

export interface RetailCustomerPrivacyExport {
  schema: 'RETAILFLOW_CUSTOMER_DATA_EXPORT_V59';
  exportedAtIst: string;
  appVersion: string;
  mobile: string;
  customerName: string;
  consentGiven: boolean;
  consentAt?: string;
  loyaltyAccount: RetailLoyaltyAccount | null;
  khataAccount: RetailKhataCustomer | null;
  billsSummary: Array<{
    billNumber: string;
    billDate: string;
    grandTotal: number;
    paymentMode: PaymentMode;
    status: RetailBill['status'];
  }>;
}

export interface RetailCartCrashDraft {
  outletId: string;
  tillId: string;
  customerName: string;
  customerPhone: string;
  paymentMode: PaymentMode;
  priceTier: RetailPriceTier;
  items: Array<{
    skuId: string;
    qty: number;
    customUnitPriceInclusive?: number;
    mrpOverrideReason?: string;
    weightGrams?: number;
  }>;
  savedAtIst: string;
}

export interface RetailDayCloseCrashDraft {
  outletId: string;
  closeDate: string;
  openingFloat: number;
  cashSales: number;
  cashCollections: number;
  supplierCashPay: number;
  drawings: number;
  deposits: number;
  deliveryCash: number;
  posUpi: number;
  soundboxUpi: number;
  posCard: number;
  edcCard: number;
  denominations: RetailCashDenomination[];
  varianceReason: string;
  savedAtIst: string;
}

export interface RetailBackupDryRunReport {
  valid: boolean;
  schema: string;
  backupTenantId: string;
  exportedAtIst: string;
  checksumValid: boolean;
  billsInBackup: number;
  billsToAdd: number;
  billsAlreadyPresent: number;
  tillsInBackup: number;
  tillsToAdd: number;
  syncQueueItems: number;
  warnings: string[];
  errors: string[];
  canApply: boolean;
}


// ===== PHASE 61: DUAL-SITE TELEMETRY (DISTRIBUTIONFLOW + RETAILFLOW CLOUDFLARE PAGES SITES) =====

export type HostedSiteId = 'distributionflow' | 'retailflow';

export interface SiteUserActivityEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  lastSiteId: HostedSiteId;
  lastSiteOrigin: string;
  lastAppVersion: string;
  lastSeenAt: string;
}

export interface SiteTillActivityEntry {
  tillId: string;
  tillName: string;
  seriesPrefix: string;
  boundSiteId: HostedSiteId;
  boundSiteOrigin: string;
  lastSiteId: HostedSiteId;
  lastSiteOrigin: string;
  lastAppVersion: string;
  lastSeenAt: string;
  crossSiteConflict?: boolean;
}

export interface TenantSiteActivitySummary {
  appVersionBySite: Partial<Record<HostedSiteId, string>>;
  lastSeenAtBySite: Partial<Record<HostedSiteId, string>>;
  users: SiteUserActivityEntry[];
  tills: SiteTillActivityEntry[];
  updatedAt: string;
}


// ===== PHASE 62: OFFLINE-FIRST RETAILFLOW (PRE-CACHE MANIFEST, READINESS & SYNCED AUDIT QUEUE) =====

export interface RetailAuditQueueItem {
  idempotencyKey: string;
  docId: string;
  tillId: string;
  outletId: string;
  entry: RetailAuditEntry;
  status: 'LOCAL_ONLY' | 'SYNCING' | 'SYNCED' | 'FAILED';
  attempts: number;
  nextRetryAtMs: number;
  createdAt: string;
  syncedAt?: string;
  lastError?: string;
}

export interface OfflineCashierAssetItem {
  url: string;
  rawBytes: number;
  gzipBytes: number;
  category: 'shell' | 'counter' | 'returns' | 'receipt' | 'till' | 'dayclose' | 'sync' | 'worker' | 'i18n' | 'style' | 'asset';
}

export interface OfflineCashierManifest {
  schema: 'RETAILFLOW_OFFLINE_MANIFEST_V62';
  appVersion: string;
  buildMode: 'suite' | 'distributionflow' | 'retailflow';
  generatedAtIst: string;
  assetCount: number;
  totalRawBytes: number;
  totalGzipBytes: number;
  urls: string[];
  assets: OfflineCashierAssetItem[];
}

export interface OfflineReadinessReport {
  status: 'READY' | 'PARTIAL' | 'NOT_READY';
  cachedCount: number;
  totalCount: number;
  missingUrls: string[];
  totalGzipKb: number;
  swControlled: boolean;
  checkedAtIst: string;
  error?: string;
}


// ===== PHASE 64: REDESIGNED VENDOR CONSOLE (CUSTOMER 360, HEALTH, FAIR-USE, DUAL-ADMIN & SUPPORT TOOLS) =====

export interface TenantFairUseConfig {
  dailyReadLimit: number;
  dailyWriteLimit: number;
  softWarningEnabled: boolean;
  softWarningMessageEn?: string;
  softWarningMessageHinglish?: string;
  updatedAt?: string;
}

export interface TenantFairUseUsage {
  dateIso: string; // YYYY-MM-DD IST
  readsToday: number;
  writesToday: number;
}

export interface TenantSupportNote {
  id: string;
  text: string;
  authorName: string;
  authorRole?: VendorRole;
  createdAt: string; // IST
}

export type RiskyApprovalActionType = 'PRICE_CHANGE' | 'PLAN_DELETE' | 'KILL_SWITCH';

export interface VendorSecondAdminApproval {
  id: string;
  actionType: RiskyApprovalActionType;
  title: string;
  summary: string;
  targetId: string;
  targetName: string;
  reason: string;
  requestedByUid: string;
  requestedByName: string;
  requestedByRole: VendorRole;
  requestedAt: string; // IST
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  secondAdminUid?: string;
  secondAdminName?: string;
  secondAdminRole?: VendorRole;
  decidedAt?: string; // IST
  decisionNote?: string;
  payload?: Record<string, unknown>;
}

export interface VendorTargetedAnnouncement {
  id: string;
  titleEn: string;
  titleHinglish: string;
  messageEn: string;
  messageHinglish: string;
  targetTenantIds: string[]; // ['*'] for all customers, or explicit tenantIds
  createdByName: string;
  createdAt: string; // IST
  expiresAt?: string; // YYYY-MM-DD IST
}

export interface ScheduledMaintenanceNotice {
  id: string;
  startIst: string; // YYYY-MM-DDTHH:mm+05:30
  endIst: string;
  messageEn: string;
  messageHinglish: string;
  active: boolean;
  scheduledByName: string;
  updatedAt: string; // IST
}
