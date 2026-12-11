import React from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  Activity,
  Camera,
  Cpu,
  Monitor,
  ShieldCheck,
  KeyRound,
  FileBarChart2,
  ScrollText,
  Settings,
  Layers,
  Globe,
  LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { APP_NAME } from '../../constants/brand';

interface SidebarProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

interface NavItem {
  label: string;
  icon: LucideIcon;
  path: string;
  permission?: string;
  badge?: string;
  isImplemented?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({ currentPath, onNavigate }) => {
  const { user, organisation } = useAuth();
  const userPermissions = user?.permissions || [];
  const hasPerm = (perm?: string) => !perm || userPermissions.includes(perm);

  const navSections: NavSection[] = [
    {
      title: 'OVERVIEW',
      items: [
        { label: 'Dashboard', icon: LayoutDashboard, path: '/', permission: 'dashboard.view', isImplemented: true },
      ],
    },
    {
      title: 'WORKFORCE',
      items: [
        { label: 'Employees & Users', icon: Users, path: '/users', permission: 'users.view', isImplemented: true },
        { label: 'Attendance & Activity', icon: CalendarCheck, path: '/attendance', permission: 'attendance.view', isImplemented: true },
        { label: 'Activity Logs', icon: Activity, path: '/activity-logs', permission: 'activity.view', isImplemented: true },
        { label: 'Web & Browsers', icon: Globe, path: '/browser-activity', permission: 'browser.view', isImplemented: true },
        { label: 'Screenshots', icon: Camera, path: '/screenshots', permission: 'screenshots.view', isImplemented: true },
      ],
    },
    {
      title: 'INFRASTRUCTURE',
      items: [
        { label: 'Computers & Agents', icon: Monitor, path: '/devices', permission: 'devices.view', isImplemented: true },
        { label: 'System & Power Monitoring', icon: Cpu, path: '/system-monitoring', permission: 'system_events.view', isImplemented: true },
        { label: 'Monitoring Policies', icon: ShieldCheck, path: '/monitoring-policies', permission: 'settings.view', isImplemented: true },
      ],
    },
    {
      title: 'ORGANISATION & ACCESS',
      items: [
        { label: 'Organisation Settings', icon: Settings, path: '/settings', permission: 'settings.view', isImplemented: true },
        { label: 'Roles & RBAC', icon: KeyRound, path: '/roles', permission: 'roles.view', isImplemented: true },
        { label: 'Workforce Reports', icon: FileBarChart2, path: '/reports', permission: 'reports.view', isImplemented: true },
        { label: 'Audit Logs', icon: ScrollText, path: '/audit-logs', permission: 'audit_logs.view', isImplemented: true },
      ],
    },
  ];

  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => hasPerm(item.permission)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <aside className="w-64 bg-[#0d1424] border-r border-slate-800/80 flex flex-col shrink-0 h-screen sticky top-0">
      {/* Brand Header */}
      <div className="h-16 flex items-center px-6 gap-3 border-b border-slate-800/80 bg-slate-900/40">
        <div className="w-9 h-9 rounded-lg gradient-brand flex items-center justify-center shadow-lg shadow-brand-500/25">
          <Layers className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="font-bold text-sm tracking-wide text-white leading-tight">{APP_NAME}</h1>
          <span className="text-[10px] font-semibold tracking-wider uppercase text-brand-400">Workforce Monitoring</span>
        </div>
      </div>

      {/* Nav items */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
        {visibleSections.map((section, idx) => (
          <div key={idx} className="space-y-1">
            <p className="px-3 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              {section.title}
            </p>
            <div className="space-y-0.5 pt-1">
              {section.items.map((item, i) => {
                const Icon = item.icon;
                const isActive = currentPath === item.path;

                return (
                  <button
                    key={i}
                    onClick={() => {
                      if (item.isImplemented) {
                        onNavigate(item.path);
                      }
                    }}
                    disabled={!item.isImplemented}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all duration-150 ${
                      isActive
                        ? 'bg-brand-500/15 text-brand-300 border border-brand-500/30 shadow-sm'
                        : item.isImplemented
                        ? 'text-slate-300 hover:text-white hover:bg-slate-800/50 cursor-pointer'
                        : 'text-slate-400 hover:text-slate-400 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${isActive ? 'text-brand-400' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Footer Tenant Info */}
      <div className="p-4 border-t border-slate-800/80 bg-slate-900/60">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-xs text-brand-400">
            {(organisation?.org_name || organisation?.name) ? (organisation.org_name || organisation.name).substring(0, 2).toUpperCase() : 'MT'}
          </div>
          <div className="overflow-hidden">
            <p className="text-xs font-semibold text-slate-200 truncate">{organisation?.org_name || organisation?.name || 'Organisation'}</p>
            <p className="text-[10px] text-slate-400 truncate">Tenant: {organisation?.org_id || organisation?.slug || 'default'}</p>
          </div>
        </div>
      </div>
    </aside>
  );
};
