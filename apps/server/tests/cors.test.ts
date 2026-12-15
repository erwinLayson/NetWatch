import { describe, expect, it } from 'vitest';
import { getAllowedOrigins } from '../src/config/cors.js';

describe('Server CORS Configuration for Web and Tauri Desktop', () => {
  it('allows configured web origin alongside Tauri desktop origins', () => {
    const origins = getAllowedOrigins();
    expect(origins).toContain('http://localhost:5173');
    expect(origins).toContain('http://tauri.localhost');
    expect(origins).toContain('https://tauri.localhost');
    expect(origins).toContain('tauri://localhost');
  });
});
