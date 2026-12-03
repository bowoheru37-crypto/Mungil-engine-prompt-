/**
 * Session-scoped generation seeds.
 * Default builds vary between runs; an explicit seed remains the replay key.
 * The monotonic counter prevents duplicates within this module lifetime until wrap.
 */
let sessionCounter = 0;

function createSessionSalt(): number {
  const word = new Uint32Array(1);
  try {
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(word);
      if (word[0] !== 0) return word[0] >>> 0;
    }
  } catch {
    // Non-cryptographic fallback for insecure or older browser contexts.
  }
  const time = Date.now() >>> 0;
  const entropy = Math.floor(Math.random() * 0x1_0000_0000) >>> 0;
  return (time ^ entropy ^ 0x9e3779b9) >>> 0 || 0x6d2b79f5;
}

const sessionSalt = createSessionSalt();

/** Returns a non-zero uint32 seed unique within this session/module lifetime. */
export function createSessionSeed(): number {
  // Every operation below is a permutation over uint32 values. Skip the single
  // zero result rather than replacing it with a constant that could collide.
  let value = 0;
  do {
    sessionCounter = (sessionCounter + 1) >>> 0;
    if (sessionCounter === 0) sessionCounter = 1;
    value = (sessionSalt + Math.imul(sessionCounter, 0x9e3779b1)) >>> 0;
    value ^= value >>> 16;
    value = Math.imul(value, 0x7feb352d) >>> 0;
    value ^= value >>> 15;
    value = Math.imul(value, 0x846ca68b) >>> 0;
    value ^= value >>> 16;
  } while ((value >>> 0) === 0);
  return value >>> 0;
}
