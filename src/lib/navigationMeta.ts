import { AppLanguage } from '../types/domain';
import { AppTabId } from './helpIndex';

export type NavGroupId =
  | 'sales'
  | 'stock'
  | 'money'
  | 'field'
  | 'reports'
  | 'setup'
  | 'simple';

export interface NavGroupVisualMeta {
  id: NavGroupId;
  shortChipEn: string;
  shortChipHi: string;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi: string;
  headerBg: string;
  headerText: string;
  accentBar: string;
  dotColor: string;
  iconBoxBg: string;
  iconColor: string;
}

export const NAV_GROUP_META: Record<NavGroupId, NavGroupVisualMeta> = {
  simple: {
    id: 'simple',
    shortChipEn: 'Core',
    shortChipHi: 'मुख्य',
    titleEn: 'Daily Essentials',
    titleHi: 'रोज़मर्रा के मुख्य काम',
    subtitleEn: '5 core screens for everyday billing & stock',
    subtitleHi: 'बिलिंग, स्टॉक और वसूल के 5 ज़रूरी स्क्रीन',
    headerBg: 'bg-indigo-50/90',
    headerText: 'text-indigo-950',
    accentBar: 'border-l-indigo-600',
    dotColor: 'bg-indigo-600',
    iconBoxBg: 'bg-indigo-100',
    iconColor: 'text-indigo-700'
  },
  sales: {
    id: 'sales',
    shortChipEn: 'Sales',
    shortChipHi: 'बिक्री',
    titleEn: 'Daily Sales & Billing',
    titleHi: 'बिक्री और बिलिंग',
    subtitleEn: 'Bills, quick counter sale, customer orders & schemes',
    subtitleHi: 'GST बिल, क्विक सेल, ऑर्डर और स्कीम',
    headerBg: 'bg-indigo-50/90',
    headerText: 'text-indigo-950',
    accentBar: 'border-l-indigo-600',
    dotColor: 'bg-indigo-600',
    iconBoxBg: 'bg-indigo-100',
    iconColor: 'text-indigo-700'
  },
  stock: {
    id: 'stock',
    shortChipEn: 'Stock',
    shortChipHi: 'स्टॉक',
    titleEn: 'Purchase & Stock',
    titleHi: 'खरीद और गोदाम स्टॉक',
    subtitleEn: 'Buy bills, e-Invoice QR, FEFO batches & rack count',
    subtitleHi: 'खरीद बिल, e-Invoice QR, स्टॉक और गिनती',
    headerBg: 'bg-emerald-50/90',
    headerText: 'text-emerald-950',
    accentBar: 'border-l-emerald-600',
    dotColor: 'bg-emerald-600',
    iconBoxBg: 'bg-emerald-100',
    iconColor: 'text-emerald-700'
  },
  money: {
    id: 'money',
    shortChipEn: 'Money',
    shortChipHi: 'खाता',
    titleEn: 'Money & Accounts',
    titleHi: 'वसूली, खाता और हिसाब',
    subtitleEn: 'Collections, party khata, vendor dues & P&L books',
    subtitleHi: 'वसूली, पार्टी खाता, उधार और नफा-नुकसान',
    headerBg: 'bg-amber-50/90',
    headerText: 'text-amber-950',
    accentBar: 'border-l-amber-600',
    dotColor: 'bg-amber-600',
    iconBoxBg: 'bg-amber-100',
    iconColor: 'text-amber-700'
  },
  field: {
    id: 'field',
    shortChipEn: 'Field',
    shortChipHi: 'फील्ड',
    titleEn: 'Field Team & Delivery',
    titleHi: 'फील्ड सेल्स और डिलीवरी',
    subtitleEn: 'Beat visits, offline orders, van dispatch & POD',
    subtitleHi: 'दुकान विजिट, ऑफलाइन ऑर्डर और डिलीवरी',
    headerBg: 'bg-sky-50/90',
    headerText: 'text-sky-950',
    accentBar: 'border-l-sky-600',
    dotColor: 'bg-sky-600',
    iconBoxBg: 'bg-sky-100',
    iconColor: 'text-sky-700'
  },
  reports: {
    id: 'reports',
    shortChipEn: 'Reports',
    shortChipHi: 'रिपोर्ट',
    titleEn: 'Reports, GST & Brands',
    titleHi: 'रिपोर्ट, टैली और ब्रांड',
    subtitleEn: 'BI analytics, Tally XML, GSTR-1 & principal claims',
    subtitleHi: 'बिज़नेस रिपोर्ट, टैली, GSTR-1 और कंपनी क्लेम',
    headerBg: 'bg-violet-50/90',
    headerText: 'text-violet-950',
    accentBar: 'border-l-violet-600',
    dotColor: 'bg-violet-600',
    iconBoxBg: 'bg-violet-100',
    iconColor: 'text-violet-700'
  },
  setup: {
    id: 'setup',
    shortChipEn: 'Setup',
    shortChipHi: 'सेटिंग्स',
    titleEn: 'Setup, Controls & Help',
    titleHi: 'मास्टर्स, नियम और मदद',
    subtitleEn: 'Parties, items, exceptions, team, GST settings & backup',
    subtitleHi: 'पार्टी/आइटम, अपवाद, स्टाफ, बैकअप और मदद',
    headerBg: 'bg-slate-100/95',
    headerText: 'text-slate-900',
    accentBar: 'border-l-slate-700',
    dotColor: 'bg-slate-600',
    iconBoxBg: 'bg-slate-200/80',
    iconColor: 'text-slate-700'
  }
};

export interface ScreenMicroHelp {
  en: string;
  hi: string;
}

export const SCREEN_MICRO_HELP: Record<AppTabId, ScreenMicroHelp> = {
  dashboard: { en: "Today's summary & To-Fix tasks", hi: 'आज का सारांश और ज़रूरी काम' },
  billing: { en: 'GST bills, Quick Sale, PDF & WhatsApp', hi: 'GST बिल, क्विक सेल और PDF' },
  orders: { en: 'Customer orders & convert to bill', hi: 'ग्राहक ऑर्डर और बिल बनाएं' },
  schemes: { en: 'Discounts, free qty & godown transfer', hi: 'स्कीम, फ्री माल और ट्रांसफर' },
  procurement: { en: 'Quick buy bill, e-Invoice QR & GRN', hi: 'खरीद बिल, QR स्कैन और GRN' },
  inventory: { en: 'Live stock, expiry & reorder alerts', hi: 'स्टॉक, एक्सपायरी और कम माल' },
  stockAudit: { en: 'Physical count by rack & adjust', hi: 'रैक अनुसार गिनती और सुधार' },
  collections: { en: 'Receive money, Cheque Register & WhatsApp', hi: 'पेमेंट वसूली, चेक रजिस्टर और रिमाइंडर' },
  dayClose: { en: 'Cash in hand vs system, UPI & lock day', hi: 'दिन की क्लोज़िंग, नकद मिलान और लॉक' },
  ledger: { en: 'Customer khata & bill statement', hi: 'ग्राहक खाता और बकाया स्टेटमेंट' },
  payables: { en: 'Supplier bills, ITC & GSTR-3B', hi: 'सप्लायर बिल, ITC और भुगतान' },
  cashbook: { en: 'Daily cash flow, expenses & P&L', hi: 'रोज़ का कैशबुक और खर्च' },
  accounting: { en: 'Journal, Trial Balance & Bank Recon', hi: 'जर्नल, ट्रायल बैलेंस और बैंक' },
  sfa: { en: 'Beat plan, check-in & offline orders', hi: 'दुकान विजिट और ऑफलाइन ऑर्डर' },
  delivery: { en: 'Van dispatch, signature POD & cash', hi: 'वैन डिलीवरी, साइन और नकद' },
  analytics: { en: 'Sales trends, margins & KPIs', hi: 'बिक्री और मुनाफे की रिपोर्ट' },
  erp: { en: 'Tally XML, SAP CSV & GSTR-1 export', hi: 'टैली XML और GSTR-1 फाइलिंग' },
  principal: { en: 'Brand claims & principal dashboard', hi: 'कंपनी क्लेम और ब्रांड पोर्टल' },
  masters: { en: 'Customers, suppliers, items & racks', hi: 'ग्राहक, सप्लायर और आइटम' },
  exceptions: { en: 'Approve overrides & monthly report', hi: 'अपवाद मंज़ूरी और मासिक रिपोर्ट' },
  settings: { en: 'Company GSTIN, UPI, bank & approval rules', hi: 'कंपनी GSTIN, UPI, बैंक और नियम' },
  team: { en: 'Staff roles & 12-char invite codes', hi: 'स्टाफ रोल और इनवाइट कोड' },
  saas: { en: 'Backup JSON, restore & plan key', hi: 'बैकअप, रिस्टोर और प्लान' },
  audit: { en: 'Read-only security activity trail', hi: 'सुरक्षा और गतिविधि लॉग' },
  help: { en: 'Guides, FAQs & raise support ticket', hi: 'मदद गाइड और सपोर्ट टिकट' },
  ownerConsole: { en: 'SaaS tenants, keys & vendor ops', hi: 'SaaS टेनेंट और लाइसेंस कंट्रोल' }
};

export function inferGroupIdFromTitle(title: string): NavGroupId {
  const lower = title.toLowerCase();
  if (lower.includes('simple') || lower.includes('essential')) return 'simple';
  if (lower.includes('sale') || lower.includes('billing') || lower.includes('बिक्री')) return 'sales';
  if (lower.includes('purchase') || lower.includes('stock') || lower.includes('खरीद') || lower.includes('स्टॉक')) return 'stock';
  if (lower.includes('money') || lower.includes('account') || lower.includes('वसूली') || lower.includes('खाता')) return 'money';
  if (lower.includes('field') || lower.includes('delivery') || lower.includes('logistics') || lower.includes('फील्ड')) return 'field';
  if (lower.includes('report') || lower.includes('insight') || lower.includes('erp') || lower.includes('रिपोर्ट')) return 'reports';
  if (lower.includes('setup') || lower.includes('admin') || lower.includes('control') || lower.includes('सेटिंग्स') || lower.includes('मास्टर्स')) return 'setup';
  return 'sales';
}

export function getScreenMicroHelp(tabId: AppTabId, lang: AppLanguage): string {
  const entry = SCREEN_MICRO_HELP[tabId];
  if (!entry) return '';
  return lang === 'hi' ? entry.hi : entry.en;
}
