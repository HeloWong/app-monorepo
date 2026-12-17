import {
  AuthenticationType,
  authenticateAsync,
  hasHardwareAsync,
  isEnrolledAsync,
  supportedAuthenticationTypesAsync,
} from 'expo-local-authentication';
import { NativeModules } from 'react-native';

import { BIOLOGY_AUTH_CANCEL_ERROR } from '@onekeyhq/shared/types/password';

import { ETranslations } from '../locale';
import { appLocale } from '../locale/appLocale';
import platformEnv from '../platformEnv';
import { memoizee } from '../utils/cacheUtils';

import type { IBiologyAuth, IYmveinDeviceInfo } from './types';
import type {
  LocalAuthenticationError,
  LocalAuthenticationResult,
} from 'expo-local-authentication';

type IOneKeyYmveinCheckRes = IYmveinDeviceInfo;

type IOneKeyYmveinIdentifyRes = {
  success?: boolean;
  cancelled?: boolean;
  deviceId?: string;
  userId?: string;
  score?: number;
  error?: string;
};

type IOneKeyYmveinNativeModule = {
  checkAvailability: () => Promise<IOneKeyYmveinCheckRes>;
  identify: (
    promptMessage: string,
    timeoutMs: number,
    expectedUserId: string | null,
  ) => Promise<IOneKeyYmveinIdentifyRes>;
  cancelIdentify: () => void;
};

function getYmveinNativeModule(): IOneKeyYmveinNativeModule | null {
  if (
    !platformEnv.isNativeAndroid ||
    process.env.ONEKEY_YMVEIN_AUTH === 'false'
  ) {
    return null;
  }
  const mod = (
    NativeModules as { OneKeyYmveinAuth?: IOneKeyYmveinNativeModule }
  ).OneKeyYmveinAuth;
  return mod && typeof mod.identify === 'function' ? mod : null;
}

const isSupportBiologyAuthFn = async () => {
  const ymveinMod = getYmveinNativeModule();
  if (ymveinMod) {
    try {
      const res = await ymveinMod.checkAvailability();
      return Boolean(res?.available);
    } catch {
      return false;
    }
  }
  const supported = await hasHardwareAsync();
  const isEnrolled = await isEnrolledAsync();
  return supported && isEnrolled;
};

const isSupportBiologyAuth = memoizee(isSupportBiologyAuthFn, {
  promise: true,
  // Android USB OTG palm-vein peripherals can be hot-plugged at runtime.
  maxAge: platformEnv.isNativeAndroid ? 1500 : undefined,
});

const getBiologyAuthTypeFn: () => Promise<AuthenticationType[]> = async () => {
  if (getYmveinNativeModule()) {
    return [AuthenticationType.FINGERPRINT];
  }
  return supportedAuthenticationTypesAsync();
};

const getBiologyAuthType = memoizee(getBiologyAuthTypeFn, { promise: true });

export const biologyAuthenticate = async (
  promptMessage?: string,
): Promise<LocalAuthenticationResult> => {
  const ymveinMod = getYmveinNativeModule();
  if (ymveinMod) {
    try {
      const message =
        promptMessage ||
        appLocale.intl.formatMessage({
          id: ETranslations.global_unlock,
        });
      const expectedUserId =
        process.env.ONEKEY_YMVEIN_EXPECTED_USER_ID?.trim() || null;
      const res = await ymveinMod.identify(message, 20_000, expectedUserId);
      if (res?.success) {
        return { success: true };
      }
      if (res?.cancelled) {
        return {
          success: false,
          error: BIOLOGY_AUTH_CANCEL_ERROR as LocalAuthenticationError,
        };
      }
      return {
        success: false,
        error: (res?.error ||
          'biologyAuthenticate failed') as LocalAuthenticationError,
      };
    } catch (error) {
      return {
        success: false,
        error: (error instanceof Error
          ? error.message
          : 'biologyAuthenticate failed') as LocalAuthenticationError,
      };
    }
  }

  if (!(await isSupportBiologyAuth())) {
    return {
      success: false,
      error: 'no supported' as LocalAuthenticationError,
    } as LocalAuthenticationResult;
  }

  return authenticateAsync({
    promptMessage:
      promptMessage ||
      appLocale.intl.formatMessage({
        id: ETranslations.touch_id_unlock_desc,
      }),
    cancelLabel: appLocale.intl.formatMessage({
      id: ETranslations.global_cancel,
    }),
    requireConfirmation: false,
  });
};

export const cancelBiologyAuthenticate = () => {
  const ymveinMod = getYmveinNativeModule();
  ymveinMod?.cancelIdentify();
};

export const getYmveinDeviceInfo = async (): Promise<
  IYmveinDeviceInfo | undefined
> => {
  const ymveinMod = getYmveinNativeModule();
  if (!ymveinMod) return undefined;
  try {
    return await ymveinMod.checkAvailability();
  } catch (error) {
    return {
      available: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

const biologyAuth: IBiologyAuth = {
  isSupportBiologyAuth,
  biologyAuthenticate,
  getBiologyAuthType,
  cancelBiologyAuthenticate,
  getYmveinDeviceInfo,
};
export default biologyAuth;
