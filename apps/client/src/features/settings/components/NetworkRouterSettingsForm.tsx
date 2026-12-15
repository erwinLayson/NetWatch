import { useState } from 'react';
import {
  ROUTER_ADAPTER_TYPES,
  type ApiResponse,
  type RouterAdapterType,
  type RouterStatus,
} from '@netwatch/shared';
import { api } from '../../../lib/api';
import { forgetSavedRouterCredentials } from '../../../services/router-connection';

export interface NetworkConfigValue {
  name: string;
  ssid: string | null;
  gatewayIp: string;
  subnetCidr: string;
  dnsServersJson: string;
}

interface NetworkRouterSettingsFormProps {
  initialNetwork: NetworkConfigValue | null;
  initialRouter: RouterStatus | null;
  onRouterUpdated: (updated: RouterStatus) => void;
}

export function NetworkRouterSettingsForm({
  initialNetwork,
  initialRouter,
  onRouterUpdated,
}: NetworkRouterSettingsFormProps) {
  const [netName, setNetName] = useState(initialNetwork?.name ?? 'Primary WiFi LAN');
  const [ssid, setSsid] = useState(initialNetwork?.ssid ?? '');
  const [gatewayIp, setGatewayIp] = useState(initialNetwork?.gatewayIp ?? '192.168.0.1');
  const [subnetCidr, setSubnetCidr] = useState(initialNetwork?.subnetCidr ?? '192.168.0.0/24');
  const [dnsText, setDnsText] = useState(() => {
    try {
      const arr = initialNetwork ? (JSON.parse(initialNetwork.dnsServersJson) as string[]) : [];
      return arr.join(', ') || '8.8.8.8, 1.1.1.1';
    } catch {
      return '8.8.8.8, 1.1.1.1';
    }
  });
  const [netMsg, setNetMsg] = useState<string | null>(null);
  const [savingNet, setSavingNet] = useState(false);

  const [routerBrand, setRouterBrand] = useState(initialRouter?.brand ?? '');
  const [routerModel, setRouterModel] = useState(initialRouter?.model ?? '');
  const [routerIp, setRouterIp] = useState(initialRouter?.ipAddress ?? '192.168.0.1');
  const [adapterType, setAdapterType] = useState<RouterAdapterType>(
    (initialRouter?.adapterType as RouterAdapterType) ?? 'generic'
  );
  const [routerPassword, setRouterPassword] = useState('');
  const [routerMsg, setRouterMsg] = useState<string | null>(null);
  const [savingRouter, setSavingRouter] = useState(false);

  const handleForgetCredentials = async () => {
    setSavingRouter(true);
    setRouterMsg(null);
    try {
      const updated = await forgetSavedRouterCredentials();
      setRouterPassword('');
      onRouterUpdated(updated);
      setRouterMsg('Saved router credentials cleared from this device.');
    } catch {
      setRouterMsg('Failed to clear saved router credentials.');
    } finally {
      setSavingRouter(false);
    }
  };

  const handleSaveNetwork = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNet(true);
    setNetMsg(null);
    try {
      const dnsServers = dnsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.patch('/network/configuration', {
        name: netName,
        ssid: ssid.trim() || null,
        gatewayIp,
        subnetCidr,
        dnsServers,
      });
      setNetMsg('Network configuration saved.');
    } catch {
      setNetMsg('Failed to update network configuration. Verify IPv4/CIDR formatting.');
    } finally {
      setSavingNet(false);
    }
  };

  const handleSaveRouter = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRouter(true);
    setRouterMsg(null);
    try {
      const res = await api.patch<ApiResponse<RouterStatus>>('/router/configuration', {
        brand: routerBrand.trim() || null,
        model: routerModel.trim() || null,
        ipAddress: routerIp,
        adapterType,
        ...(routerPassword ? { password: routerPassword } : {}),
      });
      setRouterPassword('');
      onRouterUpdated(res.data.data);
      setRouterMsg('Router configuration saved (credentials encrypted at rest).');
    } catch {
      setRouterMsg('Failed to update router configuration.');
    } finally {
      setSavingRouter(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSaveNetwork}
        className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Monitored LAN Configuration
        </h2>
        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Network Name</label>
            <input
              type="text"
              value={netName}
              onChange={(e) => setNetName(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">WiFi SSID</label>
            <input
              type="text"
              value={ssid}
              onChange={(e) => setSsid(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Gateway IP</label>
              <input
                type="text"
                value={gatewayIp}
                onChange={(e) => setGatewayIp(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Subnet CIDR</label>
              <input
                type="text"
                value={subnetCidr}
                onChange={(e) => setSubnetCidr(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">DNS Servers</label>
            <input
              type="text"
              value={dnsText}
              onChange={(e) => setDnsText(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        {netMsg ? <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{netMsg}</p> : null}
        <button
          type="submit"
          disabled={savingNet}
          className="mt-4 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
        >
          {savingNet ? 'Saving...' : 'Save Network Config'}
        </button>
      </form>

      <form
        onSubmit={handleSaveRouter}
        className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Router Adapter &amp; Credentials
        </h2>
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Brand</label>
              <input
                type="text"
                value={routerBrand}
                onChange={(e) => setRouterBrand(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Model</label>
              <input
                type="text"
                value={routerModel}
                onChange={(e) => setRouterModel(e.target.value)}
                placeholder="Unidentified"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Router IP</label>
              <input
                type="text"
                value={routerIp}
                onChange={(e) => setRouterIp(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Adapter</label>
              <select
                value={adapterType}
                onChange={(e) => setAdapterType(e.target.value as RouterAdapterType)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {ROUTER_ADAPTER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Router Admin Password (optional, stored encrypted)
            </label>
            <input
              type="password"
              value={routerPassword}
              onChange={(e) => setRouterPassword(e.target.value)}
              placeholder={
                initialRouter?.hasCredentials
                  ? '•••••••• (credentials stored encrypted)'
                  : 'Enter only if adapter requires auth'
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        {routerMsg ? (
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{routerMsg}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={savingRouter}
            className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
          >
            {savingRouter ? 'Saving...' : 'Save Router Config'}
          </button>
          {initialRouter?.hasCredentials ? (
            <button
              type="button"
              disabled={savingRouter}
              onClick={() => void handleForgetCredentials()}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Forget Saved Password
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
