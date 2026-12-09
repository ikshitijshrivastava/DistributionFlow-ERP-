import { AppLanguage } from '../types/domain';

const DICTIONARY: Record<AppLanguage, Record<string, string>> = {
  en: {
    dashboard: 'Dashboard',
    orders: 'B2B Orders',
    principal: 'Principal Portal',
    analytics: 'BI & Reports',
    erp: 'Tally / SAP / GSTR-1',
    sfa: 'Field Sales (SFA)',
    delivery: 'Delivery & POD',
    billing: 'GST Billing & Returns',
    procurement: 'Purchase & GRN',
    payables: 'Payables & GSTR-3B',
    collections: 'Collections & Ageing',
    ledger: 'Party Ledger',
    inventory: 'FEFO Stock',
    schemes: 'Schemes & Transfers',
    masters: 'Masters',
    team: 'Team & Invites',
    settings: 'Company & GST',
    saas: 'SaaS Admin',
    audit: 'Audit Trail',
    help: 'Help Index'
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    orders: 'B2B ऑर्डर पोर्टल',
    principal: 'प्रिंसिपल पोर्टल',
    analytics: 'रिपोर्ट और विश्लेषण',
    erp: 'टैली / SAP / GSTR-1',
    sfa: 'फील्ड सेल्स (SFA)',
    delivery: 'डिलीवरी और POD',
    billing: 'GST बिलिंग और रिटर्न',
    procurement: 'खरीद और GRN',
    payables: 'सप्लायर भुगतान व GSTR-3B',
    collections: 'कलेक्शन और बकाया',
    ledger: 'पार्टी लेजर',
    inventory: 'FEFO स्टॉक',
    schemes: 'स्कीम और ट्रांसफर',
    masters: 'मास्टर्स',
    team: 'टीम और इनवाइट',
    settings: 'कंपनी और GST',
    saas: 'SaaS एडमिन',
    audit: 'ऑडिट लॉग',
    help: 'सहायता (Help)'
  }
};

export function t(lang: AppLanguage, key: string): string {
  return DICTIONARY[lang]?.[key] ?? DICTIONARY.en[key] ?? key;
}
