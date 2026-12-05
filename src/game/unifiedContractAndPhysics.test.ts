import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  aabbIntersectsAabb3D,
  capsuleIntersectsSphere3D,
  raycastAabb3D,
  raycastSphere3D,
  SpatialHashGrid3D,
  sphereIntersectsAabb3D,
  sweepSphereVsAabb3D,
} from '../engine/physics3d';
import {
  decodeMgb3Contract,
  decodeMsh1Mesh,
  decodeS3d1Scene,
  encodeMgb3Contract,
  encodeMsh1Mesh,
  encodeS3d1Scene,
} from '../engine/unifiedContract';

describe('Unified MGB3/MSH1/S3D1 codecs and 3D physics', () => {
  it('round-trips MGB3 contract and rejects CRC tampering', () => {
    const packet = encodeMgb3Contract({
      version: 1,
      seed: 1337,
      title: 'Cahaya Nusantara 3D',
      genreId: 'platformer',
      styleId: 'anime',
      renderMode: '3D Ringan',
      physicsMode: 'Arcade',
      activeLevel: 2,
      speedMul: 1.15,
      gravityMul: 0.95,
    });
    const decoded = decodeMgb3Contract(packet);
    assert.equal(decoded.title, 'Cahaya Nusantara 3D');
    assert.equal(decoded.activeLevel, 2);

    const tampered = Uint8Array.from(packet);
    tampered[tampered.length - 1] ^= 0xff;
    assert.throws(() => decodeMgb3Contract(tampered), /CRC-32/);
  });

  it('round-trips MSH1 mesh and S3D1 scene with exact float32 geometry', () => {
    const verts = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const indices = Uint16Array.from([0, 1, 2]);
    const msh = encodeMsh1Mesh(verts, indices);
    const decodedMesh = decodeMsh1Mesh(msh);
    assert.equal(decodedMesh.vertices.length, 9);
    assert.deepEqual(Array.from(decodedMesh.indices), [0, 1, 2]);

    const s3d = encodeS3d1Scene({
      timeOfDay: 0.5,
      gravity: 9.81,
      fogDensity: 0.015,
      nodeCount: 2,
      positions: Float32Array.from([1, 2, 3, -4, 0, 5]),
      radii: Float32Array.from([0.5, 1.25]),
    });
    const decodedScene = decodeS3d1Scene(s3d);
    assert.equal(decodedScene.nodeCount, 2);
    assert.ok(Math.abs(decodedScene.gravity - 9.81) < 0.001);
  });

  it('computes 3D collisions, swept CCD, raycasts, and SpatialHashGrid3D queries accurately', () => {
    assert.equal(
      aabbIntersectsAabb3D(
        { minX: 0, minY: 0, minZ: 0, maxX: 2, maxY: 2, maxZ: 2 },
        { minX: 1.5, minY: 1.5, minZ: 1.5, maxX: 3, maxY: 3, maxZ: 3 }
      ),
      true
    );
    assert.equal(
      sphereIntersectsAabb3D({ x: 3, y: 1, z: 1, r: 1.1 }, { minX: 0, minY: 0, minZ: 0, maxX: 2, maxY: 2, maxZ: 2 }),
      true
    );
    assert.equal(
      capsuleIntersectsSphere3D({ ax: 0, ay: 0, az: 0, bx: 0, by: 2, bz: 0, r: 0.4 }, { x: 0.6, y: 1, z: 0, r: 0.3 }),
      true
    );

    const rayBox = raycastAabb3D(
      { x: -5, y: 1, z: 1 },
      { x: 1, y: 0, z: 0 },
      { minX: 0, minY: 0, minZ: 0, maxX: 2, maxY: 2, maxZ: 2 },
      20
    );
    assert.equal(rayBox.hit, true);
    assert.ok(Math.abs(rayBox.distance - 5) < 0.001);

    const raySphere = raycastSphere3D({ x: 0, y: 0, z: -6 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0, r: 1 }, 20);
    assert.equal(raySphere.hit, true);
    assert.ok(Math.abs(raySphere.distance - 5) < 0.001);

    const ccd = sweepSphereVsAabb3D(
      { x: 0, y: 1, z: 0, r: 0.5 },
      { x: 20, y: 0, z: 0 },
      0.5,
      { minX: 4, minY: 0, minZ: -1, maxX: 5, maxY: 2, maxZ: 1 }
    );
    assert.equal(ccd.hit, true);
    assert.ok(ccd.toi > 0 && ccd.toi < 0.5);

    const grid = new SpatialHashGrid3D<{ id: number; x: number; y: number; z: number; r: number }>(4);
    grid.insert({ id: 1, x: 1, y: 0, z: 1, r: 0.5 });
    grid.insert({ id: 2, x: 25, y: 0, z: 25, r: 0.5 });
    const nearby = grid.queryRadius(1.2, 0, 1.2, 1.0);
    assert.deepEqual(
      nearby.map((n) => n.id),
      [1]
    );
  });
});
