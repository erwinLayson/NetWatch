import { getConnectionMode, subscribeConnectionMode } from '../lib/connectionMode';
import { isTauriRuntime } from '../lib/desktop';
import {
  runStandaloneDiscoveryCycle,
  runStandaloneMonitoringCycle,
} from './lanEngine';
import { getStandaloneState } from './storage';

let discoveryTimer: ReturnType<typeof setInterval> | null = null;
let monitoringTimer: ReturnType<typeof setInterval> | null = null;
let started = false;

async function scheduleTimers() {
  if (discoveryTimer) {
    clearInterval(discoveryTimer);
    discoveryTimer = null;
  }
  if (monitoringTimer) {
    clearInterval(monitoringTimer);
    monitoringTimer = null;
  }

  if (getConnectionMode() !== 'standalone' || !isTauriRuntime()) {
    return;
  }

  const state = await getStandaloneState();
  const discSec = Math.max(15, state.monitoringSettings.discoveryIntervalSec || 60);
  const monSec = Math.max(10, state.monitoringSettings.availabilityIntervalSec || 30);

  void runStandaloneDiscoveryCycle();
  void runStandaloneMonitoringCycle();

  discoveryTimer = setInterval(() => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void runStandaloneDiscoveryCycle();
    }
  }, discSec * 1000);

  monitoringTimer = setInterval(() => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void runStandaloneMonitoringCycle();
    }
  }, monSec * 1000);
}

export function startStandaloneMonitorRunner(): () => void {
  if (started) {
    return () => {};
  }
  started = true;

  void scheduleTimers();

  const unsubscribeMode = subscribeConnectionMode(() => {
    void scheduleTimers();
  });

  const onVisibilityChange = () => {
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      getConnectionMode() === 'standalone' &&
      isTauriRuntime()
    ) {
      void runStandaloneMonitoringCycle();
      void runStandaloneDiscoveryCycle();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  const cleanup = () => {
    started = false;
    unsubscribeMode();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', cleanup);
      window.removeEventListener('beforeunload', cleanup);
    }
    if (discoveryTimer) clearInterval(discoveryTimer);
    if (monitoringTimer) clearInterval(monitoringTimer);
    discoveryTimer = null;
    monitoringTimer = null;
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', cleanup);
    window.addEventListener('beforeunload', cleanup);
  }

  return cleanup;
}
