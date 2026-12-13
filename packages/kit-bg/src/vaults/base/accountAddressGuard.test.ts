import { shouldThrowForInvalidAccountAddress } from './accountAddressGuard';

describe('shouldThrowForInvalidAccountAddress', () => {
  it('rejects an empty address outside demo mode', () => {
    expect(
      shouldThrowForInvalidAccountAddress({
        address: '',
        allowEmptyAddress: false,
        isValid: false,
        demoMock: false,
      }),
    ).toBe(true);
  });

  it('keeps a valid address', () => {
    expect(
      shouldThrowForInvalidAccountAddress({
        address: '0xabc',
        allowEmptyAddress: false,
        isValid: true,
        demoMock: false,
      }),
    ).toBe(false);
  });

  it('does not reject demo accounts the local validator dislikes', () => {
    expect(
      shouldThrowForInvalidAccountAddress({
        address: '',
        allowEmptyAddress: false,
        isValid: false,
        demoMock: true,
      }),
    ).toBe(false);
  });
});
