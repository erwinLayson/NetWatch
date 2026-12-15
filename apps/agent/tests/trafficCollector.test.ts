import { describe, expect, it } from 'vitest';
import { computeTransferRates } from '../src/bandwidth/trafficCollector.js';

describe('Agent Traffic Collector', () => {
  it('calculates bits-per-second from monotonic byte counters', () => {
    const prev = { rxBytes: 1_000_000, txBytes: 500_000, timestampMs: 10_000 };
    const curr = { rxBytes: 2_250_000, txBytes: 750_000, timestampMs: 20_000 };

    // 1,250,000 bytes in 10s = 125,000 B/s = 1,000,000 bps
    // 250,000 bytes in 10s = 25,000 B/s = 200,000 bps
    expect(computeTransferRates(prev, curr)).toEqual({
      rxRateBps: 1_000_000,
      txRateBps: 200_000,
    });
  });

  it('returns null rates on first sample or counter reset', () => {
    const curr = { rxBytes: 100_000, txBytes: 50_000, timestampMs: 20_000 };
    expect(computeTransferRates(null, curr)).toEqual({ rxRateBps: null, txRateBps: null });

    const resetPrev = { rxBytes: 500_000, txBytes: 200_000, timestampMs: 10_000 };
    expect(computeTransferRates(resetPrev, curr)).toEqual({ rxRateBps: null, txRateBps: null });
  });
});
