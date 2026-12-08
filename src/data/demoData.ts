import { BranchWarehouse, PrincipalCompany, Retailer, ProductSKU, InventoryBatch, AuditLog } from '../types/domain';

export const DEMO_BRANCHES: BranchWarehouse[] = [
  { id: 'br-blr-01', name: 'Bengaluru Central Warehouse', code: 'BLR-HQ', type: 'both', city: 'Bengaluru', stateCode: '29', gstin: '29AABCU9603R1ZM', active: true },
  { id: 'br-mys-02', name: 'Mysuru Regional Depot', code: 'MYS-02', type: 'warehouse', city: 'Mysuru', stateCode: '29', active: true }
];

export const DEMO_PRINCIPALS: PrincipalCompany[] = [
  { id: 'pr-01', name: 'Hindustan Consumer Goods Ltd', gstin: '27AAACH1111A1Z5', stateCode: '27', contactName: 'Rajesh Kulkarni', phone: '9820112233', paymentTermsDays: 21, active: true },
  { id: 'pr-02', name: 'Deccan Beverages Pvt Ltd', gstin: '29AABCD2222B1Z9', stateCode: '29', contactName: 'Suresh Nair', phone: '9845099887', paymentTermsDays: 14, active: true }
];

export const DEMO_RETAILERS: Retailer[] = [
  { id: 'ret-01', name: 'Sri Venkateshwara Super Mart', gstin: '29AABCS1234F1Z2', phone: '9845123456', address: '12th Main, Indiranagar', city: 'Bengaluru', stateCode: '29', territory: 'BLR-East', segment: 'A_KEY', creditLimit: 250000, outstandingBalance: 84500, active: true },
  { id: 'ret-02', name: 'Lakshmi Kirana & General Stores', phone: '9900112244', address: '4th Cross, Jayanagar', city: 'Bengaluru', stateCode: '29', territory: 'BLR-South', segment: 'B_REGULAR', creditLimit: 75000, outstandingBalance: 18200, active: true }
];

export const DEMO_PRODUCTS: ProductSKU[] = [
  { id: 'sku-01', skuCode: 'HCG-SOAP-100', barcode: '8901030865432', name: 'FreshGlow Bath Soap 100g (Pack of 4)', brand: 'FreshGlow', category: 'Personal Care', principalId: 'pr-01', hsnCode: '34011190', gstRate: 18, cessRate: 0, uom: 'BOX', mrp: 160, purchasePrice: 118, sellingPrice: 134, reorderLevel: 50, active: true },
  { id: 'sku-02', skuCode: 'DBV-MANGO-200', barcode: '8902080112233', name: 'Deccan Mango Nectar 200ml (Case of 24)', brand: 'Deccan', category: 'Beverages', principalId: 'pr-02', hsnCode: '22029920', gstRate: 12, cessRate: 0, uom: 'CASE', mrp: 480, purchasePrice: 365, sellingPrice: 410, reorderLevel: 40, active: true }
];

export const DEMO_BATCHES: InventoryBatch[] = [
  { id: 'bat-01', skuId: 'sku-01', warehouseId: 'br-blr-01', batchNumber: 'FG26A01', mfgDate: '2026-01-15', expiryDate: '2027-01-15', qtyAvailable: 35, mrp: 160, purchasePrice: 118, sellingPrice: 134 },
  { id: 'bat-02', skuId: 'sku-01', warehouseId: 'br-blr-01', batchNumber: 'FG26B09', mfgDate: '2026-06-01', expiryDate: '2027-06-01', qtyAvailable: 120, mrp: 160, purchasePrice: 118, sellingPrice: 134 },
  { id: 'bat-03', skuId: 'sku-02', warehouseId: 'br-blr-01', batchNumber: 'DM26C04', mfgDate: '2026-07-10', expiryDate: '2027-01-10', qtyAvailable: 28, mrp: 480, purchasePrice: 365, sellingPrice: 410 }
];

export const DEMO_AUDIT_LOGS: AuditLog[] = [
  { id: 'aud-01', actorUid: 'demo-owner', actorName: 'Anand Sharma', actorRole: 'distributor_owner', action: 'SYSTEM_INIT', entityType: 'tenant', entityId: 'demo-tenant', summary: 'Initialized Phase 1 Distributor Masters & FEFO Inventory Ledger', createdAt: new Date().toISOString() }
];
