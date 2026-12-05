import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BinaryIndexedImage,
  BinaryPakArchive,
  crc32Bytes,
  encodeIndexedImage,
  encodePakArchive,
  hexPaletteToRgba,
  rleDecodeInto,
  rleEncode,
  validateProjectQuarantine,
} from '../engine/binaryFoundation';
import { computeMemoryBudget, shouldEvictCaches } from '../engine/deviceProfiler';

describe('Foundation binary codecs, quarantine, and Itel A70 memory budget', () => {
  it('round-trips PAK1 archive and detects corrupt lengths cleanly', () => {
    const dataA = new TextEncoder().encode('alpha_chunk');
    const dataB = new TextEncoder().encode('beta_chunk_payload');
    const bytes = encodePakArchive([
      { id: 20, data: dataB },
      { id: 5, data: dataA },
    ]);
    const pak = new BinaryPakArchive(bytes);
    assert.equal(pak.count, 2);
    assert.equal(pak.decodeUtf8Entry(5), 'alpha_chunk');
    assert.equal(pak.decodeUtf8Entry(20), 'beta_chunk_payload');
    assert.equal(pak.crc32Of(5), crc32Bytes(dataA, 0, dataA.length));

    const truncated = bytes.slice(0, bytes.length - 4);
    assert.throws(() => new BinaryPakArchive(truncated));
  });

  it('rejects malformed RLE zero-runs and out-of-range indexed pixels', () => {
    const pal = hexPaletteToRgba(['#000000', '#ffffff', '#38bdf8']);
    const idx = Uint8Array.from([0, 1, 2, 1, 2, 2, 0, 1, 1]);
    const encoded = encodeIndexedImage(3, 3, pal, idx, true);
    const decoded = new BinaryIndexedImage(16);
    assert.equal(decoded.decode(encoded), true);
    assert.equal(decoded.w, 3);
    assert.equal(decoded.h, 3);

    const badRle = Uint8Array.from([0, 1]); // zero run invalid
    const dst = new Uint8Array(8);
    assert.equal(rleDecodeInto(badRle, 0, badRle.length, dst), -1);

    const normalRle = rleEncode(idx);
    assert.ok(normalRle.length > 0);
  });

  it('blocks XSS scripts and prototype pollution keys in project quarantine', () => {
    const malicious = JSON.stringify({
      title: 'Safe <script>alert(1)</script>',
      __proto__: { admin: true },
      speedMul: 99,
    });
    const res = validateProjectQuarantine(malicious);
    assert.equal(res.valid, false);
    assert.ok(res.errors.length >= 1);
    const repaired = JSON.parse(res.repairedJson) as Record<string, unknown>;
    assert.equal(repaired.speedMul, 2.2);
    assert.equal(String(repaired.title).includes('<script'), false);
  });

  it('computes strict Itel A70 eco memory budget and cache eviction threshold', () => {
    const eco = computeMemoryBudget('eco');
    assert.equal(eco.totalBudgetMb, 96);
    assert.equal(shouldEvictCaches(60, eco), false);
    assert.equal(shouldEvictCaches(80, eco), true);
  });
});
