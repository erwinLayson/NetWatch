import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { OverviewPage } from '../features/dashboard/OverviewPage';
import { ConnectedDevicesPage } from '../features/devices/ConnectedDevicesPage';
import { NetworkMonitoringPage } from '../features/monitoring/NetworkMonitoringPage';
import { BandwidthAnalyticsPage } from '../features/bandwidth/BandwidthAnalyticsPage';
import { AccessControlPage } from '../features/access-control/AccessControlPage';
import { NetworkEventsPage } from '../features/events/NetworkEventsPage';
import { SettingsPage } from '../features/settings/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading NetWatch...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<OverviewPage />} />
        <Route path="/devices" element={<ConnectedDevicesPage />} />
        <Route path="/monitoring" element={<NetworkMonitoringPage />} />
        <Route path="/bandwidth" element={<BandwidthAnalyticsPage />} />
        <Route path="/access-control" element={<AccessControlPage />} />
        <Route path="/events" element={<NetworkEventsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
