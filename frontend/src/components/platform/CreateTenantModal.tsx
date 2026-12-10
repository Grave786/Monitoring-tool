import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Building2, UserPlus, CheckCircle2, Copy, Check, AlertTriangle, Loader2 } from 'lucide-react';
import { createPlatformTenant } from '../../services/api';
import { Dropdown } from '../common/Dropdown';

interface CreateTenantModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

const PLAN_LIMITS: Record<'starter' | 'business' | 'enterprise', { maxUsers: number; maxDevices: number }> = {
  starter: { maxUsers: 25, maxDevices: 25 },
  business: { maxUsers: 100, maxDevices: 100 },
  enterprise: { maxUsers: 500, maxDevices: 500 },
};

function slugify(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

export const CreateTenantModal: React.FC<CreateTenantModalProps> = ({ isOpen, onClose, onCreated }) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [location, setLocation] = useState('');
  const [orgType, setOrgType] = useState('');
  const [domain, setDomain] = useState('');
  const [plan, setPlan] = useState<'starter' | 'business' | 'enterprise'>('starter');
  const [maxUsers, setMaxUsers] = useState(25);
  const [maxDevices, setMaxDevices] = useState(25);

  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [autoGeneratePw, setAutoGeneratePw] = useState(true);
  const [tempPassword, setTempPassword] = useState('');

  const [createdResult, setCreatedResult] = useState<{ tenantName: string; adminEmail: string; tempPassword: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setName('');
    setSlug('');
    setSlugEdited(false);
    setLocation('');
    setOrgType('');
    setDomain('');
    setPlan('starter');
    setMaxUsers(25);
    setMaxDevices(25);
    setAdminName('');
    setAdminEmail('');
    setAutoGeneratePw(true);
    setTempPassword('');
    setCreatedResult(null);
    setCopied(false);
    setError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handlePlanChange = (nextPlan: string) => {
    const p = nextPlan as 'starter' | 'business' | 'enterprise';
    setPlan(p);
    setMaxUsers(PLAN_LIMITS[p].maxUsers);
    setMaxDevices(PLAN_LIMITS[p].maxDevices);
  };

  const handleNext = () => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Organisation name must be at least 2 characters.');
      return;
    }
    if (!/^[a-z0-9-]{2,50}$/.test(slug.trim())) {
      setError('Slug must be 2–50 lowercase letters, numbers, or hyphens.');
      return;
    }
    if (maxUsers < 1 || maxDevices < 1) {
      setError('Limits must be at least 1.');
      return;
    }
    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (adminName.trim().length < 2) {
      setError('Administrator name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setError('Please enter a valid administrator email.');
      return;
    }
    if (!autoGeneratePw && tempPassword.length < 8) {
      setError('Temporary password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await createPlatformTenant({
        org_name: name.trim(),
        org_id: slug.trim().toLowerCase(),
        location: location.trim() || undefined,
        org_type: orgType.trim() || undefined,
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        domain: domain.trim() || undefined,
        plan,
        limits: { maxUsers, maxDevices },
        admin: { fullName: adminName.trim(), email: adminEmail.trim().toLowerCase() },
        tempPassword: autoGeneratePw ? undefined : tempPassword,
      });
      setCreatedResult({
        tenantName: res.tenant.org_name || res.tenant.name,
        adminEmail: res.admin.email,
        tempPassword: res.temporaryPassword,
      });
      setStep(3);
      onCreated();
    } catch (err: any) {
      setError(err?.message || 'Failed to create tenant.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!createdResult) return;
    try {
      await navigator.clipboard.writeText(createdResult.tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return createPortal(
    <div
      onClick={() => !loading && onClose()}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-tenant-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative space-y-5"
      >
        <button
          type="button"
          onClick={() => !loading && onClose()}
          aria-label="Close modal"
          className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div>
          <h3 id="create-tenant-title" className="text-base font-bold text-white flex items-center gap-2">
            {step === 3 ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : step === 1 ? (
              <Building2 className="w-5 h-5 text-brand-400" />
            ) : (
              <UserPlus className="w-5 h-5 text-brand-400" />
            )}
            {step === 3 ? 'Tenant Created' : 'Create New Tenant'}
          </h3>
          {step < 3 && (
            <p className="text-xs text-slate-400 mt-1">
              Step {step} of 2: {step === 1 ? 'Organisation details & limits' : 'First administrator'}
            </p>
          )}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Organisation Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugEdited) setSlug(slugify(e.target.value));
                }}
                placeholder="Acme Corporation"
                className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Org ID / Slug</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(slugify(e.target.value));
                  }}
                  placeholder="acme-corp"
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Location (Optional)</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Jaipur"
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Org Type (Optional)</label>
                <input
                  type="text"
                  value={orgType}
                  onChange={(e) => setOrgType(e.target.value)}
                  placeholder="IT"
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Domain (Optional)</label>
                <input
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="acme.com"
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Plan</label>
                <Dropdown
                  value={plan}
                  onChange={handlePlanChange}
                  options={[
                    { value: 'starter', label: 'Starter' },
                    { value: 'business', label: 'Business' },
                    { value: 'enterprise', label: 'Enterprise' },
                  ]}
                />
              </div>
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

            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white"
              >
                Next: First Admin
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Administrator Full Name</label>
              <input
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Jane Smith"
                className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Administrator Email</label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@acme.com"
                className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-brand-500"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGeneratePw}
                onChange={(e) => setAutoGeneratePw(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-brand-500"
              />
              <span>Generate a strong temporary password automatically</span>
            </label>

            {!autoGeneratePw && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Temporary Password</label>
                <input
                  type="text"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="w-full h-10 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-brand-500"
                />
              </div>
            )}

            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                {error}
              </p>
            )}

            <div className="flex justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white disabled:opacity-60"
              >
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{loading ? 'Creating...' : 'Create Tenant'}</span>
              </button>
            </div>
          </form>
        )}

        {step === 3 && createdResult && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p>
                Copy this temporary password now. It will <strong>not</strong> be shown again. The administrator must change it on first login.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <p className="text-slate-400">
                Tenant: <strong className="text-white">{createdResult.tenantName}</strong>
              </p>
              <p className="text-slate-400">
                Admin Email: <strong className="text-white">{createdResult.adminEmail}</strong>
              </p>
              <div className="pt-2">
                <p className="text-[11px] text-slate-400 mb-1">Temporary Password</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-300 select-all">
                    {createdResult.tempPassword}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white border border-slate-700"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
