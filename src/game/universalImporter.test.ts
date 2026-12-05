import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { deleteVaultBinary, getVaultBinary, putVaultBinary } from '../engine/idbVault';
import { buildStandaloneHtmlCartridge } from '../engine/standaloneExporter';
import { importUniversalAssetText, importWavefrontObj } from '../engine/universalAssetImporter';

describe('Universal Asset Importer, IDB Vault fallback, and Standalone Exporter', () => {
  it('parses OBJ and auto-decimates oversized meshes into Itel A70 <= 800 tri budget', () => {
    const lines: string[] = [];
    for (let i = 0; i < 1200; i++) {
      lines.push(`v ${i * 0.01} ${(i % 7) * 0.1} 0`);
    }
    for (let i = 1; i <= 1100; i++) {
      lines.push(`f ${i} ${i + 1} ${i + 2}`);
    }
    const res = importWavefrontObj(lines.join('\n'), 'HighPolyStatue');
    assert.equal(res.ok, true);
    assert.equal(res.originalTris, 1100);
    assert.equal(res.runtimeTris, 800);
    assert.equal(res.decimatedForA70, true);
    assert.equal(res.withinBudget, true);
  });

  it('rejects malicious script payloads in imported glTF/JSON files', () => {
    const bad = importUniversalAssetText('evil.gltf', '{"asset":{"version":"2.0"},"name":"<script>alert(1)</script>"}');
    assert.equal(bad.ok, false);
  });

  it('stores and retrieves binary blobs cleanly via idbVault fallback', async () => {
    const bytes = Uint8Array.from([77, 71, 66, 51, 1, 2, 3]);
    await putVaultBinary('test_pkg', bytes, 'application/octet-stream');
    const loaded = await getVaultBinary('test_pkg');
    assert.ok(loaded);
    assert.deepEqual(Array.from(loaded.bytes), [77, 71, 66, 51, 1, 2, 3]);
    await deleteVaultBinary('test_pkg');
    assert.equal(await getVaultBinary('test_pkg'), null);
  });

  it('exports safe single-file HTML5 cartridge embedding MGB3 packet', () => {
    const out = buildStandaloneHtmlCartridge({
      version: 1,
      seed: 909,
      title: 'Bowo <Hero> 3D',
      genreId: 'platformer',
      styleId: 'pixel',
      renderMode: '3D Ringan',
      physicsMode: 'Arcade',
      activeLevel: 1,
      speedMul: 1,
      gravityMul: 1,
    });
    assert.ok(out.mgb3SizeBytes > 16);
    assert.equal(out.html.includes('<Hero>'), false);
    assert.ok(out.html.includes('MGB3_B64'));
  });
});
