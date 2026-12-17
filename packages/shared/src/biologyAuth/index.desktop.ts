import { AuthenticationType } from 'expo-local-authentication';

import platformEnv from '@onekeyhq/shared/src/platformEnv';
import { BIOLOGY_AUTH_CANCEL_ERROR } from '@onekeyhq/shared/types/password';

import { ETranslations } from '../locale';
import {
  getDefaultLocale,
  getLocaleMessages,
} from '../locale/getDefaultLocale';
import { defaultLogger } from '../logger/logger';
import { memoizee } from '../utils/cacheUtils';

import type { IBiologyAuth, IYmveinDeviceInfo } from './types';
import type {
  LocalAuthenticationError,
  LocalAuthenticationResult,
} from 'expo-local-authentication';

const isSupportBiologyAuthFn = () =>
  platformEnv.isE2E
    ? Promise.resolve(false)
    : globalThis?.desktopApiProxy?.security?.canPromptTouchID();

export const isSupportBiologyAuth = memoizee(isSupportBiologyAuthFn, {
  promise: true,
  // USB palm-vein peripherals on Windows can be hot-plugged at runtime.
  maxAge: platformEnv.isDesktopWin ? 1500 : undefined,
});

const getBiologyAuthTypeFn: () => Promise<AuthenticationType[]> = () =>
  Promise.resolve([AuthenticationType.FINGERPRINT]);

export const getBiologyAuthType = memoizee(getBiologyAuthTypeFn, {
  promise: true,
});

export const biologyAuthenticate: (
  promptMessage?: string,
) => Promise<LocalAuthenticationResult> = async (promptMessage?: string) => {
  const supported = await isSupportBiologyAuth();
  if (!supported) {
    return {
      success: false,
      error:
        'biologyAuthenticate no supported' as unknown as LocalAuthenticationError,
    } as LocalAuthenticationResult;
  }

  try {
    // The prompt text for Electron's touch id uses the system default language,
    //  so it needs the corresponding text in the system default language.
    const locale = getDefaultLocale();
    const messages = await getLocaleMessages(locale);
    const result = await globalThis?.desktopApiProxy?.security?.promptTouchID(
      promptMessage || messages[ETranslations.global_unlock],
    );
    if (result.success) {
      return {
        success: true,
      } as LocalAuthenticationResult;
    }
    if (result.isSupport) {
      if (platformEnv.isDesktopMac) {
        // Electron rejects with the OS-language LAError description only, so
        // a dismissal can't be told apart from a rare system failure. The
        // system sheet handles failed matches and the password fallback
        // itself, so treat both as a dismissal and keep the description in
        // the logs.
        defaultLogger.setting.page.biologyAuthDebug('touchId:rejected', {
          reason: result.error,
        });
        return {
          success: false,
          error: BIOLOGY_AUTH_CANCEL_ERROR,
        };
      }
      return {
        success: false,
        error: (result.error ||
          'biologyAuthenticate failed') as unknown as LocalAuthenticationError,
        warning: result.error,
      };
    }
    return {
      success: false,
      error: 'not_available',
    };
  } catch (e: unknown) {
    const authError = e as { message: string };
    return {
      success: false,
      error: (authError?.message ||
        'biologyAuthenticate failed') as unknown as LocalAuthenticationError,
    };
  }
};

export const cancelBiologyAuthenticate = async () => {
  await (
    globalThis?.desktopApiProxy?.security as
      | { cancelTouchID?: () => Promise<void> }
      | undefined
  )?.cancelTouchID?.();
};

export const getYmveinDeviceInfo = async (): Promise<
  IYmveinDeviceInfo | undefined
> => {
  if (!platformEnv.isDesktopWin) return undefined;
  return (
    globalThis?.desktopApiProxy?.security as
      | { getYmveinDeviceInfo?: () => Promise<IYmveinDeviceInfo> }
      | undefined
  )?.getYmveinDeviceInfo?.();
};

const biologyAuth: IBiologyAuth = {
  isSupportBiologyAuth,
  biologyAuthenticate,
  getBiologyAuthType,
  cancelBiologyAuthenticate,
  getYmveinDeviceInfo,
};
export default biologyAuth;
