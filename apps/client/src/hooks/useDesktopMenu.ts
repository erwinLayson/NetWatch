import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ApiResponse, NetworkDevice, NetworkOverview } from '@netwatch/shared';
import { useTheme } from '../contexts/ThemeContext';
import { api } from '../lib/api';
import { isTauriDesktop, saveTextFileWithDialog } from '../lib/desktop';
import { serializeDevicesToCsv } from '../lib/exportDevices';

export function useDesktopMenu() {
  const navigate = useNavigate();
  const { toggleTheme } = useTheme();

  useEffect(() => {
    if (!isTauriDesktop()) return;

    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      const { listen } = await import('@tauri-apps/api/event');
      if (cancelled) return;

      unlisten = await listen<string>('desktop://menu-action', async (event) => {
        const action = event.payload;
        if (action.startsWith('nav:')) {
          navigate(action.slice(4));
          return;
        }
        if (action === 'toggle-theme') {
          toggleTheme();
          return;
        }
        if (action === 'print-view') {
          window.print();
          return;
        }
        if (action === 'export-devices-csv') {
          try {
            const res = await api.get<ApiResponse<NetworkDevice[]>>('/devices');
            const csv = serializeDevicesToCsv(res.data.data);
            await saveTextFileWithDialog({
              title: 'Export Discovered Devices',
              defaultFileName: `netwatch-devices-${new Date().toISOString().slice(0, 10)}.csv`,
              filterName: 'CSV File',
              extensions: ['csv'],
              contents: csv,
            });
          } catch {
            // Ignore export error if unauthenticated or offline
          }
          return;
        }
        if (action === 'export-report-json') {
          try {
            const [overviewRes, devicesRes] = await Promise.all([
              api.get<ApiResponse<NetworkOverview>>('/network/overview'),
              api.get<ApiResponse<NetworkDevice[]>>('/devices'),
            ]);
            const report = {
              exportedAt: new Date().toISOString(),
              overview: overviewRes.data.data,
              devices: devicesRes.data.data,
            };
            await saveTextFileWithDialog({
              title: 'Export NetWatch Network Report',
              defaultFileName: `netwatch-report-${new Date().toISOString().slice(0, 10)}.json`,
              filterName: 'JSON File',
              extensions: ['json'],
              contents: JSON.stringify(report, null, 2),
            });
          } catch {
            // Ignore export error if unauthenticated or offline
          }
        }
      });
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [navigate, toggleTheme]);
}
