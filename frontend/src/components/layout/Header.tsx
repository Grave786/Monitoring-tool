import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Building2,
  CheckCircle2,
  AlertTriangle,
  LogOut,
  X,
  ChevronDown,
  User as UserIcon,
} from 'lucide-react';
import { HealthResponse, logoutUser } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { APP_NAME } from '../../constants/brand';
import type { ProfileTab } from '../../pages/ProfilePage';
import { NotificationBell } from './NotificationBell';

interface HeaderProps {
  healthData?: HealthResponse;
  isLoading: boolean;
  currentPath?: string;
  onOpenProfile?: (tab: ProfileTab) => void;
}

export const Header: React.FC<HeaderProps> = ({
  healthData,
  isLoading,
  currentPath,
  onOpenProfile,
}) => {
  const { user, organisation, logout } = useAuth();
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isHealthy = healthData?.data.status === 'healthy';

  const updateMenuPosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 8,
      right: Math.max(12, window.innerWidth - rect.right),
    });
  };

  useEffect(() => {
    setIsMenuOpen(false);
  }, [currentPath]);

  useEffect(() => {
    if (!isMenuOpen) return;
    updateMenuPosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'Tab') {
        setIsMenuOpen(false);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
        if (!items || items.length === 0) return;
        e.preventDefault();
        const activeIdx = Array.from(items).indexOf(document.activeElement as HTMLButtonElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (activeIdx + 1) % items.length
            : (activeIdx - 1 + items.length) % items.length;
        items[nextIdx].focus();
      }
    };

    window.addEventListener('resize', updateMenuPosition);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isMenuOpen]);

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
            {organisation?.slug || 'default'}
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

        {/* Notification Bell */}
        <NotificationBell currentPath={currentPath} />

        {/* User Pill Dropdown */}
        <div className="flex items-center pl-3 border-l border-slate-800">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen((prev) => !prev)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && !isMenuOpen) {
                e.preventDefault();
                setIsMenuOpen(true);
              }
            }}
            className="flex items-center gap-2.5 px-2 py-1 rounded-xl hover:bg-slate-800/60 focus:outline-none focus:ring-2 focus:ring-brand-500/60 transition cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full gradient-brand flex items-center justify-center font-bold text-xs text-white shadow-md shrink-0">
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
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                isMenuOpen ? 'rotate-180 text-white' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* User Dropdown Menu (portaled to document.body to avoid backdrop-filter clipping) */}
      {isMenuOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="User account menu"
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            className="fixed z-40 w-64 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden origin-top-right animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Read-only identity header */}
            <div className="p-3.5 bg-slate-950/60 border-b border-slate-800 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full gradient-brand flex items-center justify-center font-bold text-xs text-white shrink-0">
                {user?.name ? user.name.substring(0, 2).toUpperCase() : 'US'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{user?.name || 'Administrator'}</p>
                <p className="text-[11px] text-slate-400 truncate">{user?.email || ''}</p>
                <span
                  className={`inline-block mt-1 text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded border ${getRoleBadge(
                    user?.role || 'admin'
                  )}`}
                >
                  {user?.role || 'admin'}
                </span>
              </div>
            </div>

            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenProfile?.('profile');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-200 hover:bg-slate-800/80 hover:text-white focus:outline-none focus:bg-slate-800 transition text-left"
              >
                <UserIcon className="w-4 h-4 text-brand-400" />
                <span>My Profile</span>
              </button>
            </div>

            <div className="border-t border-slate-800 p-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  setIsLogoutModalOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 hover:text-red-300 focus:outline-none focus:bg-red-500/10 transition text-left"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>,
          document.body
        )}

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
                Are you sure you want to log out of your {APP_NAME} session?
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
                  onClick={async () => {
                    setIsLogoutModalOpen(false);
                    await logoutUser('sign_out');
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
