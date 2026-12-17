import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyNegativeStockClearance,
  computeDashboardToFixItems,
  computeMonthlyOwnerExceptionSummary,
  detectNegativeStockClearanceCandidates
} from '../src/lib/selfHealingEngine';
import { NegativeStockClearanceModal } from '../src/components/NegativeStockClearanceModal';
import { DashboardPanel } from '../src/components/DashboardPanel';
import { ExceptionsRegisterPanel } from '../src/components/ExceptionsRegisterPanel';
import { ExceptionOverrideDialog } from '../src/components/ExceptionOverrideDialog';
import { AppSidebar, SidebarGroup } from '../src/components/AppSidebar';
import { NumericInput } from '../src/components/NumericInput';
import { DEFAULT_EXCEPTION_POLICIES } from '../src/lib/exceptionEngine';
import { createCleanCompanySettings } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_PRODUCTS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import {
  ExceptionRecord,
  GSTInvoice,
  InventoryBatch,
  Retailer,
  UserProfile
} from '../src/types/domain';
import { AppTabId } from '../src/lib/helpIndex';
import { FileText, IndianRupee, LayoutDashboard, Package, ShieldAlert, Settings } from 'lucide-react';

function makeOwner(): UserProfile {
  return {
    uid: 'u-owner-p26',
    email: 'owner@p26.in',
    displayName: 'Anand Owner',
    role: 'distributor_owner',
    tenantId: 'tenant-p26-heal',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

function setViewportWidth(widthPx: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: widthPx
  });
  window.dispatchEvent(new Event('resize'));
}

function setNativeInputValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Phase 26: Self-Healing Exceptions, Dashboard To-Fix, Monthly Owner Summary & 6-Inch Phone Usability', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    window.localStorage.clear();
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

  it('detects negative stock on purchase/GRN, clears it on 1 tap, and auto-resolves matching exceptions with the bill number', () => {
    const negBatch: InventoryBatch = {
      ...DEMO_BATCHES[0],
      id: 'bat-neg-soap',
      skuId: 'sku-01',
      warehouseId: 'br-blr-01',
      batchNumber: 'FG26-NEG',
      qtyAvailable: -8
    };
    const purchasedBatch: InventoryBatch = {
      ...DEMO_BATCHES[0],
      id: 'bat-new-grn',
      skuId: 'sku-01',
      warehouseId: 'br-blr-01',
      batchNumber: 'QB-261217-01',
      qtyAvailable: 30
    };

    const offer = detectNegativeStockClearanceCandidates({
      newBatches: [purchasedBatch],
      existingBatches: [negBatch],
      products: DEMO_PRODUCTS,
      billNumber: 'SUP/26-27/777'
    });
    expect(offer).not.toBeNull();
    expect(offer?.headline).toContain('Clear negative stock for FreshGlow Bath Soap');
    expect(offer?.headline).toContain('(8 units)');
    expect(offer?.totalClearableUnits).toBe(8);

    const negExc: ExceptionRecord = {
      id: 'exc-neg-heal-1',
      type: 'NEGATIVE_STOCK',
      title: 'Insufficient / Negative Warehouse Stock',
      problemSummary: 'FreshGlow Bath Soap 100g (Pack of 4): needed 10, shortfall 8.',
      reason: 'Stock not entered yet',
      entityType: 'invoice',
      entityId: 'inv-999',
      status: 'APPROVED',
      resolved: false,
      requestedBy: 'Anand Owner',
      requestedByUid: 'u-owner-p26',
      requestedByRole: 'distributor_owner',
      createdAt: '2026-12-12T10:00:00Z',
      date: '2026-12-12'
    };

    const cleared = applyNegativeStockClearance({
      offer: offer!,
      batches: [purchasedBatch, negBatch],
      exceptions: [negExc],
      actorName: 'Anand Owner',
      actorUid: 'u-owner-p26',
      nowIso: '2026-12-17T10:00:00Z'
    });

    expect(cleared.clearedUnitsTotal).toBe(8);
    expect(cleared.updatedBatches.find((b) => b.id === 'bat-neg-soap')?.qtyAvailable).toBe(0);
    expect(cleared.updatedBatches.find((b) => b.id === 'bat-new-grn')?.qtyAvailable).toBe(22);
    expect(cleared.movements).toHaveLength(2);
    expect(cleared.resolvedExceptions).toHaveLength(1);
    expect(cleared.resolvedExceptions[0].resolved).toBe(true);
    expect(cleared.resolvedExceptions[0].reviewNote).toContain('SUP/26-27/777');

    // NegativeStockClearanceModal renders bottom-sheet dialog & fires onConfirmClear
    const confirmedBills: string[] = [];
    act(() => {
      root.render(
        <NegativeStockClearanceModal
          offer={offer}
          onConfirmClear={(o) => { confirmedBills.push(o.billNumber); }}
          onDismiss={() => {}}
        />
      );
    });
    const dialog = container.querySelector('[data-testid="negative-stock-clearance-modal"]');
    expect(dialog?.className).toContain('rounded-t-3xl');
    expect(dialog?.textContent).toContain('SUP/26-27/777');
    act(() => {
      (container.querySelector('[data-testid="confirm-clear-negative-stock-btn"]') as HTMLButtonElement).click();
    });
    expect(confirmedBills).toEqual(['SUP/26-27/777']);
  });

  it('builds and renders Dashboard "To Fix" card with all 4 categories and 1-tap Fix now buttons', () => {
    const negBatch: InventoryBatch = { ...DEMO_BATCHES[0], id: 'bat-neg-1', qtyAvailable: -4 };
    const missingGstinInv: GSTInvoice = {
      ...DEMO_INVOICES[0],
      id: 'inv-no-gstin',
      sellerGstin: '',
      exceptionOverride: {
        exceptionId: 'exc-mg',
        type: 'MISSING_GSTIN',
        reason: 'GSTIN registration pending',
        status: 'APPROVED',
        requestedBy: 'Owner',
        requestedByUid: 'u-1',
        createdAt: '2026-12-10T10:00:00Z'
      }
    };
    const pendingRet: Retailer = { ...DEMO_RETAILERS[0], id: 'ret-pend-1', name: 'Pending Mart', detailsPending: true };
    const oldExc: ExceptionRecord = {
      id: 'exc-old-1',
      type: 'CREDIT_LIMIT_EXCEEDED',
      title: 'Credit Exceeded',
      problemSummary: 'Over credit limit',
      reason: 'Owner verbally approved',
      entityType: 'invoice',
      entityId: 'inv-1',
      status: 'APPROVED',
      resolved: false,
      requestedBy: 'Karthik Rep',
      requestedByUid: 'u-rep',
      requestedByRole: 'sales_manager',
      createdAt: '2026-12-10T10:00:00Z',
      date: '2026-12-10'
    };

    const items = computeDashboardToFixItems({
      batches: [negBatch],
      products: DEMO_PRODUCTS,
      invoices: [missingGstinInv],
      retailers: [pendingRet],
      exceptions: [oldExc],
      companySettings: createCleanCompanySettings('New Dist', 'a@b.in'),
      todayIso: '2026-12-17'
    });
    expect(items.map((i) => i.id)).toEqual([
      'NEGATIVE_STOCK',
      'MISSING_GSTIN_BILLS',
      'PENDING_PARTY_DETAILS',
      'AGED_EXCEPTIONS'
    ]);

    const jumpedTabs: AppTabId[] = [];
    const editedRetailers: string[] = [];
    act(() => {
      root.render(
        <DashboardPanel
          user={makeOwner()}
          lang="en"
          demoMode={false}
          companySettings={createCleanCompanySettings('New Dist', 'a@b.in')}
          branches={DEMO_BRANCHES}
          retailers={[pendingRet]}
          products={DEMO_PRODUCTS}
          batches={[negBatch]}
          purchaseOrders={[]}
          invoices={[missingGstinInv]}
          creditNotes={[]}
          exceptions={[oldExc]}
          visits={[]}
          targets={[]}
          nearExpiry={[]}
          reorderList={[]}
          ageing={{ bucket0to30: 0, bucket31to60: 0, bucket61to90: 0, bucket90Plus: 0, totalOutstanding: 0 }}
          gstr3b={{
            grossOutputTaxable: 0, grossOutputCgst: 0, grossOutputSgst: 0, grossOutputIgst: 0, grossOutputCess: 0,
            creditNoteTaxable: 0, creditNoteCgst: 0, creditNoteSgst: 0, creditNoteIgst: 0,
            netOutputCgst: 0, netOutputSgst: 0, netOutputIgst: 0, netOutputCess: 0,
            grossItcTaxable: 0, grossItcCgst: 0, grossItcSgst: 0, grossItcIgst: 0,
            debitNoteTaxable: 0, debitNoteCgst: 0, debitNoteSgst: 0, debitNoteIgst: 0,
            eligibleItcCgst: 0, eligibleItcSgst: 0, eligibleItcIgst: 0,
            netPayableCgst: 0, netPayableSgst: 0, netPayableIgst: 0, netTotalCashPayable: 0
          }}
          totalBilled={0}
          totalCollected={0}
          onGoToTab={(tab) => { jumpedTabs.push(tab); }}
          onEditRetailer={(r) => { editedRetailers.push(r.id); }}
          onLoadSampleData={async () => {}}
          onNotify={() => {}}
        />
      );
    });

    expect(container.querySelector('[data-testid="dashboard-to-fix-card"]')).not.toBeNull();
    act(() => {
      (container.querySelector('[data-testid="to-fix-btn-NEGATIVE_STOCK"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="to-fix-btn-AGED_EXCEPTIONS"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="to-fix-btn-PENDING_PARTY_DETAILS"]') as HTMLButtonElement).click();
    });
    expect(jumpedTabs).toEqual(['procurement', 'exceptions']);
    expect(editedRetailers).toEqual(['ret-pend-1']);
  });

  it('computes and renders Monthly Owner Summary (Top 5 Exception Reasons & Top 5 Users)', () => {
    const month = '2026-12';
    const makeExc = (id: string, reason: string, userName: string, uid: string, resolved: boolean): ExceptionRecord => ({
      id,
      type: 'NEGATIVE_STOCK',
      title: 'Negative Stock',
      problemSummary: 'Short',
      reason,
      entityType: 'invoice',
      entityId: `inv-${id}`,
      status: 'APPROVED',
      resolved,
      requestedBy: userName,
      requestedByUid: uid,
      requestedByRole: 'sales_manager',
      createdAt: `${month}-15T10:00:00Z`,
      date: `${month}-15`
    });

    const list: ExceptionRecord[] = [
      makeExc('e1', 'Stock not entered yet', 'Karthik', 'u1', false),
      makeExc('e2', 'Stock not entered yet', 'Karthik', 'u1', false),
      makeExc('e3', 'Stock not entered yet', 'Meena', 'u2', true),
      makeExc('e4', 'Urgent customer delivery', 'Meena', 'u2', false),
      makeExc('e5', 'Owner verbally approved', 'Ramesh', 'u3', true),
      makeExc('e6', 'Price match', 'Suresh', 'u4', true),
      makeExc('e7', 'Data entry catch-up', 'Vikram', 'u5', false),
      makeExc('e8', 'Sixth minor reason', 'Deepak', 'u6', true)
    ];

    const summary = computeMonthlyOwnerExceptionSummary(list, month);
    expect(summary.totalCount).toBe(8);
    expect(summary.topReasons).toHaveLength(5);
    expect(summary.topReasons[0]).toMatchObject({ reason: 'Stock not entered yet', count: 3 });
    expect(summary.topUsers).toHaveLength(5);
    expect(summary.topUsers[0]).toMatchObject({ userName: 'Karthik', count: 2, unresolvedCount: 2 });

    act(() => {
      root.render(
        <ExceptionsRegisterPanel
          user={makeOwner()}
          exceptions={list}
          onApproveException={() => {}}
          onRejectException={() => {}}
          onToggleResolved={() => {}}
          onNotify={() => {}}
        />
      );
    });
    const summaryEl = container.querySelector('[data-testid="monthly-owner-exception-summary"]');
    expect(summaryEl).not.toBeNull();
    expect(summaryEl?.textContent).toContain('Monthly Owner Summary');
    expect(summaryEl?.textContent).toContain('Stock not entered yet');
    expect(summaryEl?.textContent).toContain('Karthik');
  });

  it('passes screenshot-style responsive usability checks at 375px, 390px, and 768px widths (Bottom Bar, More Grid, Exceptions Red Badge, Bottom Sheets, Viewport & CSS)', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(html).not.toContain('user-scalable=no');
    expect(html).not.toContain('maximum-scale=');
    expect(html).toContain('viewport-fit=cover');

    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('env(safe-area-inset-top');
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toContain('font-size: 16px !important');
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('.mobile-sticky-save');

    const appSrc = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('data-testid="floating-new-bill-btn"');
    expect(appSrc).toContain("activeTab === 'dashboard' || activeTab === 'billing' || activeTab === 'collections'");

    const allGroups: SidebarGroup[] = [
      {
        title: 'Core',
        items: [
          ['dashboard', 'Dashboard', LayoutDashboard],
          ['billing', 'Billing', FileText],
          ['inventory', 'Stock', Package],
          ['collections', 'Collections', IndianRupee]
        ]
      },
      {
        title: 'Governance',
        items: [
          ['exceptions', 'Exceptions Register', ShieldAlert],
          ['settings', 'Company & GST', Settings]
        ]
      }
    ];
    const allowedSet = new Set<AppTabId>(['dashboard', 'billing', 'inventory', 'collections', 'exceptions', 'settings']);

    // Test across 375px (iPhone SE), 390px (6-inch Android/iPhone 15), and 768px (Tablet portrait)
    const snapshots: Array<{ width: number; bottomTabs: string[]; moreOpened: boolean; redBadgeText: string }> = [];

    for (const width of [375, 390, 768]) {
      setViewportWidth(width);
      const selectedTabs: AppTabId[] = [];

      act(() => {
        root.render(
          <AppSidebar
            user={makeOwner()}
            lang="en"
            activeTab="dashboard"
            setActiveTab={(tab) => { selectedTabs.push(tab); }}
            sidebarCollapsed={false}
            setSidebarCollapsed={() => {}}
            mobileMenuOpen={false}
            setMobileMenuOpen={() => {}}
            displayedSidebarGroups={allGroups}
            allSidebarGroups={allGroups}
            allowedTabsSet={allowedSet}
            unresolvedExceptionsCount={4}
            advancedHiddenCount={2}
            simpleMode={true}
            canToggleSimpleMode={true}
            onToggleSimpleMode={() => {}}
          />
        );
      });

      const bottomNav = container.querySelector('[data-testid="mobile-bottom-nav"]');
      expect(bottomNav?.className).toContain('safe-area-bottom');
      const bottomButtons = Array.from(bottomNav?.querySelectorAll('button') ?? []).map((b) =>
        (b.textContent ?? '').replace(/\d+/g, '').trim()
      );
      expect(bottomButtons).toEqual(['Home', 'Bill', 'Stock', 'Collect', 'More']);

      // Desktop/Tablet sidebar red Exceptions badge shows "4"
      const excBadge = container.querySelector('[data-testid="exceptions-menu-badge"]');
      expect(excBadge?.textContent?.trim()).toBe('4');

      // Tap "More" -> opens full-screen grid with search box & Exceptions red badge!
      act(() => {
        (container.querySelector('[data-testid="mobile-bottom-more-btn"]') as HTMLButtonElement).click();
      });
      const moreGrid = container.querySelector('[data-testid="mobile-more-grid"]');
      expect(moreGrid).not.toBeNull();
      expect(container.querySelector('[data-testid="more-grid-exceptions-badge"]')?.textContent?.trim()).toBe('4');

      // Search inside More grid filters to "Exceptions Register"
      const searchInput = container.querySelector('[data-testid="mobile-more-search-input"]') as HTMLInputElement;
      act(() => { setNativeInputValue(searchInput, 'except'); });
      expect(container.querySelector('[data-testid="more-grid-item-exceptions"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="more-grid-item-settings"]')).toBeNull();

      // Tap Exceptions item in grid -> navigates and closes More grid
      act(() => {
        (container.querySelector('[data-testid="more-grid-item-exceptions"]') as HTMLButtonElement).click();
      });
      expect(selectedTabs).toEqual(['exceptions']);

      snapshots.push({
        width,
        bottomTabs: bottomButtons,
        moreOpened: Boolean(moreGrid),
        redBadgeText: excBadge?.textContent?.trim() ?? ''
      });
    }

    expect(snapshots).toHaveLength(3);
    expect(snapshots.every((s) => s.moreOpened && s.redBadgeText === '4')).toBe(true);

    // Verify ExceptionOverrideDialog renders as a mobile bottom sheet (`rounded-t-3xl` + `mobile-sticky-save`)
    act(() => {
      root.render(
        <ExceptionOverrideDialog
          prompt={{
            type: 'NEGATIVE_STOCK',
            title: 'Short Stock',
            problemSummary: 'Short by 2',
            entityType: 'invoice',
            entityId: 'inv-bs-1'
          }}
          user={makeOwner()}
          policies={DEFAULT_EXCEPTION_POLICIES}
          onConfirmProceed={() => {}}
          onSubmitForApproval={() => {}}
          onClose={() => {}}
        />
      );
    });
    const excDialog = container.querySelector('[data-testid="exception-override-dialog"]');
    expect(excDialog?.className).toContain('rounded-t-3xl');
    expect(excDialog?.innerHTML).toContain('mobile-sticky-save');

    // Verify NumericInput uses numeric/decimal mobile keypads
    act(() => {
      root.render(<NumericInput value={12} onChange={() => {}} allowDecimal ariaLabel="Amount" />);
    });
    expect(container.querySelector('input')?.getAttribute('inputmode')).toBe('decimal');
    act(() => {
      root.render(<NumericInput value={5} onChange={() => {}} ariaLabel="Quantity" />);
    });
    expect(container.querySelector('input')?.getAttribute('inputmode')).toBe('numeric');
  });
});
