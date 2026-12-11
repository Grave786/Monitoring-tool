import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  fetchSystemEvents,
  fetchSystemEventStats,
  fetchRegisteredDevices,
  SystemEventItem,
  ComputerDevice,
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
} from '../components/common/DataViewModal';
import { FilterToolbar } from '../components/common/FilterToolbar';
import { DateRangeFilter } from '../components/common/DateRangeFilter';
import { EmployeeSelect } from '../components/common/EmployeeSelect';
import { Dropdown } from '../components/common/Dropdown';
import {
  Cpu,
  Battery,
  BatteryCharging,
  Zap,
  Lock,
  Unlock,
  Power,
  Moon,
  Sun,
  RefreshCw,
  Monitor,
  Activity,
  CheckCircle2,
} from 'lucide-react';

export const SystemMonitoringPage: React.FC = () => {
  const [sharedFilters, setSharedFilters, resetSharedFilters] = useSharedFilters();
  const [eventType, setEventType] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [viewingDevice, setViewingDevice] = useState<ComputerDevice | null>(null);
  const debouncedSearch = useDebouncedValue(search, 400);

  const isRangeValid =
    Boolean(sharedFilters.from && sharedFilters.to) &&
    sharedFilters.from <= sharedFilters.to &&
    getDaysInRange(sharedFilters.from, sharedFilters.to) <= 31;

  const handleResetAll = () => {
    resetSharedFilters();
    setEventType('');
    setSearch('');
  };

  const { data: stats, refetch: refetchStats, error: statsError } = useQuery({
    queryKey: ['system-event-stats', sharedFilters.from, sharedFilters.to, sharedFilters.userId, eventType, debouncedSearch],
    queryFn: () =>
      fetchSystemEventStats({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        eventType: eventType || undefined,
        search: debouncedSearch || undefined,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: 8000,
  });

  const { data: devices = [], isLoading: devicesLoading, refetch: refetchDevices } = useQuery({
    queryKey: ['agent-devices-system'],
    queryFn: fetchRegisteredDevices,
    refetchInterval: 8000,
  });

  const { data: events = [], isLoading: eventsLoading, refetch: refetchEvents, isFetching, error: eventsError } = useQuery({
    queryKey: ['system-events', sharedFilters.from, sharedFilters.to, sharedFilters.userId, eventType, debouncedSearch],
    queryFn: () =>
      fetchSystemEvents({
        from: sharedFilters.from,
        to: sharedFilters.to,
        userId: sharedFilters.userId || undefined,
        eventType: eventType || undefined,
        search: debouncedSearch || undefined,
        limit: 100,
      }),
    enabled: isRangeValid,
    placeholderData: keepPreviousData,
    refetchInterval: 8000,
  });

  const queryError = statsError || eventsError;

  const handleRefreshAll = () => {
    refetchStats();
    refetchDevices();
    refetchEvents();
  };

  const getEventBadge = (type: string) => {
    switch (type) {
      case 'startup':
        return {
          icon: Power,
          label: 'System Startup',
          className: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
        };
      case 'shutdown':
        return {
          icon: Power,
          label: 'System Shutdown',
          className: 'bg-red-500/10 text-red-400 border-red-500/30',
        };
      case 'lock':
        return {
          icon: Lock,
          label: 'Workstation Locked',
          className: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
        };
      case 'unlock':
        return {
          icon: Unlock,
          label: 'Workstation Unlocked',
          className: 'bg-brand-500/10 text-brand-400 border-brand-500/30',
        };
      case 'sleep':
        return {
          icon: Moon,
          label: 'System Sleep',
          className: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
        };
      case 'wake':
        return {
          icon: Sun,
          label: 'System Resume / Wake',
          className: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
        };
      case 'power_plugged':
        return {
          icon: Zap,
          label: 'AC Power Connected',
          className: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
        };
      case 'power_unplugged':
        return {
          icon: Battery,
          label: 'Switched to Battery',
          className: 'bg-orange-500/10 text-orange-400 border-orange-500/30',
        };
      default:
        return {
          icon: Activity,
          label: type,
          className: 'bg-slate-800 text-slate-300 border-slate-700',
        };
    }
  };

  const formatSeconds = (totalSeconds?: number) => {
    if (!totalSeconds) return '—';
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${hours}h ${minutes}m`;
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        icon={<Cpu className="w-6 h-6" />}
        title="System & Hardware Power Monitor"
        description="Real-time lock/unlock detection, sleep/wake telemetry, battery charging states, and boot logs."
      />

      {/* Filter Toolbar */}
      <FilterToolbar
        actions={
          <>
            <FilterResetButton onReset={handleResetAll} />

            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={isFetching}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-300 hover:text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
              {isFetching ? 'Refreshing...' : 'Refresh Telemetry'}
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

      <FilterErrorBanner error={queryError} onRetry={handleRefreshAll} />

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Monitored Devices */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Monitored Computers</span>
            <div className="p-2 rounded-lg bg-brand-500/10 text-brand-400">
              <Monitor className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white tracking-tight">
              {stats?.powerOverview.totalMonitored || devices.length}
            </span>
            <span className="text-[11px] text-slate-400">active workstations</span>
          </div>
        </div>

        {/* Lock States */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Workstation Sessions</span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
              <Unlock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-400 tracking-tight">
              {stats?.sessionOverview.unlockedCount ?? devices.filter((d) => d.sessionState !== 'locked').length}
            </span>
            <span className="text-[11px] text-slate-400">
              unlocked ({stats?.sessionOverview.lockedCount ?? devices.filter((d) => d.sessionState === 'locked').length} locked)
            </span>
          </div>
        </div>

        {/* Power Source */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Power Distribution</span>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-400 tracking-tight">
              {stats?.powerOverview.onACCount ?? devices.filter((d) => d.powerStatus?.powerSource !== 'Battery').length}
            </span>
            <span className="text-[11px] text-slate-400">
              on AC power ({stats?.powerOverview.onBatteryCount ?? devices.filter((d) => d.powerStatus?.powerSource === 'Battery').length} on battery)
            </span>
          </div>
        </div>

        {/* Lifecycle Events Today */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">System Events Today</span>
            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-purple-300 tracking-tight">
              {stats?.summary.totalEventsToday ?? events.length}
            </span>
            <span className="text-[11px] text-slate-400">lifecycle transitions</span>
          </div>
        </div>
      </div>

      {/* Live Workstations Hardware & Power Table */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl overflow-hidden backdrop-blur-sm shadow-xl">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <BatteryCharging className="w-4 h-4 text-brand-400" />
            Workstation Power & Session Health
          </h3>
          <span className="text-[11px] text-slate-400">Auto-updating every 8 seconds</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/70 border-b border-slate-800/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-6 py-3.5">Computer</th>
                <th className="px-6 py-3.5">Assigned User</th>
                <th className="px-6 py-3.5">Session Lock State</th>
                <th className="px-6 py-3.5 min-w-[200px]">Battery & Power</th>
                <th className="px-6 py-3.5">System Uptime</th>
                <th className="px-6 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {devicesLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                    Loading workstation telemetry...
                  </td>
                </tr>
              ) : devices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                    No computers registered.
                  </td>
                </tr>
              ) : (
                devices.map((d: ComputerDevice) => {
                  const isLocked = d.sessionState === 'locked';
                  const isSleeping = d.sessionState === 'sleeping';
                  const batteryPercent = d.powerStatus?.batteryPercent ?? 100;
                  const isPlugged = d.powerStatus?.isPlugged ?? true;

                  return (
                    <tr
                      key={d.id}
                      tabIndex={0}
                      onClick={(e) => {
                        if (!isInteractiveRowClick(e)) setViewingDevice(d);
                      }}
                      onKeyDown={(e) => handleRowKeyDown(e, () => setViewingDevice(d))}
                      className="hover:bg-slate-800/30 transition cursor-pointer focus:outline-none focus:bg-slate-800/40"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-brand-300">
                            <Monitor className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-100">{d.computerName}</p>
                            <p className="text-[11px] text-slate-400 font-mono">
                              {d.osPlatform} • {d.machineGuid.substring(0, 14)}...
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        {d.assignedUser ? (
                          <div>
                            <p className="font-medium text-slate-200">{d.assignedUser.name}</p>
                            <p className="text-[11px] text-slate-400">{d.assignedUser.department || 'Staff'}</p>
                          </div>
                        ) : (
                          <span className="text-slate-500 italic">Unassigned</span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        {isSleeping ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/30">
                            <Moon className="w-3 h-3" />
                            Sleeping
                          </span>
                        ) : isLocked ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            <Lock className="w-3 h-3" />
                            Workstation Locked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                            <Unlock className="w-3 h-3" />
                            Active / Unlocked
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1 font-medium text-slate-200">
                              {isPlugged ? (
                                <>
                                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                                  <span>AC Connected ({batteryPercent}%)</span>
                                </>
                              ) : (
                                <>
                                  <Battery className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>On Battery ({batteryPercent}%)</span>
                                </>
                              )}
                            </span>
                          </div>
                          <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-1.5 rounded-full transition-all duration-500 ${
                                batteryPercent < 20
                                  ? 'bg-red-500'
                                  : batteryPercent < 50
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(batteryPercent, 100)}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4 font-mono text-slate-300">
                        {formatSeconds(d.telemetry?.uptimeSeconds)}
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            d.status === 'online'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          {d.status === 'online' ? 'Online' : 'Offline'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* System Event Timeline Log */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Activity className="w-4 h-4 text-brand-400" />
            System Lifecycle & Power Event Audit Trail ({events.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <Dropdown
              size="sm"
              ariaLabel="Filter by event type"
              value={eventType}
              onChange={setEventType}
              minMenuWidth={185}
              options={[
                { value: '', label: 'All Event Types' },
                { value: 'lock', label: 'Lock' },
                { value: 'unlock', label: 'Unlock' },
                { value: 'power', label: 'Power (All)' },
                { value: 'startup', label: 'Startup' },
                { value: 'shutdown', label: 'Shutdown' },
                { value: 'sleep', label: 'Sleep' },
                { value: 'wake', label: 'Wake' },
                { value: 'power_plugged', label: 'AC Power Connected' },
                { value: 'power_unplugged', label: 'Switched to Battery' },
              ]}
            />
            <TableSearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search employee, event type, or details..."
            />
          </div>
        </div>

        {eventsLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading system event audit logs...</div>
        ) : events.length === 0 ? (
          <FilterEmptyState onReset={handleResetAll} />
        ) : (
          <div className="space-y-2">
            {events.map((evt: SystemEventItem) => {
              const badge = getEventBadge(evt.eventType);
              const Icon = badge.icon;

              return (
                <div
                  key={evt._id}
                  className="bg-slate-950/60 border border-slate-800/70 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-700 transition"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${badge.className}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {badge.label}
                    </span>

                    <div>
                      <p className="text-xs font-semibold text-slate-200">
                        {evt.computerId?.computerName || 'Workstation'}
                        {evt.userId?.name ? ` • ${evt.userId.name}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {evt.details?.notes || 'Hardware status transition recorded'}
                        {evt.details?.batteryPercent !== undefined
                          ? ` (Battery: ${evt.details.batteryPercent}%, Power: ${evt.details.powerSource || 'AC'})`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-400 font-mono shrink-0">
                    {new Date(evt.eventTimestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}{' '}
                    • {new Date(evt.eventTimestamp).toLocaleDateString()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <DataViewModal
        isOpen={Boolean(viewingDevice)}
        onClose={() => setViewingDevice(null)}
        title={viewingDevice?.computerName || 'System Device Details'}
        subtitle={viewingDevice?.osPlatform}
        sections={
          viewingDevice
            ? [
                {
                  title: 'Device & Power Telemetry',
                  fields: [
                    { label: 'Computer Name', value: viewingDevice.computerName },
                    { label: 'OS Platform', value: `${viewingDevice.osPlatform} ${viewingDevice.osVersion || ''}`.trim() },
                    { label: 'Status', value: <span className="capitalize">{viewingDevice.status}</span> },
                    { label: 'Session State', value: <span className="capitalize">{viewingDevice.sessionState || 'unlocked'}</span> },
                    {
                      label: 'Power',
                      value: `${viewingDevice.powerStatus?.batteryPercent ?? 100}% (${viewingDevice.powerStatus?.isPlugged ? 'AC Plugged' : 'Battery'})`,
                    },
                    { label: 'Monitoring Level', value: viewingDevice.monitoringLevel },
                    { label: 'Assigned User', value: viewingDevice.assignedUser?.name || 'Unassigned' },
                    { label: 'Last Heartbeat', value: formatIstDateTime(viewingDevice.lastHeartbeatAt) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
};
