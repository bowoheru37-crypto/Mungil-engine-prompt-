import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createDeterministicStream, deriveChunkSeed, deriveSessionSeed } from '../engine/sessionSeed';

describe('SessionSeed deterministic PRNG & seed derivation', () => {
  it('produces reproducible seed bundles and stream values', () => {
    const a = deriveSessionSeed('Dawn Guardian Knight');
    const b = deriveSessionSeed('  dawn guardian knight ');
    assert.deepEqual(a, b);

    const streamA = createDeterministicStream(a.worldSeed);
    const streamB = createDeterministicStream(b.worldSeed);
    const valsA = [streamA.next(), streamA.int(1, 10), streamA.range(-5, 5)];
    const valsB = [streamB.next(), streamB.int(1, 10), streamB.range(-5, 5)];
    assert.deepEqual(valsA, valsB);
  });

  it('separates adjacent chunk seeds deterministically', () => {
    const s00 = deriveChunkSeed(12345, 0, 0);
    const s10 = deriveChunkSeed(12345, 1, 0);
    const s01 = deriveChunkSeed(12345, 0, 1);
    assert.notEqual(s00, s10);
    assert.notEqual(s00, s01);
    assert.notEqual(s10, s01);
  });
});
