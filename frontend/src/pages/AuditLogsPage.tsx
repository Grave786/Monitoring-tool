import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Download,
  Calendar,
  Search,
  Filter,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  Layers,
  Terminal,
} from 'lucide-react';
import {
  fetchAuditLogs,
  exportAuditLogsCSV,
  AuditLogItem,
} from '../services/api';
import { Dropdown } from '../components/common/Dropdown';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime,
} from '../components/common/DataViewModal';

const AUDIT_ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN_SUCCESS: 'App Login',
  AUTH_LOGIN_FAILED: 'Login Failed',
  AUTH_LOGOUT: 'App Logout',
  AGENT_APP_STARTED: 'Agent App Started',
  DEVICE_PAIRED: 'Device Paired',
  ATTENDANCE_EXPORTED: 'Attendance Exported',
};

export const AuditLogsPage: React.FC = () => {
  const [category, setCategory] = useState<string>('all');
  const [severity, setSeverity] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [viewingLog, setViewingLog] = useState<any | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [inspectItem, setInspectItem] = useState<AuditLogItem | null>(null);

  const {
    data: auditData,
    isLoading,
    isRefetching,
    refetch,
    error,
  } = useQuery({
    queryKey: ['audit-logs', category, severity, searchTerm, startDate, endDate, page],
    queryFn: () =>
      fetchAuditLogs({
        category: category === 'all' ? undefined : category,
        severity: severity === 'all' ? undefined : severity,
        search: searchTerm || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit: 10,
      }),
  });

  const handleExportCSV = async () => {
    try {
      setIsExporting(true);
      await exportAuditLogsCSV({
        category: category === 'all' ? undefined : category,
        severity: severity === 'all' ? undefined : severity,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
    } catch (err: any) {
      alert(`Export failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsExporting(false);
    }
  };

  const stats = auditData?.stats || {
    totalAllTime: 0,
    info: 0,
    warning: 0,
    critical: 0,
  };

  const getSeverityBadge = (sev?: string) => {
    switch (String(sev ?? '').toLowerCase()) {
      case 'critical':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-400 border border-rose-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
            Critical
          </span>
        );
      case 'warning':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <AlertTriangle className="w-3 h-3" />
            Warning
          </span>
        );
      case 'info':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-400 border border-blue-500/30">
            <ShieldCheck className="w-3 h-3" />
            Info
          </span>
        );
    }
  };

  const getCategoryColor = (cat?: string) => {
    switch (String(cat ?? '').toLowerCase()) {
      case 'authentication':
        return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
      case 'user_management':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'policy':
        return 'text-purple-400 bg-purple-500/10 border-purple-500/20';
      case 'device':
        return 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20';
      case 'monitoring':
        return 'text-blue-400 bg-blue-500/10 border-blue-500/20';
      case 'security':
        return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
      default:
        return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Bar */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between">
          <span>Failed to load audit logs. Please check your permissions or network connection.</span>
          <button onClick={() => refetch()} className="underline hover:text-white">Retry</button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800 backdrop-blur-sm">
        <div>
          <div className="flex items-center gap-2 text-brand-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <ScrollText className="w-4 h-4" />
            <span>Regulatory Compliance & Anti-Tampering</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">Enterprise Administrative Audit Trails</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Immutable chronicle of administrative interventions, role elevations, policy modifications, and security events
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleExportCSV}
            disabled={isExporting}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition-all shadow-md shadow-brand-600/20 disabled:opacity-50"
          >
            <Download className={`w-3.5 h-3.5 ${isExporting ? 'animate-bounce' : ''}`} />
            <span>{isExporting ? 'Exporting...' : 'Export Audit CSV'}</span>
          </button>

          <button
            onClick={() => refetch()}
            disabled={isLoading || isRefetching}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-all border border-slate-700"
            title="Refresh Audit Logs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Audit Stats KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Records */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Audit Events</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <ScrollText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">{stats.totalAllTime}</span>
            <span className="text-xs text-slate-500">logged</span>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            Immutable tenant action audit ledger
          </p>
        </div>

        {/* Info Operations */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Operational Events</span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-blue-400 tracking-tight">{stats.info}</span>
            <span className="text-xs text-slate-500">info records</span>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            Standard logins, provisioned users & exports
          </p>
        </div>

        {/* Warning Policy Modifications */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Policy & Role Alterations</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-400 tracking-tight">{stats.warning}</span>
            <span className="text-xs text-slate-500">warnings</span>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            Elevated permissions, role adjustments & policy edits
          </p>
        </div>

        {/* Critical Security Alerts */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Security & Rate Violations</span>
            <div className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-400 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-400 tracking-tight">{stats.critical}</span>
            <span className="text-xs text-slate-500">critical flags</span>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            Tenant crossing attempts & brute force rate spikes
          </p>
        </div>
      </div>

      {/* Filter and Query Bar */}
      <div className="bg-slate-900/40 p-4 rounded-2xl border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search actor, email, action, IP..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="bg-slate-950/80 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-brand-500 w-64"
            />
          </div>

          {/* Category Filter */}
          <Dropdown
            size="sm"
            ariaLabel="Filter by audit category"
            leftIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
            value={category}
            onChange={(val) => {
              setCategory(val);
              setPage(1);
            }}
            minMenuWidth={185}
            options={[
              { value: 'all', label: 'All Categories' },
              { value: 'authentication', label: 'Authentication' },
              { value: 'user_management', label: 'User Management' },
              { value: 'policy', label: 'Monitoring Policy' },
              { value: 'device', label: 'Devices & Agents' },
              { value: 'monitoring', label: 'Data Access & Export' },
              { value: 'security', label: 'Security & Hardening' },
            ]}
          />

          {/* Severity Filter */}
          <Dropdown
            size="sm"
            ariaLabel="Filter by severity"
            value={severity}
            onChange={(val) => {
              setSeverity(val);
              setPage(1);
            }}
            minMenuWidth={150}
            options={[
              { value: 'all', label: 'All Severities' },
              { value: 'info', label: 'Info' },
              { value: 'warning', label: 'Warning' },
              { value: 'critical', label: 'Critical' },
            ]}
          />
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-800 text-slate-300">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            className="bg-transparent border-0 text-slate-200 focus:outline-none focus:ring-0 text-xs p-0"
          />
          <span className="text-slate-600">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            className="bg-transparent border-0 text-slate-200 focus:outline-none focus:ring-0 text-xs p-0"
          />
        </div>
      </div>

      {/* Main Audit Trail Table */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 bg-slate-950/40 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-5">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action & Category</th>
                <th className="py-3 px-4 text-center">Severity</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                      <span>Loading compliant audit trails...</span>
                    </div>
                  </td>
                </tr>
              ) : !auditData?.data || auditData.data.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    No audit records match the current filter criteria.
                  </td>
                </tr>
              ) : (
                auditData.data.map((log) => (
                  <tr
                    key={log.id}
                    tabIndex={0}
                    onClick={(e) => {
                      if (!isInteractiveRowClick(e)) setViewingLog(log);
                    }}
                    onKeyDown={(e) => handleRowKeyDown(e, () => setViewingLog(log))}
                    className="hover:bg-slate-800/30 transition-colors cursor-pointer focus:outline-none focus:bg-slate-800/40"
                  >
                    {/* Timestamp */}
                    <td className="py-3.5 px-5 font-mono text-[11px] text-slate-400 shrink-0">
                      <div>{new Date(log.createdAt).toLocaleDateString()}</div>
                      <div className="text-[10px] text-slate-500">{new Date(log.createdAt).toLocaleTimeString()}</div>
                    </td>

                    {/* Actor */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-[10px] text-brand-400 shrink-0">
                          {log.actorName ? log.actorName.substring(0, 2).toUpperCase() : 'SY'}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-200">{log.actorName}</p>
                          <p className="text-[10px] text-slate-500 font-mono truncate max-w-[150px]">
                            {log.actorEmail || log.ipAddress}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Action & Category */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono border uppercase tracking-wider ${getCategoryColor(log.category)}`}>
                          {log.category.replace('_', ' ')}
                        </span>
                        <p className="font-mono text-[11px] font-semibold text-slate-300">
                          {AUDIT_ACTION_LABELS[log.action] ? (
                            <>
                              <span className="font-sans text-slate-100 mr-1.5">{AUDIT_ACTION_LABELS[log.action]}</span>
                              <span className="text-[10px] text-slate-500">({log.action})</span>
                            </>
                          ) : (
                            log.action
                          )}
                        </p>
                      </div>
                    </td>

                    {/* Severity */}
                    <td className="py-3.5 px-4 text-center">
                      {getSeverityBadge(log.severity)}
                    </td>

                    {/* Description */}
                    <td className="py-3.5 px-4 text-slate-300 max-w-sm">
                      <p className="line-clamp-2 leading-relaxed">{log.description}</p>
                      <span className="text-[10px] text-slate-500 font-mono">
                        Target: {log.resourceType} {log.resourceId ? `[${log.resourceId.substring(0, 8)}...]` : ''}
                      </span>
                    </td>

                    {/* Action Button */}
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setInspectItem(log)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all text-xs border border-slate-700"
                        title="View Full Payload Details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {auditData?.pagination && auditData.pagination.totalPages > 1 && (
          <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing page {auditData.pagination.page} of {auditData.pagination.totalPages} ({auditData.pagination.total} records)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-800 transition-all"
                title="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-slate-200 px-2">{page}</span>
              <button
                onClick={() => setPage((p) => Math.min(auditData.pagination.totalPages, p + 1))}
                disabled={page >= auditData.pagination.totalPages}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-800 transition-all"
                title="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inspect Detail Modal */}
      {inspectItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative flex flex-col max-h-[85vh]">
            <button
              onClick={() => setInspectItem(null)}
              className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400">
                <Terminal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Audit Event Details</h3>
                <p className="text-xs text-slate-400 font-mono">ID: {inspectItem.id}</p>
              </div>
            </div>

            {/* Event Key Values */}
            <div className="grid grid-cols-2 gap-3 text-xs mb-4 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80">
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-mono block">Timestamp</span>
                <span className="text-slate-200 font-mono">{new Date(inspectItem.createdAt).toISOString()}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-mono block">Severity & Category</span>
                <div className="flex items-center gap-2 mt-0.5">
                  {getSeverityBadge(inspectItem.severity)}
                  <span className="text-slate-300 font-mono capitalize">{inspectItem.category}</span>
                </div>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-mono block">Actor</span>
                <span className="text-slate-200 font-medium">{inspectItem.actorName} ({inspectItem.actorEmail || 'N/A'})</span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-mono block">IP & Client</span>
                <span className="text-slate-200 font-mono">{inspectItem.ipAddress}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 text-[10px] uppercase font-mono block">User Agent</span>
                <span className="text-slate-400 font-mono text-[11px] break-all">{inspectItem.userAgent}</span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 text-[10px] uppercase font-mono block">Description</span>
                <span className="text-slate-200 font-medium">{inspectItem.description}</span>
              </div>
            </div>

            {/* JSON Metadata Payload */}
            <div className="flex-1 overflow-y-auto min-h-0">
              <span className="text-slate-400 text-xs font-semibold uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-brand-400" />
                Raw Event Payload (JSON)
              </span>
              <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-400 overflow-x-auto">
                {JSON.stringify(inspectItem.details || {}, null, 2)}
              </pre>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setInspectItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
      <DataViewModal
        isOpen={Boolean(viewingLog)}
        onClose={() => setViewingLog(null)}
        title={viewingLog?.action || 'Audit Log Details'}
        subtitle={viewingLog?.actorEmail || viewingLog?.actorName}
        sections={
          viewingLog
            ? [
                {
                  title: 'Event Summary',
                  fields: [
                    { label: 'Timestamp', value: formatIstDateTime(viewingLog.createdAt) },
                    { label: 'Action', value: viewingLog.action },
                    { label: 'Category', value: viewingLog.category },
                    { label: 'Severity', value: <span className="uppercase">{viewingLog.severity}</span> },
                    { label: 'Actor Name', value: viewingLog.actorName || '—' },
                    { label: 'Actor Email', value: viewingLog.actorEmail || '—' },
                    { label: 'Resource Type', value: viewingLog.resourceType || '—' },
                    { label: 'Resource ID', value: viewingLog.resourceId || '—' },
                    { label: 'IP Address', value: viewingLog.ipAddress || '—' },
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

export default AuditLogsPage;
