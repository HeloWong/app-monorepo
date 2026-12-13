import platformEnv from '../platformEnv';

import { isDemoMockEnabled, isMockHardwareEnabled } from './demoMockConfig';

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
});
