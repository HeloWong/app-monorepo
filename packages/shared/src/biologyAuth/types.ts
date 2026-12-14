import type {
  AuthenticationType,
  LocalAuthenticationResult,
} from 'expo-local-authentication';

export interface IBiologyAuth {
  isSupportBiologyAuth: () => Promise<boolean>;
  biologyAuthenticate: (
    promptMessage?: string,
  ) => Promise<LocalAuthenticationResult>;
  getBiologyAuthType: () => Promise<AuthenticationType[]>;
  cancelBiologyAuthenticate?: () => Promise<void> | void;
}
