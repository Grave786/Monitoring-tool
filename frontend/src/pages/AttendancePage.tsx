import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { fetchTodayAttendance, AttendanceAttendee } from '../services/api';
import {
  FilterResetButton,
  TableSearchInput,
  FilterEmptyState,
  FilterErrorBanner,
  getDaysInRange,
  useDebouncedValue,
  useSharedFilters,
} from '../components/common/FilterBar';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { DateRangeFilter } from '../components/common/DateRangeFilter';
import { EmployeeSelect } from '../components/common/EmployeeSelect';
import { Dropdown } from '../components/common/Dropdown';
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
} from 'lucide-react';

export const AttendancePage: React.FC = () => {
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [status, setStatus] = useState<string>('');
  const [search, setSearch] = useState<string>('');

  const debouncedSearch = useDebouncedValue(search, 400);
  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    getDaysInRange(sharedFilters.from, sharedFilters.to) <= 31;

  const handleResetAll = () => {
    resetSharedFilters();
    setStatus('');
    setSearch('');
  };

  const { data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ['attendance-today', sharedFilters.from, sharedFilters.to, sharedFilters.userId, status, debouncedSearch],
    queryFn: () =>
      fetchTodayAttendance({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        status: status || undefined,
        search: debouncedSearch || undefined,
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
  const filteredAttendees = attendees;

  const formatSeconds = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  const formatTime = (isoString?: string) => {
    if (!isoString) return '—';
    try {
      return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '—';
    }
  };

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
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-300">
              Attendance Sessions ({filteredAttendees.length})
            </span>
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
              placeholder="Search employee name, email, or computer..."
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-6 py-3.5">Employee</th>
                <th className="px-6 py-3.5">Workstation</th>
                <th className="px-6 py-3.5">Clock-In</th>
                <th className="px-6 py-3.5">Clock-Out / Seen</th>
                <th className="px-6 py-3.5 min-w-[220px]">Time Breakdown (Active vs Idle)</th>
                <th className="px-6 py-3.5">Productivity</th>
                <th className="px-6 py-3.5">Current State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                    Loading today's attendance sessions...
                  </td>
                </tr>
              ) : filteredAttendees.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <FilterEmptyState onReset={handleResetAll} />
                  </td>
                </tr>
              ) : (
                filteredAttendees.map((att: AttendanceAttendee) => {
                  const activePercent =
                    att.totalWorkSeconds > 0
                      ? Math.round((att.totalActiveSeconds / att.totalWorkSeconds) * 100)
                      : 100;
                  const idlePercent = 100 - activePercent;

                  return (
                    <tr key={att.id} className="hover:bg-slate-800/30 transition">
                      {/* Employee details */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-brand-300">
                            {att.user?.name ? att.user.name.substring(0, 2).toUpperCase() : 'EM'}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-100">{att.user?.name || 'Unnamed Employee'}</p>
                            <p className="text-[11px] text-slate-400">
                              {att.user?.department || 'Staff'} {att.user?.designation ? `• ${att.user.designation}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Workstation */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-slate-300">
                          <Monitor className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-medium">{att.computer?.computerName || 'Direct Session'}</span>
                        </div>
                      </td>

                      {/* Clock In */}
                      <td className="px-6 py-4 font-mono text-slate-200">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                          <Clock className="w-3 h-3 text-brand-400" />
                          {formatTime(att.clockIn)}
                        </span>
                      </td>

                      {/* Clock Out / Last Sync */}
                      <td className="px-6 py-4 font-mono text-slate-300">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                          {formatTime(att.clockOut)}
                        </span>
                      </td>

                      {/* Active vs Idle Bar */}
                      <td className="px-6 py-4">
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-emerald-400 font-medium">
                              Active: {formatSeconds(att.totalActiveSeconds)}
                            </span>
                            <span className="text-amber-400 font-medium">
                              Idle: {formatSeconds(att.totalIdleSeconds)}
                            </span>
                          </div>
                          <div className="w-full bg-slate-800 rounded-full h-2 flex overflow-hidden">
                            <div
                              className="bg-emerald-500 h-2 transition-all duration-500"
                              style={{ width: `${activePercent}%` }}
                              title={`Active: ${activePercent}%`}
                            />
                            <div
                              className="bg-amber-500 h-2 transition-all duration-500"
                              style={{ width: `${idlePercent}%` }}
                              title={`Idle: ${idlePercent}%`}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Productivity */}
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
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
                      <td className="px-6 py-4">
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
