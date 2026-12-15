import { useState } from 'react';
import type { ApiResponse } from '@netwatch/shared';
import { api } from '../../../lib/api';

export interface MonitoringSettingsValue {
  discoveryIntervalSec: number;
  availabilityIntervalSec: number;
  heartbeatIntervalSec: number;
  consecutiveFailuresForOffline: number;
  externalTargets: string[];
  retentionDays: number;
}

interface MonitoringSettingsFormProps {
  initialValue: MonitoringSettingsValue;
  onSaved: (updated: MonitoringSettingsValue) => void;
}

export function MonitoringSettingsForm({ initialValue, onSaved }: MonitoringSettingsFormProps) {
  const [discoveryIntervalSec, setDiscoveryIntervalSec] = useState(initialValue.discoveryIntervalSec);
  const [availabilityIntervalSec, setAvailabilityIntervalSec] = useState(
    initialValue.availabilityIntervalSec
  );
  const [heartbeatIntervalSec, setHeartbeatIntervalSec] = useState(initialValue.heartbeatIntervalSec);
  const [consecutiveFailuresForOffline, setConsecutiveFailuresForOffline] = useState(
    initialValue.consecutiveFailuresForOffline
  );
  const [externalTargetsText, setExternalTargetsText] = useState(
    initialValue.externalTargets.join(', ')
  );
  const [retentionDays, setRetentionDays] = useState(initialValue.retentionDays);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const externalTargets = externalTargetsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await api.patch<ApiResponse<MonitoringSettingsValue>>('/settings/monitoring', {
        discoveryIntervalSec: Number(discoveryIntervalSec),
        availabilityIntervalSec: Number(availabilityIntervalSec),
        heartbeatIntervalSec: Number(heartbeatIntervalSec),
        consecutiveFailuresForOffline: Number(consecutiveFailuresForOffline),
        externalTargets,
        retentionDays: Number(retentionDays),
      });
      onSaved(res.data.data);
      setMessage('Monitoring intervals and retention policy saved.');
    } catch {
      setMessage('Failed to update monitoring settings. Check numeric bounds.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        Monitoring Intervals &amp; Data Retention
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Configure scan frequency, offline failure threshold, external ping targets, and SQLite
        retention.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium">Discovery Interval (sec)</label>
          <input
            type="number"
            min={15}
            max={3600}
            value={discoveryIntervalSec}
            onChange={(e) => setDiscoveryIntervalSec(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Connectivity Interval (sec)</label>
          <input
            type="number"
            min={10}
            max={600}
            value={availabilityIntervalSec}
            onChange={(e) => setAvailabilityIntervalSec(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Heartbeat Interval (sec)</label>
          <input
            type="number"
            min={5}
            max={300}
            value={heartbeatIntervalSec}
            onChange={(e) => setHeartbeatIntervalSec(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Failures Before Offline</label>
          <input
            type="number"
            min={1}
            max={20}
            value={consecutiveFailuresForOffline}
            onChange={(e) => setConsecutiveFailuresForOffline(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Retention Period (days)</label>
          <input
            type="number"
            min={1}
            max={365}
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">External Ping Targets</label>
          <input
            type="text"
            value={externalTargetsText}
            onChange={(e) => setExternalTargetsText(e.target.value)}
            placeholder="1.1.1.1, 8.8.8.8"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      </div>

      {message ? (
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{message}</p>
      ) : null}

      <div className="mt-4">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
        >
          {saving ? 'Saving...' : 'Save Monitoring Settings'}
        </button>
      </div>
    </form>
  );
}
