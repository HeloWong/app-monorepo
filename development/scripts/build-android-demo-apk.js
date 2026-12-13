#!/usr/bin/env node

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const MOBILE_DIR = path.join(REPO_ROOT, 'apps', 'mobile');
const ANDROID_DIR = path.join(MOBILE_DIR, 'android');
const APK_PATH = path.join(
  ANDROID_DIR,
  'app',
  'build',
  'outputs',
  'apk',
  'prod',
  'release',
  'app-prod-release.apk',
);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function resolveMockServerUrl() {
  const raw = process.env.ONEKEY_MOCK_SERVER_URL?.trim();
  if (!raw) {
    fail(
      'ONEKEY_MOCK_SERVER_URL is required. Example:\n' +
        '  ONEKEY_MOCK_SERVER_URL=https://demo.example.com yarn app:android:demo-apk',
    );
  }
  if (!raw.startsWith('https://')) {
    fail(
      'ONEKEY_MOCK_SERVER_URL must use https:// (release Android blocks cleartext HTTP).',
    );
  }
  return raw.replace(/\/+$/, '');
}

function cleanStaleBundleOutputs() {
  const pathsToRemove = [
    path.join(
      ANDROID_DIR,
      'app/build/generated/assets/createBundleProdReleaseJsAndAssets',
    ),
    path.join(
      ANDROID_DIR,
      'app/build/generated/assets/createBundleProdReleaseJsAndAssets_SentryCollectModules_so.onekey.app.wallet@1.0.0+1_1',
    ),
    path.join(ANDROID_DIR, 'app/build/generated/sourcemaps'),
    path.join(ANDROID_DIR, 'app/build/intermediates/assets'),
    path.join(ANDROID_DIR, 'app/build/intermediates/merged_assets'),
    path.join(ANDROID_DIR, 'app/src/main/assets/modules.json'),
  ];
  for (const target of pathsToRemove) {
    fs.rmSync(target, { force: true, recursive: true });
  }
}

function main() {
  const mockServerUrl = resolveMockServerUrl();

  cleanStaleBundleOutputs();

  // cspell:ignore gradlew
  const gradleCommand =
    process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
  const env = {
    ...process.env,
    ONEKEY_DEMO_MOCK: 'true',
    ONEKEY_MOCK_HARDWARE: 'true',
    ONEKEY_DEMO_STANDALONE: 'true',
    ONEKEY_MOCK_SERVER_URL: mockServerUrl,
    SENTRY_DISABLE_AUTO_UPLOAD: 'true',
    ENABLE_NATIVE_BACKGROUND_THREAD: 'true',
    UNION_BUILD: 'true',
    SPLIT_BUNDLE: '1',
    SPLIT_BUNDLE_SEGMENTS: 'true',
  };

  console.log(
    `Building standalone demo APK (mock server: ${mockServerUrl})...`,
  );

  const result = spawnSync(
    gradleCommand,
    [':app:assembleProdRelease', '--no-daemon', '-PmemoryMax=8192m'],
    {
      cwd: ANDROID_DIR,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    },
  );

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  if (!fs.existsSync(APK_PATH)) {
    fail(`Build finished but APK not found at ${APK_PATH}`);
  }

  console.log('');
  console.log('Standalone demo APK ready:');
  console.log(`  ${APK_PATH}`);
  console.log('');
  console.log('Install example:');
  console.log(`  adb install -r "${APK_PATH}"`);
}

main();
