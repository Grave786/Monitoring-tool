import React from 'react';
import {
  Server,
  Database,
  Terminal,
  ShieldCheck,
  CheckCircle,
  HardDrive,
  Layers,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { HealthResponse } from '../services/api';
import { APP_DISPLAY_NAME } from '../constants/brand';

interface DashboardOverviewProps {
  healthData?: HealthResponse;
  isLoading: boolean;
  refetchHealth: () => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  healthData,
  isLoading,
  refetchHealth,
}) => {
  const dbConnected = healthData?.data?.database?.connected ?? false;
  const isHealthy = healthData?.data?.status === 'healthy';

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl glass-panel p-8 border border-brand-500/20 bg-gradient-to-r from-slate-900 via-slate-900/90 to-brand-950/40">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-400 text-xs font-semibold mb-3">
              <span className="w-2 h-2 rounded-full bg-brand-400 animate-pulse"></span>
              Phase 1: Architecture & Foundation Active
            </div>
            <h1 className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
              Multi-Organisation {APP_DISPLAY_NAME}
            </h1>
            <p className="text-sm text-slate-400 mt-2 max-w-2xl leading-relaxed">
              Enterprise platform foundation running with independent tenant data isolation, 
              Node.js + Express API, MongoDB multi-tenant storage, and modular Windows Python agent.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => refetchHealth()}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700/80 border border-slate-700 text-slate-200 text-xs font-semibold transition-all shadow-sm active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Test Diagnostics
            </button>
            <div className="px-4 py-2.5 rounded-xl bg-brand-600/20 border border-brand-500/40 text-brand-300 text-xs font-semibold">
              v1.0.0 Foundation
            </div>
          </div>
        </div>
      </div>

      {/* Core Infrastructure Health Grid */}
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-4 flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-brand-400" />
          Platform Foundation Status
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Backend API */}
          <div className="glass-panel rounded-xl p-5 border border-slate-800 hover:border-slate-700 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Backend API</span>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <Server className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              <p className="text-lg font-bold text-white">Express TypeScript</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span className="text-xs text-emerald-400 font-medium">
                  {isHealthy ? 'Port 5000 Online' : 'Connecting...'}
                </span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-[11px] text-slate-400 font-mono">
              <span>Node.js: {healthData?.data?.system?.nodeVersion || 'v20.x'}</span>
              <span>Uptime: {healthData?.data?.uptimeSeconds ?? 0}s</span>
            </div>
          </div>

          {/* MongoDB */}
          <div className="glass-panel rounded-xl p-5 border border-slate-800 hover:border-slate-700 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Database Engine</span>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                dbConnected 
                  ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' 
                  : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
              }`}>
                <Database className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              <p className="text-lg font-bold text-white">MongoDB Community</p>
              <div className="flex items-center gap-2 mt-1">
                <span className={`w-2 h-2 rounded-full ${dbConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
                <span className={`text-xs font-medium ${dbConnected ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {dbConnected ? 'Connected (State: 1)' : 'Connecting...'}
                </span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-[11px] text-slate-400 font-mono">
              <span>Host: {healthData?.data?.database?.host || '127.0.0.1'}</span>
              <span>DB: {healthData?.data?.database?.databaseName || 'monitoring_platform'}</span>
            </div>
          </div>

          {/* Windows Python Agent */}
          <div className="glass-panel rounded-xl p-5 border border-slate-800 hover:border-slate-700 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Windows Agent</span>
              <div className="w-8 h-8 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400">
                <Terminal className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              <p className="text-lg font-bold text-white">Python 3.13 Runtime</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-brand-400"></span>
                <span className="text-xs text-brand-300 font-medium">Modular Architecture</span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-[11px] text-slate-400 font-mono">
              <span>Queue: SQLite Local</span>
              <span>Sync: REST / HTTPX</span>
            </div>
          </div>

          {/* Multi-Tenancy Isolation */}
          <div className="glass-panel rounded-xl p-5 border border-slate-800 hover:border-slate-700 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Tenant Isolation</span>
              <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                <Layers className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-4">
              <p className="text-lg font-bold text-white">Strict Scoping</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
                <span className="text-xs text-indigo-300 font-medium">Tenant Boundary Guard</span>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-[11px] text-slate-400 font-mono">
              <span>Architecture: Multi-Tenant</span>
              <span>Token: JWT Scoped</span>
            </div>
          </div>
        </div>
      </div>

      {/* Architecture Traceability & Anti-Surveillance Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-panel rounded-2xl p-6 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Phase 1 Deliverables & Verification
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono">
              Ready for Phase 2
            </span>
          </div>

          <div className="space-y-3">
            {[
              {
                title: 'Backend API Service & MongoDB Connection',
                detail: 'Configured with TypeScript, Helmet, Morgan, Winston structured logging, and health routes.',
                status: 'Verified',
              },
              {
                title: 'Windows Python 3.13 Agent Foundation',
                detail: 'Installed modular architecture with SQLite queue, settings model, and HTTPX client.',
                status: 'Verified',
              },
              {
                title: 'Frontend Admin Dashboard Shell',
                detail: 'Vite + React + Tailwind CSS with dark enterprise aesthetics, health telemetry, and tenant shell.',
                status: 'Verified',
              },
              {
                title: 'Requirement Traceability & Architecture Specs',
                detail: 'docs/REQUIREMENTS.md tracking REQ-001 through REQ-035 and docs/ARCHITECTURE.md created.',
                status: 'Verified',
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">{item.title}</h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">{item.detail}</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-mono">
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Privacy & Compliance Guardrails Card */}
        <div className="glass-panel rounded-2xl p-6 border border-slate-800 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400 mb-4">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-white tracking-wide">Privacy & Anti-Surveillance Guardrails</h2>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Designed exclusively for lawful workplace workforce management. Strictly enforces zero keylogging, zero credential capture, and transparent monitoring policy rules.
            </p>

            <ul className="mt-4 space-y-2 text-xs text-slate-300">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-400"></span>
                <span>No arbitrary keystroke logging</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-400"></span>
                <span>No credential or password capture</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-400"></span>
                <span>Policy-controlled screenshots</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-400"></span>
                <span>Audit logged administrative actions</span>
              </li>
            </ul>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Next Step:</span>
              <span className="text-brand-400 font-semibold flex items-center gap-1">
                Phase 2: Multi-Tenancy & Auth <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
