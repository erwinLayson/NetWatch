import { env } from './env.js';

const TAURI_DESKTOP_ORIGINS = [
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
];

export function getAllowedOrigins(): string[] {
  const configured = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Array.from(new Set([...configured, ...TAURI_DESKTOP_ORIGINS]));
}
