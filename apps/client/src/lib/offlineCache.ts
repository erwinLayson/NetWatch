interface CachedSnapshot<T> {
  savedAt: string;
  data: T;
}

const CACHE_PREFIX = 'netwatch_offline_cache_';

export function writeOfflineCache<T>(key: string, data: T): void {
  try {
    const payload: CachedSnapshot<T> = {
      savedAt: new Date().toISOString(),
      data,
    };
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // Ignore quota/storage errors
  }
}

export function readOfflineCache<T>(key: string): CachedSnapshot<T> | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedSnapshot<T>;
  } catch {
    return null;
  }
}
