import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  fetchSystemEvents,
  fetchSystemEventStats,
  fetchRegisteredDevices,
  SystemEventItem,
  ComputerDevice,
} from '../services/api';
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
  const [eventTypeFilter, setEventTypeFilter] = useState('');

  const { data: stats, refetch: refetchStats } = useQuery({
    queryKey: ['system-event-stats'],
    queryFn: fetchSystemEventStats,
    refetchInterval: 8000,
  });

  const { data: devices = [], isLoading: devicesLoading, refetch: refetchDevices } = useQuery({
    queryKey: ['agent-devices-system'],
    queryFn: fetchRegisteredDevices,
    refetchInterval: 8000,
  });

  const { data: events = [], isLoading: eventsLoading, refetch: refetchEvents, isFetching } = useQuery({
    queryKey: ['system-events', eventTypeFilter],
    queryFn: () => fetchSystemEvents({ eventType: eventTypeFilter || undefined, limit: 50 }),
    refetchInterval: 8000,
  });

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Cpu className="w-5 h-5 text-brand-400" />
            System & Hardware Power Monitor
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time lock/unlock detection, sleep/wake telemetry, battery charging states, and boot logs.
          </p>
        </div>

        <button
          onClick={handleRefreshAll}
          disabled={isFetching}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-300 hover:text-white hover:bg-slate-700 transition disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-brand-400' : ''}`} />
          {isFetching ? 'Refreshing...' : 'Refresh Hardware Telemetry'}
        </button>
      </div>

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
                    <tr key={d.id} className="hover:bg-slate-800/30 transition">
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
            System Lifecycle & Power Event Audit Trail
          </h3>

          <div className="flex items-center gap-2">
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="">All Event Types</option>
              <option value="startup">Startup</option>
              <option value="shutdown">Shutdown</option>
              <option value="lock">Lock</option>
              <option value="unlock">Unlock</option>
              <option value="sleep">Sleep</option>
              <option value="wake">Wake</option>
              <option value="power_plugged">AC Power Connected</option>
              <option value="power_unplugged">Switched to Battery</option>
            </select>
          </div>
        </div>

        {eventsLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading system event audit logs...</div>
        ) : events.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No system events logged matching filter.</div>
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
    </div>
  );
};
