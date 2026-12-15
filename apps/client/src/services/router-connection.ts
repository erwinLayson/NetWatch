import axios from 'axios';
import type { ApiResponse } from '@netwatch/shared';
import { api } from '../lib/api';
import type {
  RouterConnectionRequest,
  RouterConnectionResult,
  RouterStatus,
  SavedWorkspaceConnection,
} from '../types/router.types';

const WORKSPACE_STORAGE_KEY = 'netwatch_active_connection_v1';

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
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedWorkspaceConnection>;
    if (!parsed.ipAddress) return null;
    return {
      ssid: parsed.ssid ?? null,
      ipAddress: parsed.ipAddress,
      subnetCidr: parsed.subnetCidr ?? null,
      adapterType: parsed.adapterType ?? 'generic',
      authenticated: Boolean(parsed.authenticated),
      lastConnectedAt: parsed.lastConnectedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceConnection(connection: SavedWorkspaceConnection) {
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(connection));
  } catch {
    // Ignore storage quota issues
  }
}

export function clearSavedWorkspaceConnection() {
  try {
    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
