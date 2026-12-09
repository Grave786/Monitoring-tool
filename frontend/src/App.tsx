import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardOverview } from './pages/DashboardOverview';
import { UsersManagement } from './pages/UsersManagement';
import { DevicesManagement } from './pages/DevicesManagement';
import { OrganisationSettingsPage } from './pages/OrganisationSettings';
import { AttendancePage } from './pages/AttendancePage';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { BrowserMonitoringPage } from './pages/BrowserMonitoringPage';
import { ScreenshotsPage } from './pages/ScreenshotsPage';
import { SystemMonitoringPage } from './pages/SystemMonitoringPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AuthPage } from './pages/AuthPage';
import { ProfilePage, ProfileTab } from './pages/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { fetchSystemHealth } from './services/api';

function normalizePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

const KNOWN_PATHS = new Set([
  '/',
  '/attendance',
  '/activity-logs',
  '/browser-activity',
  '/screenshots',
  '/system-monitoring',
  '/users',
  '/devices',
  '/reports',
  '/audit-logs',
  '/settings',
  '/profile',
]);

const AppShell: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [profileTab, setProfileTab] = useState<ProfileTab>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'password' ? 'password' : 'profile';
  });

  useEffect(() => {
    const handlePopState = () => {
      const next = normalizePath(window.location.pathname);
      setCurrentPath(next);
      const params = new URLSearchParams(window.location.search);
      setProfileTab(params.get('tab') === 'password' ? 'password' : 'profile');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (path: string) => {
    const normalized = normalizePath(path);
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setCurrentPath(normalized);
  };

  const openProfile = (tab: ProfileTab) => {
    setProfileTab(tab);
    navigate('/profile');
  };

  const { data: healthData, isLoading: healthLoading, refetch } = useQuery({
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
    if (currentPath !== '/' && currentPath !== '/login') {
      return (
        <NotFoundPage
          attemptedPath={currentPath}
          isAuthenticated={false}
          onGoHome={() => navigate('/')}
        />
      );
    }
    return <AuthPage />;
  }

  const renderActivePage = () => {
    if (!KNOWN_PATHS.has(currentPath)) {
      return (
        <NotFoundPage
          attemptedPath={currentPath}
          isAuthenticated={true}
          onGoHome={() => navigate('/')}
        />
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
      case '/devices':
        return <DevicesManagement />;
      case '/reports':
        return <ReportsPage />;
      case '/audit-logs':
        return <AuditLogsPage />;
      case '/settings':
        return <OrganisationSettingsPage />;
      case '/profile':
        return <ProfilePage initialTab={profileTab} onTabChange={setProfileTab} />;
      case '/':
        return (
          <DashboardOverview
            healthData={healthData}
            isLoading={healthLoading}
            refetchHealth={() => refetch()}
          />
        );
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
