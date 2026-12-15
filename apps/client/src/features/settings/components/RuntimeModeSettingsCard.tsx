import { useState } from 'react';
import { CheckCircle2, Server, Smartphone, Wifi } from 'lucide-react';
import { probeRemoteServerHealth } from '../../../lib/api';
import {
  getConnectionModeConfig,
  setConnectionModeConfig,
  type NetwatchConnectionMode,
} from '../../../lib/connectionMode';
import { isTauriMobile } from '../../../lib/desktop';

interface RuntimeModeSettingsCardProps {
  onModeChanged?: (mode: NetwatchConnectionMode) => void;
}

export function RuntimeModeSettingsCard({ onModeChanged }: RuntimeModeSettingsCardProps) {
  const initial = getConnectionModeConfig();
  const [mode, setMode] = useState<NetwatchConnectionMode>(initial.mode);
  const [remoteServerUrl, setRemoteServerUrl] = useState(initial.remoteServerUrl);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const mobile = isTauriMobile();

  const handleSave = (nextMode: NetwatchConnectionMode) => {
    const saved = setConnectionModeConfig({
      mode: nextMode,
      remoteServerUrl,
    });
    setMode(saved.mode);
    setRemoteServerUrl(saved.remoteServerUrl);
    setStatusMessage(
      saved.mode === 'standalone'
        ? 'Switched to Standalone On-Device mode. All discovery, monitoring, and router management run directly on this device.'
        : `Switched to Remote NetWatch Server mode (${saved.remoteServerUrl}).`
    );
    onModeChanged?.(saved.mode);
  };

  const handleTestRemote = async () => {
    setTesting(true);
    setStatusMessage(null);
    const res = await probeRemoteServerHealth(remoteServerUrl);
    setStatusMessage(res.message);
    setTesting(false);
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Runtime Engine &amp; Server Connection Mode
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Run NetWatch completely standalone on this {mobile ? 'mobile device' : 'machine'}, or
            pair with a NetWatch desktop server on your LAN.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {mode === 'standalone' ? (
            <>
              <Smartphone className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              Standalone On-Device
            </>
          ) : (
            <>
              <Server className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
              Remote / Desktop Server
            </>
          )}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => handleSave('standalone')}
          className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
            mode === 'standalone'
              ? 'border-slate-900 bg-slate-50 dark:border-slate-300 dark:bg-slate-800/70'
              : 'border-slate-200 hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/40'
          }`}
        >
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <span>Standalone On-Device</span>
              {mode === 'standalone' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              ) : null}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Uses on-device storage, native Wi-Fi/LAN discovery, gateway probes, and direct router
              management without requiring a PC backend.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleSave('remote')}
          className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
            mode === 'remote'
              ? 'border-slate-900 bg-slate-50 dark:border-slate-300 dark:bg-slate-800/70'
              : 'border-slate-200 hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/40'
          }`}
        >
          <Server className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <span>Remote / Local NetWatch Server</span>
              {mode === 'remote' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              ) : null}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Connects to an Express + SQLite NetWatch server running on your desktop or LAN host.
            </p>
          </div>
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label
            htmlFor="remote-server-url"
            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Remote NetWatch Server URL
          </label>
          <input
            id="remote-server-url"
            type="url"
            value={remoteServerUrl}
            onChange={(e) => setRemoteServerUrl(e.target.value)}
            placeholder="http://192.168.0.101:3001"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestRemote()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            {testing ? 'Testing...' : 'Test Server'}
          </button>
          <button
            type="button"
            onClick={() => handleSave(mode)}
            className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            Apply Mode
          </button>
        </div>
      </div>

      {statusMessage ? (
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{statusMessage}</p>
      ) : null}
    </section>
  );
}
