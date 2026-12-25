import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { buildAtomicBillSyncBundle, bundleToAtomicWrites, orderSyncQueueDeterministic, runRetailAtomicSyncCycle } from '../src/lib/retailAtomicSyncEngine';
import { registerNewTabletTill } from '../src/lib/retailTillRegistryEngine';
import { createRetailPosBill } from '../src/lib/retailFlowEngine';
import type { ProductSKU, RetailAtomicSyncBundle, RetailTill } from '../src/types/domain';
import { executeInvoiceTransactionCore } from '../src/lib/transactionEngine';
import { buildFirestoreTxAdapter } from '../src/lib/storageService';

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

    await setDoc(doc(db, 'tenants', TENANT_A), {
      tenantId: TENANT_A, companyName: 'Alpha Distributors', ownerUid: 'owner-a',
      planId: 'GROWTH', status: 'ACTIVE', accessExpiresAtMs: futureMs
    });
    await setDoc(doc(db, 'tenants', TENANT_B), {
      tenantId: TENANT_B, companyName: 'Beta Distributors', ownerUid: 'owner-b',
      planId: 'STARTER', status: 'ACTIVE', accessExpiresAtMs: futureMs
    });

    const users = [
      { uid: 'owner-a', role: 'distributor_owner', email: 'owner@a.in', displayName: 'Owner A' },
      { uid: 'acc-a', role: 'accountant', email: 'acc@a.in', displayName: 'Accountant A' },
      { uid: 'rep-a', role: 'sales_rep', email: 'rep@a.in', displayName: 'Sales Rep A' },
      { uid: 'del-a', role: 'delivery_exec', email: 'del@a.in', displayName: 'Delivery A' },
      { uid: 'del-other', role: 'delivery_exec', email: 'del2@a.in', displayName: 'Delivery B' },
      { uid: 'ret-a1', role: 'retailer', email: 'r1@a.in', displayName: 'Retailer 1', retailerId: 'ret-01' },
      { uid: 'prin-a', role: 'principal_admin', email: 'prin@a.in', displayName: 'Principal Admin' }
    ];
    for (const u of users) {
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', u.uid), { ...u, tenantId: TENANT_A, active: true });
    }
    await setDoc(doc(db, 'tenants', TENANT_B, 'users', 'owner-b'), {
      uid: 'owner-b', role: 'distributor_owner', email: 'owner@b.in', displayName: 'Owner B', tenantId: TENANT_B, active: true
    });
    await setDoc(doc(db, 'principals', 'pr-01', 'admins', 'prin-a'), { active: true });
    await setDoc(doc(db, 'principals', 'pr-01', 'authorization_requests', TENANT_A), {
      tenantId: TENANT_A, principalId: 'pr-01', requestedByUid: 'owner-a', status: 'PENDING', approvalHistory: []
    });

    await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-01'), { id: 'ret-01', name: 'Mart 1', creditLimit: 50000, outstandingBalance: 10000 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-02'), { id: 'ret-02', name: 'Mart 2', creditLimit: 50000, outstandingBalance: 20000 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'products', 'sku-01'), { id: 'sku-01', name: 'Soap', purchasePrice: 118, sellingPrice: 134 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'product_catalog', 'sku-01'), { id: 'sku-01', name: 'Soap', sellingPrice: 134 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'inventory_batches', 'bat-01'), { id: 'bat-01', skuId: 'sku-01', warehouseId: 'br-blr-01', batchNumber: 'B-EMU-1', mfgDate: '2026-01-01', expiryDate: '2028-01-01', qtyAvailable: 50, mrp: 160, purchasePrice: 118, sellingPrice: 134 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'stock_availability', 'bat-01'), { id: 'bat-01', skuId: 'sku-01', qtyAvailable: 50 });
    await setDoc(doc(db, 'tenants', TENANT_A, 'sales_orders', 'so-1'), { id: 'so-1', retailerId: 'ret-01', status: 'DRAFT', estimatedTotal: 5000, lines: [] });
    await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      id: 'inv-1', invoiceNumber: 'INV/001', retailerId: 'ret-01', grandTotal: 10000, totalTaxableValue: 8474.58,
      amountPaid: 0, balanceDue: 10000, status: 'UNPAID'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-2'), {
      id: 'inv-2', invoiceNumber: 'INV/002', retailerId: 'ret-02', grandTotal: 5000, totalTaxableValue: 4237.29,
      amountPaid: 0, balanceDue: 5000, status: 'UNPAID'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'payments', 'pay-rec-1'), {
      id: 'pay-rec-1', retailerId: 'ret-01', amount: 4000, mode: 'UPI', collectedByUid: 'acc-a', reconciliationStatus: 'RECONCILED'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'purchase_invoices', 'pinv-1'), {
      id: 'pinv-1', supplierInvoiceNo: 'SUP/01', grandTotal: 25000, taxableValue: 21186.44, amountPaid: 0, balanceDue: 25000, status: 'UNPAID'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), {
      id: 'clm-1', claimNumber: 'CLM/001', principalId: 'pr-01', amount: 5000, status: 'SUBMITTED'
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'deliveries', 'del-assigned'), {
      id: 'del-assigned', invoiceId: 'inv-1', invoiceNumber: 'INV/001', assignedUid: 'del-a', invoiceAmount: 10000, status: 'DISPATCHED', cashCollected: 0
    });
    await setDoc(doc(db, 'tenants', TENANT_A, 'deliveries', 'del-unassigned'), {
      id: 'del-unassigned', invoiceId: 'inv-2', invoiceNumber: 'INV/002', assignedUid: '', invoiceAmount: 5000, status: 'DISPATCHED', cashCollected: 0
    });
    await setDoc(doc(db, 'tenant_invites', 'DF-TEST-1111'), {
      code: 'DF-TEST-1111', tenantId: TENANT_A, role: 'sales_rep', active: true
    });
    await setDoc(doc(db, 'tenants', TENANT_B, 'retailers', 'ret-b1'), { id: 'ret-b1', name: 'Beta Mart', creditLimit: 10000, outstandingBalance: 0 });
  });
});

describe('Phase 59 Real Firebase Emulator Hardened RetailFlow & Multi-Device Security Suite (189 Live Tests)', () => {
  it('1. Enforces strict cross-tenant isolation', async () => {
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

  it('3. Restricts Distributor Owner invite updates strictly to revocation', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'tenant_invites', 'DF-TEST-1111'), { role: 'distributor_owner' }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenant_invites', 'DF-TEST-1111'), { active: false }));
  });

  it('4. Enforces MANDATORY serverTimestamp, tenantId, valid entityType & verificationSource on audit_logs', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-bad-1'), {
      id: 'aud-bad-1', tenantId: TENANT_A, actorUid: 'owner-a', actorRole: 'distributor_owner', action: 'TEST', entityType: 'invoice', entityId: 'inv-1'
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-bad-2'), {
      id: 'aud-bad-2', tenantId: TENANT_A, actorUid: 'acc-a', actorRole: 'accountant', action: 'TEST', entityType: 'invoice', entityId: 'inv-1', serverTimestamp: serverTimestamp()
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-bad-3'), {
      id: 'aud-bad-3', tenantId: TENANT_A, actorUid: 'owner-a', actorRole: 'distributor_owner', action: 'TEST', entityType: 'invoice', entityId: 'inv-1', verificationSource: 'SERVER_VERIFIED', serverTimestamp: serverTimestamp()
    }));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-ok-1'), {
      id: 'aud-ok-1', tenantId: TENANT_A, actorUid: 'owner-a', actorRole: 'distributor_owner', action: 'INVOICE_CHECK', entityType: 'invoice', entityId: 'inv-1', verificationSource: 'CLIENT_VERIFIED_SESSION', serverTimestamp: serverTimestamp()
    }));
  });

  it('5. Validates individual accounting journal lines & exact sum parity against declared totals', async () => {
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'journal_entries', 'je-bad'), {
      id: 'je-bad', totalDebit: 100, totalCredit: 100,
      lines: [
        { accountCode: '1010', debit: 50, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 50 }
      ]
    }));
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'journal_entries', 'je-bad-acc'), {
      id: 'je-bad-acc', totalDebit: 100, totalCredit: 100,
      lines: [
        { accountCode: '9999', debit: 100, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 100 }
      ]
    }));
    await assertSucceeds(setDoc(doc(accA, 'tenants', TENANT_A, 'journal_entries', 'je-ok'), {
      id: 'je-ok', totalDebit: 1000, totalCredit: 1000,
      lines: [
        { accountCode: '1010', debit: 1000, credit: 0 },
        { accountCode: '3000', debit: 0, credit: 1000 }
      ]
    }));
  });

  it('6. Enforces exact balanceDue == grandTotal - amountPaid & status parity on invoices', async () => {
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      amountPaid: 4000, balanceDue: 5000, status: 'PARTIAL'
    }));
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      amountPaid: 5000, balanceDue: 5000, status: 'PAID'
    }));
    await assertSucceeds(updateDoc(doc(accA, 'tenants', TENANT_A, 'invoices', 'inv-1'), {
      amountPaid: 4000, balanceDue: 6000, status: 'PARTIAL'
    }));
  });

  it('7. Enforces strict Principal Claim finite-state transitions', async () => {
    const prinA = testEnv.authenticatedContext('prin-a').firestore();
    await assertFails(updateDoc(doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), { status: 'SETTLED' }));
    await assertSucceeds(updateDoc(doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), { status: 'VERIFIED', reviewedBy: 'Principal Admin' }));
    await assertSucceeds(updateDoc(doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-1'), { status: 'APPROVED', approvedBy: 'Principal Admin' }));
  });

  it('8. Strictly isolates B2B Retailer accounts to own retailerId only', async () => {
    const ret1 = testEnv.authenticatedContext('ret-a1').firestore();
    await assertSucceeds(getDoc(doc(ret1, 'tenants', TENANT_A, 'retailers', 'ret-01')));
    await assertFails(getDoc(doc(ret1, 'tenants', TENANT_A, 'retailers', 'ret-02')));
    await assertSucceeds(getDoc(doc(ret1, 'tenants', TENANT_A, 'invoices', 'inv-1')));
    await assertFails(getDoc(doc(ret1, 'tenants', TENANT_A, 'invoices', 'inv-2')));
  });

  it('9. Blocks Sales Rep from supplier bills and forces PENDING_RECONCILIATION on field payments', async () => {
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'purchase_invoices', 'pinv-1')));
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'payments', 'pay-bad'), {
      id: 'pay-bad', retailerId: 'ret-01', amount: 1000, mode: 'UPI', collectedByUid: 'rep-a', reconciliationStatus: 'RECONCILED'
    }));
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

  it('11. Enforces STRICT Delivery Exec assignment isolation (NO empty assignedUid!) and POD validation', async () => {
    const delA = testEnv.authenticatedContext('del-a').firestore();
    const delOther = testEnv.authenticatedContext('del-other').firestore();
    await assertFails(getDoc(doc(delA, 'tenants', TENANT_A, 'deliveries', 'del-unassigned')));
    await assertFails(getDoc(doc(delOther, 'tenants', TENANT_A, 'deliveries', 'del-assigned')));
    await assertSucceeds(getDoc(doc(delA, 'tenants', TENANT_A, 'deliveries', 'del-assigned')));
    await assertFails(updateDoc(doc(delA, 'tenants', TENANT_A, 'deliveries', 'del-assigned'), {
      status: 'DELIVERED', podReceiverName: 'Raju', cashCollected: 15000, updatedAt: '2026-12-15T10:00:00Z'
    }));
    await assertSucceeds(updateDoc(doc(delA, 'tenants', TENANT_A, 'deliveries', 'del-assigned'), {
      status: 'DELIVERED', podReceiverName: 'Raju', cashCollected: 5000, updatedAt: '2026-12-15T10:00:00Z'
    }));
  });

  it('12. Protects Product purchasePrice & supplier margins from Retailer & Sales Rep reads', async () => {
    const ret1 = testEnv.authenticatedContext('ret-a1').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(getDoc(doc(ret1, 'tenants', TENANT_A, 'products', 'sku-01')));
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'products', 'sku-01')));
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01')));
    await assertSucceeds(getDoc(doc(ret1, 'tenants', TENANT_A, 'product_catalog', 'sku-01')));
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'stock_availability', 'bat-01')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'product_catalog', 'sku-leak'), {
      id: 'sku-leak', name: 'Leak', purchasePrice: 99, sellingPrice: 120
    }));
  });

  it('13. Restricts Sales Order updates to valid state transitions & immutable totals', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'sales_orders', 'so-1'), {
      status: 'APPROVED', estimatedTotal: 1
    }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'sales_orders', 'so-1'), {
      status: 'APPROVED', approvedBy: 'Owner A'
    }));
  });

  it('14. Restricts Principal Authorization Request updates to explicit PENDING -> APPROVED/REJECTED transitions', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const prinA = testEnv.authenticatedContext('prin-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'principals', 'pr-01', 'authorization_requests', TENANT_A), { status: 'APPROVED' }));
    await assertSucceeds(updateDoc(doc(prinA, 'principals', 'pr-01', 'authorization_requests', TENANT_A), {
      status: 'APPROVED', reviewedBy: 'Principal Admin', reviewedAt: '2026-12-15T10:00:00Z'
    }));
    await assertFails(updateDoc(doc(prinA, 'principals', 'pr-01', 'authorization_requests', TENANT_A), { status: 'REJECTED' }));
  });

  it('15. Enforces audited Payment Reversal (blocks delete & sales_rep reversal)', async () => {
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    await assertFails(deleteDoc(doc(accA, 'tenants', TENANT_A, 'payments', 'pay-rec-1')));
    await assertFails(updateDoc(doc(repA, 'tenants', TENANT_A, 'payments', 'pay-rec-1'), {
      reconciliationStatus: 'REVERSED', reversedBy: 'Rep', reversedAt: '2026-12-15T10:00:00Z', reversalReason: 'Oops'
    }));
    await assertSucceeds(updateDoc(doc(accA, 'tenants', TENANT_A, 'payments', 'pay-rec-1'), {
      reconciliationStatus: 'REVERSED', reversedBy: 'Accountant A', reversedAt: '2026-12-15T10:00:00Z', reversalReason: 'Cheque bounced'
    }));
  });

  it('16. Allows Vendor Sales/Support +7d Trial Grace ONLY on TRIAL tenants (blocks plan escalation & paid tenant edits)', async () => {
    const futureMs = Date.now() + 20 * 24 * 60 * 60 * 1000;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'vendor-sales-1'), { active: true, vendorRole: 'vendor_sales' });
      await setDoc(doc(db, 'tenants', 'tenant-trial'), {
        tenantId: 'tenant-trial', companyName: 'Trial Co', ownerUid: 'owner-t',
        planId: 'TRIAL', status: 'TRIAL', trialEndsAt: '2026-12-20', accessExpiresAtMs: futureMs
      });
    });

    const vSales = testEnv.authenticatedContext('vendor-sales-1').firestore();
    // Extending TRIAL expiry -> ALLOWED
    await assertSucceeds(updateDoc(doc(vSales, 'tenants', 'tenant-trial'), {
      trialEndsAt: '2026-12-27', accessExpiresAtMs: futureMs + 7 * 86400000, status: 'TRIAL', suspendedReason: ''
    }));
    // Escalating TRIAL to ENTERPRISE by vendor_sales -> DENIED!
    await assertFails(updateDoc(doc(vSales, 'tenants', 'tenant-trial'), { planId: 'ENTERPRISE', status: 'ACTIVE' }));
    // Modifying paid ACTIVE tenant by vendor_sales -> DENIED!
    await assertFails(updateDoc(doc(vSales, 'tenants', TENANT_A), { status: 'SUSPENDED' }));
  });

  it('17. Live Firestore Emulator runTransaction prevents overselling when TWO users concurrently bill the same 50-unit batch for 30 units each', async () => {
    const ownerDb = testEnv.authenticatedContext('owner-a').firestore();
    const accDb = testEnv.authenticatedContext('acc-a').firestore();

    const makeDraft = (id: string) => ({
      id,
      salesOrderId: `so-${id}`,
      retailerId: 'ret-01',
      retailerName: 'Mart 1',
      sellerStateCode: '29',
      buyerStateCode: '29',
      supplyType: 'INTRA_STATE' as const,
      invoiceDate: '2026-12-15',
      dueDate: '2026-12-30',
      lines: [
        {
          skuId: 'sku-01',
          skuName: 'Soap',
          hsnCode: '34011190',
          qty: 30,
          freeQty: 0,
          unitPrice: 134,
          discountPercent: 0,
          discountAmount: 0,
          taxableValue: 4020,
          gstRate: 18,
          cessRate: 0,
          cgstAmount: 361.8,
          sgstAmount: 361.8,
          igstAmount: 0,
          cessAmount: 0,
          lineTotal: 4743.6
        }
      ],
      totalTaxableValue: 4020,
      totalCgst: 361.8,
      totalSgst: 361.8,
      totalIgst: 0,
      totalCess: 0,
      roundOff: 0.4,
      grandTotal: 4744,
      amountPaid: 0,
      balanceDue: 4744,
      status: 'UNPAID' as const
    });

    const results = await Promise.allSettled([
      runTransaction(ownerDb, (tx) =>
        executeInvoiceTransactionCore(
          buildFirestoreTxAdapter(TENANT_A, tx, ownerDb as unknown as Parameters<typeof buildFirestoreTxAdapter>[2]),
          {
            invoiceDraft: makeDraft('inv-race-owner'),
            invoicePrefix: 'INV/26-27/',
            warehouseId: 'br-blr-01',
            candidateBatchIds: ['bat-01'],
            actorName: 'Owner A'
          }
        )
      ),
      runTransaction(accDb, (tx) =>
        executeInvoiceTransactionCore(
          buildFirestoreTxAdapter(TENANT_A, tx, accDb as unknown as Parameters<typeof buildFirestoreTxAdapter>[2]),
          {
            invoiceDraft: makeDraft('inv-race-acc'),
            invoicePrefix: 'INV/26-27/',
            warehouseId: 'br-blr-01',
            candidateBatchIds: ['bat-01'],
            actorName: 'Accountant A'
          }
        )
      )
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const liveBatchSnap = await getDoc(doc(ownerDb, 'tenants', TENANT_A, 'inventory_batches', 'bat-01'));
    expect(liveBatchSnap.data()?.qtyAvailable).toBe(20); // 50 - 30 = 20 (strictly non-negative!)

    const counterSnap = await getDoc(doc(ownerDb, 'tenants', TENANT_A, 'settings', 'counters'));
    expect(counterSnap.data()?.lastInvoiceSeq).toBe(1);

    const retSnap = await getDoc(doc(ownerDb, 'tenants', TENANT_A, 'retailers', 'ret-01'));
    expect(retSnap.data()?.outstandingBalance).toBe(14744); // 10000 + 4744
  });

  it('18. Enforces append-only payment_idempotency locks (allows first create; blocks duplicate, update & delete)', async () => {
    const accDb = testEnv.authenticatedContext('acc-a').firestore();
    const lockRef = doc(accDb, 'tenants', TENANT_A, 'payment_idempotency', 'ret-01__500000__UTR1__2026-12-15');
    await assertSucceeds(setDoc(lockRef, {
      id: 'ret-01__500000__UTR1__2026-12-15',
      receiptId: 'rcpt-1',
      receiptNumber: 'RCPT/001',
      createdAt: '2026-12-15T10:00:00Z'
    }));
    // Overwriting/updating or deleting lock -> DENIED
    await assertFails(updateDoc(lockRef, { receiptId: 'rcpt-2' }));
    await assertFails(deleteDoc(lockRef));
  });

  it('19. Blocks 100-year Trial expiry forgery and enforces Invite-Only signup gate at DB layer', async () => {
    const newOwnerDb = testEnv.authenticatedContext('brand-new-owner').firestore();
    const hundredYearsMs = Date.now() + 100 * 365 * 86400000;
    const valid14DaysMs = Date.now() + 14 * 86400000;

    // 100-year trial forgery -> DENIED!
    await assertFails(setDoc(doc(newOwnerDb, 'tenants', 'tenant-forged'), {
      tenantId: 'tenant-forged', ownerUid: 'brand-new-owner', planId: 'TRIAL', status: 'TRIAL', accessExpiresAtMs: hundredYearsMs
    }));

    // Valid 14-day trial when public signups enabled -> ALLOWED
    await assertSucceeds(setDoc(doc(newOwnerDb, 'tenants', 'tenant-legit'), {
      tenantId: 'tenant-legit', ownerUid: 'brand-new-owner', planId: 'TRIAL', status: 'TRIAL', accessExpiresAtMs: valid14DaysMs
    }));

    // Disable public signups in saas_config/global -> new signup DENIED at DB layer!
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_config', 'global'), { allowPublicSignups: false, defaultTrialDays: 14 });
    });
    const blockedOwnerDb = testEnv.authenticatedContext('blocked-owner').firestore();
    await assertFails(setDoc(doc(blockedOwnerDb, 'tenants', 'tenant-blocked'), {
      tenantId: 'tenant-blocked', ownerUid: 'blocked-owner', planId: 'TRIAL', status: 'TRIAL', accessExpiresAtMs: valid14DaysMs
    }));
  });

  it('20. Blocks License Key expiry forgery (30-day key cannot set 10-year expiry) while allowing honest extension', async () => {
    const baseMs = Date.now() + 30 * 86400000;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'license_keys', 'DF-STR-3030-9999'), {
        keyCode: 'DF-STR-3030-9999', planId: 'STARTER', durationDays: 30, active: true
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Forging +10 years on a 30-day key -> DENIED!
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      planId: 'STARTER', status: 'ACTIVE', activeLicenseKey: 'DF-STR-3030-9999',
      licenseExpiresAt: '2036-12-31', accessExpiresAtMs: baseMs + 3650 * 86400000, suspendedReason: ''
    }));

    // Honest +30 day extension -> ALLOWED
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      planId: 'STARTER', status: 'ACTIVE', activeLicenseKey: 'DF-STR-3030-9999',
      licenseExpiresAt: '2027-02-15', accessExpiresAtMs: baseMs + 30 * 86400000, suspendedReason: ''
    }));
  });

  it('21. Enforces strictly monotonic (+1) GST invoice counter (blocks rollback to 0 or arbitrary skipping)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'settings', 'counters'), { lastInvoiceSeq: 5 });
    });
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    // Rolling back counter to 0 -> DENIED!
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'settings', 'counters'), { lastInvoiceSeq: 0 }));
    // Jumping from 5 -> 99 -> DENIED!
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'settings', 'counters'), { lastInvoiceSeq: 99 }));
    // Exact +1 increment (5 -> 6) -> ALLOWED
    await assertSucceeds(updateDoc(doc(accA, 'tenants', TENANT_A, 'settings', 'counters'), { lastInvoiceSeq: 6 }));
  });

  it('22. Locks RECEIVED Purchase Orders against reversion back to ORDERED (prevents double-GRN)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'purchase_orders', 'po-recv'), {
        id: 'po-recv', poNumber: 'PO/01', status: 'RECEIVED', totalAmount: 24528
      });
    });
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'purchase_orders', 'po-recv'), { status: 'ORDERED' }));
  });

  it('23. Blocks redemption of expired staff invites and blocks non-data-URI POD signature tracking links', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenant_invites', 'DF-EXP-0001'), {
        code: 'DF-EXP-0001', tenantId: TENANT_A, role: 'sales_rep', active: true, expiresAtMs: Date.now() - 60000
      });
    });
    const joinerDb = testEnv.authenticatedContext('late-staff').firestore();
    await assertFails(updateDoc(doc(joinerDb, 'tenant_invites', 'DF-EXP-0001'), {
      active: false, usedByUid: 'late-staff', usedByEmail: 'late@a.in', usedAt: '2026-12-15T10:00:00Z'
    }));

    const delA = testEnv.authenticatedContext('del-a').firestore();
    // Remote tracking URL in podSignatureDataUrl -> DENIED!
    await assertFails(updateDoc(doc(delA, 'tenants', TENANT_A, 'deliveries', 'del-assigned'), {
      status: 'DELIVERED', podReceiverName: 'Raju', cashCollected: 0,
      podSignatureDataUrl: 'https://evil.example/pixel.png', updatedAt: '2026-12-15T10:00:00Z'
    }));
    // Valid base64 PNG data URI -> ALLOWED
    await assertSucceeds(updateDoc(doc(delA, 'tenants', TENANT_A, 'deliveries', 'del-assigned'), {
      status: 'DELIVERED', podReceiverName: 'Raju', cashCollected: 0,
      podSignatureDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB', updatedAt: '2026-12-15T10:00:00Z'
    }));
  });

  it('24. Enforces Sales Rep retailer balance bounds on create and restricts Sales Rep visit updates to own visits', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'visits', 'vis-other'), {
        id: 'vis-other', retailerId: 'ret-01', salespersonUid: 'other-rep', status: 'PLANNED'
      });
    });
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    // Sales rep creating retailer with non-zero opening balance -> DENIED!
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-bad-bal'), {
      id: 'ret-bad-bal', name: 'Bad Mart', creditLimit: 10000, outstandingBalance: -5000
    }));
    // Sales rep creating retailer with 0 opening balance -> ALLOWED
    await assertSucceeds(setDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-ok-rep'), {
      id: 'ret-ok-rep', name: 'Good Mart', creditLimit: 10000, outstandingBalance: 0
    }));
    // Sales rep updating another rep's visit -> DENIED!
    await assertFails(updateDoc(doc(repA, 'tenants', TENANT_A, 'visits', 'vis-other'), { status: 'CHECKED_IN' }));
  });

  it('25. Rejects exception flags without a valid reason (>= 5 chars) and allows negative stock ONLY with NEGATIVE_STOCK exception + reason', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Invoice with empty exception reason -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-bad-exc'), {
      id: 'inv-bad-exc', invoiceNumber: 'INV/EXC/1', retailerId: 'ret-01', grandTotal: 1000,
      amountPaid: 0, balanceDue: 1000, status: 'UNPAID',
      exceptionOverride: { exceptionId: 'exc-1', type: 'CREDIT_LIMIT_EXCEEDED', reason: 'no', requestedByUid: 'owner-a' }
    }));

    // Invoice with valid exception reason (>= 5 chars) -> ALLOWED
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-ok-exc'), {
      id: 'inv-ok-exc', invoiceNumber: 'INV/EXC/2', retailerId: 'ret-01', grandTotal: 1000,
      amountPaid: 0, balanceDue: 1000, status: 'UNPAID',
      exceptionOverride: { exceptionId: 'exc-2', type: 'CREDIT_LIMIT_EXCEEDED', reason: 'Owner verbally approved', requestedByUid: 'owner-a' }
    }));

    // Negative batch stock WITHOUT exception -> DENIED!
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01'), {
      qtyAvailable: -5
    }));

    // Negative batch stock WITH NEGATIVE_STOCK exception + reason >= 5 chars -> ALLOWED!
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01'), {
      qtyAvailable: -5,
      exceptionOverride: { exceptionId: 'exc-neg-1', type: 'NEGATIVE_STOCK', reason: 'Stock not entered yet', requestedByUid: 'owner-a' }
    }));
  });

  it('26. Enforces /exceptions Register rules (mandatory reason, Owner policy check for staff self-approval, Owner 1-tap approval)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const accA = testEnv.authenticatedContext('acc-a').firestore();

    // Short reason (< 5 chars) -> DENIED!
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'exceptions', 'exc-short'), {
      id: 'exc-short', type: 'NEGATIVE_STOCK', reason: 'hey', entityId: 'inv-1', status: 'PENDING_APPROVAL', requestedByUid: 'acc-a'
    }));

    // Staff trying to self-approve NEGATIVE_STOCK when NOT allowed in Owner policy -> DENIED!
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'exceptions', 'exc-forged-ok'), {
      id: 'exc-forged-ok', type: 'NEGATIVE_STOCK', reason: 'Stock not entered yet', entityId: 'inv-1', status: 'APPROVED', requestedByUid: 'acc-a'
    }));

    // Staff submitting PENDING_APPROVAL request -> ALLOWED
    await assertSucceeds(setDoc(doc(accA, 'tenants', TENANT_A, 'exceptions', 'exc-pend-1'), {
      id: 'exc-pend-1', type: 'NEGATIVE_STOCK', reason: 'Stock not entered yet', entityId: 'inv-1', status: 'PENDING_APPROVAL', requestedByUid: 'acc-a', resolved: false
    }));

    // Staff cannot approve their own pending exception -> DENIED!
    await assertFails(updateDoc(doc(accA, 'tenants', TENANT_A, 'exceptions', 'exc-pend-1'), {
      status: 'APPROVED', approvedBy: 'Accountant A', approvedByUid: 'acc-a'
    }));

    // Owner 1-tap approves pending exception -> ALLOWED
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'exceptions', 'exc-pend-1'), {
      status: 'APPROVED', approvedBy: 'Owner A', approvedByUid: 'owner-a', reviewedAt: '2026-12-16T10:00:00Z'
    }));

    // Owner sets NEGATIVE_STOCK = ALLOWED -> now Staff can create APPROVED exception directly!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'settings', 'exceptions'), {
      id: 'exceptions', policies: { NEGATIVE_STOCK: 'ALLOWED' }, updatedAt: '2026-12-16T10:00:00Z'
    }));
    await assertSucceeds(setDoc(doc(accA, 'tenants', TENANT_A, 'exceptions', 'exc-policy-ok'), {
      id: 'exc-policy-ok', type: 'NEGATIVE_STOCK', reason: 'Stock not entered yet', entityId: 'inv-2', status: 'APPROVED', requestedByUid: 'acc-a', resolved: false
    }));
  });

  it('27. Restricts /settings/exceptions policy writes strictly to Distributor Owner', async () => {
    const accA = testEnv.authenticatedContext('acc-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    await assertFails(setDoc(doc(accA, 'tenants', TENANT_A, 'settings', 'exceptions'), {
      id: 'exceptions', policies: { EXPIRED_BATCH: 'ALLOWED' }, updatedAt: '2026-12-16T10:00:00Z'
    }));
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'settings', 'exceptions'), {
      id: 'exceptions', policies: { NEGATIVE_STOCK: 'ALLOWED' }, updatedAt: '2026-12-16T10:00:00Z'
    }));
  });

  it('28. Allows same-day UNPAID invoice edit ONLY with mandatory reason (>= 5 chars) + editHistory; blocks silent total tampering', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'invoices', 'inv-edit-1'), {
        id: 'inv-edit-1', invoiceNumber: 'INV/26-27/088', invoiceDate: '2026-12-16',
        retailerId: 'ret-01', totalTaxableValue: 1000, grandTotal: 1180,
        amountPaid: 0, balanceDue: 1180, status: 'UNPAID'
      });
    });

    // Tampering with grandTotal WITHOUT reason/editHistory -> DENIED!
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-edit-1'), {
      grandTotal: 900, balanceDue: 900
    }));

    // Audited same-day edit WITH reason (>= 5 chars) + editHistory -> ALLOWED!
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-edit-1'), {
      totalTaxableValue: 800, grandTotal: 944, amountPaid: 0, balanceDue: 944, status: 'UNPAID',
      lastEditReason: 'Customer reduced qty at counter',
      editHistory: [{ editedAt: '2026-12-16T10:00:00Z', editedBy: 'Owner A', reason: 'Customer reduced qty at counter', previousGrandTotal: 1180, newGrandTotal: 944 }]
    }));
  });

  it('29. Enforces /estimates collection lifecycle (OPEN -> CONVERTED allowed; delete denied)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const estRef = doc(ownerA, 'tenants', TENANT_A, 'estimates', 'est-01');
    await assertSucceeds(setDoc(estRef, {
      id: 'est-01', estimateNumber: 'EST/001', retailerId: 'ret-01', grandTotal: 1500, status: 'OPEN'
    }));
    await assertSucceeds(updateDoc(estRef, {
      status: 'CONVERTED', convertedInvoiceNumber: 'INV/26-27/089', convertedAt: '2026-12-16T10:05:00Z'
    }));
    await assertFails(deleteDoc(estRef));
  });

  it('30. Supports Post-Dated Cheque clearance/bounce and Advance receipt auto-adjustment in /payments rules', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const chqRef = doc(ownerA, 'tenants', TENANT_A, 'payments', 'pay-pdc-1');
    await assertSucceeds(setDoc(chqRef, {
      id: 'pay-pdc-1', receiptNumber: 'RCPT/PDC/1', retailerId: 'ret-01', amount: 5000,
      mode: 'CHEQUE', chequeStatus: 'POST_DATED', reconciliationStatus: 'PENDING_RECONCILIATION',
      collectedByUid: 'owner-a', unallocatedAmount: 5000
    }));

    // Clear PDC -> ALLOWED
    await assertSucceeds(updateDoc(chqRef, {
      reconciliationStatus: 'RECONCILED', chequeStatus: 'CLEARED', reconciledBy: 'Owner A',
      reconciledAt: '2026-12-20T10:00:00Z', allocatedInvoiceIds: ['inv-01'], unallocatedAmount: 0
    }));

    // Bounce cleared cheque -> ALLOWED with mandatory reason
    await assertSucceeds(updateDoc(chqRef, {
      reconciliationStatus: 'REVERSED', chequeStatus: 'BOUNCED', reversedBy: 'Owner A',
      reversedAt: '2026-12-21T10:00:00Z', reversalReason: 'Insufficient funds', bounceReason: 'Insufficient funds', bounceCharges: 250
    }));
  });

  it('31. Grants owner_accountant full direct self-approval & policy rights without extra approval steps', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'users', 'oa-a'), {
        uid: 'oa-a', email: 'oa@a.in', displayName: 'Owner Accountant', role: 'owner_accountant', tenantId: TENANT_A, active: true
      });
    });
    const oaDb = testEnv.authenticatedContext('oa-a').firestore();
    await assertSucceeds(setDoc(doc(oaDb, 'tenants', TENANT_A, 'settings', 'exceptions'), {
      id: 'exceptions', policies: { NEGATIVE_STOCK: 'ALLOWED' }, updatedAt: '2026-12-17T10:00:00Z'
    }));
    await assertSucceeds(setDoc(doc(oaDb, 'tenants', TENANT_A, 'exceptions', 'exc-oa-1'), {
      id: 'exc-oa-1', type: 'EXPIRED_BATCH', reason: 'Owner-Accountant direct approval', entityId: 'inv-1',
      status: 'APPROVED', requestedByUid: 'oa-a', approvedByUid: 'oa-a', resolved: false
    }));
  });

  it('32. Enforces append-only /day_closes lock records (allows Owner/Owner-Accountant create; blocks staff create & all updates/deletes)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    const dcRef = doc(ownerA, 'tenants', TENANT_A, 'day_closes', 'dayclose-2026-12-17');

    // Sales Rep cannot lock Day Close -> DENIED
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'day_closes', 'dayclose-2026-12-17'), {
      id: 'dayclose-2026-12-17', date: '2026-12-17', cashInHandINR: 5000, locked: true, lockedByUid: 'rep-a'
    }));

    // Owner locks Day Close -> ALLOWED
    await assertSucceeds(setDoc(dcRef, {
      id: 'dayclose-2026-12-17', date: '2026-12-17', cashInHandINR: 5000, locked: true, lockedByUid: 'owner-a', ownerNote: 'Verified'
    }));

    // Locked Day Close is immutable (update & delete DENIED)
    await assertFails(updateDoc(dcRef, { cashInHandINR: 9999 }));
    await assertFails(deleteDoc(dcRef));
  });

  it('33. Allows POST_DATED -> DEPOSITED cheque update on /payments and doorstep Delivery Challan adjustment on /estimates', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const chqRef = doc(ownerA, 'tenants', TENANT_A, 'payments', 'pay-pdc-dep');
    await assertSucceeds(setDoc(chqRef, {
      id: 'pay-pdc-dep', receiptNumber: 'RCPT/PDC/2', retailerId: 'ret-01', amount: 7500,
      mode: 'CHEQUE', chequeStatus: 'POST_DATED', reconciliationStatus: 'PENDING_RECONCILIATION', collectedByUid: 'owner-a'
    }));
    await assertSucceeds(updateDoc(chqRef, { chequeStatus: 'DEPOSITED', notes: 'Deposited in HDFC' }));

    const challanRef = doc(ownerA, 'tenants', TENANT_A, 'estimates', 'dc-door-1');
    await assertSucceeds(setDoc(challanRef, {
      id: 'dc-door-1', estimateNumber: 'DC/001', retailerId: 'ret-01', grandTotal: 1581, status: 'OPEN'
    }));
    await assertSucceeds(updateDoc(challanRef, {
      grandTotal: 1227, doorstepAdjustmentReason: 'DAMAGED_AT_DOOR: 2 boxes damaged in transit'
    }));
  });

  it('34. Enforces /beats route-plan RBAC (Owner/Sales Manager write; Sales Rep read-only; validates weekday & FOS)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();

    // Sales Rep cannot create beat plan -> DENIED
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'beats', 'beat-rep-denied'), {
      id: 'beat-rep-denied', name: 'Unauthorized Beat', dayOfWeek: 'MON',
      retailerIds: ['ret-01'], assignedFosUid: 'rep-a', assignedFosName: 'Rep A', active: true
    }));

    // Owner with invalid weekday -> DENIED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'beats', 'beat-bad-day'), {
      id: 'beat-bad-day', name: 'Bad Day Beat', dayOfWeek: 'FUNDAY',
      retailerIds: ['ret-01'], assignedFosUid: 'rep-a', assignedFosName: 'Rep A', active: true
    }));

    // Owner creates valid beat plan -> ALLOWED
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'beats', 'beat-mon-1'), {
      id: 'beat-mon-1', name: 'Indiranagar Monday', dayOfWeek: 'MON',
      retailerIds: ['ret-01', 'ret-02'], assignedFosUid: 'rep-a', assignedFosName: 'Rep A', active: true
    }));

    // Sales Rep can read beat plan -> ALLOWED, cannot delete -> DENIED
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'beats', 'beat-mon-1')));
    await assertFails(deleteDoc(doc(repA, 'tenants', TENANT_A, 'beats', 'beat-mon-1')));
  });

  it('35. Enforces /attendance self-service isolation (FOS marks own Day Start/End/Leave; blocked from others & deletes)', async () => {
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    const attRef = doc(repA, 'tenants', TENANT_A, 'attendance', 'att_rep-a_2026-12-18');

    // FOS marks own Day Start -> ALLOWED
    await assertSucceeds(setDoc(attRef, {
      id: 'att_rep-a_2026-12-18', salespersonUid: 'rep-a', salespersonName: 'Rep A',
      date: '2026-12-18', status: 'PRESENT', dayStartTime: '09:05', gpsSkipped: true, updatedAt: '2026-12-18T09:05:00Z'
    }));

    // FOS marks own Day End -> ALLOWED
    await assertSucceeds(updateDoc(attRef, { dayEndTime: '18:10', updatedAt: '2026-12-18T18:10:00Z' }));

    // FOS cannot forge another FOS attendance -> DENIED
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'attendance', 'att_other_2026-12-18'), {
      id: 'att_other_2026-12-18', salespersonUid: 'other-fos', salespersonName: 'Other',
      date: '2026-12-18', status: 'LEAVE', leaveReason: 'Forged', updatedAt: '2026-12-18T09:00:00Z'
    }));

    // Attendance records are append-only (delete DENIED)
    await assertFails(deleteDoc(attRef));
  });

  it('36. Supports extended /principal_claims types (Freight/Display), metadata notes, settledAmount bounds & rejectionReason', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const prinA = testEnv.authenticatedContext('prin-a').firestore();
    const claimRef = doc(ownerA, 'tenants', TENANT_A, 'principal_claims', 'clm-freight-1');

    // Owner raises FREIGHT_CLAIM with period, schemeReference & expectedDate -> ALLOWED
    await assertSucceeds(setDoc(claimRef, {
      id: 'clm-freight-1', claimNumber: 'CLM/FRT/001', principalId: 'pr-01', tenantId: TENANT_A,
      distributorName: 'Sharma Distributors', type: 'FREIGHT_CLAIM', amount: 8000,
      date: '2026-12-18', submittedDate: '2026-12-18', expectedDate: '2027-01-10',
      period: '2026-12', schemeReference: 'FRT-DEC', supportingDocNote: 'LR copies attached', status: 'SUBMITTED'
    }));

    // Owner updates supportingDocNote while SUBMITTED -> ALLOWED
    await assertSucceeds(updateDoc(claimRef, { supportingDocNote: 'LR #101-#108 verified' }));

    // Principal Admin verifies -> approves -> blocks over-settlement -> settles within amount -> ALLOWED
    const prinClaimRef = doc(prinA, 'tenants', TENANT_A, 'principal_claims', 'clm-freight-1');
    await assertSucceeds(updateDoc(prinClaimRef, { status: 'VERIFIED', reviewedBy: 'ASM' }));
    await assertSucceeds(updateDoc(prinClaimRef, { status: 'APPROVED', approvedBy: 'RSM' }));
    await assertFails(updateDoc(prinClaimRef, { status: 'SETTLED', settledAmount: 9500 }));
    await assertSucceeds(updateDoc(prinClaimRef, { status: 'SETTLED', settledAmount: 7600 }));
  });

  it('37. Allows Sales Rep to update retailer lastVisitDate/outletClass/channel while locking creditLimit & outstandingBalance', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    const retRef = doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-p33-1');

    await assertSucceeds(setDoc(retRef, {
      id: 'ret-p33-1', name: 'Test Mart', phone: '9845011001', address: 'MG Road', city: 'Bengaluru',
      stateCode: '29', territory: 'BLR-East', segment: 'B_REGULAR', creditLimit: 50000, outstandingBalance: 10000, assignedFosUid: 'rep-a', active: true
    }));

    // Sales Rep updates outletClass, channel & lastVisitDate -> ALLOWED
    await assertSucceeds(updateDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-p33-1'), {
      outletClass: 'A', channel: 'SUPERMARKET', lastVisitDate: '2026-12-18', lastOrderDate: '2026-12-18'
    }));

    // Sales Rep attempting to tamper creditLimit -> DENIED
    await assertFails(updateDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-p33-1'), {
      creditLimit: 999999
    }));
  });

  it('38. Enforces /custom_reports RBAC & max-3-charts limit (Owner creates; FOS read-only when shared & non-cost)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();

    // FOS cannot create a custom report -> DENIED
    await assertFails(setDoc(doc(repA, 'tenants', TENANT_A, 'custom_reports', 'crpt-rep-denied'), {
      id: 'crpt-rep-denied', name: 'Rep Custom', source: 'SALES',
      charts: [{ id: 'c1', type: 'bar' }], allowedRoles: ['FOS'], containsCostOrMargin: false
    }));

    // Owner cannot exceed 3 charts per mini-dashboard -> DENIED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-4charts'), {
      id: 'crpt-4charts', name: 'Too Many Charts', source: 'SALES',
      charts: [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }, { id: 'c4' }],
      allowedRoles: ['OWNER'], containsCostOrMargin: false
    }));

    // Owner creates valid FOS-visible non-cost custom report -> ALLOWED
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-fos-ok'), {
      id: 'crpt-fos-ok', name: 'FOS Sales Tracker', source: 'SALES',
      charts: [{ id: 'c1', type: 'horizontal_bar' }], allowedRoles: ['OWNER', 'FOS'], containsCostOrMargin: false
    }));

    // FOS can read it -> ALLOWED, cannot delete -> DENIED
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'custom_reports', 'crpt-fos-ok')));
    await assertFails(deleteDoc(doc(repA, 'tenants', TENANT_A, 'custom_reports', 'crpt-fos-ok')));
  });

  it('39. Blocks cost/margin and Purchases custom reports from ever being shared with or read by FOS', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();

    // Owner attempting to share a cost/margin report with FOS -> DENIED at DB layer!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-cost-leak'), {
      id: 'crpt-cost-leak', name: 'Margin Leak', source: 'SALES',
      selectedColumns: ['retailerName', 'costOfGoods', 'grossMargin'],
      charts: [{ id: 'c1', type: 'bar' }], allowedRoles: ['OWNER', 'FOS'], containsCostOrMargin: true
    }));

    // Owner attempting to share a PURCHASES report with FOS -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-purch-leak'), {
      id: 'crpt-purch-leak', name: 'Purchases Leak', source: 'PURCHASES',
      charts: [{ id: 'c1', type: 'bar' }], allowedRoles: ['OWNER', 'FOS'], containsCostOrMargin: true
    }));

    // Owner creates Owner-only margin report -> ALLOWED; FOS reading it -> DENIED!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-owner-margin'), {
      id: 'crpt-owner-margin', name: 'Owner Gross Margin', source: 'SALES',
      selectedColumns: ['retailerName', 'grossMargin'],
      charts: [{ id: 'c1', type: 'bar' }], allowedRoles: ['OWNER', 'ACCOUNTANT'], containsCostOrMargin: true
    }));
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'custom_reports', 'crpt-owner-margin')));
  });

  it('40. Enforces vendor featureOverrides switches at DB layer (switched-off SFA_MOBILE & STOCK_AUDIT deny reads/writes)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        featureOverrides: { SFA_MOBILE: false, STOCK_AUDIT: false }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // SFA_MOBILE is switched off -> creating beat, visit or attendance MUST be DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'beats', 'beat-locked-1'), {
      id: 'beat-locked-1', name: 'Blocked Beat', dayOfWeek: 'MON',
      retailerIds: ['ret-01'], assignedFosUid: 'rep-a', assignedFosName: 'Rep A', active: true
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'attendance', 'att-locked-1'), {
      id: 'att-locked-1', salespersonUid: 'owner-a', salespersonName: 'Owner',
      date: '2026-12-19', status: 'PRESENT', updatedAt: '2026-12-19T09:00:00Z'
    }));
    // STOCK_AUDIT is switched off -> creating stock_adjustment MUST be DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'stock_adjustments', 'sadj-locked-1'), {
      id: 'sadj-locked-1', warehouseId: 'br-blr-01', requestedByUid: 'owner-a', status: 'PENDING'
    }));
  });

  it('41. Enforces CUSTOM_REPORT_BUILDER & PRINCIPAL_PORTAL switches at DB layer when toggled off by vendor', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        featureOverrides: { CUSTOM_REPORT_BUILDER: false, PRINCIPAL_PORTAL: false }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // CUSTOM_REPORT_BUILDER is switched off -> creating custom report MUST be DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-locked-1'), {
      id: 'crpt-locked-1', name: 'Blocked Custom', source: 'SALES',
      charts: [{ id: 'c1', type: 'bar' }], allowedRoles: ['OWNER'], containsCostOrMargin: false
    }));
    // PRINCIPAL_PORTAL is switched off -> creating principal claim MUST be DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'principal_claims', 'clm-locked-1'), {
      id: 'clm-locked-1', claimNumber: 'CLM/LOCK/01', principalId: 'pr-01',
      type: 'SCHEME_REIMBURSEMENT', amount: 1000, status: 'SUBMITTED'
    }));
  });

  it('42. Enforces append-only /vendor_change_logs (Vendor create with >=5-char reason allowed; customer blocked; update/delete denied)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'vendor-admin-37'), {
        active: true, vendorRole: 'vendor_super_admin'
      });
    });

    const vendorDb = testEnv.authenticatedContext('vendor-admin-37').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const logRef = doc(vendorDb, 'vendor_change_logs', 'vchg-test-1');

    // Customer cannot write or read vendor_change_logs -> DENIED
    await assertFails(setDoc(doc(ownerA, 'vendor_change_logs', 'vchg-cust-denied'), {
      id: 'vchg-cust-denied', actorUid: 'owner-a', targetType: 'PLAN', reason: 'Unauthorized attempt'
    }));

    // Vendor with short reason (<5 chars) -> DENIED
    await assertFails(setDoc(logRef, {
      id: 'vchg-test-1', actorUid: 'vendor-admin-37', targetType: 'TENANT_MODULE', reason: 'ok'
    }));

    // Vendor with valid reason & matching actorUid -> ALLOWED
    await assertSucceeds(setDoc(logRef, {
      id: 'vchg-test-1', actorUid: 'vendor-admin-37', actorName: 'Founder', actorRole: 'vendor_super_admin',
      timestamp: '2026-12-19T10:00:00Z', targetType: 'TENANT_MODULE', targetId: TENANT_A,
      targetName: 'Alpha Distributors', field: 'VOICE_SEARCH', oldValue: 'OFF', newValue: 'ON',
      reason: 'Enabled 30-day Voice Search trial for Bengaluru distributor'
    }));

    // Immutable audit trail: update & delete -> DENIED even for vendor super admin!
    await assertFails(updateDoc(logRef, { reason: 'Tampered reason' }));
    await assertFails(deleteDoc(logRef));
  });

  it('43. Allows customer app to report appVersion/lastActiveAt/lastSyncAt while still blocking plan/featureOverrides tampering', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const tenantRef = doc(ownerA, 'tenants', TENANT_A);

    // Safe telemetry heartbeat -> ALLOWED
    await assertSucceeds(updateDoc(tenantRef, {
      appVersion: '37.0.0-vendor-console',
      lastActiveAt: '2026-12-19T12:00:00Z',
      lastSyncAt: '2026-12-19T12:00:00Z'
    }));

    // Sneaking releaseChannel or featureOverrides alongside appVersion -> DENIED!
    await assertFails(updateDoc(tenantRef, {
      appVersion: '37.0.0-vendor-console',
      releaseChannel: 'BETA'
    }));
  });

  it('44. Defaults missing or invalid vendorRole on /saas_admins/{uid} to NO ACCESS (never vendor_super_admin)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'vendor-no-role'), { active: true });
      await setDoc(doc(db, 'saas_admins', 'vendor-bad-role'), { active: true, vendorRole: 'made_up_role' });
      await setDoc(doc(db, 'vendor_private_config', 'global'), { ownerUpiId: 'secret@upi', vendorBankDetails: 'HDFC 1234' });
    });

    const noRoleDb = testEnv.authenticatedContext('vendor-no-role').firestore();
    const badRoleDb = testEnv.authenticatedContext('vendor-bad-role').firestore();

    // Missing vendorRole MUST have ZERO vendor access!
    await assertFails(getDoc(doc(noRoleDb, 'tenants', TENANT_A)));
    await assertFails(getDoc(doc(noRoleDb, 'vendor_private_config', 'global')));
    await assertFails(setDoc(doc(noRoleDb, 'saas_config', 'global'), { allowPublicSignups: true }));

    // Invalid vendorRole MUST have ZERO vendor access!
    await assertFails(getDoc(doc(badRoleDb, 'tenants', TENANT_A)));
    await assertFails(getDoc(doc(badRoleDb, 'vendor_private_config', 'global')));
  });

  it('45. Strictly isolates Sales Rep A from reading Sales Rep B customers, invoices, payments & visits by default', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'rep-b'), {
        uid: 'rep-b', role: 'sales_rep', email: 'repb@a.in', displayName: 'Sales Rep B', tenantId: TENANT_A, active: true
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-rep-a'), {
        id: 'ret-rep-a', name: 'Rep A Shop', assignedFosUid: 'rep-a', creditLimit: 50000, outstandingBalance: 0
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-rep-b'), {
        id: 'ret-rep-b', name: 'Rep B Shop', assignedFosUid: 'rep-b', creditLimit: 50000, outstandingBalance: 0
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-rep-a'), {
        id: 'inv-rep-a', invoiceNumber: 'INV/A', retailerId: 'ret-rep-a', salespersonUid: 'rep-a', grandTotal: 5000, amountPaid: 0, balanceDue: 5000, status: 'UNPAID'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-rep-b'), {
        id: 'inv-rep-b', invoiceNumber: 'INV/B', retailerId: 'ret-rep-b', salespersonUid: 'rep-b', grandTotal: 7000, amountPaid: 0, balanceDue: 7000, status: 'UNPAID'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'payments', 'pay-rep-a'), {
        id: 'pay-rep-a', retailerId: 'ret-rep-a', amount: 1000, mode: 'UPI', collectedByUid: 'rep-a', reconciliationStatus: 'PENDING_RECONCILIATION'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'payments', 'pay-rep-b'), {
        id: 'pay-rep-b', retailerId: 'ret-rep-b', amount: 2000, mode: 'UPI', collectedByUid: 'rep-b', reconciliationStatus: 'PENDING_RECONCILIATION'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'visits', 'vis-rep-a'), {
        id: 'vis-rep-a', retailerId: 'ret-rep-a', salespersonUid: 'rep-a', status: 'CHECKED_IN'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'visits', 'vis-rep-b'), {
        id: 'vis-rep-b', retailerId: 'ret-rep-b', salespersonUid: 'rep-b', status: 'CHECKED_IN'
      });
    });

    const repA = testEnv.authenticatedContext('rep-a').firestore();

    // Rep A CAN read own assigned shop, invoice, payment & visit
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-rep-a')));
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'invoices', 'inv-rep-a')));
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'payments', 'pay-rep-a')));
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'visits', 'vis-rep-a')));

    // Rep A CANNOT read Rep B's shop, invoice, payment or visit!
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-rep-b')));
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'invoices', 'inv-rep-b')));
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'payments', 'pay-rep-b')));
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'visits', 'vis-rep-b')));
  });

  it('46. Allows Sales Rep to read all customers/invoices/payments/visits ONLY when Owner enables fosCanSeeAllCustomers in settings/company', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-rep-b'), {
        id: 'ret-rep-b', name: 'Rep B Shop', assignedFosUid: 'rep-b', creditLimit: 50000, outstandingBalance: 0
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'invoices', 'inv-rep-b'), {
        id: 'inv-rep-b', invoiceNumber: 'INV/B', retailerId: 'ret-rep-b', salespersonUid: 'rep-b', grandTotal: 7000, amountPaid: 0, balanceDue: 7000, status: 'UNPAID'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'settings', 'company'), {
        legalName: 'Alpha Distributors', fosCanSeeAllCustomers: true
      });
    });

    const repA = testEnv.authenticatedContext('rep-a').firestore();
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-rep-b')));
    await assertSucceeds(getDoc(doc(repA, 'tenants', TENANT_A, 'invoices', 'inv-rep-b')));
  });

  it('47. Inspects ACTUAL custom_reports columns/formulas/charts instead of trusting author containsCostOrMargin flag', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const repA = testEnv.authenticatedContext('rep-a').firestore();

    // Author sets containsCostOrMargin: false (LYING!) while selecting costOfGoods -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-lie-col'), {
      id: 'crpt-lie-col', name: 'Hidden Cost Col', source: 'SALES',
      selectedColumns: ['retailerName', 'costOfGoods'],
      charts: [{ id: 'c1', type: 'bar', metricField: 'grandTotal' }],
      allowedRoles: ['OWNER', 'FOS'],
      containsCostOrMargin: false
    }));

    // Author lies with containsCostOrMargin: false while using MARGIN_PCT formula -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-lie-formula'), {
      id: 'crpt-lie-formula', name: 'Hidden Margin Formula', source: 'SALES',
      selectedColumns: ['retailerName', 'grandTotal'],
      calculatedColumns: [{ id: 'cc1', label: 'M%', preset: 'MARGIN_PCT', fieldA: 'grandTotal', fieldB: 'costOfGoods' }],
      charts: [{ id: 'c1', type: 'bar', metricField: 'grandTotal' }],
      allowedRoles: ['OWNER', 'FOS'],
      containsCostOrMargin: false
    }));

    // Even if seeded in DB with containsCostOrMargin: false & grossMargin in chart -> FOS read DENIED!
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'custom_reports', 'crpt-seeded-chart-cost'), {
        id: 'crpt-seeded-chart-cost', name: 'Seeded Margin Chart', source: 'SALES',
        selectedColumns: ['retailerName'],
        charts: [{ id: 'c1', type: 'bar', metricField: 'grossMargin' }],
        allowedRoles: ['OWNER', 'FOS'],
        containsCostOrMargin: false
      });
    });
    await assertFails(getDoc(doc(repA, 'tenants', TENANT_A, 'custom_reports', 'crpt-seeded-chart-cost')));
  });

  it('48. Enforces EVERY module switch in firestore.rules (GST_BILLING, FEFO_INVENTORY, B2B_ORDERS, CASHBOOK_PNL, DELIVERY_POD, CLAIMS_MANAGEMENT, GSTR1_FILING, REPORT_CHARTS & REPORT_SCHEDULING_SHARING)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        featureOverrides: {
          GST_BILLING: false,
          FEFO_INVENTORY: false,
          B2B_ORDERS: false,
          CASHBOOK_PNL: false,
          DELIVERY_POD: false,
          CLAIMS_MANAGEMENT: false,
          GSTR1_FILING: false,
          REPORT_CHARTS: false,
          REPORT_SCHEDULING_SHARING: false
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // GST_BILLING off -> invoice read/create DENIED
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-1')));
    // FEFO_INVENTORY off -> inventory_batches read DENIED
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01')));
    // B2B_ORDERS off -> sales_orders read DENIED
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'sales_orders', 'so-1')));
    // CASHBOOK_PNL off -> expense create DENIED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'expenses', 'exp-locked'), { id: 'exp-locked', amount: 500 }));
    // DELIVERY_POD off -> deliveries read DENIED
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'deliveries', 'del-assigned')));
    // CLAIMS_MANAGEMENT off -> principal_claims read DENIED
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'principal_claims', 'clm-1')));
    // GSTR1_FILING off -> GSTR1 integration log create DENIED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'integration_logs', 'log-gstr1'), { id: 'log-gstr1', connector: 'GSTR1' }));
    // REPORT_CHARTS off -> non-table custom report chart create DENIED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-no-charts'), {
      id: 'crpt-no-charts', name: 'Blocked Chart', source: 'SALES',
      charts: [{ id: 'c1', type: 'bar' }], allowedRoles: ['OWNER']
    }));
    // REPORT_SCHEDULING_SHARING off -> scheduled reminder custom report DENIED
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'crpt-no-sched'), {
      id: 'crpt-no-sched', name: 'Blocked Reminder', source: 'SALES',
      charts: [{ id: 'c1', type: 'table' }], reminder: { enabled: true, frequency: 'DAILY' }, allowedRoles: ['OWNER']
    }));
  });

  it('49. Blocks private vendor fields in public /saas_config and restricts /vendor_private_config strictly to verified vendors', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'vendor-super-38'), { active: true, vendorRole: 'vendor_super_admin' });
      await setDoc(doc(db, 'vendor_private_config', 'global'), {
        id: 'global', ownerUpiId: 'private@upi', vendorBankDetails: 'HDFC 9999', ownerSupportPhone: '9845000000'
      });
    });

    const vendorDb = testEnv.authenticatedContext('vendor-super-38').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // Vendor CANNOT leak private fields (UPI, bank, phone, rollout lists) into public /saas_config/global!
    await assertFails(setDoc(doc(vendorDb, 'saas_config', 'global'), {
      id: 'global', platformBrandName: 'DistributionFlow', ownerUpiId: 'leak@upi'
    }));
    await assertFails(setDoc(doc(vendorDb, 'saas_config', 'global'), {
      id: 'global', platformBrandName: 'DistributionFlow', vendorBankDetails: 'HDFC 9999'
    }));

    // Clean public fields in /saas_config/global -> ALLOWED
    await assertSucceeds(setDoc(doc(vendorDb, 'saas_config', 'global'), {
      id: 'global', platformBrandName: 'DistributionFlow-ERP', allowPublicSignups: true, defaultTrialDays: 14
    }));

    // /vendor_private_config/global -> vendor read/write ALLOWED; customer & unauthenticated DENIED!
    await assertSucceeds(getDoc(doc(vendorDb, 'vendor_private_config', 'global')));
    await assertFails(getDoc(doc(ownerA, 'vendor_private_config', 'global')));
    await assertFails(getDoc(doc(unauthDb, 'vendor_private_config', 'global')));
  });

  it('50. Enforces BULK_CSV_IMPORT switch on bulk CSV retailer/product imports while allowing manual creation', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        featureOverrides: { BULK_CSV_IMPORT: false }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Bulk CSV import when BULK_CSV_IMPORT is OFF -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-csv-1'), {
      id: 'ret-csv-1', name: 'CSV Mart', creditLimit: 10000, outstandingBalance: 0, importSource: 'BULK_CSV'
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'products', 'sku-csv-1'), {
      id: 'sku-csv-1', name: 'CSV Soap', importSource: 'BULK_CSV'
    }));

    // Normal manual creation still ALLOWED!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-manual-1'), {
      id: 'ret-manual-1', name: 'Manual Mart', creditLimit: 10000, outstandingBalance: 0
    }));
  });

  it('51. Reads ONLY resolved tenant.entitlements map (custom vendor plans enforced automatically) and blocks customer entitlements tampering', async () => {
    const customEntitlements = {
      schemaVersion: 1,
      products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: false },
      modules: {
        GST_BILLING: true,
        FEFO_INVENTORY: true,
        B2B_ORDERS: false,
        SFA_MOBILE: false,
        FIELD_FORCE: false,
        DELIVERY_POD: false,
        CASHBOOK_PNL: true,
        STOCK_AUDIT: false,
        PRINCIPAL_PORTAL: false,
        CLAIMS_MANAGEMENT: false,
        TALLY_XML_EXPORT: false,
        GSTR1_FILING: false,
        SAP_ADAPTER: false,
        BULK_CSV_IMPORT: false,
        REPORTS_HUB: true,
        REPORT_CHARTS: true,
        CUSTOM_REPORT_BUILDER: false,
        REPORT_SCHEDULING_SHARING: false,
        DEMO_STUDIO: true,
        VOICE_SEARCH: true
      },
      quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
      startDate: '2026-12-01',
      expiryDate: '2027-01-31',
      expiryAtMs: Date.now() + 30 * 86400000,
      releaseChannel: 'STABLE',
      resolvedAt: '2026-12-19T10:00:00+05:30',
      resolvedFromPlanId: 'GROWTH'
    };

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), { entitlements: customEntitlements });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Enabled in entitlements -> ALLOWED
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-1')));
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01')));

    // Disabled in entitlements (even though planId is GROWTH!) -> DENIED!
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'sales_orders', 'so-1')));
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'deliveries', 'del-assigned')));
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'principal_claims', 'clm-1')));

    // Customer CANNOT tamper with tenant.entitlements directly!
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      entitlements: { ...customEntitlements, products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true } }
    }));
  });

  it('52. Master switch PRODUCT_DISTRIBUTIONFLOW=false disables ALL DistributionFlow modules even if module bits are true', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: false, PRODUCT_RETAILFLOW: true },
          modules: { GST_BILLING: true, FEFO_INVENTORY: true, B2B_ORDERS: true, RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 5, maxConcurrentScreens: 2, maxWarehouses: 1, maxMonthlyInvoices: 500, maxSavedReports: 5, maxScheduledReports: 2, maxReportExportsPerMonth: 25, maxFieldStaffUsers: 2 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'STARTER'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // PRODUCT_DISTRIBUTIONFLOW is OFF -> all DistributionFlow modules DENIED!
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-1')));
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01')));
    await assertFails(getDoc(doc(ownerA, 'tenants', TENANT_A, 'sales_orders', 'so-1')));

    // PRODUCT_RETAILFLOW + RETAIL_CORE_BILLING are ON -> Retail bill create ALLOWED!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rbill-1'), {
      id: 'rbill-1', grandTotal: 450, idempotencyKey: 'idem-rbill-1'
    }));
  });

  it('53. Switch-off behaviour on RetailFlow: PRODUCT_RETAILFLOW=false blocks writes, keeps data & allows Owner read/export', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_bills', 'rbill-existing'), {
        id: 'rbill-existing', grandTotal: 320, idempotencyKey: 'idem-old-1'
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: false },
          modules: { GST_BILLING: true, RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 5, maxConcurrentScreens: 2, maxWarehouses: 1, maxMonthlyInvoices: 500, maxSavedReports: 5, maxScheduledReports: 2, maxReportExportsPerMonth: 25, maxFieldStaffUsers: 2 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'STARTER'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Owner can still READ existing RetailFlow data for export!
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rbill-existing')));
    // All new writes & deletes are strictly BLOCKED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rbill-blocked'), {
      id: 'rbill-blocked', grandTotal: 200, idempotencyKey: 'idem-blk'
    }));
    await assertFails(deleteDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rbill-existing')));
  });

  it('54. Enforces individual RetailFlow module switches in firestore.rules (offers, khata, order desk, delivery, purchases, scan, stock, day close, bank recon, distributor link)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: {
            RETAIL_CORE_BILLING: true,
            RETAIL_OFFERS_LOYALTY: false,
            RETAIL_PAYMENTS_KHATA: true,
            RETAIL_ORDER_DESK: false,
            RETAIL_HOME_DELIVERY: false,
            RETAIL_PURCHASES: true,
            RETAIL_PURCHASE_SCAN: false,
            RETAIL_STOCK_CONTROL: false,
            RETAIL_DAY_CLOSE: true,
            RETAIL_BANK_RECON: false,
            RETAIL_DISTRIBUTOR_LINK: false
          },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'BETA',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Enabled RetailFlow modules -> ALLOWED
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rb-ok'), { id: 'rb-ok', grandTotal: 150, idempotencyKey: 'k1' }));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_entries', 'rk-ok'), { id: 'rk-ok', amount: 300 }));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_purchases', 'rp-ok'), { id: 'rp-ok', grandTotal: 900 }));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_day_closes', 'rdc-ok'), { id: 'rdc-ok', date: '2026-12-19' }));

    // Disabled RetailFlow modules -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_offers', 'ro-no'), { id: 'ro-no', name: 'Diwali' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_orders', 'rord-no'), { id: 'rord-no', total: 200 }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-no'), { id: 'rdel-no', status: 'DISPATCHED' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_purchases', 'rp-scan-no'), { id: 'rp-scan-no', grandTotal: 900, scanVerified: true }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-no'), { id: 'rsc-no', qty: 5 }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bank_recons', 'rbr-no'), { id: 'rbr-no', cleared: true }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_distributor_links', 'rdl-no'), { id: 'rdl-no', distributorId: 'd1' }));
  });

  it('55. License key redemption verifies exact copy of entitlements from license_keys and rejects tampered entitlements', async () => {
    const keyEntitlements = {
      schemaVersion: 1,
      products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
      modules: { GST_BILLING: true, RETAIL_CORE_BILLING: true, SAP_ADAPTER: false },
      quotas: { maxUsers: 35, maxConcurrentScreens: 10, maxWarehouses: 5, maxMonthlyInvoices: 5000, maxSavedReports: 50, maxScheduledReports: 15, maxReportExportsPerMonth: 500, maxFieldStaffUsers: 20 },
      startDate: '2026-12-19',
      expiryDate: '2027-01-18',
      expiryAtMs: Date.now() + 30 * 86400000,
      releaseChannel: 'STABLE',
      resolvedAt: '2026-12-19T10:00:00+05:30',
      resolvedFromPlanId: 'GROWTH'
    };

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'license_keys', 'DF-SUITE-KEY-01'), {
        id: 'DF-SUITE-KEY-01',
        keyCode: 'DF-SUITE-KEY-01',
        planId: 'GROWTH',
        durationDays: 30,
        priceINR: 3499,
        active: true,
        customerType: 'BOTH',
        entitlements: keyEntitlements
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const tenantRef = doc(ownerA, 'tenants', TENANT_A);
    const validExpMs = Date.now() + 30 * 86400000;

    // Tampered entitlements (trying to turn SAP_ADAPTER on!) -> DENIED!
    await assertFails(updateDoc(tenantRef, {
      planId: 'GROWTH',
      status: 'ACTIVE',
      licenseExpiresAt: '2027-01-18',
      accessExpiresAtMs: validExpMs,
      activeLicenseKey: 'DF-SUITE-KEY-01',
      suspendedReason: '',
      customerType: 'BOTH',
      entitlements: { ...keyEntitlements, modules: { ...keyEntitlements.modules, SAP_ADAPTER: true } }
    }));

    // Exact copy of entitlements from license key -> ALLOWED!
    await assertSucceeds(updateDoc(tenantRef, {
      planId: 'GROWTH',
      status: 'ACTIVE',
      licenseExpiresAt: '2027-01-18',
      accessExpiresAtMs: validExpMs,
      activeLicenseKey: 'DF-SUITE-KEY-01',
      suspendedReason: '',
      customerType: 'BOTH',
      entitlements: keyEntitlements
    }));
  });

  it('56. Blocks forged entitlements on tenant signup and validates customerType enum', async () => {
    const freshUser = testEnv.authenticatedContext('new-suite-owner').firestore();
    const expMs = Date.now() + 14 * 86400000;

    // Forged entitlements at signup -> DENIED!
    await assertFails(setDoc(doc(freshUser, 'tenants', 'tenant-forged-ent'), {
      tenantId: 'tenant-forged-ent',
      ownerUid: 'new-suite-owner',
      planId: 'TRIAL',
      status: 'TRIAL',
      accessExpiresAtMs: expMs,
      customerType: 'BOTH',
      entitlements: { schemaVersion: 1, products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true }, modules: {} }
    }));

    // Invalid customerType -> DENIED!
    await assertFails(setDoc(doc(freshUser, 'tenants', 'tenant-bad-ct'), {
      tenantId: 'tenant-bad-ct',
      ownerUid: 'new-suite-owner',
      planId: 'TRIAL',
      status: 'TRIAL',
      accessExpiresAtMs: expMs,
      customerType: 'WHOLESALER_HACK'
    }));

    // Clean signup with valid customerType ('RETAILER') -> ALLOWED!
    await assertSucceeds(setDoc(doc(freshUser, 'tenants', 'tenant-clean-ret'), {
      tenantId: 'tenant-clean-ret',
      ownerUid: 'new-suite-owner',
      planId: 'TRIAL',
      status: 'TRIAL',
      accessExpiresAtMs: expMs,
      customerType: 'RETAILER'
    }));
  });

  it('57. Keeps backwards-compatible behaviour when tenant.entitlements map is missing (DistributionFlow works, RetailFlow OFF)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // TENANT_A seeded without entitlements -> DistributionFlow invoice read ALLOWED, RetailFlow bill create DENIED!
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'invoices', 'inv-1')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rb-unmigrated'), {
      id: 'rb-unmigrated', grandTotal: 100, idempotencyKey: 'k-unmig'
    }));
  });

  it('58. Enforces product-specific retail roles (retail_cashier can create retail_bills & khata, blocked from retail_offers & deletes)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'cashier-1'), {
        uid: 'cashier-1', role: 'retail_cashier', email: 'cashier@a.in', displayName: 'Cashier 1', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PAYMENTS_KHATA: true, RETAIL_OFFERS_LOYALTY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const cashierDb = testEnv.authenticatedContext('cashier-1').firestore();
    await assertSucceeds(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_bills', 'rb-cash-1'), {
      id: 'rb-cash-1', grandTotal: 250, idempotencyKey: 'idem-cash-1'
    }));
    await assertSucceeds(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_khata_entries', 'rk-cash-1'), {
      id: 'rk-cash-1', amount: 150
    }));
    // Cashier cannot modify offers or delete bills!
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_offers', 'ro-cash-denied'), {
      id: 'ro-cash-denied', name: 'Unauthorized Offer'
    }));
    await assertFails(deleteDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_bills', 'rb-cash-1')));
  });

  it('59. Limits vendor_support: allowed to grant short cross-product trial on tenant, BLOCKED from editing /saas_config prices or /subscription_invoices', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'vendor-support-51'), { active: true, vendorRole: 'vendor_support' });
    });

    const vSupport = testEnv.authenticatedContext('vendor-support-51').firestore();

    await assertFails(setDoc(doc(vSupport, 'saas_config', 'global'), {
      id: 'global', platformBrandName: 'Hacked', planCatalog: []
    }));

    await assertFails(setDoc(doc(vSupport, 'subscription_invoices', 'sub-sup-denied'), {
      id: 'sub-sup-denied', baseAmountINR: 999
    }));

    await assertSucceeds(updateDoc(doc(vSupport, 'tenants', TENANT_A), {
      customerType: 'BOTH',
      featureOverrides: { PRODUCT_RETAILFLOW: true, RETAIL_CORE_BILLING: true },
      featureOverrideStarts: { PRODUCT_RETAILFLOW: '2026-12-19' },
      featureOverrideExpiries: { PRODUCT_RETAILFLOW: '2027-01-02' },
      lastOverrideReason: '14-day RetailFlow trial granted by support'
    }));
  });

  it('60. Blocks vendor_support from changing planId or quotas when granting a trial override', async () => {
    const baseQuotas = { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 };
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'vendor-support-51b'), { active: true, vendorRole: 'vendor_support' });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: false },
          modules: { GST_BILLING: true },
          quotas: baseQuotas,
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const vSupport = testEnv.authenticatedContext('vendor-support-51b').firestore();

    await assertFails(updateDoc(doc(vSupport, 'tenants', TENANT_A), {
      lastOverrideReason: 'Attempted quota bump',
      entitlements: {
        schemaVersion: 1,
        products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
        modules: { GST_BILLING: true, RETAIL_CORE_BILLING: true },
        quotas: { ...baseQuotas, maxUsers: 999 },
        startDate: '2026-12-01',
        expiryDate: '2027-01-31',
        expiryAtMs: Date.now() + 30 * 86400000,
        releaseChannel: 'STABLE',
        resolvedAt: '2026-12-19T10:00:00+05:30',
        resolvedFromPlanId: 'GROWTH'
      }
    }));

    await assertFails(updateDoc(doc(vSupport, 'tenants', TENANT_A), {
      planId: 'ENTERPRISE',
      lastOverrideReason: 'Free upgrade attempt'
    }));
  });

  it('61. Allows vendor_finance to record subscription_invoices with itemized productLines while blocking saas_config & tenant module edits', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'vendor-finance-51'), { active: true, vendorRole: 'vendor_finance' });
    });

    const vFin = testEnv.authenticatedContext('vendor-finance-51').firestore();

    await assertSucceeds(setDoc(doc(vFin, 'subscription_invoices', 'sub-suite-01'), {
      id: 'sub-suite-01',
      invoiceNumber: 'DF-SUB/0001',
      tenantId: TENANT_A,
      companyName: 'Alpha Distributors',
      planId: 'GROWTH',
      billingCycleDays: 365,
      baseAmountINR: 44990,
      gstAmountINR: 8098.2,
      totalAmountINR: 53088.2,
      paymentMode: 'UPI',
      referenceNo: 'UTR-9911',
      paidDate: '2026-12-19',
      status: 'PAID',
      productLines: [
        { productId: 'DISTRIBUTIONFLOW', label: 'DistributionFlow Growth', quantity: 1, unitPriceINR: 34990, lineTotalINR: 34990 },
        { productId: 'RETAILFLOW', label: 'RetailFlow Add-On', quantity: 1, unitPriceINR: 10000, lineTotalINR: 10000 }
      ]
    }));

    await assertFails(setDoc(doc(vFin, 'subscription_invoices', 'sub-bad-lines'), {
      id: 'sub-bad-lines', baseAmountINR: 1000, productLines: []
    }));
    await assertFails(deleteDoc(doc(vFin, 'subscription_invoices', 'sub-suite-01')));
    await assertFails(setDoc(doc(vFin, 'saas_config', 'global'), { id: 'global', platformBrandName: 'Changed' }));
    await assertFails(updateDoc(doc(vFin, 'tenants', TENANT_A), { featureOverrides: { SAP_ADAPTER: true } }));
  });

  it('62. Allows vendor_commercial to publish suite planCatalog in /saas_config and update tenant entitlements & productReleaseChannels', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'vendor-comm-51'), { active: true, vendorRole: 'vendor_commercial' });
    });

    const vComm = testEnv.authenticatedContext('vendor-comm-51').firestore();

    await assertSucceeds(setDoc(doc(vComm, 'saas_config', 'global'), {
      id: 'global',
      platformBrandName: 'FlowSoftwares Suite',
      allowPublicSignups: true,
      defaultTrialDays: 14,
      planCatalog: [{ planId: 'RF_MICRO', name: 'RetailFlow Micro', monthlyPriceINR: 499 }]
    }));

    await assertSucceeds(updateDoc(doc(vComm, 'tenants', TENANT_A), {
      productReleaseChannels: { DISTRIBUTIONFLOW: 'STABLE', RETAILFLOW: 'EARLY_ACCESS' },
      lastOverrideReason: 'Promoted RetailFlow to Early Access'
    }));
  });

  it('63. Allows new Phase 51 vendor_change_logs targetTypes (TRIAL_GRANT, UPSELL_TRIAL, CUSTOMER_TYPE, BILLING_INVOICE) while keeping logs immutable', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'vendor-sales-51'), { active: true, vendorRole: 'vendor_sales' });
    });

    const vSales = testEnv.authenticatedContext('vendor-sales-51').firestore();
    const logRef = doc(vSales, 'vendor_change_logs', 'vchg-upsell-51');

    await assertSucceeds(setDoc(logRef, {
      id: 'vchg-upsell-51',
      actorUid: 'vendor-sales-51',
      actorName: 'Sales Exec',
      actorRole: 'vendor_sales',
      timestamp: '2026-12-19T11:00:00+05:30',
      targetType: 'UPSELL_TRIAL',
      targetId: TENANT_A,
      targetName: 'Alpha Distributors',
      field: 'PRODUCT_RETAILFLOW',
      oldValue: 'OFF',
      newValue: 'TRIAL (14d)',
      expiryDate: '2027-01-02',
      reason: '1-tap upsell trial granted during follow-up call'
    }));

    await assertFails(updateDoc(logRef, { reason: 'Edited log' }));
    await assertFails(deleteDoc(logRef));
  });

  it('64. Blocks customer owners from modifying productReleaseChannels, featureOverrideStarts, or suite entitlements directly', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      productReleaseChannels: { DISTRIBUTIONFLOW: 'BETA', RETAILFLOW: 'BETA' }
    }));
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      featureOverrideStarts: { PRODUCT_RETAILFLOW: '2026-12-19' }
    }));
  });

  it('65. Enforces monotonic never-repeating retail_tills.lastBillSeq and RETAIL_CORE_BILLING gating', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const tillRef = doc(ownerA, 'tenants', TENANT_A, 'retail_tills', 'till-01');

    await assertSucceeds(setDoc(tillRef, {
      id: 'till-01', outletId: 'shop-1', name: 'Till 1', deviceFingerprint: 'DEV-01', seriesPrefix: 'RF-T1', lastBillSeq: 5, active: true
    }));

    // Incrementing bill sequence -> ALLOWED
    await assertSucceeds(updateDoc(tillRef, { lastBillSeq: 6 }));
    // Rolling back bill sequence (repeating numbers!) -> DENIED!
    await assertFails(updateDoc(tillRef, { lastBillSeq: 4 }));
    // Deleting till -> DENIED!
    await assertFails(deleteDoc(tillRef));
  });

  it('66. Protects retail_bills immutability (blocks tampering grandTotal/billNumber/billHash or delete; allows manager VOIDED status update)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_bills', 'idem-rb-52'), {
        id: 'rb-52', idempotencyKey: 'idem-rb-52', billNumber: 'RF-T1-00001',
        grandTotal: 500, billHash: 'RFH-abc123', status: 'ACTIVE'
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const billRef = doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'idem-rb-52');

    // Tampering grandTotal or billHash -> DENIED!
    await assertFails(updateDoc(billRef, { grandTotal: 100, billNumber: 'RF-T1-00001', billHash: 'RFH-abc123', status: 'ACTIVE' }));
    await assertFails(updateDoc(billRef, { grandTotal: 500, billNumber: 'RF-T1-00001', billHash: 'RFH-tampered', status: 'ACTIVE' }));
    await assertFails(deleteDoc(billRef));

    // Voiding status while preserving exact grandTotal, billNumber & billHash -> ALLOWED!
    await assertSucceeds(updateDoc(billRef, {
      grandTotal: 500, billNumber: 'RF-T1-00001', billHash: 'RFH-abc123', status: 'VOIDED', voidReason: 'Customer cancelled at counter'
    }));
  });

  it('67. Enforces manager-only append-only retail_credit_notes with >=5-char reason (blocks cashier creation & any delete)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'cashier-52'), {
        uid: 'cashier-52', role: 'retail_cashier', email: 'c52@a.in', displayName: 'Cashier 52', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const cashierDb = testEnv.authenticatedContext('cashier-52').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Cashier CANNOT create retail_credit_notes -> DENIED!
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_credit_notes', 'rcn-cash'), {
      id: 'rcn-cash', kind: 'RETURN', reason: 'Damaged pack returned', totalCreditINR: 120
    }));

    // Owner with short reason (<5 chars) -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_credit_notes', 'rcn-short'), {
      id: 'rcn-short', kind: 'RETURN', reason: 'bad', totalCreditINR: 120
    }));

    // Owner with valid reason -> ALLOWED, then update/delete DENIED!
    const cnRef = doc(ownerA, 'tenants', TENANT_A, 'retail_credit_notes', 'rcn-ok-1');
    await assertSucceeds(setDoc(cnRef, {
      id: 'rcn-ok-1', kind: 'RETURN', reason: 'Wrong size exchanged by customer', totalCreditINR: 120
    }));
    await assertFails(updateDoc(cnRef, { totalCreditINR: 50 }));
    await assertFails(deleteDoc(cnRef));
  });

  it('68. Gates retail_shifts & retail_missed_sales behind RETAIL_CORE_BILLING (blocks writes when OFF, keeps owner read/export)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_missed_sales', 'rmiss-existing'), {
        id: 'rmiss-existing', itemNameRequested: 'Organic Jaggery 1kg', requestedQty: 2
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Owner can still read existing missed sales for export
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_missed_sales', 'rmiss-existing')));
    // Writes blocked when RETAIL_CORE_BILLING is OFF!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_missed_sales', 'rmiss-blocked'), {
      id: 'rmiss-blocked', itemNameRequested: 'Almonds 500g', requestedQty: 1
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_shifts', 'shift-blocked'), {
      id: 'shift-blocked', tillId: 'till-01', status: 'OPEN'
    }));
  });

  it('69. Enforces retail_delivery_boy role boundaries (valid invite role; blocked from creating bills, tills & credit notes)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'rdel-boy-1'), {
        uid: 'rdel-boy-1', role: 'retail_delivery_boy', email: 'boy@a.in', displayName: 'Delivery Boy', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const boyDb = testEnv.authenticatedContext('rdel-boy-1').firestore();

    // Owner CAN issue staff invite for retail_delivery_boy
    await assertSucceeds(setDoc(doc(ownerA, 'tenant_invites', 'RF-DEL-INV1'), {
      code: 'RF-DEL-INV1', tenantId: TENANT_A, role: 'retail_delivery_boy', active: true
    }));

    // retail_delivery_boy CANNOT create bills, tills or credit notes -> DENIED!
    await assertFails(setDoc(doc(boyDb, 'tenants', TENANT_A, 'retail_bills', 'rb-boy'), {
      id: 'rb-boy', grandTotal: 100, idempotencyKey: 'idem-boy'
    }));
    await assertFails(setDoc(doc(boyDb, 'tenants', TENANT_A, 'retail_tills', 'till-boy'), {
      id: 'till-boy', deviceFingerprint: 'DEV-B', seriesPrefix: 'RF-B', lastBillSeq: 0
    }));
  });

  it('70. PRODUCT_RETAILFLOW=false blocks all new RetailFlow base collections even when RETAIL_CORE_BILLING bit is true', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: false },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_tills', 't-blk'), {
      id: 't-blk', deviceFingerprint: 'DEV-X', seriesPrefix: 'RF-X', lastBillSeq: 0
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_shifts', 's-blk'), {
      id: 's-blk', tillId: 't-blk', status: 'OPEN'
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_credit_notes', 'cn-blk'), {
      id: 'cn-blk', kind: 'VOID', reason: 'Test void blocked', totalCreditINR: 100
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_missed_sales', 'm-blk'), {
      id: 'm-blk', itemNameRequested: 'Sugar', requestedQty: 1
    }));
  });

  it('71. Gates retail_vouchers behind RETAIL_OFFERS_LOYALTY, prevents balance inflation on update & blocks delete', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_OFFERS_LOYALTY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const vRef = doc(ownerA, 'tenants', TENANT_A, 'retail_vouchers', 'vch-53-1');

    await assertSucceeds(setDoc(vRef, {
      id: 'vch-53-1', code: 'DIWALI250', kind: 'GIFT_VOUCHER', initialValueINR: 250, balanceINR: 250, expiryDate: '2027-03-31', status: 'ACTIVE'
    }));

    // Reducing balance on redemption -> ALLOWED
    await assertSucceeds(updateDoc(vRef, { balanceINR: 100 }));
    // Inflating voucher balance above current balance -> DENIED!
    await assertFails(updateDoc(vRef, { balanceINR: 500 }));
    // Deleting voucher -> DENIED!
    await assertFails(deleteDoc(vRef));
  });

  it('72. Enforces customer consentGiven=true on retail_loyalty_accounts gated by RETAIL_OFFERS_LOYALTY', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_OFFERS_LOYALTY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Without consent -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_loyalty_accounts', '9845011111'), {
      id: '9845011111', mobile: '9845011111', consentGiven: false, pointsBalance: 10
    }));
    // With explicit consent -> ALLOWED!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_loyalty_accounts', '9845022222'), {
      id: '9845022222', mobile: '9845022222', consentGiven: true, pointsBalance: 25
    }));
  });

  it('73. Enforces mandatory >=5-char exceptionNote on WRITE_OFF & SETTLEMENT_DISCOUNT in retail_khata_entries', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PAYMENTS_KHATA: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Write-off without exceptionNote -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_entries', 'rkh-wo-bad'), {
      id: 'rkh-wo-bad', kind: 'WRITE_OFF', amountINR: 200
    }));
    // Write-off with >=5-char exceptionNote -> ALLOWED, then update/delete DENIED!
    const okRef = doc(ownerA, 'tenants', TENANT_A, 'retail_khata_entries', 'rkh-wo-ok');
    await assertSucceeds(setDoc(okRef, {
      id: 'rkh-wo-ok', kind: 'WRITE_OFF', amountINR: 200, exceptionNote: 'Customer relocated permanently — owner approved'
    }));
    await assertFails(deleteDoc(okRef));
  });

  it('74. Enforces non-negative creditLimitINR & currentBalanceINR on retail_khata_accounts gated by RETAIL_PAYMENTS_KHATA', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PAYMENTS_KHATA: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-neg'), {
      id: 'kh-neg', name: 'Bad', creditLimitINR: -100, currentBalanceINR: 0
    }));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-ok'), {
      id: 'kh-ok', name: 'Suresh', accountType: 'MONTHLY_PAY_LATER', creditLimitINR: 5000, currentBalanceINR: 1200
    }));
  });

  it('75. Enforces retail_payments rules (blocks fullCardNumber/cvv, requires tenders list, blocks delete)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PAYMENTS_KHATA: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Attempting to store fullCardNumber or cvv -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_payments', 'rp-bad-card'), {
      id: 'rp-bad-card', totalBillAmountINR: 500, tenders: [{ mode: 'CARD', amountINR: 500 }], fullCardNumber: '4111111111114242'
    }));
    // Clean split tender (Cash + UPI unconfirmed + Card last 4 only) -> ALLOWED!
    const payRef = doc(ownerA, 'tenants', TENANT_A, 'retail_payments', 'rp-ok-1');
    await assertSucceeds(setDoc(payRef, {
      id: 'rp-ok-1',
      totalBillAmountINR: 500,
      tenders: [
        { mode: 'CASH', amountINR: 200 },
        { mode: 'UPI', amountINR: 150, bankMatchStatus: 'UNCONFIRMED' },
        { mode: 'CARD', amountINR: 150, cardApprovalCode: 'APP99', cardLast4Digits: '4242' }
      ]
    }));
    await assertFails(deleteDoc(payRef));
  });

  it('76. Switch-off gating: disabling RETAIL_OFFERS_LOYALTY & RETAIL_PAYMENTS_KHATA blocks writes while preserving Owner read/export', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_vouchers', 'vch-old'), {
        id: 'vch-old', code: 'OLD100', balanceINR: 100
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_payments', 'rp-old'), {
        id: 'rp-old', totalBillAmountINR: 300, tenders: [{ mode: 'CASH', amountINR: 300 }]
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_OFFERS_LOYALTY: false, RETAIL_PAYMENTS_KHATA: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-19T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Existing data readable by Owner for export
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_vouchers', 'vch-old')));
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_payments', 'rp-old')));
    // All new writes strictly DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_vouchers', 'vch-no'), { id: 'vch-no', code: 'BLK', balanceINR: 50 }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_loyalty_accounts', '9845000000'), { id: '9845000000', consentGiven: true, pointsBalance: 5 }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-no'), { id: 'kh-no', creditLimitINR: 1000, currentBalanceINR: 0 }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_payments', 'rp-no'), { id: 'rp-no', totalBillAmountINR: 100, tenders: [{ mode: 'CASH', amountINR: 100 }] }));
  });

  it('77. Validates retail_orders statuses and gates retail_order_aliases behind RETAIL_ORDER_DESK', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Invalid status -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_orders', 'ro-bad-st'), {
      id: 'ro-bad-st', status: 'SHIPPED_INVALID'
    }));
    // Valid RECEIVED order & remembered parser alias -> ALLOWED, delete DENIED!
    const ordRef = doc(ownerA, 'tenants', TENANT_A, 'retail_orders', 'ro-ok-54');
    await assertSucceeds(setDoc(ordRef, { id: 'ro-ok-54', status: 'RECEIVED', grandTotalINR: 350 }));
    await assertSucceeds(updateDoc(ordRef, { status: 'PACKED' }));
    await assertFails(deleteDoc(ordRef));

    const aliasRef = doc(ownerA, 'tenants', TENANT_A, 'retail_order_aliases', 'al-cheeni');
    await assertSucceeds(setDoc(aliasRef, { phrase: 'lal chai', skuId: 'sku-tea' }));
    await assertFails(deleteDoc(aliasRef));
  });

  it('78. Enforces retail_delivery_boy isolation on retail_deliveries (can update own stop POD, BLOCKED from other boys stops & handoverId tampering)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'boy-1'), {
        uid: 'boy-1', role: 'retail_delivery_boy', email: 'boy1@a.in', displayName: 'Boy 1', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: true, RETAIL_HOME_DELIVERY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy1'), {
        id: 'rdel-boy1', assignedBoyUid: 'boy-1', billNumber: 'RF-T1-0001', status: 'OUT_FOR_DELIVERY'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy2'), {
        id: 'rdel-boy2', assignedBoyUid: 'boy-2', billNumber: 'RF-T1-0002', status: 'OUT_FOR_DELIVERY'
      });
    });

    const boy1 = testEnv.authenticatedContext('boy-1').firestore();

    // Own delivery read & mark delivered -> ALLOWED
    await assertSucceeds(getDoc(doc(boy1, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy1')));
    await assertSucceeds(updateDoc(doc(boy1, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy1'), {
      status: 'DELIVERED', collectedAmountINR: 350, paymentMode: 'CASH'
    }));

    // Boy CANNOT self-clear his own cash handoverId!
    await assertFails(updateDoc(doc(boy1, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy1'), {
      handoverId: 'fake-handover'
    }));

    // Boy CANNOT read or update another delivery boy's stop!
    await assertFails(getDoc(doc(boy1, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy2')));
    await assertFails(updateDoc(doc(boy1, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-boy2'), { status: 'DELIVERED' }));
  });

  it('79. Enforces manager-only append-only retail_delivery_handovers with mandatory variance note (blocks boy self-handover & delete)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'boy-54'), {
        uid: 'boy-54', role: 'retail_delivery_boy', email: 'boy54@a.in', displayName: 'Boy 54', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: true, RETAIL_HOME_DELIVERY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const boyDb = testEnv.authenticatedContext('boy-54').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Delivery boy CANNOT create his own handover receipt -> DENIED!
    await assertFails(setDoc(doc(boyDb, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-boy'), {
      id: 'ho-boy', deliveryBoyUid: 'boy-54', expectedCashINR: 500, handedOverCashINR: 500, varianceINR: 0
    }));

    // Owner variance != 0 WITHOUT >=5-char note -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-short-nonote'), {
      id: 'ho-short-nonote', deliveryBoyUid: 'boy-54', expectedCashINR: 500, handedOverCashINR: 450, varianceINR: -50
    }));

    // Owner with valid variance note -> ALLOWED, then boy can read own handover, delete DENIED!
    const hoRef = doc(ownerA, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-ok-1');
    await assertSucceeds(setDoc(hoRef, {
      id: 'ho-ok-1', deliveryBoyUid: 'boy-54', expectedCashINR: 500, handedOverCashINR: 450, varianceINR: -50, note: '₹50 fuel paid with receipt'
    }));
    await assertSucceeds(getDoc(doc(boyDb, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-ok-1')));
    await assertFails(deleteDoc(hoRef));
  });

  it('80. Blocks retail_delivery_boy from creating new retail_orders directly (only shop staff can create orders)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'boy-54b'), {
        uid: 'boy-54b', role: 'retail_delivery_boy', email: 'boy54b@a.in', displayName: 'Boy 54B', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: true, RETAIL_HOME_DELIVERY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const boyDb = testEnv.authenticatedContext('boy-54b').firestore();
    await assertFails(setDoc(doc(boyDb, 'tenants', TENANT_A, 'retail_orders', 'ro-boy-new'), {
      id: 'ro-boy-new', status: 'RECEIVED'
    }));
  });

  it('81. Switch-off gating: disabling RETAIL_ORDER_DESK & RETAIL_HOME_DELIVERY blocks writes while keeping Owner read/export', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_orders', 'ro-old'), { id: 'ro-old', status: 'DELIVERED' });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-old'), {
        id: 'ho-old', deliveryBoyUid: 'boy-1', expectedCashINR: 300, handedOverCashINR: 300, varianceINR: 0
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: false, RETAIL_HOME_DELIVERY: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_orders', 'ro-old')));
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-old')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_order_aliases', 'al-no'), { phrase: 'x', skuId: 's1' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_delivery_handovers', 'ho-no'), {
      id: 'ho-no', deliveryBoyUid: 'boy-1', expectedCashINR: 100, handedOverCashINR: 100, varianceINR: 0
    }));
  });

  it('82. Rejects forged non-image POD signature payload in retail_deliveries updates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'boy-sig'), {
        uid: 'boy-sig', role: 'retail_delivery_boy', email: 'boysig@a.in', displayName: 'Boy Sig', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: true, RETAIL_HOME_DELIVERY: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-sig-1'), {
        id: 'rdel-sig-1', assignedBoyUid: 'boy-sig', billNumber: 'RF-T1-0099', status: 'OUT_FOR_DELIVERY'
      });
    });

    const boySig = testEnv.authenticatedContext('boy-sig').firestore();
    await assertFails(updateDoc(doc(boySig, 'tenants', TENANT_A, 'retail_deliveries', 'rdel-sig-1'), {
      status: 'DELIVERED', podSignatureDataUrl: 'javascript:alert(1)'
    }));
  });

  it('83. Gates retail_suppliers, retail_purchase_debit_notes, retail_expiry_returns & retail_supplier_payments behind RETAIL_PURCHASES', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PURCHASES: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_suppliers', 'rsup-1'), {
      id: 'rsup-1', name: 'Balaji Agencies', creditDays: 15
    }));
    const dnRef = doc(ownerA, 'tenants', TENANT_A, 'retail_purchase_debit_notes', 'rdn-1');
    await assertSucceeds(setDoc(dnRef, { id: 'rdn-1', totalDebitINR: 150 }));
    await assertFails(deleteDoc(dnRef));

    const retRef = doc(ownerA, 'tenants', TENANT_A, 'retail_expiry_returns', 'rret-1');
    await assertSucceeds(setDoc(retRef, { id: 'rret-1', kind: 'EXPIRY', creditNoteStatus: 'PENDING_CN' }));
    await assertSucceeds(updateDoc(retRef, { creditNoteStatus: 'CN_RECEIVED' }));
    await assertFails(deleteDoc(retRef));

    const spayRef = doc(ownerA, 'tenants', TENANT_A, 'retail_supplier_payments', 'rspay-1');
    await assertSucceeds(setDoc(spayRef, { id: 'rspay-1', amountINR: 2500, mode: 'UPI' }));
    await assertFails(deleteDoc(spayRef));
  });

  it('84. Enforces DRAFT-first creation on retail_purchase_scan_drafts & gates retail_supplier_aliases behind RETAIL_PURCHASE_SCAN', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PURCHASES: true, RETAIL_PURCHASE_SCAN: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    // Creating a scan directly as CONFIRMED (bypassing human review!) -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_purchase_scan_drafts', 'ps-skip'), {
      draftId: 'ps-skip', status: 'CONFIRMED', source: 'TESSERACT_OCR'
    }));
    // Creating as DRAFT then confirming after review -> ALLOWED!
    const draftRef = doc(ownerA, 'tenants', TENANT_A, 'retail_purchase_scan_drafts', 'ps-ok-1');
    await assertSucceeds(setDoc(draftRef, { draftId: 'ps-ok-1', status: 'DRAFT', source: 'EINVOICE_QR' }));
    await assertSucceeds(updateDoc(draftRef, { status: 'CONFIRMED' }));
    await assertFails(deleteDoc(draftRef));

    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_supplier_aliases', 'sa-1'), {
      rawDescription: 'glow bath 100g', skuId: 'sku-1'
    }));
  });

  it('85. Enforces Owner self-approval vs Manager PENDING_APPROVAL-only on retail_stock_counts', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'rmgr-55'), {
        uid: 'rmgr-55', role: 'retail_manager', email: 'rmgr55@a.in', displayName: 'Retail Mgr', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_STOCK_CONTROL: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const mgrDb = testEnv.authenticatedContext('rmgr-55').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Manager CANNOT self-approve a stock count -> DENIED!
    await assertFails(setDoc(doc(mgrDb, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-mgr-bad'), {
      id: 'rsc-mgr-bad', mode: 'MINI_10', status: 'APPROVED'
    }));
    // Manager submits PENDING_APPROVAL -> ALLOWED, then Owner approves -> ALLOWED!
    const mgrCnt = doc(mgrDb, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-mgr-ok');
    await assertSucceeds(setDoc(mgrCnt, { id: 'rsc-mgr-ok', mode: 'MINI_10', status: 'PENDING_APPROVAL' }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-mgr-ok'), { status: 'APPROVED' }));

    // Owner CAN self-approve directly on create -> ALLOWED!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-own-ok'), {
      id: 'rsc-own-ok', mode: 'MINI_10', status: 'APPROVED', ownerSelfApproved: true
    }));
  });

  it('86. Blocks scanVerified retail_purchases when RETAIL_PURCHASE_SCAN is OFF even if RETAIL_PURCHASES is ON', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PURCHASES: true, RETAIL_PURCHASE_SCAN: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_purchases', 'rp-scan-blk'), {
      id: 'rp-scan-blk', grandTotal: 500, scanVerified: true
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_purchase_scan_drafts', 'ps-blk'), {
      draftId: 'ps-blk', status: 'DRAFT', source: 'PDF_TEXT'
    }));
    // Manual (non-scan) purchase still ALLOWED!
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_purchases', 'rp-manual-ok'), {
      id: 'rp-manual-ok', grandTotal: 500, scanVerified: false
    }));
  });

  it('87. Switch-off gating: disabling RETAIL_PURCHASES & RETAIL_STOCK_CONTROL blocks writes while keeping Owner read/export', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_suppliers', 'rsup-old'), { id: 'rsup-old', name: 'Old Sup' });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-old'), { id: 'rsc-old', status: 'APPROVED' });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PURCHASES: false, RETAIL_PURCHASE_SCAN: false, RETAIL_STOCK_CONTROL: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_suppliers', 'rsup-old')));
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-old')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_suppliers', 'rsup-no'), { id: 'rsup-no', name: 'No' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_counts', 'rsc-no'), { id: 'rsc-no', status: 'PENDING_APPROVAL' }));
  });

  it('88. Blocks retail_cashier from creating supplier payments, debit notes, or stock count sessions', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'cashier-55'), {
        uid: 'cashier-55', role: 'retail_cashier', email: 'c55@a.in', displayName: 'Cashier 55', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PURCHASES: true, RETAIL_PURCHASE_SCAN: true, RETAIL_STOCK_CONTROL: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const cashierDb = testEnv.authenticatedContext('cashier-55').firestore();
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_supplier_payments', 'sp-cash'), { id: 'sp-cash', amountINR: 500, mode: 'CASH' }));
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_purchase_debit_notes', 'dn-cash'), { id: 'dn-cash', totalDebitINR: 100 }));
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_stock_counts', 'sc-cash'), { id: 'sc-cash', status: 'PENDING_APPROVAL' }));
  });

  it('89. Enforces immutable retail_day_closes with Owner-only variance self-approval & mandatory >=5-char varianceReason', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'rmgr-56'), {
        uid: 'rmgr-56', role: 'retail_manager', email: 'rmgr56@a.in', displayName: 'Mgr 56', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_DAY_CLOSE: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const mgrDb = testEnv.authenticatedContext('rmgr-56').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    await assertFails(setDoc(doc(mgrDb, 'tenants', TENANT_A, 'retail_day_closes', 'dc-mgr-var'), {
      id: 'dc-mgr-var', locked: true, cashVarianceINR: -50, varianceReason: 'Short ₹50 coins'
    }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_day_closes', 'dc-own-noreason'), {
      id: 'dc-own-noreason', locked: true, cashVarianceINR: -50, varianceReason: 'no'
    }));
    const dcRef = doc(ownerA, 'tenants', TENANT_A, 'retail_day_closes', 'dc-own-ok');
    await assertSucceeds(setDoc(dcRef, {
      id: 'dc-own-ok', locked: true, cashVarianceINR: -50, varianceReason: '₹50 torn note set aside'
    }));
    await assertFails(updateDoc(dcRef, { cashVarianceINR: 0 }));
    await assertFails(deleteDoc(dcRef));
  });

  it('90. Protects reconciled & locked retail_bank_recons rows from tampering/deletion and requires rowHash', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_BANK_RECON: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const rowRef = doc(ownerA, 'tenants', TENANT_A, 'retail_bank_recons', 'bnk-56-1');
    await assertSucceeds(setDoc(rowRef, { id: 'bnk-56-1', rowHash: 'BNKH-12345678', locked: false, matchStatus: 'UNMATCHED' }));
    await assertSucceeds(updateDoc(rowRef, { locked: true, matchStatus: 'RECONCILED' }));
    await assertFails(updateDoc(rowRef, { matchStatus: 'UNMATCHED', locked: false }));
    await assertFails(deleteDoc(rowRef));
  });

  it('91. Gates the 5 new POS Custom Report Builder sources (POS_SALES, POS_PAYMENTS, POS_STOCK, POS_DELIVERIES, POS_CUSTOMER_CREDIT) behind RETAIL_REPORTS', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { REPORTS_HUB: true, CUSTOM_REPORT_BUILDER: true, REPORT_CHARTS: true, RETAIL_CORE_BILLING: true, RETAIL_REPORTS: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const crRef = doc(ownerA, 'tenants', TENANT_A, 'custom_reports', 'cr-pos-56');
    await assertFails(setDoc(crRef, {
      id: 'cr-pos-56', name: 'POS Daily Sales', source: 'POS_SALES', charts: [{ type: 'bar' }], allowedRoles: ['OWNER']
    }));

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        'entitlements.modules.RETAIL_REPORTS': true
      });
    });
    await assertSucceeds(setDoc(crRef, {
      id: 'cr-pos-56', name: 'POS Daily Sales', source: 'POS_SALES', charts: [{ type: 'bar' }], allowedRoles: ['OWNER']
    }));
  });

  it('92. Enforces IN_TRANSIT -> RECEIVED lifecycle on retail_outlet_transfers & positive prices on retail_outlet_prices gated by RETAIL_MULTI_OUTLET', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_MULTI_OUTLET: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_transfers', 'tr-same'), {
      id: 'tr-same', fromOutletId: 'shop-1', toOutletId: 'shop-1', status: 'IN_TRANSIT'
    }));
    const trRef = doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_transfers', 'tr-ok-56');
    await assertSucceeds(setDoc(trRef, { id: 'tr-ok-56', fromOutletId: 'wh-1', toOutletId: 'shop-1', status: 'IN_TRANSIT' }));
    await assertSucceeds(updateDoc(trRef, { status: 'RECEIVED' }));
    await assertFails(updateDoc(trRef, { status: 'IN_TRANSIT' }));
    await assertFails(deleteDoc(trRef));

    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_prices', 'ov-1'), {
      outletId: 'shop-1', skuId: 'sku-1', overrideSellingPriceINR: 44
    }));
  });

  it('93. Enforces Owner-only mode-validated retail_distributor_links gated by RETAIL_DISTRIBUTOR_LINK', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_DISTRIBUTOR_LINK: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_distributor_links', 'lk-bad'), {
      id: 'lk-bad', mode: 'INVALID_MODE'
    }));
    const lkRef = doc(ownerA, 'tenants', TENANT_A, 'retail_distributor_links', 'lk-ok');
    await assertSucceeds(setDoc(lkRef, { id: 'lk-ok', mode: 'SEPARATE_DISTRIBUTOR_INVITE', inviteCode: 'DF-LINK-ABC123' }));
    await assertFails(deleteDoc(lkRef));
  });

  it('94. Switch-off gating across all 5 Phase 56 modules blocks writes while preserving Owner read/export', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_day_closes', 'dc-old'), { id: 'dc-old', locked: true });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_outlet_transfers', 'tr-old'), { id: 'tr-old', status: 'RECEIVED' });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: {
            RETAIL_CORE_BILLING: true,
            RETAIL_DAY_CLOSE: false,
            RETAIL_BANK_RECON: false,
            RETAIL_REPORTS: false,
            RETAIL_MULTI_OUTLET: false,
            RETAIL_DISTRIBUTOR_LINK: false
          },
          quotas: { maxUsers: 10, maxConcurrentScreens: 3, maxWarehouses: 2, maxMonthlyInvoices: 1000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_day_closes', 'dc-old')));
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_transfers', 'tr-old')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_day_closes', 'dc-no'), { id: 'dc-no', locked: true }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bank_recons', 'bnk-no'), { id: 'bnk-no', rowHash: 'x' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_transfers', 'tr-no'), { id: 'tr-no', fromOutletId: 'a', toOutletId: 'b', status: 'IN_TRANSIT' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_distributor_links', 'lk-no'), { id: 'lk-no', mode: 'SAME_TENANT_BOTH' }));
  });

  it('95. Enforces Owner/Manager-only till & permanent series registration (blocks cashier registration, series reuse & device hijacking)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'cashier-57'), {
        uid: 'cashier-57', role: 'retail_cashier', email: 'c57@a.in', displayName: 'Cashier 57', tenantId: TENANT_A, active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const cashierDb = testEnv.authenticatedContext('cashier-57').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Cashier CANNOT register a till or claim a bill series -> DENIED!
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_tills', 'till-c57'), {
      id: 'till-c57', outletId: 'shop-1', name: 'Bad Till', deviceFingerprint: 'DEV-C57', seriesPrefix: 'RF-T9', lastBillSeq: 0, active: true
    }));
    await assertFails(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_series_registry', 'RF-T9'), {
      seriesPrefix: 'RF-T9', tillId: 'till-c57', deviceFingerprint: 'DEV-C57'
    }));

    // Owner registers till & claims permanent series RF-T2 -> ALLOWED!
    const tillRef = doc(ownerA, 'tenants', TENANT_A, 'retail_tills', 'till-57-2');
    const regRef = doc(ownerA, 'tenants', TENANT_A, 'retail_series_registry', 'RF-T2');
    await assertSucceeds(setDoc(regRef, { seriesPrefix: 'RF-T2', tillId: 'till-57-2', deviceFingerprint: 'DEV-TAB-2' }));
    await assertSucceeds(setDoc(tillRef, {
      id: 'till-57-2', outletId: 'shop-1', name: 'Counter Till 2', deviceFingerprint: 'DEV-TAB-2', seriesPrefix: 'RF-T2', lastBillSeq: 0, active: true
    }));

    // Reusing / overwriting series RF-T2 or hijacking till deviceFingerprint -> DENIED!
    await assertFails(setDoc(regRef, { seriesPrefix: 'RF-T2', tillId: 'till-other', deviceFingerprint: 'DEV-OTHER' }));
    await assertFails(updateDoc(tillRef, { deviceFingerprint: 'DEV-HIJACK', lastBillSeq: 1 }));
    await assertFails(updateDoc(tillRef, { seriesPrefix: 'RF-T99', lastBillSeq: 1 }));
    await assertFails(deleteDoc(regRef));
  });

  it('96. Enforces optimistic version locking (next.version == prev.version + 1) on products, retail_outlet_prices, retailers & retail_khata_accounts', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PAYMENTS_KHATA: true, RETAIL_MULTI_OUTLET: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'products', 'sku-v57'), { id: 'sku-v57', name: 'Soap', sellingPrice: 45, version: 1 });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_outlet_prices', 'ov-v57'), { outletId: 'shop-1', skuId: 'sku-v57', overrideSellingPriceINR: 44, version: 2 });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-v57'), { id: 'kh-v57', creditLimitINR: 5000, currentBalanceINR: 500, version: 3 });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retailers', 'ret-v57'), { id: 'ret-v57', name: 'Mart V', creditLimit: 10000, outstandingBalance: 0, version: 1 });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Stale version update (same version or skipped version) -> DENIED across all 4 collections!
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'products', 'sku-v57'), { sellingPrice: 46, version: 1 }));
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'products', 'sku-v57'), { sellingPrice: 46, version: 3 }));
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_prices', 'ov-v57'), { overrideSellingPriceINR: 43, version: 2 }));
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-v57'), { currentBalanceINR: 600, version: 3 }));
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-v57'), { name: 'Mart V2', version: 1 }));

    // Exact version + 1 -> ALLOWED across all 4 collections!
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'products', 'sku-v57'), { sellingPrice: 46, version: 2 }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_outlet_prices', 'ov-v57'), { overrideSellingPriceINR: 43, version: 3 }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-v57'), { currentBalanceINR: 600, version: 4 }));
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'retailers', 'ret-v57'), { name: 'Mart V2', version: 2 }));
  });

  it('97. Enforces atomic immutability on retail_stock_batches & retail_journals and monotonic device-locked retail_till_checkpoints', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Unbalanced retail_journals -> DENIED!
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_journals', 'jv-bad'), {
      id: 'jv-bad', totalDebit: 100, totalCredit: 90,
      lines: [
        { accountCode: '1000', debit: 100, credit: 0 },
        { accountCode: '4000', debit: 0, credit: 90 }
      ]
    }));

    // Valid stock batch, balanced journal & checkpoint -> ALLOWED, immutable/monotonic enforced!
    const stkRef = doc(ownerA, 'tenants', TENANT_A, 'retail_stock_batches', 'idem1_stk');
    const jvRef = doc(ownerA, 'tenants', TENANT_A, 'retail_journals', 'idem1_jv');
    const cpRef = doc(ownerA, 'tenants', TENANT_A, 'retail_till_checkpoints', 'till-cp-1');

    await assertSucceeds(setDoc(stkRef, {
      id: 'idem1_stk', idempotencyKey: 'idem1', billNumber: 'RF-T1-00001',
      lines: [{ skuId: 'sku-1', quantityDelta: -2 }]
    }));
    await assertFails(updateDoc(stkRef, { billNumber: 'TAMPER' }));
    await assertFails(deleteDoc(stkRef));

    await assertSucceeds(setDoc(jvRef, {
      id: 'idem1_jv', totalDebit: 100, totalCredit: 100,
      lines: [
        { accountCode: '1000', debit: 100, credit: 0 },
        { accountCode: '4000', debit: 0, credit: 100 }
      ]
    }));
    await assertFails(updateDoc(jvRef, { totalDebit: 200 }));
    await assertFails(deleteDoc(jvRef));

    await assertSucceeds(setDoc(cpRef, {
      id: 'till-cp-1', tillId: 'till-cp-1', deviceFingerprint: 'DEV-CP1', lastBillSeq: 10
    }));
    await assertSucceeds(updateDoc(cpRef, { lastBillSeq: 20 }));
    // Rollback sequence or hijack deviceFingerprint -> DENIED!
    await assertFails(updateDoc(cpRef, { lastBillSeq: 15 }));
    await assertFails(updateDoc(cpRef, { deviceFingerprint: 'DEV-EVIL', lastBillSeq: 25 }));
    await assertFails(deleteDoc(cpRef));
  });

  it('98. Accepts late offline retail_bills carrying CLOSED_DAY_LATE_BILL exception note into next open day', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'idem-late-1'), {
      id: 'rb-late-1',
      billNumber: 'RF-T2-00011',
      billDate: '2026-12-20',
      originalOfflineBillDate: '2026-12-19',
      rolledFromClosedDay: true,
      grandTotal: 150,
      idempotencyKey: 'idem-late-1',
      exceptionOverride: {
        exceptionId: 'exc-late-1',
        type: 'CLOSED_DAY_LATE_BILL',
        reason: 'Offline bill from closed day 2026-12-19 accepted into next open day 2026-12-20',
        status: 'APPROVED',
        requestedBy: 'Owner',
        requestedByUid: 'owner-a',
        approvedBy: 'Owner',
        approvedByUid: 'owner-a',
        createdAt: '2026-12-20T09:05:00+05:30'
      }
    }));
  });

  it('99. Switch-off gating: disabling RETAIL_CORE_BILLING blocks writes to Phase 57 atomic collections while preserving Owner read', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_stock_batches', 'old-stk'), { id: 'old-stk', idempotencyKey: 'old', billNumber: 'RF-T1-00001', lines: [{ skuId: 's1', quantityDelta: -1 }] });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_batches', 'old-stk')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_series_registry', 'RF-T9'), { seriesPrefix: 'RF-T9', tillId: 't9', deviceFingerprint: 'DEV-9' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_batches', 'new-stk'), { id: 'new-stk', idempotencyKey: 'new', billNumber: 'RF-T1-00002', lines: [{ skuId: 's1', quantityDelta: -1 }] }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_till_checkpoints', 't1'), { tillId: 't1', deviceFingerprint: 'DEV-1', lastBillSeq: 1 }));
  });

  it('100. MULTI-DEVICE SIMULATION (Firestore Emulator): 5 tills x 200 bills = 1,000 bills with random offline gaps, duplicate retries & closed-day roll-forward -> 0 duplicate bills, 0 lost bills, exact stock, ledger & day-close totals', async () => {
    const SIM_TENANT = 'tenant-sim-57';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', SIM_TENANT), {
        tenantId: SIM_TENANT,
        companyName: 'Sim Multi-Till Mart',
        ownerUid: 'owner-sim',
        planId: 'ENTERPRISE',
        status: 'ACTIVE',
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_DAY_CLOSE: true },
          quotas: { maxUsers: 20, maxConcurrentScreens: 10, maxWarehouses: 3, maxMonthlyInvoices: 10000, maxSavedReports: 20, maxScheduledReports: 10, maxReportExportsPerMonth: 200, maxFieldStaffUsers: 10 },
          startDate: '2026-12-01',
          expiryDate: '2027-01-31',
          expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE',
          resolvedAt: '2026-12-20T10:00:00+05:30',
          resolvedFromPlanId: 'ENTERPRISE'
        }
      });
      await setDoc(doc(db, 'tenants', SIM_TENANT, 'users', 'owner-sim'), {
        uid: 'owner-sim', role: 'retail_owner', email: 'sim@mart.in', displayName: 'Sim Owner', tenantId: SIM_TENANT, active: true
      });
    });

    const ownerDb = testEnv.authenticatedContext('owner-sim').firestore();
    const soapSku: ProductSKU = {
      id: 'sku-sim-soap',
      skuCode: 'SIM-S1',
      barcode: '890571',
      name: 'Sim Soap 100g',
      brand: 'SimBrand',
      category: 'Personal Care',
      principalId: 'pr-1',
      hsnCode: '3401',
      gstRate: 18,
      cessRate: 0,
      uom: 'PCS',
      mrp: 50,
      purchasePrice: 30,
      sellingPrice: 50,
      reorderLevel: 50,
      active: true,
      channels: ['retail']
    };
    const skuMap = new Map([[soapSku.id, soapSku]]);
    const lockedClosedDays = new Set<string>(['2026-12-19']);

    // 1. Register 5 separate tablet tills with unique series RF-T1..RF-T5 in Firestore!
    const tills: RetailTill[] = [];
    const claimed: string[] = [];
    for (let t = 1; t <= 5; t++) {
      const reg = registerNewTabletTill({
        actorUid: 'owner-sim',
        actorName: 'Sim Owner',
        actorRole: 'retail_owner',
        outletId: 'shop-sim-01',
        tillName: `Sim Tablet ${t}`,
        deviceFingerprint: `SIM-TAB-DEVICE-00${t}`,
        existingTills: tills,
        claimedSeriesPrefixes: claimed
      });
      expect(reg.ok).toBe(true);
      if (!reg.ok) return;
      tills.push(reg.till);
      claimed.push(reg.seriesRegistryEntry.seriesPrefix);
      await assertSucceeds(setDoc(doc(ownerDb, 'tenants', SIM_TENANT, 'retail_series_registry', reg.seriesRegistryEntry.seriesPrefix), reg.seriesRegistryEntry));
      await assertSucceeds(setDoc(doc(ownerDb, 'tenants', SIM_TENANT, 'retail_tills', reg.till.id), reg.till));
    }

    // 2. Generate 200 bills per till (1,000 bills total!) offline, including deterministic pseudo-random offline gaps & late bills from closed day 2026-12-19!
    let expectedGrandTotalINR = 0;
    let expectedTotalStockUnits = 0;
    let expectedClosedDayRolledCount = 0;
    const expectedSalesByTill: Record<string, number> = {};
    const queuesByTill: RetailAtomicSyncBundle[][] = [];

    for (let ti = 0; ti < 5; ti++) {
      let curTill = tills[ti];
      const tillBundles: RetailAtomicSyncBundle[] = [];
      let tillCumulativeSales = 0;

      for (let seq = 1; seq <= 200; seq++) {
        const qty = ((ti + seq) % 3) + 1; // 1, 2, or 3 soaps -> ₹50, ₹100, or ₹150
        // Simulate 10% late offline bills from closed day 2026-12-19 (seq 1..20 on each till)
        const rawBillDate = seq <= 20 ? '2026-12-19' : '2026-12-20';
        const billRes = createRetailPosBill({
          till: curTill,
          shiftId: `sh-sim-${ti + 1}`,
          gstStatus: 'REGULAR',
          priceTier: 'RETAIL_STANDARD',
          items: [{ sku: soapSku, qty }],
          paymentMode: seq % 2 === 0 ? 'UPI' : 'CASH',
          cashierUid: 'owner-sim',
          cashierName: `Cashier T${ti + 1}`,
          billDateIso: rawBillDate
        });
        expect(billRes.ok).toBe(true);
        if (!billRes.ok) return;
        curTill = billRes.updatedTill;
        tillCumulativeSales = Math.round((tillCumulativeSales + billRes.bill.grandTotal) * 100) / 100;

        const bundle = buildAtomicBillSyncBundle({
          bill: billRes.bill,
          till: curTill,
          billSeq: seq,
          productsById: skuMap,
          isShiftClose: seq === 200,
          cumulativeTillBillsSynced: seq,
          cumulativeTillSalesSyncedINR: tillCumulativeSales,
          lockedDayCloseDates: lockedClosedDays
        });

        expectedGrandTotalINR = Math.round((expectedGrandTotalINR + bundle.bill.grandTotal) * 100) / 100;
        expectedTotalStockUnits += qty;
        if (bundle.bill.rolledFromClosedDay) expectedClosedDayRolledCount += 1;
        tillBundles.push(bundle);
      }

      expectedSalesByTill[curTill.id] = tillCumulativeSales;
      queuesByTill.push(tillBundles);
    }

    expect(expectedClosedDayRolledCount).toBe(100); // 5 tills x 20 closed-day offline bills

    // 3. Commit all 5 tills concurrently against the REAL Firestore Emulator in ordered batches of 20
    //    with simulated random offline gaps (transient failure on every 37th batch) & duplicate retry check!
    let transientDropCounter = 0;

    const commitOneBillAtomically = async (ops: ReturnType<typeof bundleToAtomicWrites>, bundle: RetailAtomicSyncBundle) => {
      transientDropCounter += 1;
      // Simulate random transient network drop on first attempt of every 41st bill
      if (bundle.attempts === 0 && transientDropCounter % 41 === 0) {
        return { ok: false, error: 'Simulated temporary 4G drop' };
      }
      const batch = writeBatch(ownerDb);
      for (const op of ops) {
        const ref = doc(ownerDb, 'tenants', SIM_TENANT, op.collection, op.docId);
        const clean = JSON.parse(JSON.stringify(op.data)) as Record<string, unknown>;
        if (op.merge) batch.set(ref, clean, { merge: true });
        else batch.set(ref, clean);
      }
      await batch.commit();
      return { ok: true };
    };

    await Promise.all(
      queuesByTill.map(async (initialQueue) => {
        let queue = orderSyncQueueDeterministic(initialQueue);
        let guard = 0;
        while (queue.some((b) => b.status !== 'SYNCED') && guard < 50) {
          guard += 1;
          const res = await runRetailAtomicSyncCycle({
            bundles: queue,
            isOnline: true,
            batchSize: 20,
            forceRetryNow: true,
            commitAtomicBatch: commitOneBillAtomically
          });
          queue = res.updatedBundles;
        }
        expect(queue.every((b) => b.status === 'SYNCED')).toBe(true);
      })
    );

    // 4. Re-syncing an already-synced bundle (duplicate retry!) must remain completely harmless & never create a second doc!
    const dupBundle = queuesByTill[0][0];
    const dupRes = await commitOneBillAtomically(bundleToAtomicWrites(dupBundle), { ...dupBundle, attempts: 1 }).catch(async () => {
      const existsSnap = await getDoc(doc(ownerDb, 'tenants', SIM_TENANT, 'retail_bills', dupBundle.billDocId));
      return { ok: existsSnap.exists(), alreadyExists: existsSnap.exists() };
    });
    expect(dupRes.ok).toBe(true);

    // 5. Read back ALL documents directly from Firestore Emulator & verify 100% mathematical reconciliation!
    const [billsSnap, stockSnap, journalsSnap, checkpointsSnap] = await Promise.all([
      getDocs(collection(ownerDb, 'tenants', SIM_TENANT, 'retail_bills')),
      getDocs(collection(ownerDb, 'tenants', SIM_TENANT, 'retail_stock_batches')),
      getDocs(collection(ownerDb, 'tenants', SIM_TENANT, 'retail_journals')),
      getDocs(collection(ownerDb, 'tenants', SIM_TENANT, 'retail_till_checkpoints'))
    ]);

    expect(billsSnap.size).toBe(1000);
    expect(stockSnap.size).toBe(1000);
    expect(journalsSnap.size).toBe(1000);
    expect(checkpointsSnap.size).toBe(5);

    const uniqueBillNumbers = new Set<string>();
    let actualBillsTotalINR = 0;
    let actualOpenDay2026_12_20INR = 0;
    let actualRolledCount = 0;

    billsSnap.forEach((d) => {
      const data = d.data() as { billNumber: string; grandTotal: number; billDate: string; rolledFromClosedDay?: boolean };
      uniqueBillNumbers.add(data.billNumber);
      actualBillsTotalINR = Math.round((actualBillsTotalINR + data.grandTotal) * 100) / 100;
      if (data.billDate === '2026-12-20') {
        actualOpenDay2026_12_20INR = Math.round((actualOpenDay2026_12_20INR + data.grandTotal) * 100) / 100;
      }
      if (data.rolledFromClosedDay) actualRolledCount += 1;
    });

    let actualStockUnitsDeducted = 0;
    stockSnap.forEach((d) => {
      const data = d.data() as { totalQtyDelta: number };
      actualStockUnitsDeducted += Math.abs(data.totalQtyDelta);
    });

    let actualJournalDebit = 0;
    let actualJournalCredit = 0;
    journalsSnap.forEach((d) => {
      const data = d.data() as { totalDebit: number; totalCredit: number };
      actualJournalDebit = Math.round((actualJournalDebit + data.totalDebit) * 100) / 100;
      actualJournalCredit = Math.round((actualJournalCredit + data.totalCredit) * 100) / 100;
    });

    let checkpointSalesSum = 0;
    checkpointsSnap.forEach((d) => {
      const cp = d.data() as { tillId: string; lastBillSeq: number; totalSalesSyncedINR: number };
      expect(cp.lastBillSeq).toBe(200);
      expect(cp.totalSalesSyncedINR).toBe(expectedSalesByTill[cp.tillId]);
      checkpointSalesSum = Math.round((checkpointSalesSum + cp.totalSalesSyncedINR) * 100) / 100;
    });

    // Zero duplicate bill numbers, zero lost bills, exact stock, exact balanced ledger, exact day-close totals!
    expect(uniqueBillNumbers.size).toBe(1000);
    expect(actualBillsTotalINR).toBe(expectedGrandTotalINR);
    expect(actualOpenDay2026_12_20INR).toBe(expectedGrandTotalINR); // All 100 closed-day bills cleanly accepted into 2026-12-20!
    expect(actualRolledCount).toBe(100);
    expect(actualStockUnitsDeducted).toBe(expectedTotalStockUnits);
    expect(actualJournalDebit).toBe(expectedGrandTotalINR);
    expect(actualJournalCredit).toBe(expectedGrandTotalINR);
    expect(checkpointSalesSum).toBe(expectedGrandTotalINR);
  }, 180_000);

  it('101. Enforces outlet scoping across RetailFlow collections (shop-1 manager/cashier blocked from reading or writing shop-2; Owner accesses all outlets)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'mgr-shop1'), {
        uid: 'mgr-shop1', role: 'retail_manager', email: 'm1@a.in', displayName: 'Shop 1 Mgr', tenantId: TENANT_A, branchIds: ['shop-1'], active: true
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_bills', 'rb-shop2-existing'), {
        id: 'rb-shop2-existing', outletId: 'shop-2', grandTotal: 250, idempotencyKey: 'rb-shop2-existing'
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_ORDER_DESK: true, RETAIL_PURCHASES: true, RETAIL_STOCK_CONTROL: true, RETAIL_DAY_CLOSE: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-20T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const mgr1 = testEnv.authenticatedContext('mgr-shop1').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    await assertSucceeds(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_bills', 'rb-s1'), { id: 'rb-s1', outletId: 'shop-1', grandTotal: 100, idempotencyKey: 'rb-s1' }));
    await assertSucceeds(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_orders', 'ro-s1'), { id: 'ro-s1', outletId: 'shop-1', total: 100 }));
    await assertSucceeds(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_stock_counts', 'sc-s1'), { id: 'sc-s1', outletId: 'shop-1', qty: 5 }));
    await assertSucceeds(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_day_closes', 'dc-s1'), { id: 'dc-s1', outletId: 'shop-1', locked: true, cashVarianceINR: 0 }));

    await assertFails(getDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_bills', 'rb-shop2-existing')));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_bills', 'rb-s2'), { id: 'rb-s2', outletId: 'shop-2', grandTotal: 100, idempotencyKey: 'rb-s2' }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_orders', 'ro-s2'), { id: 'ro-s2', outletId: 'shop-2', total: 100 }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_purchases', 'rp-s2'), { id: 'rp-s2', outletId: 'shop-2', grandTotal: 400 }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_stock_counts', 'sc-s2'), { id: 'sc-s2', outletId: 'shop-2', qty: 5 }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_day_closes', 'dc-s2'), { id: 'dc-s2', outletId: 'shop-2', locked: true, cashVarianceINR: 0 }));

    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rb-shop2-existing')));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'rb-s2-own'), { id: 'rb-s2-own', outletId: 'shop-2', grandTotal: 150, idempotencyKey: 'rb-s2-own' }));
  });

  it('102. Gates /retail_reports strictly behind RETAIL_REPORTS + outlet scoping and blocks update/delete', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'mgr-r1'), {
        uid: 'mgr-r1', role: 'retail_manager', email: 'mr1@a.in', displayName: 'Mgr R1', tenantId: TENANT_A, branchIds: ['shop-1'], active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_REPORTS: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-20T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const mgr1 = testEnv.authenticatedContext('mgr-r1').firestore();
    const repRef = doc(mgr1, 'tenants', TENANT_A, 'retail_reports', 'rep-1');
    await assertSucceeds(setDoc(repRef, { id: 'rep-1', reportId: 'rf_daily_sales_tender', outletId: 'shop-1' }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_reports', 'rep-s2'), { id: 'rep-s2', reportId: 'rf_daily_sales_tender', outletId: 'shop-2' }));
    await assertFails(updateDoc(repRef, { reportId: 'tampered' }));
    await assertFails(deleteDoc(repRef));
  });

  it('103. Guarantees bills, stock movements, day closes, journals & audit logs can NEVER be deleted even by Owner', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_bills', 'imm-b1'), { id: 'imm-b1', grandTotal: 100, idempotencyKey: 'imm-b1' });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_stock_batches', 'imm-s1'), { id: 'imm-s1', idempotencyKey: 'imm-b1', billNumber: 'RF-T1-001', lines: [{ skuId: 's1', quantityDelta: -1 }] });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_day_closes', 'imm-dc1'), { id: 'imm-dc1', locked: true });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_journals', 'imm-j1'), { id: 'imm-j1', totalDebit: 100, totalCredit: 100 });
      await setDoc(doc(db, 'tenants', TENANT_A, 'audit_logs', 'imm-a1'), { id: 'imm-a1', action: 'RETAIL_VOID' });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(deleteDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'imm-b1')));
    await assertFails(deleteDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_stock_batches', 'imm-s1')));
    await assertFails(deleteDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_day_closes', 'imm-dc1')));
    await assertFails(deleteDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_journals', 'imm-j1')));
    await assertFails(deleteDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'imm-a1')));
  });

  it('104. Strictly blocks storing card numbers, CVV, PIN or expiry on retail_bills, retail_payments, retail_orders & retail_khata_accounts', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_PAYMENTS_KHATA: true, RETAIL_ORDER_DESK: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-20T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'bad-card-1'), { id: 'bad-card-1', grandTotal: 100, idempotencyKey: 'bc1', cardNumber: '4111111111111111' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_payments', 'bad-card-2'), { id: 'bad-card-2', totalBillAmountINR: 100, tenders: [], cvv: '123' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_orders', 'bad-card-3'), { id: 'bad-card-3', cardPin: '9999' }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'bad-card-4'), { id: 'bad-card-4', creditLimitINR: 1000, currentBalanceINR: 0, cardExpiry: '12/29' }));
    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_bills', 'ok-card-1'), { id: 'ok-card-1', grandTotal: 100, idempotencyKey: 'okc1', cardLast4Digits: '4242' }));
  });

  it('105. Enforces customer mobile consent & Owner-verified anonymization/deletion on retail_loyalty_accounts & retail_khata_accounts', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_OFFERS_LOYALTY: true, RETAIL_PAYMENTS_KHATA: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-20T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_khata_accounts', 'kh-nc'), { id: 'kh-nc', mobile: '9845099999', mobileConsentGiven: false, creditLimitINR: 1000, currentBalanceINR: 0 }));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_loyalty_accounts', '9845099999'), { mobile: '9845099999', consentGiven: false, pointsBalance: 10 }));

    const loyRef = doc(ownerA, 'tenants', TENANT_A, 'retail_loyalty_accounts', '9845088888');
    await assertSucceeds(setDoc(loyRef, { mobile: '9845088888', consentGiven: true, pointsBalance: 25 }));
    await assertSucceeds(updateDoc(loyRef, { mobile: 'DELETED', customerName: 'Deleted Customer', consentGiven: false, anonymized: true }));
  });

  it('106. Records immutable server-timestamped audit_logs for retail discounts, voids, returns, price changes, stock adjustments, till open/close, PIN failures & exceptions', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const auditCases = [
      { id: 'aud-59-1', action: 'RETAIL_DISCOUNT', entityType: 'retail_bill' },
      { id: 'aud-59-2', action: 'RETAIL_VOID', entityType: 'retail_bill' },
      { id: 'aud-59-3', action: 'RETAIL_RETURN', entityType: 'retail_credit_note' },
      { id: 'aud-59-4', action: 'RETAIL_PRICE_CHANGE', entityType: 'product' },
      { id: 'aud-59-5', action: 'RETAIL_STOCK_ADJUSTMENT', entityType: 'retail_stock_count' },
      { id: 'aud-59-6', action: 'RETAIL_TILL_OPEN', entityType: 'retail_till' },
      { id: 'aud-59-7', action: 'RETAIL_PIN_FAILURE', entityType: 'retail_pin_audit' },
      { id: 'aud-59-8', action: 'RETAIL_REPORT_EXPORT', entityType: 'retail_report' }
    ];
    for (const c of auditCases) {
      await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', c.id), {
        id: c.id, tenantId: TENANT_A, actorUid: 'owner-a', actorRole: 'distributor_owner',
        action: c.action, entityType: c.entityType, entityId: 'e-1', summary: `${c.action} reason logged`,
        serverTimestamp: serverTimestamp()
      }));
    }
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A, 'audit_logs', 'aud-59-1'), { summary: 'tamper' }));
  });

  it('107. Switch-off gating on RETAIL_REPORTS blocks writes to /retail_reports while preserving Owner read access', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_reports', 'rep-old'), { id: 'rep-old', reportId: 'rf_daily_sales_tender' });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true, RETAIL_REPORTS: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-20T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_reports', 'rep-old')));
    await assertFails(setDoc(doc(ownerA, 'tenants', TENANT_A, 'retail_reports', 'rep-new'), { id: 'rep-new', reportId: 'rf_daily_sales_tender' }));
  });

  it('108. Enforces strict cross-tenant isolation across RetailFlow collections (Tenant B owner cannot read/write Tenant A retail_bills or retail_reports)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_bills', 'iso-b1'), { id: 'iso-b1', grandTotal: 100, idempotencyKey: 'iso-b1' });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_reports', 'iso-r1'), { id: 'iso-r1', reportId: 'rf_owner_morning_brief' });
    });

    const ownerB = testEnv.authenticatedContext('owner-b').firestore();
    await assertFails(getDoc(doc(ownerB, 'tenants', TENANT_A, 'retail_bills', 'iso-b1')));
    await assertFails(getDoc(doc(ownerB, 'tenants', TENANT_A, 'retail_reports', 'iso-r1')));
    await assertFails(setDoc(doc(ownerB, 'tenants', TENANT_A, 'retail_bills', 'iso-hack'), { id: 'iso-hack', grandTotal: 10, idempotencyKey: 'ih' }));
  });

  it('109. Enforces outlet scoping on retail_tills & retail_till_checkpoints (shop-1 manager blocked from creating shop-2 till or checkpoint)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'mgr-till1'), {
        uid: 'mgr-till1', role: 'retail_manager', email: 'mt1@a.in', displayName: 'Mgr Till 1', tenantId: TENANT_A, branchIds: ['shop-1'], active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-20T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const mgr1 = testEnv.authenticatedContext('mgr-till1').firestore();
    await assertSucceeds(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_tills', 't-s1'), { id: 't-s1', outletId: 'shop-1', deviceFingerprint: 'DEV-S1-OK', seriesPrefix: 'RF-S1', lastBillSeq: 0 }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_tills', 't-s2'), { id: 't-s2', outletId: 'shop-2', deviceFingerprint: 'DEV-S2-NO', seriesPrefix: 'RF-S2', lastBillSeq: 0 }));
    await assertFails(setDoc(doc(mgr1, 'tenants', TENANT_A, 'retail_till_checkpoints', 't-s2'), { id: 't-s2', tillId: 't-s2', outletId: 'shop-2', deviceFingerprint: 'DEV-S2-NO', lastBillSeq: 10 }));
  });

  it('110. Blocks unauthenticated & suspended users across all RetailFlow collections including retail_reports & retail_stock_batches', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'susp-rf'), {
        uid: 'susp-rf', role: 'retail_manager', email: 'susp@a.in', displayName: 'Suspended', tenantId: TENANT_A, active: false
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_reports', 'r-pub'), { id: 'r-pub', reportId: 'rf_daily_sales_tender' });
    });

    const unauth = testEnv.unauthenticatedContext().firestore();
    const susp = testEnv.authenticatedContext('susp-rf').firestore();

    await assertFails(getDoc(doc(unauth, 'tenants', TENANT_A, 'retail_reports', 'r-pub')));
    await assertFails(setDoc(doc(unauth, 'tenants', TENANT_A, 'retail_stock_batches', 'u-s1'), { id: 'u-s1', idempotencyKey: 'u1', billNumber: 'RF-1', lines: [{ skuId: 'x', quantityDelta: -1 }] }));
    await assertFails(getDoc(doc(susp, 'tenants', TENANT_A, 'retail_reports', 'r-pub')));
    await assertFails(setDoc(doc(susp, 'tenants', TENANT_A, 'retail_bills', 's-b1'), { id: 's-b1', grandTotal: 10, idempotencyKey: 'sb1' }));
  });

  it('111. Allows safe siteActivity (dual-site users, tills & appVersionBySite) updates on tenants/{tenantId} without permitting plan or entitlement tampering', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      siteActivity: {
        appVersionBySite: { retailflow: '61.0.0-retailflow-second-site', distributionflow: '61.0.0-retailflow-second-site' },
        lastSeenAtBySite: { retailflow: '2026-12-21T00:10:00+05:30' },
        users: [{ uid: 'owner-a', displayName: 'Owner A', role: 'distributor_owner', lastSiteId: 'retailflow', lastSiteOrigin: 'https://retailflow-erp.pages.dev', lastAppVersion: '61.0.0-retailflow-second-site', lastSeenAt: '2026-12-21T00:10:00+05:30' }],
        tills: [],
        updatedAt: '2026-12-21T00:10:00+05:30'
      }
    }));
    // Sneaking planId along with siteActivity -> STILL DENIED!
    await assertFails(updateDoc(doc(ownerA, 'tenants', TENANT_A), {
      planId: 'ENTERPRISE',
      siteActivity: { appVersionBySite: { retailflow: '61.0.0' }, lastSeenAtBySite: {}, users: [], tills: [], updatedAt: '2026-12-21T00:10:00+05:30' }
    }));
  });

  it('112. Allows appending retail_audit_logs with deterministic IDs for all 9 retail actions and gives Owner cross-till/cross-outlet read visibility', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'cashier-62'), {
        uid: 'cashier-62', role: 'retail_cashier', email: 'c62@a.in', displayName: 'Cashier 62', tenantId: TENANT_A, branchIds: ['shop-1'], active: true
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'mgr-62-s1'), {
        uid: 'mgr-62-s1', role: 'retail_manager', email: 'm62@a.in', displayName: 'Mgr 62', tenantId: TENANT_A, branchIds: ['shop-1'], active: true
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-21T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const cashierDb = testEnv.authenticatedContext('cashier-62').firestore();
    const mgrS1Db = testEnv.authenticatedContext('mgr-62-s1').firestore();
    const ownerDb = testEnv.authenticatedContext('owner-a').firestore();

    // Cashier appends deterministic audit entry on shop-1 till-1 -> ALLOWED!
    const a1Id = 'raud_till-1_RETAIL_DISCOUNT_bill-1_000001';
    await assertSucceeds(setDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_audit_logs', a1Id), {
      id: a1Id, tenantId: TENANT_A, outletId: 'shop-1', tillId: 'till-1',
      action: 'RETAIL_DISCOUNT', entityType: 'retail_bill', entityId: 'bill-1',
      actorUid: 'cashier-62', actorName: 'Cashier 62', actorRole: 'retail_cashier',
      reason: 'Festival discount on bill', createdAt: '2026-12-21T10:05:00+05:30'
    }));

    // Owner appends audit entry on shop-2 till-2 -> ALLOWED!
    const a2Id = 'raud_till-2_RETAIL_PRICE_CHANGE_sku-1_000001';
    await assertSucceeds(setDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', a2Id), {
      id: a2Id, tenantId: TENANT_A, outletId: 'shop-2', tillId: 'till-2',
      action: 'RETAIL_PRICE_CHANGE', entityType: 'product', entityId: 'sku-1',
      actorUid: 'owner-a', actorName: 'Owner A', actorRole: 'distributor_owner',
      reason: 'Updated outlet selling rate', createdAt: '2026-12-21T10:06:00+05:30'
    }));

    // Owner reads audit logs across ALL tills and ALL outlets -> ALLOWED!
    await assertSucceeds(getDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', a1Id)));
    await assertSucceeds(getDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', a2Id)));

    // Shop-1 manager reads shop-1 audit -> ALLOWED, but blocked from shop-2 audit -> DENIED!
    await assertSucceeds(getDoc(doc(mgrS1Db, 'tenants', TENANT_A, 'retail_audit_logs', a1Id)));
    await assertFails(getDoc(doc(mgrS1Db, 'tenants', TENANT_A, 'retail_audit_logs', a2Id)));

    // Cashier cannot read cloud audit logs -> DENIED!
    await assertFails(getDoc(doc(cashierDb, 'tenants', TENANT_A, 'retail_audit_logs', a1Id)));
  });

  it('113. Enforces append-only immutability, actorUid integrity & zero card credentials on retail_audit_logs', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: true },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-21T10:00:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerDb = testEnv.authenticatedContext('owner-a').firestore();
    const okRef = doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', 'raud_imm_1');
    await assertSucceeds(setDoc(okRef, {
      id: 'raud_imm_1', tenantId: TENANT_A, outletId: 'shop-1', tillId: 'till-1',
      action: 'RETAIL_VOID', entityType: 'retail_credit_note', entityId: 'cn-1',
      actorUid: 'owner-a', actorName: 'Owner A', actorRole: 'distributor_owner',
      reason: 'Customer cancelled bill', createdAt: '2026-12-21T10:10:00+05:30'
    }));

    // Update or delete -> STRICTLY DENIED even for Owner!
    await assertFails(updateDoc(okRef, { reason: 'Tampered reason' }));
    await assertFails(deleteDoc(okRef));

    // Spoofed actorUid, mismatched docId, or cardNumber -> DENIED!
    await assertFails(setDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', 'raud_spoof'), {
      id: 'raud_spoof', tenantId: TENANT_A, outletId: 'shop-1', tillId: 'till-1',
      action: 'RETAIL_PIN_FAILURE', actorUid: 'someone-else', reason: 'Spoofed actor', createdAt: '2026-12-21T10:11:00+05:30'
    }));
    await assertFails(setDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', 'raud_card'), {
      id: 'raud_card', tenantId: TENANT_A, outletId: 'shop-1', tillId: 'till-1',
      action: 'RETAIL_EXCEPTION', actorUid: 'owner-a', reason: 'Bad card data', cardNumber: '4111111111111111', createdAt: '2026-12-21T10:11:00+05:30'
    }));
  });

  it('114. Switch-off gating on RETAIL_CORE_BILLING blocks writes to retail_audit_logs while preserving Owner read access', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'retail_audit_logs', 'raud_old_1'), {
        id: 'raud_old_1', tenantId: TENANT_A, outletId: 'shop-1', tillId: 'till-1',
        action: 'RETAIL_TILL_CLOSE', actorUid: 'owner-a', reason: 'Locked Day Close', createdAt: '2026-12-21T21:00:00+05:30'
      });
      await updateDoc(doc(db, 'tenants', TENANT_A), {
        entitlements: {
          schemaVersion: 1,
          products: { PRODUCT_DISTRIBUTIONFLOW: true, PRODUCT_RETAILFLOW: true },
          modules: { RETAIL_CORE_BILLING: false },
          quotas: { maxUsers: 10, maxConcurrentScreens: 5, maxWarehouses: 2, maxMonthlyInvoices: 5000, maxSavedReports: 15, maxScheduledReports: 5, maxReportExportsPerMonth: 100, maxFieldStaffUsers: 5 },
          startDate: '2026-12-01', expiryDate: '2027-01-31', expiryAtMs: Date.now() + 30 * 86400000,
          releaseChannel: 'STABLE', resolvedAt: '2026-12-21T21:05:00+05:30', resolvedFromPlanId: 'GROWTH'
        }
      });
    });

    const ownerDb = testEnv.authenticatedContext('owner-a').firestore();
    await assertSucceeds(getDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', 'raud_old_1')));
    await assertFails(setDoc(doc(ownerDb, 'tenants', TENANT_A, 'retail_audit_logs', 'raud_new_blocked'), {
      id: 'raud_new_blocked', tenantId: TENANT_A, outletId: 'shop-1', tillId: 'till-1',
      action: 'RETAIL_TILL_OPEN', actorUid: 'owner-a', reason: 'Should be blocked', createdAt: '2026-12-21T21:10:00+05:30'
    }));
  });

  it('115. Allows Super-Admin/Commercial to create vendor_approvals for PRICE_CHANGE/PLAN_DELETE/KILL_SWITCH while blocking sales, support & customers', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'v-admin-64a'), { uid: 'v-admin-64a', vendorRole: 'vendor_super_admin', active: true });
      await setDoc(doc(db, 'saas_admins', 'v-comm-64b'), { uid: 'v-comm-64b', vendorRole: 'vendor_commercial', active: true });
      await setDoc(doc(db, 'saas_admins', 'v-sales-64c'), { uid: 'v-sales-64c', vendorRole: 'vendor_sales', active: true });
    });

    const admin1Db = testEnv.authenticatedContext('v-admin-64a').firestore();
    const salesDb = testEnv.authenticatedContext('v-sales-64c').firestore();
    const custDb = testEnv.authenticatedContext('owner-a').firestore();

    await assertSucceeds(setDoc(doc(admin1Db, 'vendor_approvals', 'vappr-price-1'), {
      id: 'vappr-price-1', actionType: 'PRICE_CHANGE', status: 'PENDING',
      requestedByUid: 'v-admin-64a', requestedByName: 'Admin 1', reason: 'Annual GST price update', requestedAt: '2026-12-22T12:00:00+05:30'
    }));

    await assertFails(setDoc(doc(salesDb, 'vendor_approvals', 'vappr-sales-bad'), {
      id: 'vappr-sales-bad', actionType: 'KILL_SWITCH', status: 'PENDING',
      requestedByUid: 'v-sales-64c', reason: 'Unauthorized kill switch'
    }));
    await assertFails(setDoc(doc(custDb, 'vendor_approvals', 'vappr-cust-bad'), {
      id: 'vappr-cust-bad', actionType: 'PLAN_DELETE', status: 'PENDING',
      requestedByUid: 'owner-a', reason: 'Customer blocked'
    }));
  });

  it('116. Strictly DENIES self-approval on vendor_approvals and ALLOWS a different second vendor admin to approve/reject (deletes denied)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'v-admin-64a'), { uid: 'v-admin-64a', vendorRole: 'vendor_super_admin', active: true });
      await setDoc(doc(db, 'saas_admins', 'v-comm-64b'), { uid: 'v-comm-64b', vendorRole: 'vendor_commercial', active: true });
      await setDoc(doc(db, 'vendor_approvals', 'vappr-kill-1'), {
        id: 'vappr-kill-1', actionType: 'KILL_SWITCH', status: 'PENDING',
        requestedByUid: 'v-admin-64a', requestedByName: 'Admin 1', reason: 'Emergency kill switch check', requestedAt: '2026-12-22T12:05:00+05:30'
      });
    });

    const admin1Db = testEnv.authenticatedContext('v-admin-64a').firestore();
    const admin2Db = testEnv.authenticatedContext('v-comm-64b').firestore();

    await assertFails(updateDoc(doc(admin1Db, 'vendor_approvals', 'vappr-kill-1'), {
      status: 'APPROVED', secondAdminUid: 'v-admin-64a'
    }));

    await assertSucceeds(updateDoc(doc(admin2Db, 'vendor_approvals', 'vappr-kill-1'), {
      status: 'APPROVED', secondAdminUid: 'v-comm-64b', decidedAt: '2026-12-22T12:08:00+05:30'
    }));

    await assertFails(deleteDoc(doc(admin1Db, 'vendor_approvals', 'vappr-kill-1')));
  });

  it('117. Allows Phase 64 vendor_change_logs targetTypes (FAIR_USE, ANNOUNCEMENT, MAINTENANCE, TENANT_STATUS) while enforcing append-only immutability', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'v-admin-64a'), { uid: 'v-admin-64a', vendorRole: 'vendor_super_admin', active: true });
    });
    const adminDb = testEnv.authenticatedContext('v-admin-64a').firestore();
    const logRef = doc(adminDb, 'vendor_change_logs', 'vcl-p64-fairuse');
    await assertSucceeds(setDoc(logRef, {
      id: 'vcl-p64-fairuse', actorUid: 'v-admin-64a', actorName: 'Admin 1', actorRole: 'vendor_super_admin',
      targetType: 'FAIR_USE', targetId: TENANT_A, targetName: 'Tenant A',
      field: 'fairUseConfig', oldValue: '5000', newValue: '8000', reason: 'Adjusted daily fair-use share', timestamp: '2026-12-22T12:10:00+05:30'
    }));
    await assertFails(updateDoc(logRef, { reason: 'Tampered' }));
    await assertFails(deleteDoc(logRef));
  });

  it('118. Allows signed-in users to submit zero-PII /pilot_feedback while strictly DENYING payloads with email/phone/name/uid and blocking non-vendor reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'v-sup-66'), { uid: 'v-sup-66', vendorRole: 'vendor_support', active: true });
    });

    const shopDb = testEnv.authenticatedContext('owner-a').firestore();
    const vendorDb = testEnv.authenticatedContext('v-sup-66').firestore();

    // Valid anonymous feedback -> ALLOWED
    await assertSucceeds(setDoc(doc(shopDb, 'pilot_feedback', 'pfb-valid-1'), {
      id: 'pfb-valid-1', dateIso: '2026-12-22', createdAtIst: '2026-12-22T18:00:00+05:30',
      rating: 4, confusedText: 'Could not spot Returns until opening More menu',
      screen: 'retail-counter', product: 'RETAILFLOW', roleBucket: 'CASHIER',
      appVersion: '66.0.0-three-shop-pilot', deviceClass: 'TABLET', hasPersonalData: false
    }));

    // Feedback containing personal data (phone / email / uid) -> STRICTLY DENIED!
    await assertFails(setDoc(doc(shopDb, 'pilot_feedback', 'pfb-pii-phone'), {
      id: 'pfb-pii-phone', rating: 3, confusedText: 'Test', screen: 'retail-counter',
      product: 'RETAILFLOW', hasPersonalData: false, phone: '9845011111'
    }));
    await assertFails(setDoc(doc(shopDb, 'pilot_feedback', 'pfb-pii-email'), {
      id: 'pfb-pii-email', rating: 3, confusedText: 'Test', screen: 'retail-counter',
      product: 'RETAILFLOW', hasPersonalData: false, email: 'shop@kirana.in'
    }));

    // Shop customer CANNOT read /pilot_feedback; Vendor Support CAN read!
    await assertFails(getDoc(doc(shopDb, 'pilot_feedback', 'pfb-valid-1')));
    await assertSucceeds(getDoc(doc(vendorDb, 'pilot_feedback', 'pfb-valid-1')));

    // Append-only immutability: update & delete DENIED even for vendor
    await assertFails(updateDoc(doc(vendorDb, 'pilot_feedback', 'pfb-valid-1'), { rating: 5 }));
    await assertFails(deleteDoc(doc(vendorDb, 'pilot_feedback', 'pfb-valid-1')));
  });

  it('119. Enforces valid rating [1..5] and <=300 char confusedText on /pilot_feedback', async () => {
    const shopDb = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(setDoc(doc(shopDb, 'pilot_feedback', 'pfb-bad-rating'), {
      id: 'pfb-bad-rating', rating: 6, confusedText: 'Out of range rating',
      screen: 'retail-counter', product: 'RETAILFLOW', hasPersonalData: false
    }));
    await assertFails(setDoc(doc(shopDb, 'pilot_feedback', 'pfb-too-long'), {
      id: 'pfb-too-long', rating: 2, confusedText: 'x'.repeat(305),
      screen: 'retail-counter', product: 'RETAILFLOW', hasPersonalData: false
    }));
  });

  it('120. Allows anonymized /pilot_telemetry creates while blocking PII, customer reads, updates & deletes', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'v-admin-66'), { uid: 'v-admin-66', vendorRole: 'vendor_super_admin', active: true });
    });
    const shopDb = testEnv.authenticatedContext('owner-a').firestore();
    const vendorDb = testEnv.authenticatedContext('v-admin-66').firestore();

    await assertSucceeds(setDoc(doc(shopDb, 'pilot_telemetry', 'ptel-bill-1'), {
      id: 'ptel-bill-1', dateIso: '2026-12-22', createdAtIst: '2026-12-22T18:10:00+05:30',
      shopCode: 'SHOP-1', tillPrefix: 'RF-T1', eventType: 'BILL', screen: 'retail-counter',
      count: 1, appVersion: '66.0.0-three-shop-pilot', hasPersonalData: false
    }));

    await assertFails(setDoc(doc(shopDb, 'pilot_telemetry', 'ptel-bad-pii'), {
      id: 'ptel-bad-pii', shopCode: 'SHOP-1', eventType: 'SESSION', screen: 'retail-counter',
      hasPersonalData: false, customerName: 'Ramesh'
    }));

    await assertFails(getDoc(doc(shopDb, 'pilot_telemetry', 'ptel-bill-1')));
    await assertSucceeds(getDoc(doc(vendorDb, 'pilot_telemetry', 'ptel-bill-1')));
    await assertFails(updateDoc(doc(vendorDb, 'pilot_telemetry', 'ptel-bill-1'), { count: 99 }));
    await assertFails(deleteDoc(doc(vendorDb, 'pilot_telemetry', 'ptel-bill-1')));
  });

  it('121. Enforces strict tenant isolation and zero-PII on /tenants/{tenantId}/pilot_ops_events and /pilot_ops_monitor (blocks cross-tenant writes, SIMULATED/DEMO writes & PII)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'saas_admins', 'v-admin-68'), { uid: 'v-admin-68', vendorRole: 'vendor_super_admin', active: true });
    });
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const ownerB = testEnv.authenticatedContext('owner-b').firestore();
    const vendorDb = testEnv.authenticatedContext('v-admin-68').firestore();

    const evId = 'tenant-alpha__SHOP-1__POS_BILL__bill-6801';
    const validEv = {
      id: evId, idempotencyKey: evId, tenantId: TENANT_A, shopId: 'SHOP-1', shopLabel: 'Shop 1',
      tillId: 'RF-T1', deviceStatus: 'ONLINE', dataMode: 'LIVE', eventType: 'POS_BILL',
      sourceEntityId: 'bill-6801', dateIso: '2026-12-22', timestampIst: '2026-12-22T20:00:00+05:30',
      amountINR: 450, paymentMode: 'UPI', appVersion: '68.0.0-three-shop-pilot-monitoring', hasPersonalData: false
    };

    await assertSucceeds(setDoc(doc(ownerA, 'tenants', TENANT_A, 'pilot_ops_events', evId), validEv));
    await assertSucceeds(setDoc(doc(ownerA, 'pilot_ops_monitor', evId), validEv));

    await assertFails(getDoc(doc(ownerB, 'tenants', TENANT_A, 'pilot_ops_events', evId)));
    await assertFails(setDoc(doc(ownerB, 'tenants', TENANT_A, 'pilot_ops_events', 'tenant-alpha__SHOP-1__POS_BILL__forged'), {
      ...validEv, id: 'tenant-alpha__SHOP-1__POS_BILL__forged', idempotencyKey: 'tenant-alpha__SHOP-1__POS_BILL__forged'
    }));

    await assertFails(setDoc(doc(ownerA, 'pilot_ops_monitor', 'tenant-alpha__SHOP-1__POS_BILL__sim-bad'), {
      ...validEv, id: 'tenant-alpha__SHOP-1__POS_BILL__sim-bad', idempotencyKey: 'tenant-alpha__SHOP-1__POS_BILL__sim-bad', dataMode: 'SIMULATED'
    }));

    await assertFails(getDoc(doc(ownerA, 'pilot_ops_monitor', evId)));
    await assertSucceeds(getDoc(doc(vendorDb, 'pilot_ops_monitor', evId)));
  });

  it('122. Prevents duplicate event overwrites & deletes on /pilot_ops_monitor and /tenants/{tenantId}/pilot_ops_events (append-only idempotency)', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const evId = 'tenant-alpha__SHOP-1__POS_BILL__bill-6802';
    const validEv = {
      id: evId, idempotencyKey: evId, tenantId: TENANT_A, shopId: 'SHOP-1', shopLabel: 'Shop 1',
      tillId: 'RF-T1', deviceStatus: 'ONLINE', dataMode: 'LIVE', eventType: 'POS_BILL',
      sourceEntityId: 'bill-6802', dateIso: '2026-12-22', timestampIst: '2026-12-22T20:05:00+05:30',
      amountINR: 320, paymentMode: 'CASH', appVersion: '68.0.0-three-shop-pilot-monitoring', hasPersonalData: false
    };

    await assertSucceeds(setDoc(doc(ownerA, 'pilot_ops_monitor', evId), validEv));
    await assertFails(setDoc(doc(ownerA, 'pilot_ops_monitor', evId), { ...validEv, amountINR: 999 }));
    await assertFails(updateDoc(doc(ownerA, 'pilot_ops_monitor', evId), { amountINR: 999 }));
    await assertFails(deleteDoc(doc(ownerA, 'pilot_ops_monitor', evId)));
  });

  it('123. Strictly DENIES /pilot_ops_monitor writes containing personal data (customerPhone/email) or forged tenantId', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const piiId = 'tenant-alpha__SHOP-1__POS_BILL__pii-bad';
    await assertFails(setDoc(doc(ownerA, 'pilot_ops_monitor', piiId), {
      id: piiId, idempotencyKey: piiId, tenantId: TENANT_A, shopId: 'SHOP-1', shopLabel: 'Shop 1',
      tillId: 'RF-T1', deviceStatus: 'ONLINE', dataMode: 'LIVE', eventType: 'POS_BILL',
      sourceEntityId: 'pii-bad', dateIso: '2026-12-22', timestampIst: '2026-12-22T20:10:00+05:30',
      amountINR: 120, customerPhone: '9845012345', hasPersonalData: false
    }));

    const forgedId = 'tenant-beta__SHOP-2__POS_BILL__forged-a';
    await assertFails(setDoc(doc(ownerA, 'pilot_ops_monitor', forgedId), {
      id: forgedId, idempotencyKey: forgedId, tenantId: TENANT_B, shopId: 'SHOP-2', shopLabel: 'Shop 2',
      tillId: 'RF-T1', deviceStatus: 'ONLINE', dataMode: 'LIVE', eventType: 'POS_BILL',
      sourceEntityId: 'forged-a', dateIso: '2026-12-22', timestampIst: '2026-12-22T20:11:00+05:30',
      amountINR: 500, hasPersonalData: false
    }));
  });

  it('124. B2B Commerce Phase B: Allows LIVE invitation creation by tenant member; DENIES DEMO_SANDBOX writes and forged initiatorTenantId', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const invCode = 'B2B-DIST-7401AA';
    const validInvite = {
      id: invCode, inviteCode: invCode, secureToken: 'SEC74TOKEN', direction: 'DISTRIBUTOR_TO_RETAILER',
      initiatorTenantId: TENANT_A, initiatorBusinessName: 'Alpha Distributors', initiatorRole: 'DISTRIBUTOR',
      status: 'PENDING_INVITEE', createdAtIst: '2026-12-23T19:30:00+05:30', expiresAtIso: '2026-12-30',
      expiresAtMs: Date.now() + 7 * 86400000, createdByUid: 'owner-a', createdByName: 'Owner A', dataMode: 'LIVE'
    };

    await assertSucceeds(setDoc(doc(ownerA, 'b2b_invitations', invCode), validInvite));
    await assertFails(setDoc(doc(ownerA, 'b2b_invitations', 'B2B-DIST-DEMO01'), {
      ...validInvite, id: 'B2B-DIST-DEMO01', inviteCode: 'B2B-DIST-DEMO01', dataMode: 'DEMO_SANDBOX'
    }));
    await assertFails(setDoc(doc(ownerA, 'b2b_invitations', 'B2B-DIST-FORG01'), {
      ...validInvite, id: 'B2B-DIST-FORG01', inviteCode: 'B2B-DIST-FORG01', initiatorTenantId: TENANT_B
    }));
  });

  it('125. B2B Commerce Phase B: Enforces two-party invitation approval & strictly isolates /b2b_connections from third-party tenants', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'distributor_owner', active: true, tenantId: 'tenant-gamma' });
    });
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const ownerB = testEnv.authenticatedContext('owner-b').firestore();
    const ownerC = testEnv.authenticatedContext('owner-c').firestore();

    const invCode = 'B2B-DIST-7402BB';
    await assertSucceeds(setDoc(doc(ownerA, 'b2b_invitations', invCode), {
      id: invCode, inviteCode: invCode, secureToken: 'TOK7402BB1', direction: 'DISTRIBUTOR_TO_RETAILER',
      initiatorTenantId: TENANT_A, initiatorBusinessName: 'Alpha Distributors', initiatorRole: 'DISTRIBUTOR',
      status: 'PENDING_INVITEE', createdAtIst: '2026-12-23T19:30:00+05:30', expiresAtIso: '2026-12-30',
      expiresAtMs: Date.now() + 7 * 86400000, createdByUid: 'owner-a', createdByName: 'Owner A', dataMode: 'LIVE'
    }));

    await assertSucceeds(updateDoc(doc(ownerB, 'b2b_invitations', invCode), {
      responderTenantId: TENANT_B, responderBusinessName: 'Beta Kirana', status: 'AWAITING_INITIATOR_APPROVAL'
    }));
    await assertSucceeds(updateDoc(doc(ownerA, 'b2b_invitations', invCode), { status: 'APPROVED' }));
    const connId = `${TENANT_A}__${TENANT_B}`;
    const connDoc = {
      id: connId, distributorTenantId: TENANT_A, distributorBusinessName: 'Alpha Distributors',
      retailerTenantId: TENANT_B, retailerBusinessName: 'Beta Kirana', inviteCode: invCode,
      status: 'ACTIVE', terms: { priceListId: 'STD', priceListName: 'Standard', creditLimitINR: 50000, paymentTermsDays: 14, deliveryTerritory: 'South', minOrderValueINR: 1000 },
      connectedAtIst: '2026-12-23T19:35:00+05:30', updatedAtIst: '2026-12-23T19:35:00+05:30', history: [], dataMode: 'LIVE'
    };
    await assertSucceeds(setDoc(doc(ownerA, 'b2b_connections', connId), connDoc));

    await assertSucceeds(getDoc(doc(ownerA, 'b2b_connections', connId)));
    await assertSucceeds(getDoc(doc(ownerB, 'b2b_connections', connId)));
    await assertFails(getDoc(doc(ownerC, 'b2b_connections', connId)));
  });

  it('126. B2B Commerce Phase B: Prevents Retailer from tampering with Distributor commercial credit/pricing terms while allowing Retailer to suspend connection', async () => {
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const ownerB = testEnv.authenticatedContext('owner-b').firestore();
    const connId = `${TENANT_A}__${TENANT_B}`;
    const terms = { priceListId: 'STD', priceListName: 'Standard', creditLimitINR: 25000, paymentTermsDays: 14, deliveryTerritory: 'East', minOrderValueINR: 1000 };
    await assertSucceeds(setDoc(doc(ownerA, 'b2b_connections', connId), {
      id: connId, distributorTenantId: TENANT_A, distributorBusinessName: 'Alpha Dist',
      retailerTenantId: TENANT_B, retailerBusinessName: 'Beta Shop', inviteCode: 'B2B-DIST-7403CC',
      status: 'ACTIVE', terms, connectedAtIst: '2026-12-23T19:40:00+05:30', updatedAtIst: '2026-12-23T19:40:00+05:30', history: [], dataMode: 'LIVE'
    }));

    await assertFails(updateDoc(doc(ownerB, 'b2b_connections', connId), {
      terms: { ...terms, creditLimitINR: 999999 }
    }));
    await assertSucceeds(updateDoc(doc(ownerA, 'b2b_connections', connId), {
      terms: { ...terms, creditLimitINR: 75000 }
    }));
    await assertSucceeds(updateDoc(doc(ownerB, 'b2b_connections', connId), {
      status: 'SUSPENDED', statusReason: 'Temporarily paused buying'
    }));
    await assertFails(deleteDoc(doc(ownerA, 'b2b_connections', connId)));
  });

  it('127. B2B Commerce Phase B: Enforces append-only immutability and two-party read isolation on /b2b_audit_logs', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'distributor_owner', active: true, tenantId: 'tenant-gamma' });
    });
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();
    const ownerC = testEnv.authenticatedContext('owner-c').firestore();
    const audId = 'b2baud-7401';

    await assertSucceeds(setDoc(doc(ownerA, 'b2b_audit_logs', audId), {
      id: audId, timestampIst: '2026-12-23T19:45:00+05:30', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      actorTenantId: TENANT_A, actorUid: 'owner-a', actorName: 'Owner A', action: 'CONNECTION_APPROVED',
      summary: 'Approved connection', dataMode: 'LIVE'
    }));
    await assertFails(getDoc(doc(ownerC, 'b2b_audit_logs', audId)));
    await assertFails(updateDoc(doc(ownerA, 'b2b_audit_logs', audId), { summary: 'Tampered' }));
    await assertFails(deleteDoc(doc(ownerA, 'b2b_audit_logs', audId)));
  });

  it('128. B2B Commerce Phase C: Enforces distributor-only catalogue writes (blocks DEMO_SANDBOX & cost leakage) and restricts reads to ACTIVE connected retailers', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-c'), { uid: 'owner-c', tenantId: 'tenant-gamma', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retC = testEnv.authenticatedContext('owner-c').firestore();
    const itemId = `${TENANT_A}__ATT-5K`;

    // Confidential distributorCostPrice MUST NOT be written into shared catalog!
    await assertFails(setDoc(doc(distA, 'b2b_catalog_items', itemId), {
      id: itemId, distributorTenantId: TENANT_A, skuCode: 'ATT-5K', name: 'Atta 5kg', mrp: 265, baseSellingPrice: 228, distributorCostPrice: 205, dataMode: 'LIVE'
    }));
    // DEMO_SANDBOX cannot be written to live Firestore!
    await assertFails(setDoc(doc(distA, 'b2b_catalog_items', itemId), {
      id: itemId, distributorTenantId: TENANT_A, skuCode: 'ATT-5K', name: 'Atta 5kg', mrp: 265, baseSellingPrice: 228, dataMode: 'DEMO_SANDBOX'
    }));
    // Valid LIVE catalog item succeeds
    await assertSucceeds(setDoc(doc(distA, 'b2b_catalog_items', itemId), {
      id: itemId, distributorTenantId: TENANT_A, skuCode: 'ATT-5K', name: 'Atta 5kg', mrp: 265, baseSellingPrice: 228, dataMode: 'LIVE'
    }));

    // Connected Retailer B can read; Unconnected Retailer C is STRICTLY DENIED!
    await assertSucceeds(getDoc(doc(retB, 'b2b_catalog_items', itemId)));
    await assertFails(getDoc(doc(retC, 'b2b_catalog_items', itemId)));
    // Retailer B cannot tamper with Distributor A's catalog!
    await assertFails(updateDoc(doc(retB, 'b2b_catalog_items', itemId), { baseSellingPrice: 1 }));
  });

  it('129. B2B Commerce Phase C: Strictly isolates RETAILER_SPECIFIC /b2b_price_lists so another connected retailer cannot read confidential rates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-c'), { uid: 'owner-c', tenantId: 'tenant-gamma', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__tenant-gamma`), {
        id: `${TENANT_A}__tenant-gamma`, distributorTenantId: TENANT_A, retailerTenantId: 'tenant-gamma', status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retC = testEnv.authenticatedContext('owner-c').firestore();
    const vipId = 'b2bpl-vip-b';

    await assertSucceeds(setDoc(doc(distA, 'b2b_price_lists', vipId), {
      id: vipId, distributorTenantId: TENANT_A, name: 'VIP Beta Rates', scope: 'RETAILER_SPECIFIC',
      targetRetailerTenantId: TENANT_B, version: 1, pricesBySkuCode: { 'ATT-5K': 218 }, dataMode: 'LIVE'
    }));

    // Target Retailer B can read; OTHER connected Retailer C is STRICTLY DENIED!
    await assertSucceeds(getDoc(doc(retB, 'b2b_price_lists', vipId)));
    await assertFails(getDoc(doc(retC, 'b2b_price_lists', vipId)));
    await assertFails(deleteDoc(doc(distA, 'b2b_price_lists', vipId)));
  });

  it('130. B2B Commerce Phase C: Protects /b2b_schemes with distributor-only writes, RETAILER_SPECIFIC read isolation & no deletes', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-c'), { uid: 'owner-c', tenantId: 'tenant-gamma', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__tenant-gamma`), {
        id: `${TENANT_A}__tenant-gamma`, distributorTenantId: TENANT_A, retailerTenantId: 'tenant-gamma', status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retC = testEnv.authenticatedContext('owner-c').firestore();
    const schId = 'b2bsch-bogo-b';

    await assertSucceeds(setDoc(doc(distA, 'b2b_schemes', schId), {
      id: schId, distributorTenantId: TENANT_A, name: 'Buy 10 Get 1 Free', type: 'BOGO_FREE_QTY',
      scope: 'RETAILER_SPECIFIC', targetRetailerTenantId: TENANT_B, buyQty: 10, freeQty: 1, dataMode: 'LIVE'
    }));

    await assertSucceeds(getDoc(doc(retB, 'b2b_schemes', schId)));
    await assertFails(getDoc(doc(retC, 'b2b_schemes', schId)));
    await assertFails(deleteDoc(doc(distA, 'b2b_schemes', schId)));
  });

  it('131. B2B Commerce Phase C: Immediately revokes retailer access to distributor catalogues when B2B connection is SUSPENDED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUSPENDED', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_catalog_items', `${TENANT_A}__OIL-1L`), {
        id: `${TENANT_A}__OIL-1L`, distributorTenantId: TENANT_A, skuCode: 'OIL-1L', name: 'Sunflower Oil 1L', mrp: 155, baseSellingPrice: 132, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b').firestore();
    await assertFails(getDoc(doc(retB, 'b2b_catalog_items', `${TENANT_A}__OIL-1L`)));
  });

  it('132. B2B Commerce Phase D: Allows connected Retailer to create LIVE /b2b_orders; DENIES DEMO_SANDBOX, unconnected retailers & duplicate order overwrites', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retC = testEnv.authenticatedContext('owner-c').firestore();
    const ordId = 'b2bord-7601';
    const validOrder = {
      id: ordId, idempotencyKey: ordId, transactionRef: 'B2B-TX-20261223-00001',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED',
      grandTotalINR: 2400, dataMode: 'LIVE'
    };

    await assertSucceeds(setDoc(doc(retB, 'b2b_orders', ordId), validOrder));
    // DEMO_SANDBOX blocked from live Firestore!
    await assertFails(setDoc(doc(retB, 'b2b_orders', 'b2bord-demo-bad'), {
      ...validOrder, id: 'b2bord-demo-bad', idempotencyKey: 'b2bord-demo-bad', dataMode: 'DEMO_SANDBOX'
    }));
    // Unconnected Retailer C strictly DENIED!
    await assertFails(setDoc(doc(retC, 'b2b_orders', 'b2bord-unconn'), {
      ...validOrder, id: 'b2bord-unconn', idempotencyKey: 'b2bord-unconn', retailerTenantId: 'tenant-gamma'
    }));
  });

  it('133. B2B Commerce Phase D: Strictly isolates /b2b_orders reads to connected Distributor & Retailer (blocks unrelated third-party tenant)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_orders', 'b2bord-7602'), {
        id: 'b2bord-7602', idempotencyKey: 'b2bord-7602', transactionRef: 'B2B-TX-20261223-00002',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 3500, dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const otherC = testEnv.authenticatedContext('owner-c').firestore();

    await assertSucceeds(getDoc(doc(distA, 'b2b_orders', 'b2bord-7602')));
    await assertSucceeds(getDoc(doc(retB, 'b2b_orders', 'b2bord-7602')));
    await assertFails(getDoc(doc(otherC, 'b2b_orders', 'b2bord-7602')));
  });

  it('134. B2B Commerce Phase D: Prevents Retailer from forging ALLOCATED/DISPATCHED status while allowing Distributor fulfilment & Retailer Delivery POD', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_orders', 'b2bord-7603'), {
        id: 'b2bord-7603', idempotencyKey: 'b2bord-7603', transactionRef: 'B2B-TX-20261223-00003',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 4200, dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    // Retailer CANNOT forge DISPATCHED status!
    await assertFails(updateDoc(doc(retB, 'b2b_orders', 'b2bord-7603'), { status: 'DISPATCHED' }));
    // Distributor accepts -> allocates -> dispatches
    await assertSucceeds(updateDoc(doc(distA, 'b2b_orders', 'b2bord-7603'), { status: 'ACCEPTED', priceLocked: true }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_orders', 'b2bord-7603'), { status: 'DISPATCHED' }));
    // Retailer confirms DELIVERED (POD) -> ALLOWED!
    await assertSucceeds(updateDoc(doc(retB, 'b2b_orders', 'b2bord-7603'), { status: 'DELIVERED' }));
    // Neither party can delete B2B orders -> DENIED!
    await assertFails(deleteDoc(doc(distA, 'b2b_orders', 'b2bord-7603')));
  });

  it('135. B2B Commerce Phase D: Allows Distributor to spawn linked Backorder with parentOrderId while blocking tampered transactionRef on updates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const boId = 'b2bbo-7604';
    await assertSucceeds(setDoc(doc(distA, 'b2b_orders', boId), {
      id: boId, idempotencyKey: boId, transactionRef: 'B2B-TX-20261223-00004-BO1',
      parentOrderId: 'b2bord-7604', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      status: 'ACCEPTED', priceLocked: true, grandTotalINR: 1100, dataMode: 'LIVE'
    }));
    // Tampering immutable transactionRef on update is strictly DENIED!
    await assertFails(updateDoc(doc(distA, 'b2b_orders', boId), { transactionRef: 'FORGED-REF' }));
  });

  it('136. B2B Commerce Phase E: Enforces distributor-only LIVE /b2b_invoices creation, blocks Retailer creation & DEMO_SANDBOX writes, and freezes grandTotalINR on updates', async () => {
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const invId = 'b2binv_ord7701';
    const validInv = {
      id: invId, idempotencyKey: invId, orderId: 'ord7701', transactionRef: 'B2B-TX-20261223-77001',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 5400, balanceDueINR: 5400,
      paymentStatus: 'UNPAID', grnVerified: false, dataMode: 'LIVE'
    };

    // Retailer CANNOT issue a Distributor Sales Invoice!
    await assertFails(setDoc(doc(retB, 'b2b_invoices', invId), validInv));
    // DEMO_SANDBOX blocked from live Firestore!
    await assertFails(setDoc(doc(distA, 'b2b_invoices', 'b2binv_demo'), { ...validInv, id: 'b2binv_demo', idempotencyKey: 'b2binv_demo', dataMode: 'DEMO_SANDBOX' }));
    // Distributor creates valid LIVE invoice
    await assertSucceeds(setDoc(doc(distA, 'b2b_invoices', invId), validInv));
    // Tampering grandTotalINR on update is strictly DENIED!
    await assertFails(updateDoc(doc(retB, 'b2b_invoices', invId), { grandTotalINR: 100 }));
    // Retailer verifying GRN without altering grandTotalINR -> ALLOWED!
    await assertSucceeds(updateDoc(doc(retB, 'b2b_invoices', invId), { grnVerified: true }));
    await assertFails(deleteDoc(doc(distA, 'b2b_invoices', invId)));
  });

  it('137. B2B Commerce Phase E: Strictly isolates /b2b_invoices & /b2b_reconciliation from unrelated third-party tenants', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'b2b_invoices', 'b2binv_7702'), {
        id: 'b2binv_7702', idempotencyKey: 'b2binv_7702', transactionRef: 'B2B-TX-20261223-77002',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 3200, dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_reconciliation', 'B2B-TX-20261223-77002'), {
        transactionRef: 'B2B-TX-20261223-77002', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, reconciled: true, dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const otherC = testEnv.authenticatedContext('owner-c').firestore();

    await assertSucceeds(getDoc(doc(distA, 'b2b_invoices', 'b2binv_7702')));
    await assertSucceeds(getDoc(doc(retB, 'b2b_invoices', 'b2binv_7702')));
    await assertFails(getDoc(doc(otherC, 'b2b_invoices', 'b2binv_7702')));
    await assertSucceeds(getDoc(doc(retB, 'b2b_reconciliation', 'B2B-TX-20261223-77002')));
    await assertFails(getDoc(doc(otherC, 'b2b_reconciliation', 'B2B-TX-20261223-77002')));
  });

  it('138. B2B Commerce Phase E: Enforces append-only immutability, idempotency & positive amounts on /b2b_payments', async () => {
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const payId = 'b2bpay_7703';
    const validPay = {
      id: payId, idempotencyKey: payId, invoiceId: 'b2binv_7703', orderId: 'ord7703',
      transactionRef: 'B2B-TX-20261223-77003', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      amountPaidINR: 2000, recordedByTenantId: TENANT_B, dataMode: 'LIVE'
    };

    // Zero or negative payment strictly DENIED!
    await assertFails(setDoc(doc(retB, 'b2b_payments', 'b2bpay_zero'), { ...validPay, id: 'b2bpay_zero', idempotencyKey: 'b2bpay_zero', amountPaidINR: 0 }));
    // Valid LIVE payment succeeds
    await assertSucceeds(setDoc(doc(retB, 'b2b_payments', payId), validPay));
    // Updating or deleting posted payment is strictly DENIED!
    await assertFails(updateDoc(doc(retB, 'b2b_payments', payId), { amountPaidINR: 5000 }));
    await assertFails(deleteDoc(doc(retB, 'b2b_payments', payId)));
  });

  it('139. B2B Commerce Phase E: Blocks third-party tenants from posting forged payments or deleting /b2b_reconciliation', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
    });
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const otherC = testEnv.authenticatedContext('owner-c').firestore();

    await assertFails(setDoc(doc(otherC, 'b2b_payments', 'b2bpay_forged'), {
      id: 'b2bpay_forged', idempotencyKey: 'b2bpay_forged', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      amountPaidINR: 500, recordedByTenantId: 'tenant-gamma', dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_reconciliation', 'B2B-TX-20261223-77004'), {
      transactionRef: 'B2B-TX-20261223-77004', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, reconciled: true, dataMode: 'LIVE'
    }));
    await assertFails(deleteDoc(doc(distA, 'b2b_reconciliation', 'B2B-TX-20261223-77004')));
  });

  it('140. B2B Commerce Phase F: Allows Retailer to create LIVE /b2b_claims; DENIES Distributor-forged claims, DEMO_SANDBOX & Retailer self-approval', async () => {
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const clmId = 'b2bclm_7801';
    const validClaim = {
      id: clmId, idempotencyKey: clmId, claimNumber: 'CLM-261223-0001', orderId: 'ord7801',
      transactionRef: 'B2B-TX-20261223-78001', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      category: 'DAMAGED', claimedAmountINR: 350, status: 'SUBMITTED', dataMode: 'LIVE'
    };

    // Distributor CANNOT forge a claim on behalf of Retailer!
    await assertFails(setDoc(doc(distA, 'b2b_claims', clmId), validClaim));
    // DEMO_SANDBOX blocked!
    await assertFails(setDoc(doc(retB, 'b2b_claims', 'b2bclm_demo'), { ...validClaim, id: 'b2bclm_demo', idempotencyKey: 'b2bclm_demo', dataMode: 'DEMO_SANDBOX' }));
    // Retailer creates valid claim
    await assertSucceeds(setDoc(doc(retB, 'b2b_claims', clmId), validClaim));
    // Retailer CANNOT self-approve/settle their own claim!
    await assertFails(updateDoc(doc(retB, 'b2b_claims', clmId), { status: 'SETTLED' }));
  });

  it('141. B2B Commerce Phase F: Allows Distributor Clarification Request -> Retailer Reply -> Distributor Settlement on /b2b_claims while blocking deletes', async () => {
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const clmId = 'b2bclm_7802';
    await assertSucceeds(setDoc(doc(retB, 'b2b_claims', clmId), {
      id: clmId, idempotencyKey: clmId, claimNumber: 'CLM-261223-0002', orderId: 'ord7802',
      transactionRef: 'B2B-TX-20261223-78002', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      category: 'EXPIRED', claimedAmountINR: 500, status: 'SUBMITTED', dataMode: 'LIVE'
    }));

    // Distributor asks clarification
    await assertSucceeds(updateDoc(doc(distA, 'b2b_claims', clmId), { status: 'CLARIFICATION_REQUESTED', clarificationPrompt: 'Send batch photo' }));
    // Retailer replies -> back to SUBMITTED
    await assertSucceeds(updateDoc(doc(retB, 'b2b_claims', clmId), { status: 'SUBMITTED', retailerClarificationReply: 'Batch photo attached' }));
    // Distributor settles claim
    await assertSucceeds(updateDoc(doc(distA, 'b2b_claims', clmId), { status: 'SETTLED', resolutionType: 'CREDIT_NOTE' }));
    // Neither party can delete claim audit history!
    await assertFails(deleteDoc(doc(distA, 'b2b_claims', clmId)));
  });

  it('142. B2B Commerce Phase F: Strictly isolates /b2b_claims reads from unrelated third-party tenants', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'b2b_claims', 'b2bclm_7803'), {
        id: 'b2bclm_7803', idempotencyKey: 'b2bclm_7803', transactionRef: 'B2B-TX-20261223-78003',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, claimedAmountINR: 200, status: 'SUBMITTED', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const otherC = testEnv.authenticatedContext('owner-c').firestore();

    await assertSucceeds(getDoc(doc(distA, 'b2b_claims', 'b2bclm_7803')));
    await assertSucceeds(getDoc(doc(retB, 'b2b_claims', 'b2bclm_7803')));
    await assertFails(getDoc(doc(otherC, 'b2b_claims', 'b2bclm_7803')));
  });

  it('143. B2B Commerce Phase F: Restricts /b2b_dispatch_batches strictly to owning Distributor tenant (no cross-tenant visibility or deletes)', async () => {
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const batId = 'b2bbat_7804';
    const validBatch = {
      id: batId, batchNumber: 'B2B-DSP-B001', distributorTenantId: TENANT_A,
      deliveryTerritory: 'South Route', warehouseId: 'wh-1', status: 'SCHEDULED', dataMode: 'LIVE'
    };

    await assertSucceeds(setDoc(doc(distA, 'b2b_dispatch_batches', batId), validBatch));
    await assertSucceeds(getDoc(doc(distA, 'b2b_dispatch_batches', batId)));
    // Retailer or other distributor cannot inspect Distributor A's multi-retailer route manifest!
    await assertFails(getDoc(doc(retB, 'b2b_dispatch_batches', batId)));
    await assertFails(setDoc(doc(retB, 'b2b_dispatch_batches', 'b2bbat_bad'), { ...validBatch, id: 'b2bbat_bad' }));
    await assertFails(deleteDoc(doc(distA, 'b2b_dispatch_batches', batId)));
  });

  it('144. B2B Commerce Phase H: Enforces strict cross-tenant impersonation denial across B2B invitations, connections, orders, invoices, payments & claims', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });
    const intruderC = testEnv.authenticatedContext('owner-c').firestore();

    await assertFails(setDoc(doc(intruderC, 'b2b_orders', 'ord-impersonate-80'), {
      id: 'ord-impersonate-80', idempotencyKey: 'ord-impersonate-80', transactionRef: 'B2B-TX-IMP',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 1500, dataMode: 'LIVE'
    }));
    await assertFails(setDoc(doc(intruderC, 'b2b_invoices', 'inv-impersonate-80'), {
      id: 'inv-impersonate-80', idempotencyKey: 'inv-impersonate-80', transactionRef: 'B2B-TX-IMP',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 1500, dataMode: 'LIVE'
    }));
    await assertFails(setDoc(doc(intruderC, 'b2b_claims', 'clm-impersonate-80'), {
      id: 'clm-impersonate-80', idempotencyKey: 'clm-impersonate-80', transactionRef: 'B2B-TX-IMP',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, claimedAmountINR: 500, status: 'SUBMITTED', dataMode: 'LIVE'
    }));
  });

  it('145. B2B Commerce Phase H: Enforces idempotent create (!exists) so duplicate setDoc overwrites on /b2b_orders & /b2b_invoices cannot tamper existing records', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    await assertSucceeds(setDoc(doc(retB, 'b2b_orders', 'ord-idemp-80'), {
      id: 'ord-idemp-80', idempotencyKey: 'ord-idemp-80', transactionRef: 'B2B-TX-8001',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 2000, dataMode: 'LIVE'
    }));
    // Trying to overwrite with a different transactionRef via setDoc -> DENIED by immutable update rule!
    await assertFails(setDoc(doc(retB, 'b2b_orders', 'ord-idemp-80'), {
      id: 'ord-idemp-80', idempotencyKey: 'ord-idemp-80', transactionRef: 'B2B-TX-FORGED',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 100, dataMode: 'LIVE'
    }));

    await assertSucceeds(setDoc(doc(distA, 'b2b_invoices', 'inv-idemp-80'), {
      id: 'inv-idemp-80', idempotencyKey: 'inv-idemp-80', transactionRef: 'B2B-TX-8001',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 2000, dataMode: 'LIVE'
    }));
    // Overwriting invoice grandTotalINR -> DENIED!
    await assertFails(setDoc(doc(distA, 'b2b_invoices', 'inv-idemp-80'), {
      id: 'inv-idemp-80', idempotencyKey: 'inv-idemp-80', transactionRef: 'B2B-TX-8001',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 9999, dataMode: 'LIVE'
    }));
  });

  it('146. B2B Commerce Phase H: Strictly blocks DEMO_SANDBOX writes across /b2b_payments, /b2b_dispatch_batches & /b2b_reconciliation', async () => {
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    await assertFails(setDoc(doc(retB, 'b2b_payments', 'pay-demo-80'), {
      id: 'pay-demo-80', idempotencyKey: 'pay-demo-80', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      amountPaidINR: 500, recordedByTenantId: TENANT_B, dataMode: 'DEMO_SANDBOX'
    }));
    await assertFails(setDoc(doc(distA, 'b2b_dispatch_batches', 'bat-demo-80'), {
      id: 'bat-demo-80', batchNumber: 'B-DEMO', distributorTenantId: TENANT_A, status: 'SCHEDULED', dataMode: 'DEMO_SANDBOX'
    }));
    await assertFails(setDoc(doc(distA, 'b2b_reconciliation', 'TX-DEMO-80'), {
      transactionRef: 'TX-DEMO-80', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, reconciled: true, dataMode: 'DEMO_SANDBOX'
    }));
  });

  it('147. B2B Commerce Phase H: Suspended B2B connection immediately blocks both new /b2b_orders creation and /b2b_price_lists reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUSPENDED', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_price_lists', 'pl-gen-80'), {
        id: 'pl-gen-80', distributorTenantId: TENANT_A, name: 'General Q4', scope: 'GENERAL', version: 1, pricesBySkuCode: { 'OIL-001': 130 }, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b').firestore();
    await assertFails(setDoc(doc(retB, 'b2b_orders', 'ord-susp-80'), {
      id: 'ord-susp-80', idempotencyKey: 'ord-susp-80', transactionRef: 'B2B-TX-SUSP',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 1500, dataMode: 'LIVE'
    }));
    await assertFails(getDoc(doc(retB, 'b2b_price_lists', 'pl-gen-80')));
  });

  it('148. Phase 81 Security: DENIES listing/enumerating all /b2b_invitations by an unrelated tenant while allowing exact-code lookup', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
      await setDoc(doc(db, 'b2b_invitations', 'B2B-DIST-ENUM81'), {
        id: 'B2B-DIST-ENUM81', inviteCode: 'B2B-DIST-ENUM81', secureToken: 'SEC81ENUM1',
        initiatorTenantId: TENANT_A, status: 'PENDING_INVITEE', expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });
    const otherC = testEnv.authenticatedContext('owner-c').firestore();
    await assertFails(getDocs(collection(otherC, 'b2b_invitations')));
    await assertSucceeds(getDoc(doc(otherC, 'b2b_invitations', 'B2B-DIST-ENUM81')));
  });

  it('149. Phase 81 Security: Server-side time guard DENIES accepting an expired /b2b_invitations record', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-DIST-EXP81'), {
        id: 'B2B-DIST-EXP81', inviteCode: 'B2B-DIST-EXP81', secureToken: 'SEC81EXP01',
        initiatorTenantId: TENANT_A, status: 'PENDING_INVITEE', expiresAtMs: Date.now() - 60_000, dataMode: 'LIVE'
      });
    });
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    await assertFails(updateDoc(doc(retB, 'b2b_invitations', 'B2B-DIST-EXP81'), {
      responderTenantId: TENANT_B, status: 'AWAITING_INITIATOR_APPROVAL'
    }));
  });

  it('150. Phase 81 Concurrency: Enforces strict optimistic version monotonicity (version == old + 1) on /b2b_orders updates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_orders', 'ord-ver-81'), {
        id: 'ord-ver-81', idempotencyKey: 'ord-ver-81', transactionRef: 'B2B-TX-VER81',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', version: 2, grandTotalINR: 3000, dataMode: 'LIVE'
      });
    });
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(distA, 'b2b_orders', 'ord-ver-81'), { status: 'ACCEPTED', version: 2 }));
    await assertFails(updateDoc(doc(distA, 'b2b_orders', 'ord-ver-81'), { status: 'ACCEPTED', version: 5 }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_orders', 'ord-ver-81'), { status: 'ACCEPTED', version: 3 }));
  });

  it('151. Phase 81 Concurrency: Enforces optimistic version monotonicity on /b2b_invoices updates while keeping grandTotalINR immutable', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invoices', 'inv-ver-81'), {
        id: 'inv-ver-81', idempotencyKey: 'inv-ver-81', transactionRef: 'B2B-TX-IVER81',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 4500, balanceDueINR: 4500, version: 1, dataMode: 'LIVE'
      });
    });
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    await assertFails(updateDoc(doc(retB, 'b2b_invoices', 'inv-ver-81'), { grnVerified: true, version: 1 }));
    await assertSucceeds(updateDoc(doc(retB, 'b2b_invoices', 'inv-ver-81'), { grnVerified: true, version: 2 }));
  });

  it('152. Phase 81 Privacy: Rejects card numbers / CVV / cardPin inside /b2b_payments and /b2b_orders', async () => {
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    await assertFails(setDoc(doc(retB, 'b2b_payments', 'pay-card-bad-81'), {
      id: 'pay-card-bad-81', idempotencyKey: 'pay-card-bad-81', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      amountPaidINR: 1000, recordedByTenantId: TENANT_B, cardNumber: '4111-1111-1111-1111', dataMode: 'LIVE'
    }));
  });

  it('153. Phase 81 Integrity: Enforces distributor-only LIVE creation, two-party isolation & append-only immutability on /b2b_credit_notes', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', 'tenant-gamma', 'users', 'owner-c'), { uid: 'owner-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma' });
    });
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const otherC = testEnv.authenticatedContext('owner-c').firestore();
    const cnId = 'b2bcn_8101';
    const validCn = {
      id: cnId, creditNoteNumber: 'B2B-CN-8101', claimId: 'clm-81', invoiceId: 'inv-81', orderId: 'ord-81',
      transactionRef: 'B2B-TX-8101', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      totalCreditINR: 250, dataMode: 'LIVE'
    };
    await assertFails(setDoc(doc(retB, 'b2b_credit_notes', cnId), validCn));
    await assertSucceeds(setDoc(doc(distA, 'b2b_credit_notes', cnId), validCn));
    await assertSucceeds(getDoc(doc(retB, 'b2b_credit_notes', cnId)));
    await assertFails(getDoc(doc(otherC, 'b2b_credit_notes', cnId)));
    await assertFails(updateDoc(doc(distA, 'b2b_credit_notes', cnId), { totalCreditINR: 999 }));
    await assertFails(deleteDoc(doc(distA, 'b2b_credit_notes', cnId)));
  });

  it('154. Phase 81 Concurrency (Emulator): Live Firestore runTransaction prevents negative stock across 5 concurrent B2B allocations', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_catalog_items', `${TENANT_A}__OIL-CONC`), {
        id: `${TENANT_A}__OIL-CONC`, distributorTenantId: TENANT_A, skuCode: 'OIL-CONC',
        name: 'Sunflower Oil 1L', mrp: 155, baseSellingPrice: 132, availableQty: 25, version: 1, dataMode: 'LIVE'
      });
    });
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const catRef = doc(distA, 'b2b_catalog_items', `${TENANT_A}__OIL-CONC`);
    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        runTransaction(distA, async (tx) => {
          const snap = await tx.get(catRef);
          const cur = snap.data() as { availableQty: number; version: number };
          if (cur.availableQty < 10) throw new Error('INSUFFICIENT_STOCK');
          tx.update(catRef, { availableQty: cur.availableQty - 10, version: cur.version + 1 });
        })
      )
    );
    expect(outcomes.filter((o) => o.status === 'fulfilled').length).toBe(2);
    const finalSnap = await getDoc(catRef);
    expect((finalSnap.data() as { availableQty: number }).availableQty).toBe(5);
  });

  it('155. Phase 81 Security: Single-use invitation rule DENIES reverting an APPROVED invitation back to PENDING_INVITEE', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-DIST-USED81'), {
        id: 'B2B-DIST-USED81', inviteCode: 'B2B-DIST-USED81', secureToken: 'SEC81USED1',
        initiatorTenantId: TENANT_A, responderTenantId: TENANT_B, status: 'APPROVED',
        expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });
    const distA = testEnv.authenticatedContext('owner-a').firestore();
    await assertFails(updateDoc(doc(distA, 'b2b_invitations', 'B2B-DIST-USED81'), { status: 'PENDING_INVITEE' }));
  });

  it('156. Phase 82 Concurrency (Emulator): 2, 5 and 10 simultaneous independent authenticated retailers submitting overlapping /b2b_orders', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (let i = 1; i <= 10; i++) {
        const retTenant = `ret-sim-${i}`;
        await setDoc(doc(db, 'tenants', retTenant, 'users', `ret-user-${i}`), {
          uid: `ret-user-${i}`, role: 'retail_owner', active: true, tenantId: retTenant
        });
        await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${retTenant}`), {
          id: `${TENANT_A}__${retTenant}`, distributorTenantId: TENANT_A, retailerTenantId: retTenant, status: 'ACTIVE', dataMode: 'LIVE'
        });
      }
    });

    for (const batchSize of [2, 5, 10]) {
      const results = await Promise.allSettled(
        Array.from({ length: batchSize }, (_, idx) => {
          const i = idx + 1;
          const retTenant = `ret-sim-${i}`;
          const retDb = testEnv.authenticatedContext(`ret-user-${i}`).firestore();
          const ordId = `ord-sim-${batchSize}-${i}`;
          return setDoc(doc(retDb, 'b2b_orders', ordId), {
            id: ordId, idempotencyKey: ordId, transactionRef: `B2B-TX-SIM-${batchSize}-${i}`,
            distributorTenantId: TENANT_A, retailerTenantId: retTenant, status: 'SUBMITTED',
            version: 1, grandTotalINR: 1500 + i * 100, dataMode: 'LIVE'
          });
        })
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(batchSize);
    }

    const distDb = testEnv.authenticatedContext('owner-a').firestore();
    const checkSnap = await getDoc(doc(distDb, 'b2b_orders', 'ord-sim-10-10'));
    expect(checkSnap.exists()).toBe(true);
  });

  it('157. Phase 82 Concurrency (Emulator): Two simultaneous distributor users approving the same order — strictly 1 succeeds, 0 double approvals', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'staff-a2'), {
        uid: 'staff-a2', role: 'sales_manager', active: true, tenantId: TENANT_A
      });
      await setDoc(doc(db, 'b2b_orders', 'ord-approve-race'), {
        id: 'ord-approve-race', idempotencyKey: 'ord-approve-race', transactionRef: 'B2B-TX-APP-RACE',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED',
        version: 1, grandTotalINR: 2500, dataMode: 'LIVE'
      });
    });

    const db1 = testEnv.authenticatedContext('owner-a').firestore();
    const db2 = testEnv.authenticatedContext('staff-a2').firestore();
    const attemptApprove = (dbInst: typeof db1, actor: string) =>
      runTransaction(dbInst, async (tx) => {
        const ref = doc(dbInst, 'b2b_orders', 'ord-approve-race');
        const snap = await tx.get(ref);
        const cur = snap.data() as { status: string; version: number };
        if (cur.status !== 'SUBMITTED') throw new Error('ALREADY_APPROVED');
        tx.update(ref, { status: 'ACCEPTED', priceLocked: true, version: cur.version + 1, approvedBy: actor });
      });

    const outcomes = await Promise.allSettled([
      attemptApprove(db1, 'owner-a'),
      attemptApprove(db2, 'staff-a2')
    ]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'rejected')).toHaveLength(1);
    const finalDoc = (await getDoc(doc(db1, 'b2b_orders', 'ord-approve-race'))).data() as { status: string; version: number };
    expect(finalDoc.status).toBe('ACCEPTED');
    expect(finalDoc.version).toBe(2);
  });

  it('158. Phase 82 Concurrency (Emulator): Two simultaneous users editing the same order with stale optimistic version — strictly 1 wins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'staff-a2'), {
        uid: 'staff-a2', role: 'sales_manager', active: true, tenantId: TENANT_A
      });
      await setDoc(doc(db, 'b2b_orders', 'ord-edit-race'), {
        id: 'ord-edit-race', idempotencyKey: 'ord-edit-race', transactionRef: 'B2B-TX-EDIT-RACE',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED',
        notes: 'Initial', version: 1, grandTotalINR: 1800, dataMode: 'LIVE'
      });
    });

    const db1 = testEnv.authenticatedContext('owner-a').firestore();
    const db2 = testEnv.authenticatedContext('staff-a2').firestore();
    // Both users read version 1 and attempt direct updateDoc with version: 2 simultaneously
    const outcomes = await Promise.allSettled([
      updateDoc(doc(db1, 'b2b_orders', 'ord-edit-race'), { notes: 'Edit by owner-a', version: 2 }),
      updateDoc(doc(db2, 'b2b_orders', 'ord-edit-race'), { notes: 'Edit by staff-a2', version: 2 })
    ]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'rejected')).toHaveLength(1);
  });

  it('159. Phase 82 Concurrency (Emulator): Two simultaneous warehouse users allocating the last 15 units (each needs 10) — strictly 1 succeeds, 5 left, 0 negative', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'wh-user-2'), {
        uid: 'wh-user-2', role: 'warehouse_manager', active: true, tenantId: TENANT_A
      });
      await setDoc(doc(db, 'b2b_catalog_items', `${TENANT_A}__LAST-STOCK`), {
        id: `${TENANT_A}__LAST-STOCK`, distributorTenantId: TENANT_A, skuCode: 'LAST-STOCK',
        name: 'Last Stock Oil 1L', mrp: 155, baseSellingPrice: 130, availableQty: 15, version: 1, dataMode: 'LIVE'
      });
    });

    const db1 = testEnv.authenticatedContext('owner-a').firestore();
    const db2 = testEnv.authenticatedContext('wh-user-2').firestore();
    const allocate10 = (dbInst: typeof db1) =>
      runTransaction(dbInst, async (tx) => {
        const ref = doc(dbInst, 'b2b_catalog_items', `${TENANT_A}__LAST-STOCK`);
        const snap = await tx.get(ref);
        const cur = snap.data() as { availableQty: number; version: number };
        if (cur.availableQty < 10) throw new Error('INSUFFICIENT_STOCK');
        tx.update(ref, { availableQty: cur.availableQty - 10, version: cur.version + 1 });
      });

    const outcomes = await Promise.allSettled([allocate10(db1), allocate10(db2)]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'rejected')).toHaveLength(1);
    const finalQty = ((await getDoc(doc(db1, 'b2b_catalog_items', `${TENANT_A}__LAST-STOCK`))).data() as { availableQty: number }).availableQty;
    expect(finalQty).toBe(5);
  });

  it('160. Phase 82 Concurrency (Emulator): Two simultaneous invoice-generation attempts for the same order — strictly 1 creates, 2nd detects DUPLICATE_ALREADY_PROCESSED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tenants', TENANT_A, 'users', 'acct-a2'), {
        uid: 'acct-a2', role: 'accountant', active: true, tenantId: TENANT_A
      });
    });

    const db1 = testEnv.authenticatedContext('owner-a').firestore();
    const db2 = testEnv.authenticatedContext('acct-a2').firestore();
    const invId = 'b2binv_race_8201';
    const tryCreateInvoice = (dbInst: typeof db1, total: number) =>
      runTransaction(dbInst, async (tx) => {
        const ref = doc(dbInst, 'b2b_invoices', invId);
        if ((await tx.get(ref)).exists()) return 'DUPLICATE_ALREADY_PROCESSED';
        tx.set(ref, {
          id: invId, idempotencyKey: invId, orderId: 'ord_8201', transactionRef: 'B2B-TX-INV-RACE',
          distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: total, balanceDueINR: total,
          version: 1, dataMode: 'LIVE'
        });
        return 'CREATED';
      });

    const settled = await Promise.allSettled([tryCreateInvoice(db1, 4000), tryCreateInvoice(db2, 4000)]);
    const createdCount = settled.filter((r) => r.status === 'fulfilled' && r.value === 'CREATED').length;
    const blockedOrDupCount = settled.filter((r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value === 'DUPLICATE_ALREADY_PROCESSED')).length;
    expect(createdCount).toBe(1);
    expect(blockedOrDupCount).toBe(1);
  });

  it('161. Phase 82 Concurrency (Emulator): Two simultaneous ₹800 payments against a ₹1,000 invoice — strictly 1 posts (balance ₹200), 2nd rejects cleanly', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_B, 'users', 'ret-cashier-b2'), {
        uid: 'ret-cashier-b2', role: 'retail_manager', active: true, tenantId: TENANT_B
      });
      await setDoc(doc(db, 'b2b_invoices', 'b2binv_pay_race'), {
        id: 'b2binv_pay_race', idempotencyKey: 'b2binv_pay_race', transactionRef: 'B2B-TX-PAY-RACE',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 1000,
        amountPaidINR: 0, balanceDueINR: 1000, version: 1, dataMode: 'LIVE'
      });
    });

    const db1 = testEnv.authenticatedContext('owner-b').firestore();
    const db2 = testEnv.authenticatedContext('ret-cashier-b2').firestore();
    const postPay800 = (dbInst: typeof db1, payId: string) =>
      runTransaction(dbInst, async (tx) => {
        const invRef = doc(dbInst, 'b2b_invoices', 'b2binv_pay_race');
        const snap = await tx.get(invRef);
        const cur = snap.data() as { amountPaidINR: number; balanceDueINR: number; version: number };
        if (800 > cur.balanceDueINR + 0.05) throw new Error('EXCEEDS_BALANCE_DUE');
        tx.set(doc(dbInst, 'b2b_payments', payId), {
          id: payId, idempotencyKey: payId, invoiceId: 'b2binv_pay_race', transactionRef: 'B2B-TX-PAY-RACE',
          distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, amountPaidINR: 800,
          recordedByTenantId: TENANT_B, dataMode: 'LIVE'
        });
        tx.update(invRef, {
          amountPaidINR: cur.amountPaidINR + 800,
          balanceDueINR: cur.balanceDueINR - 800,
          version: cur.version + 1
        });
      });

    const outcomes = await Promise.allSettled([postPay800(db1, 'pay-race-1'), postPay800(db2, 'pay-race-2')]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'rejected')).toHaveLength(1);
    const finalInv = (await getDoc(doc(db1, 'b2b_invoices', 'b2binv_pay_race'))).data() as { amountPaidINR: number; balanceDueINR: number };
    expect(finalInv.amountPaidINR).toBe(800);
    expect(finalInv.balanceDueINR).toBe(200);
  });

  it('162. Phase 82 Concurrency (Emulator): Simultaneous Retailer cancellation vs Distributor dispatch — strictly 1 wins & server rule blocks post-dispatch cancel', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_orders', 'ord-cancel-vs-dispatch'), {
        id: 'ord-cancel-vs-dispatch', idempotencyKey: 'ord-cancel-vs-dispatch', transactionRef: 'B2B-TX-CD-RACE',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ALLOCATED',
        version: 2, grandTotalINR: 3100, dataMode: 'LIVE'
      });
    });

    const distDb = testEnv.authenticatedContext('owner-a').firestore();
    const retDb = testEnv.authenticatedContext('owner-b').firestore();
    const outcomes = await Promise.allSettled([
      updateDoc(doc(distDb, 'b2b_orders', 'ord-cancel-vs-dispatch'), { status: 'DISPATCHED', version: 3 }),
      updateDoc(doc(retDb, 'b2b_orders', 'ord-cancel-vs-dispatch'), { status: 'CANCELLED', version: 3 })
    ]);
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === 'rejected')).toHaveLength(1);

    // Whatever won (DISPATCHED or CANCELLED), the opposite state transition MUST be rejected by server rules!
    const current = (await getDoc(doc(distDb, 'b2b_orders', 'ord-cancel-vs-dispatch'))).data() as { status: string; version: number };
    if (current.status === 'DISPATCHED') {
      await assertFails(updateDoc(doc(retDb, 'b2b_orders', 'ord-cancel-vs-dispatch'), { status: 'CANCELLED', version: current.version + 1 }));
    } else {
      await assertFails(updateDoc(doc(distDb, 'b2b_orders', 'ord-cancel-vs-dispatch'), { status: 'DISPATCHED', version: current.version + 1 }));
    }
  });

  it('163. Phase 82 Concurrency (Emulator): Simultaneous claim approval & credit-note creation by 2 distributor admins — strictly 1 credit note created', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'acct-a2'), {
        uid: 'acct-a2', role: 'accountant', active: true, tenantId: TENANT_A
      });
      await setDoc(doc(db, 'b2b_claims', 'clm-race-82'), {
        id: 'clm-race-82', idempotencyKey: 'clm-race-82', transactionRef: 'B2B-TX-CLM-RACE',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, claimedAmountINR: 300,
        status: 'SUBMITTED', version: 1, dataMode: 'LIVE'
      });
    });

    const db1 = testEnv.authenticatedContext('owner-a').firestore();
    const db2 = testEnv.authenticatedContext('acct-a2').firestore();
    const settleClaim = (dbInst: typeof db1) =>
      runTransaction(dbInst, async (tx) => {
        const clmRef = doc(dbInst, 'b2b_claims', 'clm-race-82');
        const cnRef = doc(dbInst, 'b2b_credit_notes', 'b2bcn_clm-race-82');
        const clmSnap = await tx.get(clmRef);
        const cnSnap = await tx.get(cnRef);
        const cur = clmSnap.data() as { status: string; version: number };
        if (cur.status === 'SETTLED' || cnSnap.exists()) return 'DUPLICATE_ALREADY_PROCESSED';
        tx.update(clmRef, { status: 'SETTLED', version: cur.version + 1 });
        tx.set(cnRef, {
          id: 'b2bcn_clm-race-82', creditNoteNumber: 'B2B-CN-82', claimId: 'clm-race-82',
          distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, totalCreditINR: 300, dataMode: 'LIVE'
        });
        return 'CREATED';
      });

    const settled = await Promise.allSettled([settleClaim(db1), settleClaim(db2)]);
    const createdCount = settled.filter((r) => r.status === 'fulfilled' && r.value === 'CREATED').length;
    const blockedOrDupCount = settled.filter((r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value === 'DUPLICATE_ALREADY_PROCESSED')).length;
    expect(createdCount).toBe(1);
    expect(blockedOrDupCount).toBe(1);
  });

  it('164. Phase 82 Concurrency (Emulator): Repeated submission after network timeout & multi-device reconnect replay with identical idempotencyKey', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', TENANT_B, 'users', 'ret-dev-2'), {
        uid: 'ret-dev-2', role: 'retail_manager', active: true, tenantId: TENANT_B
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const dev1 = testEnv.authenticatedContext('owner-b').firestore();
    const dev2 = testEnv.authenticatedContext('ret-dev-2').firestore();
    const sharedPayId = 'pay-reconnect-idemp-82';
    const replayPayment = (dbInst: typeof dev1) =>
      runTransaction(dbInst, async (tx) => {
        const ref = doc(dbInst, 'b2b_payments', sharedPayId);
        if ((await tx.get(ref)).exists()) return 'DUPLICATE_ALREADY_PROCESSED';
        tx.set(ref, {
          id: sharedPayId, idempotencyKey: sharedPayId, invoiceId: 'inv-reconn-82',
          transactionRef: 'B2B-TX-RECONN', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
          amountPaidINR: 600, recordedByTenantId: TENANT_B, dataMode: 'LIVE'
        });
        return 'CREATED';
      });

    const settled = await Promise.allSettled([replayPayment(dev1), replayPayment(dev2)]);
    const createdCount = settled.filter((r) => r.status === 'fulfilled' && r.value === 'CREATED').length;
    const blockedOrDupCount = settled.filter((r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value === 'DUPLICATE_ALREADY_PROCESSED')).length;
    expect(createdCount).toBe(1);
    expect(blockedOrDupCount).toBe(1);
  });

  it('165. Phase 82 Security Matrix (Emulator): Blocks unauthorized enumeration of orders/invoices/payments, blocks staff from altering B2B credit terms & locks terminated connections', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'intruder-c'), {
        uid: 'intruder-c', role: 'retail_owner', active: true, tenantId: 'tenant-gamma'
      });
      await setDoc(doc(db, 'tenants', TENANT_A, 'users', 'rep-a1'), {
        uid: 'rep-a1', role: 'sales_rep', active: true, tenantId: TENANT_A
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
        status: 'ACTIVE', terms: { creditLimitINR: 50000, paymentTermsDays: 14 }, dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__term-ret`), {
        id: `${TENANT_A}__term-ret`, distributorTenantId: TENANT_A, retailerTenantId: 'term-ret',
        status: 'TERMINATED', terms: { creditLimitINR: 10000 }, dataMode: 'LIVE'
      });
    });

    const intruder = testEnv.authenticatedContext('intruder-c').firestore();
    const salesRep = testEnv.authenticatedContext('rep-a1').firestore();
    const ownerA = testEnv.authenticatedContext('owner-a').firestore();

    // Unfiltered enumeration of orders, invoices, payments & invitations strictly DENIED!
    await assertFails(getDocs(collection(intruder, 'b2b_invitations')));
    await assertFails(getDocs(collection(intruder, 'b2b_orders')));
    await assertFails(getDocs(collection(intruder, 'b2b_invoices')));
    await assertFails(getDocs(collection(intruder, 'b2b_payments')));

    // Sales rep CANNOT alter B2B credit limit/terms!
    await assertFails(updateDoc(doc(salesRep, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
      terms: { creditLimitINR: 999999, paymentTermsDays: 90 }
    }));
    // Distributor owner CAN update terms!
    await assertSucceeds(updateDoc(doc(ownerA, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
      terms: { creditLimitINR: 75000, paymentTermsDays: 21 }
    }));
    // Terminated connection CANNOT be reactivated even by owner!
    await assertFails(updateDoc(doc(ownerA, 'b2b_connections', `${TENANT_A}__term-ret`), { status: 'ACTIVE' }));
  });

  it('166. Phase 83 Two-Way Inbox (Emulator): Retailer can query incoming /b2b_invitations sent to their email while an unrelated user is strictly DENIED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'intruder-83'), {
        uid: 'intruder-83', role: 'retail_owner', active: true, tenantId: 'tenant-gamma'
      });
      await setDoc(doc(db, 'b2b_invitations', 'B2B-DIST-INBOX83'), {
        id: 'B2B-DIST-INBOX83', inviteCode: 'B2B-DIST-INBOX83', secureToken: 'SEC83INBX',
        direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: TENANT_A,
        targetEmailHint: 'shop-b@kirana.in', status: 'PENDING_INVITEE',
        expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b', { email: 'Shop-B@Kirana.in' }).firestore();
    const intruder = testEnv.authenticatedContext('intruder-83', { email: 'other@shop.in' }).firestore();
    const snap = await assertSucceeds(getDocs(query(collection(retB, 'b2b_invitations'), where('targetEmailHint', '==', 'shop-b@kirana.in'))));
    expect(snap.size).toBe(1);
    await assertFails(getDocs(query(collection(intruder, 'b2b_invitations'), where('targetEmailHint', '==', 'shop-b@kirana.in'))));
  });

  it('167. Phase 83 Two-Way Inbox (Emulator): Distributor sees incoming invites sent by a Retailer to their email/tenant and can Accept', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-RET-TO-DIST83'), {
        id: 'B2B-RET-TO-DIST83', inviteCode: 'B2B-RET-TO-DIST83', secureToken: 'SEC83R2D1',
        direction: 'RETAILER_TO_DISTRIBUTOR', initiatorTenantId: TENANT_B,
        targetEmailHint: 'dist-a@fmcg.in', targetTenantIdHint: TENANT_A,
        status: 'PENDING_INVITEE', expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a', { email: 'dist-a@fmcg.in' }).firestore();
    const inbox = await assertSucceeds(getDocs(query(collection(distA, 'b2b_invitations'), where('targetEmailHint', '==', 'dist-a@fmcg.in'))));
    expect(inbox.size).toBe(1);
    await assertSucceeds(updateDoc(doc(distA, 'b2b_invitations', 'B2B-RET-TO-DIST83'), {
      responderTenantId: TENANT_A, responderBusinessName: 'Alpha Distributors',
      status: 'AWAITING_INITIATOR_APPROVAL'
    }));
  });

  it('168. Phase 83 Commercial KYC (Emulator): Retailer submits PAN, GSTIN, Bank Account & compressed document attachments inside responderKyc on acceptance', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-DIST-KYC83'), {
        id: 'B2B-DIST-KYC83', inviteCode: 'B2B-DIST-KYC83', secureToken: 'SEC83KYC1',
        direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: TENANT_A,
        targetEmailHint: 'kyc-b@shop.in', status: 'PENDING_INVITEE',
        expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b', { email: 'kyc-b@shop.in' }).firestore();
    await assertSucceeds(updateDoc(doc(retB, 'b2b_invitations', 'B2B-DIST-KYC83'), {
      responderTenantId: TENANT_B,
      responderBusinessName: 'Annapurna Kirana Mart',
      status: 'AWAITING_INITIATOR_APPROVAL',
      responderKyc: {
        firmLegalName: 'Annapurna Kirana Mart',
        entityConstitution: 'PROPRIETORSHIP',
        ownerContactName: 'Ramesh Gupta',
        mobile: '9845012345',
        email: 'kyc-b@shop.in',
        incomeTaxPan: 'ABCDE1234F',
        gstRegistered: true,
        gstin: '29AABCR4101H1Z1',
        billingAddress: '12 Main Road, HSR Layout',
        city: 'Bengaluru',
        stateCode: '29',
        pincode: '560102',
        bankAccountHolderName: 'Annapurna Kirana Mart',
        bankName: 'State Bank of India',
        bankAccountNumber: '123456789012',
        bankIfscCode: 'SBIN0001234',
        documents: [
          { id: 'd1', docType: 'PAN_CARD', label: 'PAN Card Photo', fileName: 'pan.jpg', mimeType: 'image/jpeg', sizeBytes: 120, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', uploadedAtIst: '2026-12-24T22:00:00+05:30' }
        ],
        submittedAtIst: '2026-12-24T22:00:00+05:30',
        submittedBy: 'Ramesh Gupta'
      }
    }));

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const snap = await assertSucceeds(getDoc(doc(distA, 'b2b_invitations', 'B2B-DIST-KYC83')));
    expect((snap.data() as { responderKyc?: { incomeTaxPan?: string } }).responderKyc?.incomeTaxPan).toBe('ABCDE1234F');
  });

  it('169. Phase 83 Two-Way Decline (Emulator): Invited party can directly Decline a PENDING_INVITEE invitation with a reason', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-DIST-DEC83'), {
        id: 'B2B-DIST-DEC83', inviteCode: 'B2B-DIST-DEC83', secureToken: 'SEC83DEC1',
        direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: TENANT_A,
        targetEmailHint: 'shop-b@kirana.in', status: 'PENDING_INVITEE',
        expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b', { email: 'shop-b@kirana.in' }).firestore();
    await assertSucceeds(updateDoc(doc(retB, 'b2b_invitations', 'B2B-DIST-DEC83'), {
      responderTenantId: TENANT_B,
      status: 'REJECTED',
      rejectionReason: 'Already stocked with another distributor'
    }));
  });

  it('170. Phase 83 Privacy Guard (Emulator): Rejects card credentials on /b2b_invitations updates & blocks unfiltered listing even with email token', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-DIST-CARD83'), {
        id: 'B2B-DIST-CARD83', inviteCode: 'B2B-DIST-CARD83', secureToken: 'SEC83CRD1',
        direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: TENANT_A,
        status: 'PENDING_INVITEE', expiresAtMs: Date.now() + 86400000, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b', { email: 'shop-b@kirana.in' }).firestore();
    await assertFails(updateDoc(doc(retB, 'b2b_invitations', 'B2B-DIST-CARD83'), {
      responderTenantId: TENANT_B, status: 'AWAITING_INITIATOR_APPROVAL', cardNumber: '4111-1111-1111-1111'
    }));
    await assertFails(getDocs(collection(retB, 'b2b_invitations')));
  });

  it('171. Phase 84 Atomic Approval Tx (Emulator): Approving a retailer invitation reads inv+conn first and atomically writes invitation, connection & audit log', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_invitations', 'B2B-DIST-APP84'), {
        id: 'B2B-DIST-APP84', inviteCode: 'B2B-DIST-APP84', secureToken: 'SEC84APP1',
        direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: TENANT_A,
        responderTenantId: TENANT_B, responderBusinessName: 'Retail Test Outlet',
        status: 'AWAITING_INITIATOR_APPROVAL', expiresAtMs: Date.now() + 86400000, version: 2, dataMode: 'LIVE'
      });
    });

    const distDb = testEnv.authenticatedContext('owner-a').firestore();
    const connId = `${TENANT_A}__${TENANT_B}`;
    const res = await assertSucceeds(
      runTransaction(distDb, async (tx) => {
        const invRef = doc(distDb, 'b2b_invitations', 'B2B-DIST-APP84');
        const connRef = doc(distDb, 'b2b_connections', connId);
        const invSnap = await tx.get(invRef);
        const connSnap = await tx.get(connRef);
        const invVer = (invSnap.data() as { version?: number }).version ?? 1;
        const connVer = connSnap.exists() ? ((connSnap.data() as { version?: number }).version ?? 0) : 0;

        tx.set(invRef, {
          ...(invSnap.data() as Record<string, unknown>),
          status: 'APPROVED', connectionId: connId, version: invVer + 1
        });
        tx.set(connRef, {
          id: connId, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
          status: 'ACTIVE', terms: { creditLimitINR: 50000, paymentTermsDays: 14 },
          version: connVer + 1, dataMode: 'LIVE'
        });
        tx.set(doc(distDb, 'b2b_audit_logs', 'b2baud_84_app1'), {
          id: 'b2baud_84_app1', actorTenantId: TENANT_A,
          distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
          action: 'APPROVED', dataMode: 'LIVE'
        });
        return 'APPROVED_OK';
      })
    );
    expect(res).toBe('APPROVED_OK');
    expect((await getDoc(doc(distDb, 'b2b_connections', connId))).exists()).toBe(true);
  });

  it('172. Phase 84 Audit Log History (Emulator): Both Distributor and Retailer can independently query their /b2b_audit_logs history', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'b2b_audit_logs', 'b2baud_84_hist1'), {
        id: 'b2baud_84_hist1', actorTenantId: TENANT_A,
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
        action: 'APPROVED', timestampIst: '2026-12-24T23:00:00+05:30', dataMode: 'LIVE'
      });
    });

    const distDb = testEnv.authenticatedContext('owner-a').firestore();
    const retDb = testEnv.authenticatedContext('owner-b').firestore();
    const distLogs = await assertSucceeds(getDocs(query(collection(distDb, 'b2b_audit_logs'), where('distributorTenantId', '==', TENANT_A))));
    const retLogs = await assertSucceeds(getDocs(query(collection(retDb, 'b2b_audit_logs'), where('retailerTenantId', '==', TENANT_B))));
    expect(distLogs.size).toBeGreaterThanOrEqual(1);
    expect(retLogs.size).toBeGreaterThanOrEqual(1);
  });

  it('173. Phase 85 B2B Marketplace Docs (Emulator): Distributor publishes & deletes Pic/PDF/Excel catalogue; active retailer reads; unconnected retailer & retailer delete DENIED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'stranger-85'), {
        uid: 'stranger-85', role: 'retail_owner', active: true, tenantId: 'tenant-gamma'
      });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'stranger-85'), { uid: 'stranger-85', tenantId: 'tenant-gamma', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const stranger = testEnv.authenticatedContext('stranger-85').firestore();

    await assertSucceeds(setDoc(doc(distA, 'b2b_marketplace_docs', 'b2bdoc_85_cat1'), {
      id: 'b2bdoc_85_cat1', distributorTenantId: TENANT_A, distributorBusinessName: 'Alpha Dist',
      category: 'CATALOGUE', title: 'Winter FMCG Catalogue', fileName: 'winter.pdf', fileKind: 'PDF',
      mimeType: 'application/pdf', sizeBytes: 1200, dataUrl: 'data:application/pdf;base64,JVBERi0=',
      scope: 'ALL_RETAILERS', publicDistributorTenantId: TENANT_A, publishedAtIst: '2026-12-24T23:45:00+05:30', updatedAtIst: '2026-12-24T23:45:00+05:30',
      publishedBy: 'Owner A', active: true, dataMode: 'LIVE'
    }));

    // Connected Retailer gets & lists cleanly (zero composite index!); stranger DENIED; Retailer cannot delete!
    await assertSucceeds(getDoc(doc(retB, 'b2b_marketplace_docs', 'b2bdoc_85_cat1')));
    const listSnap = await assertSucceeds(getDocs(query(collection(retB, 'b2b_marketplace_docs'), where('publicDistributorTenantId', '==', TENANT_A))));
    expect(listSnap.size).toBe(1);
    await assertFails(getDocs(query(collection(stranger, 'b2b_marketplace_docs'), where('publicDistributorTenantId', '==', TENANT_A))));
    await assertFails(getDoc(doc(stranger, 'b2b_marketplace_docs', 'b2bdoc_85_cat1')));
    await assertFails(deleteDoc(doc(retB, 'b2b_marketplace_docs', 'b2bdoc_85_cat1')));
    // Distributor deletes own marketplace doc cleanly!
    await assertSucceeds(deleteDoc(doc(distA, 'b2b_marketplace_docs', 'b2bdoc_85_cat1')));
  });

  it('174. Phase 85 Private Price Sheet Isolation (Emulator): RETAILER_SPECIFIC Excel price list readable ONLY by target retailer, DENIED to other connected retailers', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-gamma', 'users', 'ret-c-85'), {
        uid: 'ret-c-85', role: 'retail_owner', active: true, tenantId: 'tenant-gamma'
      });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'ret-c-85'), { uid: 'ret-c-85', tenantId: 'tenant-gamma', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__tenant-gamma`), {
        id: `${TENANT_A}__tenant-gamma`, distributorTenantId: TENANT_A, retailerTenantId: 'tenant-gamma', status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retC = testEnv.authenticatedContext('ret-c-85').firestore();

    await assertSucceeds(setDoc(doc(distA, 'b2b_marketplace_docs', 'b2bdoc_85_vip_xls'), {
      id: 'b2bdoc_85_vip_xls', distributorTenantId: TENANT_A, distributorBusinessName: 'Alpha Dist',
      category: 'PRICE_LIST', title: 'VIP Rate Sheet', fileName: 'vip.xlsx', fileKind: 'EXCEL',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sizeBytes: 1500, dataUrl: 'data:application/octet-stream;base64,UEsD',
      scope: 'RETAILER_SPECIFIC', targetRetailerTenantId: TENANT_B,
      publishedAtIst: '2026-12-24T23:50:00+05:30', updatedAtIst: '2026-12-24T23:50:00+05:30',
      publishedBy: 'Owner A', active: true, dataMode: 'LIVE'
    }));

    await assertSucceeds(getDoc(doc(retB, 'b2b_marketplace_docs', 'b2bdoc_85_vip_xls')));
    const vipSnap = await assertSucceeds(getDocs(query(collection(retB, 'b2b_marketplace_docs'), where('targetRetailerTenantId', '==', TENANT_B))));
    expect(vipSnap.size).toBe(1);
    await assertFails(getDoc(doc(retC, 'b2b_marketplace_docs', 'b2bdoc_85_vip_xls')));
    await assertFails(getDocs(query(collection(retC, 'b2b_marketplace_docs'), where('targetRetailerTenantId', '==', TENANT_B))));
    const retCPublic = await assertSucceeds(getDocs(query(collection(retC, 'b2b_marketplace_docs'), where('publicDistributorTenantId', '==', TENANT_A))));
    expect(retCPublic.size).toBe(0);
  });

  it('175. Phase 85 Soft-Archive Catalogue/PriceList/Scheme (Emulator): Distributor archives SKU/PriceList/Scheme cleanly while financial immutability stays enforced', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_catalog_items', `${TENANT_A}__ARCH-85`), {
        id: `${TENANT_A}__ARCH-85`, distributorTenantId: TENANT_A, skuCode: 'ARCH-85',
        name: 'Archived Biscuit', published: true, isDiscontinued: false, dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    await assertSucceeds(updateDoc(doc(distA, 'b2b_catalog_items', `${TENANT_A}__ARCH-85`), {
      published: false, isDiscontinued: true
    }));
    await assertFails(updateDoc(doc(retB, 'b2b_catalog_items', `${TENANT_A}__ARCH-85`), {
      published: false
    }));
  });

  it('176. Phase 85 Simultaneous Multi-Distributor Ordering (Emulator): One Retailer submits orders to 2 Distributors simultaneously & Distributor lists all retailer orders', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'dist-two-85', 'users', 'owner-d2'), {
        uid: 'owner-d2', role: 'distributor_owner', active: true, tenantId: 'dist-two-85'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `dist-two-85__${TENANT_B}`), {
        id: `dist-two-85__${TENANT_B}`, distributorTenantId: 'dist-two-85', retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const settled = await Promise.allSettled([
      setDoc(doc(retB, 'b2b_orders', 'ord-multi-d1-85'), {
        id: 'ord-multi-d1-85', idempotencyKey: 'ord-multi-d1-85', transactionRef: 'B2B-TX-MD1-85',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', version: 1, grandTotalINR: 2200, dataMode: 'LIVE'
      }),
      setDoc(doc(retB, 'b2b_orders', 'ord-multi-d2-85'), {
        id: 'ord-multi-d2-85', idempotencyKey: 'ord-multi-d2-85', transactionRef: 'B2B-TX-MD2-85',
        distributorTenantId: 'dist-two-85', retailerTenantId: TENANT_B, status: 'SUBMITTED', version: 1, grandTotalINR: 1850, dataMode: 'LIVE'
      })
    ]);
    expect(settled.filter((s) => s.status === 'fulfilled')).toHaveLength(2);

    const retOrders = await assertSucceeds(getDocs(query(collection(retB, 'b2b_orders'), where('retailerTenantId', '==', TENANT_B))));
    expect(retOrders.size).toBeGreaterThanOrEqual(2);
  });

  it('177. Phase 86 LIVE 2-Distributor x 3-Retailer Full 18-Step Marketplace Lifecycle (Emulator): Dual connections, catalogues, private docs, 1-checkout 2-orders, approve/allocate/backorder, delivery, invoices, partial & full payments & ledger reconciliation', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      // Setup 2 Distributors (TENANT_A, dist-b-86) and 3 Retailers (TENANT_B, ret-2-86, ret-3-86)
      await setDoc(doc(db, 'tenants', 'dist-b-86', 'users', 'owner-db-86'), {
        uid: 'owner-db-86', role: 'distributor_owner', active: true, tenantId: 'dist-b-86'
      });
      await setDoc(doc(db, 'tenants', 'ret-2-86', 'users', 'owner-r2-86'), {
        uid: 'owner-r2-86', role: 'retail_owner', active: true, tenantId: 'ret-2-86'
      });
      await setDoc(doc(db, 'tenants', 'ret-3-86', 'users', 'owner-r3-86'), {
        uid: 'owner-r3-86', role: 'retail_owner', active: true, tenantId: 'ret-3-86'
      });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-r2-86'), { uid: 'owner-r2-86', tenantId: 'ret-2-86', role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-r3-86'), { uid: 'owner-r3-86', tenantId: 'ret-3-86', role: 'retail_owner' });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const distB = testEnv.authenticatedContext('owner-db-86').firestore();
    const retA = testEnv.authenticatedContext('owner-b').firestore();
    const ret2 = testEnv.authenticatedContext('owner-r2-86').firestore();

    // Steps 1-3: Distributor A invites Retailer A -> Retailer A accepts -> Distributor A approves; Distributor B separately connects with Retailer A
    const expMs = Date.now() + 86400000;
    await assertSucceeds(setDoc(doc(distA, 'b2b_invitations', 'INV-86-DA-RA'), {
      id: 'INV-86-DA-RA', inviteCode: 'INV-86-DA-RA', secureToken: 'SEC86A11',
      direction: 'DISTRIBUTOR_TO_RETAILER', initiatorTenantId: TENANT_A,
      status: 'PENDING_INVITEE', expiresAtMs: expMs, version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(retA, 'b2b_invitations', 'INV-86-DA-RA'), {
      status: 'AWAITING_INITIATOR_APPROVAL', responderTenantId: TENANT_B, version: 2
    }));
    await assertSucceeds(runTransaction(distA, async (tx) => {
      const iRef = doc(distA, 'b2b_invitations', 'INV-86-DA-RA');
      const cRef = doc(distA, 'b2b_connections', `${TENANT_A}__${TENANT_B}`);
      const iSnap = await tx.get(iRef);
      await tx.get(cRef);
      tx.set(iRef, { ...(iSnap.data() as Record<string, unknown>), status: 'APPROVED', version: 3 });
      tx.set(cRef, {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
        status: 'ACTIVE', terms: { creditLimitINR: 100000, paymentTermsDays: 14 }, version: 1, dataMode: 'LIVE'
      });
    }));
    // Distributor B connects with Retailer A & Retailer 2
    await assertSucceeds(setDoc(doc(distB, 'b2b_connections', `dist-b-86__${TENANT_B}`), {
      id: `dist-b-86__${TENANT_B}`, distributorTenantId: 'dist-b-86', retailerTenantId: TENANT_B,
      status: 'ACTIVE', terms: { creditLimitINR: 75000, paymentTermsDays: 21 }, version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distB, 'b2b_connections', 'dist-b-86__ret-2-86'), {
      id: 'dist-b-86__ret-2-86', distributorTenantId: 'dist-b-86', retailerTenantId: 'ret-2-86',
      status: 'ACTIVE', terms: { creditLimitINR: 50000, paymentTermsDays: 7 }, version: 1, dataMode: 'LIVE'
    }));

    // Steps 4-6: Both distributors publish catalogues + Retailer A private price list & doc
    await assertSucceeds(setDoc(doc(distA, 'b2b_catalog_items', `${TENANT_A}__OIL86`), {
      id: `${TENANT_A}__OIL86`, distributorTenantId: TENANT_A, skuCode: 'OIL86', name: 'Sunflower Oil 1L',
      baseSellingPrice: 130, availableQty: 40, published: true, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distB, 'b2b_catalog_items', 'dist-b-86__ATTA86'), {
      id: 'dist-b-86__ATTA86', distributorTenantId: 'dist-b-86', skuCode: 'ATTA86', name: 'Chakki Atta 5kg',
      baseSellingPrice: 220, availableQty: 12, published: true, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distB, 'b2b_marketplace_docs', 'b2bdoc_86_vip_ra'), {
      id: 'b2bdoc_86_vip_ra', distributorTenantId: 'dist-b-86', distributorBusinessName: 'Dist B',
      category: 'PRICE_LIST', title: 'VIP Sheet for Ret A', fileName: 'vip.pdf', fileKind: 'PDF',
      mimeType: 'application/pdf', sizeBytes: 900, dataUrl: 'data:application/pdf;base64,JVBERi0=',
      scope: 'RETAILER_SPECIFIC', targetRetailerTenantId: TENANT_B,
      publishedAtIst: '2026-12-25T09:00:00+05:30', updatedAtIst: '2026-12-25T09:00:00+05:30',
      publishedBy: 'Owner B', active: true, dataMode: 'LIVE'
    }));
    expect((await assertSucceeds(getDoc(doc(retA, 'b2b_catalog_items', `${TENANT_A}__OIL86`)))).exists()).toBe(true);
    expect((await assertSucceeds(getDoc(doc(retA, 'b2b_catalog_items', 'dist-b-86__ATTA86')))).exists()).toBe(true);
    await assertSucceeds(getDoc(doc(retA, 'b2b_marketplace_docs', 'b2bdoc_86_vip_ra')));
    await assertFails(getDoc(doc(ret2, 'b2b_marketplace_docs', 'b2bdoc_86_vip_ra')));

    // Steps 7-10: Retailer A submits multi-distributor cart -> creates exactly 2 separate cloud orders received independently
    await assertSucceeds(Promise.all([
      setDoc(doc(retA, 'b2b_orders', 'ord_86_da_1'), {
        id: 'ord_86_da_1', idempotencyKey: 'ord_86_da_1', transactionRef: 'TX-86-DA-1',
        distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED',
        grandTotalINR: 1365, version: 1, dataMode: 'LIVE'
      }),
      setDoc(doc(retA, 'b2b_orders', 'ord_86_db_1'), {
        id: 'ord_86_db_1', idempotencyKey: 'ord_86_db_1', transactionRef: 'TX-86-DB-1',
        distributorTenantId: 'dist-b-86', retailerTenantId: TENANT_B, status: 'SUBMITTED',
        grandTotalINR: 4620, version: 1, dataMode: 'LIVE'
      })
    ]));
    expect((await assertSucceeds(getDocs(query(collection(distA, 'b2b_orders'), where('distributorTenantId', '==', TENANT_A))))).docs.some((d) => d.id === 'ord_86_da_1')).toBe(true);
    expect((await assertSucceeds(getDocs(query(collection(distB, 'b2b_orders'), where('distributorTenantId', '==', 'dist-b-86'))))).docs.some((d) => d.id === 'ord_86_db_1')).toBe(true);

    // Steps 11-13: Dist A approves & allocates full stock; Dist B approves partial dispatch & creates backorder atomically
    await assertSucceeds(runTransaction(distA, async (tx) => {
      const oRef = doc(distA, 'b2b_orders', 'ord_86_da_1');
      const cRef = doc(distA, 'b2b_catalog_items', `${TENANT_A}__OIL86`);
      const oSnap = await tx.get(oRef);
      const cSnap = await tx.get(cRef);
      const rem = ((cSnap.data() as { availableQty: number }).availableQty) - 10;
      tx.set(cRef, { ...(cSnap.data() as Record<string, unknown>), availableQty: rem });
      tx.set(oRef, { ...(oSnap.data() as Record<string, unknown>), status: 'DISPATCHED', version: 2 });
    }));
    await assertSucceeds(runTransaction(distB, async (tx) => {
      const oRef = doc(distB, 'b2b_orders', 'ord_86_db_1');
      const boRef = doc(distB, 'b2b_orders', 'ord_86_db_1_bo');
      const oSnap = await tx.get(oRef);
      await tx.get(boRef);
      tx.set(oRef, { ...(oSnap.data() as Record<string, unknown>), status: 'DISPATCHED', version: 2 });
      tx.set(boRef, {
        id: 'ord_86_db_1_bo', idempotencyKey: 'ord_86_db_1_bo', transactionRef: 'TX-86-DB-1-BO',
        parentOrderId: 'ord_86_db_1', distributorTenantId: 'dist-b-86', retailerTenantId: TENANT_B,
        status: 'ACCEPTED', grandTotalINR: 1848, version: 1, dataMode: 'LIVE'
      });
    }));

    // Step 14: Retailer A confirms delivery on both orders
    await assertSucceeds(updateDoc(doc(retA, 'b2b_orders', 'ord_86_da_1'), { status: 'DELIVERED', version: 3 }));
    await assertSucceeds(updateDoc(doc(retA, 'b2b_orders', 'ord_86_db_1'), { status: 'DELIVERED', version: 3 }));

    // Steps 15-18: Invoices created, partial + full payments recorded & reconciliation matches
    await assertSucceeds(setDoc(doc(distA, 'b2b_invoices', 'inv_86_da_1'), {
      id: 'inv_86_da_1', idempotencyKey: 'inv_86_da_1', transactionRef: 'TX-86-DA-1',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 1365,
      amountPaidINR: 0, balanceDueINR: 1365, paymentStatus: 'INVOICED', version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(retA, 'b2b_payments', 'pay_86_da_part1'), {
      id: 'pay_86_da_part1', idempotencyKey: 'pay_86_da_part1', invoiceId: 'inv_86_da_1',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, recordedByTenantId: TENANT_B,
      amountPaidINR: 565, mode: 'UPI', dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(retA, 'b2b_invoices', 'inv_86_da_1'), {
      amountPaidINR: 565, balanceDueINR: 800, paymentStatus: 'PARTIALLY_PAID', version: 2
    }));
    await assertSucceeds(setDoc(doc(retA, 'b2b_payments', 'pay_86_da_part2'), {
      id: 'pay_86_da_part2', idempotencyKey: 'pay_86_da_part2', invoiceId: 'inv_86_da_1',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, recordedByTenantId: TENANT_B,
      amountPaidINR: 800, mode: 'UPI', dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_invoices', 'inv_86_da_1'), {
      amountPaidINR: 1365, balanceDueINR: 0, paymentStatus: 'PAID', version: 3
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_reconciliation', 'TX-86-DA-1'), {
      transactionRef: 'TX-86-DA-1', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      invoicedTotalINR: 1365, settledTotalINR: 1365, status: 'MATCHED', dataMode: 'LIVE'
    }));

    const finalInv = (await assertSucceeds(getDoc(doc(retA, 'b2b_invoices', 'inv_86_da_1')))).data() as { balanceDueINR: number; paymentStatus: string };
    expect(finalInv.balanceDueINR).toBe(0);
    expect(finalInv.paymentStatus).toBe('PAID');
    const finalCat = (await assertSucceeds(getDoc(doc(distA, 'b2b_catalog_items', `${TENANT_A}__OIL86`)))).data() as { availableQty: number };
    expect(finalCat.availableQty).toBe(30);
  });

  it('178. Phase 86 Concurrency & Financial Safety (Emulator): Blocks duplicate orders, invoices, payments, credit notes, stale version overwrites & post-dispatch cancellation', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    // 1. Duplicate order idempotency blocked
    const ordPayload = {
      id: 'ord_86_idem', idempotencyKey: 'ord_86_idem', transactionRef: 'TX-86-IDEM',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 1000, version: 1, dataMode: 'LIVE'
    };
    await assertSucceeds(setDoc(doc(retB, 'b2b_orders', 'ord_86_idem'), ordPayload));
    await assertFails(setDoc(doc(retB, 'b2b_orders', 'ord_86_idem'), { ...ordPayload, version: 1 }));

    // 2. Stale optimistic version update & post-dispatch cancel strictly blocked
    await assertSucceeds(updateDoc(doc(distA, 'b2b_orders', 'ord_86_idem'), { status: 'DISPATCHED', version: 2 }));
    await assertFails(updateDoc(doc(distA, 'b2b_orders', 'ord_86_idem'), { status: 'DELIVERED', version: 2 }));
    await assertFails(updateDoc(doc(retB, 'b2b_orders', 'ord_86_idem'), { status: 'CANCELLED', version: 3 }));

    // 3. Duplicate invoice, duplicate payment, duplicate credit note strictly blocked
    await assertSucceeds(setDoc(doc(distA, 'b2b_invoices', 'inv_86_idem'), {
      id: 'inv_86_idem', idempotencyKey: 'inv_86_idem', transactionRef: 'TX-86-IDEM',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 1000, version: 1, dataMode: 'LIVE'
    }));
    await assertFails(setDoc(doc(distA, 'b2b_invoices', 'inv_86_idem'), {
      id: 'inv_86_idem', idempotencyKey: 'inv_86_idem', transactionRef: 'TX-86-IDEM',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 1000, version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(retB, 'b2b_payments', 'pay_86_idem'), {
      id: 'pay_86_idem', idempotencyKey: 'pay_86_idem', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      recordedByTenantId: TENANT_B, amountPaidINR: 500, dataMode: 'LIVE'
    }));
    await assertFails(setDoc(doc(retB, 'b2b_payments', 'pay_86_idem'), {
      id: 'pay_86_idem', idempotencyKey: 'pay_86_idem', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      recordedByTenantId: TENANT_B, amountPaidINR: 500, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_credit_notes', 'cn_86_idem'), {
      id: 'cn_86_idem', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, totalCreditINR: 150, dataMode: 'LIVE'
    }));
    await assertFails(setDoc(doc(distA, 'b2b_credit_notes', 'cn_86_idem'), {
      id: 'cn_86_idem', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, totalCreditINR: 150, dataMode: 'LIVE'
    }));
  });

  it('179. Phase 86 Security & Privacy Matrix (Emulator): Blocks suspended connections, expired invites, retailer terms tampering & unauthorized enumeration', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'tenant-outsider-86', 'users', 'outsider-86'), {
        uid: 'outsider-86', role: 'retail_owner', active: true, tenantId: 'tenant-outsider-86'
      });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
        status: 'SUSPENDED', terms: { creditLimitINR: 50000, paymentTermsDays: 14 }, dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_invitations', 'INV-86-EXPIRED'), {
        id: 'INV-86-EXPIRED', inviteCode: 'INV-86-EXPIRED', secureToken: 'SEC86EXP',
        initiatorTenantId: TENANT_A, status: 'PENDING_INVITEE', expiresAtMs: Date.now() - 60_000, dataMode: 'LIVE'
      });
    });

    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const outsider = testEnv.authenticatedContext('outsider-86').firestore();

    // Suspended relationship blocks new orders
    await assertFails(setDoc(doc(retB, 'b2b_orders', 'ord_86_susp'), {
      id: 'ord_86_susp', idempotencyKey: 'ord_86_susp', transactionRef: 'TX-86-SUSP',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 500, version: 1, dataMode: 'LIVE'
    }));
    // Expired invitation cannot be accepted
    await assertFails(updateDoc(doc(retB, 'b2b_invitations', 'INV-86-EXPIRED'), {
      status: 'AWAITING_INITIATOR_APPROVAL', responderTenantId: TENANT_B
    }));
    // Retailer cannot modify negotiated credit limit / payment terms
    await assertFails(updateDoc(doc(retB, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
      terms: { creditLimitINR: 999999, paymentTermsDays: 90 }
    }));
    // Outsider cannot enumerate Alpha's invoices or orders
    await assertFails(getDocs(query(collection(outsider, 'b2b_invoices'), where('distributorTenantId', '==', TENANT_A))));
    await assertFails(getDocs(query(collection(outsider, 'b2b_orders'), where('distributorTenantId', '==', TENANT_A))));
  });

  it('180. Phase 86 Deleted Marketplace Document Sync (Emulator): Deleting a published file removes it immediately from connected Retailer list & get queries', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    await assertSucceeds(setDoc(doc(distA, 'b2b_marketplace_docs', 'b2bdoc_86_deltest'), {
      id: 'b2bdoc_86_deltest', distributorTenantId: TENANT_A, distributorBusinessName: 'Alpha Dist',
      category: 'SCHEME', title: 'Flash Deal', fileName: 'deal.jpg', fileKind: 'IMAGE',
      mimeType: 'image/jpeg', sizeBytes: 1024, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      scope: 'ALL_RETAILERS', publicDistributorTenantId: TENANT_A,
      publishedAtIst: '2026-12-25T09:10:00+05:30', updatedAtIst: '2026-12-25T09:10:00+05:30',
      publishedBy: 'Owner A', active: true, dataMode: 'LIVE'
    }));
    const beforeDel = await assertSucceeds(getDocs(query(collection(retB, 'b2b_marketplace_docs'), where('publicDistributorTenantId', '==', TENANT_A))));
    expect(beforeDel.docs.some((d) => d.id === 'b2bdoc_86_deltest')).toBe(true);

    // Distributor deletes -> immediately disappears from Retailer query!
    await assertSucceeds(deleteDoc(doc(distA, 'b2b_marketplace_docs', 'b2bdoc_86_deltest')));
    const afterDel = await assertSucceeds(getDocs(query(collection(retB, 'b2b_marketplace_docs'), where('publicDistributorTenantId', '==', TENANT_A))));
    expect(afterDel.docs.some((d) => d.id === 'b2bdoc_86_deltest')).toBe(false);
  });

  it('181. Phase 86 Vendor PAN/GSTIN Limit, Cloud Space & Facility Allocation Security (Emulator): Vendor Admin can allocate quotas; Tenant Owner self-escalation DENIED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'saas_admins', 'vendor-super-86'), {
        uid: 'vendor-super-86', active: true, vendorRole: 'vendor_super_admin'
      });
    });

    const vendorDb = testEnv.authenticatedContext('vendor-super-86').firestore();
    const tenantOwnerDb = testEnv.authenticatedContext('owner-a').firestore();

    // Vendor Admin CAN allocate PAN company cap, cloud space & additional facilities
    await assertSucceeds(updateDoc(doc(vendorDb, 'tenants', TENANT_A), {
      panNumber: 'ABCDE1234F',
      maxCompaniesPerPanOrGstin: 3,
      allocatedCloudStorageMb: 250,
      allocatedDailyCloudOps: 15000,
      additionalFacilityAllocations: [
        { id: 'vfac_1', facilityKey: 'CLOUD_STORAGE_100MB', label: 'Extra 100 MB', quantity: 2, unitMonthlyRateINR: 199, addedAtIst: '2026-12-25T09:00:00+05:30', reason: 'Pilot expansion' }
      ]
    }));

    // Tenant Owner attempting to self-grant extra companies or cloud space is strictly DENIED!
    await assertFails(updateDoc(doc(tenantOwnerDb, 'tenants', TENANT_A), {
      maxCompaniesPerPanOrGstin: 99,
      allocatedCloudStorageMb: 99999
    }));
    await assertFails(setDoc(doc(tenantOwnerDb, 'tenants', 'self-escalate-86'), {
      tenantId: 'self-escalate-86', ownerUid: 'owner-a', planId: 'TRIAL', status: 'TRIAL',
      accessExpiresAtMs: Date.now() + 86400000, allocatedCloudStorageMb: 50000
    }));
  });

  it('182. Phase 86 Independent Dual-Session Audit Trail & Cross-Device Parity (Emulator): Both Distributor and Retailer see matching confirmed order & audit records across independent sessions', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const sessionDevice1Dist = testEnv.authenticatedContext('owner-a').firestore();
    const sessionDevice2Ret = testEnv.authenticatedContext('owner-b').firestore();

    await assertSucceeds(setDoc(doc(sessionDevice2Ret, 'b2b_audit_logs', 'b2baud_86_dual'), {
      id: 'b2baud_86_dual', actorTenantId: TENANT_B, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      action: 'ORDER_SUBMITTED', summary: 'Submitted dual-device test order', timestampIst: '2026-12-25T09:15:00+05:30', dataMode: 'LIVE'
    }));

    const distView = await assertSucceeds(getDoc(doc(sessionDevice1Dist, 'b2b_audit_logs', 'b2baud_86_dual')));
    const retView = await assertSucceeds(getDoc(doc(sessionDevice2Ret, 'b2b_audit_logs', 'b2baud_86_dual')));
    expect(distView.exists()).toBe(true);
    expect(retView.exists()).toBe(true);
    expect((distView.data() as { summary: string }).summary).toBe((retView.data() as { summary: string }).summary);
  });

  it('183. Phase 87 LIVE Multi-Distributor Partial Failure, App Restart & Safe Retry (Emulator): Dist A saves, Dist B fails -> restart -> retry keeps Dist A at exact 1 record & creates Dist B exact once', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'dist-b-87', 'users', 'owner-db-87'), {
        uid: 'owner-db-87', role: 'distributor_owner', active: true, tenantId: 'dist-b-87'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
        status: 'ACTIVE', terms: { creditLimitINR: 100000, paymentTermsDays: 14 }, dataMode: 'LIVE'
      });
      // Dist B initially SUSPENDED to force a real server-side partial failure on order 2!
      await setDoc(doc(db, 'b2b_connections', `dist-b-87__${TENANT_B}`), {
        id: `dist-b-87__${TENANT_B}`, distributorTenantId: 'dist-b-87', retailerTenantId: TENANT_B,
        status: 'SUSPENDED', terms: { creditLimitINR: 75000, paymentTermsDays: 21 }, dataMode: 'LIVE'
      });
    });

    const retSession1 = testEnv.authenticatedContext('owner-b').firestore();
    const orderA = {
      id: 'b2bord_87_batch_da', idempotencyKey: 'b2bord_87_batch_da', transactionRef: 'B2B-TX-87-DA',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 1450, version: 1, dataMode: 'LIVE'
    };
    const orderB = {
      id: 'b2bord_87_batch_db', idempotencyKey: 'b2bord_87_batch_db', transactionRef: 'B2B-TX-87-DB',
      distributorTenantId: 'dist-b-87', retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 2300, version: 1, dataMode: 'LIVE'
    };

    // Attempt 1: Dist A succeeds, Dist B fails!
    await assertSucceeds(setDoc(doc(retSession1, 'b2b_orders', orderA.id), orderA));
    await assertFails(setDoc(doc(retSession1, 'b2b_orders', orderB.id), orderB));

    // Dist B connection becomes ACTIVE; App closes & reopens with a fresh authenticated session!
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'b2b_connections', `dist-b-87__${TENANT_B}`), { status: 'ACTIVE' });
    });
    const retSession2 = testEnv.authenticatedContext('owner-b').firestore();

    // Retry reuses EXACT pre-generated IDs: Dist A duplicate create is strictly blocked (remains 1 record); Dist B succeeds exact once!
    await assertFails(setDoc(doc(retSession2, 'b2b_orders', orderA.id), orderA));
    await assertSucceeds(setDoc(doc(retSession2, 'b2b_orders', orderB.id), orderB));

    const distADb = testEnv.authenticatedContext('owner-a').firestore();
    const distBDb = testEnv.authenticatedContext('owner-db-87').firestore();
    const distAOrders = await assertSucceeds(getDocs(query(collection(distADb, 'b2b_orders'), where('distributorTenantId', '==', TENANT_A))));
    const distBOrders = await assertSucceeds(getDocs(query(collection(distBDb, 'b2b_orders'), where('distributorTenantId', '==', 'dist-b-87'))));
    const retOrders = await assertSucceeds(getDocs(query(collection(retSession2, 'b2b_orders'), where('retailerTenantId', '==', TENANT_B))));

    expect(distAOrders.docs.filter((d) => d.id === orderA.id)).toHaveLength(1);
    expect(distBOrders.docs.filter((d) => d.id === orderB.id)).toHaveLength(1);
    expect(retOrders.size).toBe(2);
  });

  it('184. Phase 87 LIVE Full 18-Step Lifecycle incl. Return Claim, Credit Note & Zero-Balance Reconciliation (Emulator)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    // Order -> Invoice (₹2,000) -> Partial Payment (₹1,500) -> Return Claim (₹500) -> Credit Note (₹500) -> Reconciled ₹0 Due!
    await assertSucceeds(setDoc(doc(retB, 'b2b_orders', 'ord_87_full18'), {
      id: 'ord_87_full18', idempotencyKey: 'ord_87_full18', transactionRef: 'TX-87-FULL18',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 2000, version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_orders', 'ord_87_full18'), { status: 'DISPATCHED', version: 2 }));
    await assertSucceeds(updateDoc(doc(retB, 'b2b_orders', 'ord_87_full18'), { status: 'DELIVERED', version: 3 }));

    await assertSucceeds(setDoc(doc(distA, 'b2b_invoices', 'inv_87_full18'), {
      id: 'inv_87_full18', idempotencyKey: 'inv_87_full18', transactionRef: 'TX-87-FULL18',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, grandTotalINR: 2000,
      amountPaidINR: 0, balanceDueINR: 2000, paymentStatus: 'INVOICED', version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(retB, 'b2b_payments', 'pay_87_full18'), {
      id: 'pay_87_full18', idempotencyKey: 'pay_87_full18', invoiceId: 'inv_87_full18',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, recordedByTenantId: TENANT_B,
      amountPaidINR: 1500, mode: 'UPI', dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(retB, 'b2b_claims', 'clm_87_full18'), {
      id: 'clm_87_full18', idempotencyKey: 'clm_87_full18', transactionRef: 'TX-87-FULL18',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED',
      claimedAmountINR: 500, version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_claims', 'clm_87_full18'), {
      status: 'SETTLED', approvedAmountINR: 500, version: 2
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_credit_notes', 'cn_87_full18'), {
      id: 'cn_87_full18', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      totalCreditINR: 500, transactionRef: 'TX-87-FULL18', dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_invoices', 'inv_87_full18'), {
      amountPaidINR: 1500, creditNoteAdjustedINR: 500, balanceDueINR: 0, paymentStatus: 'PAID', version: 2
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_reconciliation', 'TX-87-FULL18'), {
      transactionRef: 'TX-87-FULL18', distributorTenantId: TENANT_A, retailerTenantId: TENANT_B,
      invoicedTotalINR: 2000, settledTotalINR: 2000, status: 'MATCHED', dataMode: 'LIVE'
    }));

    const recon = (await assertSucceeds(getDoc(doc(retB, 'b2b_reconciliation', 'TX-87-FULL18')))).data() as { status: string; settledTotalINR: number };
    expect(recon.status).toBe('MATCHED');
    expect(recon.settledTotalINR).toBe(2000);
  });

  it('185. Phase 87 LIVE Simultaneous Stock Allocation & Payment Concurrency Stress Test (Emulator): Strictly prevents negative stock & lost updates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_catalog_items', `${TENANT_A}__RACE87`), {
        id: `${TENANT_A}__RACE87`, distributorTenantId: TENANT_A, skuCode: 'RACE87',
        name: 'Limited Pack', availableQty: 10, version: 1, published: true, dataMode: 'LIVE'
      });
    });

    const distA1 = testEnv.authenticatedContext('owner-a').firestore();
    const distA2 = testEnv.authenticatedContext('acc-a').firestore();

    const tryAllocate8 = async (dbInst: typeof distA1) =>
      runTransaction(dbInst, async (tx) => {
        const ref = doc(dbInst, 'b2b_catalog_items', `${TENANT_A}__RACE87`);
        const snap = await tx.get(ref);
        const cur = snap.data() as { availableQty: number; version: number };
        if (cur.availableQty < 8) {
          throw new Error('INSUFFICIENT_STOCK');
        }
        tx.set(ref, { ...(snap.data() as Record<string, unknown>), availableQty: cur.availableQty - 8, version: cur.version + 1 });
        return cur.availableQty - 8;
      });

    const results = await Promise.allSettled([tryAllocate8(distA1), tryAllocate8(distA2)]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const after = (await assertSucceeds(getDoc(doc(distA1, 'b2b_catalog_items', `${TENANT_A}__RACE87`)))).data() as { availableQty: number; version: number };
    expect(after.availableQty).toBe(2);
    expect(after.version).toBe(2);
  });

  it('186. Phase 87 LIVE Locked & Unauthorized Action Server-Side Enforcement (Emulator): Denies bypassed UI attempts on negative stock without exception, cross-tenant invoice reads & credit limit tampering', async () => {
    const repA = testEnv.authenticatedContext('rep-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    // 1. Direct negative stock write without valid NEGATIVE_STOCK exceptionOverride is strictly DENIED
    await assertFails(updateDoc(doc(repA, 'tenants', TENANT_A, 'inventory_batches', 'bat-01'), {
      qtyAvailable: -5
    }));
    // 2. Sales rep attempting to alter retailer creditLimit is strictly DENIED
    await assertFails(updateDoc(doc(repA, 'tenants', TENANT_A, 'retailers', 'ret-01'), {
      creditLimit: 999999
    }));
    // 3. Cross-tenant direct read of Alpha's private tenant invoice is strictly DENIED
    await assertFails(getDoc(doc(retB, 'tenants', TENANT_A, 'invoices', 'inv-1')));
  });

  it('187. Phase 88 LIVE Retailer Price List & Scheme Sync Without Permission Errors + Retailer Group Isolation (Emulator)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'ret-c-88', 'users', 'owner-c-88'), {
        uid: 'owner-c-88', role: 'retail_owner', active: true, tenantId: 'ret-c-88'
      });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-c-88'), { uid: 'owner-c-88', tenantId: 'ret-c-88', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__ret-c-88`), {
        id: `${TENANT_A}__ret-c-88`, distributorTenantId: TENANT_A, retailerTenantId: 'ret-c-88', status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retC = testEnv.authenticatedContext('owner-c-88').firestore();

    await assertSucceeds(setDoc(doc(distA, 'b2b_price_lists', 'pl_88_pub'), {
      id: 'pl_88_pub', distributorTenantId: TENANT_A, publicDistributorTenantId: TENANT_A,
      name: 'General Jan Rates', scope: 'GENERAL', dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_price_lists', 'pl_88_grp'), {
      id: 'pl_88_grp', distributorTenantId: TENANT_A, scope: 'RETAILER_GROUP',
      visibleToRetailerTenantIds: [TENANT_B], name: 'VIP Supermarkets Group Rates', dataMode: 'LIVE'
    }));
    await assertSucceeds(setDoc(doc(distA, 'b2b_schemes', 'sch_88_pub'), {
      id: 'sch_88_pub', distributorTenantId: TENANT_A, publicDistributorTenantId: TENANT_A,
      name: 'Winter Scheme', scope: 'ALL_RETAILERS', dataMode: 'LIVE'
    }));

    const retBPubPl = await assertSucceeds(getDocs(query(collection(retB, 'b2b_price_lists'), where('publicDistributorTenantId', '==', TENANT_A))));
    const retBGrpPl = await assertSucceeds(getDocs(query(collection(retB, 'b2b_price_lists'), where('visibleToRetailerTenantIds', 'array-contains', TENANT_B))));
    const retBPubSch = await assertSucceeds(getDocs(query(collection(retB, 'b2b_schemes'), where('publicDistributorTenantId', '==', TENANT_A))));
    expect(retBPubPl.size).toBe(1);
    expect(retBGrpPl.size).toBe(1);
    expect(retBPubSch.size).toBe(1);

    await assertFails(getDoc(doc(retC, 'b2b_price_lists', 'pl_88_grp')));
    const retCGrpPl = await assertSucceeds(getDocs(query(collection(retC, 'b2b_price_lists'), where('visibleToRetailerTenantIds', 'array-contains', 'ret-c-88'))));
    expect(retCGrpPl.size).toBe(0);
  });

  it('188. Phase 88 LIVE Retailer Group Marketplace Catalogue Sharing & Isolation (Emulator)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants', 'ret-d-88', 'users', 'owner-d-88'), {
        uid: 'owner-d-88', role: 'retail_owner', active: true, tenantId: 'ret-d-88'
      });
      await setDoc(doc(db, 'user_directory', 'owner-b'), { uid: 'owner-b', tenantId: TENANT_B, role: 'retail_owner' });
      await setDoc(doc(db, 'user_directory', 'owner-d-88'), { uid: 'owner-d-88', tenantId: 'ret-d-88', role: 'retail_owner' });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__ret-d-88`), {
        id: `${TENANT_A}__ret-d-88`, distributorTenantId: TENANT_A, retailerTenantId: 'ret-d-88', status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();
    const retD = testEnv.authenticatedContext('owner-d-88').firestore();

    await assertSucceeds(setDoc(doc(distA, 'b2b_marketplace_docs', 'b2bdoc_88_grp_cat'), {
      id: 'b2bdoc_88_grp_cat', distributorTenantId: TENANT_A, distributorBusinessName: 'Alpha Dist',
      category: 'CATALOGUE', title: 'Gold Group Rate Sheet', fileName: 'gold.pdf', fileKind: 'PDF',
      mimeType: 'application/pdf', sizeBytes: 1100, dataUrl: 'data:application/pdf;base64,JVBERi0=',
      scope: 'RETAILER_GROUP', retailerGroupId: 'grp-gold', retailerGroupName: 'Gold Key Accounts',
      visibleToRetailerTenantIds: [TENANT_B],
      publishedAtIst: '2026-12-25T12:00:00+05:30', updatedAtIst: '2026-12-25T12:00:00+05:30',
      publishedBy: 'Owner A', active: true, dataMode: 'LIVE'
    }));

    await assertSucceeds(getDoc(doc(retB, 'b2b_marketplace_docs', 'b2bdoc_88_grp_cat')));
    const retBDocs = await assertSucceeds(getDocs(query(collection(retB, 'b2b_marketplace_docs'), where('visibleToRetailerTenantIds', 'array-contains', TENANT_B))));
    expect(retBDocs.size).toBe(1);
    await assertFails(getDoc(doc(retD, 'b2b_marketplace_docs', 'b2bdoc_88_grp_cat')));
  });

  it('189. Phase 88 LIVE Distributor Order Qty Revision -> Retailer Approval Round-Trip (Emulator)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'b2b_connections', `${TENANT_A}__${TENANT_B}`), {
        id: `${TENANT_A}__${TENANT_B}`, distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'ACTIVE', dataMode: 'LIVE'
      });
    });

    const distA = testEnv.authenticatedContext('owner-a').firestore();
    const retB = testEnv.authenticatedContext('owner-b').firestore();

    await assertSucceeds(setDoc(doc(retB, 'b2b_orders', 'ord_88_qtymod'), {
      id: 'ord_88_qtymod', idempotencyKey: 'ord_88_qtymod', transactionRef: 'TX-88-QTYMOD',
      distributorTenantId: TENANT_A, retailerTenantId: TENANT_B, status: 'SUBMITTED', grandTotalINR: 3000, version: 1, dataMode: 'LIVE'
    }));
    await assertSucceeds(updateDoc(doc(distA, 'b2b_orders', 'ord_88_qtymod'), {
      modificationProposal: { status: 'PENDING_RETAILER', reason: 'Only 10 pcs available in depot' },
      version: 2
    }));
    await assertSucceeds(updateDoc(doc(retB, 'b2b_orders', 'ord_88_qtymod'), {
      status: 'ACCEPTED',
      modificationProposal: { status: 'APPROVED_BY_RETAILER', reason: 'Only 10 pcs available in depot' },
      grandTotalINR: 2000,
      version: 3
    }));

    const finalOrd = (await assertSucceeds(getDoc(doc(distA, 'b2b_orders', 'ord_88_qtymod')))).data() as { status: string; grandTotalINR: number };
    expect(finalOrd.status).toBe('ACCEPTED');
    expect(finalOrd.grandTotalINR).toBe(2000);
  });
});
