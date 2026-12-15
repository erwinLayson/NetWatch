import { useState } from 'react';
import { Database, Download, ShieldOff, Upload } from 'lucide-react';
import type { AgentInstanceInfo, ApiResponse } from '@netwatch/shared';
import { api } from '../../../lib/api';
import { getConnectionMode } from '../../../lib/connectionMode';
import {
  isTauriDesktop,
  openJsonFileWithDialog,
  saveDatabaseBackupWithDialog,
  saveTextFileWithDialog,
} from '../../../lib/desktop';
import { StatusBadge } from '../../../components/StatusBadge';
import { importStandaloneBackupJson } from '../../../standalone/storage';

export interface AgentInstanceRow extends AgentInstanceInfo {
  isRevoked: boolean;
}

interface AgentBackupSectionProps {
  agents: AgentInstanceRow[];
  onAgentRevoked: (id: number) => void;
  onBackupRestored?: () => void;
}

export function AgentBackupSection({
  agents,
  onAgentRevoked,
  onBackupRestored,
}: AgentBackupSectionProps) {
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const isStandalone = getConnectionMode() === 'standalone';

  const handleBackup = async () => {
    setBackingUp(true);
    setBackupMessage(null);
    try {
      const res = await api.post<ApiResponse<{ backupPath: string; contents?: string }>>(
        '/settings/backup'
      );
      setLastBackupPath(res.data.data.backupPath);

      if (isStandalone && res.data.data.contents) {
        const exported = await saveTextFileWithDialog({
          title: 'Export NetWatch Standalone Backup',
          defaultFileName: res.data.data.backupPath,
          filterName: 'JSON Backup',
          extensions: ['json'],
          contents: res.data.data.contents,
        });
        setBackupMessage(
          exported
            ? `Standalone backup exported: ${exported}`
            : 'Standalone backup export cancelled.'
        );
      } else {
        setBackupMessage(`SQLite backup created: ${res.data.data.backupPath}`);
      }
    } catch {
      setBackupMessage('Database backup failed.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreStandalone = async () => {
    setRestoring(true);
    setBackupMessage(null);
    try {
      const raw = await openJsonFileWithDialog('Restore NetWatch Standalone Backup');
      if (!raw) {
        setRestoring(false);
        return;
      }
      const summary = await importStandaloneBackupJson(raw);
      setBackupMessage(
        `Restored standalone backup (${summary.devicesImported} devices, ${summary.eventsImported} events).`
      );
      onBackupRestored?.();
    } catch (err) {
      setBackupMessage(
        err instanceof Error ? err.message : 'Failed to restore standalone backup file.'
      );
    } finally {
      setRestoring(false);
    }
  };

  const handleSaveBackupAs = async () => {
    if (!lastBackupPath) return;
    try {
      const saved = await saveDatabaseBackupWithDialog(lastBackupPath);
      if (saved) {
        setBackupMessage(`Backup exported to: ${saved}`);
      }
    } catch {
      setBackupMessage('Failed to export SQLite backup to selected destination.');
    }
  };

  const handleRevoke = async (id: number) => {
    try {
      await api.post(`/agent/instances/${id}/revoke`);
      onAgentRevoked(id);
    } catch {
      setBackupMessage('Failed to revoke agent token.');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Registered Monitoring Agents
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {isStandalone
            ? 'On-device scanner status for this standalone installation.'
            : 'Active Windows LAN agents and token revocation controls.'}
        </p>

        {agents.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            No monitoring agents have registered yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {agents.map((agent) => (
              <li key={agent.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium">{agent.name}</span>
                    <StatusBadge
                      variant={
                        agent.isRevoked
                          ? 'offline'
                          : agent.status === 'online'
                            ? 'online'
                            : 'warning'
                      }
                    >
                      {agent.isRevoked ? 'Revoked' : agent.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {agent.interfaceName || '—'} · {agent.localIp || '—'} · {agent.subnetCidr || '—'}
                  </p>
                </div>

                {!agent.isRevoked && !isStandalone ? (
                  <button
                    type="button"
                    onClick={() => void handleRevoke(agent.id)}
                    className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  >
                    <ShieldOff className="h-3 w-3" aria-hidden="true" />
                    Revoke
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {isStandalone
            ? 'On-Device Database Backup & Restore'
            : 'SQLite Database Backup & Maintenance'}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {isStandalone
            ? 'Export your on-device NetWatch devices, settings, and event history as JSON, or restore a previous snapshot.'
            : 'Daily automated backups and retention pruning run at 02:30. You can also trigger an immediate hot SQLite backup to database/backups/.'}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleBackup()}
            disabled={backingUp}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            {backingUp
              ? 'Creating Backup...'
              : isStandalone
                ? 'Export Backup JSON'
                : 'Create SQLite Backup Now'}
          </button>

          {isStandalone ? (
            <button
              type="button"
              onClick={() => void handleRestoreStandalone()}
              disabled={restoring}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {restoring ? 'Restoring...' : 'Restore Backup JSON'}
            </button>
          ) : null}

          {!isStandalone && isTauriDesktop() && lastBackupPath ? (
            <button
              type="button"
              onClick={() => void handleSaveBackupAs()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Save Backup As...
            </button>
          ) : null}
        </div>

        {backupMessage ? (
          <p className="mt-3 font-mono text-xs text-slate-600 dark:text-slate-300">
            {backupMessage}
          </p>
        ) : null}
      </section>
    </div>
  );
}
