import axios from 'axios';
import type { ApiResponse } from '@netwatch/shared';
import { api } from '../lib/api';
import type {
  RouterConnectionRequest,
  RouterConnectionResult,
  RouterStatus,
  SavedWorkspaceConnection,
} from '../types/router.types';

// Session-only active workspace connection (intentionally never persisted across app restarts).
let sessionWorkspaceConnection: SavedWorkspaceConnection | null = null;
const workspaceListeners = new Set<() => void>();

function notifyWorkspaceListeners() {
  for (const listener of workspaceListeners) {
    listener();
  }
}

export async function connectToRouterEndpoint(
  payload: RouterConnectionRequest
): Promise<RouterConnectionResult> {
  const res = await api.post<ApiResponse<RouterConnectionResult>>('/router/connect', payload);
  return res.data.data;
}

export async function forgetSavedRouterCredentials(): Promise<RouterStatus> {
  const res = await api.delete<ApiResponse<RouterStatus>>('/router/credentials');
  return res.data.data;
}

export function extractRouterConnectionError(err: unknown): {
  code: string | null;
  message: string;
} {
  if (axios.isAxiosError(err)) {
    const body = err.response?.data as
      | { error?: { code?: string; message?: string } }
      | undefined;
    if (body?.error?.message) {
      return {
        code: body.error.code ?? null,
        message: body.error.message,
      };
    }
    if (!err.response) {
      return {
        code: 'BACKEND_UNAVAILABLE',
        message:
          'NetWatch backend service is not reachable yet. Switch to Standalone On-Device mode in Settings or verify your server connection.',
      };
    }
  }

  return {
    code: null,
    message: err instanceof Error ? err.message : 'Unable to connect to the selected router.',
  };
}

export function loadSavedWorkspaceConnection(): SavedWorkspaceConnection | null {
  return sessionWorkspaceConnection;
}

export function saveWorkspaceConnection(connection: SavedWorkspaceConnection): void {
  sessionWorkspaceConnection = {
    ssid: connection.ssid ?? null,
    ipAddress: connection.ipAddress,
    subnetCidr: connection.subnetCidr ?? null,
    adapterType: connection.adapterType ?? 'generic',
    authenticated: Boolean(connection.authenticated),
    lastConnectedAt: connection.lastConnectedAt ?? new Date().toISOString(),
  };
  notifyWorkspaceListeners();
}

export function clearSavedWorkspaceConnection(): void {
  sessionWorkspaceConnection = null;
  notifyWorkspaceListeners();
}

export function subscribeWorkspaceConnection(listener: () => void): () => void {
  workspaceListeners.add(listener);
  return () => {
    workspaceListeners.delete(listener);
  };
}
