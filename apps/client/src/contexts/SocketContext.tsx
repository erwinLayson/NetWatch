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
import { isTauriDesktop, sendDesktopNotification } from '../lib/desktop';
import { getStoredToken } from '../lib/tokenStorage';
import { useAuth } from './AuthContext';

export interface LiveAlert {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  timestamp: string;
}

interface SocketContextValue {
  socket: Socket | null;
  isConnected: boolean;
  alerts: LiveAlert[];
  dismissAlert: (id: string) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || (isTauriDesktop() ? 'http://127.0.0.1:3001' : '/');

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);

  const pushAlert = useCallback((severity: LiveAlert['severity'], title: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setAlerts((prev) => [{ id, severity, title, timestamp: new Date().toISOString() }, ...prev].slice(0, 5));
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!user || !token) {
      setSocket(null);
      setIsConnected(false);
      return;
    }

    const client = io(SOCKET_URL, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });

    client.on('connect', () => setIsConnected(true));
    client.on('disconnect', () => setIsConnected(false));

    client.on(SOCKET_EVENTS.DEVICE_DISCOVERED, (dev: { hostname?: string; currentIp?: string }) => {
      const label = dev.hostname || dev.currentIp || 'Unknown';
      pushAlert('info', `New device discovered: ${label}`);
      void sendDesktopNotification('NetWatch — New Device', `Discovered ${label} on your local network.`);
    });
    client.on(SOCKET_EVENTS.NETWORK_DISCONNECTED, () => {
      pushAlert('critical', 'Internet connectivity lost across external targets');
      void sendDesktopNotification('NetWatch — Internet Offline', 'All external monitoring targets are unreachable.');
    });
    client.on(SOCKET_EVENTS.NETWORK_RESTORED, () => {
      pushAlert('info', 'Internet connectivity restored');
      void sendDesktopNotification('NetWatch — Internet Restored', 'External internet connectivity has recovered.');
    });
    client.on(SOCKET_EVENTS.AGENT_CONNECTED, (agent: { name?: string }) => {
      pushAlert('info', `Monitoring agent connected (${agent.name || 'Agent'})`);
    });
    client.on(SOCKET_EVENTS.AGENT_DISCONNECTED, (agent: { name?: string }) => {
      const name = agent.name || 'Agent';
      pushAlert('warning', `Monitoring agent disconnected (${name})`);
      void sendDesktopNotification('NetWatch — Agent Offline', `${name} stopped sending heartbeats.`);
    });

    setSocket(client);

    return () => {
      client.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [user, pushAlert]);

  return (
    <SocketContext.Provider value={{ socket, isConnected, alerts, dismissAlert }}>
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
