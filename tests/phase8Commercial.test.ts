import { describe, it, expect } from 'vitest';
import {
  calculateGstCreditNote,
  createCleanTenantBootstrap,
  DEFAULT_DEMO_COMPANY_SETTINGS,
  generateInviteCode,
  validateCompanySettings,
  validateInviteCode
} from '../src/lib/teamCompanyEngine';
import { hasPermission } from '../src/lib/rbac';
import { GSTInvoice, TenantInvite, UserProfile } from '../src/types/domain';

describe('Phase 8: Commercial Security, Staff Invites, Credit Notes & Company Settings', () => {
  it('validates active, expired, redeemed, and revoked staff invite codes', () => {
    const code = generateInviteCode('DF');
    expect(code).toMatch(/^DF-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const baseInvite: TenantInvite = {
      id: code,
      code,
      tenantId: 'tenant-abc12345',
      companyName: 'Apex Distributors',
      role: 'accountant',
      branchIds: ['br-hq-01'],
      active: true,
      createdBy: 'Owner',
      createdAt: '2026-12-01T00:00:00Z',
      expiresAt: '2026-12-20T00:00:00Z'
    };

    expect(validateInviteCode(baseInvite, '2026-12-09T00:00:00Z').valid).toBe(true);
    expect(validateInviteCode({ ...baseInvite, active: false }, '2026-12-09T00:00:00Z').valid).toBe(false);
    expect(validateInviteCode({ ...baseInvite, usedByUid: 'u-99' }, '2026-12-09T00:00:00Z').valid).toBe(false);
    expect(validateInviteCode(baseInvite, '2026-12-25T00:00:00Z').valid).toBe(false);
  });

  it('calculates proportional Intra-State (CGST+SGST) and Inter-State (IGST) Credit Notes', () => {
    const intraInv: GSTInvoice = {
      id: 'inv-1', invoiceNumber: 'INV/26-27/001', salesOrderId: 'so-1',
      retailerId: 'ret-1', retailerName: 'Mart', sellerStateCode: '29', buyerStateCode: '29',
      supplyType: 'INTRA_STATE', invoiceDate: '2026-12-08', dueDate: '2026-12-23',
      lines: [], totalTaxableValue: 10000, totalCgst: 900, totalSgst: 900, totalIgst: 0,
      totalCess: 0, roundOff: 0, grandTotal: 11800, amountPaid: 0, balanceDue: 11800, status: 'UNPAID'
    };

    const cnIntra = calculateGstCreditNote(intraInv, 5000, 'SALES_RETURN', 'CN/26-27/001');
    expect(cnIntra.taxableAmount).toBe(5000);
    expect(cnIntra.cgstAmount).toBe(450);
    expect(cnIntra.sgstAmount).toBe(450);
    expect(cnIntra.igstAmount).toBe(0);
    expect(cnIntra.totalCredit).toBe(5900);

    const interInv: GSTInvoice = {
      ...intraInv, buyerStateCode: '33', supplyType: 'INTER_STATE',
      totalCgst: 0, totalSgst: 0, totalIgst: 1800
    };
    const cnInter = calculateGstCreditNote(interInv, 2000, 'DAMAGE_CLAIM', 'CN/26-27/002');
    expect(cnInter.cgstAmount).toBe(0);
    expect(cnInter.sgstAmount).toBe(0);
    expect(cnInter.igstAmount).toBe(360);
    expect(cnInter.totalCredit).toBe(2360);
  });

  it('validates Company Settings GSTIN and bootstraps clean tenant without demo data', () => {
    expect(validateCompanySettings(DEFAULT_DEMO_COMPANY_SETTINGS).valid).toBe(true);
    expect(validateCompanySettings({ ...DEFAULT_DEMO_COMPANY_SETTINGS, gstin: 'BADGSTIN' }).valid).toBe(false);

    const clean = createCleanTenantBootstrap('tenant-new1', 'Kaveri Foods', 'uid-1', 'Ravi', 'ravi@kaveri.in', '29');
    expect(clean.companySettings.legalName).toBe('Kaveri Foods');
    expect(clean.companySettings.legalName).not.toContain('Sharma');
    expect(clean.branches).toHaveLength(1);
    expect(clean.auditLogs[0].action).toBe('WORKSPACE_PROVISIONED');
  });

  it('enforces strict principal_admin RBAC boundaries (no SaaS Admin or ERP Admin access)', () => {
    const principal: UserProfile = {
      uid: 'p1', email: 'admin@principal.in', displayName: 'Principal',
      role: 'principal_admin', tenantId: 't1', branchIds: [], territoryIds: [], active: true
    };
    expect(hasPermission(principal, 'view_principal_portal')).toBe(true);
    expect(hasPermission(principal, 'manage_saas_admin')).toBe(false);
    expect(hasPermission(principal, 'manage_erp_integrations')).toBe(false);
    expect(hasPermission(principal, 'manage_team')).toBe(false);
  });
});
