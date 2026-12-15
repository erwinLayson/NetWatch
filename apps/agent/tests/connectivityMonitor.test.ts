import { describe, expect, it } from 'vitest';
import { parseMultiPingOutput } from '../src/monitoring/connectivityMonitor.js';

describe('Agent Connectivity Monitor', () => {
  it('parses Windows multi-packet ping output with partial loss', () => {
    const stdout = `
Pinging 1.1.1.1 with 32 bytes of data:
Reply from 1.1.1.1: bytes=32 time=14ms TTL=58
Reply from 1.1.1.1: bytes=32 time=16ms TTL=58
Request timed out.
Reply from 1.1.1.1: bytes=32 time=15ms TTL=58

Ping statistics for 1.1.1.1:
    Packets: Sent = 4, Received = 3, Lost = 1 (25% loss),
Approximate round trip times in milli-seconds:
    Minimum = 14ms, Maximum = 16ms, Average = 15ms
`;

    expect(parseMultiPingOutput(stdout)).toEqual({
      isReachable: true,
      latencyMs: 15,
      packetLossPercent: 25,
    });
  });

  it('parses 100% packet loss output as unreachable', () => {
    const stdout = `
Ping statistics for 8.8.8.8:
    Packets: Sent = 3, Received = 0, Lost = 3 (100% loss),
`;

    expect(parseMultiPingOutput(stdout)).toEqual({
      isReachable: false,
      latencyMs: null,
      packetLossPercent: 100,
    });
  });
});
