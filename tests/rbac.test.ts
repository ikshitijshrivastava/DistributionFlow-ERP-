import { describe, it, expect } from 'vitest';
import { hasPermission, canAccessBranch } from '../src/lib/rbac';
import { UserProfile } from '../src/types/domain';

const makeUser = (role: UserProfile['role'], branchIds = ['br-1']): UserProfile => ({
  uid: 'u1', email: 'a@b.in', displayName: 'Test', role, tenantId: 't1', branchIds, territoryIds: [], active: true
});

describe('8-Role RBAC & Branch Isolation', () => {
  it('allows distributor_owner full permissions and all branches', () => {
    const owner = makeUser('distributor_owner', []);
    expect(hasPermission(owner, 'manage_tenant')).toBe(true);
    expect(hasPermission(owner, 'view_audit_logs')).toBe(true);
    expect(canAccessBranch(owner, 'any-branch')).toBe(true);
  });

  it('restricts sales_rep from stock adjustments and audit logs', () => {
    const rep = makeUser('sales_rep', ['br-1']);
    expect(hasPermission(rep, 'manage_retailers')).toBe(true);
    expect(hasPermission(rep, 'adjust_stock')).toBe(false);
    expect(hasPermission(rep, 'view_audit_logs')).toBe(false);
    expect(canAccessBranch(rep, 'br-1')).toBe(true);
    expect(canAccessBranch(rep, 'br-2')).toBe(false);
  });
});
