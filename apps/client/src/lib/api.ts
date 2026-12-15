import axios from 'axios';
import { isTauriDesktop } from './desktop';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (isTauriDesktop() ? 'http://127.0.0.1:3001/api/v1' : '/api/v1');

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});
