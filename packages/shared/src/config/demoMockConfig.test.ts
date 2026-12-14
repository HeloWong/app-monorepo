import platformEnv from '../platformEnv';

import {
  isAllowedDemoMockHttpEndpoint,
  isDemoMockEnabled,
  isMockHardwareEnabled,
  isPrivateLanHttpUrl,
} from './demoMockConfig';

describe('demoMockConfig standalone demo APK', () => {
  const originalEnv = { ...process.env };
  const originalIsDev = platformEnv.isDev;

  afterEach(() => {
    process.env = { ...originalEnv };
    Object.defineProperty(platformEnv, 'isDev', {
      value: originalIsDev,
      configurable: true,
    });
  });

  test('production store build ignores ONEKEY_DEMO_MOCK without standalone flag', () => {
    Object.defineProperty(platformEnv, 'isDev', {
      value: false,
      configurable: true,
    });
    process.env.ONEKEY_DEMO_MOCK = 'true';
    delete process.env.ONEKEY_DEMO_STANDALONE;

    expect(isDemoMockEnabled()).toBe(false);
    expect(isMockHardwareEnabled()).toBe(false);
  });

  test('standalone demo APK enables mock and hardware in production', () => {
    Object.defineProperty(platformEnv, 'isDev', {
      value: false,
      configurable: true,
    });
    process.env.ONEKEY_DEMO_MOCK = 'true';
    process.env.ONEKEY_DEMO_STANDALONE = 'true';
    process.env.ONEKEY_MOCK_HARDWARE = 'true';

    expect(isDemoMockEnabled()).toBe(true);
    expect(isMockHardwareEnabled()).toBe(true);
  });

  test('standalone flag alone does not enable demo without ONEKEY_DEMO_MOCK', () => {
    Object.defineProperty(platformEnv, 'isDev', {
      value: false,
      configurable: true,
    });
    process.env.ONEKEY_DEMO_STANDALONE = 'true';
    delete process.env.ONEKEY_DEMO_MOCK;

    expect(isDemoMockEnabled()).toBe(false);
  });

  test('isPrivateLanHttpUrl accepts loopback and RFC1918 IPv4 http URLs only', () => {
    expect(isPrivateLanHttpUrl('http://192.168.1.188:18088')).toBe(true);
    expect(isPrivateLanHttpUrl('http://10.0.0.5:18088')).toBe(true);
    expect(isPrivateLanHttpUrl('http://172.16.0.1:8080')).toBe(true);
    expect(isPrivateLanHttpUrl('http://127.0.0.1:18080')).toBe(true);
    expect(isPrivateLanHttpUrl('http://localhost:18080')).toBe(true);

    expect(isPrivateLanHttpUrl('http://example.com')).toBe(false);
    expect(isPrivateLanHttpUrl('http://8.8.8.8:18088')).toBe(false);
    expect(isPrivateLanHttpUrl('http://192.168.1.999:18088')).toBe(false);
    expect(isPrivateLanHttpUrl('http://172.32.0.1:18088')).toBe(false);
    expect(isPrivateLanHttpUrl('https://192.168.1.188:18088')).toBe(false);
  });

  test('isAllowedDemoMockHttpEndpoint allows only configured private LAN endpoint in demo mode', () => {
    Object.defineProperty(platformEnv, 'isDev', {
      value: false,
      configurable: true,
    });
    process.env.ONEKEY_DEMO_MOCK = 'true';
    process.env.ONEKEY_DEMO_STANDALONE = 'true';
    process.env.ONEKEY_MOCK_SERVER_URL = 'http://192.168.1.188:18088';

    expect(isAllowedDemoMockHttpEndpoint('http://192.168.1.188:18088')).toBe(
      true,
    );
    expect(
      isAllowedDemoMockHttpEndpoint(
        'http://192.168.1.188:18088/wallet/v1/health',
      ),
    ).toBe(true);
    expect(isAllowedDemoMockHttpEndpoint('http://192.168.1.188:18089')).toBe(
      false,
    );
    expect(isAllowedDemoMockHttpEndpoint('http://192.168.1.189:18088')).toBe(
      false,
    );

    delete process.env.ONEKEY_DEMO_STANDALONE;
    expect(isAllowedDemoMockHttpEndpoint('http://192.168.1.188:18088')).toBe(
      false,
    );
  });
});
