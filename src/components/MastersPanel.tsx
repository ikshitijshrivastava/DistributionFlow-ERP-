import React from 'react';
import { Upload, Plus, Edit3, Phone, MessageCircle } from 'lucide-react';
import {
  BranchWarehouse,
  PrincipalCompany,
  ProductSKU,
  Retailer,
  UserProfile
} from '../types/domain';
import { hasPermission } from '../lib/rbac';
import { t } from '../lib/i18n';
import { filterRetailersForUser } from '../lib/phase16Engine';
import { formatINR, normalizeIndianPhoneForLinks } from '../lib/indianFormat';
import { BulkImportKind } from './BulkImportModal';

interface Props {
  user: UserProfile;
  lang?: import('../types/domain').AppLanguage;
  branches: BranchWarehouse[];
  retailers: Retailer[];
  principals: PrincipalCompany[];
  products: ProductSKU[];
  onOpenBulkImport: (kind: BulkImportKind) => void;
  onAddBranch: () => void;
  onEditBranch: (b: BranchWarehouse) => void;
  onAddRetailer: () => void;
  onEditRetailer: (r: Retailer) => void;
  onAddPrincipal: () => void;
  onEditPrincipal: (pr: PrincipalCompany) => void;
  onAddProduct: () => void;
  onEditProduct: (p: ProductSKU) => void;
}

export const MastersPanel: React.FC<Props> = ({
  user,
  lang = 'en',
  branches,
  retailers,
  principals,
  products,
  onOpenBulkImport,
  onAddBranch,
  onEditBranch,
  onAddRetailer,
  onEditRetailer,
  onAddPrincipal,
  onEditPrincipal,
  onAddProduct,
  onEditProduct
}) => {
  const isSalesRep = user.role === 'sales_rep';
  const canViewPrincipals = !isSalesRep && (
    user.role === 'distributor_owner' ||
    user.role === 'accountant' ||
    user.role === 'sales_manager' ||
    user.role === 'warehouse_manager'
  );
  const canViewBranches = !isSalesRep;
  const canBulkImport = !isSalesRep && (hasPermission(user, 'manage_retailers') || hasPermission(user, 'manage_products'));

  // Sales Reps see only their assigned territory retailers (zero cross-territory / supplier leaks!)
  const visibleRetailers = filterRetailersForUser(retailers, user, isSalesRep);

  return (
    <div className="space-y-6">
      {canBulkImport && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs">
          <div>
            <p className="font-bold text-indigo-900">Migrating from Tally or Excel?</p>
            <p className="text-indigo-700">Bulk import Retailers, Product SKUs, or Opening FEFO Stock Batches using validated CSV templates.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onOpenBulkImport('retailers')}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <Upload className="h-3.5 w-3.5" /> Bulk Import Retailers CSV
            </button>
            <button
              onClick={() => onOpenBulkImport('products')}
              className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50"
            >
              <Upload className="h-3.5 w-3.5" /> Bulk Import SKUs CSV
            </button>
          </div>
        </div>
      )}

      <div className={`grid gap-6 ${canViewBranches ? 'md:grid-cols-2' : 'grid-cols-1'}`}>
        {canViewBranches && (
          <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{t(lang, 'mastersBranches')} ({branches.length})</h2>
              {hasPermission(user, 'manage_branches') && (
                <button
                  onClick={onAddBranch}
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Branch
                </button>
              )}
            </div>
            {branches.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-sm">
                <div>
                  <p className="font-medium">{b.name} ({b.code})</p>
                  <p className="text-xs text-slate-500">{b.city} • State {b.stateCode} {b.gstin ? `• ${b.gstin}` : ''}</p>
                </div>
                {hasPermission(user, 'manage_branches') && (
                  <button onClick={() => onEditBranch(b)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit Branch">
                    <Edit3 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">
              {isSalesRep ? `My Territory Retailers (${visibleRetailers.length})` : `Retailers & Credit (${visibleRetailers.length})`}
            </h2>
            {hasPermission(user, 'manage_retailers') && (
              <button
                onClick={onAddRetailer}
                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Retailer
              </button>
            )}
          </div>
          {visibleRetailers.length === 0 ? (
            <p className="text-xs text-slate-500">No retailers found in your scope.</p>
          ) : (
            visibleRetailers.map((r) => {
              const waPhone = normalizeIndianPhoneForLinks(r.phone);
              return (
                <div key={r.id} className="rounded-xl border border-slate-100 p-3 text-sm space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{r.name}</p>
                      <p className="text-xs text-slate-500">{r.territory} • {r.city} (State {r.stateCode}) • {r.phone}</p>
                      {!isSalesRep && (
                        <p className="text-xs font-medium text-slate-700">
                          Due: {formatINR(r.outstandingBalance)} / Limit: {formatINR(r.creditLimit)}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <a href={`tel:+${waPhone}`} className="rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-slate-200" title="Call Retailer">
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      <a href={`https://wa.me/${waPhone}`} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100" title="WhatsApp Retailer">
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                      {hasPermission(user, 'manage_retailers') && (
                        <button onClick={() => onEditRetailer(r)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit Retailer">
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Principal Suppliers STRICTLY hidden from Sales Reps */}
      {canViewPrincipals && (
        <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{t(lang, 'mastersPrincipals')} ({principals.length})</h2>
            {hasPermission(user, 'manage_principals') && (
              <button
                onClick={onAddPrincipal}
                className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Principal
              </button>
            )}
          </div>
          {principals.length === 0 ? (
            <p className="text-xs text-slate-500">No principal suppliers added yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {principals.map((pr) => (
                <div key={pr.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{pr.name}</p>
                    <p className="text-slate-500">
                      GSTIN: <span className="font-mono">{pr.gstin}</span> • {pr.contactName} ({pr.phone}) • {pr.paymentTermsDays}d Terms
                    </p>
                  </div>
                  {hasPermission(user, 'manage_principals') && (
                    <button onClick={() => onEditPrincipal(pr)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit Principal">
                      <Edit3 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Product SKU Master */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">{t(lang, 'mastersProducts')} ({products.length})</h2>
          {hasPermission(user, 'manage_products') && (
            <button
              onClick={onAddProduct}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add SKU
            </button>
          )}
        </div>
        {products.length === 0 ? (
          <p className="text-xs text-slate-500">No product SKUs added yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {products.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{p.name}</p>
                  <p className="text-slate-500">
                    {p.skuCode} • HSN {p.hsnCode} • {p.gstRate}% GST • Sell: {formatINR(p.sellingPrice)}
                  </p>
                </div>
                {hasPermission(user, 'manage_products') && (
                  <button onClick={() => onEditProduct(p)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit SKU">
                    <Edit3 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
