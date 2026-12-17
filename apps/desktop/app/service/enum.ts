export enum EWindowHelloEventType {
  CheckAvailabilityAsync = 'checkAvailabilityAsync',
  RequestVerificationAsync = 'requestVerificationAsync',
  CancelVerification = 'cancelVerification',
  VerificationProgress = 'verificationProgress',
  GetYmveinDeviceInfo = 'getYmveinDeviceInfo',
}

export enum ECheckBiometricAuthChangedEventType {
  CheckBiometricAuthChanged = 'checkBiometricAuthChanged',
}
