import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchRegisteredDevices, updateDevicePolicy, ComputerDevice } from '../services/api';
import { Dropdown } from '../components/common/Dropdown';
import {
  Monitor,
  Cpu,
  RefreshCw,
  WifiOff,
  Activity,
  AppWindow,
} from 'lucide-react';

export const DevicesManagement: React.FC = () => {
  const queryClient = useQueryClient();

  const { data: devices = [], isLoading, refetch } = useQuery({
    queryKey: ['agent-devices'],
    queryFn: fetchRegisteredDevices,
    refetchInterval: 5000, // Poll live telemetry every 5s
  });

  const policyMutation = useMutation({
    mutationFn: ({ id, level }: { id: string; level: string }) =>
      updateDevicePolicy(id, { monitoringLevel: level }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agent-devices'] });
    },
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Monitor className="w-5 h-5 text-brand-400" />
            Registered Computers & Monitoring Agents
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time Windows daemon status, hardware utilization telemetry, and policy enforcement.
          </p>
        </div>

        <button
          onClick={() => refetch()}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-300 hover:text-white hover:bg-slate-700 transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Agents
        </button>
      </div>

      {/* Grid of Devices */}
      {isLoading ? (
        <div className="p-12 text-center text-xs text-slate-400 bg-slate-900/60 border border-slate-800 rounded-xl">
          Loading active agent devices...
        </div>
      ) : devices.length === 0 ? (
        <div className="p-12 text-center bg-slate-900/60 border border-slate-800 rounded-xl">
          <Monitor className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-300">No agent computers registered yet</p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            Run the Windows Monitoring Agent on an employee workstation to automatically pair and start streaming telemetry.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {devices.map((device: ComputerDevice) => {
            const isOnline = device.status === 'online';
            const telemetry = device.telemetry;

            return (
              <div
                key={device.id}
                className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl flex flex-col justify-between"
              >
                <div>
                  {/* Top Bar */}
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                          isOnline
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 shadow-md shadow-emerald-500/10'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        <Monitor className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-sm text-slate-100">{device.computerName}</h4>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              isOnline
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {isOnline ? (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                Online
                              </>
                            ) : (
                              <>
                                <WifiOff className="w-2.5 h-2.5" />
                                Offline
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                          GUID: {device.machineGuid.substring(0, 18)}... • v{device.agentVersion}
                        </p>
                      </div>
                    </div>

                    {/* Policy Selector */}
                    <div>
                      <Dropdown
                        size="sm"
                        align="right"
                        ariaLabel="Device monitoring level"
                        value={device.monitoringLevel}
                        onChange={(level) => policyMutation.mutate({ id: device.id, level })}
                        minMenuWidth={185}
                        options={[
                          { value: 'level_1', label: 'Level 1 (Privacy)' },
                          { value: 'level_2', label: 'Level 2 (Full Captures)' },
                        ]}
                      />
                    </div>
                  </div>

                  {/* Telemetry Snapshot */}
                  <div className="bg-slate-950/70 border border-slate-800/80 rounded-lg p-3.5 space-y-3 mb-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 flex items-center gap-1.5">
                        <AppWindow className="w-3.5 h-3.5 text-brand-400 shrink-0" />
                        Active Window:
                      </span>
                      <span className="font-medium text-slate-200 truncate max-w-[200px]" title={telemetry?.activeWindow || 'N/A'}>
                        {telemetry?.activeWindow || '—'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      {/* CPU Bar */}
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Cpu className="w-3 h-3 text-brand-400" /> CPU Usage
                          </span>
                          <span className="font-mono text-slate-200">{telemetry?.cpuPercent ?? 0}%</span>
                        </div>
                        <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-brand-500 h-1.5 rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(telemetry?.cpuPercent ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Memory Bar */}
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Activity className="w-3 h-3 text-purple-400" /> RAM Usage
                          </span>
                          <span className="font-mono text-slate-200">{telemetry?.memoryPercent ?? 0}%</span>
                        </div>
                        <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-purple-500 h-1.5 rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(telemetry?.memoryPercent ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer User Info */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                  <div>
                    Assigned: <span className="text-slate-200 font-medium">{device.assignedUser ? device.assignedUser.name : 'Unassigned'}</span>
                  </div>
                  <div>
                    Last heartbeat: {device.lastHeartbeatAt ? new Date(device.lastHeartbeatAt).toLocaleTimeString() : 'Never'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
