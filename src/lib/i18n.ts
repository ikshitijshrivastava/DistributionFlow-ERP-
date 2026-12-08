import { AppLanguage } from '../types/domain';

const DICTIONARY: Record<AppLanguage, Record<string, string>> = {
  en: {
    dashboard: 'Dashboard',
    principal: 'Principal Portal',
    analytics: 'BI & Reports',
    erp: 'Tally / SAP Sync',
    sfa: 'Field Sales (SFA)',
    delivery: 'Delivery & POD',
    billing: 'GST Billing & Schemes',
    procurement: 'Purchase & GRN',
    collections: 'Collections & Ageing',
    inventory: 'FEFO Stock',
    masters: 'Masters',
    saas: 'SaaS Admin',
    audit: 'Audit Trail',
    help: 'Help Index'
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    principal: 'प्रिंसिपल पोर्टल',
    analytics: 'रिपोर्ट और विश्लेषण',
    erp: 'टैली / SAP सिंक',
    sfa: 'फील्ड सेल्स (SFA)',
    delivery: 'डिलीवरी और POD',
    billing: 'GST बिलिंग और स्कीम',
    procurement: 'खरीद और GRN',
    collections: 'कलेक्शन और बकाया',
    inventory: 'FEFO स्टॉक',
    masters: 'मास्टर्स',
    saas: 'SaaS एडमिन',
    audit: 'ऑडिट लॉग',
    help: 'सहायता (Help)'
  }
};

export function t(lang: AppLanguage, key: string): string {
  return DICTIONARY[lang]?.[key] ?? DICTIONARY.en[key] ?? key;
}
