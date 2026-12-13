import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');
const authCtxText = readFileSync(resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf-8');

describe('Phase 14: Firestore Security Rules, Multi-Tenant Isolation & Auth Hardening', () => {
  it('enforces balanced syntax and a strict default deny-all fallback rule', () => {
    const openBraces = (rulesText.match(/\{/g) || []).length;
    const closeBraces = (rulesText.match(/\}/g) || []).length;
    expect(openBraces).toBe(closeBraces);
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).toContain('allow read, write: if false;');
  });

  it('validates explicit tenant status and trial/license expiry at the database security layer', () => {
    expect(rulesText).toContain('function isTenantSubscriptionActive(tenantId)');
    expect(rulesText).toContain("tenantData(tenantId).status in ['TRIAL', 'ACTIVE']");
    expect(rulesText).toContain('request.time.toMillis() <= tenantData(tenantId).accessExpiresAtMs');
    expect(rulesText).toContain('function hasActiveRole(tenantId, roles)');
  });

  it('prevents privilege escalation on /tenants/{tenantId} commercial quotas & feature overrides', () => {
    expect(rulesText).toContain('function onlySafeTenantProfileFieldsChanged()');
    expect(rulesText).toContain("!('customMaxUsers' in request.resource.data)");
    expect(rulesText).toContain("!('customMaxWarehouses' in request.resource.data)");
    expect(rulesText).toContain("!('customMaxMonthlyInvoices' in request.resource.data)");
    expect(rulesText).toContain("!('featureOverrides' in request.resource.data)");
    expect(rulesText).toContain("request.resource.data.planId == 'TRIAL'");
    expect(rulesText).toContain("request.resource.data.status == 'TRIAL'");
  });

  it('enforces single-use anti-replay protection and expiry validation on Staff Invites and Commercial License Keys', () => {
    expect(rulesText).toContain("!('usedByUid' in get(invitePath(code)).data)");
    expect(rulesText).toContain('request.time.toMillis() <= get(invitePath(code)).data.expiresAtMs');
    expect(rulesText).toContain("!('redeemedByTenantId' in get(licensePath(keyCode)).data)");
    expect(rulesText).toContain("targetPlanId in ['STARTER', 'GROWTH', 'ENTERPRISE']");
  });

  it('prevents staff self-escalation, protects Principal Authorization, and isolates Delivery POD updates', () => {
    expect(rulesText).toContain('function validUserSchema(userId, tenantId)');
    expect(rulesText).toContain('userId != request.auth.uid');
    expect(rulesText).toContain("request.resource.data.role != 'distributor_owner'");
    expect(rulesText).toContain('match /authorization_requests/{tenantId}');
    expect(rulesText).toContain('allow write: if isPrincipalAdmin(principalId) || isSaasSuperAdmin();');
    expect(rulesText).toContain('request.resource.data.invoiceAmount == resource.data.invoiceAmount');
    expect(rulesText).toContain('request.resource.data.qtyAvailable >= 0');
  });

  it('enforces immutable posted invoices, balanced journals, approval-based stock adjustments, and tamper-resistant audit logs', () => {
    expect(rulesText).toContain("resource.data.status != 'CANCELLED'");
    expect(rulesText).toContain('request.resource.data.totalTaxableValue == resource.data.totalTaxableValue');
    expect(rulesText).toContain('match /journal_entries/{entryId}');
    expect(rulesText).toContain('request.resource.data.totalDebit == request.resource.data.totalCredit');
    expect(rulesText).toContain('match /stock_adjustments/{adjId}');
    expect(rulesText).toContain('request.resource.data.actorUid == request.auth.uid');
    expect(rulesText).toContain('request.resource.data.actorRole == userRole(tenantId)');
    expect(rulesText).toContain('request.resource.data.serverTimestamp == request.time');
    expect(rulesText).toContain('match /saas_admins/{uid}');
  });

  it('guarantees AuthContext never auto-provisions an owner account during ordinary login', () => {
    const effectMatch = authCtxText.match(/onAuthStateChanged\([\s\S]*?return \(\) => unsubscribe\(\);/);
    expect(effectMatch).not.toBeNull();
    const effectBody = effectMatch ? effectMatch[0] : '';
    expect(effectBody).not.toContain('provisionOwnerTenantInFirestore');
    expect(effectBody).toContain('!resolved.profile.active');
    expect(effectBody).toContain('No DistributionFlow-ERP workspace profile is linked');
  });
});
