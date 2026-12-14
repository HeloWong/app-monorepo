export enum EWindowHelloEventType {
  CheckAvailabilityAsync = 'checkAvailabilityAsync',
  RequestVerificationAsync = 'requestVerificationAsync',
  CancelVerification = 'cancelVerification',
  VerificationProgress = 'verificationProgress',
}

export enum ECheckBiometricAuthChangedEventType {
  CheckBiometricAuthChanged = 'checkBiometricAuthChanged',
}
