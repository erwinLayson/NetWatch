import si from 'systeminformation';
import type { DetectedInterface } from '../types/index.js';

export interface InterfaceByteSnapshot {
  rxBytes: number;
  txBytes: number;
  timestampMs: number;
}

export interface BandwidthSample {
  rxBytes: number;
  txBytes: number;
  rxRateBps: number | null;
  txRateBps: number | null;
  measurementSource: string;
  measuredAt: string;
}

/**
 * Computes transfer rates in bits per second from two monotonic byte counter snapshots.
 * Returns null rates if time elapsed <= 0 or if a counter reset/wrap occurred (current < previous).
 */
export function computeTransferRates(
  previous: InterfaceByteSnapshot | null,
  current: InterfaceByteSnapshot
): { rxRateBps: number | null; txRateBps: number | null } {
  if (!previous) {
    return { rxRateBps: null, txRateBps: null };
  }

  const elapsedSec = (current.timestampMs - previous.timestampMs) / 1000;
  if (elapsedSec <= 0) {
    return { rxRateBps: null, txRateBps: null };
  }

  const rxDelta = current.rxBytes >= previous.rxBytes ? current.rxBytes - previous.rxBytes : null;
  const txDelta = current.txBytes >= previous.txBytes ? current.txBytes - previous.txBytes : null;

  return {
    rxRateBps: rxDelta !== null ? Number(((rxDelta * 8) / elapsedSec).toFixed(2)) : null,
    txRateBps: txDelta !== null ? Number(((txDelta * 8) / elapsedSec).toFixed(2)) : null,
  };
}

export class HostTrafficCollector {
  private lastSnapshot: InterfaceByteSnapshot | null = null;

  async collect(iface: DetectedInterface | null): Promise<BandwidthSample | null> {
    if (!iface) return null;

    const statsList = await si.networkStats(iface.iface);
    const stats = Array.isArray(statsList) ? statsList[0] : statsList;
    if (!stats || typeof stats.rx_bytes !== 'number' || typeof stats.tx_bytes !== 'number') {
      return null;
    }

    const nowMs = Date.now();
    const current: InterfaceByteSnapshot = {
      rxBytes: stats.rx_bytes,
      txBytes: stats.tx_bytes,
      timestampMs: nowMs,
    };

    const { rxRateBps, txRateBps } = computeTransferRates(this.lastSnapshot, current);
    this.lastSnapshot = current;

    return {
      rxBytes: current.rxBytes,
      txBytes: current.txBytes,
      rxRateBps,
      txRateBps,
      measurementSource: `host_interface:${iface.iface}`,
      measuredAt: new Date(nowMs).toISOString(),
    };
  }
}
