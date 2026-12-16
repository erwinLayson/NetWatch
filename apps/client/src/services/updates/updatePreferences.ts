export type AutoCheckInterval = 'never' | '6h' | '12h' | '24h';

export interface UpdatePreferences {
  autoCheck: boolean;
  interval: AutoCheckInterval;
  lastCheckedAt: string | null;
}

const STORAGE_KEY = 'netwatch_android_update_preferences_v1';
const INTERVAL_HOURS: Record<AutoCheckInterval, number> = {
  never: 0,
  '6h': 6,
  '12h': 12,
  '24h': 24,
};

export function getDefaultUpdatePreferences(): UpdatePreferences {
  return { autoCheck: false, interval: '24h', lastCheckedAt: null };
}

export function getUpdatePreferences(): UpdatePreferences {
  try {
    if (typeof localStorage === 'undefined') return getDefaultUpdatePreferences();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultUpdatePreferences();
    const parsed = JSON.parse(raw) as Partial<UpdatePreferences>;
    const autoCheck = parsed.autoCheck === true;
    const interval: AutoCheckInterval =
      parsed.interval && parsed.interval in INTERVAL_HOURS
        ? parsed.interval
        : getDefaultUpdatePreferences().interval;
    return {
      autoCheck: autoCheck && interval !== 'never',
      interval,
      lastCheckedAt: typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : null,
    };
  } catch {
    return getDefaultUpdatePreferences();
  }
}

export function saveUpdatePreferences(preferences: UpdatePreferences): UpdatePreferences {
  const normalized: UpdatePreferences = {
    autoCheck: preferences.autoCheck && preferences.interval !== 'never',
    interval: preferences.interval,
    lastCheckedAt: preferences.lastCheckedAt,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Storage may be unavailable; automatic checks remain in-memory for this session.
  }
  return normalized;
}

export function markUpdateChecked(at: string = new Date().toISOString()): void {
  const current = getUpdatePreferences();
  saveUpdatePreferences({ ...current, lastCheckedAt: at });
}

export function shouldRunAutomaticCheck(
  preferences: UpdatePreferences,
  nowMs: number = Date.now()
): boolean {
  if (!preferences.autoCheck || preferences.interval === 'never') return false;
  if (!preferences.lastCheckedAt) return true;
  const parsed = Date.parse(preferences.lastCheckedAt);
  if (!Number.isFinite(parsed)) return true;
  const elapsedMs = nowMs - parsed;
  return elapsedMs >= INTERVAL_HOURS[preferences.interval] * 60 * 60 * 1000;
}
