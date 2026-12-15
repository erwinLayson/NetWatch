import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@netwatch/shared';
import {
  getConnectionModeConfig,
  getEffectiveSocketUrl,
  subscribeConnectionMode,
  type NetwatchConnectionMode,
} from '../lib/connectionMode';
import { sendDesktopNotification } from '../lib/desktop';
import { standaloneEventBus } from '../standalone/eventBus';

export interface LiveAlert {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  timestamp: string;
}

export interface LiveEventSource {
  on: (event: string, listener: (...args: any[]) => void) => unknown;
  off: (event: string, listener: (...args: any[]) => void) => unknown;
}

interface SocketContextValue {
  socket: LiveEventSource | null;
  isConnected: boolean;
  mode: NetwatchConnectionMode;
  alerts: LiveAlert[];
  dismissAlert: (id: string) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<LiveEventSource | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [modeConfig, setModeConfig] = useState(() => getConnectionModeConfig());
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);

  useEffect(() => {
    return subscribeConnectionMode((next) => {
      setModeConfig(next);
    });
  }, []);

  const pushAlert = useCallback((severity: LiveAlert['severity'], title: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setAlerts((prev) =>
      [{ id, severity, title, timestamp: new Date().toISOString() }, ...prev].slice(0, 5)
    );
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  useEffect(() => {
    const onDeviceDiscovered = (dev: { hostname?: string; currentIp?: string }) => {
      const label = dev?.hostname || dev?.currentIp || 'Unknown';
      pushAlert('info', `New device discovered: ${label}`);
      void sendDesktopNotification('NetWatch — New Device', `Discovered ${label} on your local network.`);
    };
    const onNetDisconnected = () => {
      pushAlert('critical', 'Internet connectivity lost across external targets');
      void sendDesktopNotification(
        'NetWatch — Internet Offline',
        'All external monitoring targets are unreachable.'
      );
    };
    const onNetRestored = () => {
      pushAlert('info', 'Internet connectivity restored');
      void sendDesktopNotification(
        'NetWatch — Internet Restored',
        'External internet connectivity has recovered.'
      );
    };
    const onAgentConnected = (agent: { name?: string }) => {
      pushAlert('info', `Monitoring agent connected (${agent?.name || 'Agent'})`);
    };
    const onAgentDisconnected = (agent: { name?: string }) => {
      const name = agent?.name || 'Agent';
      pushAlert('warning', `Monitoring agent disconnected (${name})`);
      void sendDesktopNotification('NetWatch — Agent Offline', `${name} stopped sending heartbeats.`);
    };

    if (modeConfig.mode === 'standalone') {
      standaloneEventBus.on(SOCKET_EVENTS.DEVICE_DISCOVERED, onDeviceDiscovered);
      standaloneEventBus.on(SOCKET_EVENTS.NETWORK_DISCONNECTED, onNetDisconnected);
      standaloneEventBus.on(SOCKET_EVENTS.NETWORK_RESTORED, onNetRestored);
      standaloneEventBus.on(SOCKET_EVENTS.AGENT_CONNECTED, onAgentConnected);
      standaloneEventBus.on(SOCKET_EVENTS.AGENT_DISCONNECTED, onAgentDisconnected);

      setSocket(standaloneEventBus);
      setIsConnected(true);

      return () => {
        standaloneEventBus.off(SOCKET_EVENTS.DEVICE_DISCOVERED, onDeviceDiscovered);
        standaloneEventBus.off(SOCKET_EVENTS.NETWORK_DISCONNECTED, onNetDisconnected);
        standaloneEventBus.off(SOCKET_EVENTS.NETWORK_RESTORED, onNetRestored);
        standaloneEventBus.off(SOCKET_EVENTS.AGENT_CONNECTED, onAgentConnected);
        standaloneEventBus.off(SOCKET_EVENTS.AGENT_DISCONNECTED, onAgentDisconnected);
        setSocket(null);
        setIsConnected(false);
      };
    }

    const client: Socket = io(getEffectiveSocketUrl(), {
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });

    client.on('connect', () => setIsConnected(true));
    client.on('disconnect', () => setIsConnected(false));

    client.on(SOCKET_EVENTS.DEVICE_DISCOVERED, onDeviceDiscovered);
    client.on(SOCKET_EVENTS.NETWORK_DISCONNECTED, onNetDisconnected);
    client.on(SOCKET_EVENTS.NETWORK_RESTORED, onNetRestored);
    client.on(SOCKET_EVENTS.AGENT_CONNECTED, onAgentConnected);
    client.on(SOCKET_EVENTS.AGENT_DISCONNECTED, onAgentDisconnected);

    setSocket(client);

    return () => {
      client.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [modeConfig, pushAlert]);

  return (
    <SocketContext.Provider
      value={{ socket, isConnected, mode: modeConfig.mode, alerts, dismissAlert }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return ctx;
}
