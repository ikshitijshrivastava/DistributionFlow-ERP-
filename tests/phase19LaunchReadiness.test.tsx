import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadSavedLanguage, saveLanguage, t } from '../src/lib/i18n';
import { runGlobalSearch } from '../src/lib/helpIndex';
import { DashboardPanel } from '../src/components/DashboardPanel';
import { PrincipalBiPanel } from '../src/components/PrincipalBiPanel';
import { SubscriptionLicenseWidget } from '../src/components/SubscriptionLicenseWidget';
import { FieldHint } from '../src/components/FieldHint';
import { DEFAULT_PLATFORM_CONFIG, evaluateTenantAccess } from '../src/lib/ownerConsoleEngine';
import { calculateAgeingBuckets } from '../src/lib/orderToCashEngine';
import { computeGstr3bSummary } from '../src/lib/payablesAndGstr3bEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_DISTRIBUTOR_SNAPSHOTS,
  DEMO_INVOICES,
  DEMO_ORGANISATIONS,
  DEMO_PRINCIPAL_CLAIMS,
  DEMO_PRINCIPALS,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_INVOICES,
  DEMO_PURCHASE_ORDERS,
  DEMO_RETAILERS,
  DEMO_TARGETS,
  DEMO_VISITS
} from '../src/data/demoData';
import { UserProfile, UserRole } from '../src/types/domain';

function makeUser(role: UserRole): UserProfile {
  return {
    uid: `u-${role}`,
    email: `${role}@test.in`,
    displayName: `Test ${role}`,
    role,
    tenantId: 'tenant-sharma-blr',
    branchIds: ['br-blr-01'],
    territoryIds: ['BLR-East'],
    active: true
  };
}

describe('Phase 19: Zero-Training UX, 4-Language Persistence, Indian Synonyms, Strict Transitions & A11y', () => {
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

  it('persists selected Indian language (EN, HI, KN, TA) and translates full operational UI strings', () => {
    expect(loadSavedLanguage()).toBe('en');
    saveLanguage('hi');
    expect(loadSavedLanguage()).toBe('hi');
    saveLanguage('kn');
    expect(loadSavedLanguage()).toBe('kn');
    saveLanguage('ta');
    expect(loadSavedLanguage()).toBe('ta');

    // Verify everyday UI actions translated across all 4 languages
    expect(t('en', 'qaCreateBill')).toBe('Create GST Bill');
    expect(t('hi', 'qaCreateBill')).toContain('GST बिल');
    expect(t('kn', 'qaCreateBill')).toContain('GST ಬಿಲ್');
    expect(t('ta', 'qaCreateBill')).toContain('GST பில்');
    expect(t('hi', 'showAdvanced')).toContain('एडवांस');
    expect(t('kn', 'goLiveTitle')).toContain('ಸೆಟಪ್');
    expect(t('ta', 'quickActionsTitle')).toContain('செய்ய');
  });

  it('understands Indian business synonyms in Global Search (khata, udhaar, maal, parchi, bhada)', () => {
    const searchData = {
      retailers: DEMO_RETAILERS,
      products: DEMO_PRODUCTS,
      invoices: DEMO_INVOICES,
      purchaseOrders: DEMO_PURCHASE_ORDERS
    };
    expect(runGlobalSearch('khata', searchData).some((r) => r.targetTab === 'ledger')).toBe(true);
    expect(runGlobalSearch('udhaar', searchData).some((r) => r.targetTab === 'collections')).toBe(true);
    expect(runGlobalSearch('maal', searchData).some((r) => r.targetTab === 'inventory')).toBe(true);
    expect(runGlobalSearch('parchi', searchData).some((r) => r.targetTab === 'billing')).toBe(true);
    expect(runGlobalSearch('bhada', searchData).some((r) => r.targetTab === 'cashbook')).toBe(true);
  });

  it('renders Zero-Training Quick Actions in selected Indian language and accessible FieldHint tooltip', () => {
    const ageing = calculateAgeingBuckets(DEMO_INVOICES, '2026-12-14');
    const gstr3b = computeGstr3bSummary(DEMO_INVOICES, [], DEMO_PURCHASE_INVOICES, []);

    act(() => {
      root.render(
        <DashboardPanel
          user={makeUser('distributor_owner')}
          lang="hi"
          demoMode={false}
          companySettings={{ ...DEFAULT_DEMO_COMPANY_SETTINGS, gstin: '' }}
          branches={DEMO_BRANCHES}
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

    expect(container.textContent).toContain('अभी आप क्या करना चाहते हैं?');
    expect(container.textContent).toContain('GST बिल बनाएं');
    expect(container.textContent).toContain('शुरुआती सेटअप चेकलिस्ट');

    act(() => {
      root.render(<FieldHint term="FEFO" explanation="First-Expired, First-Out stock picking." />);
    });
    const btn = container.querySelector('button[aria-label="Explain FEFO"]') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    act(() => {
      btn?.click();
    });
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('First-Expired, First-Out');
  });

  it('enforces strict Principal Claim transition UI (SUBMITTED shows Verify/Reject only, NOT Approve) and honest UPI disclaimers', () => {
    act(() => {
      root.render(
        <PrincipalBiPanel
          mode="principal"
          user={makeUser('principal_admin')}
          principals={DEMO_PRINCIPALS}
          snapshots={DEMO_DISTRIBUTOR_SNAPSHOTS}
          claims={[{ ...DEMO_PRINCIPAL_CLAIMS[0], status: 'SUBMITTED' }]}
          setClaims={() => {}}
          products={DEMO_PRODUCTS}
          batches={DEMO_BATCHES}
          invoices={DEMO_INVOICES}
          onAudit={() => {}}
          onNotify={() => {}}
        />
      );
    });

    const buttons = Array.from(container.querySelectorAll('button')).map((b) => b.textContent?.trim() || '');
    expect(buttons.some((txt) => txt === 'Verify')).toBe(true);
    expect(buttons.some((txt) => txt.includes('Approve'))).toBe(false); // Cannot skip VERIFIED step!

    // Subscription widget clearly distinguishes UPI initiation from verified payment
    const usage = { activeUsers: 2, activeScreens: 1, warehouses: 1, monthlyInvoices: 5 };
    const access = evaluateTenantAccess(DEMO_ORGANISATIONS[0], usage, '2026-12-14');
    act(() => {
      root.render(
        <SubscriptionLicenseWidget
          org={DEMO_ORGANISATIONS[0]}
          companyName="Sharma Distributors"
          tenantId="tenant-sharma-blr"
          usage={usage}
          access={access}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          onRedeemKey={async () => ({ ok: true, message: 'ok' })}
        />
      );
    });
    expect(container.textContent).toContain('not auto-verified');
    expect(container.textContent).toContain('Initiate');
  });

  it('verifies all Phase 19 hardened security clauses in firestore.rules', () => {
    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    // 1. Invite revocation-only lock for distributor_owner
    expect(rulesText).toContain("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['active'])");
    // 2. Mandatory serverTimestamp on ALL audit_logs creates
    expect(rulesText).toContain('allow create: if request.resource.data.serverTimestamp == request.time');
    // 3. Individual journal line validation
    expect(rulesText).toContain('function validJournalLine(line)');
    expect(rulesText).toContain('function validJournalEntryPayload(data)');
    // 4. Strict Principal Claim state machine
    expect(rulesText).toContain('function validClaimStateTransition(oldStatus, newStatus)');
    // 5. Invoice payment settlement bounds
    expect(rulesText).toContain('request.resource.data.amountPaid <= resource.data.grandTotal');
    // 6. Field payment forced PENDING_RECONCILIATION
    expect(rulesText).toContain("request.resource.data.reconciliationStatus == 'PENDING_RECONCILIATION'");
  });
});
