import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const gradleFile = path.join(
  repoRoot,
  'apps',
  'client',
  'src-tauri',
  'gen',
  'android',
  'app',
  'build.gradle.kts'
);

const START = '    // NETWATCH_SIGNING_START';
const END = '    // NETWATCH_SIGNING_END';

function fail(message) {
  throw new Error(message);
}

function main() {
  if (!fs.existsSync(gradleFile)) {
    fail(`Generated Android project not found at ${gradleFile}. Run pnpm mobile:android:init first.`);
  }
  const required = [
    'ANDROID_KEYSTORE_PATH',
    'ANDROID_KEYSTORE_PASSWORD',
    'ANDROID_KEY_ALIAS',
    'ANDROID_KEY_PASSWORD',
  ];
  for (const name of required) {
    if (!process.env[name]) fail(`Missing ${name}. Keep the keystore and passwords outside the repository.`);
  }
  const keystorePath = path.resolve(process.env.ANDROID_KEYSTORE_PATH);
  if (!path.isAbsolute(keystorePath) || keystorePath.startsWith(repoRoot + path.sep)) {
    fail('The Android release keystore must live outside the repository.');
  }
  if (!fs.existsSync(keystorePath)) fail(`Android release keystore not found at ${keystorePath}.`);

  let contents = fs.readFileSync(gradleFile, 'utf8');
  const signingBlock = `${START}\n    signingConfigs {\n        create("release") {\n            storeFile = file("${keystorePath.replace(/\\/g, '\\\\')}")\n            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")\n            keyAlias = System.getenv("ANDROID_KEY_ALIAS")\n            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")\n        }\n    }\n${END}`;

  if (contents.includes(START) && contents.includes(END)) {
    const begin = contents.indexOf(START);
    const finish = contents.indexOf(END) + END.length;
    contents = contents.slice(0, begin) + signingBlock + contents.slice(finish);
  } else {
    const androidBlock = /android\s*\{/;
    if (!androidBlock.test(contents)) fail('Could not locate the android { } block in build.gradle.kts.');
    contents = contents.replace(androidBlock, (match) => `${match}\n${signingBlock}`);
  }

  const releaseBlock = /getByName\("release"\)\s*\{/;
  if (!releaseBlock.test(contents)) fail('Could not locate the release build type in build.gradle.kts.');
  contents = contents.replace(releaseBlock, (match) =>
    contents.includes('signingConfig = signingConfigs.getByName("release")')
      ? match
      : `${match}\n            signingConfig = signingConfigs.getByName("release")`
  );

  fs.writeFileSync(gradleFile, contents, 'utf8');
  console.log(`Configured release signing in ${gradleFile} using keystore outside the repository.`);
  console.log('Re-run pnpm mobile:android:init if the generated Gradle project is recreated.');
}

try {
  main();
} catch (error) {
  console.error(`[android-signing] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
