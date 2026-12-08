import { UserProfile, UserRole } from '../types/domain';

export type Permission =
  | 'manage_tenant'
  | 'manage_branches'
  | 'manage_retailers'
  | 'manage_principals'
  | 'manage_products'
  | 'adjust_stock'
  | 'view_audit_logs'
  | 'view_inventory';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  distributor_owner: [
    'manage_tenant', 'manage_branches', 'manage_retailers', 'manage_principals',
    'manage_products', 'adjust_stock', 'view_audit_logs', 'view_inventory'
  ],
  sales_manager: ['manage_retailers', 'manage_principals', 'manage_products', 'view_inventory'],
  accountant: ['manage_retailers', 'manage_principals', 'view_audit_logs', 'view_inventory'],
  warehouse_manager: ['manage_branches', 'manage_products', 'adjust_stock', 'view_inventory'],
  sales_rep: ['manage_retailers', 'view_inventory'],
  delivery_exec: ['view_inventory'],
  retailer: ['view_inventory'],
  principal_admin: ['view_inventory']
};

export function hasPermission(user: UserProfile | null, permission: Permission): boolean {
  if (!user || !user.active) return false;
  return ROLE_PERMISSIONS[user.role]?.includes(permission) ?? false;
}

export function canAccessBranch(user: UserProfile | null, branchId: string): boolean {
  if (!user || !user.active) return false;
  if (user.role === 'distributor_owner') return true;
  return user.branchIds.includes(branchId) || user.branchIds.includes('*');
}
