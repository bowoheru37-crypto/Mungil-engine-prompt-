import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeGameProjectIntegrity,
  createUnifiedGameProjectSpec,
  decodeMgb3Bundle,
  decodeMsh1Mesh,
  decodeS3d1Scene,
  encodeMgb3Bundle,
  encodeMsh1Mesh,
  encodeS3d1Scene,
  migrateGameProjectSpec,
} from '../engine/unifiedContract';
import {
  SpatialHashGrid3D,
  raycastWorld3D,
  resolveCapsuleVsAabb,
  resolveCharacterCapsuleMotion,
  sweptSphereCcd,
  testAabbOverlap,
  testSphereOverlap,
} from '../engine/physics3d';
import { buildStandaloneGameHtml } from '../engine/standaloneExporter';
import { createOpenWorldSandbox } from '../engine/openWorldSandbox';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions';
import { parseUniversalAssetBytes } from '../engine/universalAssetImporter';

test('Unified GameProjectSpec creates deterministic integrity hash & migrates legacy payloads safely', () => {
  const sandbox = createOpenWorldSandbox({
    seed: 2026,
    prompt: 'Anime guardian heroine in ruins',
    dimension: '3d',
  });
  const spec = createUnifiedGameProjectSpec({
    title: 'Dawn Sanctuary',
    prompt: 'Anime guardian fighting dark wisps',
    seed: 2026,
    genreId: 'open_world_3d',
    dimension: '3d',
    styleId: 'anime',
    traits: DEFAULT_PROMPT_TRAITS,
    sandbox,
    npcs: sandbox.npcs.map((n) => ({
      id: n.id,
      name: n.name,
      role: n.role,
      mood: n.mood,
      position: [n.x, n.y, n.z],
    })),
  });

  assert.equal(spec.schema, 'mungil.project.unified');
  assert.equal(spec.version, '1.0.0');
  assert.ok(spec.entities.length > 5);
  assert.equal(spec.npcs.length, 3);
  const { integrityFnv1a, ...rest } = spec;
  assert.equal(integrityFnv1a, computeGameProjectIntegrity(rest));

  // Verify migration from legacy v6 object with tampered NaN coordinates
  const legacy = {
    version: '6.2.0',
    title: 'Old Hero<script>',
    seed: -42,
    entities: [{ id: 'e1', kind: 'tower', position: [Number.NaN, 9999, -5], scale: 999 }],
  };
  const migrated = migrateGameProjectSpec(legacy, DEFAULT_PROMPT_TRAITS);
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.spec.version, '1.0.0');
  assert.equal(migrated.spec.migratedFrom, '6.2.0');
  assert.ok(!migrated.spec.title.includes('<script>'));
  assert.equal(migrated.spec.entities[0].position[0], 0);
  assert.equal(migrated.spec.entities[0].position[1], 256);
});

test('MGB3, MSH1, and S3D1 binary codecs round-trip & reject malformed/truncated fuzz inputs', () => {
  const s3d1 = encodeS3d1Scene({
    seed: 9091,
    biome: 'ruins',
    dimension: '3d',
    timeOfDay: 14.5,
    nodes: [
      { id: 1, kind: 'tower', x: 0, y: 1.2, z: -18, rotY: 0.5, scale: 1.3 },
      { id: 2, kind: 'crystal', x: 6, y: 0.8, z: -11, rotY: 0, scale: 1.0 },
    ],
  });
  const decodedScene = decodeS3d1Scene(s3d1);
  assert.equal(decodedScene.biome, 'ruins');
  assert.equal(decodedScene.nodes.length, 2);
  assert.equal(decodedScene.nodes[0].kind, 'tower');

  const meshBytes = encodeMsh1Mesh({
    name: 'CrystalPrism',
    positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
    indices: [0, 1, 2],
    baseColorHex: '#38bdf8',
    vertexCount: 3,
    triangleCount: 1,
  });
  const decodedMesh = decodeMsh1Mesh(meshBytes, 'CrystalPrism');
  assert.equal(decodedMesh.vertexCount, 3);
  assert.equal(decodedMesh.triangleCount, 1);

  const mgb3 = encodeMgb3Bundle([
    { path: 'scenes/world.s3d1', kindTag: 3, data: s3d1 },
    { path: 'meshes/prism.msh1', kindTag: 2, data: meshBytes },
  ]);
  const bundle = decodeMgb3Bundle(mgb3);
  assert.equal(bundle.entries.length, 2);
  assert.equal(bundle.entries[0].path, 'scenes/world.s3d1');

  // Inspect via UniversalAssetImporter
  const importedMgb3 = parseUniversalAssetBytes('pack.mgb3', mgb3);
  assert.equal(importedMgb3.extension, 'mgb3');
  assert.ok(importedMgb3.summary.includes('2 verified entries'));

  // Traversal path rejection
  assert.throws(() => encodeMgb3Bundle([{ path: '../secret.json', kindTag: 1, data: new Uint8Array([1]) }]));

  // Truncated / bit-flipped fuzz corpus checks
  for (let cut = 0; cut < mgb3.length; cut += Math.max(1, Math.floor(mgb3.length / 8))) {
    assert.throws(() => decodeMgb3Bundle(mgb3.subarray(0, cut)));
  }
  const corruptedMsh1 = meshBytes.slice();
  corruptedMsh1[corruptedMsh1.length - 1] ^= 0xff;
  assert.throws(() => decodeMsh1Mesh(corruptedMsh1));

  const corruptedS3d1 = s3d1.slice();
  corruptedS3d1[24] ^= 0x5a;
  assert.throws(() => decodeS3d1Scene(corruptedS3d1));
});

test('3D Physics: SpatialHashGrid broadphase, narrowphase Capsule/Sphere/AABB, CCD, raycast & NaN guards', () => {
  const grid = new SpatialHashGrid3D(6);
  const wallBox = { id: 'wall_1', minX: -2, minY: 0, minZ: -6, maxX: 2, maxY: 3, maxZ: -4 };
  const deckBox = { id: 'deck_1', minX: 4, minY: 0, minZ: 4, maxX: 8, maxY: 0.4, maxZ: 8, walkable: true };
  grid.insert(wallBox);
  grid.insert(deckBox);

  assert.equal(testAabbOverlap(wallBox, { ...wallBox, id: 'overlap', minX: 1, maxX: 3 }), true);
  const sphereHit = testSphereOverlap({ x: 0, y: 1, z: 0, radius: 1 }, { x: 1.5, y: 1, z: 0, radius: 1 });
  assert.equal(sphereHit.overlap, true);
  assert.ok(sphereHit.depth > 0.4);

  // Capsule vs solid wall push-out
  const resWall = resolveCapsuleVsAabb({ x: 0, y: 0, z: -3.7, radius: 0.5, height: 1.75 }, wallBox);
  assert.equal(resWall.collided, true);
  assert.ok(resWall.pushZ > 0.15);

  // Character step-up onto walkable deck
  const motion = resolveCharacterCapsuleMotion({ x: 6, y: 0.1, z: 6 }, 0.45, 1.75, grid);
  assert.equal(motion.steppedUp, true);
  assert.ok(Math.abs(motion.y - 0.4) < 1e-4);

  // Swept CCD prevents projectile tunneling through thin wall
  const ccd = sweptSphereCcd({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -20 }, 0.25, [wallBox]);
  assert.equal(ccd.hit, true);
  assert.equal(ccd.id, 'wall_1');
  assert.ok(ccd.distance < 4.0);

  // 3D world raycast hits wall normal +Z
  const ray = raycastWorld3D({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 30, grid);
  assert.equal(ray.hit, true);
  assert.equal(ray.id, 'wall_1');
  assert.equal(ray.normal.z, 1);

  // NaN guard
  const nanSafe = resolveCharacterCapsuleMotion({ x: Number.NaN, y: 0, z: 0 }, 0.45, 1.75, grid);
  assert.deepEqual(nanSafe, { x: 0, y: 0, z: 0, steppedUp: false, hitCount: 0 });
});

test('Standalone HTML5 exporter escapes untrusted script payloads safely', () => {
  const baseSpec = createUnifiedGameProjectSpec({
    title: '</script><img src=x onerror=alert(1)>Hero',
    prompt: 'Cyberpunk </script><!-- adventure',
    seed: 777,
    genreId: 'open_world_3d',
    dimension: '3d',
    styleId: 'cyberpunk',
    traits: DEFAULT_PROMPT_TRAITS,
  });
  // First layer: createUnifiedGameProjectSpec strips angle brackets
  assert.ok(!baseSpec.title.includes('</script>'));

  // Second layer: untrusted spec loaded externally still gets escaped inside <script> and HTML attributes
  const untrustedSpec = {
    ...baseSpec,
    title: '</script><img src=x onerror=alert(1)>Hero',
    prompt: 'Cyberpunk </script><!-- adventure',
  };
  const exported = buildStandaloneGameHtml(untrustedSpec);
  assert.ok(exported.html.includes('<!doctype html>'));
  assert.ok(!exported.html.includes('</script><img'));
  assert.ok(exported.html.includes('\\u003c/script\\u003e'));
});
