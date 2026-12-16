const LEGACY_KEYS = ['netwatch_active_connection_v1', 'netwatch_standalone_snapshot_v1'];
const LEGACY_PREFIXES = ['netwatch_offline_cache_'];
const LEGACY_IDB_NAME = 'netwatch_standalone_db_v1';

/**
 * Remove any legacy persisted scan/discovery caches from previous app versions so
 * restarts never restore stale WiFi or device discovery snapshots.
 */
export function purgeLegacyScanPersistence(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of LEGACY_KEYS) {
        localStorage.removeItem(key);
      }

      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && LEGACY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage access errors in restricted runtimes
  }

  try {
    if (typeof indexedDB !== 'undefined' && typeof indexedDB.deleteDatabase === 'function') {
      indexedDB.deleteDatabase(LEGACY_IDB_NAME);
    }
  } catch {
    // Ignore IndexedDB cleanup errors
  }
}
