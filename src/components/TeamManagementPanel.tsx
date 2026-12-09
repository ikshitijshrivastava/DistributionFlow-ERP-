import React, { useState } from 'react';
import { Users, KeyRound, Copy, Ban, CheckCircle2, Plus } from 'lucide-react';
import {
  BranchWarehouse,
  StaffInviteRole,
  TenantInvite,
  UserProfile
} from '../types/domain';
import { ALLOWED_STAFF_INVITE_ROLES, generateInviteCode } from '../lib/teamCompanyEngine';
import { hasPermission, ROLE_LABELS } from '../lib/rbac';

interface Props {
  user: UserProfile;
  companyName: string;
  branches: BranchWarehouse[];
  teamMembers: UserProfile[];
  invites: TenantInvite[];
  onCreateInvite: (invite: TenantInvite) => Promise<void>;
  onRevokeInvite: (code: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const TeamManagementPanel: React.FC<Props> = ({
  user,
  companyName,
  branches,
  teamMembers,
  invites,
  onCreateInvite,
  onRevokeInvite,
  onNotify
}) => {
  const [role, setRole] = useState<StaffInviteRole>('sales_rep');
  const [branchId, setBranchId] = useState<string>(branches[0]?.id ?? 'br-hq-01');
  const [expiryDays, setExpiryDays] = useState<number>(7);
  const [creating, setCreating] = useState(false);

  if (!hasPermission(user, 'manage_team')) {
    return (
      <div className="rounded-2xl bg-white p-6 text-sm text-rose-600 shadow-sm">
        Access Denied: Only the <strong>Distributor Owner</strong> can generate Staff Invite Codes and manage team access.
      </div>
    );
  }

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const code = generateInviteCode('DF');
      const now = new Date();
      const exp = new Date(now.getTime() + Math.max(1, expiryDays) * 24 * 60 * 60 * 1000);
      const invite: TenantInvite = {
        id: code,
        code,
        tenantId: user.tenantId,
        companyName,
        role,
        branchIds: [branchId || (branches[0]?.id ?? 'br-hq-01')],
        active: true,
        createdBy: user.displayName,
        createdAt: now.toISOString(),
        expiresAt: exp.toISOString()
      };
      await onCreateInvite(invite);
      onNotify(`Invite code ${code} created for ${ROLE_LABELS[role]}. Share it with your staff member to sign up.`);
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
      onNotify(`Copied invite code ${code} to clipboard.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Generate Invite Form */}
      <form onSubmit={(e) => void handleGenerate(e)} className="rounded-2xl bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="font-semibold text-slate-900">Generate Role-Locked Staff Invite Code</h2>
            <p className="text-xs text-slate-500">
              Staff enter this code on the Sign-Up screen to join <strong>{companyName}</strong> with their exact assigned role.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-600">Assigned Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as StaffInviteRole)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-medium"
            >
              {ALLOWED_STAFF_INVITE_ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-600">Assigned Branch / Warehouse</label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
            >
              {branches.length > 0 ? (
                branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))
              ) : (
                <option value="br-hq-01">Main Warehouse (HQ-01)</option>
              )}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-600">Valid For (Days)</label>
            <input
              type="number"
              min={1}
              max={30}
              value={expiryDays}
              onChange={(e) => setExpiryDays(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-semibold"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={creating}
          className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> {creating ? 'Generating...' : 'Create Staff Invite Code'}
        </button>
      </form>

      {/* Active & Past Invites */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <h2 className="font-semibold text-slate-900">Invite Codes ({invites.length})</h2>
        {invites.length === 0 ? (
          <p className="text-xs text-slate-500">No invite codes created yet.</p>
        ) : (
          <div className="space-y-2.5">
            {invites.map((inv) => (
              <div key={inv.code} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-sm font-bold text-indigo-800">
                      {inv.code}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {ROLE_LABELS[inv.role]}
                    </span>
                    {inv.active ? (
                      <span className="flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Active
                      </span>
                    ) : (
                      <span className="text-slate-400 font-semibold">
                        {inv.usedByEmail ? `Redeemed by ${inv.usedByEmail}` : 'Revoked'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Expires: {new Date(inv.expiresAt).toLocaleDateString('en-IN')} • Created by {inv.createdBy}
                  </p>
                </div>
                {inv.active && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopy(inv.code)}
                      className="flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                    <button
                      onClick={() => void onRevokeInvite(inv.code)}
                      className="flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Ban className="h-3.5 w-3.5" /> Revoke
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Team Directory */}
      <div className="rounded-2xl bg-white p-5 shadow-sm space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Users className="h-4 w-4 text-indigo-600" /> Active Team Members ({teamMembers.length})
        </h2>
        <div className="space-y-2">
          {teamMembers.map((m) => (
            <div key={m.uid} className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs">
              <div>
                <p className="font-semibold text-slate-900">{m.displayName}</p>
                <p className="text-slate-500">{m.email}</p>
              </div>
              <span className="rounded-full bg-indigo-50 px-3 py-1 font-semibold text-indigo-700">
                {ROLE_LABELS[m.role]}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
