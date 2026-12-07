import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  FileBarChart2,
  Download,
  Calendar,
  Users,
  Clock,
  Zap,
  TrendingUp,
  Globe,
  Monitor,
  CheckCircle2,
  RefreshCw,
  Search,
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

type DatePreset = 'today' | 'yesterday' | '7days' | '30days' | 'custom';

export const ReportsPage: React.FC = () => {
  const [preset, setPreset] = useState<DatePreset>('7days');
  const [department, setDepartment] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState<boolean>(false);

  // Compute dates based on preset
  const getDateRange = () => {
    const today = new Date();
    const formatDate = (d: Date) => d.toISOString().split('T')[0];

    if (preset === 'today') {
      const dStr = formatDate(today);
      return { startDate: dStr, endDate: dStr };
    }
    if (preset === 'yesterday') {
      const y = new Date();
      y.setDate(today.getDate() - 1);
      const yStr = formatDate(y);
      return { startDate: yStr, endDate: yStr };
    }
    if (preset === '30days') {
      const past = new Date();
      past.setDate(today.getDate() - 29);
      return { startDate: formatDate(past), endDate: formatDate(today) };
    }
    // Default 7 days
    const past7 = new Date();
    past7.setDate(today.getDate() - 6);
    return { startDate: formatDate(past7), endDate: formatDate(today) };
  };

  const [dateRange, setDateRange] = useState(getDateRange());

  const handlePresetChange = (newPreset: DatePreset) => {
    setPreset(newPreset);
    if (newPreset !== 'custom') {
      const today = new Date();
      const formatDate = (d: Date) => d.toISOString().split('T')[0];
      if (newPreset === 'today') {
        const dStr = formatDate(today);
        setDateRange({ startDate: dStr, endDate: dStr });
      } else if (newPreset === 'yesterday') {
        const y = new Date();
        y.setDate(today.getDate() - 1);
        const yStr = formatDate(y);
        setDateRange({ startDate: yStr, endDate: yStr });
      } else if (newPreset === '30days') {
        const past = new Date();
        past.setDate(today.getDate() - 29);
        setDateRange({ startDate: formatDate(past), endDate: formatDate(today) });
      } else if (newPreset === '7days') {
        const past7 = new Date();
        past7.setDate(today.getDate() - 6);
        setDateRange({ startDate: formatDate(past7), endDate: formatDate(today) });
      }
    }
  };

  // Queries
  const {
    data: summaryData,
    isLoading: summaryLoading,
    isRefetching: summaryRefetching,
    refetch: refetchSummary,
    error: summaryError,
  } = useQuery({
    queryKey: ['report-summary', dateRange.startDate, dateRange.endDate, department],
    queryFn: () =>
      fetchReportSummary({
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        department: department === 'all' ? undefined : department,
      }),
  });

  const {
    data: employeeData,
    isLoading: employeeLoading,
    refetch: refetchEmployees,
  } = useQuery({
    queryKey: ['report-employees', dateRange.startDate, dateRange.endDate, department, searchTerm, page],
    queryFn: () =>
      fetchEmployeeReports({
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        department: department === 'all' ? undefined : department,
        search: searchTerm || undefined,
        page,
        limit: 15,
      }),
  });

  const handleExport = async (type: 'timesheets' | 'employees' | 'applications' | 'browsing') => {
    try {
      setIsExporting(true);
      setExportDropdownOpen(false);
      await exportReportCSV({
        type,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        department: department === 'all' ? undefined : department,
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

  const getCategoryColor = (cat: string) => {
    switch (cat.toLowerCase()) {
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
      {summaryError && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between">
          <span>Failed to load summary metrics. Please check network connectivity or refresh.</span>
          <button onClick={() => refetchSummary()} className="underline hover:text-white">Retry</button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800 backdrop-blur-sm">
        <div>
          <div className="flex items-center gap-2 text-brand-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <FileBarChart2 className="w-4 h-4" />
            <span>Phase 11 • Workforce Analytics & Intelligence</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">Workforce Reports & Executive Insights</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Cross-tenant consolidated attendance, application engagement, and productivity metrics
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Preset Buttons */}
          <div className="bg-slate-950/80 p-1 rounded-xl border border-slate-800 flex items-center text-xs">
            <button
              onClick={() => handlePresetChange('today')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                preset === 'today'
                  ? 'bg-brand-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Today
            </button>
            <button
              onClick={() => handlePresetChange('yesterday')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                preset === 'yesterday'
                  ? 'bg-brand-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Yesterday
            </button>
            <button
              onClick={() => handlePresetChange('7days')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                preset === '7days'
                  ? 'bg-brand-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Last 7 Days
            </button>
            <button
              onClick={() => handlePresetChange('30days')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                preset === '30days'
                  ? 'bg-brand-500 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Last 30 Days
            </button>
          </div>

          {/* Date Range Inputs */}
          <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-800 text-xs text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="date"
              value={dateRange.startDate}
              onChange={(e) => {
                setPreset('custom');
                setDateRange((prev) => ({ ...prev, startDate: e.target.value }));
              }}
              className="bg-transparent border-0 text-slate-200 focus:outline-none focus:ring-0 text-xs p-0"
            />
            <span className="text-slate-600">to</span>
            <input
              type="date"
              value={dateRange.endDate}
              onChange={(e) => {
                setPreset('custom');
                setDateRange((prev) => ({ ...prev, endDate: e.target.value }));
              }}
              className="bg-transparent border-0 text-slate-200 focus:outline-none focus:ring-0 text-xs p-0"
            />
          </div>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
              disabled={isExporting}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold transition-all shadow-md shadow-brand-600/20 disabled:opacity-50"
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

          {/* Refresh Button */}
          <button
            onClick={() => {
              refetchSummary();
              refetchEmployees();
            }}
            disabled={summaryLoading || summaryRefetching}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-all border border-slate-700"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${summaryRefetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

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

          <div className="flex items-center gap-3">
            {/* Department Filter */}
            <div className="flex items-center gap-2 bg-slate-950/80 px-2.5 py-1.5 rounded-xl border border-slate-800 text-xs">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setPage(1);
                }}
                className="bg-transparent border-0 text-slate-200 focus:outline-none focus:ring-0 text-xs p-0 cursor-pointer"
              >
                <option value="all" className="bg-slate-900 text-slate-200">All Departments</option>
                <option value="Engineering" className="bg-slate-900 text-slate-200">Engineering</option>
                <option value="Product" className="bg-slate-900 text-slate-200">Product</option>
                <option value="Sales" className="bg-slate-900 text-slate-200">Sales</option>
                <option value="Marketing" className="bg-slate-900 text-slate-200">Marketing</option>
                <option value="Operations" className="bg-slate-900 text-slate-200">Operations</option>
                <option value="General" className="bg-slate-900 text-slate-200">General</option>
              </select>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search employee..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                className="bg-slate-950/80 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-brand-500"
              />
            </div>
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
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No employee metrics found for the selected criteria.
                  </td>
                </tr>
              ) : (
                employeeData.data.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-800/30 transition-colors">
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
    </div>
  );
};

export default ReportsPage;
