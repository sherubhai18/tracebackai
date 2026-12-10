import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoadingState } from './components/ui/Feedback';
import { LandingPage } from './pages/public/LandingPage';
import { AuthPage } from './pages/public/AuthPage';

const loadUserDashboardPage = () =>
  import('./pages/user/UserDashboardPage').then((m) => ({ default: m.UserDashboardPage }));

if (typeof window !== 'undefined') {
  const path = window.location.pathname;
  if (path === '/app') {
    void import('./layouts/PortalLayout');
    void loadUserDashboardPage();
  }
}

const AdminLoginPage = lazy(() =>
  import('./pages/public/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const UnauthorizedPage = lazy(() =>
  import('./pages/public/UnauthorizedPage').then((m) => ({ default: m.UnauthorizedPage }))
);
const UserDashboardPage = lazy(loadUserDashboardPage);
const ReportLostPage = lazy(() =>
  import('./pages/user/ReportLostPage').then((m) => ({ default: m.ReportLostPage }))
);
const ReportFoundPage = lazy(() =>
  import('./pages/user/ReportFoundPage').then((m) => ({ default: m.ReportFoundPage }))
);
const MyReportsPage = lazy(() =>
  import('./pages/user/MyReportsPage').then((m) => ({ default: m.MyReportsPage }))
);
const AiMatchesPage = lazy(() =>
  import('./pages/user/AiMatchesPage').then((m) => ({ default: m.AiMatchesPage }))
);
const VerificationCenterPage = lazy(() =>
  import('./pages/user/VerificationCenterPage').then((m) => ({ default: m.VerificationCenterPage }))
);
const MyRecoveriesPage = lazy(() =>
  import('./pages/user/MyRecoveriesPage').then((m) => ({ default: m.MyRecoveriesPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/user/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/user/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminReportsPage = lazy(() =>
  import('./pages/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminMatchesPage = lazy(() =>
  import('./pages/admin/AdminMatchesPage').then((m) => ({ default: m.AdminMatchesPage }))
);
const AdminVerificationsPage = lazy(() =>
  import('./pages/admin/AdminVerificationsPage').then((m) => ({ default: m.AdminVerificationsPage }))
);
const AdminRecoveriesPage = lazy(() =>
  import('./pages/admin/AdminRecoveriesPage').then((m) => ({ default: m.AdminRecoveriesPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminAnalyticsPage = lazy(() =>
  import('./pages/admin/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage }))
);
const AdminAuditLogsPage = lazy(() =>
  import('./pages/admin/AdminAuditLogsPage').then((m) => ({ default: m.AdminAuditLogsPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAFAFC] p-6">
      <div className="w-full max-w-sm">
        <LoadingState label="Loading TRACEBACK AI..." />
      </div>
    </main>
  );
}

function ProtectedRoute({
  children,
  requiredRole,
  redirectTo = '/auth'
}: {
  children: ReactNode;
  requiredRole?: 'USER' | 'ADMIN';
  redirectTo?: string;
}) {
  const { user, loading, hasActiveToken } = useAuth();

  if (loading) {
    // Allow member shell routes (/app/*) with a valid local bearer token to paint and fetch data
    // in parallel with /api/v1/me, while Admin routes strictly wait for server role verification.
    if (!requiredRole && hasActiveToken) {
      return <>{children}</>;
    }
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAFAFC] p-6">
        <div className="w-full max-w-sm">
          <LoadingState label="Verifying session..." />
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to={redirectTo} replace />;
  }

  if (requiredRole === 'ADMIN' && user.role !== 'ADMIN') {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
          {/* Public website */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* User Portal */}
          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <UserDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/report-lost"
            element={
              <ProtectedRoute>
                <ReportLostPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/report-found"
            element={
              <ProtectedRoute>
                <ReportFoundPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/my-reports"
            element={
              <ProtectedRoute>
                <MyReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/matches"
            element={
              <ProtectedRoute>
                <AiMatchesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/verification"
            element={
              <ProtectedRoute>
                <VerificationCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/recoveries"
            element={
              <ProtectedRoute>
                <MyRecoveriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/notifications"
            element={
              <ProtectedRoute>
                <NotificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          {/* Admin Portal */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/lost-reports"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminReportsPage reportType="lost" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/found-reports"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminReportsPage reportType="found" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/matches"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminMatchesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/verifications"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminVerificationsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/recoveries"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminRecoveriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminUsersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/analytics"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminAuditLogsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <ProtectedRoute requiredRole="ADMIN" redirectTo="/admin/login">
                <AdminSettingsPage />
              </ProtectedRoute>
            }
          />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
