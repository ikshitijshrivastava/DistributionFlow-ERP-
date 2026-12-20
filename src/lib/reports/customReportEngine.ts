import { AppLanguage, UserProfile, UserRole } from '../../types/domain';
import { formatINR } from '../indianFormat';
import { round2 } from '../gstEngine';
import { generateDocumentId } from '../idGenerator';
import {
  applyRowSort,
  biText,
  ChartDatum,
  collapseTop10WithOthers,
  ComputedReport,
  diffDaysIso,
  isDateInRange,
  ReportChartSpec,
  ReportChartType,
  ReportDataset,
  ReportId,
  ReportTableColumn,
  ReportTableRow,
  SemanticTone
} from './reportTypes';
import {
  ConditionalColorRule,
  CustomCalculatedColumn,
  CustomChartColorTheme,
  CustomChartConfig,
  CustomFormulaPreset,
  CustomReportAudienceRole,
  CustomReportDataSource,
  CustomReportDefinition,
  CustomReportExecutionResult,
  CustomReportFilterConfig,
  DataSourceColumnDef,
  DataSourceSchema,
  PortableCustomReportFile,
  SuggestedChartOption
} from './customReportTypes';
import { addDaysIst, getIstDateIso, getIstWeekdayCode } from '../istDate';

// ===== 1. ROLE & COST/MARGIN PERMISSION GUARDS =====

const COST_PERMITTED_ROLES = new Set<UserRole>([
  'distributor_owner',
  'owner_accountant',
  'accountant',
  'sales_manager',
  'warehouse_manager',
  'principal_admin',
  'retail_owner',
  'retail_manager'
]);

const BUILDER_EDITOR_ROLES = new Set<UserRole>([
  'distributor_owner',
  'owner_accountant',
  'sales_manager',
  'accountant',
  'retail_owner',
  'retail_manager'
]);

export function canUserDesignCustomReports(user: UserProfile | null | undefined): boolean {
  return Boolean(user && user.active && BUILDER_EDITOR_ROLES.has(user.role));
}

export function canUserViewCostAndMargin(user: UserProfile | null | undefined): boolean {
  return Boolean(user && user.active && COST_PERMITTED_ROLES.has(user.role));
}

export function mapUserRoleToAudience(role: UserRole): CustomReportAudienceRole | null {
  if (role === 'distributor_owner' || role === 'owner_accountant' || role === 'retail_owner') return 'OWNER';
  if (role === 'sales_manager' || role === 'retail_manager') return 'MANAGER';
  if (role === 'accountant') return 'ACCOUNTANT';
  if (role === 'sales_rep') return 'FOS';
  return null;
}

export const COST_OR_MARGIN_FIELD_KEYS = new Set<string>([
  'costOfGoods',
  'grossMargin',
  'costValue',
  'itcTax',
  'balanceDue',
  'purchasePrice'
]);

export function doesCustomReportUseCostOrMargin(report: CustomReportDefinition): boolean {
  if (report.source === 'PURCHASES') return true;
  const schema = DATA_SOURCE_SCHEMAS[report.source];
  const isCostField = (fieldKey: string | undefined): boolean => {
    if (!fieldKey) return false;
    if (COST_OR_MARGIN_FIELD_KEYS.has(fieldKey)) return true;
    return Boolean(schema?.columns.find((c) => c.key === fieldKey)?.isCostOrMargin);
  };
  if (isCostField(report.metricField)) return true;
  if (isCostField(report.groupBy1) || isCostField(report.groupBy2)) return true;
  if ((report.selectedColumns ?? []).some((k) => isCostField(k))) return true;
  if (
    (report.calculatedColumns ?? []).some(
      (cc) => cc.preset === 'MARGIN_PCT' || cc.requiresCostPermission || isCostField(cc.fieldA) || isCostField(cc.fieldB)
    )
  ) {
    return true;
  }
  if ((report.charts ?? []).some((ch) => isCostField(ch.metricField))) return true;
  return false;
}

export function canUserViewCustomReport(
  user: UserProfile | null | undefined,
  report: CustomReportDefinition
): boolean {
  if (!user || !user.active) return false;
  if (user.role === 'distributor_owner' || user.role === 'owner_accountant') return true;
  const aud = mapUserRoleToAudience(user.role);
  if (!aud) return false;
  if (!report.allowedRoles.includes(aud)) return false;
  // Decide by ACTUAL columns & source used — NEVER trust an author-supplied flag!
  if (doesCustomReportUseCostOrMargin(report) && !canUserViewCostAndMargin(user)) return false;
  return true;
}

// ===== 2. ALL 8 DATA SOURCE SCHEMAS =====

export const DATA_SOURCE_SCHEMAS: Record<CustomReportDataSource, DataSourceSchema> = {
  SALES: {
    id: 'SALES',
    labelEn: 'Sales (GST Invoices)',
    labelHinglish: 'Sales (GST Bills)',
    dateField: 'date',
    defaultMetricField: 'grandTotal',
    defaultGroupBy: 'retailerName',
    columns: [
      { key: 'invoiceNumber', labelEn: 'Invoice #', labelHinglish: 'Bill नंबर', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'month', labelEn: 'Month', labelHinglish: 'महीना', kind: 'text', groupable: true },
      { key: 'fosName', labelEn: 'FOS', labelHinglish: 'FOS', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'beatName', labelEn: 'Beat', labelHinglish: 'Beat', kind: 'text', groupable: true },
      { key: 'retailerName', labelEn: 'Retailer', labelHinglish: 'ग्राहक', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'outletClass', labelEn: 'Outlet Class', labelHinglish: 'Outlet Class', kind: 'text', groupable: true },
      { key: 'productName', labelEn: 'Primary Product', labelHinglish: 'मुख्य आइटम', kind: 'text', groupable: true },
      { key: 'category', labelEn: 'Category', labelHinglish: 'श्रेणी', kind: 'text', groupable: true },
      { key: 'status', labelEn: 'Status', labelHinglish: 'स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'qty', labelEn: 'Qty Sold', labelHinglish: 'बिकी Qty', kind: 'number', aggregatable: true },
      { key: 'grandTotal', labelEn: 'Sales Amount', labelHinglish: 'Sales रकम', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'taxTotal', labelEn: 'GST Amount', labelHinglish: 'GST रकम', kind: 'currency', aggregatable: true },
      { key: 'discountTotal', labelEn: 'Discount', labelHinglish: 'छूट (Discount)', kind: 'currency', aggregatable: true },
      { key: 'targetAmount', labelEn: 'Monthly Target', labelHinglish: 'मासिक Target', kind: 'currency', aggregatable: true },
      { key: 'costOfGoods', labelEn: 'Cost (COGS)', labelHinglish: 'लागत (Cost)', kind: 'currency', aggregatable: true, isCostOrMargin: true },
      { key: 'grossMargin', labelEn: 'Gross Margin', labelHinglish: 'मुनाफा (Margin)', kind: 'currency', aggregatable: true, isCostOrMargin: true }
    ]
  },
  COLLECTIONS: {
    id: 'COLLECTIONS',
    labelEn: 'Collections & Cheques',
    labelHinglish: 'Payment वसूली और Cheques',
    dateField: 'date',
    defaultMetricField: 'amount',
    defaultGroupBy: 'mode',
    columns: [
      { key: 'referenceNo', labelEn: 'Receipt / Ref #', labelHinglish: 'रसीद नं.', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'month', labelEn: 'Month', labelHinglish: 'महीना', kind: 'text', groupable: true },
      { key: 'fosName', labelEn: 'Collected By (FOS)', labelHinglish: 'वसूली FOS', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'beatName', labelEn: 'Beat', labelHinglish: 'Beat', kind: 'text', groupable: true },
      { key: 'retailerName', labelEn: 'Retailer', labelHinglish: 'ग्राहक', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'mode', labelEn: 'Payment Mode', labelHinglish: 'माध्यम (Mode)', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Status', labelHinglish: 'स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'amount', labelEn: 'Collected Amount', labelHinglish: 'वसूली रकम', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'targetAmount', labelEn: 'Collection Target', labelHinglish: 'वसूली Target', kind: 'currency', aggregatable: true }
    ]
  },
  VISITS: {
    id: 'VISITS',
    labelEn: 'Field Visits & Outcomes',
    labelHinglish: 'Field Visits और Outcomes',
    dateField: 'date',
    defaultMetricField: 'orderAmount',
    defaultGroupBy: 'fosName',
    columns: [
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'month', labelEn: 'Month', labelHinglish: 'महीना', kind: 'text', groupable: true },
      { key: 'fosName', labelEn: 'FOS', labelHinglish: 'FOS', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'beatName', labelEn: 'Beat', labelHinglish: 'Beat', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'retailerName', labelEn: 'Retailer', labelHinglish: 'दुकान', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Outcome', labelHinglish: 'Outcome', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'noOrderReason', labelEn: 'No-Order Reason', labelHinglish: 'No-Order कारण', kind: 'text', groupable: true },
      { key: 'orderAmount', labelEn: 'Order Value', labelHinglish: 'Order रकम', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'collectionAmount', labelEn: 'Collection ₹', labelHinglish: 'वसूली ₹', kind: 'currency', aggregatable: true },
      { key: 'linesCount', labelEn: 'Lines Ordered', labelHinglish: 'आइटम Lines', kind: 'number', aggregatable: true }
    ]
  },
  CLAIMS: {
    id: 'CLAIMS',
    labelEn: 'Principal Claims',
    labelHinglish: 'Principal Claims',
    dateField: 'date',
    defaultMetricField: 'amount',
    defaultGroupBy: 'principalName',
    columns: [
      { key: 'claimNumber', labelEn: 'Claim #', labelHinglish: 'Claim नं.', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Submitted Date', labelHinglish: 'Submit तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'month', labelEn: 'Month', labelHinglish: 'महीना', kind: 'text', groupable: true },
      { key: 'principalName', labelEn: 'Principal', labelHinglish: 'Company', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'claimType', labelEn: 'Claim Type', labelHinglish: 'Claim प्रकार', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Status', labelHinglish: 'स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'amount', labelEn: 'Claimed Amount', labelHinglish: 'Claim रकम', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'settledAmount', labelEn: 'Settled Amount', labelHinglish: 'Settled रकम', kind: 'currency', aggregatable: true },
      { key: 'ageDays', labelEn: 'Age (Days)', labelHinglish: 'उम्र (दिन)', kind: 'number', aggregatable: true }
    ]
  },
  STOCK: {
    id: 'STOCK',
    labelEn: 'Stock & Batches',
    labelHinglish: 'Stock और Batches',
    dateField: 'date',
    defaultMetricField: 'qtyAvailable',
    defaultGroupBy: 'category',
    columns: [
      { key: 'productName', labelEn: 'Product', labelHinglish: 'आइटम', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'brand', labelEn: 'Brand', labelHinglish: 'Brand', kind: 'text', groupable: true },
      { key: 'category', labelEn: 'Category', labelHinglish: 'श्रेणी', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'rack', labelEn: 'Rack', labelHinglish: 'Rack', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'batchNumber', labelEn: 'Batch #', labelHinglish: 'Batch नं.', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Expiry Date', labelHinglish: 'Expiry तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Stock Health', labelHinglish: 'Stock स्थिति', kind: 'status', groupable: true },
      { key: 'qtyAvailable', labelEn: 'Qty On Hand', labelHinglish: 'मौजूदा Qty', kind: 'number', aggregatable: true, defaultSelected: true },
      { key: 'mrpValue', labelEn: 'Selling Value', labelHinglish: 'बिक्री मूल्य', kind: 'currency', aggregatable: true },
      { key: 'costValue', labelEn: 'Purchase Cost Value', labelHinglish: 'खरीद लागत मूल्य', kind: 'currency', aggregatable: true, isCostOrMargin: true }
    ]
  },
  PURCHASES: {
    id: 'PURCHASES',
    labelEn: 'Purchases & Supplier Bills',
    labelHinglish: 'खरीद और Supplier Bills',
    requiresCostPermission: true,
    dateField: 'date',
    defaultMetricField: 'grandTotal',
    defaultGroupBy: 'principalName',
    columns: [
      { key: 'invoiceNumber', labelEn: 'Supplier Bill #', labelHinglish: 'Supplier Bill नं.', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Bill Date', labelHinglish: 'Bill तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'month', labelEn: 'Month', labelHinglish: 'महीना', kind: 'text', groupable: true },
      { key: 'principalName', labelEn: 'Supplier', labelHinglish: 'Supplier', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Payment Status', labelHinglish: 'भुगतान स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'grandTotal', labelEn: 'Purchase Total', labelHinglish: 'खरीद रकम', kind: 'currency', aggregatable: true, isCostOrMargin: true, defaultSelected: true },
      { key: 'itcTax', labelEn: 'Input GST (ITC)', labelHinglish: 'Input GST (ITC)', kind: 'currency', aggregatable: true, isCostOrMargin: true },
      { key: 'balanceDue', labelEn: 'Balance Payable', labelHinglish: 'बकाया देय', kind: 'currency', aggregatable: true, isCostOrMargin: true }
    ]
  },
  RETAILERS: {
    id: 'RETAILERS',
    labelEn: 'Retailers & Credit',
    labelHinglish: 'Retailers और उधार Limit',
    dateField: 'date',
    defaultMetricField: 'outstandingBalance',
    defaultGroupBy: 'outletClass',
    columns: [
      { key: 'retailerName', labelEn: 'Retailer', labelHinglish: 'ग्राहक / दुकान', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'territory', labelEn: 'Territory', labelHinglish: 'एरिया', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'beatName', labelEn: 'Beat', labelHinglish: 'Beat', kind: 'text', groupable: true },
      { key: 'outletClass', labelEn: 'Outlet Class', labelHinglish: 'Outlet Class', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'channel', labelEn: 'Channel', labelHinglish: 'Channel', kind: 'text', groupable: true },
      { key: 'date', labelEn: 'Last Visit Date', labelHinglish: 'पिछली Visit', kind: 'date', groupable: true },
      { key: 'status', labelEn: 'Credit Health', labelHinglish: 'उधार स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'outstandingBalance', labelEn: 'Outstanding ₹', labelHinglish: 'बकाया उधार ₹', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'creditLimit', labelEn: 'Credit Limit ₹', labelHinglish: 'Credit Limit ₹', kind: 'currency', aggregatable: true, defaultSelected: true }
    ]
  },
  EXCEPTIONS: {
    id: 'EXCEPTIONS',
    labelEn: 'Exceptions & Overrides',
    labelHinglish: 'Exceptions और Overrides',
    dateField: 'date',
    defaultMetricField: 'amountINR',
    defaultGroupBy: 'exceptionType',
    columns: [
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'month', labelEn: 'Month', labelHinglish: 'महीना', kind: 'text', groupable: true },
      { key: 'exceptionType', labelEn: 'Exception Type', labelHinglish: 'Exception प्रकार', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'fosName', labelEn: 'Requested By', labelHinglish: 'स्टाफ नाम', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Status', labelHinglish: 'स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'reason', labelEn: 'Reason', labelHinglish: 'कारण', kind: 'text', defaultSelected: true },
      { key: 'amountINR', labelEn: 'Amount Flagged', labelHinglish: 'रकम ₹', kind: 'currency', aggregatable: true, defaultSelected: true }
    ]
  },
  POS_SALES: {
    id: 'POS_SALES',
    labelEn: 'POS Sales (RetailFlow Bills)',
    labelHinglish: 'POS Sales (RetailFlow Bills)',
    dateField: 'date',
    defaultMetricField: 'grandTotal',
    defaultGroupBy: 'paymentMode',
    columns: [
      { key: 'billNumber', labelEn: 'Bill #', labelHinglish: 'Bill नं.', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख़', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'outletId', labelEn: 'Outlet', labelHinglish: 'आउटलेट', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'cashierName', labelEn: 'Cashier', labelHinglish: 'कैशियर', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'paymentMode', labelEn: 'Tender Mode', labelHinglish: 'भुगतान प्रकार', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Status', labelHinglish: 'स्थिति', kind: 'status', groupable: true },
      { key: 'discountTotal', labelEn: 'Discount', labelHinglish: 'छूट', kind: 'currency', aggregatable: true },
      { key: 'grandTotal', labelEn: 'Bill Total', labelHinglish: 'कुल बिल ₹', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'costOfGoods', labelEn: 'Cost (COGS)', labelHinglish: 'लागत (Cost)', kind: 'currency', aggregatable: true, isCostOrMargin: true },
      { key: 'grossMargin', labelEn: 'Gross Margin', labelHinglish: 'मुनाफ़ा (Margin)', kind: 'currency', aggregatable: true, isCostOrMargin: true }
    ]
  },
  POS_PAYMENTS: {
    id: 'POS_PAYMENTS',
    labelEn: 'POS Payments (Split Tenders)',
    labelHinglish: 'POS Payments (भुगतान)',
    dateField: 'date',
    defaultMetricField: 'amountINR',
    defaultGroupBy: 'mode',
    columns: [
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख़', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'billNumber', labelEn: 'Bill #', labelHinglish: 'Bill नं.', kind: 'text', defaultSelected: true },
      { key: 'mode', labelEn: 'Tender Mode', labelHinglish: 'भुगतान माध्यम', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'bankMatchStatus', labelEn: 'Bank Match', labelHinglish: 'बैंक मिलान', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'amountINR', labelEn: 'Amount', labelHinglish: 'राशि ₹', kind: 'currency', aggregatable: true, defaultSelected: true }
    ]
  },
  POS_STOCK: {
    id: 'POS_STOCK',
    labelEn: 'POS Stock (Outlet Inventory)',
    labelHinglish: 'POS Stock (दुकान स्टॉक)',
    dateField: 'expiryDate',
    defaultMetricField: 'qtyAvailable',
    defaultGroupBy: 'warehouseId',
    columns: [
      { key: 'skuName', labelEn: 'Item', labelHinglish: 'आइटम', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'warehouseId', labelEn: 'Outlet / Shelf', labelHinglish: 'आउटलेट / शेल्फ', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'expiryDate', labelEn: 'Expiry Date', labelHinglish: 'एक्सपायरी', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'qtyAvailable', labelEn: 'Stock Qty', labelHinglish: 'स्टॉक मात्रा', kind: 'number', aggregatable: true, defaultSelected: true },
      { key: 'costValue', labelEn: 'Stock Cost Value', labelHinglish: 'स्टॉक लागत ₹', kind: 'currency', aggregatable: true, isCostOrMargin: true }
    ]
  },
  POS_DELIVERIES: {
    id: 'POS_DELIVERIES',
    labelEn: 'POS Home Deliveries',
    labelHinglish: 'POS होम डिलीवरी',
    dateField: 'date',
    defaultMetricField: 'collectedAmountINR',
    defaultGroupBy: 'assignedBoyName',
    columns: [
      { key: 'deliveryNumber', labelEn: 'Delivery #', labelHinglish: 'डिलीवरी नं.', kind: 'text', defaultSelected: true },
      { key: 'date', labelEn: 'Date', labelHinglish: 'तारीख़', kind: 'date', groupable: true, defaultSelected: true },
      { key: 'assignedBoyName', labelEn: 'Delivery Boy', labelHinglish: 'डिलीवरी बॉय', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'status', labelEn: 'Status', labelHinglish: 'स्थिति', kind: 'status', groupable: true, defaultSelected: true },
      { key: 'collectedAmountINR', labelEn: 'Collected ₹', labelHinglish: 'वसूली ₹', kind: 'currency', aggregatable: true, defaultSelected: true }
    ]
  },
  POS_CUSTOMER_CREDIT: {
    id: 'POS_CUSTOMER_CREDIT',
    labelEn: 'POS Customer Credit (Khata)',
    labelHinglish: 'POS ग्राहक उधार (खाता)',
    dateField: 'date',
    defaultMetricField: 'currentBalanceINR',
    defaultGroupBy: 'accountType',
    columns: [
      { key: 'customerName', labelEn: 'Customer', labelHinglish: 'ग्राहक', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'mobile', labelEn: 'Mobile', labelHinglish: 'मोबाइल', kind: 'text', defaultSelected: true },
      { key: 'accountType', labelEn: 'Account Type', labelHinglish: 'खाता प्रकार', kind: 'text', groupable: true, defaultSelected: true },
      { key: 'currentBalanceINR', labelEn: 'Balance Due', labelHinglish: 'बकाया ₹', kind: 'currency', aggregatable: true, defaultSelected: true },
      { key: 'creditLimitINR', labelEn: 'Credit Limit', labelHinglish: 'क्रेडिट लिमिट', kind: 'currency', aggregatable: true }
    ]
  }
};

export const FORMULA_PRESETS: ReadonlyArray<{
  preset: CustomFormulaPreset;
  labelEn: string;
  labelHinglish: string;
  exampleEn: string;
  format: 'INR' | 'PCT' | 'NUMBER';
  requiresCostPermission?: boolean;
}> = [
  { preset: 'RATIO_PCT', labelEn: 'A ÷ B × 100 (Achievement / %)', labelHinglish: 'A ÷ B × 100 (Achievement %)', exampleEn: 'Sales ÷ Target × 100', format: 'PCT' },
  { preset: 'PER_UNIT', labelEn: 'A ÷ B (Average / Ratio)', labelHinglish: 'A ÷ B (औसत / प्रति यूनिट)', exampleEn: 'Sales ÷ Qty', format: 'INR' },
  { preset: 'DIFFERENCE', labelEn: 'A − B (Gap / Net Difference)', labelHinglish: 'A − B (अंतर / नेट)', exampleEn: 'Claimed − Settled', format: 'INR' },
  { preset: 'SUM_AB', labelEn: 'A + B (Combined Total)', labelHinglish: 'A + B (कुल जोड़)', exampleEn: 'Sales + GST', format: 'INR' },
  { preset: 'MARGIN_PCT', labelEn: '(A − B) ÷ A × 100 (Margin %)', labelHinglish: '(A − B) ÷ A × 100 (Margin %)', exampleEn: '(Sales − Cost) ÷ Sales × 100', format: 'PCT', requiresCostPermission: true }
];

export const COLOR_THEMES: ReadonlyArray<{ id: CustomChartColorTheme; labelEn: string; labelHinglish: string; swatch: string }> = [
  { id: 'INDIGO', labelEn: 'Classic Indigo', labelHinglish: 'इंडिगो (नीला)', swatch: '#4f46e5' },
  { id: 'EMERALD', labelEn: 'Growth Emerald', labelHinglish: 'हरा (Emerald)', swatch: '#059669' },
  { id: 'AMBER', labelEn: 'Warm Amber', labelHinglish: 'सुनहरा (Amber)', swatch: '#d97706' },
  { id: 'SLATE', labelEn: 'Executive Slate', labelHinglish: 'स्लेट (Executive)', swatch: '#334155' },
  { id: 'HIGH_CONTRAST', labelEn: 'High Contrast (Print/B&W)', labelHinglish: 'हाई कॉन्ट्रास्ट (प्रिंट)', swatch: '#0f172a' }
];

export function getPermittedSourcesForUser(user: UserProfile | null | undefined): DataSourceSchema[] {
  const allowCost = canUserViewCostAndMargin(user);
  return Object.values(DATA_SOURCE_SCHEMAS).filter((s) => !s.requiresCostPermission || allowCost);
}

export function getPermittedColumnsForSource(
  source: CustomReportDataSource,
  user: UserProfile | null | undefined
): DataSourceColumnDef[] {
  const allowCost = canUserViewCostAndMargin(user);
  const schema = DATA_SOURCE_SCHEMAS[source] ?? DATA_SOURCE_SCHEMAS.SALES;
  return schema.columns.filter((c) => !c.isCostOrMargin || allowCost);
}

// ===== 3. ROW EXTRACTION + SPARK-SAFE DATE FILTERING + FOS OWN-DATA SCOPING =====

type FlatRow = Record<string, string | number>;

function buildRawRowsForSource(
  source: CustomReportDataSource,
  dataset: ReportDataset
): FlatRow[] {
  const retMap = new Map(dataset.retailers.map((r) => [r.id, r]));
  const skuMap = new Map(dataset.products.map((p) => [p.id, p]));
  const prinMap = new Map(dataset.principals.map((p) => [p.id, p]));

  // Map retailer -> beat + assigned FOS for clean cross-linking
  const retToBeat = new Map<string, { beatId: string; beatName: string; fosUid: string; fosName: string }>();
  for (const b of dataset.beats) {
    if (!b.active) continue;
    for (const rid of b.retailerIds) {
      if (!retToBeat.has(rid)) {
        retToBeat.set(rid, {
          beatId: b.id,
          beatName: b.name,
          fosUid: b.assignedFosUid,
          fosName: b.assignedFosName
        });
      }
    }
  }
  const fosTargetMap = new Map<string, { sales: number; coll: number }>();
  for (const t of dataset.targets) {
    fosTargetMap.set(t.salespersonUid, {
      sales: t.targetAmount,
      coll: t.collectionTargetAmount ?? t.targetAmount
    });
  }

  if (source === 'SALES') {
    return dataset.invoices
      .filter((i) => i.status !== 'CANCELLED')
      .map((inv) => {
        const ret = retMap.get(inv.retailerId);
        const beat = retToBeat.get(inv.retailerId);
        const firstLine = inv.lines[0];
        const firstSku = firstLine ? skuMap.get(firstLine.skuId) : undefined;
        const qty = inv.lines.reduce((s, l) => s + l.qty, 0);
        const disc = round2(inv.lines.reduce((s, l) => s + l.discountAmount, 0));
        const cogs = round2(
          inv.lines.reduce((s, l) => s + l.qty * (skuMap.get(l.skuId)?.purchasePrice ?? 0), 0)
        );
        const margin = round2(inv.totalTaxableValue - cogs);
        const tgt = beat ? (fosTargetMap.get(beat.fosUid)?.sales ?? 0) : 0;
        return {
          _id: inv.id,
          _fosUid: beat?.fosUid ?? 'owner',
          _beatId: beat?.beatId ?? '',
          _retailerId: inv.retailerId,
          _productId: firstLine?.skuId ?? '',
          _amount: inv.grandTotal,
          invoiceNumber: inv.invoiceNumber,
          date: inv.invoiceDate,
          month: inv.invoiceDate.slice(0, 7),
          fosName: beat?.fosName ?? 'Counter / Owner',
          beatName: beat?.beatName ?? 'Direct Counter',
          retailerName: inv.retailerName,
          outletClass: `Class ${ret?.outletClass ?? 'B'}`,
          productName: firstSku?.name ?? firstLine?.skuName ?? 'Mixed',
          category: firstSku?.category ?? 'General',
          status: inv.status,
          qty,
          grandTotal: inv.grandTotal,
          taxTotal: round2(inv.totalCgst + inv.totalSgst + inv.totalIgst + inv.totalCess),
          discountTotal: disc,
          targetAmount: tgt,
          costOfGoods: cogs,
          grossMargin: margin
        };
      });
  }

  if (source === 'COLLECTIONS') {
    return dataset.payments
      .filter((p) => p.reconciliationStatus !== 'REVERSED')
      .map((p) => {
        const ret = retMap.get(p.retailerId);
        const beat = retToBeat.get(p.retailerId);
        const fosUid = p.collectedByUid || beat?.fosUid || 'owner';
        return {
          _id: p.id,
          _fosUid: fosUid,
          _beatId: beat?.beatId ?? '',
          _retailerId: p.retailerId,
          _productId: '',
          _amount: p.amount,
          referenceNo: p.referenceNo,
          date: p.date,
          month: p.date.slice(0, 7),
          fosName: p.collectedBy || beat?.fosName || 'Owner',
          beatName: beat?.beatName ?? 'Direct',
          retailerName: ret?.name ?? p.retailerId,
          mode: p.mode,
          status: (p.mode === 'CHEQUE' ? (p.chequeStatus ?? p.reconciliationStatus) : p.reconciliationStatus) ?? 'RECONCILED',
          amount: p.amount,
          targetAmount: fosTargetMap.get(fosUid)?.coll ?? 0
        };
      });
  }

  if (source === 'VISITS') {
    return dataset.visits.map((v) => ({
      _id: v.id,
      _fosUid: v.salespersonUid,
      _beatId: v.beatId ?? '',
      _retailerId: v.retailerId,
      _productId: '',
      _amount: v.orderAmount ?? v.collectionAmount ?? 0,
      date: v.date,
      month: v.date.slice(0, 7),
      fosName: v.salespersonName || v.salespersonUid,
      beatName: v.beatName || 'Unassigned Beat',
      retailerName: v.retailerName,
      status: v.outcome ?? v.status,
      noOrderReason: v.noOrderReason ?? '—',
      orderAmount: v.orderAmount ?? 0,
      collectionAmount: v.collectionAmount ?? 0,
      linesCount: v.linesCount ?? 0
    }));
  }

  if (source === 'CLAIMS') {
    const todayIso = getIstDateIso();
    return dataset.claims.map((c) => {
      const dt = c.submittedDate || c.date;
      const age = c.status === 'SETTLED' || c.status === 'REJECTED' ? 0 : Math.max(0, diffDaysIso(dt, todayIso));
      return {
        _id: c.id,
        _fosUid: 'owner',
        _beatId: '',
        _retailerId: '',
        _productId: '',
        _amount: c.amount,
        claimNumber: c.claimNumber,
        date: dt,
        month: dt.slice(0, 7),
        principalName: prinMap.get(c.principalId)?.name ?? c.principalId,
        claimType: c.type,
        status: c.status,
        amount: c.amount,
        settledAmount: c.settledAmount ?? (c.status === 'SETTLED' ? c.amount : 0),
        ageDays: age
      };
    });
  }

  if (source === 'STOCK') {
    return dataset.batches.map((b) => {
      const sku = skuMap.get(b.skuId);
      const status = b.qtyAvailable <= 0 ? 'ZERO_OR_NEG' : b.qtyAvailable <= (sku?.reorderLevel ?? 10) ? 'LOW' : 'OK';
      return {
        _id: b.id,
        _fosUid: 'owner',
        _beatId: '',
        _retailerId: '',
        _productId: b.skuId,
        _amount: round2(b.qtyAvailable * (b.sellingPrice || sku?.sellingPrice || 0)),
        productName: sku?.name ?? b.skuId,
        brand: sku?.brand ?? 'General',
        category: sku?.category ?? 'General',
        rack: b.rackLocation ?? sku?.rackLocation ?? 'Unassigned',
        batchNumber: b.batchNumber,
        date: b.expiryDate,
        status,
        qtyAvailable: b.qtyAvailable,
        mrpValue: round2(b.qtyAvailable * (b.sellingPrice || sku?.sellingPrice || 0)),
        costValue: round2(b.qtyAvailable * (b.purchasePrice || sku?.purchasePrice || 0))
      };
    });
  }

  if (source === 'PURCHASES') {
    return dataset.purchaseInvoices.map((pi) => ({
      _id: pi.id,
      _fosUid: 'owner',
      _beatId: '',
      _retailerId: '',
      _productId: '',
      _amount: pi.grandTotal,
      invoiceNumber: pi.supplierInvoiceNo,
      date: pi.invoiceDate,
      month: pi.invoiceDate.slice(0, 7),
      principalName: pi.principalName,
      status: pi.status,
      grandTotal: pi.grandTotal,
      itcTax: round2(pi.cgstAmount + pi.sgstAmount + pi.igstAmount),
      balanceDue: pi.balanceDue
    }));
  }

  if (source === 'RETAILERS') {
    return dataset.retailers.map((r) => {
      const beat = retToBeat.get(r.id);
      const pct = r.creditLimit > 0 ? (r.outstandingBalance / r.creditLimit) * 100 : 0;
      const status = pct >= 90 ? 'OVER_90_PCT' : pct >= 70 ? 'WATCH' : 'SAFE';
      return {
        _id: r.id,
        _fosUid: beat?.fosUid ?? 'owner',
        _beatId: beat?.beatId ?? '',
        _retailerId: r.id,
        _productId: '',
        _amount: r.outstandingBalance,
        retailerName: r.name,
        territory: r.territory,
        beatName: beat?.beatName ?? 'Unassigned',
        outletClass: `Class ${r.outletClass ?? 'B'}`,
        channel: r.channel ?? 'KIRANA',
        date: r.lastVisitDate ?? '',
        status,
        outstandingBalance: r.outstandingBalance,
        creditLimit: r.creditLimit
      };
    });
  }

  if (source === 'POS_SALES') {
    return (dataset.retailBills ?? []).map((b) => {
      const cogs = round2(b.lines.reduce((s, ln) => s + (skuMap.get(ln.skuId)?.purchasePrice ?? 0) * ln.qty, 0));
      return {
        _id: b.id, _fosUid: b.cashierUid, _beatId: b.outletId, _retailerId: b.customerId ?? '', _productId: b.lines[0]?.skuId ?? '',
        _amount: b.grandTotal, billNumber: b.billNumber, date: b.billDate, outletId: b.outletId, cashierName: b.cashierName,
        paymentMode: b.paymentMode, status: b.status, discountTotal: b.totalDiscountINR, grandTotal: b.grandTotal,
        costOfGoods: cogs, grossMargin: round2(b.grandTotal - cogs)
      };
    });
  }

  if (source === 'POS_PAYMENTS') {
    const out: FlatRow[] = [];
    for (const p of dataset.retailPayments ?? []) {
      for (const t of p.tenders) {
        out.push({
          _id: `${p.id}_${t.id}`, _fosUid: p.cashierUid, _beatId: p.outletId, _retailerId: p.customerMobile ?? '', _productId: '',
          _amount: t.amountINR, date: p.date, billNumber: p.billNumber ?? p.id, mode: t.mode,
          bankMatchStatus: t.bankMatchStatus ?? 'MATCHED', amountINR: t.amountINR
        });
      }
    }
    return out;
  }

  if (source === 'POS_STOCK') {
    return dataset.batches.map((b) => {
      const sku = skuMap.get(b.skuId);
      const costVal = round2((b.purchasePrice > 0 ? b.purchasePrice : (sku?.purchasePrice ?? 0)) * b.qtyAvailable);
      return {
        _id: b.id, _fosUid: '', _beatId: b.warehouseId, _retailerId: '', _productId: b.skuId,
        _amount: costVal, skuName: sku?.name ?? b.skuId, warehouseId: b.warehouseId, expiryDate: b.expiryDate,
        date: b.expiryDate, qtyAvailable: b.qtyAvailable, costValue: costVal
      };
    });
  }

  if (source === 'POS_DELIVERIES') {
    return (dataset.retailDeliveries ?? []).map((d) => ({
      _id: d.id, _fosUid: d.assignedBoyUid, _beatId: d.outletId, _retailerId: d.customerPhone, _productId: '',
      _amount: d.collectedAmountINR, deliveryNumber: d.deliveryNumber, date: d.date,
      assignedBoyName: d.assignedBoyName, status: d.status, collectedAmountINR: d.collectedAmountINR
    }));
  }

  if (source === 'POS_CUSTOMER_CREDIT') {
    return (dataset.retailKhataCustomers ?? []).map((c) => ({
      _id: c.id, _fosUid: '', _beatId: '', _retailerId: c.id, _productId: '',
      _amount: c.currentBalanceINR, customerName: c.name, mobile: c.mobile, accountType: c.accountType,
      date: c.lastPaymentDate ?? c.createdAt.slice(0, 10), currentBalanceINR: c.currentBalanceINR, creditLimitINR: c.creditLimitINR
    }));
  }

  // EXCEPTIONS
  return dataset.exceptions.map((e) => ({
    _id: e.id,
    _fosUid: e.requestedByUid,
    _beatId: '',
    _retailerId: '',
    _productId: '',
    _amount: e.amountINR ?? 0,
    date: e.date,
    month: e.date.slice(0, 7),
    exceptionType: e.type,
    fosName: e.requestedBy,
    status: e.resolved ? 'RESOLVED' : e.status,
    reason: e.reason,
    amountINR: e.amountINR ?? 0
  }));
}

function applyCustomFilters(
  rawRows: FlatRow[],
  filters: CustomReportFilterConfig,
  user: UserProfile,
  overrideDateRange?: { fromDate: string; toDate: string }
): FlatRow[] {
  const fromDate = overrideDateRange ? overrideDateRange.fromDate : filters.fromDate;
  const toDate = overrideDateRange ? overrideDateRange.toDate : filters.toDate;
  const isFosOnly = user.role === 'sales_rep';

  return rawRows.filter((row) => {
    // Role isolation: FOS sees ONLY own data!
    if (isFosOnly && String(row._fosUid) !== user.uid) {
      return false;
    }
    if ((fromDate || toDate) && row.date) {
      if (!isDateInRange(String(row.date), fromDate, toDate)) return false;
    }
    if (!isFosOnly && filters.fosUid && filters.fosUid !== 'ALL' && String(row._fosUid) !== filters.fosUid) {
      return false;
    }
    if (filters.beatId && filters.beatId !== 'ALL' && String(row._beatId) !== filters.beatId) {
      return false;
    }
    if (filters.retailerId && filters.retailerId !== 'ALL' && String(row._retailerId) !== filters.retailerId) {
      return false;
    }
    if (filters.productId && filters.productId !== 'ALL' && String(row._productId) !== filters.productId) {
      return false;
    }
    if (filters.status && filters.status !== 'ALL' && String(row.status) !== filters.status) {
      return false;
    }
    const amt = Number(row._amount ?? 0);
    if (typeof filters.minAmount === 'number' && Number.isFinite(filters.minAmount) && amt < filters.minAmount) {
      return false;
    }
    if (typeof filters.maxAmount === 'number' && Number.isFinite(filters.maxAmount) && filters.maxAmount > 0 && amt > filters.maxAmount) {
      return false;
    }
    return true;
  });
}

function computePreviousDateRange(fromDate: string, toDate: string): { fromDate: string; toDate: string; label: string } | null {
  if (!fromDate || !toDate) return null;
  const spanDays = Math.max(1, diffDaysIso(fromDate, toDate) + 1);
  const pTo = addDaysIst(fromDate, -1);
  const pFrom = addDaysIst(pTo, -(spanDays - 1));
  return { fromDate: pFrom, toDate: pTo, label: `${pFrom}..${pTo}` };
}

// ===== 4. SAFE NO-CODE CALCULATED COLUMN EVALUATOR =====

export function evaluateCalculatedFormula(
  col: CustomCalculatedColumn,
  valA: number,
  valB: number,
  lang: AppLanguage
): { value: number; warning?: string } {
  const a = Number.isFinite(valA) ? valA : 0;
  const b = Number.isFinite(valB) ? valB : 0;

  if (col.preset === 'RATIO_PCT') {
    if (b === 0) {
      return {
        value: 0,
        warning: biText(lang, `"${col.label}": target/divisor is 0 on some rows (shown as 0%).`, `"${col.label}": कुछ लाइन्स में नीचे का मान 0 है (0% दिखाया गया)।`)
      };
    }
    return { value: round2((a / b) * 100) };
  }
  if (col.preset === 'PER_UNIT') {
    if (b === 0) {
      return {
        value: 0,
        warning: biText(lang, `"${col.label}": divisor is 0 on some rows (shown as 0).`, `"${col.label}": कुछ लाइन्स में भाग देने वाला मान 0 है (0 दिखाया गया)।`)
      };
    }
    return { value: round2(a / b) };
  }
  if (col.preset === 'MARGIN_PCT') {
    if (a === 0) {
      return {
        value: 0,
        warning: biText(lang, `"${col.label}": base amount is 0 on some rows (shown as 0%).`, `"${col.label}": कुछ लाइन्स में बेस रकम 0 है (0% दिखाया गया)।`)
      };
    }
    return { value: round2(((a - b) / a) * 100) };
  }
  if (col.preset === 'DIFFERENCE') {
    return { value: round2(a - b) };
  }
  return { value: round2(a + b) };
}

export function evaluateConditionalTone(
  value: number,
  rule: ConditionalColorRule
): { tone: SemanticTone; statusTag?: string } {
  if (!rule.enabled || rule.targetValue <= 0) {
    return { tone: 'info' };
  }
  const pct = (value / rule.targetValue) * 100;
  if (pct < rule.redBelowPct) return { tone: 'bad', statusTag: `<${rule.redBelowPct}%` };
  if (pct <= rule.greenAbovePct) return { tone: 'watch', statusTag: `${Math.round(pct)}%` };
  return { tone: 'good', statusTag: `>${rule.greenAbovePct}%` };
}

// ===== 5. SMART CHART SUGGESTION LOGIC (3 SMALL PREVIEWS) =====

export function suggestChartsForCustomData(input: {
  groupBy1: string;
  metricField: string;
  calculatedColumns: CustomCalculatedColumn[];
  conditionalColors: ConditionalColorRule;
  chartData: ChartDatum[];
  unit: ReportChartSpec['unit'];
  title: string;
  lang: AppLanguage;
}): SuggestedChartOption[] {
  const { groupBy1, metricField, calculatedColumns, conditionalColors, chartData, unit, title, lang } = input;
  const isTimeAxis = groupBy1 === 'date' || groupBy1 === 'month';
  const hasTargetComparison =
    conditionalColors.enabled ||
    metricField === 'targetAmount' ||
    calculatedColumns.some((c) => c.preset === 'RATIO_PCT');
  const hasLongLabels = chartData.some((d) => d.label.length > 14) || chartData.length > 6;
  const allNonNegative = chartData.every((d) => d.value >= 0);

  let orderedTypes: Array<{ type: ReportChartType; reasonEn: string; reasonHinglish: string }>;

  if (isTimeAxis) {
    orderedTypes = [
      { type: 'line', reasonEn: 'Time trend → Line chart', reasonHinglish: 'समय ट्रेंड → Line चार्ट' },
      { type: 'bar', reasonEn: 'Period comparison → Bar chart', reasonHinglish: 'अवधि तुलना → Bar चार्ट' },
      { type: 'donut', reasonEn: 'Period share → Donut chart', reasonHinglish: 'हिस्सा देखें → Donut चार्ट' }
    ];
  } else if (hasTargetComparison) {
    orderedTypes = [
      { type: 'progress_gauge', reasonEn: 'Target vs actual → Progress bars', reasonHinglish: 'Target बनाम असली → Progress बार' },
      { type: 'horizontal_bar', reasonEn: 'Clear ranking → Horizontal bar', reasonHinglish: 'साफ़ रैंकिंग → Horizontal बार' },
      { type: 'donut', reasonEn: 'Parts of whole → Donut chart', reasonHinglish: 'कुल हिस्सा → Donut चार्ट' }
    ];
  } else if (hasLongLabels) {
    orderedTypes = [
      { type: 'horizontal_bar', reasonEn: 'Long names → Horizontal bar', reasonHinglish: 'लंबे नाम → Horizontal बार' },
      { type: 'bar', reasonEn: 'Categories → Vertical bar', reasonHinglish: 'श्रेणी तुलना → Bar चार्ट' },
      { type: 'donut', reasonEn: 'Share of total → Donut chart', reasonHinglish: 'कुल का हिस्सा → Donut चार्ट' }
    ];
  } else if (allNonNegative && chartData.length >= 2 && chartData.length <= 6) {
    orderedTypes = [
      { type: 'bar', reasonEn: 'Categories → Bar chart', reasonHinglish: 'श्रेणियाँ → Bar चार्ट' },
      { type: 'donut', reasonEn: 'Parts of a whole → Donut chart', reasonHinglish: 'कुल का हिस्सा → Donut चार्ट' },
      { type: 'progress_gauge', reasonEn: 'Target tracking → Progress bars', reasonHinglish: 'लक्ष्य प्रोग्रेस → Progress बार' }
    ];
  } else {
    orderedTypes = [
      { type: 'bar', reasonEn: 'Categories → Bar chart', reasonHinglish: 'श्रेणियाँ → Bar चार्ट' },
      { type: 'horizontal_bar', reasonEn: 'Easy phone reading → Horizontal bar', reasonHinglish: 'फोन पर आसान → Horizontal बार' },
      { type: 'line', reasonEn: 'Sequence trend → Line chart', reasonHinglish: 'ट्रेंड देखें → Line चार्ट' }
    ];
  }

  return orderedTypes.slice(0, 3).map((opt, idx) => ({
    type: opt.type,
    reasonEn: opt.reasonEn,
    reasonHinglish: opt.reasonHinglish,
    previewSpec: {
      id: `preview-sugg-${idx}-${opt.type}`,
      type: opt.type,
      title,
      unit,
      gaugeMode: false,
      showValues: true,
      data: chartData.slice(0, 6)
    }
  }));
}

// ===== 6. MAIN CUSTOM REPORT EXECUTION ENGINE =====

export function executeCustomReport(
  rawDef: CustomReportDefinition,
  dataset: ReportDataset,
  lang: AppLanguage
): CustomReportExecutionResult {
  const allowCost = canUserViewCostAndMargin(dataset.user);
  const fosScopedOnly = dataset.user.role === 'sales_rep';
  const friendlyWarnings: string[] = [];

  // Enforce cost/margin stripping for unauthorized roles
  const schema = DATA_SOURCE_SCHEMAS[rawDef.source] ?? DATA_SOURCE_SCHEMAS.SALES;
  const permittedCols = getPermittedColumnsForSource(rawDef.source, dataset.user);
  const permittedColMap = new Map(permittedCols.map((c) => [c.key, c]));

  let costColumnsStrippedCount = 0;
  const safeSelectedColumns = rawDef.selectedColumns.filter((k) => {
    if (!permittedColMap.has(k)) {
      const orig = schema.columns.find((c) => c.key === k);
      if (orig?.isCostOrMargin) costColumnsStrippedCount += 1;
      return false;
    }
    return true;
  });
  if (safeSelectedColumns.length === 0) {
    permittedCols.filter((c) => c.defaultSelected).forEach((c) => safeSelectedColumns.push(c.key));
  }

  const safeCalcCols = rawDef.calculatedColumns.filter((cc) => {
    const usesCostField =
      cc.requiresCostPermission ||
      cc.preset === 'MARGIN_PCT' ||
      !permittedColMap.has(cc.fieldA) ||
      !permittedColMap.has(cc.fieldB);
    if (usesCostField && !allowCost) {
      costColumnsStrippedCount += 1;
      return false;
    }
    return true;
  });

  const safeMetricField = permittedColMap.has(rawDef.metricField)
    ? rawDef.metricField
    : (permittedCols.find((c) => c.aggregatable)?.key ?? schema.defaultMetricField);

  // Extract & filter rows (Spark-safe bounded scan)
  const allSourceRows =
    rawDef.source === 'PURCHASES' && !allowCost
      ? []
      : buildRawRowsForSource(rawDef.source, dataset);
  const filteredRows = applyCustomFilters(allSourceRows, rawDef.filters, dataset.user);
  const totalSourceRows = allSourceRows.length;
  const rowsScanned = filteredRows.length;

  if (rawDef.source === 'PURCHASES' && !allowCost) {
    friendlyWarnings.push(
      biText(
        lang,
        'Purchase cost data is hidden for your role.',
        'खरीद और लागत का डेटा आपके रोल के लिए सुरक्षित रूप से छुपाया गया है।'
      )
    );
  }
  if (costColumnsStrippedCount > 0) {
    friendlyWarnings.push(
      biText(
        lang,
        `${costColumnsStrippedCount} cost/margin column(s) were hidden based on your role permissions.`,
        `आपकी रोल अनुमति के अनुसार ${costColumnsStrippedCount} लागत/मार्जिन कॉलम छुपाए गए हैं।`
      )
    );
  }

  // Optional Previous Period Comparison
  const prevRange = computePreviousDateRange(rawDef.filters.fromDate, rawDef.filters.toDate);
  const prevFilteredRows = prevRange
    ? applyCustomFilters(allSourceRows, rawDef.filters, dataset.user, prevRange)
    : [];

  const metricColDef = permittedColMap.get(safeMetricField);
  const metricUnit: ReportChartSpec['unit'] =
    rawDef.aggregate === 'PCT_OF_TOTAL'
      ? 'PCT'
      : rawDef.aggregate === 'COUNT'
        ? 'COUNT'
        : metricColDef?.kind === 'currency'
          ? 'INR'
          : 'COUNT';

  const formatCellVal = (val: number, kind?: DataSourceColumnDef['kind'] | ReportChartSpec['unit'] | 'NUMBER'): string | number => {
    if (kind === 'currency' || kind === 'INR') return formatINR(val);
    if (kind === 'PCT') return `${round2(val)}%`;
    return round2(val);
  };

  let columns: ReportTableColumn[] = [];
  let rows: ReportTableRow[] = [];
  const prevValueByGroup = new Map<string, number>();

  const warningSet = new Set<string>();

  if (rawDef.groupBy1 && permittedColMap.has(rawDef.groupBy1)) {
    const g1Col = permittedColMap.get(rawDef.groupBy1)!;
    const g2Col = rawDef.groupBy2 && rawDef.groupBy2 !== rawDef.groupBy1 ? permittedColMap.get(rawDef.groupBy2) : undefined;

    const groupRows = (sourceRows: FlatRow[]) => {
      const map = new Map<string, { label: string; g1: string; g2?: string; items: FlatRow[] }>();
      for (const r of sourceRows) {
        const v1 = String(r[g1Col.key] ?? 'Other');
        const v2 = g2Col ? String(r[g2Col.key] ?? 'Other') : undefined;
        const key = g2Col ? `${v1} • ${v2}` : v1;
        const cur = map.get(key) ?? { label: key, g1: v1, g2: v2, items: [] };
        cur.items.push(r);
        map.set(key, cur);
      }
      return map;
    };

    const grouped = groupRows(filteredRows);
    const prevGrouped = groupRows(prevFilteredRows);

    const calcAgg = (items: FlatRow[], field: string, agg: CustomReportDefinition['aggregate'], grandTotal: number): number => {
      if (agg === 'COUNT') return items.length;
      const sum = round2(items.reduce((s, r) => s + Number(r[field] ?? 0), 0));
      if (agg === 'AVG') return items.length > 0 ? round2(sum / items.length) : 0;
      if (agg === 'PCT_OF_TOTAL') return grandTotal > 0 ? round2((sum / grandTotal) * 100) : 0;
      return sum;
    };

    const grandMetricSum = round2(filteredRows.reduce((s, r) => s + Number(r[safeMetricField] ?? 0), 0));
    const prevGrandSum = round2(prevFilteredRows.reduce((s, r) => s + Number(r[safeMetricField] ?? 0), 0));

    prevGrouped.forEach((grp, key) => {
      prevValueByGroup.set(key, calcAgg(grp.items, safeMetricField, rawDef.aggregate, prevGrandSum));
    });

    columns = [
      { key: 'group1', label: biText(lang, g1Col.labelEn, g1Col.labelHinglish) },
      ...(g2Col ? [{ key: 'group2', label: biText(lang, g2Col.labelEn, g2Col.labelHinglish) }] : []),
      { key: 'rowCount', label: biText(lang, 'Count', 'गिनती'), align: 'right' },
      {
        key: 'metric',
        label: `${biText(lang, metricColDef?.labelEn ?? safeMetricField, metricColDef?.labelHinglish ?? safeMetricField)} (${rawDef.aggregate})`,
        align: 'right'
      },
      ...safeCalcCols.map((cc) => ({ key: cc.id, label: cc.label, align: 'right' as const }))
    ];

    rows = Array.from(grouped.entries()).map(([key, grp]) => {
      const metricVal = calcAgg(grp.items, safeMetricField, rawDef.aggregate, grandMetricSum);
      const cond = evaluateConditionalTone(metricVal, rawDef.conditionalColors);

      const cells: Record<string, string | number> = {
        group1: grp.g1,
        ...(g2Col ? { group2: grp.g2 ?? '—' } : {}),
        rowCount: grp.items.length,
        metric: formatCellVal(metricVal, metricUnit)
      };

      for (const cc of safeCalcCols) {
        const sumA = round2(grp.items.reduce((s, r) => s + Number(r[cc.fieldA] ?? 0), 0));
        const sumB = cc.fieldB === '__COUNT__'
          ? grp.items.length
          : round2(grp.items.reduce((s, r) => s + Number(r[cc.fieldB] ?? 0), 0));
        const evalRes = evaluateCalculatedFormula(cc, sumA, sumB, lang);
        if (evalRes.warning) warningSet.add(evalRes.warning);
        cells[cc.id] = formatCellVal(evalRes.value, cc.format);
      }

      return {
        id: key,
        drillKey: key,
        sortValue: metricVal,
        sortLabel: key,
        tone: cond.tone,
        cells
      };
    });
  } else {
    // Detail ungrouped mode
    columns = [
      ...safeSelectedColumns.map((k) => {
        const def = permittedColMap.get(k)!;
        return {
          key: k,
          label: biText(lang, def.labelEn, def.labelHinglish),
          align: (def.kind === 'number' || def.kind === 'currency' ? 'right' : 'left') as 'left' | 'right'
        };
      }),
      ...safeCalcCols.map((cc) => ({ key: cc.id, label: cc.label, align: 'right' as const }))
    ];

    rows = filteredRows.map((r) => {
      const metricVal = Number(r[safeMetricField] ?? 0);
      const cond = evaluateConditionalTone(metricVal, rawDef.conditionalColors);
      const cells: Record<string, string | number> = {};
      for (const k of safeSelectedColumns) {
        const def = permittedColMap.get(k)!;
        const v = r[k];
        cells[k] = def.kind === 'currency' ? formatINR(Number(v ?? 0)) : (v ?? '—');
      }
      for (const cc of safeCalcCols) {
        const vA = Number(r[cc.fieldA] ?? 0);
        const vB = cc.fieldB === '__COUNT__' ? 1 : Number(r[cc.fieldB] ?? 0);
        const evalRes = evaluateCalculatedFormula(cc, vA, vB, lang);
        if (evalRes.warning) warningSet.add(evalRes.warning);
        cells[cc.id] = formatCellVal(evalRes.value, cc.format);
      }
      const lbl = String(r[safeSelectedColumns[0]] ?? r._id);
      return {
        id: String(r._id),
        drillKey: String(r._id),
        sortValue: metricVal,
        sortLabel: lbl,
        tone: cond.tone,
        cells
      };
    });
  }

  warningSet.forEach((w) => friendlyWarnings.push(w));
  const sortedRows = applyRowSort(rows, rawDef.sortBy);

  // Build up to 3 Charts (mini-dashboard!)
  const safeCharts = (rawDef.charts.length > 0 ? rawDef.charts : [{
    id: 'chart-1',
    title: rawDef.name || biText(lang, 'Custom Chart', 'कस्टम चार्ट'),
    type: 'bar' as const,
    metricField: safeMetricField,
    showValues: true,
    topN: 10,
    comparePreviousPeriod: false,
    colorTheme: 'INDIGO' as const
  }]).slice(0, 3);

  const buildDatumList = (cfg: CustomChartConfig): ChartDatum[] => {
    const rawData: ChartDatum[] = sortedRows.map((r) => {
      const cond = evaluateConditionalTone(r.sortValue, rawDef.conditionalColors);
      const prevVal = cfg.comparePreviousPeriod ? prevValueByGroup.get(r.drillKey) : undefined;
      return {
        id: r.id,
        label: r.sortLabel,
        value: r.sortValue,
        ...(typeof prevVal === 'number' ? { secondaryValue: prevVal } : {}),
        ...(rawDef.conditionalColors.enabled && rawDef.conditionalColors.targetValue > 0
          ? { maxValue: rawDef.conditionalColors.targetValue }
          : {}),
        valueLabel: metricUnit === 'INR'
          ? formatINR(r.sortValue)
          : metricUnit === 'PCT'
            ? `${round2(r.sortValue)}%`
            : String(round2(r.sortValue)),
        statusTag: cond.statusTag,
        tone: rawDef.conditionalColors.enabled ? cond.tone : r.tone,
        drillKey: r.drillKey,
        detailText: `${r.sortLabel}: ${metricUnit === 'INR' ? formatINR(r.sortValue) : r.sortValue}${typeof prevVal === 'number' ? ` (Prev: ${metricUnit === 'INR' ? formatINR(prevVal) : prevVal})` : ''}`
      };
    });
    return collapseTop10WithOthers(rawData, lang, Math.max(3, Math.min(20, cfg.topN || 10)));
  };

  const chartOutputs = safeCharts.map((cfg) => {
    const resolvedType: ReportChartType = cfg.type === 'table' ? 'bar' : cfg.type;
    const data = buildDatumList(cfg);
    const spec: ReportChartSpec = {
      id: `${rawDef.id}-${cfg.id}`,
      type: resolvedType,
      title: cfg.title || rawDef.name || biText(lang, 'Custom Chart', 'कस्टम चार्ट'),
      unit: metricUnit,
      showValues: cfg.showValues,
      colorTheme: cfg.colorTheme,
      ...(typeof cfg.targetLineValue === 'number' && cfg.targetLineValue > 0
        ? {
            referenceLineValue: cfg.targetLineValue,
            referenceLineLabel: `${biText(lang, 'Target', 'लक्ष्य')}: ${metricUnit === 'INR' ? formatINR(cfg.targetLineValue) : cfg.targetLineValue}`
          }
        : {}),
      ...(cfg.comparePreviousPeriod && prevRange
        ? { seriesLabels: [biText(lang, 'Selected Period', 'चुनी अवधि'), biText(lang, `Prev (${prevRange.label})`, `पिछली अवधि`)] as [string, string] }
        : {}),
      data
    };
    return { config: cfg, spec };
  });

  // Always compute 3 smart chart suggestions
  const suggestions = suggestChartsForCustomData({
    groupBy1: rawDef.groupBy1,
    metricField: safeMetricField,
    calculatedColumns: safeCalcCols,
    conditionalColors: rawDef.conditionalColors,
    chartData: chartOutputs[0]?.spec.data ?? [],
    unit: metricUnit,
    title: rawDef.name || biText(lang, 'Preview', 'प्रीव्यू'),
    lang
  });

  // Summary cards
  const totalVal = round2(sortedRows.reduce((s, r) => s + r.sortValue, 0));
  const avgVal = sortedRows.length > 0 ? round2(totalVal / sortedRows.length) : 0;
  const topRow = sortedRows[0];

  const summaryCards: ComputedReport['summaryCards'] = [
    {
      label: biText(lang, `Total (${rawDef.aggregate})`, `कुल (${rawDef.aggregate})`),
      value: metricUnit === 'INR' ? formatINR(totalVal) : metricUnit === 'PCT' ? `${totalVal}%` : String(totalVal),
      tone: 'info'
    },
    {
      label: biText(lang, 'Rows / Groups', 'कुल पंक्तियाँ'),
      value: String(sortedRows.length),
      sublabel: biText(lang, `${rowsScanned} scanned`, `${rowsScanned} स्कैन`),
      tone: 'neutral'
    },
    {
      label: biText(lang, 'Average', 'औसत'),
      value: metricUnit === 'INR' ? formatINR(avgVal) : metricUnit === 'PCT' ? `${avgVal}%` : String(avgVal),
      tone: 'good'
    },
    {
      label: biText(lang, 'Top Entry', 'सबसे ऊपर'),
      value: topRow ? topRow.sortLabel.slice(0, 18) : '—',
      sublabel: topRow ? String(topRow.cells.metric ?? formatINR(topRow.sortValue)) : undefined,
      tone: topRow?.tone ?? 'good'
    }
  ];

  const asComputedReport: ComputedReport = {
    id: 'owner_morning_brief',
    number: 99,
    categoryId: 'OWNER_CONTROL',
    title: rawDef.name || biText(lang, 'Custom Report', 'कस्टम रिपोर्ट'),
    subtitle: rawDef.description || biText(lang, `Custom ${schema.labelEn} report`, `कस्टम ${schema.labelHinglish} रिपोर्ट`),
    summaryCards,
    mainChart: chartOutputs[0].spec,
    secondaryChart: chartOutputs[1]?.spec,
    columns,
    rows: sortedRows,
    whatToDo: biText(
      lang,
      `Focus on top & red-flagged rows in "${rawDef.name || schema.labelEn}" and share a quick WhatsApp snapshot with your team.`,
      `"${rawDef.name || schema.labelHinglish}" में सबसे ऊपर और लाल अलर्ट वाली पंक्तियों पर ध्यान दें और टीम को WhatsApp करें।`
    ),
    howCalculated: biText(
      lang,
      `Source: ${schema.labelEn} (${rowsScanned} of ${totalSourceRows} rows scanned). Grouped by ${rawDef.groupBy1 || 'None'}${rawDef.groupBy2 ? ' → ' + rawDef.groupBy2 : ''}; Total = ${rawDef.aggregate}(${safeMetricField}).`,
      `डेटा स्रोत: ${schema.labelHinglish} (${rowsScanned}/${totalSourceRows} पंक्तियाँ स्कैन)। ग्रुप: ${rawDef.groupBy1 || 'कोई नहीं'}; कुल = ${rawDef.aggregate}(${safeMetricField})।`
    ),
    emptyStateMessage: biText(lang, 'No rows match your current filters — try widening the date range or tapping Load Older.', 'इन फ़िल्टर में कोई डेटा नहीं मिला — तारीख़ बढ़ाएँ या Load Older दबाएँ।'),
    emptyStateActionLabel: biText(lang, 'Go to Dashboard →', 'Dashboard खोलें →'),
    emptyStateTargetTab: 'dashboard',
    hasData: sortedRows.length > 0,
    dataCovered: (() => {
      const scannedDates = filteredRows
        .map((r) => String(r.date ?? '').slice(0, 10))
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      const fDate = rawDef.filters.fromDate || scannedDates[0] || getIstDateIso();
      const tDate = rawDef.filters.toDate || scannedDates[scannedDates.length - 1] || getIstDateIso();
      const rangeLbl = fDate === tDate ? fDate : `${fDate} → ${tDate}`;
      return {
        fromDate: fDate,
        toDate: tDate,
        dateRangeLabel: rangeLbl,
        recordsUsed: rowsScanned,
        recordUnitEn: rowsScanned === 1 ? 'record' : 'records',
        recordUnitHinglish: 'records',
        isPartialRange: rowsScanned < totalSourceRows,
        summaryLine: biText(
          lang,
          `Data covered: ${rangeLbl} • ${rowsScanned} of ${totalSourceRows} records used`,
          `कवर डेटा: ${rangeLbl} • ${rowsScanned} / ${totalSourceRows} records उपयोग हुए`
        )
      };
    })()
  };

  return {
    definition: {
      ...rawDef,
      selectedColumns: safeSelectedColumns,
      calculatedColumns: safeCalcCols,
      metricField: safeMetricField
    },
    columns,
    rows: sortedRows,
    charts: chartOutputs,
    suggestions,
    summaryCards,
    rowsScanned,
    totalSourceRows,
    previousPeriodLabel: prevRange?.label,
    friendlyWarnings,
    costColumnsStrippedCount,
    fosScopedOnly,
    asComputedReport
  };
}

// ===== 7. TEMPLATES FROM ALL 31 DEFAULT REPORTS =====

const TEMPLATE_SOURCE_MAP: Record<ReportId, {
  source: CustomReportDataSource;
  groupBy1: string;
  groupBy2?: string;
  metricField: string;
  chartType: CustomChartConfig['type'];
  aggregate?: CustomReportDefinition['aggregate'];
  targetLineValue?: number;
}> = {
  fos_daily_scorecard: { source: 'VISITS', groupBy1: 'fosName', metricField: 'orderAmount', chartType: 'horizontal_bar', aggregate: 'COUNT' },
  beat_adherence: { source: 'VISITS', groupBy1: 'beatName', metricField: 'orderAmount', chartType: 'bar', aggregate: 'COUNT' },
  target_vs_achievement: { source: 'SALES', groupBy1: 'fosName', metricField: 'grandTotal', chartType: 'progress_gauge' },
  strike_rate_no_order: { source: 'VISITS', groupBy1: 'noOrderReason', metricField: 'orderAmount', chartType: 'donut', aggregate: 'COUNT' },
  call_productivity_trend: { source: 'VISITS', groupBy1: 'date', metricField: 'linesCount', chartType: 'line', aggregate: 'AVG' },
  new_retailer_adds: { source: 'RETAILERS', groupBy1: 'territory', metricField: 'outstandingBalance', chartType: 'bar', aggregate: 'COUNT' },
  fos_incentive_statement: { source: 'SALES', groupBy1: 'fosName', metricField: 'grandTotal', chartType: 'bar' },
  attendance_market_time: { source: 'VISITS', groupBy1: 'fosName', groupBy2: 'date', metricField: 'linesCount', chartType: 'bar', aggregate: 'COUNT' },
  outlet_sales_drop: { source: 'SALES', groupBy1: 'retailerName', metricField: 'grandTotal', chartType: 'horizontal_bar' },
  lapsed_retailers: { source: 'RETAILERS', groupBy1: 'outletClass', metricField: 'outstandingBalance', chartType: 'donut', aggregate: 'COUNT' },
  product_brand_movers: { source: 'SALES', groupBy1: 'productName', metricField: 'grandTotal', chartType: 'horizontal_bar' },
  scheme_sales_benefit: { source: 'SALES', groupBy1: 'category', metricField: 'discountTotal', chartType: 'bar' },
  discount_below_cost: { source: 'SALES', groupBy1: 'date', metricField: 'discountTotal', chartType: 'line' },
  pending_claim_settlement: { source: 'CLAIMS', groupBy1: 'principalName', metricField: 'amount', chartType: 'bar' },
  claim_cycle_rejections: { source: 'CLAIMS', groupBy1: 'principalName', metricField: 'ageDays', chartType: 'bar', aggregate: 'AVG' },
  scheme_accrual_vs_settled: { source: 'CLAIMS', groupBy1: 'claimType', metricField: 'settledAmount', chartType: 'bar' },
  principal_net_position: { source: 'PURCHASES', groupBy1: 'principalName', metricField: 'balanceDue', chartType: 'bar' },
  outstanding_ageing: { source: 'RETAILERS', groupBy1: 'retailerName', metricField: 'outstandingBalance', chartType: 'horizontal_bar' },
  overdue_followup: { source: 'SALES', groupBy1: 'retailerName', metricField: 'grandTotal', chartType: 'bar' },
  cheque_register_report: { source: 'COLLECTIONS', groupBy1: 'status', metricField: 'amount', chartType: 'bar' },
  credit_limit_utilisation: { source: 'RETAILERS', groupBy1: 'retailerName', metricField: 'outstandingBalance', chartType: 'progress_gauge' },
  collection_efficiency_fos: { source: 'COLLECTIONS', groupBy1: 'fosName', metricField: 'amount', chartType: 'bar' },
  stock_days_of_cover: { source: 'STOCK', groupBy1: 'productName', metricField: 'qtyAvailable', chartType: 'bar', targetLineValue: 30 },
  expiry_near_expiry: { source: 'STOCK', groupBy1: 'date', metricField: 'mrpValue', chartType: 'bar' },
  fill_rate_delivery: { source: 'SALES', groupBy1: 'status', metricField: 'grandTotal', chartType: 'donut', aggregate: 'COUNT' },
  purchase_vs_sales: { source: 'PURCHASES', groupBy1: 'month', metricField: 'grandTotal', chartType: 'line' },
  stock_count_variance: { source: 'STOCK', groupBy1: 'rack', metricField: 'qtyAvailable', chartType: 'bar' },
  owner_morning_brief: { source: 'SALES', groupBy1: 'date', metricField: 'grandTotal', chartType: 'line' },
  exceptions_summary: { source: 'EXCEPTIONS', groupBy1: 'exceptionType', metricField: 'amountINR', chartType: 'bar', aggregate: 'COUNT' },
  day_close_cash_variance: { source: 'COLLECTIONS', groupBy1: 'date', metricField: 'amount', chartType: 'line' },
  gst_monthly_summary: { source: 'SALES', groupBy1: 'month', metricField: 'taxTotal', chartType: 'bar' }
};

export function createBlankCustomReport(
  user: UserProfile,
  source: CustomReportDataSource = 'SALES'
): CustomReportDefinition {
  const safeSource = source === 'PURCHASES' && !canUserViewCostAndMargin(user) ? 'SALES' : source;
  const schema = DATA_SOURCE_SCHEMAS[safeSource];
  const cols = getPermittedColumnsForSource(safeSource, user);
  const nowIso = new Date().toISOString();
  return {
    id: generateDocumentId('crpt'),
    name: '',
    description: '',
    source: safeSource,
    selectedColumns: cols.filter((c) => c.defaultSelected).map((c) => c.key),
    filters: {
      fromDate: '',
      toDate: '',
      fosUid: 'ALL',
      beatId: 'ALL',
      retailerId: 'ALL',
      productId: 'ALL',
      status: 'ALL'
    },
    groupBy1: schema.defaultGroupBy,
    groupBy2: '',
    aggregate: 'SUM',
    metricField: schema.defaultMetricField,
    sortBy: 'VALUE_DESC',
    calculatedColumns: [],
    conditionalColors: {
      enabled: false,
      targetValue: 50000,
      redBelowPct: 80,
      greenAbovePct: 100
    },
    charts: [
      {
        id: 'chart-1',
        title: `${schema.labelEn} Summary`,
        type: 'bar',
        metricField: schema.defaultMetricField,
        showValues: true,
        topN: 10,
        comparePreviousPeriod: false,
        colorTheme: 'INDIGO'
      }
    ],
    allowedRoles: ['OWNER', 'MANAGER'],
    containsCostOrMargin: Boolean(schema.requiresCostPermission),
    pinnedToHome: false,
    addedToMorningBrief: false,
    reminder: { enabled: false, frequency: 'WEEKLY', weekday: 'MON', timeHHMM: '09:00' },
    createdBy: user.displayName,
    createdByUid: user.uid,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

export function createCustomReportFromTemplate(
  templateId: ReportId,
  templateTitle: string,
  user: UserProfile
): CustomReportDefinition {
  const spec = TEMPLATE_SOURCE_MAP[templateId] ?? TEMPLATE_SOURCE_MAP.owner_morning_brief;
  const base = createBlankCustomReport(user, spec.source);
  return {
    ...base,
    name: `${templateTitle} (Custom)`,
    description: `Customized from default report template (${templateId})`,
    groupBy1: spec.groupBy1,
    groupBy2: spec.groupBy2 ?? '',
    aggregate: spec.aggregate ?? 'SUM',
    metricField: spec.metricField,
    baseTemplateId: templateId,
    charts: [
      {
        id: 'chart-1',
        title: templateTitle,
        type: spec.chartType,
        metricField: spec.metricField,
        showValues: true,
        topN: 10,
        comparePreviousPeriod: false,
        ...(spec.targetLineValue ? { targetLineValue: spec.targetLineValue } : {}),
        colorTheme: 'INDIGO'
      }
    ]
  };
}

// ===== 8. EXPORT / IMPORT PORTABLE REPORT DEFINITIONS BETWEEN BUSINESSES =====

export function exportCustomReportJson(def: CustomReportDefinition): string {
  const { id: _id, createdByUid: _uid, createdAt: _ca, updatedAt: _ua, ...portable } = def;
  const payload: PortableCustomReportFile = {
    schemaVersion: 'distributionflow_custom_report_v1',
    exportedAt: new Date().toISOString(),
    sourceApp: 'DistributionFlow-ERP',
    definition: {
      ...portable,
      // Reset tenant-specific filter IDs for clean cross-business portability
      filters: {
        ...portable.filters,
        fosUid: 'ALL',
        beatId: 'ALL',
        retailerId: 'ALL',
        productId: 'ALL'
      }
    }
  };
  return JSON.stringify(payload, null, 2);
}

export function importCustomReportJson(
  jsonText: string,
  user: UserProfile,
  lang: AppLanguage
): { ok: true; report: CustomReportDefinition } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    const raw = parsed?.schemaVersion === 'distributionflow_custom_report_v1' ? parsed.definition : parsed;
    if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || !raw.source || !(raw.source in DATA_SOURCE_SCHEMAS)) {
      return {
        ok: false,
        error: biText(
          lang,
          'Invalid report file. Please choose a DistributionFlow-ERP custom report JSON file.',
          'अमान्य रिपोर्ट फ़ाइल। कृपया सही DistributionFlow-ERP कस्टम रिपोर्ट JSON फ़ाइल चुनें।'
        )
      };
    }
    if (raw.source === 'PURCHASES' && !canUserViewCostAndMargin(user)) {
      return {
        ok: false,
        error: biText(
          lang,
          'Your role does not have permission to import purchase cost reports.',
          'आपके रोल को खरीद लागत वाली रिपोर्ट इम्पोर्ट करने की अनुमति नहीं है।'
        )
      };
    }
    const base = createBlankCustomReport(user, raw.source as CustomReportDataSource);
    const nowIso = new Date().toISOString();
    const report: CustomReportDefinition = {
      ...base,
      name: String(raw.name).trim().slice(0, 80) || 'Imported Custom Report',
      description: typeof raw.description === 'string' ? raw.description.slice(0, 180) : '',
      selectedColumns: Array.isArray(raw.selectedColumns) && raw.selectedColumns.length > 0 ? raw.selectedColumns : base.selectedColumns,
      filters: { ...base.filters, ...(raw.filters ?? {}) },
      groupBy1: typeof raw.groupBy1 === 'string' ? raw.groupBy1 : base.groupBy1,
      groupBy2: typeof raw.groupBy2 === 'string' ? raw.groupBy2 : '',
      aggregate: ['SUM', 'COUNT', 'AVG', 'PCT_OF_TOTAL'].includes(raw.aggregate) ? raw.aggregate : 'SUM',
      metricField: typeof raw.metricField === 'string' ? raw.metricField : base.metricField,
      sortBy: ['VALUE_DESC', 'VALUE_ASC', 'LABEL_ASC'].includes(raw.sortBy) ? raw.sortBy : 'VALUE_DESC',
      calculatedColumns: Array.isArray(raw.calculatedColumns) ? raw.calculatedColumns.slice(0, 5) : [],
      conditionalColors: raw.conditionalColors ? { ...base.conditionalColors, ...raw.conditionalColors } : base.conditionalColors,
      charts: Array.isArray(raw.charts) && raw.charts.length > 0 ? raw.charts.slice(0, 3) : base.charts,
      allowedRoles: Array.isArray(raw.allowedRoles) && raw.allowedRoles.length > 0 ? raw.allowedRoles : ['OWNER', 'MANAGER'],
      pinnedToHome: Boolean(raw.pinnedToHome),
      addedToMorningBrief: Boolean(raw.addedToMorningBrief),
      reminder: raw.reminder ?? base.reminder,
      createdBy: user.displayName,
      createdByUid: user.uid,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    return { ok: true, report };
  } catch {
    return {
      ok: false,
      error: biText(
        lang,
        'Could not read JSON file. Make sure the file is not corrupted.',
        'JSON फ़ाइल पढ़ी नहीं जा सकी। कृपया जाँच करें कि फ़ाइल सही है।'
      )
    };
  }
}

// ===== 9. IN-APP REPORT REMINDERS (DAILY / WEEKLY, ZERO EMAIL/CLOUD FUNCTIONS) =====

const REMINDER_OPENED_KEY_PREFIX = 'distflow_report_rem_opened_v35_';

export function markCustomReportReminderOpened(tenantId: string, reportId: string, todayIso?: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const dt = todayIso ? todayIso.slice(0, 10) : getIstDateIso();
    window.localStorage.setItem(`${REMINDER_OPENED_KEY_PREFIX}${tenantId}_${reportId}`, dt);
  } catch {
    // ignore storage errors
  }
}

export function getCustomReportLastOpenedDate(tenantId: string, reportId: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(`${REMINDER_OPENED_KEY_PREFIX}${tenantId}_${reportId}`);
  } catch {
    return null;
  }
}

export function getDueCustomReportReminders(
  reports: CustomReportDefinition[],
  user: UserProfile,
  todayIso?: string
): CustomReportDefinition[] {
  const dt = todayIso ? todayIso.slice(0, 10) : getIstDateIso();
  const todayCode = getIstWeekdayCode(dt);

  return reports.filter((r) => {
    if (!canUserViewCustomReport(user, r)) return false;
    if (!r.reminder?.enabled) return false;
    const lastOpened = getCustomReportLastOpenedDate(user.tenantId, r.id);
    if (lastOpened === dt) return false;
    if (r.reminder.frequency === 'DAILY') return true;
    return !r.reminder.weekday || r.reminder.weekday === todayCode;
  });
}

// ===== 10. DETERMINISTIC DEMO SAMPLE CUSTOM REPORTS =====

export const DEMO_CUSTOM_REPORTS: CustomReportDefinition[] = [
  {
    id: 'crpt-demo-01',
    name: 'FOS Monthly Sales vs Target (Mini-Dashboard)',
    description: 'Two-chart Owner & Manager review comparing FOS sales against monthly target with Achievement %',
    source: 'SALES',
    selectedColumns: ['fosName', 'retailerName', 'date', 'grandTotal', 'targetAmount'],
    filters: {
      fromDate: '',
      toDate: '',
      fosUid: 'ALL',
      beatId: 'ALL',
      retailerId: 'ALL',
      productId: 'ALL',
      status: 'ALL'
    },
    groupBy1: 'fosName',
    groupBy2: 'month',
    aggregate: 'SUM',
    metricField: 'grandTotal',
    sortBy: 'VALUE_DESC',
    calculatedColumns: [
      {
        id: 'calc-ach-pct',
        label: 'Achievement %',
        preset: 'RATIO_PCT',
        fieldA: 'grandTotal',
        fieldB: 'targetAmount',
        format: 'PCT'
      }
    ],
    conditionalColors: {
      enabled: true,
      targetValue: 50000,
      redBelowPct: 80,
      greenAbovePct: 100
    },
    charts: [
      {
        id: 'chart-1',
        title: 'Sales by FOS & Month (₹)',
        type: 'horizontal_bar',
        metricField: 'grandTotal',
        showValues: true,
        topN: 10,
        comparePreviousPeriod: false,
        targetLineValue: 50000,
        colorTheme: 'INDIGO'
      },
      {
        id: 'chart-2',
        title: 'Share of Billing',
        type: 'donut',
        metricField: 'grandTotal',
        showValues: true,
        topN: 10,
        comparePreviousPeriod: false,
        colorTheme: 'EMERALD'
      }
    ],
    allowedRoles: ['OWNER', 'MANAGER', 'FOS'],
    containsCostOrMargin: false,
    pinnedToHome: true,
    addedToMorningBrief: true,
    reminder: { enabled: true, frequency: 'DAILY', timeHHMM: '09:00' },
    createdBy: 'Rajesh Sharma (Demo)',
    createdByUid: 'demo-rec-distributor_owner',
    createdAt: '2026-12-10T09:00:00.000Z',
    updatedAt: '2026-12-15T09:00:00.000Z'
  },
  {
    id: 'crpt-demo-02',
    name: 'Owner Margin & Purchase Cost Audit',
    description: 'Owner-only cost and gross margin check per retailer (strictly hidden from FOS)',
    source: 'SALES',
    selectedColumns: ['retailerName', 'grandTotal', 'costOfGoods', 'grossMargin'],
    filters: {
      fromDate: '',
      toDate: '',
      fosUid: 'ALL',
      beatId: 'ALL',
      retailerId: 'ALL',
      productId: 'ALL',
      status: 'ALL'
    },
    groupBy1: 'retailerName',
    groupBy2: '',
    aggregate: 'SUM',
    metricField: 'grossMargin',
    sortBy: 'VALUE_DESC',
    calculatedColumns: [
      {
        id: 'calc-margin-pct',
        label: 'Margin %',
        preset: 'MARGIN_PCT',
        fieldA: 'grandTotal',
        fieldB: 'costOfGoods',
        format: 'PCT',
        requiresCostPermission: true
      }
    ],
    conditionalColors: {
      enabled: false,
      targetValue: 10000,
      redBelowPct: 80,
      greenAbovePct: 100
    },
    charts: [
      {
        id: 'chart-1',
        title: 'Gross Margin by Retailer (₹)',
        type: 'bar',
        metricField: 'grossMargin',
        showValues: true,
        topN: 10,
        comparePreviousPeriod: false,
        colorTheme: 'EMERALD'
      }
    ],
    allowedRoles: ['OWNER', 'ACCOUNTANT'],
    containsCostOrMargin: true,
    pinnedToHome: false,
    addedToMorningBrief: false,
    reminder: { enabled: false, frequency: 'WEEKLY', weekday: 'MON', timeHHMM: '10:00' },
    createdBy: 'Rajesh Sharma (Demo)',
    createdByUid: 'demo-rec-distributor_owner',
    createdAt: '2026-12-11T09:00:00.000Z',
    updatedAt: '2026-12-15T09:00:00.000Z'
  }
];
