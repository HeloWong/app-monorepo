export function shouldThrowForInvalidAccountAddress({
  address,
  allowEmptyAddress,
  isValid,
  demoMock,
}: {
  address: string;
  allowEmptyAddress: boolean | undefined;
  isValid: boolean;
  demoMock: boolean;
}): boolean {
  // Demo hardware accounts can carry a chain address the local validator
  // rejects. Throwing here retries forever and leaves the home list blank.
  if (demoMock) {
    return false;
  }
  return (!address && !allowEmptyAddress) || !isValid;
}
