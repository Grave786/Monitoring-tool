import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchOrganisation,
  updateOrganisationSettings,
  fetchRetentionStatus,
  triggerRetentionPurge,
  PurgeResult,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  Building2,
  Shield,
  Clock,
  Camera,
  Archive,
  Save,
  CheckCircle,
  AlertCircle,
  Sparkles,
  Trash2,
  HardDrive,
  RefreshCw,
} from 'lucide-react';

export const OrganisationSettingsPage: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const queryClient = useQueryClient();

  const { data: org } = useQuery({
    queryKey: ['organisation-current'],
    queryFn: fetchOrganisation,
  });

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [defaultLevel, setDefaultLevel] = useState<'level_1' | 'level_2'>('level_1');
  const [screenshotInterval, setScreenshotInterval] = useState(300);
  const [idleThreshold, setIdleThreshold] = useState(180);
  const [dataRetentionDays, setDataRetentionDays] = useState(90);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [shiftStart, setShiftStart] = useState('10:00');
  const [shiftEnd, setShiftEnd] = useState('19:00');
  const [lateAfter, setLateAfter] = useState('10:10');
  const [earlyBefore, setEarlyBefore] = useState('18:55');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [purgeSuccessResult, setPurgeSuccessResult] = useState<PurgeResult | null>(null);
  const [purgeError, setPurgeError] = useState<string | null>(null);

  const isAdmin = user?.role === 'admin';

  const {
    data: retentionStatus,
    isLoading: retentionLoading,
    refetch: refetchRetention,
  } = useQuery({
    queryKey: ['retention-status'],
    queryFn: fetchRetentionStatus,
    enabled: isAdmin,
  });

  const purgeMutation = useMutation({
    mutationFn: triggerRetentionPurge,
    onSuccess: (data) => {
      setPurgeSuccessResult(data);
      setPurgeError(null);
      refetchRetention();
      queryClient.invalidateQueries({ queryKey: ['screenshots'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      setTimeout(() => setPurgeSuccessResult(null), 8000);
    },
    onError: (err: any) => {
      setPurgeError(err.message || 'Failed to execute purge');
    },
  });

  useEffect(() => {
    if (org) {
      setName(org.name || '');
      setDomain(org.domain || '');
      if (org.settings) {
        setDefaultLevel(org.settings.defaultMonitoringLevel || 'level_1');
        setScreenshotInterval(org.settings.screenshotIntervalSeconds || 300);
        setIdleThreshold(org.settings.idleThresholdSeconds || 180);
        setDataRetentionDays(org.settings.dataRetentionDays || 90);
        setShiftStart(org.settings.shiftStart || '10:00');
        setShiftEnd(org.settings.shiftEnd || '19:00');
        setLateAfter(org.settings.lateAfter || '10:10');
        setEarlyBefore(org.settings.earlyBefore || '18:55');
        if (org.settings.workHours) {
          setStartTime(org.settings.workHours.startTime || '09:00');
          setEndTime(org.settings.workHours.endTime || '18:00');
        }
      }
    }
  }, [org]);

  const toMinutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  const handleSave = () => {
    setSaveError(null);
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!hhmm.test(shiftStart) || !hhmm.test(lateAfter) || !hhmm.test(earlyBefore) || !hhmm.test(shiftEnd)) {
      setSaveError('All shift timings must be valid 24-hour HH:mm times.');
      return;
    }
    if (
      !(
        toMinutes(shiftStart) <= toMinutes(lateAfter) &&
        toMinutes(lateAfter) < toMinutes(earlyBefore) &&
        toMinutes(earlyBefore) <= toMinutes(shiftEnd)
      )
    ) {
      setSaveError('Invalid shift timings: must satisfy Shift Start ≤ Late After < Early Before ≤ Shift End (overnight shifts are not supported).');
      return;
    }
    mutation.mutate();
  };

  const mutation = useMutation({
    mutationFn: () =>
      updateOrganisationSettings(
        {
          defaultMonitoringLevel: defaultLevel,
          screenshotIntervalSeconds: Number(screenshotInterval),
          idleThresholdSeconds: Number(idleThreshold),
          dataRetentionDays: Number(dataRetentionDays),
          shiftStart,
          shiftEnd,
          lateAfter,
          earlyBefore,
          workHours: {
            startTime,
            endTime,
            timezone: 'UTC',
          },
        },
        name
      ),
    onSuccess: () => {
      setSavedSuccess(true);
      setSaveError(null);
      queryClient.invalidateQueries({ queryKey: ['organisation-current'] });
      refreshProfile();
      setTimeout(() => setSavedSuccess(false), 3000);
    },
    onError: (err: any) => {
      setSaveError(err.message || 'Failed to save settings');
    },
  });

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Page Header */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
          <Building2 className="w-5 h-5 text-brand-400" />
          Organisation & Compliance Policies
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Configure tenant identity, default monitoring levels, and automated retention policies.
        </p>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-xs text-emerald-300">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>Organisation settings and workforce monitoring policies updated successfully!</span>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Main Settings Form */}
      <div className="space-y-5">
        {/* Organisation Info Card */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-3 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-400" />
            General Identity & Subscription
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Legal Entity Name</label>
              <input
                type="text"
                disabled={!isAdmin}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Tenant Slug (Immutable)</label>
              <input
                type="text"
                disabled
                value={org?.slug || ''}
                className="w-full px-3 py-2 bg-slate-950/50 border border-slate-800/60 rounded-lg text-xs text-slate-400 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Corporate Domain</label>
              <input
                type="text"
                disabled={!isAdmin}
                placeholder="acme.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Subscription Plan</label>
              <div className="flex items-center gap-2 pt-1">
                <span className="px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider bg-brand-500/15 text-brand-300 border border-brand-500/30">
                  {org?.plan || 'Enterprise'} Tier
                </span>
                <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" /> Active & Isolated
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Monitoring Policies Card */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-3 flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand-400" />
            Workforce Monitoring Level Policies
          </h3>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Monitoring Level (New Enrolled Workstations)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  onClick={() => isAdmin && setDefaultLevel('level_1')}
                  className={`p-3.5 rounded-lg border cursor-pointer transition ${
                    defaultLevel === 'level_1'
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <p className="font-bold text-xs flex items-center gap-2 text-emerald-400">
                    <Shield className="w-4 h-4" /> Level 1 (Privacy Compliant)
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    Tracks login/logout, active/idle time, and application titles. No screen captures. Recommended for HR, Managers, and BDAs.
                  </p>
                </div>

                <div
                  onClick={() => isAdmin && setDefaultLevel('level_2')}
                  className={`p-3.5 rounded-lg border cursor-pointer transition ${
                    defaultLevel === 'level_2'
                      ? 'bg-purple-500/10 border-purple-500/40 text-purple-200'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <p className="font-bold text-xs flex items-center gap-2 text-purple-400">
                    <Camera className="w-4 h-4" /> Level 2 (Full Monitoring)
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    Full activity telemetry plus periodic compressed screen captures. Default for production and technical roles.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-brand-400" /> Screenshot Interval
                </label>
                <select
                  disabled={!isAdmin}
                  value={screenshotInterval}
                  onChange={(e) => setScreenshotInterval(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
                >
                  <option value={60}>Every 1 Minute</option>
                  <option value={180}>Every 3 Minutes</option>
                  <option value={300}>Every 5 Minutes (Standard)</option>
                  <option value={600}>Every 10 Minutes</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-brand-400" /> Inactivity Idle Threshold
                </label>
                <select
                  disabled={!isAdmin}
                  value={idleThreshold}
                  onChange={(e) => setIdleThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
                >
                  <option value={60}>1 Minute</option>
                  <option value={180}>3 Minutes (Recommended)</option>
                  <option value={300}>5 Minutes</option>
                  <option value={600}>10 Minutes</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                  <Archive className="w-3.5 h-3.5 text-brand-400" /> Data Retention Lifecycle
                </label>
                <select
                  disabled={!isAdmin}
                  value={dataRetentionDays}
                  onChange={(e) => setDataRetentionDays(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
                >
                  <option value={30}>30 Days</option>
                  <option value={60}>60 Days</option>
                  <option value={90}>90 Days (Enterprise Standard)</option>
                  <option value={180}>180 Days</option>
                  <option value={365}>1 Year</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Shift Timings (IST) Card */}
        <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl">
          <h3 className="text-sm font-bold text-slate-100 mb-1 flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-400" />
            Shift Timings (IST)
          </h3>
          <p className="text-[11px] text-slate-400 mb-4">
            Configure attendance shift window and cutoffs in 24-hour IST (Asia/Kolkata). Must satisfy Shift Start ≤ Late After &lt; Early Before ≤ Shift End.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Shift Start</label>
              <input
                type="time"
                disabled={!isAdmin}
                value={shiftStart}
                onChange={(e) => setShiftStart(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Late After</label>
              <input
                type="time"
                disabled={!isAdmin}
                value={lateAfter}
                onChange={(e) => setLateAfter(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Early Before</label>
              <input
                type="time"
                disabled={!isAdmin}
                value={earlyBefore}
                onChange={(e) => setEarlyBefore(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Shift End</label>
              <input
                type="time"
                disabled={!isAdmin}
                value={shiftEnd}
                onChange={(e) => setShiftEnd(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500 disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* Phase 14: Data Retention & Storage Lifecycle Engine */}
        {isAdmin && (
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-5 backdrop-blur-sm shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Archive className="w-4 h-4 text-brand-400" />
                  Storage & Data Retention Lifecycle Engine (Phase 14)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Automated background daemon runs every 24 hours to delete historical screenshots, telemetries, and disk files past the configured policy window.
                </p>
              </div>
              <button
                onClick={() => refetchRetention()}
                disabled={retentionLoading}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                title="Refresh Retention Diagnostics"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${retentionLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Purge Success Alert */}
            {purgeSuccessResult && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 space-y-1">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Retention lifecycle purge completed successfully!</span>
                </div>
                <p className="text-[11px] text-emerald-400/80 pl-6">
                  Permanently unlinked {purgeSuccessResult.purged.screenshots} screenshots ({purgeSuccessResult.purged.mbFreed} MB freed from disk), {purgeSuccessResult.purged.appActivities} app logs, and {purgeSuccessResult.purged.systemEvents} system events older than {purgeSuccessResult.retentionDays} days.
                </p>
              </div>
            )}

            {/* Purge Error Alert */}
            {purgeError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{purgeError}</span>
              </div>
            )}

            {/* Diagnostic Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                <span className="text-[10px] text-slate-500 uppercase font-mono block">Current Cutoff Date</span>
                <span className="text-slate-200 font-mono font-semibold">
                  {retentionStatus?.cutoffDate
                    ? new Date(retentionStatus.cutoffDate).toLocaleDateString()
                    : 'Calculating...'}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Older than {dataRetentionDays} days
                </span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                <span className="text-[10px] text-slate-500 uppercase font-mono block">Expired Screen Captures</span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-white font-bold font-mono">
                    {retentionStatus?.counts.screenshots ?? 0}
                  </span>
                  <span className="text-[10px] text-amber-400 font-mono">
                    ({retentionStatus?.counts.estimatedMb ?? 0} MB on disk)
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  Unlinks disk files upon purge
                </span>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/80">
                <span className="text-[10px] text-slate-500 uppercase font-mono block">Expired Telemetry Logs</span>
                <span className="text-white font-bold font-mono block mt-0.5">
                  {(retentionStatus?.counts.systemEvents ?? 0) +
                    (retentionStatus?.counts.appActivities ?? 0) +
                    (retentionStatus?.counts.browserActivities ?? 0)}{' '}
                  records
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">
                  System events & app activities
                </span>
              </div>
            </div>

            {/* Trigger Purge Action Bar */}
            <div className="pt-2 flex items-center justify-between text-xs border-t border-slate-800/60">
              <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                Background cycle runs automatically daily at 00:00 UTC
              </span>
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Are you sure you want to run the retention purge now? Any data older than ${dataRetentionDays} days will be permanently unlinked and deleted.`)) {
                    purgeMutation.mutate();
                  }
                }}
                disabled={purgeMutation.isPending}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-semibold transition disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {purgeMutation.isPending ? 'Purging Expired Data...' : 'Run Retention Purge Now'}
              </button>
            </div>
          </div>
        )}

        {/* Action Button */}
        {isAdmin && (
          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={mutation.isPending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg gradient-brand text-xs font-semibold text-white shadow-lg shadow-brand-500/20 hover:opacity-95 transition disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {mutation.isPending ? 'Saving Policies...' : 'Save Configuration'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
