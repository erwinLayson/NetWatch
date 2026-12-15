import { Navigate, Route, Routes } from 'react-router-dom';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { WifiDiscoveryPage } from '../features/wifi-discovery/WifiDiscoveryPage';
import { OverviewPage } from '../features/dashboard/OverviewPage';
import { ConnectedDevicesPage } from '../features/devices/ConnectedDevicesPage';
import { NetworkMonitoringPage } from '../features/monitoring/NetworkMonitoringPage';
import { BandwidthAnalyticsPage } from '../features/bandwidth/BandwidthAnalyticsPage';
import { AccessControlPage } from '../features/access-control/AccessControlPage';
import { NetworkEventsPage } from '../features/events/NetworkEventsPage';
import { SettingsPage } from '../features/settings/SettingsPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<WifiDiscoveryPage />} />
      <Route element={<DashboardLayout />}>
        <Route path="/overview" element={<OverviewPage />} />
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
