import axios from 'axios';
import { isTauriDesktop } from './desktop';
import { getStoredToken } from './tokenStorage';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (isTauriDesktop() ? 'http://127.0.0.1:3001/api/v1' : '/api/v1');

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export { getStoredToken, setStoredToken } from './tokenStorage';
