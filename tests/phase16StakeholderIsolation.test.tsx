import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildLiveDistributorSnapshots,
  filterAlertsForUser,
  filterRetailersForUser,
  filterSalesOrdersForUser
} from '../src/lib/stakeholderIsolationEngine';
import { DEFAULT_PLATFORM_CONFIG, evaluateTenantAccess } from '../src/lib/ownerConsoleEngine';
import { filterAuthorizedDistributors } from '../src/lib/principalBiEngine';
import { calculateAgeingBuckets } from '../src/lib/orderToCashEngine';
import { computeGstr3bSummary } from '../src/lib/payablesAndGstr3bEngine';
import { buildOperationalAlerts } from '../src/lib/cashbookAndStockAuditEngine';
import { AppTabId } from '../src/lib/helpIndex';
import { TenantBackupPanel } from '../src/components/TenantBackupPanel';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { SalesOrderPortalPanel } from '../src/components/SalesOrderPortalPanel';
import { DashboardPanel } from '../src/components/DashboardPanel';
import { MastersPanel } from '../src/components/MastersPanel';
import { CollectionsPanel } from '../src/components/ProcurementCollectionsPanels';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_ORGANISATIONS,
  DEMO_PRINCIPAL_CLAIMS,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS,
  DEMO_SALES_ORDERS,
  DEMO_SCHEMES,
  DEMO_TARGETS,
  DEMO_VISITS
} from '../src/data/demoData';
import { SalesOrder, UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole, extra: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-sharma-blr',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true,
    ...extra
  };
}

describe('Phase 16: Zero-Leak Stakeholder Isolation (Parent Company vs Distributor vs Field vs Retailer)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('prevents distributor_owner from ever being treated as Parent Company Super-Admin in AuthContext', () => {
    const authSrc = readFileSync(resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf-8');
    expect(authSrc).toContain('const isSuperAdmin = demoMode ? demoVendorMode : cloudSuperAdmin;');
    expect(authSrc).not.toContain("demoMode ? user?.role === 'distributor_owner'");
  });

  it('renders single-tenant TenantBackupPanel with ZERO SaaS MRR or other customer organisation names', () => {
    const owner = makeUser('distributor_owner');
    const usage = { activeUsers: 2, activeScreens: 1, warehouses: 1, monthlyInvoices: 10 };
    const access = evaluateTenantAccess(DEMO_ORGANISATIONS[0], usage, '2026-12-13');

    act(() => {
      root.render(
        <TenantBackupPanel
          user={owner}
          companyName="Sharma Distributors Pvt Ltd"
          currentTenantOrg={DEMO_ORGANISATIONS[0]}
          usage={usage}
          access={access}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          backupCollections={{ invoices: DEMO_INVOICES, retailers: DEMO_RETAILERS }}
          onRedeemKey={async () => ({ ok: true, message: 'ok' })}
          onAudit={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Workspace Backup & Disaster Recovery');
    expect(container.textContent).not.toContain('Estimated MRR');
    expect(container.textContent).not.toContain('Kaveri Agencies');
    expect(container.textContent).not.toContain('Onboard New Distributor');
  });

  it('hides Parent Company Owner Console guide (H-1201) from non-SuperAdmins in HelpCenterPanel', () => {
    act(() => {
      root.render(
        <HelpCenterPanel
          isSuperAdmin={false}
          onGoToTab={() => {}}
        />
      );
    });
    expect(container.textContent).not.toContain('H-1201');
    expect(container.textContent).not.toContain('/saas_admins');

    act(() => {
      root.render(
        <HelpCenterPanel
          isSuperAdmin={true}
          onGoToTab={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('H-1201');
  });

  it('strictly isolates Retailer B2B portal to own retailerId (hides competing retailers & their orders)', () => {
    const retailerUser = makeUser('retailer', { retailerId: 'ret-01' });
    const competitorOrder: SalesOrder = {
      ...DEMO_SALES_ORDERS[0],
      id: 'so-competitor',
      orderNumber: 'SO/26-27/999',
      retailerId: 'ret-02',
      retailerName: 'Lakshmi Kirana & General Stores'
    };

    expect(filterRetailersForUser(DEMO_RETAILERS, retailerUser).map((r) => r.id)).toEqual(['ret-01']);
    expect(filterSalesOrdersForUser([DEMO_SALES_ORDERS[0], competitorOrder], retailerUser).map((o) => o.id)).toEqual(['so-demo-01']);

    act(() => {
      root.render(
        <SalesOrderPortalPanel
          user={retailerUser}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          sellerBranch={DEMO_BRANCHES[0]}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          schemes={DEMO_SCHEMES}
          salesOrders={[DEMO_SALES_ORDERS[0], competitorOrder]}
          onSaveOrder={() => {}}
          onAllocateInvoiceNumber={async () => 'INV/1'}
          onConvertToInvoice={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Sri Venkateshwara Super Mart');
    expect(container.textContent).not.toContain('Lakshmi Kirana & General Stores');
    expect(container.textContent).not.toContain('SO/26-27/999');
  });

  it('hides company-wide financial KPIs from Sales Rep & Warehouse Manager Dashboards and hides Principals from Sales Rep Masters', () => {
    const ageing = calculateAgeingBuckets(DEMO_INVOICES, '2026-12-13');
    const gstr3b = computeGstr3bSummary(DEMO_INVOICES, [], DEMO_PURCHASE_INVOICES, []);

    act(() => {
      root.render(
        <DashboardPanel
          user={makeUser('sales_rep')}
          demoMode={false}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          purchaseOrders={DEMO_PURCHASE_ORDERS}
          invoices={DEMO_INVOICES}
          creditNotes={[]}
          visits={DEMO_VISITS}
          targets={DEMO_TARGETS}
          nearExpiry={[]}
          reorderList={[]}
          ageing={ageing}
          gstr3b={gstr3b}
          totalBilled={14800}
          totalCollected={0}
          onGoToTab={() => {}}
          onLoadSampleData={async () => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('My Territory Outlets');
    expect(container.textContent).not.toContain('Total Receivables');
    expect(container.textContent).not.toContain('Load Sample Starter Data');

    act(() => {
      root.render(
        <MastersPanel
          user={makeUser('sales_rep', { territoryIds: ['BLR-East'] })}
          branches={DEMO_BRANCHES}
          retailers={DEMO_RETAILERS}
          principals={DEMO_PRINCIPALS}
          products={DEMO_PRODUCTS}
          onOpenBulkImport={() => {}}
          onAddBranch={() => {}}
          onEditBranch={() => {}}
          onAddRetailer={() => {}}
          onEditRetailer={() => {}}
          onAddPrincipal={() => {}}
          onEditPrincipal={() => {}}
          onAddProduct={() => {}}
          onEditProduct={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('My Territory Retailers');
    expect(container.textContent).not.toContain('Principal Companies & Suppliers');
    expect(container.textContent).not.toContain('Branches & Warehouses');
    expect(container.textContent).not.toContain('Hindustan Consumer Goods Ltd');

    // CollectionsPanel hides company-wide Receivables Ageing Report from delivery_exec
    act(() => {
      root.render(
        <CollectionsPanel
          user={makeUser('delivery_exec')}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          retailers={DEMO_RETAILERS}
          payments={[]}
          ageing={ageing}
          payRetailerId="ret-01"
          setPayRetailerId={() => {}}
          payAmount={1000}
          setPayAmount={() => {}}
          payMode="UPI"
          setPayMode={() => {}}
          payRef="UTR1"
          setPayRef={() => {}}
          onRecordPayment={() => {}}
          onReconcilePendingReceipt={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('My Submitted Field Collections');
    expect(container.textContent).not.toContain('Receivables Ageing Report');
  });

  it('filters Smart Alerts by allowedTabs, computes live Principal snapshots, and verifies tightened Phase 16 Firestore read rules', () => {
    const rawAlerts = buildOperationalAlerts({
      batches: DEMO_BATCHES,
      products: DEMO_PRODUCTS,
      retailers: [{ ...DEMO_RETAILERS[0], outstandingBalance: 300000 }],
      salesOrders: DEMO_SALES_ORDERS,
      invoices: DEMO_INVOICES,
      deliveries: [],
      purchaseInvoices: [{ ...DEMO_PURCHASE_INVOICES[0], dueDate: '2026-12-01' }],
      pendingSyncCount: 0,
      asOfDate: '2026-12-13'
    });
    const deliveryAllowed = new Set<AppTabId>(['delivery', 'collections', 'inventory', 'help']);
    const filtered = filterAlertsForUser(rawAlerts, deliveryAllowed);
    expect(filtered.some((a) => a.category === 'PAYABLES')).toBe(false);
    expect(filtered.some((a) => a.category === 'ORDERS')).toBe(false);
    expect(filtered.every((a) => deliveryAllowed.has(a.targetTab))).toBe(true);

    const liveSnaps = buildLiveDistributorSnapshots({
      tenantId: 'tenant-live-1',
      companyName: 'Apex Distributors',
      city: 'Pune',
      stateCode: '27',
      principals: DEMO_PRINCIPALS,
      purchaseInvoices: DEMO_PURCHASE_INVOICES,
      salesInvoices: DEMO_INVOICES,
      batches: DEMO_BATCHES,
      retailers: DEMO_RETAILERS,
      claims: DEMO_PRINCIPAL_CLAIMS,
      asOfDate: '2026-12-13'
    });
    expect(liveSnaps).toHaveLength(DEMO_PRINCIPALS.length);
    expect(liveSnaps[0].primarySalesMTD).toBe(21240);
    expect(liveSnaps[0].distributorName).toBe('Apex Distributors');
    expect(liveSnaps[0].city).toBe('Pune');
    expect(liveSnaps[0].stateCode).toBe('27');
    expect(filterAuthorizedDistributors(liveSnaps, DEMO_PRINCIPALS[0].id)).toHaveLength(1);

    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain("hasRole(tenantId, ['retailer']) && memberData(tenantId).retailerId == retailerId");
    expect(rulesText).toContain("hasRole(tenantId, ['retailer']) && resource.data.retailerId == memberData(tenantId).retailerId");
    expect(rulesText).toContain("hasRole(tenantId, ['distributor_owner', 'accountant']) || isSaasSuperAdmin()");
  });
});
