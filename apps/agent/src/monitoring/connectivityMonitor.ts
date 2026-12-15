import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { z } from 'zod';
import { agentMetricInputSchema } from '@netwatch/shared';
import { agentConfig } from '../config/env.js';
import type { DetectedInterface } from '../types/index.js';

const execFileAsync = promisify(execFile);

export type MetricPayload = z.infer<typeof agentMetricInputSchema>;

export interface MultiPingStats {
  isReachable: boolean;
  latencyMs: number | null;
  packetLossPercent: number;
}

/**
 * Parses multi-packet `ping` output (Windows and POSIX formats) into latency and packet loss.
 */
export function parseMultiPingOutput(stdout: string): MultiPingStats {
  // Windows format:
  // Packets: Sent = 4, Received = 4, Lost = 0 (0% loss)
  // Minimum = 11ms, Maximum = 14ms, Average = 12ms
  const winLossMatch = stdout.match(/Lost\s*=\s*\d+\s*\((\d+)%\s*loss\)/i);
  const winAvgMatch = stdout.match(/Average\s*=\s*(\d+(?:\.\d+)?)\s*ms/i);
  const winRecvMatch = stdout.match(/Received\s*=\s*(\d+)/i);

  if (winLossMatch) {
    const packetLossPercent = Number(winLossMatch[1]);
    const received = winRecvMatch ? Number(winRecvMatch[1]) : packetLossPercent < 100 ? 1 : 0;
    const isReachable = received > 0 && packetLossPercent < 100;
    const latencyMs = isReachable && winAvgMatch ? Number(winAvgMatch[1]) : null;
    return { isReachable, latencyMs, packetLossPercent };
  }

  // POSIX fallback:
  // 4 packets transmitted, 4 received, 0% packet loss
  // rtt min/avg/max/mdev = 10.1/12.3/15.0/1.2 ms
  const posixLossMatch = stdout.match(/(\d+(?:\.\d+)?)%\s*packet loss/i);
  const posixRttMatch = stdout.match(/=\s*[\d.]+\/([\d.]+)\/[\d.]+/);
  if (posixLossMatch) {
    const packetLossPercent = Number(posixLossMatch[1]);
    const isReachable = packetLossPercent < 100;
    const latencyMs = isReachable && posixRttMatch ? Number(posixRttMatch[1]) : null;
    return { isReachable, latencyMs, packetLossPercent };
  }

  // Single reply fallback
  const ttlMatch = stdout.match(/TTL=\d+/i);
  if (ttlMatch) {
    const timeMatch = stdout.match(/time[=<]\s*(\d+(?:\.\d+)?)\s*ms/i);
    return {
      isReachable: true,
      latencyMs: timeMatch ? Number(timeMatch[1]) : 1,
      packetLossPercent: 0,
    };
  }

  return { isReachable: false, latencyMs: null, packetLossPercent: 100 };
}

export async function measureTargetConnectivity(
  target: string,
  count = 4,
  timeoutMs = 1000
): Promise<MultiPingStats> {
  const isWindows = process.platform === 'win32';
  const args = isWindows
    ? ['-n', String(count), '-w', String(timeoutMs), target]
    : ['-c', String(count), '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), target];

  try {
    const { stdout } = await execFileAsync('ping', args, {
      timeout: count * timeoutMs + 2500,
    });
    return parseMultiPingOutput(stdout);
  } catch (err) {
    // ping exits with code 1 on 100% packet loss or partial loss on some platforms
    const stdout =
      err && typeof err === 'object' && 'stdout' in err && typeof err.stdout === 'string'
        ? err.stdout
        : '';
    if (stdout) {
      return parseMultiPingOutput(stdout);
    }
    return { isReachable: false, latencyMs: null, packetLossPercent: 100 };
  }
}

export async function collectConnectivityMetrics(
  iface: DetectedInterface | null,
  externalTargets: string[] = agentConfig.externalTargets
): Promise<MetricPayload[]> {
  const measuredAt = new Date().toISOString();
  const tasks: Array<Promise<MetricPayload>> = [];

  if (iface?.defaultGateway) {
    const gw = iface.defaultGateway;
    tasks.push(
      measureTargetConnectivity(gw, 3, 800).then((stats) => ({
        target: gw,
        targetType: 'gateway' as const,
        latencyMs: stats.latencyMs,
        packetLossPercent: stats.packetLossPercent,
        isReachable: stats.isReachable,
        measurementSource: `agent_icmp:${iface.iface}`,
        measuredAt,
      }))
    );
  }

  for (const target of externalTargets) {
    tasks.push(
      measureTargetConnectivity(target, 3, 1000).then((stats) => ({
        target,
        targetType: 'external_dns' as const,
        latencyMs: stats.latencyMs,
        packetLossPercent: stats.packetLossPercent,
        isReachable: stats.isReachable,
        measurementSource: 'agent_icmp:external',
        measuredAt,
      }))
    );
  }

  return Promise.all(tasks);
}
