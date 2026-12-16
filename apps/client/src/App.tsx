import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { SessionScanProvider } from './contexts/SessionScanContext';
import { SocketProvider } from './contexts/SocketContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { loadRuntimePlatformInfo } from './lib/desktop';
import { purgeLegacyScanPersistence } from './lib/sessionCleanup';
import { AppRoutes } from './routes/AppRoutes';
import { startStandaloneMonitorRunner } from './standalone/monitorRunner';

export function App() {
  useEffect(() => {
    purgeLegacyScanPersistence();
    void loadRuntimePlatformInfo();
    const stopMonitor = startStandaloneMonitorRunner();
    return () => {
      stopMonitor();
    };
  }, []);

  return (
    <ThemeProvider>
      <SocketProvider>
        <SessionScanProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </SessionScanProvider>
      </SocketProvider>
    </ThemeProvider>
  );
}
