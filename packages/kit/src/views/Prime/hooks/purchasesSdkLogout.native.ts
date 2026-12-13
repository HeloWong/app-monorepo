import PurchasesReactNative from 'react-native-purchases';

import { isDemoMockEnabled } from '@onekeyhq/shared/src/config/demoMockConfig';

let logoutPurchasesSdkPromise: Promise<boolean> | undefined;

function isIgnorablePurchasesLogoutError(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes('anonymous') ||
    normalized.includes('not configured') ||
    normalized.includes('no singleton') ||
    normalized.includes('configure purchases') ||
    normalized.includes('is not a function')
  );
}

// Reset the RevenueCat SDK to a fresh anonymous user so the next OneKey ID
// login on this device does not alias / transfer the previous user's Apple
// Store entitlement. Only call this on explicit OneKey ID logout, never in
// hot paths like Dashboard re-renders (would churn anonymous customers).
async function logoutPurchasesSdkInternal(): Promise<boolean> {
  // Demo mode has no store account. Calling the native SDK here retries
  // forever and covers the onboarding screen with a LogBox.
  if (
    isDemoMockEnabled() ||
    typeof PurchasesReactNative.logOut !== 'function'
  ) {
    return true;
  }
  try {
    await PurchasesReactNative.logOut();
    return true;
  } catch (e) {
    // RevenueCat throws when the SDK is already anonymous or was never
    // configured. Those states have nothing to log out.
    const message = e instanceof Error ? e.message : String(e);
    if (isIgnorablePurchasesLogoutError(message)) {
      return true;
    }
    console.error('[Prime] PurchasesReactNative.logOut error:', message);
    return false;
  }
}

export function logoutPurchasesSdk(): Promise<boolean> {
  logoutPurchasesSdkPromise ??= logoutPurchasesSdkInternal().finally(() => {
    logoutPurchasesSdkPromise = undefined;
  });
  return logoutPurchasesSdkPromise;
}
