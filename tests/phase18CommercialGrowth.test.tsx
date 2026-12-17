import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  buildSaasGstTaxSplit,
  buildUpiPaymentLink,
  buildWhatsAppRenewalNudgeUrl,
  computeOnboardingChecklist,
  computeTenantHealthAndRadar
} from '../src/lib/commercialGrowthEngine';
import {
  calculatePlanPrice,
  createSaasBillingInvoice,
  DEFAULT_PLATFORM_CONFIG
} from '../src/lib/ownerConsoleEngine';
import { SAAS_PLANS } from '../src/lib/saasEngine';
import { DEFAULT_DEMO_COMPANY_SETTINGS } from '../src/lib/teamCompanyEngine';
import { VendorDocumentPreviewModal } from '../src/components/VendorDocumentPreviewModal';
import { HelpCenterPanel } from '../src/components/HelpCenterPanel';
import { PartyLedgerPanel } from '../src/components/PartyLedgerPanel';
import {
  DEMO_BATCHES,
  DEMO_BRANCHES,
  DEMO_INVOICES,
  DEMO_ORGANISATIONS,
  DEMO_PRODUCTS,
  DEMO_RETAILERS
} from '../src/data/demoData';
import { TenantOrganisation, UserProfile, VendorSupportTicket } from '../src/types/domain';

describe('Phase 18: Commercial Growth — SAC 998314 Invoices, Proposals, Renewal Radar, UPI Intent, Customer Support & Retailer Self-Service', () => {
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

  it('builds valid NPCI UPI deep links and computes SAC 998314 Intra-State (CGST+SGST) vs Inter-State (IGST) tax splits', () => {
    const upi = buildUpiPaymentLink({
      upiId: 'flowsoftwares@upi',
      payeeName: 'FlowSoftwares',
      amountINR: 4128.82,
      note: 'GROWTH Renewal'
    });
    expect(upi.startsWith('upi://pay?')).toBe(true);
    expect(upi).toContain('pa=flowsoftwares%40upi');
    expect(upi).toContain('am=4128.82');
    expect(upi).toContain('cu=INR');
    expect(buildUpiPaymentLink({ upiId: 'invalid', payeeName: 'Test' })).toBe('');

    const subInv = createSaasBillingInvoice({
      invoiceNumber: 'DF-SUB/0009',
      tenantId: 'tenant-01',
      companyName: 'Apex Distributors',
      planId: 'GROWTH',
      billingCycleDays: 30,
      baseAmountINR: 3499,
      paymentMode: 'UPI',
      referenceNo: 'UTR-7788',
      paidDate: '2026-12-14'
    });

    const intra = buildSaasGstTaxSplit({ ...subInv, customerStateCode: '29' }, '29');
    expect(intra.sacCode).toBe('998314');
    expect(intra.supplyType).toBe('INTRA_STATE');
    expect(intra.cgstAmountINR).toBe(314.91);
    expect(intra.sgstAmountINR).toBe(314.91);
    expect(intra.igstAmountINR).toBe(0);

    const inter = buildSaasGstTaxSplit({ ...subInv, customerStateCode: '27' }, '29');
    expect(inter.supplyType).toBe('INTER_STATE');
    expect(inter.igstAmountINR).toBe(629.82);
    expect(inter.cgstAmountINR).toBe(0);
  });

  it('scores Tenant Health, flags Expiring/Upsell/Suspended accounts on Renewal Radar & computes Go-Live Onboarding Checklist', () => {
    const orgs: TenantOrganisation[] = [
      { ...DEMO_ORGANISATIONS[0], planId: 'STARTER', status: 'ACTIVE', licenseExpiresAt: '2026-12-18', activeUsersCount: 9, monthlyInvoicesCount: 920 },
      { ...DEMO_ORGANISATIONS[1], planId: 'STARTER', status: 'ACTIVE', licenseExpiresAt: '2027-06-01', activeUsersCount: 9, monthlyInvoicesCount: 900 },
      { ...DEMO_ORGANISATIONS[1], tenantId: 'tenant-susp', companyName: 'Suspended Co', status: 'SUSPENDED' }
    ];
    const radar = computeTenantHealthAndRadar(orgs, SAAS_PLANS, '2026-12-14');
    expect(radar.expiringSoonCount).toBe(1);
    expect(radar.upsellReadyCount).toBe(1);
    expect(radar.atRiskCount).toBe(1);

    const nudgeUrl = buildWhatsAppRenewalNudgeUrl(radar.insights[0], 'DistributionFlow-ERP', 'flow@upi', 1499);
    expect(decodeURIComponent(nudgeUrl)).toContain('flow@upi');

    const checklist = computeOnboardingChecklist({
      companySettings: DEFAULT_DEMO_COMPANY_SETTINGS,
      branches: DEMO_BRANCHES,
      retailers: DEMO_RETAILERS,
      products: DEMO_PRODUCTS,
      batches: DEMO_BATCHES,
      invoices: DEMO_INVOICES
    });
    expect(checklist.isComplete).toBe(true);
    expect(checklist.percentComplete).toBe(100);

    const emptyChecklist = computeOnboardingChecklist({
      companySettings: { ...DEFAULT_DEMO_COMPANY_SETTINGS, gstin: '' },
      branches: [],
      retailers: [],
      products: [],
      batches: [],
      invoices: []
    });
    expect(emptyChecklist.completedCount).toBe(0);
    expect(emptyChecklist.isComplete).toBe(false);
  });

  it('renders printable SAC 998314 SaaS Tax Invoice & Commercial Proposal PDF modals cleanly', () => {
    const subInv = createSaasBillingInvoice({
      invoiceNumber: 'DF-SUB/0010',
      tenantId: 'tenant-sharma-blr',
      companyName: 'Sharma Distributors Pvt Ltd',
      planId: 'GROWTH',
      billingCycleDays: 365,
      baseAmountINR: 33590,
      paymentMode: 'UPI',
      referenceNo: 'UTR-998811',
      paidDate: '2026-12-14'
    });

    act(() => {
      root.render(
        <VendorDocumentPreviewModal
          doc={{ kind: 'saas_invoice', invoice: { ...subInv, customerStateCode: '29' } }}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          onClose={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('TAX INVOICE');
    expect(container.textContent).toContain('998314');
    expect(container.textContent).toContain('DF-SUB/0010');

    const quote = calculatePlanPrice(SAAS_PLANS.GROWTH, 365, 5, 2);
    act(() => {
      root.render(
        <VendorDocumentPreviewModal
          doc={{
            kind: 'commercial_proposal',
            prospectName: 'Mahalakshmi FMCG Agencies',
            plan: SAAS_PLANS.GROWTH,
            extraUsers: 5,
            extraScreens: 2,
            quote
          }}
          platformConfig={DEFAULT_PLATFORM_CONFIG}
          onClose={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('COMMERCIAL SUBSCRIPTION PROPOSAL');
    expect(container.textContent).toContain('Mahalakshmi FMCG Agencies');
    expect(container.textContent).toContain('40 Users');
    expect(container.textContent).toContain('12 Active Screens');
  });

  it('renders Customer Support Ticket form in HelpCenterPanel, isolates Retailer PartyLedgerPanel, and verifies Phase 18 Firestore rules', () => {
    const myTicket: VendorSupportTicket = {
      id: 'vtkt-cust-1',
      ticketNumber: 'SUP/26-27/010',
      tenantId: 'tenant-sharma-blr',
      companyName: 'Sharma Distributors',
      reporterName: 'Anand Sharma',
      category: 'GST_FILING',
      priority: 'HIGH',
      status: 'OPEN',
      subject: 'Need help verifying HSN summary',
      assignedTo: 'Support Queue',
      createdAt: '2026-12-14',
      updatedAt: '2026-12-14'
    };

    act(() => {
      root.render(
        <HelpCenterPanel
          isSuperAdmin={false}
          mySupportTickets={[myTicket]}
          onSubmitSupportTicket={async () => {}}
          onGoToTab={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Need Help? Raise a Direct Support Ticket');
    expect(container.textContent).toContain('SUP/26-27/010');
    expect(container.textContent).not.toContain('H-1201');

    // Retailer viewing PartyLedgerPanel sees ONLY their own retailerId, never competing retailers
    const retailerUser: UserProfile = {
      uid: 'u-ret-1',
      email: 'buyer@svmart.in',
      displayName: 'SV Buyer',
      role: 'retailer',
      tenantId: 'tenant-sharma-blr',
      branchIds: ['br-blr-01'],
      territoryIds: ['BLR-East'],
      retailerId: 'ret-01',
      active: true
    };
    act(() => {
      root.render(
        <PartyLedgerPanel
          user={retailerUser}
          companySettings={DEFAULT_DEMO_COMPANY_SETTINGS}
          retailers={DEMO_RETAILERS}
          invoices={DEMO_INVOICES}
          payments={[]}
          creditNotes={[]}
          onNotify={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Sri Venkateshwara Super Mart');
    expect(container.textContent).toContain('My Account Statement');
    expect(container.textContent).not.toContain('Lakshmi Kirana & General Stores');

    const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesText).toContain('isTenantMember(request.resource.data.tenantId)');
    expect(rulesText).toContain("request.resource.data.status == 'OPEN'");
    expect(rulesText).toContain('isTenantMember(resource.data.tenantId)');
  });
});
