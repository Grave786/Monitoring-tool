import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  Save,
  ShieldAlert,
  CheckCircle2,
  UserPlus,
  KeyRound,
  Copy,
  Check,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  fetchPlatformTenantDetail,
  fetchPlatformTenantAdmins,
  updatePlatformTenant,
  createPlatformTenantAdmin,
  resetPlatformTenantAdminPassword,
  updatePlatformTenantAdminStatus,
  PlatformAdminUser,
} from '../../services/api';
import { PageHeader } from '../../components/common/PageHeader';
import { Dropdown } from '../../components/common/Dropdown';
import { FilterErrorBanner } from '../../components/common/FilterBar';

interface PlatformTenantDetailPageProps {
  tenantId: string;
  onBack: () => void;
}

function formatIst(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

export const PlatformTenantDetailPage: React.FC<PlatformTenantDetailPageProps> = ({ tenantId, onBack }) => {
  const { data: tenant, isLoading, error, refetch } = useQuery({
    queryKey: ['platform-tenant', tenantId],
    queryFn: () => fetchPlatformTenantDetail(tenantId),
  });

  const { data: admins = [], refetch: refetchAdmins } = useQuery({
    queryKey: ['platform-tenant-admins', tenantId],
    queryFn: () => fetchPlatformTenantAdmins(tenantId),
  });

  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [orgType, setOrgType] = useState('');
  const [domain, setDomain] = useState('');
  const [plan, setPlan] = useState<'starter' | 'business' | 'enterprise'>('starter');
  const [maxUsers, setMaxUsers] = useState(50);
  const [maxDevices, setMaxDevices] = useState(50);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);
  const [addAdminOpen, setAddAdminOpen] = useState(false);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);

  const [tempPwModal, setTempPwModal] = useState<{ title: string; email: string; password: string } | null>(null);
  const [copiedPw, setCopiedPw] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    setName(tenant.org_name || tenant.name || '');
    setLocation(tenant.location || '');
    setOrgType(tenant.org_type || '');
    setDomain(tenant.domain || '');
    setPlan(tenant.plan);
    setMaxUsers(tenant.limits.maxUsers);
    setMaxDevices(tenant.limits.maxDevices);
  }, [tenant]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      await updatePlatformTenant(tenantId, {
        org_name: name.trim(),
        name: name.trim(),
        location: location.trim(),
        org_type: orgType.trim(),
        domain: domain.trim(),
        plan,
        limits: { maxUsers, maxDevices },
      });
      setSaveMsg('Tenant details updated.');
      refetch();
    } catch (err: any) {
      setSaveErr(err?.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!tenant) return;
    const nextStatus = tenant.status === 'suspended' ? 'active' : 'suspended';
    try {
      await updatePlatformTenant(tenantId, { status: nextStatus });
      setConfirmSuspendOpen(false);
      refetch();
    } catch (err: any) {
      setSaveErr(err?.message || 'Failed to update tenant status.');
      setConfirmSuspendOpen(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    try {
      const res = await createPlatformTenantAdmin(tenantId, {
        fullName: newAdminName.trim(),
        email: newAdminEmail.trim().toLowerCase(),
      });
      setAddAdminOpen(false);
      setNewAdminName('');
      setNewAdminEmail('');
      setTempPwModal({
        title: 'Tenant Administrator Created',
        email: res.admin.email,
        password: res.temporaryPassword,
      });
      refetchAdmins();
      refetch();
    } catch (err: any) {
      setAdminError(err?.message || 'Failed to add admin.');
    }
  };

  const handleResetPassword = async (admin: PlatformAdminUser) => {
    try {
      const res = await resetPlatformTenantAdminPassword(tenantId, admin.id);
      setTempPwModal({
        title: 'Temporary Password Generated',
        email: admin.email,
        password: res.temporaryPassword,
      });
      refetchAdmins();
    } catch (err: any) {
      setSaveErr(err?.message || 'Failed to reset password.');
    }
  };

  const handleToggleAdminStatus = async (admin: PlatformAdminUser) => {
    setSaveErr(null);
    try {
      await updatePlatformTenantAdminStatus(
        tenantId,
        admin.id,
        admin.status === 'active' ? 'inactive' : 'active'
      );
      refetchAdmins();
      refetch();
    } catch (err: any) {
      setSaveErr(err?.message || 'Failed to update admin status.');
    }
  };

  if (isLoading) {
    return <div className="p-8 text-xs text-slate-400">Loading tenant details...</div>;
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Tenants
      </button>

      <FilterErrorBanner error={error} onRetry={() => refetch()} />

      {tenant && (
        <>
          <PageHeader
            icon={<Building2 className="w-6 h-6" />}
            title={tenant.org_name || tenant.name}
            description={`Org ID: ${tenant.org_id || tenant.slug}${tenant.location ? ` • ${tenant.location}` : ''}${tenant.org_type ? ` • ${tenant.org_type}` : ''} • Users: ${tenant.counts.users}/${tenant.limits.maxUsers} • Devices: ${tenant.counts.devices}/${tenant.limits.maxDevices}`}
            actions={
              <button
                type="button"
                onClick={() => setConfirmSuspendOpen(true)}
                className={`inline-flex items-center gap-2 h-10 px-4 rounded-lg text-xs font-semibold border transition ${
                  tenant.status === 'suspended'
                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30'
                    : 'bg-red-600/20 text-red-300 border-red-500/40 hover:bg-red-600/30'
                }`}
              >
                {tenant.status === 'suspended' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> Reactivate Tenant
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4" /> Suspend Tenant
                  </>
                )}
              </button>
            }
          />

          {saveErr && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {saveErr}
            </div>
          )}
          {saveMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
              {saveMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Editable Details */}
            <form onSubmit={handleSave} className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 space-y-4">
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">Organisation & Limits</h2>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Organisation Name (org_name)</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Location</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Organisation Type</label>
                  <input
                    type="text"
                    value={orgType}
                    onChange={(e) => setOrgType(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Domain</label>
                  <input
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Plan</label>
                  <Dropdown
                    value={plan}
                    onChange={(v) => setPlan(v as 'starter' | 'business' | 'enterprise')}
                    options={[
                      { value: 'starter', label: 'Starter' },
                      { value: 'business', label: 'Business' },
                      { value: 'enterprise', label: 'Enterprise' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Max Users</label>
                  <input
                    type="number"
                    min={1}
                    value={maxUsers}
                    onChange={(e) => setMaxUsers(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Max Devices</label>
                  <input
                    type="number"
                    min={1}
                    value={maxDevices}
                    onChange={(e) => setMaxDevices(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>

            {/* Tenant Admins */}
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
                <h2 className="text-xs font-semibold text-white uppercase tracking-wider">Tenant Administrators</h2>
                <button
                  type="button"
                  onClick={() => {
                    setAdminError(null);
                    setAddAdminOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-xs font-semibold text-white"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Admin
                </button>
              </div>

              <div className="divide-y divide-slate-800/60 flex-1">
                {admins.length === 0 ? (
                  <div className="p-6 text-xs text-slate-500">No administrators found.</div>
                ) : (
                  admins.map((a) => (
                    <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">{a.name}</p>
                        <p className="text-[11px] text-slate-400 truncate">{a.email}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Status: <strong className="text-slate-300">{a.status}</strong> &bull; Last login:{' '}
                          {formatIst(a.lastLoginAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleResetPassword(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
                        >
                          <KeyRound className="w-3 h-3" /> Reset PW
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleAdminStatus(a)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
                        >
                          {a.status === 'active' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Mini Audit Log */}
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800/80">
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider">Recent Tenant Audit Events</h2>
            </div>
            <div className="divide-y divide-slate-800/60">
              {tenant.recentAudit.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">No audit events recorded for this tenant.</div>
              ) : (
                tenant.recentAudit.map((evt) => (
                  <div key={evt.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono text-[11px] text-brand-300 mr-2">{evt.action}</span>
                      <span className="text-slate-300">{evt.description}</span>
                    </div>
                    <span className="text-[11px] text-slate-500">{formatIst(evt.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* Suspend / Reactivate Confirmation */}
      {confirmSuspendOpen &&
        tenant &&
        createPortal(
          <div
            onClick={() => setConfirmSuspendOpen(false)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
            >
              <h3 className="text-base font-bold text-white">
                {tenant.status === 'suspended' ? 'Reactivate Tenant?' : 'Suspend Tenant?'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {tenant.status === 'suspended'
                  ? `Reactivating '${tenant.name}' will restore user logins and desktop agent telemetry.`
                  : `Suspending '${tenant.name}' immediately blocks all user logins, rejects existing JWTs, and rejects agent device requests for this tenant.`}
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSuspendOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleToggleStatus}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold text-white ${
                    tenant.status === 'suspended' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-red-600 hover:bg-red-500'
                  }`}
                >
                  {tenant.status === 'suspended' ? 'Reactivate' : 'Suspend Tenant'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Add Admin Modal */}
      {addAdminOpen &&
        createPortal(
          <div
            onClick={() => setAddAdminOpen(false)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleAddAdmin}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 relative"
            >
              <button type="button" onClick={() => setAddAdminOpen(false)} className="absolute right-4 top-4 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-base font-bold text-white">Add Tenant Administrator</h3>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              {adminError && <p className="text-xs text-red-400">{adminError}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAddAdminOpen(false)} className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white">
                  Create Admin
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* One-time Temp Password Modal */}
      {tempPwModal &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="text-base font-bold text-white">{tempPwModal.title}</h3>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>Copy this password now. It will not be shown again.</span>
              </div>
              <p className="text-xs text-slate-400">
                Account: <strong className="text-white">{tempPwModal.email}</strong>
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-emerald-300 select-all">
                  {tempPwModal.password}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(tempPwModal.password);
                    setCopiedPw(true);
                    setTimeout(() => setCopiedPw(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 text-xs text-white border border-slate-700"
                >
                  {copiedPw ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPw ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setTempPwModal(null);
                    setCopiedPw(false);
                  }}
                  className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
