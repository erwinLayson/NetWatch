import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Radar, RefreshCw, Search, Trash2 } from 'lucide-react';
import { SOCKET_EVENTS, type ApiResponse, type NetworkDevice, type RouterCapabilities } from '@netwatch/shared';
import { api } from '../../lib/api';
import { getConnectionMode } from '../../lib/connectionMode';
import { saveTextFileWithDialog } from '../../lib/desktop';
import { serializeDevicesToCsv } from '../../lib/exportDevices';
import { useSocket } from '../../contexts/SocketContext';
import { PageHeader } from '../../components/PageHeader';
import { DeviceTable } from './components/DeviceTable';
import { DeviceDetailDrawer } from './components/DeviceDetailDrawer';

type DeviceFilter = 'all' | 'online' | 'offline' | 'unknown' | 'trusted';

const FILTER_OPTIONS: Array<{ value: DeviceFilter; label: string }> = [
  { value: 'all', label: 'All Devices' },
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
  { value: 'unknown', label: 'Unknown' },
  { value: 'trusted', label: 'Trusted' },
];

export function ConnectedDevicesPage() {
  const { socket } = useSocket();
  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [routerCapabilities, setRouterCapabilities] = useState<RouterCapabilities | null>(null);
  const [filter, setFilter] = useState<DeviceFilter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [scanningLan, setScanningLan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<NetworkDevice | null>(null);
  const fetchSeqRef = useRef(0);
  const isStandalone = getConnectionMode() === 'standalone';

  const fetchDevices = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [devicesRes, capsRes] = await Promise.all([
        api.get<ApiResponse<NetworkDevice[]>>('/devices'),
        api.get<ApiResponse<RouterCapabilities>>('/router/capabilities').catch(() => null),
      ]);
      if (seq !== fetchSeqRef.current) return;
      setDevices(devicesRes.data.data);
      if (capsRes) setRouterCapabilities(capsRes.data.data);
    } catch {
      if (seq !== fetchSeqRef.current) return;
      setError('Unable to load discovered devices from backend.');
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchDevices();
  }, [fetchDevices]);

  useEffect(() => {
    if (!socket) return;

    const upsertDevice = (incoming: NetworkDevice) => {
      setDevices((prev) => {
        const exists = prev.some((d) => d.id === incoming.id);
        return exists ? prev.map((d) => (d.id === incoming.id ? incoming : d)) : [incoming, ...prev];
      });
    };

    socket.on(SOCKET_EVENTS.DEVICE_DISCOVERED, upsertDevice);
    socket.on(SOCKET_EVENTS.DEVICE_ONLINE, upsertDevice);
    socket.on(SOCKET_EVENTS.DEVICE_OFFLINE, upsertDevice);

    return () => {
      socket.off(SOCKET_EVENTS.DEVICE_DISCOVERED, upsertDevice);
      socket.off(SOCKET_EVENTS.DEVICE_ONLINE, upsertDevice);
      socket.off(SOCKET_EVENTS.DEVICE_OFFLINE, upsertDevice);
    };
  }, [socket]);

  const filteredDevices = useMemo(() => {
    const query = search.trim().toLowerCase();
    return devices.filter((dev) => {
      if (filter === 'online' && dev.status !== 'online') return false;
      if (filter === 'offline' && dev.status !== 'offline' && dev.status !== 'unreachable') {
        return false;
      }
      if (filter === 'unknown' && dev.isTrusted) return false;
      if (filter === 'trusted' && !dev.isTrusted) return false;

      if (!query) return true;
      const fields = [
        dev.customName,
        dev.hostname,
        dev.currentIp,
        dev.macAddress,
        dev.manufacturer,
        dev.model,
        dev.deviceType,
      ];
      return fields.some((f) => f?.toLowerCase().includes(query));
    });
  }, [devices, filter, search]);

  const handleToggleTrust = async (device: NetworkDevice) => {
    try {
      const res = device.isTrusted
        ? await api.delete<ApiResponse<NetworkDevice>>(`/devices/${device.id}/trust`)
        : await api.post<ApiResponse<NetworkDevice>>(`/devices/${device.id}/trust`);
      setDevices((prev) => prev.map((d) => (d.id === device.id ? res.data.data : d)));
    } catch {
      setError('Failed to update device trust status.');
    }
  };

  const handleDeviceUpdated = (updated: NetworkDevice) => {
    setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    setSelectedDevice(updated);
  };

  const handleScanLanNow = async () => {
    setScanningLan(true);
    setError(null);
    try {
      await api.post('/router/discover');
      await fetchDevices();
    } catch {
      setError('Unable to trigger LAN discovery scan.');
    } finally {
      setScanningLan(false);
    }
  };

  const handleClearDevices = async () => {
    fetchSeqRef.current += 1;
    setLoading(false);
    setError(null);
    setSelectedDevice(null);
    setDevices([]);
    try {
      await api.delete('/network/session');
    } catch {
      // Session state in memory is already cleared
    }
  };

  return (
    <div>
      <PageHeader
        title="Connected Devices"
        description="Search and manage devices discovered on your local network by MAC identity, IP address, and availability."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isStandalone ? (
              <button
                type="button"
                disabled={scanningLan}
                onClick={() => void handleScanLanNow()}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              >
                <Radar className={`h-3.5 w-3.5 ${scanningLan ? 'animate-spin' : ''}`} aria-hidden="true" />
                {scanningLan ? 'Scanning LAN...' : 'Scan LAN Now'}
              </button>
            ) : null}
            <button
              type="button"
              disabled={filteredDevices.length === 0}
              onClick={() =>
                void saveTextFileWithDialog({
                  title: 'Export Connected Devices',
                  defaultFileName: `netwatch-devices-${new Date().toISOString().slice(0, 10)}.csv`,
                  filterName: 'CSV File',
                  extensions: ['csv'],
                  contents: serializeDevicesToCsv(filteredDevices),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void fetchDevices()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
            {devices.length > 0 ? (
              <button
                type="button"
                onClick={() => void handleClearDevices()}
                aria-label="Clear session scan results"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            ) : null}
          </div>
        }
      />

      <div className="mb-3.5 flex flex-col gap-2.5 sm:mb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilter(opt.value)}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === opt.value
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, IP, MAC..."
            className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : filteredDevices.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {devices.length === 0 ? 'No devices discovered yet' : 'No matching devices'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {devices.length === 0
              ? isStandalone
                ? 'Tap Scan LAN Now to discover devices on your current WiFi subnet.'
                : 'Ensure the Windows monitoring agent is running on your local WiFi network.'
              : 'Try clearing your search query or switching device filters.'}
          </p>
        </div>
      ) : (
        <DeviceTable
          devices={filteredDevices}
          onSelectDevice={setSelectedDevice}
          onToggleTrust={(dev) => void handleToggleTrust(dev)}
        />
      )}

      {selectedDevice ? (
        <DeviceDetailDrawer
          device={selectedDevice}
          routerCapabilities={routerCapabilities}
          onClose={() => setSelectedDevice(null)}
          onUpdated={handleDeviceUpdated}
        />
      ) : null}
    </div>
  );
}
