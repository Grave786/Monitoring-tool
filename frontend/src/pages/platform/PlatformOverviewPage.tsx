import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Users,
  Monitor,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { fetchPlatformOverview } from '../../services/api';
import { PageHeader } from '../../components/common/PageHeader';
import { FilterErrorBanner } from '../../components/common/FilterBar';

interface PlatformOverviewPageProps {
  onNavigate: (path: string) => void;
}

function formatIstDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const PlatformOverviewPage: React.FC<PlatformOverviewPageProps> = ({ onNavigate }) => {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-overview'],
    queryFn: fetchPlatformOverview,
    refetchInterval: 30000,
  });

  const totals = data?.totals;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Building2 className="w-6 h-6" />}
        title="Platform Overview"
        description="Multi-tenant health, capacity limits, and recent organisation onboarding (IST)."
        actions={
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
            Refresh
          </button>
        }
      />

      <FilterErrorBanner error={error} onRetry={() => refetch()} />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-900/60 border border-slate-800 animate-pulse" />
          ))
        ) : (
          <>
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Total Tenants</span>
                <div className="p-2 rounded-lg bg-brand-500/10 text-brand-400">
                  <Building2 className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-white">{totals?.tenants ?? 0}</span>
                <span className="text-[11px] text-slate-400">+{totals?.newTenantsLast30Days ?? 0} in 30d</span>
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Active Tenants</span>
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-emerald-400">{totals?.activeTenants ?? 0}</span>
                <span className="text-[11px] text-slate-400">{totals?.suspendedTenants ?? 0} suspended</span>
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Total Users</span>
                <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-white">{totals?.totalUsers ?? 0}</span>
                <span className="text-[11px] text-slate-400">{totals?.activeEmployees ?? 0} active</span>
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">Devices Online (5m)</span>
                <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400">
                  <Monitor className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-cyan-400">{totals?.devicesOnlineLast5m ?? 0}</span>
                <span className="text-[11px] text-slate-400">of {totals?.pairedDevices ?? 0} paired</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Tenants */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider">Recent Tenants</h2>
            <button
              type="button"
              onClick={() => onNavigate('/platform/tenants')}
              className="inline-flex items-center gap-1 text-xs text-brand-400 hover:text-brand-300"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-800/60">
            {isLoading ? (
              <div className="p-6 text-xs text-slate-400">Loading recent tenants...</div>
            ) : !data?.recentTenants?.length ? (
              <div className="p-6 text-xs text-slate-500">No tenants found.</div>
            ) : (
              data.recentTenants.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onNavigate(`/platform/tenants/${t.id}`)}
                  className="w-full p-4 flex items-center justify-between gap-3 hover:bg-slate-800/30 transition text-left"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100 truncate">{t.org_name || t.name}</p>
                    <p className="text-[11px] text-slate-400 font-mono truncate">
                      {t.org_id || t.slug}
                      {t.location ? ` • ${t.location}` : ''}
                      {t.org_type ? ` • ${t.org_type}` : ''}
                      {` • ${t.plan}`}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                        t.status === 'active'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                          : 'bg-red-500/10 text-red-400 border border-red-500/30'
                      }`}
                    >
                      {t.status}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {(t.created_at || t.createdAt) ? formatIstDate(t.created_at || t.createdAt) : '—'}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Tenants Near Limits */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800/80 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider">Tenants Near Limits (&ge;80%)</h2>
          </div>
          <div className="divide-y divide-slate-800/60">
            {isLoading ? (
              <div className="p-6 text-xs text-slate-400">Checking capacity...</div>
            ) : !data?.tenantsNearLimits?.length ? (
              <div className="p-6 text-xs text-slate-500">All tenants are comfortably within plan limits.</div>
            ) : (
              data.tenantsNearLimits.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onNavigate(`/platform/tenants/${t.id}`)}
                  className="w-full p-4 flex items-center justify-between gap-4 hover:bg-slate-800/30 transition text-left"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100 truncate">{t.org_name || t.name}</p>
                    <p className="text-[11px] text-slate-400 font-mono">{t.org_id || t.slug}</p>
                  </div>
                  <div className="text-right text-[11px] shrink-0 space-y-0.5">
                    <p className="text-slate-300">
                      Users: <strong>{t.counts.users}</strong>/{t.limits.maxUsers}
                    </p>
                    <p className="text-slate-300">
                      Devices: <strong>{t.counts.devices}</strong>/{t.limits.maxDevices}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
