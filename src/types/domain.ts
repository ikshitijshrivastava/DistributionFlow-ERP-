export type UserRole =
  | 'distributor_owner'
  | 'sales_manager'
  | 'accountant'
  | 'warehouse_manager'
  | 'sales_rep'
  | 'delivery_exec'
  | 'retailer'
  | 'principal_admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  tenantId: string;
  branchIds: string[];
  territoryIds: string[];
  active: boolean;
}

export interface BranchWarehouse {
  id: string;
  name: string;
  code: string;
  type: 'branch' | 'warehouse' | 'both';
  city: string;
  stateCode: string;
  gstin?: string;
  active: boolean;
}

export interface PrincipalCompany {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  contactName: string;
  phone: string;
  paymentTermsDays: number;
  active: boolean;
}

export type RetailerSegment = 'A_KEY' | 'B_REGULAR' | 'C_SMALL' | 'WHOLESALE';

export interface Retailer {
  id: string;
  name: string;
  gstin?: string;
  phone: string;
  address: string;
  city: string;
  stateCode: string;
  territory: string;
  segment: RetailerSegment;
  creditLimit: number;
  outstandingBalance: number;
  active: boolean;
}

export interface ProductSKU {
  id: string;
  skuCode: string;
  barcode: string;
  name: string;
  brand: string;
  category: string;
  principalId: string;
  hsnCode: string;
  gstRate: number; // 0, 5, 12, 18, 28
  cessRate: number;
  uom: 'PCS' | 'BOX' | 'CASE' | 'KG' | 'LTR';
  mrp: number;
  purchasePrice: number;
  sellingPrice: number;
  reorderLevel: number;
  active: boolean;
}

export interface InventoryBatch {
  id: string;
  skuId: string;
  warehouseId: string;
  batchNumber: string;
  mfgDate: string;    // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  qtyAvailable: number;
  mrp: number;
  purchasePrice: number;
  sellingPrice: number;
}

export type StockMovementType =
  | 'OPENING'
  | 'PURCHASE_IN'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'DAMAGE'
  | 'EXPIRY_WRITE_OFF'
  | 'ADJUSTMENT';

export interface StockMovement {
  id: string;
  skuId: string;
  batchId: string;
  warehouseId: string;
  targetWarehouseId?: string;
  type: StockMovementType;
  quantityDelta: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}
