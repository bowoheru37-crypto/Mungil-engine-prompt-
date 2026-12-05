import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  generateWorldChunk,
  sampleTerrainHeight,
  simCoordsTo3D,
  stepOpenWorldClimate,
} from '../engine/openWorldSandbox';

describe('OpenWorldSandbox procedural terrain, chunks, and climate', () => {
  it('generates identical deterministic chunks for the same world seed and coordinates', () => {
    const a = generateWorldChunk(777, 1, 0, 'meadow', 24);
    const b = generateWorldChunk(777, 1, 0, 'meadow', 24);
    const c = generateWorldChunk(777, 2, 0, 'meadow', 24);

    assert.deepEqual(a, b);
    assert.notEqual(a.seed, c.seed);
    assert.equal(a.props.length, 5);
  });

  it('keeps central z=0 walkway corridor flat when flatCorridor=true', () => {
    assert.equal(sampleTerrainHeight(15, 0, 404, true), 0);
    assert.equal(typeof sampleTerrainHeight(15, 18, 404, true), 'number');
  });

  it('advances timeOfDay and scales fogDensity by weather', () => {
    const clear = stepOpenWorldClimate(0.25, 18, 'Cerah', 180);
    const rain = stepOpenWorldClimate(0.25, 18, 'Hujan', 180);
    assert.ok(clear.timeOfDay > 0.25);
    assert.ok(rain.fogDensity > clear.fogDensity);
  });

  it('converts 2D simulation coordinates into 3D world meters accurately', () => {
    const pos = simCoordsTo3D(250, 300, 400, 0);
    assert.equal(pos.x, 10);
    assert.equal(pos.y, 4);
    assert.equal(pos.z, 0);
  });
});
