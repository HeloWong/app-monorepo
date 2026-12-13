import platformEnv from '../platformEnv';

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function isDemoStandaloneBuild(): boolean {
  return (
    process.env.ONEKEY_DEMO_STANDALONE === 'true' &&
    process.env.ONEKEY_DEMO_MOCK === 'true'
  );
}

function isDemoEnvAllowed(): boolean {
  return Boolean(platformEnv.isDev || isDemoStandaloneBuild());
}

export function isDemoMockEnabled(): boolean {
  return process.env.ONEKEY_DEMO_MOCK === 'true' && isDemoEnvAllowed();
}

export function isMockHardwareEnabled(): boolean {
  if (!isDemoEnvAllowed()) {
    return false;
  }
  if (process.env.ONEKEY_MOCK_HARDWARE === 'true') {
    return true;
  }
  if (process.env.ONEKEY_MOCK_HARDWARE === 'false') {
    return false;
  }
  return isDemoMockEnabled();
}

export function getDemoMockServerUrl(): string {
  const raw = process.env.ONEKEY_MOCK_SERVER_URL || 'http://127.0.0.1:18080';
  return trimTrailingSlash(raw);
}

export function getDemoMockWsUrl(): string {
  const serverUrl = getDemoMockServerUrl();
  if (serverUrl.startsWith('https://')) {
    return serverUrl.replace(/^https:\/\//, 'wss://');
  }
  if (serverUrl.startsWith('http://')) {
    return serverUrl.replace(/^http:\/\//, 'ws://');
  }
  return serverUrl;
}
