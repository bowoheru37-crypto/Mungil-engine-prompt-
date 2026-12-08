import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_CAPABILITIES_MASK,
  CAPABILITY_BITS,
  compileBlueprintToMbin2,
  compileTypedMungilToMbin2,
  executeMbin2Vm,
  verifyMbin2Binary,
} from '../engine/mbin2Compiler';
import {
  compileGameProductionPackage,
  inspectAssetBinaryBytes,
  sha256TextHex,
} from '../engine/productionCompiler';
import { generateCompleteGameBlueprint } from '../engine/generators';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions';

test('FIPS 180-4 SHA-256 matches standard NIST test vector and inspects PNG/WAV/SVG/MBIN2 headers', () => {
  assert.equal(
    sha256TextHex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );

  // Valid minimal PNG IHDR (32x32)
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 0);
  const pngView = new DataView(png.buffer);
  pngView.setUint32(16, 32, false);
  pngView.setUint32(20, 32, false);
  const pngCheck = inspectAssetBinaryBytes(png, 'image');
  assert.equal(pngCheck.ok, true);
  assert.equal(pngCheck.detectedFormat, 'png');
  assert.equal(pngCheck.width, 32);
  assert.equal(pngCheck.height, 32);

  // Unsafe SVG with <script> rejected
  const badSvg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const svgCheck = inspectAssetBinaryBytes(badSvg, 'image');
  assert.equal(svgCheck.ok, false);
  assert.ok(svgCheck.errors.some((e) => e.includes('forbidden')));

  // Valid RIFF WAVE header (44100Hz mono)
  const wav = new Uint8Array(44);
  wav.set([0x52, 0x49, 0x46, 0x46], 0);
  wav.set([0x57, 0x41, 0x56, 0x45], 8);
  const wavView = new DataView(wav.buffer);
  wavView.setUint16(22, 1, true);
  wavView.setUint32(24, 44100, true);
  const wavCheck = inspectAssetBinaryBytes(wav, 'audio');
  assert.equal(wavCheck.ok, true);
  assert.equal(wavCheck.sampleRate, 44100);
});

test('Typed Mungil compiler checks semantics, lowers to verified MBIN2 v2, and runs inside sandboxed VM', () => {
  const source = `
    cap audio
    cap hud
    let score: int = 10
    let ok: bool = score >= 10
    repeat (3) {
      score = score + 5
    }
    if (ok) {
      call host.hud(1, score)
      call host.audio(2, 180)
      emit 77, score
    }
    return score
  `;
  const compiled = compileTypedMungilToMbin2(source);
  assert.equal(compiled.ok, true);
  assert.equal(compiled.errors.length, 0);
  assert.equal(compiled.verification.valid, true);
  assert.ok(compiled.binary.byteLength > 28 && compiled.binary.byteLength <= 8192);

  let audioCalls = 0;
  let hudValue = 0;
  const run = executeMbin2Vm(compiled.binary, {
    onAudio: () => {
      audioCalls++;
      return 1;
    },
    onHud: (_slot, val) => {
      hudValue = val;
      return val;
    },
  });

  assert.equal(run.verified, true);
  assert.equal(run.trapped, false);
  assert.equal(run.halted, true);
  assert.equal(hudValue, 25);
  assert.equal(audioCalls, 1);
  assert.deepEqual(run.emittedEvents, [{ eventId: 77, payload: 25 }]);
});

test('Typed Mungil semantic checker & MBIN2 verifier reject missing capabilities, type mismatches, and tampered binaries', () => {
  const missingCap = compileTypedMungilToMbin2(`
    let x: int = 5
    call host.spawn(1, x)
    halt
  `);
  assert.equal(missingCap.ok, false);
  assert.ok(missingCap.errors.some((e) => e.includes('missing capability declaration')));

  const badType = compileTypedMungilToMbin2(`
    let flag: bool = 42
    halt
  `);
  assert.equal(badType.ok, false);
  assert.ok(badType.errors.some((e) => e.includes('cannot assign int to "flag: bool"')));

  const bp = generateCompleteGameBlueprint(909, 'Crystal Knight Platformer', undefined, DEFAULT_PROMPT_TRAITS);
  const validMbin = compileBlueprintToMbin2(bp);
  assert.equal(validMbin.ok, true);

  // Tamper payload CRC
  const tampered = new Uint8Array(validMbin.binary);
  tampered[tampered.length - 1] ^= 0xff;
  const ver = verifyMbin2Binary(tampered);
  assert.equal(ver.valid, false);
  assert.ok(ver.errors.some((e) => e.includes('CRC-32 mismatch')));

  const refusedVm = executeMbin2Vm(tampered);
  assert.equal(refusedVm.verified, false);
  assert.equal(refusedVm.trapped, true);

  // Host capability mask enforcement
  const deniedCapVm = executeMbin2Vm(validMbin.binary, {}, {
    grantedCapMask: ALL_CAPABILITIES_MASK & ~CAPABILITY_BITS.audio,
  });
  assert.equal(deniedCapVm.verified, true);
  assert.equal(deniedCapVm.trapped, true);
  assert.ok(deniedCapVm.trapReason?.includes('audio'));
});

test('compileGameProductionPackage enforces separation of promotional cover, scene reachability, collision contract, and budget statuses', () => {
  const brief = 'Cyber ninja platformer with sword parries and heavy 4K video background on Itel A70 mobile';
  const pkg = compileGameProductionPackage(brief, {
    seed: 4242,
    traits: { ...DEFAULT_PROMPT_TRAITS, artStyleId: 'cyberpunk' },
    targetTier: 'eco',
  });

  assert.equal(pkg.envelope.schema, 'mungil.production.v1');
  assert.equal(pkg.assetManifest.promotionalCover.isPromotionalOnly, true);
  assert.equal(pkg.assetManifest.promotionalCover.requiredForPlayableSlice, false);
  assert.equal(pkg.collisionContract.inferredFromVisualPixels, false);
  assert.equal(pkg.sceneAndLevelGraph.allScenesReachable, true);
  assert.equal(pkg.movementStateGraph.fullRequiredStateCoverage, true);
  assert.equal(pkg.codeAndCompilation.mbin2Verified, true);
  assert.equal(pkg.codeAndCompilation.vmSmokeRun.trapped, false);
  assert.equal(pkg.platformAndResourceProfile.measuredEstimates.withinBudget, true);
  assert.equal(pkg.validationReport.status, 'playable');

  // Heavy video background conflict caught explicitly & never used as playable background
  assert.ok(pkg.requirementsAnalysis.unresolvedConflicts.some((c) => c.toLowerCase().includes('video')));
  assert.ok(pkg.videoPlan.items.every((v) => v.usedAsPlayableBackground === false));
  assert.ok(pkg.videoPlan.items.some((v) => v.status === 'blocked_over_budget'));

  // Never falsely reports complete_project when external audio bytes weren't supplied
  assert.notEqual(pkg.validationReport.status, 'complete_project');
  assert.equal(pkg.audioAndVfxMap.bgm.actualAudioBytesVerified, false);
});
