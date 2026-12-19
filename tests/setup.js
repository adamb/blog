// Vitest setup file
import { webcrypto } from 'node:crypto';
import { vi } from 'vitest';

// Keep Web Crypto available for admin auth tests, and stub getRandomValues
// only when the runtime does not already provide it.
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', {
    value: webcrypto,
    configurable: true,
    writable: true,
  });
}

if (!globalThis.crypto.getRandomValues) {
  globalThis.crypto.getRandomValues = vi.fn((arr) => {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  });
}
