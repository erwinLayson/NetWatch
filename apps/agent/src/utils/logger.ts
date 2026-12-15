import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');
const defaultLogPath = path.join(repoRoot, 'logs', 'agent.log');
const MAX_LOG_BYTES = 5 * 1024 * 1024;

function appendToLogFile(line: string) {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;

  const logPath = process.env.NETWATCH_AGENT_LOG_FILE || defaultLogPath;
  try {
    const dir = path.dirname(logPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(logPath) && fs.statSync(logPath).size >= MAX_LOG_BYTES) {
      const rotated = `${logPath}.1`;
      if (fs.existsSync(rotated)) fs.unlinkSync(rotated);
      fs.renameSync(logPath, rotated);
    }
    fs.appendFileSync(logPath, `${line}\n`, 'utf8');
  } catch {
    // Ignore file logging failure so stdout logging continues uninterrupted
  }
}

function writeLog(level: 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {}),
  });

  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);

  appendToLogFile(line);
}

export const agentLogger = {
  info(message: string, meta?: Record<string, unknown>) {
    writeLog('info', message, meta);
  },
  warn(message: string, meta?: Record<string, unknown>) {
    writeLog('warn', message, meta);
  },
  error(message: string, meta?: Record<string, unknown>) {
    writeLog('error', message, meta);
  },
};
