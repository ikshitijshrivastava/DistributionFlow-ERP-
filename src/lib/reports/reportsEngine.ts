import { AppLanguage, SaasFeatureFlag, TenantOrganisation } from '../../types/domain';
import { hasEffectiveFeature } from '../ownerConsoleEngine';
import { computeFosAndSalesReport } from './reportsFosAndSales';
import { computeClaimsAndCollectionsReport } from './reportsClaimsAndCollections';
import { computeStockAndOwnerReport } from './reportsStockAndOwner';
import {
  ComputedReport,
  ReportCatalogItem,
  ReportDataset,
  ReportFilters,
  ReportId
} from './reportTypes';

export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
  // A. FOS productivity (1-8)
  { id: 'fos_daily_scorecard', number: 1, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'Daily FOS Scorecard', titleHinglish: 'दैनिक FOS Scorecard', keywords: ['fos', 'visits', 'scorecard', 'outcomes', 'daily'], emptyTargetTab: 'sfa' },
  { id: 'beat_adherence', number: 2, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'Beat Adherence & Coverage', titleHinglish: 'Beat पालन और कवरेज', keywords: ['beat', 'route', 'coverage', 'missed', 'outlets'], emptyTargetTab: 'sfa' },
  { id: 'target_vs_achievement', number: 3, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'Target vs Achievement', titleHinglish: 'Target बनाम Achievement', keywords: ['target', 'pace', 'sales', 'collection', 'new outlets'], emptyTargetTab: 'sfa' },
  { id: 'strike_rate_no_order', number: 4, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'Strike Rate & No-Order Reasons', titleHinglish: 'Strike Rate और No-Order कारण', keywords: ['strike', 'conversion', 'no order', 'reasons'], emptyTargetTab: 'sfa' },
  { id: 'call_productivity_trend', number: 5, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'Call Productivity Trend', titleHinglish: 'Call प्रोडक्टिविटी ट्रेंड', keywords: ['productivity', 'weekly', 'lines per call', 'lpc'], emptyTargetTab: 'sfa' },
  { id: 'new_retailer_adds', number: 6, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'New Retailer Adds', titleHinglish: 'नए Retailers और कन्वर्ज़न', keywords: ['new', 'retailer', 'conversion', 'acquisition'], emptyTargetTab: 'masters' },
  { id: 'fos_incentive_statement', number: 7, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'FOS Incentive Statement', titleHinglish: 'FOS Incentive स्टेटमेंट', keywords: ['incentive', 'commission', 'accelerator', 'payout'], emptyTargetTab: 'sfa' },
  { id: 'attendance_market_time', number: 8, categoryId: 'FOS_PRODUCTIVITY', titleEn: 'Attendance & Time-on-Market', titleHinglish: 'Attendance और मार्केट में समय', keywords: ['attendance', 'hours', 'day start', 'day end', 'leave'], emptyTargetTab: 'sfa' },

  // B. Sales and retailer (9-13)
  { id: 'outlet_sales_drop', number: 9, categoryId: 'SALES_RETAILER', titleEn: 'Outlet-Wise Sales & Drop >30%', titleHinglish: 'दुकान-वार Sales और 30%+ गिरावट', keywords: ['outlet', 'drop', 'top 10', 'retailer sales'], emptyTargetTab: 'billing' },
  { id: 'lapsed_retailers', number: 10, categoryId: 'SALES_RETAILER', titleEn: 'Lapsed Retailers (30/60/90d)', titleHinglish: 'रुके हुए Retailers (30/60/90 दिन)', keywords: ['lapsed', 'inactive', 'dormant', '30', '60', '90'], emptyTargetTab: 'masters' },
  { id: 'product_brand_movers', number: 11, categoryId: 'SALES_RETAILER', titleEn: 'Product & Brand Fast/Slow Movers', titleHinglish: 'Product व Brand (तेज़ और धीमे आइटम)', keywords: ['product', 'brand', 'fast', 'slow', 'movers', 'sku'], emptyTargetTab: 'masters' },
  { id: 'scheme_sales_benefit', number: 12, categoryId: 'SALES_RETAILER', titleEn: 'Scheme-Wise Sales & Benefit', titleHinglish: 'Scheme-वार Sales और दिया लाभ', keywords: ['scheme', 'free qty', 'benefit', 'discount', 'offer'], emptyTargetTab: 'schemes' },
  { id: 'discount_below_cost', number: 13, categoryId: 'SALES_RETAILER', titleEn: 'Discount & Below-Cost Sales', titleHinglish: 'Discount और लागत से कम बिक्री', keywords: ['discount', 'below cost', 'margin', 'exceptions'], emptyTargetTab: 'exceptions' },

  // C. Claims and principal management (14-17)
  { id: 'pending_claim_settlement', number: 14, categoryId: 'CLAIMS_PRINCIPAL', titleEn: 'Pending Claim Settlement', titleHinglish: 'बकाया Principal Claims (Ageing)', keywords: ['claim', 'pending', 'ageing', 'principal', 'settlement'], emptyTargetTab: 'principal' },
  { id: 'claim_cycle_rejections', number: 15, categoryId: 'CLAIMS_PRINCIPAL', titleEn: 'Claim Cycle Time & Rejections', titleHinglish: 'Claim समय और Rejections', keywords: ['cycle time', 'rejection', 'claims', 'days'], emptyTargetTab: 'principal' },
  { id: 'scheme_accrual_vs_settled', number: 16, categoryId: 'CLAIMS_PRINCIPAL', titleEn: 'Scheme Accrual vs Claimed vs Settled', titleHinglish: 'Scheme बनाम Claimed बनाम Settled', keywords: ['accrual', 'claimed', 'settled', 'scheme'], emptyTargetTab: 'principal' },
  { id: 'principal_net_position', number: 17, categoryId: 'CLAIMS_PRINCIPAL', titleEn: 'Principal-Wise Net Position', titleHinglish: 'Principal-वार नेट हिसाब', keywords: ['net position', 'payable', 'receivable', 'principal'], emptyTargetTab: 'principal' },

  // D. Collections and credit (18-22)
  { id: 'outstanding_ageing', number: 18, categoryId: 'COLLECTIONS_CREDIT', titleEn: 'Outstanding Ageing', titleHinglish: 'बकाया उधार Ageing', keywords: ['outstanding', 'ageing', 'udhaar', 'receivables'], emptyTargetTab: 'collections' },
  { id: 'overdue_followup', number: 19, categoryId: 'COLLECTIONS_CREDIT', titleEn: 'Overdue & Follow-Up', titleHinglish: 'Overdue और वसूली फॉलो-अप', keywords: ['overdue', 'follow up', 'whatsapp', 'call', 'due today'], emptyTargetTab: 'collections' },
  { id: 'cheque_register_report', number: 20, categoryId: 'COLLECTIONS_CREDIT', titleEn: 'Cheque Register', titleHinglish: 'Cheque रजिस्टर रिपोर्ट', keywords: ['cheque', 'pdc', 'post dated', 'bounced', 'cleared'], emptyTargetTab: 'collections' },
  { id: 'credit_limit_utilisation', number: 21, categoryId: 'COLLECTIONS_CREDIT', titleEn: 'Credit Limit Utilisation', titleHinglish: 'Credit Limit उपयोग', keywords: ['credit limit', 'utilisation', '90%', 'risk'], emptyTargetTab: 'masters' },
  { id: 'collection_efficiency_fos', number: 22, categoryId: 'COLLECTIONS_CREDIT', titleEn: 'Collection Efficiency by FOS', titleHinglish: 'FOS के अनुसार वसूली क्षमता', keywords: ['collection', 'efficiency', 'fos', 'daily'], emptyTargetTab: 'collections' },

  // E. Stock and supply (23-27)
  { id: 'stock_days_of_cover', number: 23, categoryId: 'STOCK_SUPPLY', titleEn: 'Stock Status & Days of Cover', titleHinglish: 'Stock स्थिति और Days of Cover', keywords: ['stock', 'days of cover', 'reorder', 'negative'], emptyTargetTab: 'inventory' },
  { id: 'expiry_near_expiry', number: 24, categoryId: 'STOCK_SUPPLY', titleEn: 'Expiry & Near-Expiry', titleHinglish: 'Expiry और जल्दी Expire Stock', keywords: ['expiry', 'near expiry', 'fefo', 'batches'], emptyTargetTab: 'inventory' },
  { id: 'fill_rate_delivery', number: 25, categoryId: 'STOCK_SUPPLY', titleEn: 'Fill Rate & Delivery Performance', titleHinglish: 'Fill Rate और डिलीवरी प्रदर्शन', keywords: ['fill rate', 'delivery', 'pod', 'partial', 'damaged'], emptyTargetTab: 'delivery' },
  { id: 'purchase_vs_sales', number: 26, categoryId: 'STOCK_SUPPLY', titleEn: 'Purchase vs Sales & Pending GRN', titleHinglish: 'खरीद बनाम बिक्री और बकाया GRN', keywords: ['purchase', 'sales', 'supplier', 'grn', 'po'], emptyTargetTab: 'procurement' },
  { id: 'stock_count_variance', number: 27, categoryId: 'STOCK_SUPPLY', titleEn: 'Stock Count Variance', titleHinglish: 'Stock गिनती का अंतर', keywords: ['variance', 'audit', 'rack', 'shortage', 'physical'], emptyTargetTab: 'stockAudit' },

  // F. Owner and control (28-31)
  { id: 'owner_morning_brief', number: 28, categoryId: 'OWNER_CONTROL', titleEn: 'Owner Morning Brief', titleHinglish: 'Owner मॉर्निंग ब्रीफ़', keywords: ['morning', 'brief', 'owner', 'pulse', 'yesterday'], emptyTargetTab: 'dashboard' },
  { id: 'exceptions_summary', number: 29, categoryId: 'OWNER_CONTROL', titleEn: 'Exceptions Summary', titleHinglish: 'Exceptions सारांश', keywords: ['exceptions', 'override', 'audit', 'user'], emptyTargetTab: 'exceptions' },
  { id: 'day_close_cash_variance', number: 30, categoryId: 'OWNER_CONTROL', titleEn: 'Day Close & Cash Variance', titleHinglish: 'Day Close और Cash अंतर', keywords: ['day close', 'cash', 'variance', 'reconciliation'], emptyTargetTab: 'dayClose' },
  { id: 'gst_monthly_summary', number: 31, categoryId: 'OWNER_CONTROL', titleEn: 'GST Monthly Summary', titleHinglish: 'मासिक GST सारांश', keywords: ['gst', 'itc', 'gstr1', 'gstr3b', 'payable', 'tax'], emptyTargetTab: 'erp' }
] as const;

export const DEFAULT_REPORT_FILTERS: ReportFilters = {
  fromDate: '',
  toDate: '',
  fosUid: 'ALL',
  beatId: 'ALL',
  retailerClass: 'ALL',
  category: 'ALL',
  sortBy: 'VALUE_DESC'
};

export function computeReport(
  reportId: ReportId,
  dataset: ReportDataset,
  filters: ReportFilters,
  lang: AppLanguage
): ComputedReport {
  const res =
    computeFosAndSalesReport(reportId, dataset, filters, lang) ||
    computeClaimsAndCollectionsReport(reportId, dataset, filters, lang) ||
    computeStockAndOwnerReport(reportId, dataset, filters, lang);

  if (res) return res;
  // Safe fallback to Morning Brief
  return computeStockAndOwnerReport('owner_morning_brief', dataset, filters, lang)!;
}

export function getReportFilterOptions(dataset: ReportDataset): {
  fosOptions: Array<{ uid: string; name: string }>;
  beatOptions: Array<{ id: string; name: string }>;
  categoryOptions: string[];
} {
  const fosMap = new Map<string, string>();
  dataset.teamMembers.forEach((m) => fosMap.set(m.uid, m.displayName));
  dataset.beats.forEach((b) => fosMap.set(b.assignedFosUid, b.assignedFosName));
  dataset.targets.forEach((t) => fosMap.set(t.salespersonUid, t.salespersonName));
  dataset.visits.forEach((v) => fosMap.set(v.salespersonUid, v.salespersonName || v.salespersonUid));
  dataset.attendance.forEach((a) => fosMap.set(a.salespersonUid, a.salespersonName));

  const fosOptions = Array.from(fosMap.entries()).map(([uid, name]) => ({ uid, name }));
  const beatOptions = dataset.beats.map((b) => ({ id: b.id, name: `${b.name} (${b.dayOfWeek})` }));
  const categoryOptions = Array.from(new Set(dataset.products.map((p) => p.category).filter(Boolean))).sort();

  return { fosOptions, beatOptions, categoryOptions };
}

export const REPORT_FEATURE_REQUIREMENT: Partial<Record<ReportId, SaasFeatureFlag>> = {
  fos_daily_scorecard: 'SFA_MOBILE',
  beat_adherence: 'SFA_MOBILE',
  target_vs_achievement: 'SFA_MOBILE',
  strike_rate_no_order: 'SFA_MOBILE',
  call_productivity_trend: 'SFA_MOBILE',
  new_retailer_adds: 'SFA_MOBILE',
  fos_incentive_statement: 'SFA_MOBILE',
  attendance_market_time: 'SFA_MOBILE',
  pending_claim_settlement: 'PRINCIPAL_PORTAL',
  claim_cycle_rejections: 'PRINCIPAL_PORTAL',
  scheme_accrual_vs_settled: 'PRINCIPAL_PORTAL',
  principal_net_position: 'PRINCIPAL_PORTAL',
  fill_rate_delivery: 'DELIVERY_POD',
  stock_count_variance: 'STOCK_AUDIT',
  gst_monthly_summary: 'GSTR1_FILING'
};

export function isReportLockedForTenant(
  reportId: ReportId,
  org: TenantOrganisation | null | undefined,
  isSuperAdmin: boolean = false
): SaasFeatureFlag | null {
  if (isSuperAdmin || !org) return null;
  if (!hasEffectiveFeature(org, 'REPORTS_HUB')) return 'REPORTS_HUB';
  const req = REPORT_FEATURE_REQUIREMENT[reportId];
  if (req && !hasEffectiveFeature(org, req)) return req;
  return null;
}
