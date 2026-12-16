import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');

function detectJavaMajor(javaExecutable) {
  const res = spawnSync(javaExecutable, ['-version'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error) return null;
  const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  const match = combined.match(/version\s+"(\d+)/);
  return match ? Number(match[1]) : null;
}

function findSupportedWindowsJdk() {
  const candidates = [
    'C:\\Program Files\\Android\\openjdk\\jdk-21.0.8',
    'C:\\Program Files\\Android\\Android Studio\\jbr',
  ];

  const androidRoot = 'C:\\Program Files\\Android\\openjdk';
  if (fs.existsSync(androidRoot)) {
    for (const entry of fs.readdirSync(androidRoot, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        candidates.push(path.join(androidRoot, entry.name));
      }
    }
  }

  for (const dir of candidates) {
    const javaBin = path.join(dir, 'bin', 'java.exe');
    if (fs.existsSync(javaBin)) {
      const major = detectJavaMajor(javaBin);
      if (major !== null && major >= 17 && major <= 26) {
        return dir;
      }
    }
  }
  return null;
}

const env = { ...process.env };
const isWindows = process.platform === 'win32';
const pathSep = isWindows ? ';' : ':';

if (isWindows) {
  const currentJava = env.JAVA_HOME
    ? path.join(env.JAVA_HOME, 'bin', 'java.exe')
    : 'java';
  const currentMajor = detectJavaMajor(currentJava);
  if (currentMajor === null || currentMajor > 26 || currentMajor < 17) {
    const fallbackJdk = findSupportedWindowsJdk();
    if (fallbackJdk) {
      env.JAVA_HOME = fallbackJdk;
      const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
      env[pathKey] = `${path.join(fallbackJdk, 'bin')}${pathSep}${env[pathKey] ?? ''}`;
      env.PATH = env[pathKey];
    }
  }

  if (!env.ANDROID_HOME && env.LOCALAPPDATA) {
    const localSdk = path.join(env.LOCALAPPDATA, 'Android', 'Sdk');
    if (fs.existsSync(localSdk)) {
      env.ANDROID_HOME = localSdk;
      env.ANDROID_SDK_ROOT = localSdk;
    }
  }

  if (!env.NDK_HOME && env.ANDROID_HOME) {
    const ndkRoot = path.join(env.ANDROID_HOME, 'ndk');
    if (fs.existsSync(ndkRoot)) {
      const preferredNdk = path.join(ndkRoot, '27.2.12479018');
      if (fs.existsSync(preferredNdk)) {
        env.NDK_HOME = preferredNdk;
      } else {
        const dirs = fs
          .readdirSync(ndkRoot, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => path.join(ndkRoot, d.name))
          .sort();
        if (dirs.length > 0) {
          env.NDK_HOME = dirs[dirs.length - 1];
        }
      }
    }
  }
}

for (const key of ['JAVA_TOOL_OPTIONS', 'GRADLE_OPTS']) {
  const current = env[key] ?? '';
  if (!current.includes('java.net.preferIPv4Stack')) {
    env[key] = `${current} -Djava.net.preferIPv4Stack=true`.trim();
  }
}

const tauriCliPath = path.join(
  clientRoot,
  'node_modules',
  '@tauri-apps',
  'cli',
  'tauri.js',
);

const args = process.argv.slice(2).filter((arg) => arg !== '--');
const result = spawnSync(process.execPath, [tauriCliPath, ...args], {
  cwd: clientRoot,
  env,
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
