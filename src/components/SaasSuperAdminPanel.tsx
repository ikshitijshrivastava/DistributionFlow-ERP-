import React, { useState } from 'react';
import { Crown, Plus, Download, Upload, CheckCircle2, AlertTriangle, Shield } from 'lucide-react';
import { SubscriptionPlanId, TenantOrganisation, UserProfile } from '../types/domain';
import { buildTenantBackupPayload, checkTenantQuotas, SAAS_PLANS } from '../lib/saasEngine';
import { formatINR, isValidGSTIN } from '../lib/indianFormat';
import { hasPermission } from '../lib/rbac';
import { ParsedTenantBackup, validateAndParseTenantBackup } from '../lib/phase11Engine';

interface Props {
  user: UserProfile;
  organisations: TenantOrganisation[];
  setOrganisations: React.Dispatch<React.SetStateAction<TenantOrganisation[]>>;
  backupCollections: Record<string, unknown[]>;
  onRestoreBackup?: (data: Record<string, unknown[]>) => Promise<void>;
  onAudit: (action: string, entityType: string, entityId: string, summary: string) => void;
  onNotify: (msg: string) => void;
}

export const SaasSuperAdminPanel: React.FC<Props> = ({
  user, organisations, setOrganisations, backupCollections, onRestoreBackup, onAudit, onNotify
}) => {
  const [newName, setNewName] = useState('');
  const [newGstin, setNewGstin] = useState('29AABCT1234R1Z5');
  const [newEmail, setNewEmail] = useState('');
  const [newPlan, setNewPlan] = useState<SubscriptionPlanId>('TRIAL');
  const [parsedBackup, setParsedBackup] = useState<ParsedTenantBackup | null>(null);
  const [restoring, setRestoring] = useState(false);

  if (!hasPermission(user, 'manage_saas_admin')) {
    return (
      <div className="rounded-2xl bg-white p-6 text-sm text-rose-600 shadow-sm">
        Access Denied: SaaS Super-Admin &amp; Tenant Backup requires <strong>Owner / Admin</strong> role.
      </div>
    );
  }

  const handleOnboardOrg = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    if (!isValidGSTIN(newGstin)) {
      onNotify('Invalid Indian GSTIN format. Please check the 15-character GSTIN.');
      return;
    }

    const org: TenantOrganisation = {
      tenantId: `tenant-${Date.now().toString(36)}`,
      companyName: newName.trim(),
      gstin: newGstin.trim().toUpperCase(),
      stateCode: newGstin.trim().slice(0, 2),
      ownerEmail: newEmail.trim(),
      planId: newPlan,
      status: newPlan === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
      activeUsersCount: 1,
      warehousesCount: 1,
      monthlyInvoicesCount: 0,
      createdAt: new Date().toISOString().slice(0, 10)
    };

    setOrganisations((prev) => [org, ...prev]);
    setNewName('');
    setNewEmail('');
    onAudit('SAAS_ORG_ONBOARDED', 'tenant', org.tenantId, `Onboarded ${org.companyName} on ${org.planId} plan`);
    onNotify(`Onboarded ${org.companyName} (${org.tenantId}) on ${org.planId} plan.`);
  };

  const handlePlanChange = (tenantId: string, planId: SubscriptionPlanId) => {
    setOrganisations((prev) =>
      prev.map((o) => (o.tenantId === tenantId ? { ...o, planId, status: 'ACTIVE' } : o))
    );
    onAudit('SAAS_PLAN_UPDATED', 'tenant', tenantId, `Updated subscription plan to ${planId}`);
    onNotify(`Updated ${tenantId} to ${SAAS_PLANS[planId].name}.`);
  };

  const handleDownloadBackup = () => {
    const json = buildTenantBackupPayload(user.tenantId, backupCollections);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `distributionflow-backup-${user.tenantId}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onAudit('TENANT_BACKUP_EXPORTED', 'tenant', user.tenantId, 'Downloaded full tenant JSON backup');
    onNotify('Downloaded full tenant JSON backup archive.');
  };

  const handleBackupFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = validateAndParseTenantBackup(String(reader.result ?? ''));
      setParsedBackup(parsed);
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!parsedBackup?.valid || !onRestoreBackup) return;
    setRestoring(true);
    try {
      await onRestoreBackup(parsedBackup.data);
      const total = Object.values(parsedBackup.recordCounts).reduce((s, n) => s + n, 0);
      onAudit('TENANT_BACKUP_RESTORED', 'tenant', user.tenantId, `Restored ${total} record(s) from JSON backup (schema ${parsedBackup.schemaVersion})`);
      onNotify(`Successfully restored ${total} record(s) from backup archive.`);
      setParsedBackup(null);
    } finally {
      setRestoring(false);
    }
  };

  const mrr = organisations
    .filter((o) => o.status === 'ACTIVE')
    .reduce((sum, o) => sum + SAAS_PLANS[o.planId].monthlyPriceINR, 0);

  return (
    <div className="space-y-6">
      {/* SaaS KPIs */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-xs text-slate-500">Total Organisations</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{organisations.length}</p>
        </div>
        <div className="rounded-2xl bg-indigo-50 p-4 shadow-sm">
          <p className="text-xs text-indigo-700">Estimated MRR</p>
          <p className="mt-1 text-xl font-bold text-indigo-900">{formatINR(mrr)}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs text-emerald-700">Active / Paid Tenants</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">
            {organisations.filter((o) => o.status === 'ACTIVE').length}
          </p>
        </div>
        <div className="flex flex-col justify-between gap-1.5 rounded-2xl bg-slate-900 p-4 text-white shadow-sm">
          <p className="text-xs text-slate-300">Backup &amp; Disaster Recovery</p>
          <button
            onClick={handleDownloadBackup}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700">
            <Upload className="h-3.5 w-3.5" /> Restore JSON
            <input type="file" accept=".json,application/json" onChange={handleBackupFileSelect} className="hidden" />
          </label>
        </div>
      </div>

      {parsedBackup && (
        <div className={`rounded-2xl border p-4 text-xs space-y-2.5 ${parsedBackup.valid ? 'border-indigo-200 bg-indigo-50 text-indigo-950' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {parsedBackup.valid ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">
                  Backup Archive Verified (Schema {parsedBackup.schemaVersion} • Source: {parsedBackup.sourceTenantId ?? 'Unknown'})
                </p>
                <div className="flex gap-2">
                  <button
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {restoring ? 'Restoring...' : 'Confirm & Restore Now'}
                  </button>
                  <button
                    onClick={() => setParsedBackup(null)}
                    className="rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(parsedBackup.recordCounts).map(([k, count]) => (
                  <span key={k} className="rounded bg-white px-2 py-0.5 font-mono text-[11px]">
                    {k}: <strong>{count}</strong>
                  </span>
                ))}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between">
              <span>{parsedBackup.error}</span>
              <button onClick={() => setParsedBackup(null)} className="font-semibold underline">Dismiss</button>
            </div>
          )}
        </div>
      )}

      {/* Onboard New Distributor Organisation */}
      <form onSubmit={handleOnboardOrg} className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Crown className="h-4 w-4 text-indigo-600" /> Onboard New Distributor Organisation
        </h2>
        <div className="grid gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Distributor Company Name"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <input
            type="text"
            required
            value={newGstin}
            onChange={(e) => setNewGstin(e.target.value)}
            placeholder="15-Digit GSTIN"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
          />
          <input
            type="email"
            required
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="Owner Email"
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
          <select
            value={newPlan}
            onChange={(e) => setNewPlan(e.target.value as SubscriptionPlanId)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
          >
            {Object.values(SAAS_PLANS).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({formatINR(p.monthlyPriceINR)}/mo)
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" /> Provision Tenant Workspace
        </button>
      </form>

      {/* Tenant Directory & Quota Diagnostics */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Shield className="h-4 w-4 text-emerald-600" /> Multi-Tenant Directory &amp; Usage Diagnostics
        </h2>
        <div className="space-y-3">
          {organisations.map((org) => {
            const quota = checkTenantQuotas(org);
            const plan = SAAS_PLANS[org.planId];
            return (
              <div key={org.tenantId} className="rounded-xl border border-slate-100 p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{org.companyName}</p>
                    <p className="text-slate-500">
                      ID: <span className="font-mono">{org.tenantId}</span> • GSTIN: {org.gstin} • {org.ownerEmail}
                    </p>
                  </div>
                  <select
                    value={org.planId}
                    onChange={(e) => handlePlanChange(org.tenantId, e.target.value as SubscriptionPlanId)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-indigo-700"
                  >
                    {Object.values(SAAS_PLANS).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-4 text-slate-600">
                  <span>Users: <strong>{org.activeUsersCount}/{plan.maxUsers}</strong></span>
                  <span>Warehouses: <strong>{org.warehousesCount}/{plan.maxWarehouses}</strong></span>
                  <span>Invoices/mo: <strong>{org.monthlyInvoicesCount}/{plan.maxMonthlyInvoices}</strong></span>
                  <span className={quota.withinLimits ? 'flex items-center gap-1 text-emerald-700 font-semibold' : 'flex items-center gap-1 text-rose-700 font-semibold'}>
                    {quota.withinLimits ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                    {quota.withinLimits ? 'Healthy' : quota.warnings[0]}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
