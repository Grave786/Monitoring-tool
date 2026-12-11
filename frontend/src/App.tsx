import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardOverview } from './pages/DashboardOverview';
import { UsersManagement } from './pages/UsersManagement';
import { RolesPage } from './pages/RolesPage';
import { DevicesManagement } from './pages/DevicesManagement';
import { OrganisationSettingsPage } from './pages/OrganisationSettings';
import { MonitoringPoliciesPage } from './pages/MonitoringPolicies';
import { AttendancePage } from './pages/AttendancePage';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { BrowserMonitoringPage } from './pages/BrowserMonitoringPage';
import { ScreenshotsPage } from './pages/ScreenshotsPage';
import { SystemMonitoringPage } from './pages/SystemMonitoringPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AuthPage } from './pages/AuthPage';
import { LandingPage } from './pages/LandingPage';
import { ProfilePage, ProfileTab } from './pages/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlatformShell } from './components/platform/PlatformShell';
import { PlatformOverviewPage } from './pages/platform/PlatformOverviewPage';
import { PlatformTenantsPage } from './pages/platform/PlatformTenantsPage';
import { PlatformTenantDetailPage } from './pages/platform/PlatformTenantDetailPage';
import { PlatformAdminsPage } from './pages/platform/PlatformAdminsPage';
import { PlatformAuditLogsPage } from './pages/platform/PlatformAuditLogsPage';
import { fetchSystemHealth, changeMyPassword } from './services/api';
import { APP_NAME } from './constants/brand';

function normalizePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

const ROUTE_PERMISSIONS: Record<string, string> = {
  '/': 'dashboard.view',
  '/attendance': 'attendance.view',
  '/activity-logs': 'activity.view',
  '/browser-activity': 'browser.view',
  '/screenshots': 'screenshots.view',
  '/system-monitoring': 'system_events.view',
  '/users': 'users.view',
  '/roles': 'roles.view',
  '/devices': 'devices.view',
  '/reports': 'reports.view',
  '/audit-logs': 'audit_logs.view',
  '/monitoring-policies': 'settings.view',
  '/settings': 'settings.view',
};

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/attendance': 'Attendance',
  '/activity-logs': 'Activity Logs',
  '/browser-activity': 'Web & Browsers',
  '/screenshots': 'Screenshots',
  '/system-monitoring': 'System Monitoring',
  '/users': 'Employees & Users',
  '/roles': 'Roles & RBAC',
  '/devices': 'Computers & Agents',
  '/reports': 'Reports',
  '/audit-logs': 'Audit Logs',
  '/monitoring-policies': 'Monitoring Policies',
  '/settings': 'Organisation Settings',
  '/profile': 'My Profile',
};

const AppShell: React.FC = () => {
  const { user, isLoading: authLoading, refreshProfile, logout, setAuthTokens } = useAuth();
  const [forceCurrentPwd, setForceCurrentPwd] = useState('');
  const [forceNewPwd, setForceNewPwd] = useState('');
  const [forceConfirmPwd, setForceConfirmPwd] = useState('');
  const [forcePwdError, setForcePwdError] = useState<string | null>(null);
  const [forcePwdSaving, setForcePwdSaving] = useState(false);
  const [currentPath, setCurrentPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [profileTab, setProfileTab] = useState<ProfileTab>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'password' ? 'password' : 'profile';
  });

  const [authTab, setAuthTab] = useState<'login' | 'register'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'register' || params.get('tab') === 'register' ? 'register' : 'login';
  });

  useEffect(() => {
    const handlePopState = () => {
      const next = normalizePath(window.location.pathname);
      setCurrentPath(next);
      const params = new URLSearchParams(window.location.search);
      setProfileTab(params.get('tab') === 'password' ? 'password' : 'profile');
      setAuthTab(params.get('mode') === 'register' || params.get('tab') === 'register' ? 'register' : 'login');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const isProtectedPath = (path: string): boolean => {
    if (path === '/' || path === '/login') return false;
    return Boolean(PAGE_TITLES[path]) || path === '/platform' || path.startsWith('/platform/');
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      if (isProtectedPath(currentPath)) {
        window.history.replaceState({}, '', '/login');
        setCurrentPath('/login');
        setAuthTab('login');
      }
      return;
    }
    const isSuperAdmin = user.role === 'super_admin';
    if (isSuperAdmin && !currentPath.startsWith('/platform')) {
      window.history.replaceState({}, '', '/platform');
      setCurrentPath('/platform');
    } else if (!isSuperAdmin && currentPath === '/login') {
      window.history.replaceState({}, '', '/');
      setCurrentPath('/');
    }
  }, [user, authLoading, currentPath]);

  useEffect(() => {
    if (user && user.role === 'super_admin') {
      document.title = `Platform | ${APP_NAME}`;
    } else if (user && PAGE_TITLES[currentPath]) {
      document.title = `${PAGE_TITLES[currentPath]} | ${APP_NAME}`;
    } else if (!user && currentPath === '/login') {
      document.title = `${authTab === 'register' ? 'Register' : 'Sign in'} | ${APP_NAME}`;
    }
  }, [user, currentPath, authTab]);

  const navigate = (path: string) => {
    const [rawPathname, rawSearch] = path.split('?');
    const normalized = normalizePath(rawPathname);
    const fullUrl = rawSearch ? `${normalized}?${rawSearch}` : normalized;
    if (window.location.pathname + window.location.search !== fullUrl) {
      window.history.pushState({}, '', fullUrl);
    }
    if (rawSearch) {
      const params = new URLSearchParams(rawSearch);
      setAuthTab(params.get('mode') === 'register' || params.get('tab') === 'register' ? 'register' : 'login');
    } else {
      setAuthTab('login');
    }
    setCurrentPath(normalized);
  };

  const openProfile = (tab: ProfileTab) => {
    setProfileTab(tab);
    navigate('/profile');
  };

  const { data: healthData, isLoading: healthLoading, } = useQuery({
    queryKey: ['system-health'],
    queryFn: fetchSystemHealth,
    refetchInterval: 10000,
  });

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#070b14] flex items-center justify-center text-xs text-slate-400">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
          <span>Verifying multi-tenant session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    if (currentPath === '/') {
      return (
        <LandingPage
          onSignIn={() => navigate('/login')}
          onRegister={() => navigate('/login?mode=register')}
        />
      );
    }
    if (currentPath === '/login' || isProtectedPath(currentPath)) {
      return (
        <AuthPage
          initialTab={authTab}
          onModeChange={(mode) => navigate(mode === 'register' ? '/login?mode=register' : '/login')}
          onBackHome={() => navigate('/')}
        />
      );
    }
    return (
      <NotFoundPage
        attemptedPath={currentPath}
        isAuthenticated={false}
        onGoHome={() => navigate('/')}
      />
    );
  }

  const isSuperAdmin = user.role === 'super_admin';

  if (isSuperAdmin) {
    const renderPlatformPage = () => {
      if (currentPath === '/platform') {
        return <PlatformOverviewPage onNavigate={navigate} />;
      }
      if (currentPath === '/platform/tenants') {
        return <PlatformTenantsPage onNavigate={navigate} />;
      }
      if (currentPath.startsWith('/platform/tenants/')) {
        const tenantId = currentPath.replace('/platform/tenants/', '').split('/')[0];
        return <PlatformTenantDetailPage tenantId={tenantId} onBack={() => navigate('/platform/tenants')} />;
      }
      if (currentPath === '/platform/admins') {
        return <PlatformAdminsPage />;
      }
      if (currentPath === '/platform/audit-logs') {
        return <PlatformAuditLogsPage />;
      }
      if (currentPath === '/platform/profile') {
        return <ProfilePage initialTab={profileTab} onTabChange={setProfileTab} />;
      }
      return (
        <NotFoundPage
          attemptedPath={currentPath}
          isAuthenticated={true}
          onGoHome={() => navigate('/platform')}
        />
      );
    };

    return (
      <PlatformShell currentPath={currentPath} onNavigate={navigate}>
        {renderPlatformPage()}
      </PlatformShell>
    );
  }

  if (currentPath.startsWith('/platform')) {
    return (
      <div className="flex min-h-screen bg-[#0b0f19]">
        <Sidebar currentPath={currentPath} onNavigate={(path) => navigate(path)} />
        <div className="flex-1 flex flex-col min-w-0">
          <Header
            healthData={healthData}
            isLoading={healthLoading}
            currentPath={currentPath}
            onOpenProfile={openProfile}
          />
          <main className="flex-1 p-8 overflow-y-auto">
            <NotFoundPage
              attemptedPath={currentPath}
              isAuthenticated={true}
              onGoHome={() => navigate('/')}
              statusCode="403"
              title="Access forbidden"
              description="The platform control plane is restricted to super administrators."
            />
          </main>
        </div>
      </div>
    );
  }

  const renderActivePage = () => {
    if (!PAGE_TITLES[currentPath]) {
      return (
        <NotFoundPage
          attemptedPath={currentPath}
          isAuthenticated={true}
          onGoHome={() => navigate('/')}
        />
      );
    }

    const requiredPermission = ROUTE_PERMISSIONS[currentPath];
    if (requiredPermission && !(user.permissions || []).includes(requiredPermission)) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center shadow-2xl">
            <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto mb-4 text-lg font-bold">
              403
            </div>
            <h2 className="text-lg font-bold text-white mb-2">Access Denied</h2>
            <p className="text-xs text-slate-400 mb-6">
              Your assigned role does not have permission (<span className="font-mono text-slate-300">{requiredPermission}</span>) to access this module.
            </p>
            <div className="flex items-center justify-center gap-3">
              {(user.permissions || []).includes('dashboard.view') && (
                <button
                  onClick={() => navigate('/')}
                  className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white"
                >
                  Go to Dashboard
                </button>
              )}
              <button
                onClick={() => openProfile('profile')}
                className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
              >
                My Profile
              </button>
            </div>
          </div>
        </div>
      );
    }

    switch (currentPath) {
      case '/attendance':
        return <AttendancePage />;
      case '/activity-logs':
        return <ActivityLogsPage />;
      case '/browser-activity':
        return <BrowserMonitoringPage />;
      case '/screenshots':
        return <ScreenshotsPage />;
      case '/system-monitoring':
        return <SystemMonitoringPage />;
      case '/users':
        return <UsersManagement />;
      case '/roles':
        return <RolesPage />;
      case '/devices':
        return <DevicesManagement />;
      case '/reports':
        return <ReportsPage />;
      case '/audit-logs':
        return <AuditLogsPage />;
      case '/monitoring-policies':
        return <MonitoringPoliciesPage />;
      case '/settings':
        return <OrganisationSettingsPage />;
      case '/profile':
        return <ProfilePage initialTab={profileTab} onTabChange={setProfileTab} />;
      case '/':
        return <DashboardOverview onNavigate={navigate} />;
      default:
        return (
          <NotFoundPage
            attemptedPath={currentPath}
            isAuthenticated={true}
            onGoHome={() => navigate('/')}
          />
        );
    }
  };

  return (
    <div className="flex min-h-screen bg-[#0b0f19]">
      {/* Fixed Sidebar */}
      <Sidebar currentPath={currentPath} onNavigate={(path) => navigate(path)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          healthData={healthData}
          isLoading={healthLoading}
          currentPath={currentPath}
          onOpenProfile={openProfile}
        />

        <main className="flex-1 p-8 overflow-y-auto">
          {renderActivePage()}
        </main>
      </div>

      {user?.mustChangePassword && (user.role === 'super_admin' || user.role === 'admin') && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6">
            <h3 className="text-base font-bold text-white mb-1">Password Change Required</h3>
            <p className="text-xs text-slate-400 mb-4">
              You signed in with a temporary password. Please set a new password (at least 8 characters) to continue.
            </p>
            {forcePwdError && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                {forcePwdError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setForcePwdError(null);
                if (forceNewPwd.length < 8) {
                  setForcePwdError('New password must be at least 8 characters.');
                  return;
                }
                if (forceNewPwd !== forceConfirmPwd) {
                  setForcePwdError('New passwords do not match.');
                  return;
                }
                setForcePwdSaving(true);
                try {
                  const result = await changeMyPassword({
                    currentPassword: forceCurrentPwd,
                    newPassword: forceNewPwd,
                  });
                  if (result?.tokens?.accessToken) {
                    setAuthTokens(result.tokens);
                  }
                  setForceCurrentPwd('');
                  setForceNewPwd('');
                  setForceConfirmPwd('');
                  await refreshProfile();
                } catch (err: any) {
                  setForcePwdError(err.message || 'Failed to change password.');
                } finally {
                  setForcePwdSaving(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Temporary Password</label>
                <input
                  type="password"
                  required
                  value={forceCurrentPwd}
                  onChange={(e) => setForceCurrentPwd(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={forceNewPwd}
                  onChange={(e) => setForceNewPwd(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={forceConfirmPwd}
                  onChange={(e) => setForceConfirmPwd(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                />
              </div>
              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={logout}
                  className="px-3 py-2 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700 transition"
                >
                  Sign Out
                </button>
                <button
                  type="submit"
                  disabled={forcePwdSaving}
                  className="px-4 py-2 rounded-lg gradient-brand text-xs font-semibold text-white disabled:opacity-50"
                >
                  {forcePwdSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
};

export default App;
