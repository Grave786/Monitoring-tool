import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  fetchTodayAttendance,
  fetchMonthlyAttendanceReport,
  AttendanceAttendee,
  MonthlyAttendanceSessionRow,
} from '../services/api';
import {
  FilterResetButton,
  TableSearchInput,
  FilterErrorBanner,
  getDaysInRange,
  getIstTodayStr,
  useSharedFilters,
} from '../components/common/FilterBar';
import { PageHeader } from '../components/common/PageHeader';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime,
  formatDurationSeconds,
} from '../components/common/DataViewModal';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { DateRangeFilter } from '../components/common/DateRangeFilter';
import { EmployeeSelect } from '../components/common/EmployeeSelect';
import { Dropdown } from '../components/common/Dropdown';
import { MonthlyExportModal } from '../components/attendance/MonthlyExportModal';
import { useAuth } from '../context/AuthContext';
import {
  CalendarCheck,
  Clock,
  UserCheck,
  PauseCircle,
  PlayCircle,
  TrendingUp,
  RefreshCw,
  CheckCircle2,
  Monitor,
  Download,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  ChevronDown,
  Copy,
  FileText,
  Printer,
  Check,
  Layers,
} from 'lucide-react';

type SortField = 'date' | 'employee' | 'clockIn' | 'clockOut' | 'active' | 'productivity' | 'status';
type SortDir = 'asc' | 'desc';

function formatIstDateLabel(yyyyMmDd: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return yyyyMmDd || '—';
  const dt = new Date(`${yyyyMmDd}T00:00:00.000+05:30`);
  if (Number.isNaN(dt.getTime())) return yyyyMmDd;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

function formatIstDateExport(yyyyMmDd: string): string {
  return formatIstDateLabel(yyyyMmDd).replace(/ /g, '-');
}

function getIstWeekday(yyyyMmDd: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return '';
  const dt = new Date(`${yyyyMmDd}T00:00:00.000+05:30`);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
  }).format(dt);
}

function getIstShortDate(yyyyMmDd: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}$/.test(yyyyMmDd)) return '';
  const dt = new Date(`${yyyyMmDd}T00:00:00.000+05:30`);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).format(dt);
}

function getIstDateFromIso(isoString?: string): string {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function getDayDiff(fromYmd: string, toYmd: string): number {
  if (!fromYmd || !toYmd) return 0;
  const a = new Date(`${fromYmd}T00:00:00.000+05:30`).getTime();
  const b = new Date(`${toYmd}T00:00:00.000+05:30`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function formatIstTime12h(isoString?: string): string {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

function hasRecordedClockOut(att: AttendanceAttendee): boolean {
  if (att.isCurrentlyActive || !att.clockOut || !att.clockIn) return false;
  return new Date(att.clockOut).getTime() > new Date(att.clockIn).getTime();
}

function getStateRank(att: AttendanceAttendee): number {
  if (att.isCurrentlyActive) return 0;
  if (att.isOnline) return 1;
  return 2;
}

function getStateLabel(att: AttendanceAttendee): string {
  if (att.isCurrentlyActive) return 'Active Input';
  if (att.isOnline) return 'Idle / Inactive';
  return 'Clocked Out';
}

function sanitizeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const AttendancePage: React.FC = () => {
  const { user } = useAuth();
  const canExportMonthly = Boolean(user?.permissions?.includes('attendance.export'));
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [viewingAttendance, setViewingAttendance] = useState<AttendanceAttendee | null>(null);
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [status, setStatus] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const rangeDays = getDaysInRange(sharedFilters.from, sharedFilters.to);
  const isMultiDay = rangeDays > 1;
  const todayIst = getIstTodayStr();

  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [groupByDate, setGroupByDate] = useState<boolean>(isMultiDay);
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  // Lazy-loaded app sessions cache keyed by `${month}:${userId}`
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [sessionsCache, setSessionsCache] = useState<Record<string, MonthlyAttendanceSessionRow[]>>({});
  const [sessionsLoading, setSessionsLoading] = useState<Record<string, boolean>>({});
  const [sessionsError, setSessionsError] = useState<Record<string, string>>({});

  useEffect(() => {
    setGroupByDate(isMultiDay);
  }, [isMultiDay]);

  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    rangeDays <= 31;

  const handleResetAll = () => {
    resetSharedFilters();
    setStatus('');
    setSearch('');
  };

  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ['attendance-today', sharedFilters.from, sharedFilters.to, sharedFilters.userId, status],
    queryFn: () =>
      fetchTodayAttendance({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        status: status || undefined,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: 8000, // Poll every 8s
  });

  const summary = data?.summary || {
    totalPresent: 0,
    currentlyActive: 0,
    currentlyIdle: 0,
    averageProductivity: 0,
  };

  const attendees = data?.attendees || [];

  const filteredAttendees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return attendees;
    return attendees.filter((att) => {
      const name = (att.user?.name || '').toLowerCase();
      const email = (att.user?.email || '').toLowerCase();
      const comp = (att.computer?.computerName || '').toLowerCase();
      const dateLabel = formatIstDateLabel(att.date).toLowerCase();
      const weekday = getIstWeekday(att.date).toLowerCase();
      return (
        name.includes(q) ||
        email.includes(q) ||
        comp.includes(q) ||
        att.date.includes(q) ||
        dateLabel.includes(q) ||
        weekday.includes(q)
      );
    });
  }, [attendees, search]);

  const sortedAttendees = useMemo(() => {
    const list = [...filteredAttendees];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'date':
          cmp = (a.date || '').localeCompare(b.date || '');
          if (cmp === 0) {
            return (a.user?.name || '').localeCompare(b.user?.name || '');
          }
          break;
        case 'employee':
          cmp = (a.user?.name || '').localeCompare(b.user?.name || '');
          break;
        case 'clockIn':
          cmp = new Date(a.clockIn || 0).getTime() - new Date(b.clockIn || 0).getTime();
          break;
        case 'clockOut': {
          const aOut = hasRecordedClockOut(a) ? new Date(a.clockOut).getTime() : new Date(a.lastSyncAt || 0).getTime();
          const bOut = hasRecordedClockOut(b) ? new Date(b.clockOut).getTime() : new Date(b.lastSyncAt || 0).getTime();
          cmp = aOut - bOut;
          break;
        }
        case 'active':
          cmp = (a.totalActiveSeconds || 0) - (b.totalActiveSeconds || 0);
          break;
        case 'productivity':
          cmp = (a.productivityScore || 0) - (b.productivityScore || 0);
          break;
        case 'status':
          cmp = getStateRank(a) - getStateRank(b);
          break;
      }
      if (cmp === 0) {
        cmp = (b.date || '').localeCompare(a.date || '');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filteredAttendees, sortField, sortDir]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'employee' || field === 'status' ? 'asc' : 'desc');
    }
  };

  const toggleExpandRow = async (att: AttendanceAttendee) => {
    const rowId = att.id;
    const willExpand = !expandedRowIds[rowId];
    setExpandedRowIds((prev) => ({ ...prev, [rowId]: willExpand }));
    if (!willExpand || !canExportMonthly || !att.user?._id || !att.date) return;

    const month = att.date.slice(0, 7);
    const cacheKey = `${month}:${att.user._id}`;
    if (sessionsCache[cacheKey] || sessionsLoading[cacheKey]) return;

    setSessionsLoading((prev) => ({ ...prev, [cacheKey]: true }));
    setSessionsError((prev) => ({ ...prev, [cacheKey]: '' }));
    try {
      const report = await fetchMonthlyAttendanceReport({ month, userId: att.user._id });
      setSessionsCache((prev) => ({ ...prev, [cacheKey]: report.sessions || [] }));
    } catch (err: any) {
      setSessionsError((prev) => ({ ...prev, [cacheKey]: err?.message || 'Failed to load sessions.' }));
    } finally {
      setSessionsLoading((prev) => ({ ...prev, [cacheKey]: false }));
    }
  };

  const formatSeconds = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  const buildTableExportRows = () =>
    sortedAttendees.map((att) => {
      const hasOut = hasRecordedClockOut(att);
      const outText = hasOut
        ? formatIstTime12h(att.clockOut)
        : `Last seen ${formatIstTime12h(att.lastSyncAt || att.clockIn)}`;
      return [
        formatIstDateExport(att.date),
        att.user?.name || 'Unnamed Employee',
        att.computer?.computerName || 'Direct Session',
        formatIstTime12h(att.clockIn),
        outText,
        formatSeconds(att.totalActiveSeconds),
        formatSeconds(att.totalIdleSeconds),
        `${att.productivityScore}%`,
        getStateLabel(att),
      ];
    });

  const handleCopyTable = async () => {
    const headers = ['Date (IST)', 'Employee', 'Workstation', 'Clock-In (IST)', 'Clock-Out / Seen (IST)', 'Active', 'Idle', 'Productivity', 'Current State'];
    const lines = [headers.join('\t'), ...buildTableExportRows().map((r) => r.join('\t'))];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCsvTable = () => {
    const headers = ['Date (IST)', 'Employee', 'Workstation', 'Clock-In (IST)', 'Clock-Out / Seen (IST)', 'Active', 'Idle', 'Productivity', 'Current State'];
    const csv = '\uFEFF' + [headers.map(sanitizeCsvCell).join(','), ...buildTableExportRows().map((r) => r.map(sanitizeCsvCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_sessions_${sharedFilters.from}_to_${sharedFilters.to}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintTable = () => {
    window.print();
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-brand-400 shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-brand-400 shrink-0" />
    );
  };

  const getAriaSort = (field: SortField): 'ascending' | 'descending' | 'none' => {
    if (sortField !== field) return 'none';
    return sortDir === 'asc' ? 'ascending' : 'descending';
  };

  const dateCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const att of sortedAttendees) {
      map.set(att.date, (map.get(att.date) || 0) + 1);
    }
    return map;
  }, [sortedAttendees]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        icon={<CalendarCheck className="w-6 h-6" />}
        title="Attendance & Activity Session Tracker"
        description="Continuous session calculation, login/logout timestamps, and active vs inactive time breakdown."
      />

      {/* Filter Toolbar */}
      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleResetAll} />

            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
              {isFetching ? 'Refreshing...' : 'Refresh Attendance'}
            </button>

            {canExportMonthly && (
              <button
                type="button"
                onClick={() => setIsExportModalOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/50 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
            )}
          </>
        }
      >
        <DateRangeFilter
          from={sharedFilters.from}
          to={sharedFilters.to}
          preset={sharedFilters.preset}
          onChange={({ from, to, preset }) =>
            setSharedFilters((prev) => ({ ...prev, from, to, preset }))
          }
        />
        <EmployeeSelect
          value={sharedFilters.userId}
          onChange={(userId) => setSharedFilters((prev) => ({ ...prev, userId }))}
        />
      </FilterToolbar>

      <FilterErrorBanner error={error} onRetry={() => refetch()} />

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Present Today</span>
            <div className="p-2 rounded-lg bg-brand-500/10 text-brand-400">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">{summary.totalPresent}</span>
            <span className="text-[11px] text-slate-400">employees logged</span>
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Currently Active</span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
              <PlayCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-400 tracking-tight">
              {summary.currentlyActive}
            </span>
            <span className="text-[11px] text-slate-400">active input right now</span>
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Currently Idle</span>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
              <PauseCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-400 tracking-tight">
              {summary.currentlyIdle}
            </span>
            <span className="text-[11px] text-slate-400">&gt;3m input inactivity</span>
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Average Productivity</span>
            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-purple-300 tracking-tight">
              {summary.averageProductivity}%
            </span>
            <span className="text-[11px] text-slate-400">active time ratio</span>
          </div>
        </div>
      </div>

      {/* Attendance Timesheet Table */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden backdrop-blur-sm shadow-xl">
        <div className="p-4 border-b border-slate-800/80 bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-slate-300">
              Attendance Sessions ({sortedAttendees.length})
            </span>
            {isMultiDay && (
              <button
                type="button"
                onClick={() => setGroupByDate((v) => !v)}
                aria-pressed={groupByDate}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                  groupByDate
                    ? 'bg-brand-500/15 text-brand-300 border-brand-500/30'
                    : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                }`}
              >
                <Layers className="w-3 h-3" />
                Group by date
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              size="sm"
              ariaLabel="Filter by attendance status"
              value={status}
              onChange={setStatus}
              minMenuWidth={150}
              options={[
                { value: '', label: 'All Statuses' },
                { value: 'present', label: 'Present' },
                { value: 'half_day', label: 'Half Day' },
                { value: 'absent', label: 'Absent' },
              ]}
            />
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search employee, workstation, or date (e.g. 09 Dec)..."
            />
            <div className="flex items-center gap-1 border border-slate-800 rounded-lg bg-slate-950/60 p-0.5">
              <button
                type="button"
                onClick={handleCopyTable}
                disabled={sortedAttendees.length === 0}
                title="Copy table to clipboard"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 transition"
              >
                {copiedFeedback ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span className="hidden sm:inline">{copiedFeedback ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleCsvTable}
                disabled={sortedAttendees.length === 0}
                title="Download table CSV"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 transition"
              >
                <FileText className="w-3 h-3" />
                <span className="hidden sm:inline">CSV</span>
              </button>
              <button
                type="button"
                onClick={handlePrintTable}
                disabled={sortedAttendees.length === 0}
                title="Print attendance table"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 transition"
              >
                <Printer className="w-3 h-3" />
                <span className="hidden sm:inline">Print</span>
              </button>
            </div>
          </div>
        </div>

        {/* Desktop & Tablet Table (md+) */}
        <div className="hidden md:block overflow-x-auto max-h-[680px]">
          <table className="w-full text-left text-xs text-slate-300 border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-950/95 backdrop-blur-sm border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                {canExportMonthly && <th className="w-8 px-2 py-3" aria-label="Expand sessions" />}
                <th className="px-3 py-3 whitespace-nowrap" aria-sort={getAriaSort('date')}>
                  <button
                    type="button"
                    onClick={() => handleSort('date')}
                    title="IST Calendar Date"
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Date {renderSortIcon('date')}
                  </button>
                </th>
                <th className="px-3 py-3 min-w-[180px]" aria-sort={getAriaSort('employee')}>
                  <button
                    type="button"
                    onClick={() => handleSort('employee')}
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Employee {renderSortIcon('employee')}
                  </button>
                </th>
                <th className="px-3 py-3 whitespace-nowrap">Workstation</th>
                <th className="px-3 py-3 whitespace-nowrap" aria-sort={getAriaSort('clockIn')}>
                  <button
                    type="button"
                    onClick={() => handleSort('clockIn')}
                    title="Times are in IST"
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Clock-In {renderSortIcon('clockIn')}
                  </button>
                </th>
                <th className="px-3 py-3 whitespace-nowrap" aria-sort={getAriaSort('clockOut')}>
                  <button
                    type="button"
                    onClick={() => handleSort('clockOut')}
                    title="Times are in IST"
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Clock-Out / Seen {renderSortIcon('clockOut')}
                  </button>
                </th>
                <th className="px-3 py-3 min-w-[165px]" aria-sort={getAriaSort('active')}>
                  <button
                    type="button"
                    onClick={() => handleSort('active')}
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Active vs Idle {renderSortIcon('active')}
                  </button>
                </th>
                <th className="px-3 py-3 whitespace-nowrap" aria-sort={getAriaSort('productivity')}>
                  <button
                    type="button"
                    onClick={() => handleSort('productivity')}
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Prod. {renderSortIcon('productivity')}
                  </button>
                </th>
                <th className="px-3 py-3 whitespace-nowrap" aria-sort={getAriaSort('status')}>
                  <button
                    type="button"
                    onClick={() => handleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-white transition uppercase tracking-wider"
                  >
                    Current State {renderSortIcon('status')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`skeleton-${idx}`} className="animate-pulse">
                    <td colSpan={canExportMonthly ? 9 : 8} className="px-4 py-3.5">
                      <div className="h-8 bg-slate-800/60 rounded-lg w-full" />
                    </td>
                  </tr>
                ))
              ) : sortedAttendees.length === 0 ? (
                <tr>
                  <td colSpan={canExportMonthly ? 9 : 8} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
                      <CalendarCheck className="w-8 h-8 text-slate-600" />
                      <p className="text-sm font-medium text-slate-300">
                        No attendance records for the selected dates
                      </p>
                      <button
                        type="button"
                        onClick={handleResetAll}
                        className="mt-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition"
                      >
                        Reset filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                sortedAttendees.map((att: AttendanceAttendee, idx: number) => {
                  const activePercent =
                    att.totalWorkSeconds > 0
                      ? Math.round((att.totalActiveSeconds / att.totalWorkSeconds) * 100)
                      : 100;
                  const idlePercent = 100 - activePercent;

                  const prevDate = idx > 0 ? sortedAttendees[idx - 1].date : null;
                  const showDateSeparator =
                    isMultiDay && groupByDate && att.date && att.date !== prevDate;
                  const dateGroupCount = dateCounts.get(att.date) || 0;

                  const clockInIstDate = getIstDateFromIso(att.clockIn) || att.date;
                  const hasOut = hasRecordedClockOut(att);
                  const clockOutIstDate = hasOut ? getIstDateFromIso(att.clockOut) : '';
                  const outDayDiff =
                    hasOut && clockOutIstDate && clockOutIstDate !== clockInIstDate
                      ? getDayDiff(clockInIstDate, clockOutIstDate)
                      : 0;

                  const isExpanded = Boolean(expandedRowIds[att.id]);
                  const cacheKey = att.user?._id && att.date ? `${att.date.slice(0, 7)}:${att.user._id}` : '';
                  const daySessions =
                    cacheKey && sessionsCache[cacheKey]
                      ? sessionsCache[cacheKey].filter((s) => s.startDate === att.date)
                      : [];
                  const isSessionLoading = Boolean(cacheKey && sessionsLoading[cacheKey]);
                  const sessionErr = cacheKey ? sessionsError[cacheKey] : '';

                  return (
                    <React.Fragment key={att.id}>
                      {showDateSeparator && (
                        <tr className="bg-slate-950/80 border-y border-slate-800/80">
                          <td
                            colSpan={canExportMonthly ? 9 : 8}
                            className="px-4 py-1.5 text-[11px] font-semibold text-slate-400"
                          >
                            {getIstWeekday(att.date)}, {formatIstDateLabel(att.date)} &mdash; {dateGroupCount}{' '}
                            {dateGroupCount === 1 ? 'record' : 'records'}
                          </td>
                        </tr>
                      )}
                      <tr
                        tabIndex={0}
                        onClick={(e) => {
                          if (!isInteractiveRowClick(e)) setViewingAttendance(att);
                        }}
                        onKeyDown={(e) => handleRowKeyDown(e, () => setViewingAttendance(att))}
                        className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                      >
                        {canExportMonthly && (
                          <td className="px-2 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => toggleExpandRow(att)}
                              aria-expanded={isExpanded}
                              title="View app sign-in/sign-out sessions for this day"
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                        )}

                        {/* Date */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-slate-200">{formatIstDateLabel(att.date)}</span>
                            {att.date === todayIst && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide bg-brand-500/15 text-brand-300 border border-brand-500/30">
                                Today
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">{getIstWeekday(att.date)}</p>
                        </td>

                        {/* Employee details */}
                        <td className="px-3 py-3 min-w-[180px]">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-[11px] text-brand-300 shrink-0">
                              {att.user?.name ? att.user.name.substring(0, 2).toUpperCase() : 'EM'}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-100 whitespace-nowrap">
                                {att.user?.name || 'Unnamed Employee'}
                              </p>
                              <p
                                className="text-[11px] text-slate-400 truncate max-w-[160px]"
                                title={`${att.user?.department || 'Staff'}${
                                  att.user?.designation ? ` • ${att.user.designation}` : ''
                                }`}
                              >
                                {att.user?.department || 'Staff'}
                                {att.user?.designation ? ` • ${att.user.designation}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Workstation */}
                        <td className="px-3 py-3 max-w-[130px]">
                          <div
                            className="flex items-center gap-1.5 text-slate-300 min-w-0"
                            title={att.computer?.computerName || 'Direct Session'}
                          >
                            <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="font-medium truncate">
                              {att.computer?.computerName || 'Direct Session'}
                            </span>
                          </div>
                        </td>

                        {/* Clock In */}
                        <td className="px-3 py-3 font-mono whitespace-nowrap text-slate-200">
                          <span
                            title="Time in IST"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px]"
                          >
                            <Clock className="w-3 h-3 text-brand-400 shrink-0" />
                            {formatIstTime12h(att.clockIn)}
                          </span>
                        </td>

                        {/* Clock Out / Last Seen */}
                        <td className="px-3 py-3 font-mono whitespace-nowrap">
                          {hasOut ? (
                            <div>
                              <span
                                title="Clock-out time in IST"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-200"
                              >
                                {formatIstTime12h(att.clockOut)}
                              </span>
                              {outDayDiff !== 0 && (
                                <p className="text-[10px] text-amber-400/90 mt-0.5 font-sans">
                                  {outDayDiff > 0 ? `+${outDayDiff} day` : `${outDayDiff} day`},{' '}
                                  {getIstShortDate(clockOutIstDate)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="text-slate-500">
                              <span
                                title="Last activity sync in IST (not clocked out)"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950/60 border border-slate-800/70 text-[11px] text-slate-400"
                              >
                                {formatIstTime12h(att.lastSyncAt || att.clockIn)}
                              </span>
                              <p className="text-[10px] text-slate-500 mt-0.5 font-sans">Last seen</p>
                            </div>
                          )}
                        </td>

                        {/* Active vs Idle Bar */}
                        <td className="px-3 py-3 min-w-[165px]">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] gap-2">
                              <span className="text-emerald-400 font-medium whitespace-nowrap">
                                Active: {formatSeconds(att.totalActiveSeconds)}
                              </span>
                              <span className="text-amber-400 font-medium whitespace-nowrap">
                                Idle: {formatSeconds(att.totalIdleSeconds)}
                              </span>
                            </div>
                            <div className="w-full bg-slate-800 rounded-full h-1.5 flex overflow-hidden">
                              <div
                                className="bg-emerald-500 h-1.5 transition-all duration-500"
                                style={{ width: `${activePercent}%` }}
                                title={`Active: ${activePercent}%`}
                              />
                              <div
                                className="bg-amber-500 h-1.5 transition-all duration-500"
                                style={{ width: `${idlePercent}%` }}
                                title={`Idle: ${idlePercent}%`}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Productivity */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              att.productivityScore >= 85
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : att.productivityScore >= 70
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                : 'bg-red-500/10 text-red-400 border-red-500/30'
                            }`}
                          >
                            {att.productivityScore}%
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-3 py-3 whitespace-nowrap">
                          {att.isCurrentlyActive ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              Active Input
                            </span>
                          ) : att.isOnline ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/30">
                              <PauseCircle className="w-3 h-3 text-amber-400" />
                              Idle / Inactive
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                              <CheckCircle2 className="w-3 h-3" />
                              Clocked Out
                            </span>
                          )}
                        </td>
                      </tr>

                      {/* Expanded App Sessions Drawer Row */}
                      {canExportMonthly && isExpanded && (
                        <tr className="bg-slate-950/60">
                          <td colSpan={9} className="px-8 py-3">
                            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                              <p className="text-[11px] font-semibold text-slate-300 mb-2">
                                App Sessions on {formatIstDateLabel(att.date)} (IST)
                              </p>
                              {isSessionLoading ? (
                                <p className="text-[11px] text-slate-400">Loading app sessions...</p>
                              ) : sessionErr ? (
                                <p className="text-[11px] text-rose-400">{sessionErr}</p>
                              ) : daySessions.length === 0 ? (
                                <p className="text-[11px] text-slate-500">
                                  No app sign-in/sign-out sessions recorded for this day.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {daySessions.map((s, sIdx) => (
                                    <div
                                      key={`${att.id}-sess-${sIdx}`}
                                      className="rounded-md border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] space-y-1"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="uppercase font-semibold text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                          {s.source}
                                        </span>
                                        <span className="text-slate-400 font-mono">
                                          {s.duration || '—'}
                                        </span>
                                      </div>
                                      <p className="text-slate-200">
                                        <span className="text-slate-400">{s.startType}:</span> {s.startTime}
                                      </p>
                                      {s.endType === 'Not closed' ? (
                                        <p className="text-amber-400">
                                          Not closed
                                          {s.lastActivityTime ? ` • Last activity: ${s.lastActivityTime}` : ''}
                                        </p>
                                      ) : (
                                        <p className="text-slate-300">
                                          <span className="text-slate-400">{s.endType}:</span>{' '}
                                          {s.endDate && s.endDate !== s.startDate
                                            ? `${formatIstDateLabel(s.endDate)} `
                                            : ''}
                                          {s.endTime}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Layout (< 768px) */}
        <div className="md:hidden divide-y divide-slate-800/60">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={`m-skel-${idx}`} className="h-24 rounded-xl bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : sortedAttendees.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-2">
              <CalendarCheck className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-300">
                No attendance records for the selected dates
              </p>
              <button
                type="button"
                onClick={handleResetAll}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition"
              >
                Reset filters
              </button>
            </div>
          ) : (
            sortedAttendees.map((att: AttendanceAttendee) => {
              const hasOut = hasRecordedClockOut(att);
              const clockInIstDate = getIstDateFromIso(att.clockIn) || att.date;
              const clockOutIstDate = hasOut ? getIstDateFromIso(att.clockOut) : '';
              const outDayDiff =
                hasOut && clockOutIstDate && clockOutIstDate !== clockInIstDate
                  ? getDayDiff(clockInIstDate, clockOutIstDate)
                  : 0;
              return (
                <div key={`m-${att.id}`} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-100">{att.user?.name || 'Unnamed Employee'}</p>
                      <p className="text-[11px] text-slate-400">
                        {formatIstDateLabel(att.date)} ({getIstWeekday(att.date)})
                        {att.date === todayIst ? ' • Today' : ''}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                      {att.productivityScore}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                      <p className="text-slate-500">Clock-In (IST)</p>
                      <p className="font-mono text-slate-200">{formatIstTime12h(att.clockIn)}</p>
                    </div>
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2">
                      <p className="text-slate-500">{hasOut ? 'Clock-Out (IST)' : 'Last Seen (IST)'}</p>
                      <p className="font-mono text-slate-200">
                        {hasOut ? formatIstTime12h(att.clockOut) : formatIstTime12h(att.lastSyncAt || att.clockIn)}
                      </p>
                      {outDayDiff !== 0 && (
                        <p className="text-[10px] text-amber-400">
                          +{outDayDiff}d, {getIstShortDate(clockOutIstDate)}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Active: <strong className="text-emerald-400">{formatSeconds(att.totalActiveSeconds)}</strong> • Idle:{' '}
                      <strong className="text-amber-400">{formatSeconds(att.totalIdleSeconds)}</strong>
                    </span>
                    <span className="text-slate-300 font-medium">{getStateLabel(att)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <MonthlyExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
      />
      <DataViewModal
        isOpen={Boolean(viewingAttendance)}
        onClose={() => setViewingAttendance(null)}
        title={viewingAttendance?.user?.name || 'Attendance Session'}
        subtitle={viewingAttendance?.user?.email}
        sections={
          viewingAttendance
            ? [
                {
                  title: 'Session Summary',
                  fields: [
                    { label: 'Date (IST)', value: viewingAttendance.date ? formatIstDateLabel(viewingAttendance.date) : '—' },
                    { label: 'Employee', value: viewingAttendance.user?.name || '—' },
                    { label: 'Email', value: viewingAttendance.user?.email || '—' },
                    { label: 'Status', value: <span className="capitalize">{viewingAttendance.status}</span> },
                    { label: 'Clock In', value: formatIstDateTime(viewingAttendance.clockIn) },
                    { label: 'Clock Out', value: hasRecordedClockOut(viewingAttendance) ? formatIstDateTime(viewingAttendance.clockOut) : '—' },
                    { label: 'Active Time', value: formatDurationSeconds(viewingAttendance.totalActiveSeconds) },
                    { label: 'Idle Time', value: formatDurationSeconds(viewingAttendance.totalIdleSeconds) },
                    { label: 'Total Work Time', value: formatDurationSeconds(viewingAttendance.totalWorkSeconds) },
                    { label: 'Productivity', value: `${viewingAttendance.productivityScore}%` },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
