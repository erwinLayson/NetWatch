import { useEffect, useId, useRef, useState } from 'react';
import { X, ShieldCheck, ShieldOff, Ban } from 'lucide-react';
import {
  DEVICE_TYPES,
  type ApiResponse,
  type DeviceType,
  type ManagementResult,
  type NetworkDevice,
  type RouterCapabilities,
} from '@netwatch/shared';
import { api } from '../../../lib/api';
import { StatusBadge } from '../../../components/StatusBadge';

interface ConnectionHistoryRow {
  id: number;
  ipAddress: string | null;
  status: string;
  discoveryMethod: string;
  connectedAt: string;
  disconnectedAt: string | null;
}

interface DeviceDetailDrawerProps {
  device: NetworkDevice;
  routerCapabilities: RouterCapabilities | null;
  onClose: () => void;
  onUpdated: (updated: NetworkDevice) => void;
}

export function DeviceDetailDrawer({
  device,
  routerCapabilities,
  onClose,
  onUpdated,
}: DeviceDetailDrawerProps) {
  const [customName, setCustomName] = useState(device.customName ?? '');
  const [deviceType, setDeviceType] = useState<DeviceType>(device.deviceType);
  const [notes, setNotes] = useState(device.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<ConnectionHistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }

    return () => {
      if (typeof dialog.close === 'function' && dialog.open) {
        dialog.close();
      }
    };
  }, []);

  useEffect(() => {
    setCustomName(device.customName ?? '');
    setDeviceType(device.deviceType);
    setNotes(device.notes ?? '');
    setSaveMessage(null);

    let active = true;
    setLoadingHistory(true);
    api
      .get<ApiResponse<ConnectionHistoryRow[]>>(`/devices/${device.id}/history`)
      .then((res) => {
        if (active) setHistory(res.data.data);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [device]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await api.patch<ApiResponse<NetworkDevice>>(`/devices/${device.id}`, {
        customName: customName.trim() || null,
        deviceType,
        notes: notes.trim() || null,
      });
      onUpdated(res.data.data);
      setSaveMessage('Device details saved.');
    } catch {
      setSaveMessage('Failed to update device details.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTrust = async () => {
    try {
      const res = device.isTrusted
        ? await api.delete<ApiResponse<NetworkDevice>>(`/devices/${device.id}/trust`)
        : await api.post<ApiResponse<NetworkDevice>>(`/devices/${device.id}/trust`);
      onUpdated(res.data.data);
    } catch {
      setSaveMessage('Failed to update trust status.');
    }
  };

  const handleToggleBlock = async () => {
    setSaveMessage(null);
    try {
      const endpoint = device.isBlocked
        ? `/router/devices/${device.id}/unblock`
        : `/router/devices/${device.id}/block`;
      const res = await api.post<ApiResponse<ManagementResult>>(endpoint);
      setSaveMessage(res.data.data.message);
      if (res.data.data.success && res.data.data.routerVerified) {
        onUpdated({ ...device, isBlocked: !device.isBlocked });
      }
    } catch {
      setSaveMessage('Router block operation is unsupported or failed.');
    }
  };

  const canBlock = Boolean(routerCapabilities?.deviceBlocking);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onPointerDown={(event) => {
        const sheet = sheetRef.current;
        pressedOutsideRef.current = Boolean(sheet && !sheet.contains(event.target as Node));
      }}
      onPointerUp={(event) => {
        const sheet = sheetRef.current;
        if (pressedOutsideRef.current && sheet && !sheet.contains(event.target as Node)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="netwatch-sheet-dialog flex items-end justify-end sm:items-stretch"
    >
      <div
        ref={sheetRef}
        className="flex max-h-[86dvh] w-full flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0"
      >
        <div
          className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden"
          aria-hidden="true"
        />
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800 sm:px-5 sm:py-3">
          <div className="min-w-0 flex-1">
            <h1
              id={titleId}
              className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100 sm:text-base"
            >
              {device.customName || device.hostname || device.currentIp || 'Device Details'}
            </h1>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <StatusBadge variant={device.status === 'online' ? 'online' : 'neutral'}>
                {device.status}
              </StatusBadge>
              <span className="truncate font-mono">{device.macAddress ?? 'MAC unavailable'}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device details"
            className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="safe-bottom-bar flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:space-y-5 sm:p-5">
          <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Current IP</span>
              <p className="mt-0.5 truncate font-mono font-medium">{device.currentIp ?? '—'}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Discovery</span>
              <p className="mt-0.5 uppercase font-medium">{device.discoveryMethod}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Manufacturer</span>
              <p className="mt-0.5 truncate font-medium">{device.manufacturer ?? 'Unknown'}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Model</span>
              <p className="mt-0.5 truncate font-medium">{device.model ?? 'Unknown'}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Device Type</span>
              <p className="mt-0.5 capitalize font-medium">{device.deviceType}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Trusted</span>
              <p className="mt-0.5 font-medium">{device.isTrusted ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">First Discovered</span>
              <p className="mt-0.5">{new Date(device.firstSeenAt).toLocaleString()}</p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Last Seen</span>
              <p className="mt-0.5">{new Date(device.lastSeenAt).toLocaleString()}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleToggleTrust()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {device.isTrusted ? (
                <>
                  <ShieldOff className="h-3.5 w-3.5" /> Remove Trust
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" /> Mark as Trusted
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!canBlock || !device.macAddress}
              onClick={() => void handleToggleBlock()}
              title={
                canBlock
                  ? 'Block device on router'
                  : 'Router blocking is unavailable: active router adapter does not support MAC filtering'
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900 dark:text-rose-300"
            >
              <Ban className="h-3.5 w-3.5" />
              {device.isBlocked ? 'Unblock Device' : 'Block Device'}
            </button>
          </div>
          {!canBlock ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Router blocking is disabled because the current router adapter has not verified a
              supported blocking API.
            </p>
          ) : null}

          <form onSubmit={handleSave} className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Device Metadata
            </h3>
            <div>
              <label className="mb-1 block text-xs font-medium">Custom Name</label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Living Room TV"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Device Type</label>
              <select
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value as DeviceType)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm capitalize dark:border-slate-700 dark:bg-slate-950"
              >
                {DEVICE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional administrator notes..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {saveMessage ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">{saveMessage}</p>
            ) : null}

            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Connection History
            </h3>
            {loadingHistory ? (
              <p className="text-xs text-slate-500">Loading history...</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-500">No connection history recorded.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {history.slice(0, 10).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between rounded border border-slate-100 px-2.5 py-1.5 dark:border-slate-800"
                  >
                    <span className="font-mono">{entry.ipAddress ?? '—'}</span>
                    <span className="capitalize text-slate-500">{entry.status}</span>
                    <span className="text-slate-400">
                      {new Date(entry.connectedAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
