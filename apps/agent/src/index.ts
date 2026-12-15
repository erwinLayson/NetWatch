import { agentConfig } from './config/env.js';
import { detectActiveInterface } from './discovery/interfaceDetector.js';
import { scanLocalNetwork } from './discovery/lanScanner.js';
import { collectConnectivityMetrics } from './monitoring/connectivityMonitor.js';
import { HostTrafficCollector } from './bandwidth/trafficCollector.js';
import { BackendClient } from './communication/backendClient.js';
import { agentLogger } from './utils/logger.js';

async function startAgent() {
  agentLogger.info('Starting NetWatch Windows Monitoring Agent', {
    agentId: agentConfig.NETWATCH_AGENT_ID,
    serverUrl: agentConfig.NETWATCH_SERVER_URL,
  });

  const client = new BackendClient();
  const trafficCollector = new HostTrafficCollector();
  let activeInterface = await detectActiveInterface(agentConfig.NETWATCH_INTERFACE_NAME);

  agentLogger.info('Detected active network interface', {
    interface: activeInterface?.iface ?? null,
    ip4: activeInterface?.ip4 ?? null,
    gateway: activeInterface?.defaultGateway ?? null,
    subnetCidr: activeInterface?.subnetCidr ?? null,
  });

  try {
    await client.register(activeInterface);
  } catch (err) {
    agentLogger.warn('Initial registration failed; will retry on heartbeat', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  let discoveryRunning = false;
  const runDiscovery = async () => {
    if (discoveryRunning) return;
    discoveryRunning = true;
    try {
      activeInterface = await detectActiveInterface(agentConfig.NETWATCH_INTERFACE_NAME);
      if (!activeInterface || !activeInterface.subnetCidr) {
        agentLogger.warn('Skipping LAN discovery: no active physical interface with subnet detected');
        return;
      }

      const discovered = await scanLocalNetwork(activeInterface);
      const summary = await client.sendDiscovery(activeInterface, discovered);
      agentLogger.info('LAN discovery completed', {
        subnetCidr: activeInterface.subnetCidr,
        discoveredCount: discovered.length,
        ...summary,
      });
    } catch (err) {
      agentLogger.warn('LAN discovery failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      discoveryRunning = false;
    }
  };

  let monitoringRunning = false;
  const runConnectivityCheck = async () => {
    if (monitoringRunning) return;
    monitoringRunning = true;
    try {
      activeInterface = await detectActiveInterface(agentConfig.NETWATCH_INTERFACE_NAME);
      const metrics = await collectConnectivityMetrics(activeInterface);
      const bandwidth = await trafficCollector.collect(activeInterface);
      if (bandwidth && activeInterface) {
        metrics.push({
          target: activeInterface.iface,
          targetType: 'host_interface',
          latencyMs: null,
          packetLossPercent: 0,
          isReachable: true,
          rxBytes: bandwidth.rxBytes,
          txBytes: bandwidth.txBytes,
          rxRateBps: bandwidth.rxRateBps,
          txRateBps: bandwidth.txRateBps,
          measurementSource: bandwidth.measurementSource,
          measuredAt: bandwidth.measuredAt,
        });
      }
      const result = await client.sendMetrics(metrics);
      agentLogger.info('Connectivity metrics sent', { count: result.inserted });
    } catch (err) {
      agentLogger.warn('Connectivity check failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      monitoringRunning = false;
    }
  };

  // Run initial checks shortly after startup
  void runDiscovery();
  void runConnectivityCheck();

  const heartbeatTimer = setInterval(async () => {
    try {
      activeInterface = await detectActiveInterface(agentConfig.NETWATCH_INTERFACE_NAME);
      await client.sendHeartbeat(activeInterface);
      agentLogger.info('Heartbeat sent', {
        interface: activeInterface?.iface ?? null,
        ip4: activeInterface?.ip4 ?? null,
      });
    } catch (err) {
      agentLogger.warn('Heartbeat failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, agentConfig.NETWATCH_HEARTBEAT_INTERVAL_SEC * 1000);

  const discoveryTimer = setInterval(
    () => void runDiscovery(),
    agentConfig.NETWATCH_DISCOVERY_INTERVAL_SEC * 1000
  );

  const monitoringTimer = setInterval(
    () => void runConnectivityCheck(),
    agentConfig.NETWATCH_AVAILABILITY_INTERVAL_SEC * 1000
  );

  const shutdown = () => {
    agentLogger.info('Stopping NetWatch agent');
    clearInterval(heartbeatTimer);
    clearInterval(discoveryTimer);
    clearInterval(monitoringTimer);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startAgent().catch((err) => {
  agentLogger.error('Agent fatal error', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
