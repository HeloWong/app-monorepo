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

export const YMVEIN_PALM_PRO_DISPLAY_NAME = 'YMVEIN Palm Pro';
export const YMVEIN_PALM_PRO_MODEL = 'GK1211';

// DEMO_ONLY: the mock OneKey Pro is presented as the YMVEIN palm-vein
// accessory whenever the mock hardware and the palm-vein auth are both on.
export function isYmveinPalmDemoEnabled(): boolean {
  return isMockHardwareEnabled() && process.env.ONEKEY_YMVEIN_AUTH === 'true';
}

export function isPrivateLanHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return true;
    }
    const parts = host.split('.');
    if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) {
      return false;
    }
    const octets = parts.map((part) => Number(part));
    if (octets.some((octet) => octet < 0 || octet > 255)) {
      return false;
    }
    const [a, b] = octets;
    return (
      a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    );
  } catch {
    return false;
  }
}

export function getDemoMockServerUrl(): string {
  const raw = process.env.ONEKEY_MOCK_SERVER_URL || 'http://127.0.0.1:18080';
  return trimTrailingSlash(raw);
}

export function isAllowedDemoMockHttpEndpoint(endpoint: string): boolean {
  if (!isDemoMockEnabled() || !isPrivateLanHttpUrl(endpoint)) {
    return false;
  }
  const base = getDemoMockServerUrl();
  return endpoint === base || endpoint.startsWith(`${base}/`);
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
