import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  Building2,
  ShieldCheck,
  ScrollText,
  Layers,
  ChevronDown,
  User as UserIcon,
  LogOut,
  X,
  Menu,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { logoutUser } from '../../services/api';
import { APP_NAME } from '../../constants/brand';

interface PlatformShellProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { label: 'Overview', icon: LayoutDashboard, path: '/platform' },
  { label: 'Tenants', icon: Building2, path: '/platform/tenants' },
  { label: 'Platform Admins', icon: ShieldCheck, path: '/platform/admins' },
  { label: 'Audit Logs', icon: ScrollText, path: '/platform/audit-logs' },
];

export const PlatformShell: React.FC<PlatformShellProps> = ({
  currentPath,
  onNavigate,
  children,
}) => {
  const { user, logout } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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
    setMobileNavOpen(false);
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLogoutModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isLogoutModalOpen]);

  const initials = (user?.name || 'SA').substring(0, 2).toUpperCase();

  const renderNavContent = () => (
    <>
      <div className="h-16 flex items-center px-5 gap-3 border-b border-slate-800/80 bg-slate-900/40">
        <div className="w-9 h-9 rounded-lg gradient-brand flex items-center justify-center shadow-lg shadow-brand-500/25 shrink-0">
          <Layers className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h1 className="font-bold text-sm tracking-wide text-white truncate">{APP_NAME}</h1>
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-brand-500/20 text-brand-300 border border-brand-500/30">
              Platform
            </span>
          </div>
          <span className="text-[10px] font-semibold tracking-wider uppercase text-slate-400">
            Super Admin Console
          </span>
        </div>
      </div>

      <nav aria-label="Platform navigation" className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
        <p className="px-3 pb-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
          PLATFORM
        </p>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.path === '/platform'
              ? currentPath === '/platform'
              : currentPath.startsWith(item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${
                isActive
                  ? 'bg-brand-500/15 text-brand-300 border border-brand-500/30 shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-brand-400' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 bg-slate-900/60 text-[11px] text-slate-400">
        <p className="font-semibold text-slate-300">Platform Isolation Active</p>
        <p className="text-[10px] text-slate-500 mt-0.5">
          Tenant telemetry & employee data are strictly hidden.
        </p>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#0b0f19]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 bg-[#0d1424] border-r border-slate-800/80 flex-col shrink-0 h-screen sticky top-0">
        {renderNavContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen &&
        createPortal(
          <div
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm md:hidden flex"
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="w-64 bg-[#0d1424] border-r border-slate-800 flex flex-col h-full"
            >
              {renderNavContent()}
            </aside>
          </div>,
          document.body
        )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-16 border-b border-slate-800/80 bg-[#0d1424]/80 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open platform menu"
              className="md:hidden p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-brand-500/15 text-brand-300 border border-brand-500/30">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-400" />
              Platform Control Plane
            </span>
          </div>

          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen((v) => !v)}
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 transition"
          >
            <div className="w-8 h-8 rounded-lg gradient-brand flex items-center justify-center text-xs font-bold text-white">
              {initials}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-semibold text-white leading-tight">{user?.name || 'Super Admin'}</p>
              <p className="text-[10px] text-brand-400 font-semibold uppercase tracking-wider">Platform</p>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400 hidden sm:block" />
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 overflow-y-auto">{children}</main>
      </div>

      {/* User Dropdown Menu */}
      {isMenuOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: 'fixed', top: menuPos.top, right: menuPos.right }}
            className="z-50 w-60 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-3.5 border-b border-slate-800 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl gradient-brand flex items-center justify-center text-xs font-bold text-white shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{user?.name || 'Super Admin'}</p>
                <p className="text-[11px] text-slate-400 truncate">{user?.email || ''}</p>
                <span className="inline-block mt-1 text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded border text-brand-400 bg-brand-500/10 border-brand-500/30">
                  super_admin
                </span>
              </div>
            </div>

            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  onNavigate('/platform/profile');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-200 hover:bg-slate-800/80 hover:text-white transition text-left"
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
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 hover:text-red-300 transition text-left"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Logout Confirmation Modal */}
      {isLogoutModalOpen &&
        createPortal(
          <div
            onClick={() => setIsLogoutModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 relative"
            >
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                aria-label="Close modal"
                className="absolute right-4 top-4 text-slate-400 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>

              <h3 className="text-base font-bold text-white mb-1 flex items-center gap-2">
                <LogOut className="w-5 h-5 text-red-400" />
                Confirm Logout
              </h3>
              <p className="text-xs text-slate-400 mb-5">
                Are you sure you want to log out of your {APP_NAME} Platform session?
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
    </div>
  );
};
