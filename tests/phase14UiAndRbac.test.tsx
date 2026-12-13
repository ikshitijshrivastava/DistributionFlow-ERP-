import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext';
import { LoginScreen } from '../src/components/LoginScreen';
import { AccountingPanel } from '../src/components/AccountingPanel';
import { GlobalSearchModal } from '../src/components/GlobalSearchModal';
import { canAccessTab, hasPermission, ROLE_HOME_TAB } from '../src/lib/rbac';
import { AppTabId } from '../src/lib/helpIndex';
import {
  DEMO_EXPENSES,
  DEMO_INVOICES,
  DEMO_PAYMENTS,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-test',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 14: Role-Based Navigation Matrix & React UI Component Verification', () => {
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

  it('enforces strict role-based tab & permission isolation across all 8 roles', () => {
    const owner = makeUser('distributor_owner');
    const salesMgr = makeUser('sales_manager');
    const accountant = makeUser('accountant');
    const whMgr = makeUser('warehouse_manager');
    const salesRep = makeUser('sales_rep');
    const deliveryExec = makeUser('delivery_exec');
    const principalAdmin = makeUser('principal_admin');

    expect(canAccessTab(owner, 'ownerConsole', false)).toBe(false);
    expect(canAccessTab(owner, 'ownerConsole', true)).toBe(true);
    expect(hasPermission(owner, 'approve_principal_claims')).toBe(false); // Separation of duties!
    expect(hasPermission(principalAdmin, 'approve_principal_claims')).toBe(true);

    expect(ROLE_HOME_TAB.delivery_exec).toBe('delivery');
    expect(canAccessTab(deliveryExec, 'delivery')).toBe(true);
    expect(canAccessTab(deliveryExec, 'accounting')).toBe(false);
    expect(canAccessTab(deliveryExec, 'team')).toBe(false);
    expect(canAccessTab(deliveryExec, 'audit')).toBe(false);

    expect(ROLE_HOME_TAB.sales_rep).toBe('sfa');
    expect(canAccessTab(salesRep, 'sfa')).toBe(true);
    expect(canAccessTab(salesRep, 'accounting')).toBe(false);
    expect(canAccessTab(salesRep, 'payables')).toBe(false);
    expect(canAccessTab(salesRep, 'team')).toBe(false);

    expect(canAccessTab(accountant, 'accounting')).toBe(true);
    expect(canAccessTab(accountant, 'payables')).toBe(true);
    expect(canAccessTab(accountant, 'erp')).toBe(true);
    expect(canAccessTab(accountant, 'team')).toBe(false);
    expect(hasPermission(accountant, 'approve_stock_adjustment')).toBe(true);

    expect(ROLE_HOME_TAB.warehouse_manager).toBe('inventory');
    expect(canAccessTab(whMgr, 'stockAudit')).toBe(true);
    expect(canAccessTab(whMgr, 'cashbook')).toBe(false);
    expect(hasPermission(whMgr, 'approve_stock_adjustment')).toBe(false);

    expect(canAccessTab(salesMgr, 'billing')).toBe(true);
    expect(canAccessTab(salesMgr, 'team')).toBe(false);
    expect(hasPermission(salesMgr, 'cancel_gst_invoice')).toBe(false);

    expect(ROLE_HOME_TAB.principal_admin).toBe('principal');
    expect(canAccessTab(principalAdmin, 'principal')).toBe(true);
    expect(canAccessTab(principalAdmin, 'billing')).toBe(false);
  });

  it('renders LoginScreen and switches cleanly between Sign In and Create Account (Invite Code flow)', () => {
    act(() => {
      root.render(
        <AuthProvider>
          <LoginScreen />
        </AuthProvider>
      );
    });

    expect(container.textContent).toContain('DistributionFlow-ERP');
    expect(container.textContent).toContain('Sign In to Workspace');

    const createBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Create Account')
    );
    expect(createBtn).toBeDefined();

    act(() => {
      createBtn?.click();
    });

    expect(container.textContent).toContain('Staff Invite Code');
    expect(container.textContent).toContain('Create Distributor Workspace');
  });

  it('renders AccountingPanel with verified Balanced Trial Balance for Accountant and blocks Sales Rep', () => {
    act(() => {
      root.render(
        <AccountingPanel
          user={makeUser('accountant')}
          principals={DEMO_PRINCIPALS}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          invoices={DEMO_INVOICES}
          creditNotes={[]}
          payments={DEMO_PAYMENTS}
          purchaseInvoices={DEMO_PURCHASE_INVOICES}
          debitNotes={[]}
          supplierPayments={[]}
          expenses={DEMO_EXPENSES}
          manualJournals={[]}
          bankReconciliations={[]}
          onAddManualJournal={() => {}}
          onToggleBankCleared={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Balanced (Dr = Cr)');
    expect(container.textContent).toContain('Validated Management Double-Entry Accounting Foundation');

    act(() => {
      root.render(
        <AccountingPanel
          user={makeUser('sales_rep')}
          principals={DEMO_PRINCIPALS}
          retailers={DEMO_RETAILERS}
          products={DEMO_PRODUCTS}
          invoices={DEMO_INVOICES}
          creditNotes={[]}
          payments={DEMO_PAYMENTS}
          purchaseInvoices={DEMO_PURCHASE_INVOICES}
          debitNotes={[]}
          supplierPayments={[]}
          expenses={DEMO_EXPENSES}
          manualJournals={[]}
          bankReconciliations={[]}
          onAddManualJournal={() => {}}
          onToggleBankCleared={() => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Access Denied');
  });

  it('filters GlobalSearchModal destinations strictly by role allowedTabs', () => {
    const deliveryTabs = new Set<AppTabId>(['delivery', 'collections', 'inventory', 'help']);
    act(() => {
      root.render(
        <GlobalSearchModal
          isOpen
          onClose={() => {}}
          allowedTabs={deliveryTabs}
          data={{
            retailers: DEMO_RETAILERS,
            products: DEMO_PRODUCTS,
            invoices: DEMO_INVOICES,
            purchaseOrders: DEMO_PURCHASE_ORDERS
          }}
          onNavigate={() => {}}
        />
      );
    });

    expect(container.textContent).toContain('Delivery & POD');
    expect(container.textContent).not.toContain('Double-Entry Books');
    expect(container.textContent).not.toContain('Software Owner Console');
  });
});
