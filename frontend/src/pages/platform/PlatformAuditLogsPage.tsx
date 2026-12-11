import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ScrollText, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchPlatformAuditLogs, fetchPlatformTenants } from '../../services/api';
import { PageHeader } from '../../components/common/PageHeader';
import { FilterToolbar } from '../../components/common/FilterToolbar';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { Dropdown } from '../../components/common/Dropdown';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime as formatModalIstDateTime,
} from '../../components/common/DataViewModal';
import {
  DatePreset,
  FilterErrorBanner,
  FilterResetButton,
  TableSearchInput,
  getIstTodayStr,
  useDebouncedValue,
} from '../../components/common/FilterBar';

function formatIstDateTime(iso: string): string {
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
    return iso;
  }
}

export const PlatformAuditLogsPage: React.FC = () => {
  const todayIst = getIstTodayStr();
  const [from, setFrom] = useState(todayIst);
  const [to, setTo] = useState(todayIst);
  const [preset, setPreset] = useState<DatePreset>('today');
  const [tenant, setTenant] = useState('');
  const [action, setAction] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewingLog, setViewingLog] = useState<any | null>(null);

  const debouncedSearch = useDebouncedValue(search, 350);

  const { data: tenantsData } = useQuery({
    queryKey: ['platform-tenants-filter'],
    queryFn: () => fetchPlatformTenants({ pageSize: 100 }),
  });

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['platform-audit-logs', tenant, action, from, to, debouncedSearch, page],
    queryFn: () =>
      fetchPlatformAuditLogs({
        tenant: tenant || undefined,
        action: action === 'all' ? undefined : action,
        from,
        to,
        search: debouncedSearch || undefined,
        page,
        pageSize: 10,
      }),
    placeholderData: keepPreviousData,
  });

  const logs = data?.data || [];
  const pagination = data?.pagination || { total: 0, page: 1, pageSize: 10, totalPages: 1 };

  const handleReset = () => {
    setFrom(todayIst);
    setTo(todayIst);
    setPreset('today');
    setTenant('');
    setAction('all');
    setSearch('');
    setPage(1);
  };

  const tenantOptions = [
    { value: '', label: 'All Tenants' },
    ...(tenantsData?.data || []).map((t) => ({ value: t.id, label: t.name })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ScrollText className="w-6 h-6" />}
        title="Platform Audit Logs"
        description="Platform-wide and tenant administrative audit trail (IST)."
      />

      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleReset} />
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
              Refresh
            </button>
          </>
        }
      >
        <DateRangeFilter
          from={from}
          to={to}
          preset={preset}
          onChange={(next) => {
            setFrom(next.from);
            setTo(next.to);
            setPreset(next.preset);
            setPage(1);
          }}
        />
        <Dropdown
          ariaLabel="Filter by tenant"
          value={tenant}
          onChange={(v) => {
            setTenant(v);
            setPage(1);
          }}
          searchable
          options={tenantOptions}
        />
        <Dropdown
          ariaLabel="Filter by action"
          value={action}
          onChange={(v) => {
            setAction(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'All Actions' },
            { value: 'PLATFORM_TENANT_CREATED', label: 'Tenant Created' },
            { value: 'PLATFORM_TENANT_UPDATED', label: 'Tenant Updated' },
            { value: 'PLATFORM_TENANT_SUSPENDED', label: 'Tenant Suspended' },
            { value: 'PLATFORM_SUPERADMIN_CREATED', label: 'Super Admin Created' },
            { value: 'USER_PASSWORD_RESET', label: 'Password Reset' },
            { value: 'USER_STATUS_CHANGED', label: 'Status Changed' },
            { value: 'ROLE_CREATED', label: 'Role Created' },
          ]}
        />
        <TableSearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search actor, action, description..."
        />
      </FilterToolbar>

      <FilterErrorBanner error={error} onRetry={() => refetch()} />

      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300 border-collapse">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Time (IST)</th>
                <th className="px-4 py-3">Tenant</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    Loading platform audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                    No audit logs match the selected filters.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr
                    key={l.id}
                    tabIndex={0}
                    onClick={(e) => {
                      if (!isInteractiveRowClick(e)) setViewingLog(l);
                    }}
                    onKeyDown={(e) => handleRowKeyDown(e, () => setViewingLog(l))}
                    className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                  >
                    <td className="px-4 py-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {formatIstDateTime(l.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-200 whitespace-nowrap">
                      {l.tenant ? l.tenant.name : <span className="text-brand-400 font-semibold">Platform</span>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-white">{l.actorName}</p>
                      <p className="text-[11px] text-slate-400">{l.actorEmail}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-brand-300 whitespace-nowrap">{l.action}</td>
                    <td className="px-4 py-3 text-slate-300 max-w-md">{l.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} events)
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
      <DataViewModal
        isOpen={Boolean(viewingLog)}
        onClose={() => setViewingLog(null)}
        title={viewingLog?.action || 'Platform Audit Event'}
        subtitle={viewingLog?.actorEmail || viewingLog?.actorName}
        sections={
          viewingLog
            ? [
                {
                  title: 'Audit Details',
                  fields: [
                    { label: 'Timestamp', value: formatModalIstDateTime(viewingLog.createdAt) },
                    { label: 'Tenant', value: viewingLog.tenant ? viewingLog.tenant.name : 'Platform' },
                    { label: 'Actor Name', value: viewingLog.actorName || '—' },
                    { label: 'Actor Email', value: viewingLog.actorEmail || '—' },
                    { label: 'Action', value: viewingLog.action },
                    { label: 'Description', value: viewingLog.description || '—' },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
