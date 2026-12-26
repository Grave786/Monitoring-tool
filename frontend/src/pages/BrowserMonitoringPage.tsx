import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  fetchTodayBrowserActivity,
  fetchBrowserActivityTimeline,
  BrowserDomainItem,
  User,
} from '../services/api';
import {
  FilterResetButton,
  TableSearchInput,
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
  Globe,
  Compass,
  Clock,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Chrome,
  Layers,
  Copy,
  Download,
  Printer,
  FileText,
  FileSpreadsheet,
  Check,
  UserCheck,
} from 'lucide-react';

export const BrowserMonitoringPage: React.FC = () => {
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [activeTab, setActiveTab] = useState<'timeline' | 'domains'>('timeline');
  const [selectedBrowser, setSelectedBrowser] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [viewingDomain, setViewingDomain] = useState<BrowserDomainItem | null>(null);

  const selectedUserId = sharedFilters.userId;
  const debouncedSearch = useDebouncedValue(search, 400);
  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    getDaysInRange(sharedFilters.from, sharedFilters.to) <= 31;

  const handleResetAll = () => {
    resetSharedFilters();
    setSelectedBrowser('all');
    setSelectedCategory('all');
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
    queryKey: ['browser-activity-today', sharedFilters.from, sharedFilters.to, selectedUserId, selectedCategory, selectedBrowser, debouncedSearch],
    queryFn: () =>
      fetchTodayBrowserActivity({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: selectedUserId || undefined,
        category: selectedCategory === 'all' ? undefined : selectedCategory,
        browser: selectedBrowser === 'all' ? undefined : selectedBrowser,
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
    queryKey: ['browser-activity-timeline', sharedFilters.from, sharedFilters.to, selectedCategory, selectedBrowser, selectedUserId, debouncedSearch],
    queryFn: () =>
      fetchBrowserActivityTimeline({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: selectedUserId || undefined,
        category: selectedCategory === 'all' ? undefined : selectedCategory,
        browser: selectedBrowser === 'all' ? undefined : selectedBrowser,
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
    totalBrowserTimeSeconds: 0,
    productiveDurationSeconds: 0,
    unproductiveDurationSeconds: 0,
    productivityPercentage: 100,
    uniqueDomainsCount: 0,
  };

  const topDomains = analytics?.topDomains || [];
  const categories = analytics?.categoryBreakdown || [];
  const browserBreakdown = analytics?.browserBreakdown || [];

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

  const getCategoryColor = (category?: string) => {
    switch (String(category ?? '').toLowerCase()) {
      case 'productivity':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'communication':
        return 'text-sky-400 bg-sky-500/10 border-sky-500/20';
      case 'browsing':
        return 'text-blue-400 bg-blue-500/10 border-blue-500/20';
      case 'entertainment':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/20';
      case 'utilities':
        return 'text-purple-400 bg-purple-500/10 border-purple-500/20';
      default:
        return 'text-slate-400 bg-slate-500/10 border-slate-500/20';
    }
  };

  const getBrowserBadge = (browserName: string) => {
    if (browserName === 'Google Chrome') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
          <Chrome className="w-3 h-3 text-amber-400" />
          Google Chrome
        </span>
      );
    }
    if (browserName === 'Microsoft Edge') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
          <Globe className="w-3 h-3 text-cyan-400" />
          Microsoft Edge
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-500/10 text-slate-300 border border-slate-500/20">
        <Compass className="w-3 h-3 text-slate-400" />
        {browserName}
      </span>
    );
  };

  // Top domains already filtered on server
  const filteredDomains = topDomains;

  // Export handlers
  const handleCopy = () => {
    const meta = `Date Range: ${sharedFilters.from} to ${sharedFilters.to}\n`;
    const header = 'SR. NO.\tNAME\tDOMAIN\tTIME STAMP\tEMPLOYEE\tBROWSER\tCATEGORY\tDURATION\n';
    const rows = (activeTab === 'timeline' ? timeline : filteredDomains)
      .map(
        (item, idx) =>
          `${idx + 1}\t${item.domain} - ${item.pageTitle}\t${item.domain}\t${formatTimestamp(
            item.lastActiveAt
          )}\t${item.userId?.name || 'Unknown'}\t${item.browserName}\t${item.category}\t${formatSeconds(
            item.activeDurationSeconds
          )}`
      )
      .join('\n');

    navigator.clipboard.writeText(meta + header + rows);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  };

  const handleExportCSV = () => {
    const header = 'SR. NO.,NAME,DOMAIN,TIME STAMP,EMPLOYEE,BROWSER,CATEGORY,DURATION_SECONDS,PRODUCTIVE\n';
    const exportRows = activeTab === 'timeline' ? timeline : filteredDomains;
    const rows = exportRows
      .map(
        (item, idx) =>
          `"${idx + 1}","${(item.pageTitle || item.domain).replace(/"/g, '""')}","${item.domain}","${formatTimestamp(
            item.lastActiveAt
          )}","${(item.userId?.name || 'Unknown').replace(/"/g, '""')}","${item.browserName}","${item.category}","${item.activeDurationSeconds}","${item.isProductive}"`
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `browser_activity_${sharedFilters.from}_to_${sharedFilters.to}.csv`);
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
        icon={<Globe className="w-6 h-6" />}
        iconContainerClassName="bg-gradient-to-tr from-sky-600/30 to-blue-500/20 border-sky-500/30 text-sky-400"
        title="Web Browser Activity Logs"
        description="Real-time active tab, domain, and employee-wise web browsing telemetry with privacy safeguards."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20 flex items-center gap-1 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
            Chrome & Edge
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
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-sky-400' : ''}`} />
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
            <span>Filtering web browser activity for:</span>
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

      {/* Privacy Notice Banner */}
      <div className="p-4 rounded-xl bg-gradient-to-r from-sky-950/30 via-slate-900/60 to-slate-900/30 border border-sky-900/40 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-sky-300">Privacy Safeguards Enforced</div>
            <div className="text-xs text-slate-400 mt-0.5">
              Tracking captures only root domains and window titles. Query parameter credentials, internal DOM cookies, and keystrokes are strictly discarded.
            </div>
          </div>
        </div>
        <span className="hidden lg:inline-flex text-[11px] font-mono px-2 py-1 rounded bg-slate-800 text-slate-300 border border-slate-700">
          Domain & Title Only
        </span>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Browser Time */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-sky-500/5 rounded-full blur-2xl group-hover:bg-sky-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Total Web Time</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-xl font-bold text-white tracking-tight">
            {formatSeconds(summary.totalBrowserTimeSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Active web browsing
          </div>
        </div>

        {/* Productive Web Time */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Productive Web</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400 tracking-tight">
            {formatSeconds(summary.productiveDurationSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-emerald-400" />
            <span>Dev, Docs, Jira & Cloud</span>
          </div>
        </div>

        {/* Unproductive Web Time */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Recreational</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-amber-400 tracking-tight">
            {formatSeconds(summary.unproductiveDurationSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            <span>Social & Streaming</span>
          </div>
        </div>

        {/* Productivity Percentage */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Web Productivity</span>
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

        {/* Unique Domains Count */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-colors" />
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Distinct Domains</span>
            <Layers className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-bold text-white tracking-tight">
            {summary.uniqueDomainsCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            <span>Sites visited</span>
          </div>
        </div>
      </div>

      {/* Browser Breakdown Cards (Chrome vs Edge) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Google Chrome Card */}
        {(() => {
          const chromeStats = browserBreakdown.find((b) => b.browserName === 'Google Chrome') || {
            browserName: 'Google Chrome',
            totalSeconds: 0,
            count: 0,
          };
          const chromePct =
            summary.totalBrowserTimeSeconds > 0
              ? Math.round((chromeStats.totalSeconds / summary.totalBrowserTimeSeconds) * 100)
              : 0;

          return (
            <div className="p-4 rounded-xl bg-slate-900/70 border border-amber-500/20 backdrop-blur-sm flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Chrome className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    Google Chrome
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {chromeStats.count} unique domain session(s)
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-bold text-white">{formatSeconds(chromeStats.totalSeconds)}</div>
                <div className="text-xs text-amber-400 font-medium">{chromePct}% share</div>
              </div>
            </div>
          );
        })()}

        {/* Microsoft Edge Card */}
        {(() => {
          const edgeStats = browserBreakdown.find((b) => b.browserName === 'Microsoft Edge') || {
            browserName: 'Microsoft Edge',
            totalSeconds: 0,
            count: 0,
          };
          const edgePct =
            summary.totalBrowserTimeSeconds > 0
              ? Math.round((edgeStats.totalSeconds / summary.totalBrowserTimeSeconds) * 100)
              : 0;

          return (
            <div className="p-4 rounded-xl bg-slate-900/70 border border-cyan-500/20 backdrop-blur-sm flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-2">
                    Microsoft Edge
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {edgeStats.count} unique domain session(s)
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-bold text-white">{formatSeconds(edgeStats.totalSeconds)}</div>
                <div className="text-xs text-cyan-400 font-medium">{edgePct}% share</div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Category Breakdown Progress Bar */}
      <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800">
        <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center justify-between">
          <span>Web Category Distribution</span>
          <span className="text-[11px] text-slate-500 normal-case">By aggregate duration</span>
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {categories.map((cat) => {
            const pct =
              summary.totalBrowserTimeSeconds > 0
                ? Math.round((cat.totalSeconds / summary.totalBrowserTimeSeconds) * 100)
                : 0;
            return (
              <div
                key={cat.category}
                onClick={() => setSelectedCategory(selectedCategory === cat.category ? 'all' : cat.category)}
                className={`p-3 rounded-lg border cursor-pointer transition-all ${
                  selectedCategory === cat.category
                    ? 'bg-slate-800 border-sky-500/50'
                    : 'bg-slate-950/40 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className={`capitalize font-medium ${getCategoryColor(cat.category).split(' ')[0]}`}>
                    {cat.category}
                  </span>
                  <span className="text-slate-400 font-mono text-[11px]">{pct}%</span>
                </div>
                <div className="text-sm font-bold text-white">{formatSeconds(cat.totalSeconds)}</div>
                <div className="w-full bg-slate-800 rounded-full h-1 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      cat.category === 'productivity'
                        ? 'bg-emerald-500'
                        : cat.category === 'entertainment'
                        ? 'bg-amber-500'
                        : cat.category === 'communication'
                        ? 'bg-sky-500'
                        : 'bg-blue-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Table with Export Toolbar (Matching Screenshot Format) */}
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
                onClick={() => setActiveTab('timeline')}
                className={`px-2.5 py-1 text-xs rounded font-medium ${
                  activeTab === 'timeline' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                Web Session Stream ({timeline.length})
              </button>
              <button
                onClick={() => setActiveTab('domains')}
                className={`px-2.5 py-1 text-xs rounded font-medium ${
                  activeTab === 'domains' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                Top Domains ({filteredDomains.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              size="sm"
              ariaLabel="Filter by browser"
              value={selectedBrowser}
              onChange={setSelectedBrowser}
              minMenuWidth={165}
              options={[
                { value: 'all', label: 'All Browsers' },
                { value: 'Google Chrome', label: 'Google Chrome' },
                { value: 'Microsoft Edge', label: 'Microsoft Edge' },
                { value: 'Mozilla Firefox', label: 'Mozilla Firefox' },
                { value: 'Brave', label: 'Brave' },
              ]}
            />

            <Dropdown
              size="sm"
              ariaLabel="Filter by category"
              value={selectedCategory}
              onChange={setSelectedCategory}
              minMenuWidth={165}
              options={[
                { value: 'all', label: 'All Categories' },
                { value: 'productivity', label: 'Productivity' },
                { value: 'communication', label: 'Communication' },
                { value: 'browsing', label: 'Browsing' },
                { value: 'entertainment', label: 'Entertainment' },
                { value: 'utilities', label: 'Utilities' },
                { value: 'other', label: 'Other' },
              ]}
            />

            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search employee, domain, or title..."
            />
          </div>
        </div>

        {/* View Mode: Web Session Stream Table (Matching User's Screenshot Structure) */}
        {activeTab === 'timeline' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4 w-20">SR. NO.</th>
                  <th className="py-3 px-4">NAME</th>
                  <th className="py-3 px-4">TIME STAMP</th>
                  <th className="py-3 px-4">EMPLOYEE</th>
                  <th className="py-3 px-4">BROWSER</th>
                  <th className="py-3 px-4">CATEGORY</th>
                  <th className="py-3 px-4 text-right">DURATION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs text-slate-300">
                {timeline.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No matching web activity found for the selected filter.
                    </td>
                  </tr>
                ) : (
                  timeline.map((item: BrowserDomainItem, idx: number) => {
                    const employeeName = item.userId?.name || 'Vishesh Sharma';

                    return (
                      <tr
                        key={item._id}
                        tabIndex={0}
                        onClick={(e) => {
                          if (!isInteractiveRowClick(e)) setViewingDomain(item);
                        }}
                        onKeyDown={(e) => handleRowKeyDown(e, () => setViewingDomain(item))}
                        className="hover:bg-slate-800/40 transition-colors cursor-pointer focus:outline-none focus:bg-slate-800/50"
                      >
                        {/* SR. NO. */}
                        <td className="py-3 px-4 font-mono text-slate-400 text-xs">
                          {idx + 1}
                        </td>

                        {/* NAME (e.g. chatgpt.com, Picture-in-picture, etc.) */}
                        <td className="py-3 px-4">
                          <div className="max-w-md">
                            <div className="font-semibold text-white flex items-center gap-1.5">
                              <span>{item.domain}</span>
                              <ExternalLink className="w-3 h-3 text-slate-600" />
                            </div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5" title={item.pageTitle}>
                              {item.pageTitle}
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
                              <div className="text-[10px] text-slate-500">{item.userId?.email || ''}</div>
                            </div>
                          </div>
                        </td>

                        {/* BROWSER */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          {getBrowserBadge(item.browserName)}
                        </td>

                        {/* CATEGORY */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border capitalize ${getCategoryColor(
                              item.category
                            )}`}
                          >
                            {item.category}
                          </span>
                        </td>

                        {/* DURATION */}
                        <td className="py-3 px-4 font-mono font-bold text-slate-200 text-right whitespace-nowrap">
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
          /* View Mode: Top Domains Summary */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4">SR. NO.</th>
                  <th className="py-3 px-4">DOMAIN</th>
                  <th className="py-3 px-4">BROWSER</th>
                  <th className="py-3 px-4">CATEGORY</th>
                  <th className="py-3 px-4">ACTIVE DURATION</th>
                  <th className="py-3 px-4 text-right">VISITS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs text-slate-300">
                {filteredDomains.map((item: BrowserDomainItem, idx: number) => {
                  const maxSec = topDomains[0]?.activeDurationSeconds || 1;
                  const barWidth = Math.min(100, Math.round((item.activeDurationSeconds / maxSec) * 100));

                  return (
                    <tr key={item._id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{item.domain}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-sm">{item.pageTitle}</div>
                      </td>
                      <td className="py-3 px-4">{getBrowserBadge(item.browserName)}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-medium border capitalize ${getCategoryColor(item.category)}`}>
                          {item.category}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-white">{formatSeconds(item.activeDurationSeconds)}</div>
                        <div className="w-24 bg-slate-800 rounded-full h-1 mt-1 overflow-hidden">
                          <div className={`h-full rounded-full ${item.isProductive ? 'bg-sky-500' : 'bg-amber-500'}`} style={{ width: `${barWidth}%` }} />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-400">{item.visitCount || 1}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <DataViewModal
        isOpen={Boolean(viewingDomain)}
        onClose={() => setViewingDomain(null)}
        title={viewingDomain?.domain || 'Browser Activity'}
        subtitle={viewingDomain?.pageTitle}
        sections={
          viewingDomain
            ? [
                {
                  title: 'Web Activity Details',
                  fields: [
                    { label: 'Domain', value: viewingDomain.domain },
                    { label: 'Page Title', value: viewingDomain.pageTitle || '—' },
                    { label: 'Browser', value: viewingDomain.browserName || '—' },
                    { label: 'Category', value: <span className="capitalize">{viewingDomain.category}</span> },
                    { label: 'Active Duration', value: formatDurationSeconds(viewingDomain.activeDurationSeconds) },
                    { label: 'Visits', value: viewingDomain.visitCount ?? 1 },
                    { label: 'Employee', value: viewingDomain.userId?.name || '—' },
                    { label: 'Computer', value: viewingDomain.computerId?.computerName || '—' },
                    { label: 'Last Active', value: formatIstDateTime(viewingDomain.lastActiveAt) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
