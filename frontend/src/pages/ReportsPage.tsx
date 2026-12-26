import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  FileBarChart2,
  Download,
  Users,
  Clock,
  Zap,
  TrendingUp,
  Globe,
  Monitor,
  CheckCircle2,
  RefreshCw,
  ChevronDown,
  Layers,
  ChevronLeft,
  ChevronRight,
  Filter,
} from 'lucide-react';
import {
  fetchReportSummary,
  fetchEmployeeReports,
  exportReportCSV,
} from '../services/api';
import {
  FilterResetButton,
  TableSearchInput,
  FilterEmptyState,
  FilterErrorBanner,
  formatDateRangeLabel,
  getDaysInRange,
  useDebouncedValue,
  useSharedFilters,
} from '../components/common/FilterBar';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { DateRangeFilter } from '../components/common/DateRangeFilter';
import { EmployeeSelect } from '../components/common/EmployeeSelect';
import { Dropdown } from '../components/common/Dropdown';
import { MonthlyExportModal } from '../components/attendance/MonthlyExportModal';
import { useAuth } from '../context/AuthContext';
import {
  DataViewModal,
  isInteractiveRowClick,
  handleRowKeyDown,
  formatIstDateTime,
} from '../components/common/DataViewModal';

export const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const canExportMonthly = Boolean(user?.permissions?.includes('attendance.export'));
  const canExportReports = Boolean(user?.permissions?.includes('reports.export'));
  const [isMonthlyExportOpen, setIsMonthlyExportOpen] = useState(false);
  const [viewingEmp, setViewingEmp] = useState<any | null>(null);
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [department, setDepartment] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState<boolean>(false);

  const debouncedSearch = useDebouncedValue(searchTerm, 400);
  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    getDaysInRange(sharedFilters.from, sharedFilters.to) <= 31;

  const handleResetAll = () => {
    resetSharedFilters();
    setDepartment('all');
    setSearchTerm('');
    setPage(1);
  };

  // Queries
  const {
    data: summaryData,
    isLoading: summaryLoading,
    isRefetching: summaryRefetching,
    refetch: refetchSummary,
    error: summaryError,
  } = useQuery({
    queryKey: ['report-summary', sharedFilters.from, sharedFilters.to, sharedFilters.userId, department, debouncedSearch],
    queryFn: () =>
      fetchReportSummary({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        department: department === 'all' ? undefined : department,
        search: debouncedSearch || undefined,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
  });

  const {
    data: employeeData,
    isLoading: employeeLoading,
    refetch: refetchEmployees,
    error: employeesError,
  } = useQuery({
    queryKey: ['report-employees', sharedFilters.from, sharedFilters.to, sharedFilters.userId, department, debouncedSearch, page],
    queryFn: () =>
      fetchEmployeeReports({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        department: department === 'all' ? undefined : department,
        search: debouncedSearch || undefined,
        page,
        limit: 10,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
  });

  const handleExport = async (type: 'timesheets' | 'employees' | 'applications' | 'browsing') => {
    try {
      setIsExporting(true);
      setExportDropdownOpen(false);
      await exportReportCSV({
        type,
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        department: department === 'all' ? undefined : department,
        search: debouncedSearch || undefined,
      });
    } catch (err: any) {
      alert(`Export failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsExporting(false);
    }
  };

  const metrics = summaryData?.metrics || {
    totalWorkHours: 0,
    totalActiveHours: 0,
    totalIdleHours: 0,
    productivityRate: 0,
    activeEmployees: 0,
    totalEmployees: 0,
    averageDailyActiveHours: 0,
    averageDailyTotalHours: 0,
  };

  const getCategoryColor = (cat?: string) => {
    switch (String(cat ?? '').toLowerCase()) {
      case 'development':
        return 'bg-indigo-500';
      case 'communication':
        return 'bg-blue-500';
      case 'productivity':
        return 'bg-emerald-500';
      case 'browsing':
        return 'bg-amber-500';
      case 'entertainment':
        return 'bg-rose-500';
      default:
        return 'bg-slate-500';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Bar */}
      <FilterErrorBanner
        error={summaryError || employeesError}
        onRetry={() => {
          refetchSummary();
          refetchEmployees();
        }}
      />

      <PageHeader
        icon={<FileBarChart2 className="w-6 h-6" />}
        title={`Workforce Reports & Executive Insights (${formatDateRangeLabel(sharedFilters.from, sharedFilters.to, sharedFilters.preset)})`}
        description={`Consolidated attendance, application engagement, and productivity metrics (${sharedFilters.from} to ${sharedFilters.to} IST)`}
      />

      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleResetAll} />

            {/* Export Dropdown */}
            {canExportReports && (
            <div className="relative w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
                disabled={isExporting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-all shadow-lg shadow-emerald-950/50 disabled:opacity-50"
              >
                <Download className={`w-3.5 h-3.5 ${isExporting ? 'animate-bounce' : ''}`} />
                <span>{isExporting ? 'Exporting...' : 'Export CSV'}</span>
                <ChevronDown className="w-3 h-3 ml-0.5" />
              </button>

            {exportDropdownOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95">
                <div className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  Select CSV Report
                </div>
                <button
                  onClick={() => handleExport('timesheets')}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 hover:text-white flex items-center justify-between"
                >
                  <span>Attendance Timesheets</span>
                  <span className="text-[10px] text-slate-500 font-mono">Daily</span>
                </button>
                <button
                  onClick={() => handleExport('employees')}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 hover:text-white flex items-center justify-between"
                >
                  <span>Employee Productivity</span>
                  <span className="text-[10px] text-slate-500 font-mono">Aggregate</span>
                </button>
                <button
                  onClick={() => handleExport('applications')}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 hover:text-white flex items-center justify-between"
                >
                  <span>App Usage Logs</span>
                  <span className="text-[10px] text-slate-500 font-mono">Detailed</span>
                </button>
                <button
                  onClick={() => handleExport('browsing')}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 hover:text-white flex items-center justify-between"
                >
                  <span>Web & Browsing Logs</span>
                  <span className="text-[10px] text-slate-500 font-mono">Domains</span>
                </button>
              </div>
            )}
          </div>
            )}

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => {
              refetchSummary();
              refetchEmployees();
            }}
            disabled={summaryLoading || summaryRefetching}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-slate-300 hover:text-white text-xs font-medium transition-colors"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${summaryRefetching ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          </>
        }
      >
        <DateRangeFilter
          from={sharedFilters.from}
          to={sharedFilters.to}
          preset={sharedFilters.preset}
          onChange={({ from, to, preset }) => {
            setSharedFilters((prev) => ({ ...prev, from, to, preset }));
            setPage(1);
          }}
        />
        <EmployeeSelect
          value={sharedFilters.userId}
          onChange={(userId) => {
            setSharedFilters((prev) => ({ ...prev, userId }));
            setPage(1);
          }}
        />
      </FilterToolbar>

      {/* Monthly Attendance Report Card */}
      {canExportMonthly && (
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <FileBarChart2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Monthly Attendance Report</h2>
              <p className="text-xs text-slate-400">
                Export full-month IST attendance summary, daily clock-in/out &amp; idle breakdown, and login history (Excel or CSV).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMonthlyExportOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/50 transition-colors shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Work Hours */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Tracked Time</span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">{metrics.totalWorkHours}h</span>
            <span className="text-xs text-slate-500">logged</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] pt-3 border-t border-slate-800/60">
            <div className="flex items-center gap-1.5 text-emerald-400">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>{metrics.totalActiveHours}h active</span>
            </div>
            <div className="flex items-center gap-1.5 text-amber-400">
              <div className="w-2 h-2 rounded-full bg-amber-500" />
              <span>{metrics.totalIdleHours}h idle</span>
            </div>
          </div>
        </div>

        {/* Productivity Rate */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Workforce Productivity</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">{metrics.productivityRate}%</span>
            <span className="text-xs text-emerald-400 font-medium">active engagement</span>
          </div>
          {/* Progress bar */}
          <div className="mt-3 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-emerald-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, metrics.productivityRate))}%` }}
            />
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            Active vs idle input keyboard/mouse interaction ratio
          </p>
        </div>

        {/* Active Workforce Count */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Active Contributors</span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">{metrics.activeEmployees}</span>
            <span className="text-xs text-slate-400">of {metrics.totalEmployees} members</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 pt-3 border-t border-slate-800/60">
            <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />
            <span>
              {metrics.totalEmployees > 0
                ? `${Math.round((metrics.activeEmployees / metrics.totalEmployees) * 100)}% attendance rate`
                : 'No members registered'}
            </span>
          </div>
        </div>

        {/* Daily Active Average */}
        <div className="bg-slate-900/40 p-5 rounded-2xl border border-slate-800/80 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Daily Average / Member</span>
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">{metrics.averageDailyActiveHours}h</span>
            <span className="text-xs text-slate-400">active / day</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 pt-3 border-t border-slate-800/60">
            <Clock className="w-3.5 h-3.5 text-purple-400" />
            <span>Average logged total: {metrics.averageDailyTotalHours}h/day</span>
          </div>
        </div>
      </div>

      {/* Daily Trends & Velocity Chart */}
      <div className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-brand-400" />
              Daily Workforce Hours & Productivity Distribution
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Day-by-day active work velocity versus idle periods across {summaryData?.dailyTrends?.length || 0} tracked days
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div className="flex items-center gap-1.5 text-slate-400">
              <div className="w-3 h-3 rounded bg-emerald-500" />
              <span>Active Time</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-400">
              <div className="w-3 h-3 rounded bg-amber-500/60" />
              <span>Idle Time</span>
            </div>
          </div>
        </div>

        {summaryLoading ? (
          <div className="h-44 flex items-center justify-center text-xs text-slate-500 gap-2">
            <div className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
            <span>Calculating daily trends...</span>
          </div>
        ) : !summaryData?.dailyTrends || summaryData.dailyTrends.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center text-xs text-slate-500">
            <Clock className="w-8 h-8 text-slate-700 mb-2" />
            <p>No activity logged for the selected period.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {summaryData.dailyTrends.map((trend, idx) => {
              const maxHours = Math.max(
                ...summaryData.dailyTrends.map((t) => t.totalHours),
                8
              );
              const activePct = (trend.activeHours / maxHours) * 100;
              const idlePct = (trend.idleHours / maxHours) * 100;

              return (
                <div key={idx} className="flex items-center gap-4 text-xs">
                  <div className="w-24 shrink-0 font-mono text-slate-400 text-[11px] font-medium">
                    {trend.date}
                  </div>
                  <div className="flex-1 bg-slate-950/70 h-6 rounded-lg p-0.5 flex overflow-hidden border border-slate-800/80">
                    <div
                      className="bg-emerald-500 hover:bg-emerald-400 transition-all rounded-l"
                      style={{ width: `${activePct}%` }}
                      title={`Active: ${trend.activeHours}h`}
                    />
                    <div
                      className="bg-amber-500/60 hover:bg-amber-500/80 transition-all rounded-r"
                      style={{ width: `${idlePct}%` }}
                      title={`Idle: ${trend.idleHours}h`}
                    />
                  </div>
                  <div className="w-28 shrink-0 text-right font-mono text-[11px]">
                    <span className="text-white font-semibold">{trend.totalHours}h</span>
                    <span className="text-slate-500 ml-1">({trend.activeHours}h act)</span>
                  </div>
                  <div className="w-16 shrink-0 text-right">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium ${
                        trend.productivityScore >= 75
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : trend.productivityScore >= 50
                          ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                          : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      }`}
                    >
                      {trend.productivityScore}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Two-Column Intelligence Section: App Categories & Top Apps/Domains */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Application Categories Distribution */}
        <div className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              Work Categorization Breakdown
            </h2>
            <span className="text-[11px] text-slate-500 font-mono">Normalized</span>
          </div>

          {summaryLoading ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-500">
              Loading category metrics...
            </div>
          ) : !summaryData?.appCategories || summaryData.appCategories.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-500">
              No application category telemetry recorded.
            </div>
          ) : (
            <div className="space-y-4">
              {summaryData.appCategories.map((cat, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 capitalize font-medium">{cat.category}</span>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-slate-400 text-[11px]">{cat.hours}h</span>
                      <span className="text-white font-bold">{cat.percentage}%</span>
                    </div>
                  </div>
                  <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800/80">
                    <div
                      className={`h-2 rounded-full transition-all duration-500 ${getCategoryColor(cat.category)}`}
                      style={{ width: `${cat.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Top Applications & Domains Leaderboard */}
        <div className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Monitor className="w-4 h-4 text-brand-400" />
                Top Productive Applications & Portals
              </h2>
              <span className="text-[11px] text-slate-500 font-mono">Ranked by Duration</span>
            </div>

            {summaryLoading ? (
              <div className="h-44 flex items-center justify-center text-xs text-slate-500">
                Loading applications leaderboard...
              </div>
            ) : !summaryData?.topApps || summaryData.topApps.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-slate-500">
                No application activity telemetry recorded.
              </div>
            ) : (
              <div className="space-y-2.5">
                {summaryData.topApps.slice(0, 6).map((app, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/60 hover:border-slate-700 transition-all text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-6 h-6 rounded bg-slate-800 flex items-center justify-center font-mono font-bold text-[10px] text-slate-400">
                        {idx + 1}
                      </div>
                      <div className="truncate">
                        <p className="font-semibold text-slate-200 truncate">{app.appName}</p>
                        <p className="text-[10px] text-slate-500 font-mono truncate">{app.processName}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 uppercase font-mono">
                        {app.category}
                      </span>
                      <span className="font-mono font-semibold text-white">{app.hours}h</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Domain Snip */}
          {summaryData?.topDomains && summaryData.topDomains.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-800/60">
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-semibold text-slate-300">Top Visited Web Domain:</span>
                <span className="font-mono text-white font-bold">{summaryData.topDomains[0].domain}</span>
                <span className="text-[10px] text-slate-500">
                  ({summaryData.topDomains[0].hours}h • {summaryData.topDomains[0].visitCount} visits)
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Employee Breakdown Table */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden">
        {/* Table Header and Search */}
        <div className="p-5 border-b border-slate-800/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-brand-400" />
              Employee Productivity & Timesheet Roster
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Individual performance, tracked days, and application focus
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              size="sm"
              ariaLabel="Filter by department"
              leftIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
              value={department}
              onChange={(val) => {
                setDepartment(val);
                setPage(1);
              }}
              minMenuWidth={170}
              options={[
                { value: 'all', label: 'All Departments' },
                { value: 'Engineering', label: 'Engineering' },
                { value: 'Product', label: 'Product' },
                { value: 'Sales', label: 'Sales' },
                { value: 'Marketing', label: 'Marketing' },
                { value: 'Operations', label: 'Operations' },
                { value: 'General', label: 'General' },
              ]}
            />

            {/* Search Input */}
            <TableSearchInput
              value={searchTerm}
              onChange={(val) => {
                setSearchTerm(val);
                setPage(1);
              }}
              placeholder="Search employee name, email, or role..."
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 bg-slate-950/40 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-5">Employee</th>
                <th className="py-3 px-4">Department & Role</th>
                <th className="py-3 px-4 text-center">Days Tracked</th>
                <th className="py-3 px-4 text-right">Logged Time</th>
                <th className="py-3 px-4 text-right">Active / Idle Split</th>
                <th className="py-3 px-4 text-center">Productivity Score</th>
                <th className="py-3 px-4">Primary Application</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {employeeLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                      <span>Loading employee roster metrics...</span>
                    </div>
                  </td>
                </tr>
              ) : !employeeData?.data || employeeData.data.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <FilterEmptyState onReset={handleResetAll} />
                  </td>
                </tr>
              ) : (
                employeeData.data.map((emp) => (
                  <tr
                    key={emp.id}
                    tabIndex={0}
                    onClick={(e) => {
                      if (!isInteractiveRowClick(e)) setViewingEmp(emp);
                    }}
                    onKeyDown={(e) => handleRowKeyDown(e, () => setViewingEmp(emp))}
                    className="hover:bg-slate-800/30 transition-colors cursor-pointer focus:outline-none focus:bg-slate-800/40"
                  >
                    {/* Employee Avatar + Info */}
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-brand-400 shrink-0">
                          {emp.name ? emp.name.substring(0, 2).toUpperCase() : 'EM'}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-200">{emp.name}</p>
                          <p className="text-[11px] text-slate-400 font-mono">{emp.email}</p>
                        </div>
                      </div>
                    </td>

                    {/* Department & Role */}
                    <td className="py-3.5 px-4">
                      <div>
                        <p className="text-slate-300 font-medium">{emp.department || 'General'}</p>
                        <p className="text-[10px] text-slate-400 capitalize">{emp.designation || emp.role}</p>
                      </div>
                    </td>

                    {/* Days Tracked */}
                    <td className="py-3.5 px-4 text-center font-mono text-slate-300 font-medium">
                      {emp.daysPresent}
                    </td>

                    {/* Logged Time */}
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-white">
                      {emp.totalWorkHours}h
                    </td>

                    {/* Active vs Idle */}
                    <td className="py-3.5 px-4 text-right font-mono text-[11px]">
                      <span className="text-emerald-400 font-semibold">{emp.activeHours}h</span>
                      <span className="text-slate-600 mx-1">/</span>
                      <span className="text-amber-400">{emp.idleHours}h</span>
                    </td>

                    {/* Productivity Score */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="inline-flex items-center gap-2">
                        <span
                          className={`text-xs px-2 py-0.5 rounded font-mono font-bold ${
                            emp.productivityScore >= 75
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : emp.productivityScore >= 50
                              ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {emp.productivityScore}%
                        </span>
                      </div>
                    </td>

                    {/* Primary Tool */}
                    <td className="py-3.5 px-4">
                      <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-950 text-slate-300 border border-slate-800 text-[11px] font-mono truncate max-w-[180px]">
                        {emp.topApp}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {employeeData?.pagination && employeeData.pagination.totalPages > 1 && (
          <div className="p-4 border-t border-slate-800/80 bg-slate-950/40 flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing page {employeeData.pagination.page} of {employeeData.pagination.totalPages} ({employeeData.pagination.total} employees)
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
                onClick={() => setPage((p) => Math.min(employeeData.pagination.totalPages, p + 1))}
                disabled={page >= employeeData.pagination.totalPages}
                className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-800 transition-all"
                title="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <MonthlyExportModal
        isOpen={isMonthlyExportOpen}
        onClose={() => setIsMonthlyExportOpen(false)}
      />
      <DataViewModal
        isOpen={Boolean(viewingEmp)}
        onClose={() => setViewingEmp(null)}
        title={viewingEmp?.name || 'Employee Report'}
        subtitle={viewingEmp?.email}
        sections={
          viewingEmp
            ? [
                {
                  title: 'Productivity Summary',
                  fields: [
                    { label: 'Employee', value: viewingEmp.name },
                    { label: 'Email', value: viewingEmp.email },
                    { label: 'Department', value: viewingEmp.department || 'General' },
                    { label: 'Role / Designation', value: viewingEmp.designation || viewingEmp.role },
                    { label: 'Days Present', value: viewingEmp.daysPresent },
                    { label: 'Total Work Hours', value: `${viewingEmp.totalWorkHours}h` },
                    { label: 'Active Hours', value: `${viewingEmp.activeHours}h` },
                    { label: 'Idle Hours', value: `${viewingEmp.idleHours}h` },
                    { label: 'Productivity Score', value: `${viewingEmp.productivityScore}%` },
                    { label: 'Top Application', value: viewingEmp.topApp || '—' },
                    { label: 'Last Active', value: formatIstDateTime(viewingEmp.lastActiveAt) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};

export default ReportsPage;
