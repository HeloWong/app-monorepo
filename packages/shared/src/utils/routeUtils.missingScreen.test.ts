import { ERootRoutes, ETabRoutes } from '@onekeyhq/shared/src/routes';
import type { IScreenPathConfig } from '@onekeyhq/shared/src/utils/routeUtils';

jest.mock('@onekeyhq/shared/src/platformEnv', () => ({
  __esModule: true,
  default: {
    isDev: true,
    isExtension: false,
    isWeb: false,
  },
}));

// Import after the mock so the dev-only missing-screen path is exercised.
// eslint-disable-next-line import/first
import { buildAllowList } from './routeUtils';

describe('buildAllowList missing screens', () => {
  it('does not report developer screens when that tab is not mounted', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const screens: IScreenPathConfig = {
      [ERootRoutes.Main]: {
        path: '/',
        exact: false,
        screens: {
          [ETabRoutes.Home]: { path: 'home', exact: true },
        },
      },
    };

    buildAllowList(screens, true);

    const reportedDeveloperScreen = errorSpy.mock.calls.some((args) =>
      args.some((arg) => String(arg).includes('DevHomeStack2')),
    );
    expect(reportedDeveloperScreen).toBe(false);
    errorSpy.mockRestore();
  });
});
