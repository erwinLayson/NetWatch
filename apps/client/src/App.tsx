import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { SocketProvider } from './contexts/SocketContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { loadRuntimePlatformInfo } from './lib/desktop';
import { AppRoutes } from './routes/AppRoutes';
import { startStandaloneMonitorRunner } from './standalone/monitorRunner';

export function App() {
  useEffect(() => {
    void loadRuntimePlatformInfo();
    const stopMonitor = startStandaloneMonitorRunner();
    return () => {
      stopMonitor();
    };
  }, []);

  return (
    <ThemeProvider>
      <SocketProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </SocketProvider>
    </ThemeProvider>
  );
}
