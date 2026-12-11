import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchOrganisation,
  updateOrganisationDetails,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  Building2,
  Save,
  CheckCircle,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

export const OrganisationSettingsPage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const queryClient = useQueryClient();

  const { data: org } = useQuery({
    queryKey: ['organisation-current'],
    queryFn: fetchOrganisation,
  });

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (org) {
      setName(org.org_name || org.name || '');
      setDomain(org.domain || '');
    }
  }, [org]);

  const mutation = useMutation({
    mutationFn: () =>
      updateOrganisationDetails({
        name: name.trim(),
        domain: domain.trim(),
      }),
    onSuccess: () => {
      setSavedSuccess(true);
      setSaveError(null);
      queryClient.invalidateQueries({ queryKey: ['organisation-current'] });
      refreshProfile();
      setTimeout(() => setSavedSuccess(false), 3000);
    },
    onError: (err: any) => {
      setSaveError(err.message || 'Failed to save settings');
    },
  });

  const handleSave = () => {
    setSaveError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      setSaveError('Legal entity name must be between 2 and 150 characters.');
      return;
    }
    mutation.mutate();
  };

  const statusLabel =
    org?.status === 'suspended'
      ? 'Suspended'
      : org?.status === 'trial'
      ? 'Trial'
      : 'Active & Isolated';

  const statusColorClass =
    org?.status === 'suspended'
      ? 'text-rose-400'
      : org?.status === 'trial'
      ? 'text-amber-400'
      : 'text-emerald-400';

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Page Header */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
          <Building2 className="w-5 h-5 text-brand-400" />
          Organisation Settings
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Manage your legal entity identity, tenant slug, corporate domain, and subscription status.
        </p>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-xs text-emerald-300">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>Organisation settings updated successfully!</span>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Main Settings Form */}
      <div className="space-y-5">
        {/* Organisation Info Card */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-3 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-400" />
            General Identity & Subscription
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Legal Entity Name</label>
              <input
                type="text"
                disabled={!isAdmin}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Tenant Slug (Immutable)</label>
              <input
                type="text"
                disabled
                value={org?.slug || ''}
                className="w-full px-3 py-2 bg-slate-950/50 border border-slate-800/60 rounded-lg text-xs text-slate-400 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Corporate Domain</label>
              <input
                type="text"
                disabled={!isAdmin}
                placeholder="company.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Subscription Plan & Status</label>
              <div className="flex items-center gap-2 pt-1">
                <span className="px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider bg-brand-500/15 text-brand-300 border border-brand-500/30">
                  {org?.plan || 'Enterprise'} Tier
                </span>
                <span className={`text-[11px] ${statusColorClass} font-medium flex items-center gap-1`}>
                  <CheckCircle className="w-3 h-3" /> {statusLabel}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Button */}
        {isAdmin && (
          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={mutation.isPending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg gradient-brand text-xs font-semibold text-white shadow-lg shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {mutation.isPending ? 'Saving Settings...' : 'Save Settings'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
