export const DEFAULT_MONITORING_INTERVALS = {
  discoveryIntervalSec: 60,
  availabilityIntervalSec: 30,
  heartbeatIntervalSec: 15,
  consecutiveFailuresForOffline: 3,
} as const;
