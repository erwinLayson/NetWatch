import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');

function spkiBase64(key) {
  return key
    .export({ type: 'spki', format: 'pem' })
    .toString()
    .replace(/-----[^-]+-----/g, '')
    .replace(/\s/g, '');
}

function replaceQuotedConstant(file, expression, value) {
  const contents = fs.readFileSync(file, 'utf8');
  const pattern = new RegExp(`(${expression} = )(['"])[^'"]*\\2`);
  if (!pattern.test(contents)) {
    throw new Error(`Could not locate ${expression} in ${file}`);
  }
  fs.writeFileSync(file, contents.replace(pattern, `$1$2${value}$2`), 'utf8');
}

const privateKeyPath = path.resolve(
  process.env.NETWATCH_UPDATE_PRIVATE_KEY ??
    path.join(os.homedir(), '.netwatch', 'netwatch-update-private.pem')
);
if (!path.isAbsolute(privateKeyPath) || privateKeyPath.startsWith(repoRoot + path.sep)) {
  throw new Error('Private update signing keys must be stored outside the repository.');
}
if (fs.existsSync(privateKeyPath) && process.env.NETWATCH_UPDATE_KEY_FORCE !== 'true') {
  throw new Error(`Refusing to overwrite ${privateKeyPath}; set NETWATCH_UPDATE_KEY_FORCE=true to rotate.`);
}

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicExponent: 0x10001,
});
fs.mkdirSync(path.dirname(privateKeyPath), { recursive: true });
fs.writeFileSync(privateKeyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
  mode: 0o600,
});

const publicBase64 = spkiBase64(publicKey);
replaceQuotedConstant(
  path.join(repoRoot, 'packages', 'shared', 'src', 'constants', 'update.constants.ts'),
  'ANDROID_UPDATE_PUBLIC_KEY_SPKI_BASE64',
  publicBase64
);
replaceQuotedConstant(
  path.join(
    repoRoot,
    'apps',
    'client',
    'src-tauri',
    'plugins',
    'netwatch-mobile',
    'android',
    'src',
    'main',
    'java',
    'com',
    'netwatch',
    'mobile',
    'UpdateSigning.kt'
  ),
  'UPDATE_PUBLIC_KEY_SPKI_BASE64',
  publicBase64
);

const fingerprint = crypto
  .createHash('sha256')
  .update(publicKey.export({ type: 'spki', format: 'der' }))
  .digest('hex')
  .toUpperCase()
  .replace(/(.{2})/g, '$1:')
  .replace(/:$/, '');

console.log(`Private key: ${privateKeyPath} (mode 0600, never commit this file)`);
console.log('Embedded public key updated in shared constants and Android plugin.');
console.log(`Public key SHA-256 fingerprint: ${fingerprint}`);
console.log('Rebuild the shared package and the APK after rotating keys.');
