import React, { useEffect, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Users,
  Wifi,
  Clock,
  Activity,
  TrendingUp,
  PauseCircle,
  RefreshCw,
  CalendarCheck,
  AppWindow,
  Globe,
  Cpu,
  Camera,
  ArrowRight,
  AlertTriangle,
  FileBarChart2,
} from 'lucide-react';
import {
  fetchDashboardSummary,
  fetchDashboardIdleNow,
  getScreenshotImageUrl,
  IdleNowEmployee,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { PageHeader } from '../components/common/PageHeader';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { DateRangeFilter } from '../components/common/DateRangeFilter';
import {
  DataViewModal,
  formatIstDateTime,
  handleRowKeyDown,
} from '../components/common/DataViewModal';
import {
  formatDateRangeLabel,
  formatShortIstDate,
  getDaysInRange,
  useSharedFilters,
} from '../components/common/FilterBar';

interface DashboardOverviewProps {
  onNavigate?: (path: string) => void;
}

function getIstGreeting(): string {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
  const hour = parseInt(hourStr, 10);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function formatIstTime12h(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

function formatHhmm12h(hhmm?: string): string {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr, 10);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

const SectionSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading section">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-9 rounded-lg bg-slate-800/60" />
    ))}
  </div>
);

const SectionEmpty: React.FC = () => (
  <div className="py-8 text-center text-xs text-slate-400">
    No activity recorded for this period
  </div>
);

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({ onNavigate }) => {
  const { user, organisation } = useAuth();
  const [sharedFilters, setSharedFilters] = useSharedFilters();
  const [isTabVisible, setIsTabVisible] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true
  );

  useEffect(() => {
    const onVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    getDaysInRange(sharedFilters.from, sharedFilters.to) <= 31;

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ['dashboard-summary', sharedFilters.from, sharedFilters.to],
    queryFn: () =>
      fetchDashboardSummary({
        from: sharedFilters.from,
        to: sharedFilters.to,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: isTabVisible ? 60000 : false,
  });

  const firstName = (user?.name || 'there').trim().split(/\s+/)[0];
  const greeting = getIstGreeting();
  const rangeLabel = formatDateRangeLabel(
    sharedFilters.from,
    sharedFilters.to,
    sharedFilters.preset
  );

  const kpis = data?.kpis ?? {
    presentCount: 0,
    totalEmployees: 0,
    onlineDevicesCount: 0,
    lateOrHalfDayCount: 0,
    totalActiveSeconds: 0,
    averageProductivity: 0,
    idleShare: 0,
  };

  const chartData = data?.attendanceChart ?? [];
  const maxChartTotal = Math.max(
    1,
    ...chartData.map((d) => d.present + d.halfDay + d.absent)
  );

  const topApps = data?.topApplications ?? [];
  const maxAppSec = Math.max(1, ...topApps.map((a) => a.totalSeconds));

  const categories = data?.categoryBreakdown ?? [];
  const prodSec = categories.filter((c) => c.isProductive).reduce((s, c) => s + c.totalSeconds, 0);
  const nonProdSec = categories.filter((c) => !c.isProductive).reduce((s, c) => s + c.totalSeconds, 0);
  const totalCatSec = prodSec + nonProdSec;

  const topDomains = data?.topDomains ?? [];
  const maxDomainSec = Math.max(1, ...topDomains.map((d) => d.totalSeconds));

  const canViewReports = ['admin', 'manager', 'hr'].includes(user?.role || '');
  const canViewIdleNow = canViewReports;
  const [selectedIdleEmployee, setSelectedIdleEmployee] = useState<IdleNowEmployee | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const {
    data: idleNowData,
    isLoading: idleNowLoading,
    isFetching: idleNowFetching,
    refetch: refetchIdleNow,
  } = useQuery({
    queryKey: ['dashboard-idle-now'],
    queryFn: fetchDashboardIdleNow,
    enabled: canViewIdleNow,
    refetchInterval: isTabVisible ? 20000 : false,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!canViewIdleNow || !isTabVisible) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, [canViewIdleNow, isTabVisible]);

  const computeLiveIdleMinutes = (item: IdleNowEmployee): number => {
    const startedMs = new Date(item.idleSince).getTime();
    if (Number.isNaN(startedMs)) return item.idleMinutes;
    return Math.max(1, Math.floor((nowMs - startedMs) / 60000));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        icon={<LayoutDashboard className="w-6 h-6" />}
        title={`${greeting}, ${firstName}`}
        description={`${organisation?.name || 'Organisation'} overview • ${rangeLabel} (${sharedFilters.from} to ${sharedFilters.to} IST)`}
      />

      <FilterToolbar
        actions={
          <button
            type="button"
            onClick={() => {
              refetch();
              if (canViewIdleNow) {
                refetchIdleNow();
              }
            }}
            disabled={isFetching || idleNowFetching}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching || idleNowFetching ? 'animate-spin text-brand-400' : ''}`} />
            {isFetching || idleNowFetching ? 'Refreshing...' : 'Refresh'}
          </button>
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
      </FilterToolbar>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              Unable to load dashboard summary ({error instanceof Error ? error.message : 'Request failed'}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white hover:bg-slate-800"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Present</span>
            <Users className="w-4 h-4 text-brand-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {isLoading ? '—' : kpis.presentCount}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">
            of {kpis.totalEmployees} active {kpis.totalEmployees === 1 ? 'member' : 'members'}
          </p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Currently Online</span>
            <Wifi className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-400">
            {isLoading ? '—' : kpis.onlineDevicesCount}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Active heartbeat (5m)</p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Late / Half-Day</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-400">
            {isLoading ? '—' : kpis.lateOrHalfDayCount}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Flagged in period</p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Total Active Time</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {isLoading ? '—' : formatDuration(kpis.totalActiveSeconds)}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Tracked keyboard/mouse</p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Productivity</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {isLoading ? '—' : `${kpis.averageProductivity}%`}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Average score</p>
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Idle Share</span>
            <PauseCircle className="w-4 h-4 text-purple-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-purple-300">
            {isLoading ? '—' : `${kpis.idleShare}%`}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Of total logged time</p>
        </div>
      </div>

      {/* Attendance Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-brand-400" />
              7-Day Attendance Overview
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Present
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Half Day
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-700" /> Absent
              </span>
            </div>
          </div>

          {isLoading ? (
            <SectionSkeleton rows={4} />
          ) : chartData.length === 0 ? (
            <SectionEmpty />
          ) : (
            <div
              role="img"
              aria-label="7-day attendance breakdown chart showing present, half day, and absent counts"
              className="grid grid-cols-7 gap-2 items-end h-44 pt-4"
            >
              {chartData.map((day) => {
                const pH = Math.round((day.present / maxChartTotal) * 100);
                const hH = Math.round((day.halfDay / maxChartTotal) * 100);
                const aH = Math.round((day.absent / maxChartTotal) * 100);
                return (
                  <div
                    key={day.date}
                    className="flex flex-col items-center gap-2 h-full justify-end"
                    title={`${day.date}: ${day.present} present, ${day.halfDay} half day, ${day.absent} absent`}
                  >
                    <div className="w-full max-w-[32px] flex flex-col justify-end h-32 rounded-md overflow-hidden bg-slate-950/60 border border-slate-800/70">
                      {aH > 0 && <div style={{ height: `${aH}%` }} className="bg-slate-700/70 w-full" />}
                      {hH > 0 && <div style={{ height: `${hH}%` }} className="bg-amber-500 w-full" />}
                      {pH > 0 && <div style={{ height: `${pH}%` }} className="bg-emerald-500 w-full" />}
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {formatShortIstDate(day.date)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-white">Today&apos;s Attendance</h2>
            <button
              type="button"
              onClick={() => onNavigate?.('/attendance')}
              className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {isLoading ? (
            <SectionSkeleton rows={4} />
          ) : (data?.todayAttendance?.length ?? 0) === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="space-y-2 overflow-y-auto max-h-56 pr-1">
              {data!.todayAttendance.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/70 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-100 truncate">{item.userName}</p>
                    <p className="text-[11px] text-slate-400 font-mono">
                      In: {formatIstTime12h(item.clockIn)} IST
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize border shrink-0 ${
                      item.status === 'present'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : item.status === 'half_day'
                        ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        : 'bg-red-500/10 text-red-400 border-red-500/30'
                    }`}
                  >
                    {item.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Activity Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Applications */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <AppWindow className="w-4 h-4 text-brand-400" />
              Top Applications
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('/activity-logs')}
              className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {isLoading ? (
            <SectionSkeleton rows={4} />
          ) : topApps.length === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="space-y-3">
              {topApps.slice(0, 5).map((app) => (
                <div key={app.processName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200 truncate">{app.appName}</span>
                    <span className="font-mono text-slate-400 shrink-0">
                      {formatDuration(app.totalSeconds)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        app.isProductive ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.round((app.totalSeconds / maxAppSec) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2 mb-4">
            <Activity className="w-4 h-4 text-emerald-400" />
            Productivity Breakdown
          </h2>
          {isLoading ? (
            <SectionSkeleton rows={4} />
          ) : totalCatSec === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-emerald-400 font-medium">
                    Productive ({Math.round((prodSec / totalCatSec) * 100)}%)
                  </span>
                  <span className="text-amber-400 font-medium">
                    Non-productive ({Math.round((nonProdSec / totalCatSec) * 100)}%)
                  </span>
                </div>
                <div
                  role="img"
                  aria-label="Productive versus non-productive time split"
                  className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden flex"
                >
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${Math.round((prodSec / totalCatSec) * 100)}%` }}
                  />
                  <div
                    className="bg-amber-500 h-full"
                    style={{ width: `${Math.round((nonProdSec / totalCatSec) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {categories.slice(0, 5).map((cat) => (
                  <div key={cat.category} className="flex items-center justify-between text-xs">
                    <span className="capitalize text-slate-300">{cat.category}</span>
                    <span className="font-mono text-slate-400">{formatDuration(cat.totalSeconds)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Top Websites */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-sky-400" />
              Top Websites
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('/browser-activity')}
              className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {isLoading ? (
            <SectionSkeleton rows={4} />
          ) : topDomains.length === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="space-y-3">
              {topDomains.slice(0, 5).map((d) => (
                <div key={d.domain} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200 truncate">{d.domain}</span>
                    <span className="font-mono text-slate-400 shrink-0">
                      {formatDuration(d.totalSeconds)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sky-500"
                      style={{ width: `${Math.round((d.totalSeconds / maxDomainSec) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Currently Idle Panel */}
      {canViewIdleNow && (
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <PauseCircle className="w-4 h-4 text-amber-400" />
              Currently Idle
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {(idleNowData?.employees?.length ?? 0)} idle
            </span>
          </div>

          {idleNowLoading ? (
            <SectionSkeleton rows={3} />
          ) : idleNowData?.lunchBreakActive ? (
            <div className="py-8 text-center text-xs text-slate-300 space-y-1">
              <p className="font-medium text-brand-300">
                Lunch break in progress ({formatHhmm12h(idleNowData.lunchBreak?.start)} to{' '}
                {formatHhmm12h(idleNowData.lunchBreak?.end)})
              </p>
              <p className="text-slate-400">No one is idle right now</p>
            </div>
          ) : (idleNowData?.employees?.length ?? 0) === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No one is idle right now
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {idleNowData!.employees.map((item) => {
                const liveMins = computeLiveIdleMinutes(item);
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedIdleEmployee(item)}
                    onKeyDown={(e) => handleRowKeyDown(e, () => setSelectedIdleEmployee(item))}
                    className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/70 hover:border-amber-500/40 hover:bg-slate-900/80 flex items-center justify-between gap-3 text-xs transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full shrink-0 bg-amber-400" />
                        <span className="font-semibold text-white truncate">{item.name}</span>
                        {item.isExtended && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-300 border border-rose-500/30 shrink-0">
                            Extended
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 font-mono">
                        Idle since {formatIstTime12h(item.idleSince)} IST
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-bold text-amber-300 font-mono">
                        {liveMins}m
                      </span>
                      <p className="text-[10px] text-slate-400">idle</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Live Status & Recent Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2 mb-4">
            <Wifi className="w-4 h-4 text-emerald-400" />
            Live Workstation Status
          </h2>
          {isLoading ? (
            <SectionSkeleton rows={3} />
          ) : (data?.liveStatus?.length ?? 0) === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {data!.liveStatus.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/70 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          item.isCurrentlyActive ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="font-semibold text-white truncate">{item.userName}</span>
                      <span className="text-[11px] text-slate-400 truncate">({item.computerName})</span>
                    </div>
                    {item.activeWindow && (
                      <p className="text-[11px] text-slate-400 truncate mt-1">{item.activeWindow}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-[10px] font-semibold uppercase ${
                        item.isCurrentlyActive ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {item.isCurrentlyActive ? 'Active' : 'Idle'}
                    </span>
                    <p className="text-[10px] text-slate-400 font-mono">
                      {formatIstTime12h(item.lastSeenAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-brand-400" />
              Recent System Events
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('/system-monitoring')}
              className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {isLoading ? (
            <SectionSkeleton rows={3} />
          ) : (data?.recentEvents?.length ?? 0) === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {data!.recentEvents.map((evt) => (
                <div
                  key={evt._id}
                  className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/70 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-200 capitalize">
                      {evt.eventType.replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-400 ml-2 truncate">
                      {evt.userId?.name || evt.computerId?.computerName || ''}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono shrink-0">
                    {formatIstTime12h(evt.eventTimestamp)} IST
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Screenshots (Admin & Manager only) */}
      {data?.permissions?.canViewScreenshots && (
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-cyan-400" />
              Latest Screenshots
            </h2>
            <button
              type="button"
              onClick={() => onNavigate?.('/screenshots')}
              className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {isLoading ? (
            <SectionSkeleton rows={2} />
          ) : (data?.recentScreenshots?.length ?? 0) === 0 ? (
            <SectionEmpty />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {data!.recentScreenshots.map((s) => {
                const imgSrc = s.publicUrl || s.signedUrl || getScreenshotImageUrl(s._id);
                return (
                  <button
                    key={s._id}
                    type="button"
                    onClick={() => onNavigate?.('/screenshots')}
                    className="group rounded-lg overflow-hidden bg-slate-950 border border-slate-800 hover:border-cyan-500/50 text-left transition"
                  >
                    <div className="aspect-video bg-slate-900 overflow-hidden">
                      <img
                        src={imgSrc}
                        alt={s.activeWindow || 'Captured screenshot'}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-medium text-slate-200 truncate">
                        {s.userId?.name || 'Employee'}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono">
                        {formatIstTime12h(s.timestamp)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quick Links */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate?.('/users')}
          className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-brand-500/40 text-left transition flex items-center justify-between"
        >
          <span className="text-xs font-semibold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-brand-400" /> Employees
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate?.('/attendance')}
          className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-brand-500/40 text-left transition flex items-center justify-between"
        >
          <span className="text-xs font-semibold text-white flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-emerald-400" /> Attendance
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate?.('/activity-logs')}
          className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-brand-500/40 text-left transition flex items-center justify-between"
        >
          <span className="text-xs font-semibold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-400" /> Activity Logs
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
        </button>
        {canViewReports && (
          <button
            type="button"
            onClick={() => onNavigate?.('/reports')}
            className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-brand-500/40 text-left transition flex items-center justify-between"
          >
            <span className="text-xs font-semibold text-white flex items-center gap-2">
              <FileBarChart2 className="w-4 h-4 text-purple-400" /> Reports
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </button>
        )}
      </div>

      <DataViewModal
        isOpen={Boolean(selectedIdleEmployee)}
        onClose={() => setSelectedIdleEmployee(null)}
        title={selectedIdleEmployee?.name || 'Employee Details'}
        subtitle={selectedIdleEmployee?.email}
        sections={
          selectedIdleEmployee
            ? [
                {
                  title: 'Idle Status',
                  fields: [
                    { label: 'Employee Name', value: selectedIdleEmployee.name },
                    { label: 'Email', value: selectedIdleEmployee.email },
                    {
                      label: 'Role',
                      value: <span className="capitalize">{selectedIdleEmployee.role}</span>,
                    },
                    { label: 'Department', value: selectedIdleEmployee.department || '—' },
                    { label: 'Computer', value: selectedIdleEmployee.computerName },
                    {
                      label: 'Idle Duration',
                      value: `${computeLiveIdleMinutes(selectedIdleEmployee)} minute${
                        computeLiveIdleMinutes(selectedIdleEmployee) === 1 ? '' : 's'
                      }`,
                    },
                    {
                      label: 'Idle Since (IST)',
                      value: formatIstDateTime(selectedIdleEmployee.idleSince),
                    },
                    {
                      label: 'Alert Status',
                      value: selectedIdleEmployee.isExtended ? 'Extended Idle' : 'Idle',
                    },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
