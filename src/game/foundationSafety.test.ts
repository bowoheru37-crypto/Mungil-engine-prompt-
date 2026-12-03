import assert from 'node:assert/strict';
import test from 'node:test';

import { ParticlePool, SoAWorld } from '../engine/ecs.ts';
import { readF32LE, readU16LE, writeF32LE, writeU32LE } from '../engine/binaryFoundation.ts';
import { createLevelWorld, stepGameWorld, type SimConfig, type SimInput } from '../engine/gameSimulation.ts';

const idleInput: SimInput = {
  moveX: 0, moveY: 0, jumpPressed: false, jumpHeld: false,
  attackPressed: false, dashPressed: false, burstPressed: false,
};
const config: SimConfig = {
  physicsMode: 'Arcade', renderMode: '2D', weather: 'Cerah',
  practiceMode: false, speedMul: 1, gravityMul: 1,
};

test('binary primitive readers and writers reject truncated or out-of-range buffers', () => {
  assert.throws(() => readU16LE(new Uint8Array(1), 0), RangeError);
  assert.throws(() => readF32LE(new Uint8Array(3), 0), RangeError);
  assert.throws(() => writeU32LE(new Uint8Array(3), 0, 1), RangeError);
  assert.throws(() => writeF32LE(new Uint8Array(3), 0, 1.25), RangeError);
  const bytes = new Uint8Array(4);
  writeF32LE(bytes, 0, 1.25);
  assert.equal(readF32LE(bytes, 0), 1.25);
});

test('ECS and particle pools sanitize non-finite time and state inputs', () => {
  const world = new SoAWorld();
  const id = world.alloc();
  assert.ok(id >= 0);
  world.x[id] = 10;
  world.y[id] = 20;
  world.vx[id] = 100;
  world.vy[id] = Number.NaN;
  world.stepKinematics(Number.NaN);
  assert.equal(world.x[id], 10);
  assert.equal(world.y[id], 20);
  world.stepKinematics(10);
  assert.equal(world.x[id], 15);
  assert.equal(world.y[id], 20);

  const particles = new ParticlePool();
  particles.spawn(Number.NaN, 0, 0, 0, 1, 1, 0);
  assert.equal(particles.active.reduce((sum, value) => sum + value, 0), 0);
  particles.spawn(1, 2, 3, 4, 1, 2, 0);
  assert.equal(particles.step(Number.NaN), 1);
  assert.ok(Number.isFinite(particles.x[0]));
  assert.ok(Number.isFinite(particles.y[0]));
});

test('simulation frame delta and movement input cannot propagate NaN or Infinity', () => {
  const world = createLevelWorld(1);
  const startX = world.player.x;
  stepGameWorld(world, { ...idleInput, moveX: Number.NaN, moveY: Number.POSITIVE_INFINITY }, Number.NaN, config);
  assert.ok(Number.isFinite(world.time));
  assert.ok(Number.isFinite(world.player.x));
  assert.ok(Number.isFinite(world.player.y));
  assert.equal(world.player.x, startX);
});
