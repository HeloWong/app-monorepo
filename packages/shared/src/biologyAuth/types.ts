import type {
  AuthenticationType,
  LocalAuthenticationResult,
} from 'expo-local-authentication';

export type IYmveinDeviceInfo = {
  available?: boolean;
  // An identify session currently owns the USB handle.
  busy?: boolean;
  permissionPending?: boolean;
  deviceId?: string;
  userCount?: number;
  cameraReady?: boolean;
  modelsReady?: boolean;
  error?: string;
};

export interface IBiologyAuth {
  isSupportBiologyAuth: () => Promise<boolean>;
  biologyAuthenticate: (
    promptMessage?: string,
  ) => Promise<LocalAuthenticationResult>;
  getBiologyAuthType: () => Promise<AuthenticationType[]>;
  cancelBiologyAuthenticate?: () => Promise<void> | void;
  // YMVEIN palm-vein accessory status (Windows desktop / Android only).
  getYmveinDeviceInfo?: () => Promise<IYmveinDeviceInfo | undefined>;
}
