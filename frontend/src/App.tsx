import React, { useState } from 'react';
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
import { fetchSystemHealth } from './services/api';

const AppShell: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>('/');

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
    return <AuthPage />;
  }

  const renderActivePage = () => {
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
      case '/':
      default:
        return (
          <DashboardOverview
            healthData={healthData}
            isLoading={healthLoading}
            refetchHealth={() => refetch()}
          />
        );
    }
  };

  return (
    <div className="flex min-h-screen bg-[#0b0f19]">
      {/* Fixed Sidebar */}
      <Sidebar currentPath={currentPath} onNavigate={(path) => setCurrentPath(path)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header healthData={healthData} isLoading={healthLoading} />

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
