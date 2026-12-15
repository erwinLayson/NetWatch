import { invoke, isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';

export interface DesktopRuntimeInfo {
  apiBaseUrl: string;
  socketUrl: string;
  backendReachable: boolean;
  managedServerRunning: boolean;
  managedAgentRunning: boolean;
  appDataDir: string;
}

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && (isTauri() || '__TAURI_INTERNALS__' in window);
}

export async function getDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo | null> {
  if (!isTauriDesktop()) return null;
  try {
    return await invoke<DesktopRuntimeInfo>('get_desktop_runtime_info');
  } catch {
    return null;
  }
}

export async function startLocalDesktopServices(): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  return invoke<boolean>('start_local_services');
}

export async function saveTextFileWithDialog(options: {
  title: string;
  defaultFileName: string;
  filterName: string;
  extensions: string[];
  contents: string;
}): Promise<string | null> {
  if (isTauriDesktop()) {
    const selectedPath = await save({
      title: options.title,
      defaultPath: options.defaultFileName,
      filters: [{ name: options.filterName, extensions: options.extensions }],
    });
    if (!selectedPath) return null;
    return invoke<string>('export_text_file', {
      path: selectedPath,
      contents: options.contents,
    });
  }

  // Standard web browser download fallback
  const blob = new Blob([options.contents], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = options.defaultFileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return options.defaultFileName;
}

export async function openJsonFileWithDialog(title = 'Open JSON File'): Promise<string | null> {
  if (isTauriDesktop()) {
    const selected = await open({
      title,
      multiple: false,
      directory: false,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return invoke<string>('import_json_file', { path: selected });
  }

  return null;
}

export async function saveDatabaseBackupWithDialog(sourcePath: string): Promise<string | null> {
  if (!isTauriDesktop()) return null;
  const defaultName = sourcePath.split(/[\\/]/).pop() || 'netwatch-backup.db';
  const destinationPath = await save({
    title: 'Save NetWatch SQLite Backup',
    defaultPath: defaultName,
    filters: [{ name: 'SQLite Database', extensions: ['db'] }],
  });
  if (!destinationPath) return null;

  return invoke<string>('copy_database_backup', {
    sourcePath,
    destinationPath,
  });
}

export async function sendDesktopNotification(title: string, body: string): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      const permission = await requestPermission();
      granted = permission === 'granted';
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    // Ignore OS notification errors without interrupting monitoring
  }
}
