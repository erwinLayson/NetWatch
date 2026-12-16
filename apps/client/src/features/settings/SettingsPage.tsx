import { useCallback, useEffect, useState } from 'react';
import type { ApiResponse, RouterStatus } from '@netwatch/shared';
import { api } from '../../lib/api';
import { PageHeader } from '../../components/PageHeader';
import {
  MonitoringSettingsForm,
  type MonitoringSettingsValue,
} from './components/MonitoringSettingsForm';
import {
  NetworkRouterSettingsForm,
  type NetworkConfigValue,
} from './components/NetworkRouterSettingsForm';
import { AgentBackupSection, type AgentInstanceRow } from './components/AgentBackupSection';
import { RuntimeModeSettingsCard } from './components/RuntimeModeSettingsCard';
import { UpdateSettingsCard } from './components/UpdateSettingsCard';

export function SettingsPage() {
  const [monitoring, setMonitoring] = useState<MonitoringSettingsValue | null>(null);
  const [networkConfig, setNetworkConfig] = useState<NetworkConfigValue | null>(null);
  const [routerStatus, setRouterStatus] = useState<RouterStatus | null>(null);
  const [agents, setAgents] = useState<AgentInstanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [monRes, netRes, routerRes, agentsRes] = await Promise.all([
        api.get<ApiResponse<MonitoringSettingsValue>>('/settings/monitoring'),
        api.get<ApiResponse<NetworkConfigValue | null>>('/network/configuration'),
        api.get<ApiResponse<RouterStatus>>('/router/status'),
        api.get<ApiResponse<AgentInstanceRow[]>>('/agent/instances'),
      ]);
      setMonitoring(monRes.data.data);
      setNetworkConfig(netRes.data.data);
      setRouterStatus(routerRes.data.data);
      setAgents(agentsRes.data.data);
    } catch {
      setError('Unable to load system settings from backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Configure runtime mode, monitored LAN, router adapter, polling intervals, and backups."
      />

      <RuntimeModeSettingsCard onModeChanged={() => void loadSettings()} />

      <UpdateSettingsCard />

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : (
        <>
          {monitoring ? (
            <MonitoringSettingsForm initialValue={monitoring} onSaved={setMonitoring} />
          ) : null}

          <NetworkRouterSettingsForm
            initialNetwork={networkConfig}
            initialRouter={routerStatus}
            onRouterUpdated={setRouterStatus}
          />

          <AgentBackupSection
            agents={agents}
            onAgentRevoked={(id) =>
              setAgents((prev) =>
                prev.map((a) => (a.id === id ? { ...a, isRevoked: true, status: 'offline' } : a))
              )
            }
            onBackupRestored={() => void loadSettings()}
          />
        </>
      )}
    </div>
  );
}
