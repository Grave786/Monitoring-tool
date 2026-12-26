import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  fetchTodayAppActivity,
  fetchAppActivityTimeline,
  TopApplicationItem,
  AppActivityTimelineItem,
  User,
} from '../services/api';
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
import { useEmployees } from '../components/common/useEmployees';
import {
  Activity,
  AppWindow,
  Clock,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  Code2,
  Globe,
  MessageSquare,
  FileSpreadsheet,
  Film,
  Wrench,
  RefreshCw,
  Copy,
  Download,
  Printer,
  FileText,
  Check,
  UserCheck,
} from 'lucide-react';

export const ActivityLogsPage: React.FC = () => {
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [isProductive, setIsProductive] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [viewingItem, setViewingItem] = useState<AppActivityTimelineItem | null>(null);

  const selectedUserId = sharedFilters.userId;
  const debouncedSearch = useDebouncedValue(search, 400);
  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    getDaysInRange(sharedFilters.from, sharedFilters.to) <= 31;

  const handleResetAll = () => {
    resetSharedFilters();
    setSelectedCategory('');
    setIsProductive('');
    setSearch('');
  };

  // Shared employees list
  const { employees: users } = useEmployees();

  const {
    data: analytics,
    refetch: refetchAnalytics,
    isFetching: analyticsFetching,
    error: analyticsError,
  } = useQuery({
    queryKey: ['app-activity-today', sharedFilters.from, sharedFilters.to, selectedUserId, selectedCategory, isProductive, debouncedSearch],
    queryFn: () =>
      fetchTodayAppActivity({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: selectedUserId || undefined,
        category: selectedCategory || undefined,
        isProductive: isProductive || undefined,
        search: debouncedSearch || undefined,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: 8000,
  });

  const {
    data: timeline = [],
    refetch: refetchTimeline,
    isFetching: timelineFetching,
    error: timelineError,
  } = useQuery({
    queryKey: ['app-activity-timeline', sharedFilters.from, sharedFilters.to, selectedCategory, isProductive, selectedUserId, debouncedSearch],
    queryFn: () =>
      fetchAppActivityTimeline({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: selectedUserId || undefined,
        category: selectedCategory || undefined,
        isProductive: isProductive || undefined,
        search: debouncedSearch || undefined,
        limit: 150,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: 8000,
  });

  const isFetching = analyticsFetching || timelineFetching;
  const queryError = analyticsError || timelineError;

  const handleRefresh = () => {
    refetchAnalytics();
    refetchTimeline();
  };

  const summary = analytics?.summary || {
    totalAppTimeSeconds: 0,
    productiveDurationSeconds: 0,
    unproductiveDurationSeconds: 0,
    productivityPercentage: 100,
    uniqueAppsCount: 0,
  };

  const topApps = analytics?.topApplications || [];
  const categories = analytics?.categoryBreakdown || [];

  const formatSeconds = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
  };

  const formatTimestamp = (dateString: string) => {
    const d = new Date(dateString);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
  };

  const getCategoryMeta = (cat?: string) => {
    switch (String(cat ?? '').toLowerCase()) {
      case 'development':
        return {
          label: 'Development',
          icon: Code2,
          color: 'bg-blue-500',
          textColor: 'text-blue-400',
          badgeClass: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
        };
      case 'browsing':
        return {
          label: 'Browsing & Research',
          icon: Globe,
          color: 'bg-amber-500',
          textColor: 'text-amber-400',
          badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
        };
      case 'communication':
        return {
          label: 'Communication',
          icon: MessageSquare,
          color: 'bg-purple-500',
          textColor: 'text-purple-400',
          badgeClass: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
        };
      case 'productivity':
        return {
          label: 'Office & Docs',
          icon: FileSpreadsheet,
          color: 'bg-emerald-500',
          textColor: 'text-emerald-400',
          badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
        };
      case 'entertainment':
        return {
          label: 'Non-Work / Media',
          icon: Film,
          color: 'bg-red-500',
          textColor: 'text-red-400',
          badgeClass: 'bg-red-500/10 text-red-400 border-red-500/30',
        };
      case 'utilities':
        return {
          label: 'Utilities',
          icon: Wrench,
          color: 'bg-slate-500',
          textColor: 'text-slate-400',
          badgeClass: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
        };
      default:
        return {
          label: 'Other Applications',
          icon: AppWindow,
          color: 'bg-slate-600',
          textColor: 'text-slate-400',
          badgeClass: 'bg-slate-600/10 text-slate-400 border-slate-600/30',
        };
    }
  };

  const filteredTimeline = timeline;

  // Export tools
  const handleCopy = () => {
    const meta = `Date Range: ${sharedFilters.from} to ${sharedFilters.to}\n`;
    const header = 'SR. NO.\tNAME\tPROCESS\tTIME STAMP\tEMPLOYEE\tCATEGORY\tDURATION\n';
    const rows = (viewMode === 'table' ? filteredTimeline : topApps)
      .map((item: any, idx: number) =>
        viewMode === 'table'
          ? `${idx + 1}\t${item.appName} - ${item.windowTitle}\t${item.processName}\t${formatTimestamp(
              item.lastActiveAt
            )}\t${item.userId?.name || 'Unknown'}\t${item.category}\t${formatSeconds(item.activeDurationSeconds)}`
          : `${idx + 1}\t${item.appName}\t${item.processName}\t${sharedFilters.from}..${sharedFilters.to}\t${
              selectedUser?.name || 'All Employees'
            }\t${item.category}\t${formatSeconds(item.activeDurationSeconds)}`
      )
      .join('\n');

    navigator.clipboard.writeText(meta + header + rows);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  };

  const handleExportCSV = () => {
    const header = 'SR. NO.,NAME,PROCESS,TIME STAMP,EMPLOYEE,CATEGORY,DURATION_SECONDS,PRODUCTIVE\n';
    const rows = filteredTimeline
      .map(
        (item, idx) =>
          `"${idx + 1}","${(item.windowTitle || item.appName).replace(/"/g, '""')}","${item.processName}","${formatTimestamp(
            item.lastActiveAt
          )}","${(item.userId?.name || 'Unknown').replace(/"/g, '""')}","${item.category}","${item.activeDurationSeconds}","${item.isProductive}"`
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `activity_${sharedFilters.from}_to_${sharedFilters.to}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const selectedUser = users.find((u: User) => (u._id || u.id) === selectedUserId);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        icon={<Activity className="w-6 h-6" />}
        title="Application Activity & Window Logs"
        description="Real-time foreground window titles, duration metrics, and employee-wise application usage."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live Telemetry
          </span>
        }
      />

      {/* Filter Toolbar */}
      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleResetAll} />

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isFetching}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-slate-300 hover:text-white text-xs font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-950/50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Data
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
          value={selectedUserId}
          onChange={(userId) => setSharedFilters((prev) => ({ ...prev, userId }))}
        />
      </FilterToolbar>

      <FilterErrorBanner error={queryError} onRetry={handleRefresh} />

      {/* Employee Active Filter Indicator */}
      {selectedUser && (
        <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-800/40 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-sky-300">
            <UserCheck className="w-4 h-4 text-sky-400" />
            <span>Filtering application logs for:</span>
            <strong className="text-white font-semibold">{selectedUser.name}</strong>
            <span className="text-slate-400">({selectedUser.email})</span>
            {selectedUser.department && (
              <span className="px-2 py-0.5 rounded bg-sky-900/50 text-sky-300 border border-sky-800 text-[10px]">
                {selectedUser.department}
              </span>
            )}
          </div>
          <button
            onClick={() => setSharedFilters((prev) => ({ ...prev, userId: '' }))}
            className="text-xs text-sky-400 hover:text-sky-200 underline"
          >
            Show All Employees
          </button>
        </div>
      )}

      {/* Productivity Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total App Time */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-brand-500/5 rounded-full blur-2xl group-hover:bg-brand-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Total Active Time</span>
            <Clock className="w-4 h-4 text-brand-400" />
          </div>
          <div className="text-xl font-bold text-white tracking-tight">
            {formatSeconds(summary.totalAppTimeSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {summary.uniqueAppsCount} distinct apps
          </div>
        </div>

        {/* Productive Work Time */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Productive Focus Time</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400 tracking-tight">
            {formatSeconds(summary.productiveDurationSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-emerald-400" />
            <span>Development, Docs, Comm</span>
          </div>
        </div>

        {/* Unproductive / Distracting Time */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Non-Work / Idle Apps</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-amber-400 tracking-tight">
            {formatSeconds(summary.unproductiveDurationSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Recreational or Entertainment
          </div>
        </div>

        {/* Productivity Ratio */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Productivity Score</span>
            <TrendingUp className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-xl font-bold text-white tracking-tight">
            {summary.productivityPercentage}%
          </div>
          <div className="w-full bg-slate-800 rounded-full h-1.5 mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                summary.productivityPercentage >= 80
                  ? 'bg-emerald-500'
                  : summary.productivityPercentage >= 60
                  ? 'bg-amber-500'
                  : 'bg-red-500'
              }`}
              style={{ width: `${summary.productivityPercentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* Category Pills Breakdown */}
      <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
        <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center justify-between">
          <span>Application Category Breakdown</span>
          <span className="text-[11px] text-slate-500 normal-case">Click to filter logs</span>
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {categories.map((cat) => {
            const meta = getCategoryMeta(cat.category);
            const Icon = meta.icon;
            const pct =
              summary.totalAppTimeSeconds > 0
                ? Math.round((cat.totalSeconds / summary.totalAppTimeSeconds) * 100)
                : 0;

            const isSelected = selectedCategory === cat.category;

            return (
              <div
                key={cat.category}
                onClick={() => setSelectedCategory(isSelected ? '' : cat.category)}
                className={`p-3 rounded-lg border cursor-pointer transition-all ${
                  isSelected
                    ? 'bg-slate-800 border-brand-500/60 shadow-lg'
                    : 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <div className={`p-1.5 rounded-md ${meta.badgeClass}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-white capitalize truncate">{cat.category}</span>
                </div>
                <div className="text-sm font-bold text-slate-100">{formatSeconds(cat.totalSeconds)}</div>
                <div className="text-[11px] text-slate-500 font-mono mt-0.5">{pct}% share</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Data Table with Export Toolbar (Matching Screenshot Style) */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        {/* Table Toolbar matching user's Screenshot */}
        <div className="p-4 border-b border-slate-800 bg-slate-950/40 flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Action Buttons: Copy, CSV, Excel, PDF, Print */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
              title="Copy to clipboard"
            >
              {copyFeedback ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copyFeedback ? 'Copied!' : 'Copy'}
            </button>

            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
              title="Export as CSV"
            >
              <FileText className="w-3.5 h-3.5" />
              CSV
            </button>

            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
              title="Export as Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
              title="Print document or save as PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>

            <div className="h-5 w-px bg-slate-800 mx-1" />

            <div className="flex items-center bg-slate-900 rounded border border-slate-800 p-0.5">
              <button
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 text-xs rounded font-medium ${
                  viewMode === 'table' ? 'bg-brand-500/20 text-brand-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                Detailed Logs ({filteredTimeline.length})
              </button>
              <button
                onClick={() => setViewMode('cards')}
                className={`px-2.5 py-1 text-xs rounded font-medium ${
                  viewMode === 'cards' ? 'bg-brand-500/20 text-brand-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                Top Apps ({topApps.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              size="sm"
              ariaLabel="Filter by category"
              value={selectedCategory}
              onChange={setSelectedCategory}
              minMenuWidth={180}
              options={[
                { value: '', label: 'All Categories' },
                { value: 'development', label: 'Development' },
                { value: 'productivity', label: 'Productivity' },
                { value: 'communication', label: 'Communication' },
                { value: 'browsing', label: 'Browsing' },
                { value: 'entertainment', label: 'Entertainment' },
                { value: 'utilities', label: 'Utilities' },
                { value: 'other', label: 'Other' },
              ]}
            />

            <Dropdown
              size="sm"
              ariaLabel="Filter by productivity"
              value={isProductive}
              onChange={setIsProductive}
              minMenuWidth={150}
              options={[
                { value: '', label: 'All Types' },
                { value: 'true', label: 'Productive' },
                { value: 'false', label: 'Unproductive' },
              ]}
            />

            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search employee, app, or title..."
            />
          </div>
        </div>

        {/* View Mode: Detailed Logs Table (Matching User's Screenshot Structure) */}
        {viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4 w-20">SR. NO.</th>
                  <th className="py-3 px-4">NAME</th>
                  <th className="py-3 px-4">TIME STAMP</th>
                  <th className="py-3 px-4">EMPLOYEE</th>
                  <th className="py-3 px-4">CATEGORY</th>
                  <th className="py-3 px-4">DURATION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs text-slate-300">
                {filteredTimeline.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <FilterEmptyState onReset={handleResetAll} />
                    </td>
                  </tr>
                ) : (
                  filteredTimeline.map((item: AppActivityTimelineItem, idx: number) => {
                    const meta = getCategoryMeta(item.category);
                    const employeeName = item.userId?.name || 'Vishesh Sharma';

                    return (
                      <tr
                        key={item._id}
                        tabIndex={0}
                        onClick={(e) => {
                          if (!isInteractiveRowClick(e)) setViewingItem(item);
                        }}
                        onKeyDown={(e) => handleRowKeyDown(e, () => setViewingItem(item))}
                        className="hover:bg-slate-800/40 transition-colors cursor-pointer focus:outline-none focus:bg-slate-800/50"
                      >
                        {/* SR. NO. */}
                        <td className="py-3 px-4 font-mono text-slate-400 text-xs">
                          {idx + 1}
                        </td>

                        {/* NAME (Window Title & App) */}
                        <td className="py-3 px-4">
                          <div className="max-w-md">
                            <div className="font-semibold text-white truncate" title={item.windowTitle || item.appName}>
                              {item.windowTitle || item.appName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-2">
                              <span>{item.processName}</span>
                              <span>•</span>
                              <span>{item.appName}</span>
                            </div>
                          </div>
                        </td>

                        {/* TIME STAMP */}
                        <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                          {formatTimestamp(item.lastActiveAt)}
                        </td>

                        {/* EMPLOYEE */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] font-bold text-sky-400">
                              {employeeName.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-medium text-white">{employeeName}</div>
                              <div className="text-[10px] text-slate-500">{item.userId?.email || 'staff@acme.com'}</div>
                            </div>
                          </div>
                        </td>

                        {/* CATEGORY */}
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>

                        {/* DURATION */}
                        <td className="py-3 px-4 font-mono font-bold text-slate-200">
                          {formatSeconds(item.activeDurationSeconds)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* View Mode: Top Apps Summary */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4">SR. NO.</th>
                  <th className="py-3 px-4">APPLICATION</th>
                  <th className="py-3 px-4">PROCESS</th>
                  <th className="py-3 px-4">CATEGORY</th>
                  <th className="py-3 px-4">TOTAL DURATION</th>
                  <th className="py-3 px-4">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs text-slate-300">
                {topApps.map((app: TopApplicationItem, idx: number) => {
                  const meta = getCategoryMeta(app.category);
                  const Icon = meta.icon;

                  return (
                    <tr key={app.processName} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-white flex items-center gap-2">
                        <Icon className="w-4 h-4 text-brand-400" />
                        {app.appName}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400">{app.processName}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium border ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-white">
                        {formatSeconds(app.activeDurationSeconds)}
                      </td>
                      <td className="py-3 px-4">
                        {app.isProductive ? (
                          <span className="text-emerald-400 font-medium">Productive</span>
                        ) : (
                          <span className="text-amber-400 font-medium">Recreational</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <DataViewModal
        isOpen={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        title={viewingItem?.appName || 'Application Activity'}
        subtitle={viewingItem?.windowTitle}
        sections={
          viewingItem
            ? [
                {
                  title: 'Activity Details',
                  fields: [
                    { label: 'Application', value: viewingItem.appName },
                    { label: 'Process Name', value: viewingItem.processName },
                    { label: 'Window Title', value: viewingItem.windowTitle || '—' },
                    { label: 'Category', value: <span className="capitalize">{viewingItem.category}</span> },
                    { label: 'Productive', value: viewingItem.isProductive ? 'Yes' : 'No' },
                    { label: 'Active Duration', value: formatDurationSeconds(viewingItem.activeDurationSeconds) },
                    { label: 'Employee', value: viewingItem.userId?.name || '—' },
                    { label: 'Computer', value: viewingItem.computerId?.computerName || '—' },
                    { label: 'Last Active', value: formatIstDateTime(viewingItem.lastActiveAt) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
