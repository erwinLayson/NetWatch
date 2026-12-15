import axios from 'axios';
import {
  getConnectionMode,
  getEffectiveApiBaseUrl,
  normalizeServerBaseUrl,
} from './connectionMode';
import { handleStandaloneApiRequest } from '../standalone/apiDispatch';

const defaultAdapter = axios.getAdapter(axios.defaults.adapter);

export const api = axios.create({
  baseURL: getEffectiveApiBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
  adapter: async (config) => {
    if (getConnectionMode() === 'standalone') {
      return handleStandaloneApiRequest(config);
    }
    return defaultAdapter(config);
  },
});

api.interceptors.request.use((config) => {
  if (getConnectionMode() === 'remote') {
    config.baseURL = getEffectiveApiBaseUrl();
  }
  return config;
});

export async function probeRemoteServerHealth(serverUrl: string): Promise<{
  reachable: boolean;
  message: string;
}> {
  const base = normalizeServerBaseUrl(serverUrl);
  try {
    const res = await axios.get(`${base}/api/v1/health`, {
      timeout: 3500,
    });
    if (res.status >= 200 && res.status < 300) {
      return {
        reachable: true,
        message: `Connected to NetWatch Server at ${base}`,
      };
    }
    return {
      reachable: false,
      message: `Server responded with status ${res.status}`,
    };
  } catch (err) {
    return {
      reachable: false,
      message:
        err instanceof Error
          ? `Unable to reach ${base}: ${err.message}`
          : `Unable to reach ${base}`,
    };
  }
}
