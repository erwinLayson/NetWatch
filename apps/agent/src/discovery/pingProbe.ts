import { execFile } from 'node:child_process';
import net from 'node:net';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface PingResult {
  reachable: boolean;
  latencyMs: number | null;
}

export function parseWindowsPingResult(stdout: string): PingResult {
  const ttlMatch = stdout.match(/TTL=\d+/i);
  if (!ttlMatch) {
    return { reachable: false, latencyMs: null };
  }

  const timeMatch = stdout.match(/time[=<]\s*(\d+(?:\.\d+)?)\s*ms/i);
  const latencyMs = timeMatch ? Number(timeMatch[1]) : 1;
  return { reachable: true, latencyMs };
}

export async function pingHost(ip: string, timeoutMs = 800): Promise<PingResult> {
  try {
    const isWindows = process.platform === 'win32';
    const args = isWindows
      ? ['-n', '1', '-w', String(timeoutMs), ip]
      : ['-c', '1', '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), ip];

    const { stdout } = await execFileAsync('ping', args, { timeout: timeoutMs + 1000 });
    return parseWindowsPingResult(stdout);
  } catch {
    return { reachable: false, latencyMs: null };
  }
}

export function tcpProbePort(ip: string, port: number, timeoutMs = 500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
    socket.connect(port, ip);
  });
}

export async function tcpProbeAnyPort(
  ip: string,
  ports: number[] = [80, 443, 445, 22],
  timeoutMs = 450
): Promise<boolean> {
  for (const port of ports) {
    if (await tcpProbePort(ip, port, timeoutMs)) {
      return true;
    }
  }
  return false;
}
