import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, Building2, CheckCircle2, AlertTriangle, LogOut, X } from 'lucide-react';
import { HealthResponse } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

interface HeaderProps {
  healthData?: HealthResponse;
  isLoading: boolean;
}

export const Header: React.FC<HeaderProps> = ({ healthData, isLoading }) => {
  const { user, organisation, logout } = useAuth();
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const isHealthy = healthData?.data.status === 'healthy';

  useEffect(() => {
    if (!isLogoutModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLogoutModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLogoutModalOpen]);

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'admin':
        return 'text-brand-400 bg-brand-500/10 border-brand-500/30';
      case 'hr':
        return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
      case 'manager':
        return 'text-amber-400 bg-amber-500/10 border-amber-500/30';
      default:
        return 'text-purple-400 bg-purple-500/10 border-purple-500/30';
    }
  };

  return (
    <header className="h-16 bg-[#0d1424]/90 backdrop-blur-md border-b border-slate-800/80 px-8 flex items-center justify-between sticky top-0 z-20">
      {/* Left: Organization Context */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/60 border border-slate-700/60 text-xs shadow-inner">
          <Building2 className="w-4 h-4 text-brand-400" />
          <span className="text-slate-400 font-medium">Tenant:</span>
          <span className="text-slate-100 font-bold">{organisation?.name || 'Default Organisation'}</span>
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-700/50">
            {organisation?.slug || 'acme-corp'}
          </span>
        </div>

        {/* Global Search */}
        <div className="relative hidden md:block">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search employees, computers, policies..."
            className="w-72 bg-slate-900/80 border border-slate-800 rounded-lg pl-9 pr-4 py-1.5 text-xs text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-brand-500/50"
          />
        </div>
      </div>

      {/* Right: Health Status & User Profile */}
      <div className="flex items-center gap-4">
        {/* Backend & DB Health Indicator */}
        <div className="flex items-center gap-2 text-xs">
          {isLoading ? (
            <span className="flex items-center gap-1.5 text-slate-400">
              <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse"></span>
              Checking Health...
            </span>
          ) : isHealthy ? (
            <span className="flex items-center gap-1.5 text-emerald-400 border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 rounded-full font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              API & DB Online
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-400 border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 rounded-full font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Service Degraded
            </span>
          )}
        </div>

        {/* User Pill & Logout */}
        <div className="flex items-center gap-3 pl-3 border-l border-slate-800">
          <div className="w-8 h-8 rounded-full gradient-brand flex items-center justify-center font-bold text-xs text-white shadow-md">
            {user?.name ? user.name.substring(0, 2).toUpperCase() : 'US'}
          </div>
          <div className="hidden sm:block text-left">
            <p className="text-xs font-semibold text-slate-100 leading-tight">{user?.name || 'Administrator'}</p>
            <div className="flex items-center gap-1 mt-0.5">
              <span className={`text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded border ${getRoleBadge(user?.role || 'admin')}`}>
                {user?.role || 'admin'}
              </span>
            </div>
          </div>

          <button
            onClick={() => setIsLogoutModalOpen(true)}
            title="Sign Out"
            className="p-1.5 ml-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Logout Confirmation Modal (portaled to document.body to escape header backdrop-filter containing block) */}
      {isLogoutModalOpen &&
        createPortal(
          <div
            onClick={() => setIsLogoutModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative"
            >
              <button
                onClick={() => setIsLogoutModalOpen(false)}
                className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>

              <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
                <LogOut className="w-5 h-5 text-red-400" />
                Confirm Logout
              </h3>
              <p className="text-xs text-slate-400 mb-5">
                Are you sure you want to log out of your WorkforceIQ session?
              </p>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsLogoutModalOpen(false);
                    logout();
                  }}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white shadow-md transition"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};
