import React, { Suspense, lazy, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  FileText,
  FlaskConical,
  Link2,
  Package,
  ShoppingBag
} from 'lucide-react';
import type {
  AppLanguage,
  BranchWarehouse,
  CompanySettings,
  InventoryBatch,
  ProductSKU,
  Retailer,
  UserProfile
} from '../../types/domain';
import { b2bText } from '../../lib/b2bCommerceConnectionsEngine';

const B2bConnectionsHub = lazy(() => import('./B2bConnectionsHub').then((m) => ({ default: m.B2bConnectionsHub })));
const DistributorTradeCatalogPanel = lazy(() => import('./DistributorTradeCatalogPanel').then((m) => ({ default: m.DistributorTradeCatalogPanel })));
const DistributorB2bOrdersPanel = lazy(() => import('./DistributorB2bOrdersPanel').then((m) => ({ default: m.DistributorB2bOrdersPanel })));
const B2bInvoicingReconciliationPanel = lazy(() => import('./B2bInvoicingReconciliationPanel').then((m) => ({ default: m.B2bInvoicingReconciliationPanel })));
const B2bClaimsAndBiPanel = lazy(() => import('./B2bClaimsAndBiPanel').then((m) => ({ default: m.B2bClaimsAndBiPanel })));
const B2bDemoNetworkSandboxPanel = lazy(() => import('./B2bDemoNetworkSandboxPanel').then((m) => ({ default: m.B2bDemoNetworkSandboxPanel })));
const RetailerBuyFromDistributorPanel = lazy(() => import('./RetailerBuyFromDistributorPanel').then((m) => ({ default: m.RetailerBuyFromDistributorPanel })));

export type B2bHubSectionId = 'CONNECTIONS' | 'CATALOG' | 'ORDERS' | 'FINANCE' | 'CLAIMS_BI' | 'DEMO_NET';

interface Props {
  role: 'DISTRIBUTOR' | 'RETAILER';
  user: UserProfile;
  companySettings: CompanySettings;
  branches: BranchWarehouse[];
  products: ProductSKU[];
  batches: InventoryBatch[];
  retailers?: Retailer[];
  lang: AppLanguage;
  initialSection?: B2bHubSectionId;
  onQuickCreateRetailer?: (retailer: Retailer) => void;
  onNotify: (msg: string) => void;
}

export const B2bTradeHubPanel: React.FC<Props> = ({
  role,
  user,
  companySettings,
  branches,
  products,
  batches,
  retailers = [],
  lang,
  initialSection = 'CONNECTIONS',
  onQuickCreateRetailer,
  onNotify
}) => {
  const [activeSection, setActiveSection] = useState<B2bHubSectionId>(initialSection);
  const demoMode = user.tenantId.includes('demo');

  const navItems: Array<{
    id: B2bHubSectionId;
    labelEn: string;
    labelHi: string;
    descEn: string;
    descHi: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = role === 'DISTRIBUTOR'
    ? [
        { id: 'CONNECTIONS', labelEn: 'Connections, KYC & History', labelHi: 'कनेक्शन, KYC व इतिहास', descEn: 'Invites, Inbox, KYC docs & audit log', descHi: 'आमंत्रण, इनबॉक्स, KYC व लॉग', Icon: Link2 },
        { id: 'CATALOG', labelEn: 'Catalogue, Prices & Schemes (Pic/PDF/Excel)', labelHi: 'कैटलॉग, रेट व स्कीम', descEn: 'Publish SKUs, VIP price lists & offers', descHi: 'आइटम, प्राइस लिस्ट व स्कीम', Icon: Package },
        { id: 'ORDERS', labelEn: 'Incoming B2B Orders & Dispatch', labelHi: 'आने वाले B2B ऑर्डर व डिस्पैच', descEn: 'Approve, allocate stock, challan & POD', descHi: 'मंज़ूरी, स्टॉक, चालान व POD', Icon: Boxes },
        { id: 'FINANCE', labelEn: 'B2B Invoices, Payments & Recon', labelHi: 'B2B बिल, भुगतान व मिलान', descEn: 'GST PDF bills, receipts & dual ledger', descHi: 'GST PDF बिल, रसीद व बही-खाता', Icon: FileText },
        { id: 'CLAIMS_BI', labelEn: 'Claims, Consolidation & Alerts', labelHi: 'क्लेम, रूट बैच व अलर्ट', descEn: 'Damage claims, credit notes & BI', descHi: 'क्लेम, क्रेडिट नोट व बैच', Icon: AlertTriangle },
        { id: 'DEMO_NET', labelEn: 'B2B Demo Sandbox (3D×5R)', labelHi: 'B2B डेमो सैंडबॉक्स', descEn: 'Safe practice network', descHi: 'अभ्यास नेटवर्क', Icon: FlaskConical }
      ]
    : [
        { id: 'CONNECTIONS', labelEn: 'Distributors, KYC & History', labelHi: 'डिस्ट्रीब्यूटर, KYC व इतिहास', descEn: 'Invites, Inbox, KYC docs & audit log', descHi: 'आमंत्रण, इनबॉक्स, KYC व लॉग', Icon: Link2 },
        { id: 'CATALOG', labelEn: 'Marketplace: Browse, Files & Multi-Cart', labelHi: 'डिस्ट्रीब्यूटर से खरीदें', descEn: 'Compare prices, schemes & order', descHi: 'रेट तुलना, स्कीम व ऑर्डर', Icon: ShoppingBag },
        { id: 'FINANCE', labelEn: 'B2B Invoices, Payments & Recon', labelHi: 'B2B बिल, भुगतान व मिलान', descEn: 'Verify GRN, pay & reconcile', descHi: 'GRN पुष्टि, भुगतान व मिलान', Icon: FileText },
        { id: 'CLAIMS_BI', labelEn: 'Claims & Returns', labelHi: 'क्लेम व वापसी', descEn: 'Raise damage/shortage claims', descHi: 'खराब/कम माल क्लेम दर्ज करें', Icon: AlertTriangle },
        { id: 'DEMO_NET', labelEn: 'B2B Demo Sandbox', labelHi: 'B2B डेमो सैंडबॉक्स', descEn: 'Safe practice network', descHi: 'अभ्यास नेटवर्क', Icon: FlaskConical }
      ];

  return (
    <div data-testid="b2b-trade-hub-panel" data-b2b-hub-role={role} className="flex w-full min-w-0 max-w-full flex-col gap-4 lg:flex-row">
      <aside
        data-testid="b2b-hub-left-card"
        className="w-full shrink-0 rounded-2xl border-2 border-cyan-300 bg-white p-3.5 shadow-sm lg:w-64"
      >
        <div className="mb-3 rounded-xl border-l-4 border-l-cyan-600 bg-cyan-50 px-3 py-2">
          <p className="text-[11px] font-black uppercase tracking-wide text-cyan-950">
            {role === 'DISTRIBUTOR'
              ? b2bText(lang, 'B2B Marketplace (Distributor)', 'B2B मार्केटप्लेस (डिस्ट्रीब्यूटर)')
              : b2bText(lang, 'B2B Marketplace (Retailer)', 'B2B मार्केटप्लेस (रिटेलर)')}
          </p>
          <p className="mt-0.5 text-[10px] font-semibold text-cyan-800">
            {b2bText(lang, 'Connections, KYC, History & Commercial Trade', 'कनेक्शन, KYC, इतिहास व कमर्शियल व्यापार')}
          </p>
        </div>

        <nav className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
          {navItems.map(({ id, labelEn, labelHi, descEn, descHi, Icon }) => {
            const active = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`b2b-hub-nav-${id}`}
                onClick={() => setActiveSection(id)}
                className={`flex min-h-[48px] w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-cyan-700 bg-cyan-700 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-cyan-50'
                }`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-cyan-700'}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold leading-tight break-words">{b2bText(lang, labelEn, labelHi)}</p>
                  <p className={`mt-0.5 text-[10px] leading-tight break-words ${active ? 'text-cyan-100' : 'text-slate-500'}`}>
                    {b2bText(lang, descEn, descHi)}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 max-w-full flex-1 space-y-4">
        <Suspense fallback={<div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs font-semibold text-slate-500">{b2bText(lang, 'Loading B2B module...', 'B2B मॉड्यूल खुल रहा है...')}</div>}>
          {activeSection === 'CONNECTIONS' && (
            <B2bConnectionsHub
              role={role}
              user={user}
              businessName={companySettings.legalName}
              businessGstin={companySettings.gstin}
              businessCity={companySettings.city}
              businessPhone={companySettings.phone}
              lang={lang}
              demoMode={demoMode}
              onRegisterApprovedRetailer={
                role === 'DISTRIBUTOR' && onQuickCreateRetailer
                  ? (newRet) => {
                      const dup = retailers.some((r) => r.id === newRet.id || (r.gstin && newRet.gstin && r.gstin === newRet.gstin));
                      if (!dup) onQuickCreateRetailer(newRet);
                    }
                  : undefined
              }
              onNotify={onNotify}
            />
          )}

          {activeSection === 'CATALOG' && role === 'DISTRIBUTOR' && (
            <DistributorTradeCatalogPanel
              user={user}
              businessName={companySettings.legalName}
              lang={lang}
              demoMode={demoMode}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'CATALOG' && role === 'RETAILER' && (
            <RetailerBuyFromDistributorPanel
              user={user}
              lang={lang}
              demoMode={demoMode}
              onOpenConnections={() => setActiveSection('CONNECTIONS')}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'ORDERS' && role === 'DISTRIBUTOR' && (
            <DistributorB2bOrdersPanel
              user={user}
              lang={lang}
              branches={branches}
              products={products}
              batches={batches}
              demoMode={demoMode}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'FINANCE' && (
            <B2bInvoicingReconciliationPanel
              role={role}
              user={user}
              lang={lang}
              businessGstin={companySettings.gstin}
              stateCode={companySettings.stateCode}
              demoMode={demoMode}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'CLAIMS_BI' && (
            <B2bClaimsAndBiPanel
              role={role}
              user={user}
              lang={lang}
              demoMode={demoMode}
              onNotify={onNotify}
            />
          )}

          {activeSection === 'DEMO_NET' && (
            <B2bDemoNetworkSandboxPanel lang={lang} onNotify={onNotify} />
          )}
        </Suspense>
      </div>
    </div>
  );
};
