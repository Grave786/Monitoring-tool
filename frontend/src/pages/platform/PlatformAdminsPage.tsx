import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, UserPlus, RefreshCw, Copy, Check, AlertTriangle, X } from 'lucide-react';
import {
  fetchPlatformAdmins,
  createPlatformAdmin,
  updatePlatformAdminStatus,
  PlatformAdminUser,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { PageHeader } from '../../components/common/PageHeader';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime as formatModalIstDateTime,
} from '../../components/common/DataViewModal';
import { FilterErrorBanner } from '../../components/common/FilterBar';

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

export const PlatformAdminsPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const { data: admins = [], isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-admins'],
    queryFn: fetchPlatformAdmins,
  });

  const [addOpen, setAddOpen] = useState(false);
  const [viewingAdmin, setViewingAdmin] = useState<any | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [createdPw, setCreatedPw] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    try {
      const res = await createPlatformAdmin({ fullName: fullName.trim(), email: email.trim().toLowerCase() });
      setAddOpen(false);
      setFullName('');
      setEmail('');
      setCreatedPw({ email: res.admin.email, password: res.temporaryPassword });
      refetch();
    } catch (err: any) {
      setFormErr(err?.message || 'Failed to create platform admin.');
    }
  };

  const handleToggle = async (admin: PlatformAdminUser) => {
    setActionErr(null);
    try {
      await updatePlatformAdminStatus(admin.id, admin.status === 'active' ? 'inactive' : 'active');
      refetch();
    } catch (err: any) {
      setActionErr(err?.message || 'Failed to update status.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ShieldCheck className="w-6 h-6" />}
        title="Platform Administrators"
        description="Manage super_admin accounts with access to the platform control plane."
        actions={
          <>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setFormErr(null);
                setAddOpen(true);
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg gradient-brand text-xs font-semibold text-white"
            >
              <UserPlus className="w-4 h-4" />
              Add Platform Admin
            </button>
          </>
        }
      />

      <FilterErrorBanner error={error} onRetry={() => refetch()} />
      {actionErr && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">{actionErr}</div>
      )}

      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300 border-collapse">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Login (IST)</th>
                <th className="px-4 py-3">Created (IST)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading platform administrators...
                  </td>
                </tr>
              ) : (
                admins.map((a) => {
                  const isSelf = a.id === currentUser?.id;
                  return (
                    <tr
                      key={a.id}
                      tabIndex={0}
                      onClick={(e) => {
                        if (!isInteractiveRowClick(e)) setViewingAdmin(a);
                      }}
                      onKeyDown={(e) => handleRowKeyDown(e, () => setViewingAdmin(a))}
                      className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                    >
                      <td className="px-4 py-3 font-semibold text-white">
                        {a.name}{' '}
                        {isSelf && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] bg-brand-500/20 text-brand-300 border border-brand-500/30">
                            You
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{a.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                            a.status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-red-500/10 text-red-400 border-red-500/30'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-400">{formatIst(a.lastLoginAt)}</td>
                      <td className="px-4 py-3 text-[11px] text-slate-400">{formatIst(a.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={isSelf && a.status === 'active'}
                          onClick={() => handleToggle(a)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700 disabled:opacity-40"
                        >
                          {a.status === 'active' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {addOpen &&
        createPortal(
          <div onClick={() => setAddOpen(false)} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleCreate}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 relative"
            >
              <button type="button" onClick={() => setAddOpen(false)} className="absolute right-4 top-4 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-base font-bold text-white">Add Platform Super Admin</h3>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              {formErr && <p className="text-xs text-red-400">{formErr}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white">
                  Create Super Admin
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {createdPw &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="text-base font-bold text-white">Platform Admin Created</h3>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>Copy this temporary password now. It will not be shown again.</span>
              </div>
              <p className="text-xs text-slate-400">
                Account: <strong className="text-white">{createdPw.email}</strong>
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-emerald-300 select-all">
                  {createdPw.password}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(createdPw.password);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 text-xs text-white border border-slate-700"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => setCreatedPw(null)} className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white">
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      <DataViewModal
        isOpen={Boolean(viewingAdmin)}
        onClose={() => setViewingAdmin(null)}
        title={viewingAdmin?.name || 'Platform Admin'}
        subtitle={viewingAdmin?.email}
        sections={
          viewingAdmin
            ? [
                {
                  title: 'Administrator Details',
                  fields: [
                    { label: 'Name', value: viewingAdmin.name },
                    { label: 'Email', value: viewingAdmin.email },
                    { label: 'Role', value: 'super_admin' },
                    { label: 'Status', value: <span className="capitalize">{viewingAdmin.status}</span> },
                    { label: 'Last Login', value: formatModalIstDateTime(viewingAdmin.lastLoginAt) },
                    { label: 'Created At', value: formatModalIstDateTime(viewingAdmin.createdAt) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
