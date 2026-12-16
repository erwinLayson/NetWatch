import { ShieldCheck, ShieldAlert, Eye } from 'lucide-react';
import type { NetworkDevice } from '@netwatch/shared';
import { StatusBadge } from '../../../components/StatusBadge';

interface DeviceTableProps {
  devices: NetworkDevice[];
  onSelectDevice: (device: NetworkDevice) => void;
  onToggleTrust: (device: NetworkDevice) => void;
}

function mapStatusVariant(status: NetworkDevice['status']) {
  switch (status) {
    case 'online':
      return 'online' as const;
    case 'unreachable':
      return 'warning' as const;
    case 'offline':
      return 'offline' as const;
    default:
      return 'neutral' as const;
  }
}

export function DeviceTable({ devices, onSelectDevice, onToggleTrust }: DeviceTableProps) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Discovered network devices"
      className="responsive-table-wrapper rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <th className="px-4 py-3">Device</th>
            <th className="px-4 py-3">IP Address</th>
            <th className="px-4 py-3">MAC Address</th>
            <th className="px-4 py-3">Manufacturer</th>
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Trust</th>
            <th className="px-4 py-3">Last Seen</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {devices.map((device) => {
            const displayName =
              device.customName || device.hostname || device.currentIp || 'Unknown Device';
            return (
              <tr
                key={device.id}
                className="transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <th scope="row" className="px-4 py-3 font-normal">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {displayName}
                  </div>
                  {device.customName && device.hostname ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {device.hostname}
                    </div>
                  ) : null}
                </th>
                <td
                  data-label="IP Address"
                  className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300"
                >
                  {device.currentIp ?? '—'}
                </td>
                <td
                  data-label="MAC Address"
                  className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400"
                >
                  {device.macAddress ?? 'Unavailable'}
                </td>
                <td
                  data-label="Manufacturer"
                  className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400"
                >
                  <div>{device.manufacturer ?? 'Unknown'}</div>
                  {device.model ? (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {device.model}
                    </div>
                  ) : null}
                </td>
                <td
                  data-label="Type"
                  className="px-4 py-3 text-xs capitalize text-slate-600 dark:text-slate-400"
                >
                  {device.deviceType}
                </td>
                <td data-label="Status" className="px-4 py-3">
                  <StatusBadge variant={mapStatusVariant(device.status)}>
                    {device.status}
                  </StatusBadge>
                </td>
                <td data-label="Trust" className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => onToggleTrust(device)}
                    title={device.isTrusted ? 'Trusted device' : 'Unknown / untrusted device'}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium ${
                      device.isTrusted
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {device.isTrusted ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Trusted
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> Unknown
                      </>
                    )}
                  </button>
                </td>
                <td
                  data-label="Last Seen"
                  className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400"
                >
                  {new Date(device.lastSeenAt).toLocaleString()}
                </td>
                <td data-label="Actions" className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectDevice(device)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Details
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
