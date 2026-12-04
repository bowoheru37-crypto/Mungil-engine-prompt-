import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assembleMungilAsm,
  disassembleBytecode,
  formatHexDump,
  runBytecodeVm,
} from '../engine/bytecode.ts';
import {
  attachCustomAssetToSandbox,
  createOpenWorldSandbox,
  deserializeSandboxWorld,
  harvestOrInteractNearest,
  placeSandboxProp,
  removeNearestProp,
  sampleTerrainHeight,
  serializeSandboxWorld,
  snapCadCoordinate,
  stepOpenWorldSandbox,
} from '../engine/openWorldSandbox.ts';

test('createOpenWorldSandbox produces deterministic spawn clearance and landmarks', () => {
  const worldA = createOpenWorldSandbox({ seed: 777, prompt: 'Cyberpunk Open World 3D', dimension: '3d' });
  const worldB = createOpenWorldSandbox({ seed: 777, prompt: 'Cyberpunk Open World 3D', dimension: '3d' });

  assert.equal(worldA.dimension, '3d');
  assert.equal(worldA.biome, 'cyber_grid');
  assert.equal(worldA.props.length, worldB.props.length);
  assert.deepEqual(worldA.props[0], worldB.props[0]);

  const spire = worldA.props.find((p) => p.label === 'Sanctuary Spire');
  assert.ok(spire, 'Landmark Sanctuary Spire should exist ahead of spawn');
  assert.equal(spire.z, -18);

  // Spawn circle (r < 6m) should remain gently level and unobstructed
  const hCenter = sampleTerrainHeight(0, 0, worldA.seed, worldA.biome);
  const hNear = sampleTerrainHeight(2.5, -2.5, worldA.seed, worldA.biome);
  assert.equal(hCenter, 0);
  assert.equal(hNear, 0);
});

test('stepOpenWorldSandbox moves player smoothly, respects world boundary, and lands on sky platforms', () => {
  const world = createOpenWorldSandbox({ seed: 404, dimension: '2.5d', styleId: 'anime' });

  // Move North (-Z) toward Sanctuary Spire, then jump onto a placed Sky Platform
  for (let i = 0; i < 40; i++) {
    stepOpenWorldSandbox(world, { moveX: 0, moveZ: -1, jumpPressed: false, sprintHeld: false, actionPressed: false }, 0.04);
  }
  assert.ok(world.player.z < -4, 'Player should advance North along -Z');
  assert.ok(Math.hypot(world.player.x, world.player.z) <= world.worldRadius - 2);

  // Place platform right under player while free-build is enabled and jump onto it
  const plat = placeSandboxProp(world, world.player.x, world.player.z, 'platform');
  assert.equal(plat.ok, true);
  world.player.y += 1.2;
  world.player.vy = -1;
  for (let i = 0; i < 25; i++) {
    stepOpenWorldSandbox(world, { moveX: 0, moveZ: 0, jumpPressed: false, sprintHeld: false, actionPressed: false }, 0.03);
  }
  const groundAtPlayer = sampleTerrainHeight(world.player.x, world.player.z, world.seed, world.biome);
  assert.ok(world.player.grounded, 'Player should land cleanly');
  assert.ok(world.player.y >= groundAtPlayer, 'Player y should never fall below terrain height');
});

test('CAD snap, resource deduction, harvesting, removal, and custom asset binding work reliably', () => {
  assert.equal(snapCadCoordinate(3.64, 1), 4);
  assert.equal(snapCadCoordinate(3.64, 2), 4);
  assert.equal(snapCadCoordinate(5.2, 2), 6);

  const world = createOpenWorldSandbox({ seed: 901, dimension: '2d', styleId: 'pixel' });
  world.creativeFreeBuild = false;
  world.gridSnap = 2;

  const built = placeSandboxProp(world, 3.1, -3.1, 'rock');
  assert.equal(built.ok, true);
  assert.equal(built.prop?.x, 4);
  assert.equal(built.prop?.z, -4);
  assert.equal(world.resources.stone, 9);

  // Place crystal right next to player and harvest it
  world.creativeFreeBuild = true;
  const crystalRes = placeSandboxProp(world, world.player.x + 1, world.player.z, 'crystal');
  assert.equal(crystalRes.ok, true);
  const harvestRes = harvestOrInteractNearest(world, 4.5);
  assert.equal(harvestRes.harvested, true);
  assert.ok(world.resources.crystal >= 8);

  const countBeforeRemove = world.props.length;
  assert.equal(removeNearestProp(world, 5), true);
  assert.equal(world.props.length, countBeforeRemove - 1);

  attachCustomAssetToSandbox(world, {
    id: 'slot_glb_1',
    name: 'mech_turret.glb',
    kind: 'glb',
  });
  assert.equal(world.selectedPrefab, 'custom_glb');
  assert.equal(world.activeCustomAssetId, 'slot_glb_1');
});

test('serializeSandboxWorld & deserializeSandboxWorld preserve snapshot and reject checksum tampering', () => {
  const world = createOpenWorldSandbox({ seed: 555, dimension: '3d', styleId: 'cyberpunk' });
  placeSandboxProp(world, 4, -4, 'lantern');

  const json = serializeSandboxWorld(world);
  const restored = deserializeSandboxWorld(json);
  assert.ok(restored, 'Valid snapshot should restore cleanly');
  assert.equal(restored.seed, 555);
  assert.equal(restored.props.length, world.props.length);

  const tampered = json.replace('"seed":555', '"seed":556');
  assert.equal(deserializeSandboxWorld(tampered), null, 'Tampered checksum must be rejected');
});

test('assembleMungilAsm resolves labels, comments, disassembles opcodes, and executes on VM', () => {
  const asm = `
    # Initialize r0 to 12 and increment until 20
    SET 12
  loop:
    ADD 4       ; add 4 each step
    CMP 20
    JZ finish
    JMP loop
  finish:
    PLAY 2
    END
  `;
  const compiled = assembleMungilAsm(asm);
  assert.equal(compiled.errors.length, 0);
  assert.equal(compiled.labels.loop, 1);
  assert.equal(compiled.labels.finish, 5);
  assert.equal(compiled.disassembly.length, 7);
  assert.equal(compiled.disassembly[0].mnemonic, 'SET');
  assert.equal(compiled.disassembly[0].operand, 12);

  const run = runBytecodeVm(compiled.instructions, 64);
  assert.equal(run.halted, true);
  assert.equal(run.registers[0], 20);
  assert.ok(run.logs.some((l) => l.includes('PLAY track=2')));

  const dis = disassembleBytecode(compiled.instructions);
  assert.equal(dis[dis.length - 1].text, 'END');

  const dump = formatHexDump(Uint8Array.from([0x4d, 0x50, 0x41, 0x4b]));
  assert.match(dump, /4D 50 41 4B.*MPAK/);
});
