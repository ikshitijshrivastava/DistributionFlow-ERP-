import React, { useState } from 'react';
import { Download, Upload, Shield, Database } from 'lucide-react';
import {
  PlatformCommercialConfig,
  TenantOrganisation,
  UserProfile
} from '../types/domain';
import { buildTenantBackupPayload } from '../lib/saasEngine';
import { hasPermission } from '../lib/rbac';
import { ParsedTenantBackup, validateAndParseTenantBackup } from '../lib/phase11Engine';
import { LiveTenantUsage, TenantAccessDecision } from '../lib/ownerConsoleEngine';
import { SubscriptionLicenseWidget } from './SubscriptionLicenseWidget';

interface Props {
  user: UserProfile;
  companyName: string;
  currentTenantOrg: TenantOrganisation | null;
  usage: LiveTenantUsage;
  access: TenantAccessDecision;
  platformConfig: PlatformCommercialConfig;
  backupCollections: Record<string, unknown[]>;
  onRedeemKey: (keyCode: string) => Promise<{ ok: boolean; message: string }>;
  onRestoreBackup?: (data: Record<string, unknown[]>) => Promise<void>;
  onAudit: (action: string, entityType: string, entityId: string, summary: string) => void;
  onNotify: (msg: string) => void;
}

export const TenantBackupPanel: React.FC<Props> = ({
  user,
  companyName,
  currentTenantOrg,
  usage,
  access,
  platformConfig,
  backupCollections,
  onRedeemKey,
  onRestoreBackup,
  onAudit,
  onNotify
}) => {
  const [parsedBackup, setParsedBackup] = useState<ParsedTenantBackup | null>(null);
  const [restoring, setRestoring] = useState(false);

  if (!hasPermission(user, 'manage_saas_admin')) {
    return (
      <div className="rounded-2xl bg-white p-6 text-sm text-rose-600 shadow-sm">
        Access Denied: Workspace Backup &amp; License Management requires <strong>Distributor Owner</strong> role.
      </div>
    );
  }

  const handleDownloadBackup = () => {
    const json = buildTenantBackupPayload(user.tenantId, backupCollections);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `distributionflow-backup-${user.tenantId}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onAudit('TENANT_BACKUP_EXPORTED', 'tenant', user.tenantId, 'Exported full tenant JSON backup archive');
    onNotify('Full workspace JSON backup downloaded.');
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
      onAudit(
        'TENANT_BACKUP_RESTORED',
        'tenant',
        user.tenantId,
        `Restored ${total} record(s) from JSON backup (schema ${parsedBackup.schemaVersion})`
      );
      onNotify(`Successfully restored ${total} record(s) into ${companyName}.`);
      setParsedBackup(null);
    } finally {
      setRestoring(false);
    }
  };

  const totalLocalRecords = Object.values(backupCollections).reduce((s, arr) => s + arr.length, 0);

  return (
    <div className="space-y-6">
      {/* Own Workspace Subscription Plan & License Key Redemption */}
      <SubscriptionLicenseWidget
        org={currentTenantOrg}
        companyName={companyName}
        tenantId={user.tenantId}
        usage={usage}
        access={access}
        platformConfig={platformConfig}
        onRedeemKey={onRedeemKey}
      />

      {/* Own Workspace Backup & Disaster Recovery */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">Workspace Backup &amp; Disaster Recovery</h2>
              <p className="text-slate-500">
                Portable JSON archive of <strong>{companyName}</strong> ({totalLocalRecords} total records across {Object.keys(backupCollections).length} ledgers)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <Download className="h-4 w-4" /> Export Full JSON Backup
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800">
              <Upload className="h-4 w-4" /> Restore from JSON
              <input type="file" accept=".json,application/json" onChange={handleBackupFileSelect} className="hidden" />
            </label>
          </div>
        </div>

        {parsedBackup && (
          <div
            className={`rounded-xl border p-4 space-y-2.5 ${
              parsedBackup.valid
                ? 'border-indigo-200 bg-indigo-50 text-indigo-950'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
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
                <button onClick={() => setParsedBackup(null)} className="font-semibold underline">
                  Dismiss
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <p>
            Your business records are strictly isolated under Tenant ID <strong className="font-mono">{user.tenantId}</strong>. Backups include only your own workspace data and never mix records from other distributors.
          </p>
        </div>
      </div>
    </div>
  );
};
