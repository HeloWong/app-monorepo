import { isWasmRuntimeError } from './privacyChainWorkerClient';

describe('isWasmRuntimeError', () => {
  it('recognizes a wasm trap and ignores ordinary errors', () => {
    const RuntimeError = globalThis.WebAssembly?.RuntimeError;
    if (typeof RuntimeError !== 'function') {
      expect(isWasmRuntimeError(new Error('unreachable'))).toBe(false);
      return;
    }
    expect(isWasmRuntimeError(new RuntimeError('unreachable'))).toBe(true);
    expect(isWasmRuntimeError(new Error('unreachable'))).toBe(false);
  });

  it('does not throw when RuntimeError is missing', () => {
    const wasm = globalThis.WebAssembly;
    const previous = wasm?.RuntimeError;
    if (wasm) {
      Object.defineProperty(wasm, 'RuntimeError', {
        configurable: true,
        value: undefined,
      });
    }
    try {
      expect(isWasmRuntimeError(new Error('boom'))).toBe(false);
    } finally {
      if (wasm) {
        Object.defineProperty(wasm, 'RuntimeError', {
          configurable: true,
          value: previous,
        });
      }
    }
  });
});
