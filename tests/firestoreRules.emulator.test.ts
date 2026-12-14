import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const TENANT_A = 'tenant-alpha';
const TENANT_B = 'tenant-beta';

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'distributionflow-erp-test',
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8')
    }
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  const futureMs = Date.now() + 30 * 24 * 60 * 60 * 1000;

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // Seed Tenant A (Active) & Tenant B (Active)
    await setDoc(doc(db, 'tenants', TENANT_A), {
      tenantId: TENANT_A,
      companyName: 'Alpha Distributors',
      ownerUid: 'owner-a',
      planId: 'GROWTH',
      status: 'ACTIVE',
      accessExpiresAtMs: futureMs
    });
    await setDoc(doc(db, 'tenants', TENANT_B), {
      tenantId: TENANT_B,
      companyName: 'Beta Distributors',
      ownerUid: 'owner-b',
      planId: 'STARTER',
      status: 'ACTIVE',
      accessExpiresAtMs: futureMs
    });

    // Seed Tenant A Users across roles
    const users = [
      { uid: 'owner-a', role: 'distributor_owner', email: 'owner@a.in', displayName: 'Owner A' },
      { uid: 'acc-a', role: 'accountant', email: 'acc@a.in', displayName: 'Accountant A' },
      { uid: 'rep-a', role: 'sales_rep', email: 'rep@a.in', displayName: 'Sales Rep A' },
      { uid: 'del-a', role: 'delivery_exec', email: 'del@a.in', displayName: 'Delivery A' },
      { uid: 'ret-a1', role: 'retailer', email: 'r1@a.in', displayName: 'Retailer 1', retailerId: 'ret-01' },
      { uid: 'prin-a', role: 'principal_admin', email: 'prin@a.in', displayName: 'Principal Admin' }
    ];
    for (const u of users) {
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', u.uid), {
        ...u,
        tenantId: TENANT_A,
        active: true
      });
    }
    await setDoc(doc(db, 'tenants', TENANT_B, 'users', 'owner-b'), {
      uid: 'owner-b',
      role: 'distributor_owner',
      email: 'owner@b.in',
      displayName: 'Owner B',
      tenantId: TENANT_B,
      active: true
    });

    // Seed Tenant A Business Records
    await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-01'), { id: 'ret-01', name: 'Mart 1', creditLimit: 50000, outstandingBalance: 10000 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-02'), { id: 'ret-02', name: 'Mart 2', creditLimit: 50000, outstandingBalance: 20000 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      id: 'inv-1', invoiceNumber: 'INV/001', retailerId: 'ret-01', grandTotal: 10000, totalTaxableValue: 8474.58,
      amountPaid: 0, balanceDue: 10000, status: 'UNPAID'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-2'), {
      id: 'inv-2', invoiceNumber: 'INV/002', retailerId: 'ret-02', grandTotal: 5000, totalTaxableValue: 4237.29,
      amountPaid: 0, balanceDue: 5000, status: 'UNPAID'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'purchase_invoices', 'pinv-1'), {
      id: 'pinv-1', supplierInvoiceNo: 'SUP/01', grandTotal: 25000, taxableValue: 21186.44, amountPaid: 0, balanceDue: 25000, status: 'UNPAID'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), {
      id: 'clm-1', claimNumber: 'CLM/001', principalId: 'pr-01', amount: 5000, status: 'SUBMITTED'
    });
    await setDoc(doc(db, 'tenant_invites', 'DF-TEST-1111'), {
      code: 'DF-TEST-1111', tenantId: TENANT_A, role: 'sales_rep', active: true
    });
    await setDoc(doc(db, 'tenants', TENANT_B, 'retailers', 'ret-b1'), { id: 'ret-b1', name: 'Beta Mart', creditLimit: 10000, outstandingBalance: 0 });
  });
});

describe('Phase 19 Real Firebase Emulator Security Rules Suite', () => {
  it('1. Enforces strict cross-tenant isolation (Owner A cannot read or write Tenant B)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-01')));
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_B, 'retailers', 'ret-b1')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_B, 'retailers', 'hack'), { id: 'hack', name: 'Hack' }));
  });

  it('2. Blocks Distributor Owner commercial privilege escalation on /tenants/{id}', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), { customMaxUsers: 999 }));
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), { planId: 'ENTERPRISE' }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A), { companyName: 'Alpha Distributors LLP' }));
  });

  it('3. Restricts Distributor Owner invite updates strictly to revocation (blocks role tampering)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'tenant_invites', 'DF-TEST-1111'), { role: 'distributor_owner' }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenant_invites', 'DF-TEST-1111'), { active: false }));
  });

  it('4. Enforces MANDATORY serverTimestamp and verified caller identity on audit_logs', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Missing serverTimestamp -> REJECTED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-bad-1'), {
      id: 'aud-bad-1', actorUid: 'owner-a', actorRole: 'distributor_owner', action: 'TEST', entityType: 'invoice', entityId: 'inv-1'
    }));
    // Spoofed actorUid -> REJECTED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-bad-2'), {
      id: 'aud-bad-2', actorUid: 'acc-a', actorRole: 'accountant', action: 'TEST', entityType: 'invoice', entityId: 'inv-1', serverTimestamp: serverTimestamp()
    }));
    // Valid caller + serverTimestamp -> ALLOWED
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-ok-1'), {
      id: 'aud-ok-1', actorUid: 'owner-a', actorRole: 'distributor_owner', action: 'TEST', entityType: 'invoice', entityId: 'inv-1', serverTimestamp: serverTimestamp()
    }));
  });

  it('5. Validates individual accounting journal lines & exact sum parity against declared totals', async () => {
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    // Fake declared totals (lines sum to 50, declared 100) -> REJECTED
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'journal_entries', 'je-bad'), {
      id: 'je-bad', totalDebit: 100, totalCredit: 100,
      lines: [
        { accountCode: '1010', debit: 50, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 50 }
      ]
    }));
    // Invalid account code -> REJECTED
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'journal_entries', 'je-bad-acc'), {
      id: 'je-bad-acc', totalDebit: 100, totalCredit: 100,
      lines: [
        { accountCode: '9999', debit: 100, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 100 }
      ]
    }));
    // Valid balanced 2-line journal -> ALLOWED
    await assertSucceeds(setDoc(doc(accA, 'tenants', TENANT_A, 'journal_entries', 'je-ok'), {
      id: 'je-ok', totalDebit: 1000, totalCredit: 1000,
      lines: [
        { accountCode: '1010', debit: 1000, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 1000 }
      ]
    }));
  });

  it('6. Enforces invoice payment bounds & status parity (blocks overpayment or PAID with balanceDue > 0)', async () => {
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    // Marking PAID while balanceDue > 0 -> REJECTED
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      amountPaid: 5000, balanceDue: 5000, status: 'PAID'
    }));
    // Overpaying grandTotal -> REJECTED
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      amountPaid: 12000, balanceDue: 0, status: 'PAID'
    }));
    // Valid partial payment -> ALLOWED
    await assertSucceeds(updateDoc(doc(accA, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      amountPaid: 4000, balanceDue: 6000, status: 'PARTIAL'
    }));
  });

  it('7. Enforces strict Principal Claim state transitions (SUBMITTED -> VERIFIED -> APPROVED -> SETTLED)', async () => {
    const prinA = testEnv.authenticatedContext('prin-a').firestore();
    // Skipping VERIFIED directly to SETTLED -> REJECTED
    await assertFails(updateDoc(doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), {
      status: 'SETTLED'
    }));
    // Valid SUBMITTED -> VERIFIED -> ALLOWED
    await assertSucceeds(updateDoc(doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), {
      status: 'VERIFIED', reviewedBy: 'Principal Admin'
    }));
    // Valid VERIFIED -> APPROVED -> ALLOWED
    await assertSucceeds(updateDoc(doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), {
      status: 'APPROVED', approvedBy: 'Principal Admin'
    }));
  });

  it('8. Strictly isolates B2B Retailer accounts to own retailerId only', async () => {
    const ret1 = testEnv.authenticatedContext('ret-a1').firestore();
    await assertSucceeds(getDoc(doc(ret1, 'tenants', TENANT_A, 'retailers', 'ret-01')));
    await assertFails(getDoc(doc(ret1, 'tenants', TENANT_A, 'retailers', 'ret-02')));
    await assertSucceeds(getDoc(doc(ret1, 'tenants', TENANT_A, 'invoices', 'inv-1')));
    await assertFails(getDoc(doc(ret1, 'tenants', TENANT_A, 'invoices', 'inv-2')));
  });

  it('9. Blocks Sales Rep & Delivery Exec from supplier bills and forces PENDING_RECONCILIATION on field payments', async () => {
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'purchase_invoices', 'pinv-1')));
    // Trying to submit RECONCILED payment as sales_rep -> REJECTED
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'payments', 'pay-bad'), {
      id: 'pay-bad', retailerId: 'ret-01', amount: 1000, mode: 'UPI', collectedByUid: 'rep-a', reconciliationStatus: 'RECONCILED'
    }));
    // Submitting PENDING_RECONCILIATION payment -> ALLOWED
    await assertSucceeds(setDoc(doc(repA, 'tenants', TENANT_A, 'payments', 'pay-ok'), {
      id: 'pay-ok', retailerId: 'ret-01', amount: 1000, mode: 'UPI', collectedByUid: 'rep-a', reconciliationStatus: 'PENDING_RECONCILIATION'
    }));
  });

  it('10. Blocks ALL business writes immediately when a tenant is SUSPENDED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), { status: 'SUSPENDED' });
    });
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-new'), {
      id: 'ret-new', name: 'Blocked Mart', creditLimit: 1000, outstandingBalance: 0
    }));
  });
});
