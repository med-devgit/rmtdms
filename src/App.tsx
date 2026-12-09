import React, { useState, useEffect } from 'react';
import { ToastProvider, useToast } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { CreateAccountPage } from './pages/CreateAccountPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';
import { BlankPage } from './pages/BlankPage';
import { PrismOverviewPage } from './pages/PrismOverviewPage';
import { PrismContactDatabasePage } from './pages/PrismContactDatabasePage';
import { PrismStatisticsPage } from './pages/PrismStatisticsPage';
import { IntroContactDatabasePage } from './pages/IntroContactDatabasePage';
import { ScoresPage } from './pages/ScoresPage';
import { IntroScoresPage } from './pages/IntroScoresPage';
import { QuizResultsPage } from './pages/QuizResultsPage';
import { PtsActionPlanTrackingPage } from './pages/PtsActionPlanTrackingPage';
import { UserProfileModal } from './components/common/UserProfileModal';
import { DataRecord, User, SystemSettings } from './types';
import { storage } from './services/storage';
import { api } from './services/api';
import { BreadcrumbItem } from './components/common/Breadcrumb';

const pagePaths: Record<string, string> = {
  login: '/login',
  dashboard: '/overview',
  settings: '/settings',
  'prism-overview': '/prism/overview',
  'prism-contact-database': '/prism/contact-database',
  'prism-insights': '/prism/scores',
  'prism-statistics': '/prism/statistics',
  'prism-quiz-results': '/prism/quiz-results',
  'intro-overview': '/intro/overview',
  'intro-contact-database': '/intro/contact-database',
  'intro-scores': '/intro/scores',
  'pts-action-plan-tracking': '/pts/action-plan-tracking',
  'create-account': '/create-account',
};

const pathPages = Object.entries(pagePaths).reduce<Record<string, string>>(
  (result, [page, path]) => {
    result[path] = page;
    return result;
  },
  {},
);

const getPageFromPath = () => {
  const exactPage = pathPages[window.location.pathname];
  if (exactPage) return exactPage;
  const parentPath = Object.keys(pathPages).find(
    (path) => window.location.pathname.startsWith(`${path}/`),
  );
  return parentPath ? pathPages[parentPath] : 'dashboard';
};

function AppContent() {
  const { isAuthenticated, isAuthLoading, user, canManageUsers } = useAuth();
  const { success } = useToast();

  const [activePage, setActivePage] = useState<string>(getPageFromPath);
  const [records, setRecords] = useState<DataRecord[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(storage.getSettings());

  // Global modals
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const navigate = (page: string) => {
    const path = pagePaths[page] || pagePaths.dashboard;
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    setActivePage(pagePaths[page] ? page : 'dashboard');
  };

  useEffect(() => {
    const handlePopState = () => setActivePage(getPageFromPath());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!isAuthenticated) {
      if (window.location.pathname !== pagePaths.login) {
        window.history.replaceState({}, '', pagePaths.login);
      }
      setActivePage('login');
      return;
    }
    if (window.location.pathname === pagePaths.login) {
      window.history.replaceState({}, '', pagePaths.dashboard);
      setActivePage('dashboard');
    }
  }, [isAuthenticated, isAuthLoading]);

  const handleImportRecords = async (newRecords: DataRecord[]) => {
    const merged = [...newRecords, ...storage.getRecords()];
    try {
      await api.importRecords(newRecords);
      const databaseRecords = await api.getRecords();
      storage.setRecords(databaseRecords);
      setRecords(databaseRecords);
      return;
    } catch {
      // Keep local storage available while the API is not configured or running.
    }
    storage.setRecords(merged);
    setRecords(merged);
  };

  // Load data from storage
  const refreshData = async () => {
    setRecords(storage.getRecords());
    try {
      const databaseRecords = await api.getRecords();
      storage.setRecords(databaseRecords);
      setRecords(databaseRecords);
    } catch {
      // Use local storage when PostgreSQL is unavailable.
    }
    setUsers(storage.getUsers());
    setSettings(storage.getSettings());
  };

  useEffect(() => {
    if (isAuthenticated) {
      void refreshData();
    } else {
      setRecords([]);
      setUsers([]);
    }
  }, [isAuthenticated]);

  // Settings handlers
  const handleSaveSettings = (newSettings: SystemSettings) => {
    storage.setSettings(newSettings);
    setSettings(newSettings);
    storage.addLog(user?.name || 'Admin', 'System Settings Modified', 'Workspace configuration');
  };

  const handleResetAllData = () => {
    storage.resetAll();
    refreshData();
    navigate('dashboard');
  };

  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-xs font-medium text-[#57554F]">
        Validating session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  if (user?.mustChangePassword) {
    return <ChangePasswordPage />;
  }

  if (activePage === 'create-account') {
    return canManageUsers
      ? <CreateAccountPage onBack={() => navigate('dashboard')} creatorRole={user.role} />
      : <BlankPage title="Access denied" />;
  }

  // Dynamic Breadcrumb navigation
  const pageTitles: Record<string, string> = {
    dashboard: 'Overview',
    settings: 'Settings & Governance',
    'prism-overview': 'PRISM Overview',
    'prism-contact-database': 'Contact Database',
    'prism-insights': 'Scores',
    'prism-statistics': 'Statistics',
    'prism-quiz-results': 'Quiz Results',
    'intro-overview': 'INTRO Overview',
    'intro-contact-database': 'INTRO Contact Database',
    'intro-scores': 'INTRO Scores',
    'pts-action-plan-tracking': 'PTS Action Plan Tracking',
  };

  const breadcrumbItems: BreadcrumbItem[] = [
    { label: 'rmtDMS', onClick: () => navigate('dashboard') },
    { label: pageTitles[activePage] || 'Console' },
  ];

  return (
    <AppLayout
      activePage={activePage}
      onNavigate={navigate}
      breadcrumbItems={breadcrumbItems}
      onOpenProfile={() => setIsProfileModalOpen(true)}
    >
      {activePage === 'dashboard' && (
        <DashboardPage
          records={records}
          users={users}
          logs={storage.getLogs()}
          onNavigate={navigate}
        />
      )}

      {activePage === 'settings' && (
        <SettingsPage
          settings={settings}
          onSaveSettings={handleSaveSettings}
          onResetAllData={handleResetAllData}
        />
      )}

      {activePage === 'prism-overview' && <PrismOverviewPage onNavigate={navigate} />}

      {activePage === 'prism-contact-database' && (
        <PrismContactDatabasePage onImportRecords={handleImportRecords} />
      )}

      {activePage === 'intro-contact-database' && <IntroContactDatabasePage />}

      {activePage === 'prism-insights' && <ScoresPage />}
      {activePage === 'prism-statistics' && <PrismStatisticsPage />}
      {activePage === 'intro-scores' && <IntroScoresPage />}
      {activePage === 'prism-quiz-results' && <QuizResultsPage />}
      {activePage === 'pts-action-plan-tracking' && <PtsActionPlanTrackingPage />}

      {activePage !== 'dashboard' && activePage !== 'settings' && activePage !== 'prism-overview' && activePage !== 'prism-contact-database' && activePage !== 'intro-contact-database' && activePage !== 'prism-insights' && activePage !== 'prism-statistics' && activePage !== 'intro-scores' && activePage !== 'prism-quiz-results' && activePage !== 'pts-action-plan-tracking' && (
        <BlankPage title={pageTitles[activePage] || 'Console'} />
      )}

      {/* User Profile Modal */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </AppLayout>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
