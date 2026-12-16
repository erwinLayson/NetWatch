import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  ANDROID_APPLICATION_ID,
  ANDROID_UPDATE_PLATFORM,
  buildReleaseSignaturePayload,
  parseUnsignedAndroidAppRelease,
  parseAndroidAppRelease,
} from "../packages/shared/dist/index.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (key === "mandatory" || key === "dry-run") {
      options[key] = true;
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    options[key] = value;
    i += 1;
  }
  return options;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function spkiBase64(privateKey) {
  const pem = crypto
    .createPublicKey(privateKey)
    .export({ type: "spki", format: "pem" })
    .toString();
  return pem.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const apkPath = options.apk ? path.resolve(options.apk) : null;
  const versionCode = Number(options["version-code"]);
  const versionName = options["version-name"];
  const minSupported = Number(options["min-supported"]);
  const notesPath = options["release-notes-file"];
  const releaseNotes = notesPath
    ? fs.readFileSync(path.resolve(notesPath), "utf8")
    : (options["release-notes"] ?? "");
  const baseUrl = (
    options["base-url"] ??
    process.env.UPDATE_DOWNLOAD_BASE_URL ??
    ""
  ).replace(/\/+$/, "");
  const releasesDir = path.resolve(
    options["releases-dir"] ??
      process.env.UPDATE_RELEASES_DIR ??
      path.join(repoRoot, "releases"),
  );
  const privateKeyPath = path.resolve(
    process.env.NETWATCH_UPDATE_PRIVATE_KEY ??
      path.join(os.homedir(), ".netwatch", "netwatch-update-private.pem"),
  );
  const allowInsecure = process.env.UPDATE_ALLOW_INSECURE_URLS === "true";

  if (
    !apkPath ||
    !fs.existsSync(apkPath) ||
    !apkPath.toLowerCase().endsWith(".apk")
  ) {
    throw new Error("Provide an existing --apk <signed-apk-path>.");
  }
  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    throw new Error("--version-code must be a positive integer.");
  }
  if (!versionName) throw new Error("--version-name is required.");
  if (!Number.isSafeInteger(minSupported) || minSupported < 1) {
    throw new Error("--min-supported must be a positive integer.");
  }
  if (
    !/^https:\/\//i.test(baseUrl) &&
    !(allowInsecure && /^http:\/\//i.test(baseUrl))
  ) {
    throw new Error(
      "--base-url must be an HTTPS URL (or http only with UPDATE_ALLOW_INSECURE_URLS=true).",
    );
  }
  if (
    !path.isAbsolute(privateKeyPath) ||
    privateKeyPath.startsWith(repoRoot + path.sep)
  ) {
    throw new Error(
      "The private update signing key must live outside the repository.",
    );
  }
  if (!fs.existsSync(privateKeyPath)) {
    throw new Error(
      `Private update signing key not found at ${privateKeyPath}. Run pnpm updates:keys:generate first.`,
    );
  }

  const tauriConfig = readJson(
    path.join(repoRoot, "apps", "client", "src-tauri", "tauri.conf.json"),
  );
  const androidConfig = readJson(
    path.join(
      repoRoot,
      "apps",
      "client",
      "src-tauri",
      "tauri.android.conf.json",
    ),
  );
  if (tauriConfig.version !== versionName) {
    throw new Error(
      `--version-name must match tauri.conf.json version (${tauriConfig.version}).`,
    );
  }
  const configuredCode = androidConfig.bundle?.android?.versionCode;
  if (configuredCode !== undefined && configuredCode !== versionCode) {
    throw new Error(
      `--version-code must match tauri.android.conf.json versionCode (${configuredCode}).`,
    );
  }

  const privateKey = crypto.createPrivateKey(
    fs.readFileSync(privateKeyPath, "utf8"),
  );
  const sharedConstants = fs.readFileSync(
    path.join(
      repoRoot,
      "packages",
      "shared",
      "src",
      "constants",
      "update.constants.ts",
    ),
    "utf8",
  );
  const configuredPublicKey = sharedConstants.match(
    /ANDROID_UPDATE_PUBLIC_KEY_SPKI_BASE64 = '([^']*)'/,
  )?.[1];
  if (!configuredPublicKey || configuredPublicKey !== spkiBase64(privateKey)) {
    throw new Error(
      "Embedded public key does not match the private key. Run pnpm updates:keys:generate.",
    );
  }

  const androidRoot = path.join(releasesDir, "android");
  const existingCodes = fs.existsSync(androidRoot)
    ? fs
        .readdirSync(androidRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
        .map((entry) => Number.parseInt(entry.name, 10))
        .sort((a, b) => b - a)
    : [];
  if (existingCodes.length > 0 && versionCode <= existingCodes[0]) {
    throw new Error(
      `versionCode must be monotonically increasing (latest is ${existingCodes[0]}).`,
    );
  }
  if (minSupported > versionCode) {
    throw new Error("--min-supported cannot exceed --version-code.");
  }

  const apkBytes = fs.readFileSync(apkPath);
  const apkSha256 = crypto.createHash("sha256").update(apkBytes).digest("hex");
  const apkFileName = "app-release.apk";
  const unsignedRelease = {
    versionName,
    versionCode,
    minSupportedVersionCode: minSupported,
    platform: ANDROID_UPDATE_PLATFORM,
    applicationId: ANDROID_APPLICATION_ID,
    mandatory: options.mandatory === true,
    releaseNotes,
    apkUrl: `${baseUrl}/${versionCode}`,
    apkSha256,
    publishedAt: new Date().toISOString(),
  };

  const parsed = parseUnsignedAndroidAppRelease(unsignedRelease, {
    allowInsecureUrls: allowInsecure,
  });
  if (!parsed.success) {
    throw new Error(
      `Generated release metadata is invalid: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`,
    );
  }

  const signature = crypto
    .sign(
      "sha256",
      Buffer.from(buildReleaseSignaturePayload(parsed.data), "utf8"),
      privateKey,
    )
    .toString("base64");
  const release = { ...parsed.data, signature };
  const finalCheck = parseAndroidAppRelease(release, {
    allowInsecureUrls: allowInsecure,
  });
  if (!finalCheck.success) {
    throw new Error("Signed release metadata failed final validation.");
  }

  const releaseDir = path.join(androidRoot, String(versionCode));
  console.log(
    `Publishing Android release ${versionName} (versionCode ${versionCode})`,
  );
  console.log(`APK SHA-256: ${apkSha256}`);
  console.log(`APK URL: ${release.apkUrl}`);
  if (options["dry-run"]) {
    console.log("Dry run: no files written.");
    return;
  }

  fs.mkdirSync(releaseDir, { recursive: true });
  fs.copyFileSync(apkPath, path.join(releaseDir, apkFileName));
  fs.writeFileSync(
    path.join(releaseDir, "release.json"),
    `${JSON.stringify(release, null, 2)}\n`,
    "utf8",
  );
  console.log(`Wrote ${path.join(releaseDir, "release.json")}`);
}

try {
  main();
} catch (error) {
  console.error(
    `[publish-android-release] ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
