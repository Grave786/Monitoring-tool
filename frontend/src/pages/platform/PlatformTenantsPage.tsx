import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  RefreshCw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { fetchPlatformTenants, PlatformTenantRow } from '../../services/api';
import { PageHeader } from '../../components/common/PageHeader';
import { FilterToolbar } from '../../components/common/FilterToolbar';
import { FilterErrorBanner, FilterResetButton, TableSearchInput, useDebouncedValue } from '../../components/common/FilterBar';
import { Dropdown } from '../../components/common/Dropdown';
import { CreateTenantModal } from '../../components/platform/CreateTenantModal';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime as formatModalIstDateTime,
} from '../../components/common/DataViewModal';

interface PlatformTenantsPageProps {
  onNavigate: (path: string) => void;
}

function formatIstDateTime(iso?: string | null): string {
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

export const PlatformTenantsPage: React.FC<PlatformTenantsPageProps> = ({ onNavigate }) => {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [sort, setSort] = useState<'org_name' | 'created_at' | 'plan' | 'status' | 'users' | 'devices'>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [viewingTenant, setViewingTenant] = useState<PlatformTenantRow | null>(null);

  const debouncedSearch = useDebouncedValue(search, 350);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-tenants', debouncedSearch, status, plan, sort, sortDir, page],
    queryFn: () =>
      fetchPlatformTenants({
        search: debouncedSearch || undefined,
        status: status || undefined,
        plan: plan || undefined,
        sort,
        sortDir,
        page,
        pageSize: 10,
      }),
    placeholderData: keepPreviousData,
  });

  const tenants = data?.data || [];
  const pagination = data?.pagination || { total: 0, page: 1, pageSize: 10, totalPages: 1 };

  const handleSort = (field: typeof sort) => {
    if (sort === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSort(field);
      setSortDir(field === 'org_name' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const handleReset = () => {
    setSearch('');
    setStatus('');
    setPlan('');
    setPage(1);
  };

  const renderLimitBar = (used: number, max: number) => {
    const pct = Math.min(100, Math.round((used / Math.max(1, max)) * 100));
    const color = pct >= 90 ? 'bg-red-500' : pct >= 75 ? 'bg-amber-500' : 'bg-brand-500';
    return (
      <div className="space-y-1 min-w-[90px]">
        <div className="flex justify-between text-[11px] font-mono text-slate-300">
          <span>{used}</span>
          <span className="text-slate-500">/ {max}</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Building2 className="w-6 h-6" />}
        title="Tenants"
        description="Manage organisations, subscription plans, capacity limits, and tenant administrators."
      />

      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleReset} />
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg gradient-brand text-xs font-semibold text-white shadow-lg shadow-brand-500/20"
            >
              <Plus className="w-4 h-4" />
              Create tenant
            </button>
          </>
        }
      >
        <TableSearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search tenant name, slug, domain..."
        />
        <Dropdown
          ariaLabel="Filter by tenant status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: '', label: 'All Statuses' },
            { value: 'active', label: 'Active' },
            { value: 'suspended', label: 'Suspended' },
            { value: 'trial', label: 'Trial' },
          ]}
        />
        <Dropdown
          ariaLabel="Filter by plan"
          value={plan}
          onChange={(v) => {
            setPlan(v);
            setPage(1);
          }}
          options={[
            { value: '', label: 'All Plans' },
            { value: 'starter', label: 'Starter' },
            { value: 'business', label: 'Business' },
            { value: 'enterprise', label: 'Enterprise' },
          ]}
        />
      </FilterToolbar>

      <FilterErrorBanner error={error} onRetry={() => refetch()} />

      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden shadow-xl">
        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300 border-collapse">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => handleSort('org_name')} className="inline-flex items-center gap-1 hover:text-white uppercase">
                    Organisation <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => handleSort('plan')} className="inline-flex items-center gap-1 hover:text-white uppercase">
                    Plan <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => handleSort('status')} className="inline-flex items-center gap-1 hover:text-white uppercase">
                    Status <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => handleSort('users')} className="inline-flex items-center gap-1 hover:text-white uppercase">
                    Users <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => handleSort('devices')} className="inline-flex items-center gap-1 hover:text-white uppercase">
                    Devices <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => handleSort('created_at')} className="inline-flex items-center gap-1 hover:text-white uppercase">
                    Created (IST) <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Last Admin Login (IST)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={8} className="px-4 py-3.5">
                      <div className="h-8 bg-slate-800/60 rounded-lg" />
                    </td>
                  </tr>
                ))
              ) : tenants.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                    No tenants match your filters.
                  </td>
                </tr>
              ) : (
                tenants.map((t: PlatformTenantRow) => (
                  <tr
                    key={t.id}
                    tabIndex={0}
                    onClick={(e) => {
                      if (!isInteractiveRowClick(e)) setViewingTenant(t);
                    }}
                    onKeyDown={(e) => handleRowKeyDown(e, () => setViewingTenant(t))}
                    className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{t.org_name || t.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {t.org_id || t.slug}
                        {t.location ? ` • ${t.location}` : ''}
                        {t.org_type ? ` • ${t.org_type}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 uppercase text-[11px] font-semibold text-slate-300">{t.plan}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                          t.status === 'active'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : t.status === 'suspended'
                            ? 'bg-red-500/10 text-red-400 border-red-500/30'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">{renderLimitBar(t.counts.users, t.limits.maxUsers)}</td>
                    <td className="px-4 py-3">{renderLimitBar(t.counts.devices, t.limits.maxDevices)}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {formatIstDateTime(t.created_at || t.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {formatIstDateTime(t.lastAdminLoginAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/platform/tenants/${t.id}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
                      >
                        <span>Manage</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-800/60">
          {tenants.map((t: PlatformTenantRow) => (
            <div key={t.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-white text-sm">{t.org_name || t.name}</p>
                  <p className="text-[11px] text-slate-400 font-mono">
                    {t.org_id || t.slug} &bull; {t.plan}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-slate-800 text-slate-200">
                  {t.status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[10px] text-slate-500 mb-1">Users</p>
                  {renderLimitBar(t.counts.users, t.limits.maxUsers)}
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 mb-1">Devices</p>
                  {renderLimitBar(t.counts.devices, t.limits.maxDevices)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(`/platform/tenants/${t.id}`)}
                className="w-full py-2 rounded-lg bg-slate-800 text-xs font-medium text-white border border-slate-700"
              >
                Manage Tenant
              </button>
            </div>
          ))}
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} tenants)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <CreateTenantModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => refetch()}
      />
      <DataViewModal
        isOpen={Boolean(viewingTenant)}
        onClose={() => setViewingTenant(null)}
        title={viewingTenant?.org_name || viewingTenant?.name || 'Tenant Details'}
        subtitle={viewingTenant?.org_id || viewingTenant?.slug}
        sections={
          viewingTenant
            ? [
                {
                  title: 'Organisation Overview',
                  fields: [
                    { label: 'Name', value: viewingTenant.org_name || viewingTenant.name },
                    { label: 'Code / Slug', value: viewingTenant.org_id || viewingTenant.slug },
                    { label: 'Plan', value: <span className="uppercase">{viewingTenant.plan}</span> },
                    { label: 'Status', value: <span className="capitalize">{viewingTenant.status}</span> },
                    { label: 'Users', value: `${viewingTenant.counts.users} / ${viewingTenant.limits.maxUsers}` },
                    { label: 'Devices', value: `${viewingTenant.counts.devices} / ${viewingTenant.limits.maxDevices}` },
                    { label: 'Last Admin Login', value: formatModalIstDateTime(viewingTenant.lastAdminLoginAt) },
                    { label: 'Created At', value: formatModalIstDateTime(viewingTenant.createdAt) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
