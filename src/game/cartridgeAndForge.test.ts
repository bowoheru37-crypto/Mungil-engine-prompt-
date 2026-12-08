import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assembleAsmToMgc2,
  compileBlueprintToMgc2,
  decodeMgc2Cartridge,
  disassembleMgc2ToAsm,
  executeMgc2Cartridge,
  MGC2_MAX_BYTES,
} from '../engine/cartridgeMgc2';
import { forgeCompleteGamePackage } from '../engine/gameForgePipeline';
import { generateCompleteGameBlueprint, generateGameCoverAsset } from '../engine/generators';
import { ART_STYLE_SHORT_OPTIONS, DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions';
import type { ArtStyleId, PhysicsMode, RenderMode } from '../engine/types';

test('MGC2 binary cartridge roundtrips bit-exact through MASM v2 disassembly & assembly', () => {
  const combinations: Array<{ style: ArtStyleId; render: RenderMode; physics: PhysicsMode; prompt: string }> = [
    { style: 'anime', render: '2.5D', physics: 'Arcade', prompt: 'Anime guardian sword dungeon quest' },
    { style: 'cyberpunk', render: '3D Ringan', physics: 'Zero-G', prompt: 'Space laser neon starfighter' },
    { style: 'pixel', render: '2D', physics: 'Realistis', prompt: 'Retro knight castle crystal chase' },
  ];

  for (let i = 0; i < combinations.length; i++) {
    const combo = combinations[i];
    const traits = { ...DEFAULT_PROMPT_TRAITS, artStyleId: combo.style };
    const bp = {
      ...generateCompleteGameBlueprint(500 + i * 37, combo.prompt, undefined, traits),
      renderMode: combo.render,
      physicsMode: combo.physics,
    };
    const originalBytes = compileBlueprintToMgc2(bp, { dubbingRequired: true, hasFreeAssets: true });
    assert.ok(originalBytes.byteLength > 24 && originalBytes.byteLength < MGC2_MAX_BYTES);

    const asm = disassembleMgc2ToAsm(originalBytes);
    assert.ok(asm.includes('.HEADER'));
    assert.ok(asm.includes('.BYTECODE'));

    const reassembledBytes = assembleAsmToMgc2(asm);
    assert.deepEqual(
      Buffer.from(reassembledBytes),
      Buffer.from(originalBytes),
      `Bit-exact MASM roundtrip failed for ${combo.style}`
    );

    const boot = executeMgc2Cartridge(reassembledBytes);
    assert.equal(boot.cartridge.traits.artStyleId, combo.style);
    assert.equal(boot.simOverrides.renderMode, combo.render);
    assert.equal(boot.simOverrides.physicsMode, combo.physics);
    assert.equal(boot.cartridge.dubbingRequired, true);
    assert.ok(boot.simOverrides.fsmBoostedSpeedMul >= 0.55 && boot.simOverrides.fsmBoostedSpeedMul <= 2.1);
  }
});

test('MGC2 decoder rejects truncated headers, wrong magic bytes, and CRC-32 tampering', () => {
  const forged = forgeCompleteGamePackage(1337, 'Crystal Guardian Platformer', DEFAULT_PROMPT_TRAITS);
  const valid = forged.cartridgeBytes;

  assert.throws(() => decodeMgc2Cartridge(valid.slice(0, 12)), /truncated/);

  const wrongMagic = new Uint8Array(valid);
  wrongMagic[0] = 0x58; // 'X'
  assert.throws(() => decodeMgc2Cartridge(wrongMagic), /magic/);

  const tampered = new Uint8Array(valid);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decodeMgc2Cartridge(tampered), /CRC-32 mismatch/);
});

test('MGC2 cartridge stays strictly under 4096 bytes across all 12 art styles', () => {
  for (let i = 0; i < ART_STYLE_SHORT_OPTIONS.length; i++) {
    const styleId = ART_STYLE_SHORT_OPTIONS[i].id;
    const pkg = forgeCompleteGamePackage(2000 + i * 19, `Quest in ${styleId} realm`, {
      ...DEFAULT_PROMPT_TRAITS,
      artStyleId: styleId,
    });
    assert.ok(
      pkg.cartridgeBytes.byteLength < MGC2_MAX_BYTES,
      `Cartridge for ${styleId} exceeded 4KB (${pkg.cartridgeBytes.byteLength})`
    );
    const decoded = decodeMgc2Cartridge(pkg.cartridgeBytes);
    assert.equal(decoded.traits.artStyleId, styleId);
  }
});

test('forgeCompleteGamePackage generates cover, prop mesh, 5-channel SFX, FSM, MGC2, conditional dubbing, and unique runs per seed', () => {
  const prompt = 'Endless Neon Runner Cyber Blade';
  const runA = forgeCompleteGamePackage(101, prompt, DEFAULT_PROMPT_TRAITS);
  const runB = forgeCompleteGamePackage(202, prompt, DEFAULT_PROMPT_TRAITS);

  assert.equal(runA.coverAsset.aspectRatio, '16:9');
  assert.ok(runA.propMesh.triangles.length > 0 && runA.propMesh.triangles.length <= 200);
  assert.ok(runA.sfxPack.jump && runA.sfxPack.attack && runA.sfxPack.shard && runA.sfxPack.hurt && runA.sfxPack.gate);
  assert.ok(runA.movementFsm.states.length >= 4);
  assert.ok(runA.cartridgeAsm.includes('MASM v2'));

  // Same prompt under distinct seeds produces distinct creative outputs
  assert.notEqual(runA.directorPlan.uniqueTitle, runB.directorPlan.uniqueTitle);
  assert.notEqual(runA.coverAsset.seed, runB.coverAsset.seed);

  // Conditional dubbing gate: runner skips dubbing; narrative RPG enables dubbing
  assert.equal(runA.directorPlan.dubbingRequired, false);
  const rpgRun = forgeCompleteGamePackage(303, 'Narrative RPG story kingdom dialogue quest', DEFAULT_PROMPT_TRAITS);
  assert.equal(rpgRun.directorPlan.dubbingRequired, true);
  assert.ok(rpgRun.directorPlan.dubbingLines.length >= 1);

  const explicitCover = generateGameCoverAsset(77, 'Starship Defender', 'cyberpunk', DEFAULT_PROMPT_TRAITS, undefined, undefined, 'bullet_hell');
  assert.equal(explicitCover.motif, 'starfighter');
});
