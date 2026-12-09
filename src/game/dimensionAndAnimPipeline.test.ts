import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DIMENSION_CLASS_ORDER,
  DIMENSION_PROFILES,
  computeThreeCameraPose,
  projectPoseForCameraPerspective,
  projectWorldToDimensionScreen,
  resolveDimensionProfile,
} from '../engine/dimensionEngine.ts';
import {
  analyzeRgbaToStyledAsset,
  evaluateImagePoseFrame,
  imageAnalysisToCharacterSpec,
  inferImageSourceFormat,
  synthesizeImageMovementRig,
} from '../engine/imageToAsset.ts';
import { validateLmStudioServerBaseUrl } from '../engine/llmProviders.ts';
import {
  MBIN2_HEADER_BYTES,
  MBIN2_MAGIC,
  MBIN2_OPCODES,
  MBIN2_VERSION,
  compileTypedMungilToMbin2,
  disassembleMbin2ToAsm,
  executeMbin2Vm,
  lowerTypedIrToMbin2,
  optimizeTypedIr,
  verifyMbin2Binary,
} from '../engine/mbin2Compiler.ts';
import { parseGlbBinary } from '../engine/mediaProcessors.ts';
import { isRequestOriginAllowedOrCsrf, sanitizeSvgMarkup } from '../engine/serverSecurity.ts';
import { CAMERA_PERSPECTIVE_OPTIONS } from '../engine/traitOptions.ts';
import type {
  CharacterAnimState,
  ImageAnimPatternId,
  ImageModelKind,
  ImageSpriteSheetLayout,
  PerspectiveConnectorId,
} from '../engine/types.ts';

function buildCraftedGlbWithOffset(byteOffset: number): Uint8Array {
  const jsonText = JSON.stringify({
    asset: { version: '2.0' },
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    bufferViews: [
      { buffer: 0, byteOffset, byteLength: 36 },
      { buffer: 0, byteOffset: 0, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
  });
  const jsonBytesRaw = new TextEncoder().encode(jsonText);
  const padLen = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonLen = jsonBytesRaw.length + padLen;
  const binLen = 44;
  const totalLen = 12 + 8 + jsonLen + 8 + binLen;
  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  // glTF header
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  // JSON chunk
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytesRaw, 20);
  for (let i = 0; i < padLen; i++) out[20 + jsonBytesRaw.length + i] = 0x20;
  // BIN chunk
  const binChunkOff = 20 + jsonLen;
  dv.setUint32(binChunkOff, binLen, true);
  dv.setUint32(binChunkOff + 4, 0x004e4942, true);
  return out;
}

test('Security: CSRF origin guard rejects foreign Origin even when X-Requested-With is set', () => {
  const allowed = new Set(['http://localhost:3000', 'https://mungil.app']);
  assert.equal(
    isRequestOriginAllowedOrCsrf({
      originHeader: 'http://localhost:3000',
      allowedOrigins: allowed,
    }),
    true
  );
  assert.equal(
    isRequestOriginAllowedOrCsrf({
      originHeader: 'https://evil.example',
      requestedWithHeader: 'MungilEngineV7',
      allowedOrigins: allowed,
    }),
    false
  );
  assert.equal(
    isRequestOriginAllowedOrCsrf({
      refererHeader: 'https://evil.example/attack.html',
      requestedWithHeader: 'MungilEngineV7',
      allowedOrigins: allowed,
    }),
    false
  );
  assert.equal(
    isRequestOriginAllowedOrCsrf({
      allowedOrigins: allowed,
      requireExplicitForCookies: true,
    }),
    false
  );
  assert.equal(
    isRequestOriginAllowedOrCsrf({
      requestedWithHeader: 'MungilEngineV7',
      allowedOrigins: allowed,
      requireExplicitForCookies: true,
    }),
    true
  );
});

test('Security: SVG sanitizer, LMStudio IPv6 SSRF filter, and GLB bounds hardening', () => {
  assert.equal(sanitizeSvgMarkup('<svg><rect width="10" height="10" /></svg>').ok, true);
  assert.equal(sanitizeSvgMarkup('<svg><script>alert(1)</script></svg>').ok, false);
  assert.equal(sanitizeSvgMarkup('<svg><foreignObject><div>hi</div></foreignObject></svg>').ok, false);
  assert.equal(sanitizeSvgMarkup('<svg onload="fetch(1)"></svg>').ok, false);
  assert.equal(sanitizeSvgMarkup('<svg><use href="https://evil.test/x.svg#a"/></svg>').ok, false);

  assert.equal(validateLmStudioServerBaseUrl('http://127.0.0.1:1234').valid, true);
  assert.equal(validateLmStudioServerBaseUrl('http://[fe80::1]:1234').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('http://[::]:1234').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('http://[::ffff:169.254.169.254]:1234').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('http://0.0.0.0:1234').valid, false);

  const negOffsetGlb = buildCraftedGlbWithOffset(-16);
  const resNeg = parseGlbBinary(negOffsetGlb, 'crafted_neg');
  assert.equal(resNeg.ok, false);

  const oobOffsetGlb = buildCraftedGlbWithOffset(4096);
  const resOob = parseGlbBinary(oobOffsetGlb, 'crafted_oob');
  assert.equal(resOob.ok, false);
});

test('DimensionEngine covers all 6 dimension classes and 10 camera perspectives within Eco budgets', () => {
  assert.equal(CAMERA_PERSPECTIVE_OPTIONS.length, 10);
  const allConnectors: PerspectiveConnectorId[] = CAMERA_PERSPECTIVE_OPTIONS.map((c) => c.id);
  const coveredClasses = new Set<string>();

  const camOut = { camX: 0, camY: 0, camZ: 0, lookX: 0, lookY: 0, lookZ: 0, fov: 60 };
  const scrOut = { sx: 0, sy: 0, scale: 1, depthKey: 0 };
  const poseOut = projectPoseForCameraPerspective('2d_side_h', 1, 'idle', 0);

  for (const cid of allConnectors) {
    const prof = resolveDimensionProfile(cid, undefined, 'eco');
    assert.ok(DIMENSION_PROFILES[cid], `missing DIMENSION_PROFILES entry for ${cid}`);
    coveredClasses.add(prof.dimensionClass);
    assert.ok(prof.heroTriCapEco <= 800);
    assert.ok(prof.propTriCapEco <= 200);
    assert.ok(prof.maxDrawCallsEco <= 35);

    const sameCamRef = computeThreeCameraPose(cid, prof.cameraPreset, 5, 2, 1, camOut);
    assert.equal(sameCamRef, camOut);
    assert.ok(Number.isFinite(camOut.camX) && Number.isFinite(camOut.camZ));

    const sameScrRef = projectWorldToDimensionScreen(120, 180, 40, cid, 0, 0, 800, 450, scrOut);
    assert.equal(sameScrRef, scrOut);
    assert.ok(Number.isFinite(scrOut.sx) && Number.isFinite(scrOut.sy));

    const samePoseRef = projectPoseForCameraPerspective(cid, 1, 'walk', 1.25, poseOut);
    assert.equal(samePoseRef, poseOut);
    assert.ok(poseOut.scaleX > 0.5 && poseOut.scaleY > 0.5);
  }

  for (const dimClass of DIMENSION_CLASS_ORDER) {
    assert.equal(coveredClasses.has(dimClass), true, `Expected coverage for dimension class ${dimClass}`);
  }
});

test('Image-to-Animation generates all 8 poses across PNG/SVG/WebP formats and preserves original uploaded hero', () => {
  assert.equal(inferImageSourceFormat('hero_knight.png'), 'png');
  assert.equal(inferImageSourceFormat('avatar.webp'), 'webp');
  assert.equal(inferImageSourceFormat('crest.svg'), 'svg');
  assert.equal(inferImageSourceFormat('data:image/webp;base64,AAAA'), 'webp');

  const rgba = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 40;
    rgba[i + 1] = 180;
    rgba[i + 2] = 240;
    rgba[i + 3] = 255;
  }
  const fakeOriginalPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  const analysis = analyzeRgbaToStyledAsset(rgba, 16, 16, {
    resolution: 16,
    styleId: 'anime',
    title: 'Dawn Sprite',
    originalImageDataUrl: fakeOriginalPng,
    originalWidth: 256,
    originalHeight: 256,
  });

  const models: ImageModelKind[] = [
    'biped_hero',
    'chibi_mascot',
    'mecha_walker',
    'floating_spirit',
    'boss_colossus',
    'prop_relic',
  ];
  const patterns: ImageAnimPatternId[] = [
    'squash_bounce',
    'skeletal_swing',
    'afterimage_dash',
    'hover_float',
    'pixel_step',
    'sheet_cycle',
  ];
  const layouts: ImageSpriteSheetLayout[] = ['single_rig', 'strip_h', 'strip_v', 'grid_2x2', 'grid_4x2'];
  const poses: CharacterAnimState[] = ['idle', 'walk', 'jump', 'fall', 'attack', 'dash', 'hurt', 'ko'];

  for (let i = 0; i < models.length; i++) {
    const rig = synthesizeImageMovementRig(analysis, {
      modelKind: models[i],
      pattern: patterns[i],
      sheetLayout: layouts[i % layouts.length],
      defaultPerspective: 'isometric',
    });
    assert.equal(rig.preserveOriginalGraphics, true);
    assert.equal(rig.sourceFormat, 'png');
    for (const p of poses) {
      assert.ok(rig.states[p].length >= 4);
      const frame = evaluateImagePoseFrame(rig, p, 0.37);
      assert.ok(Number.isFinite(frame.scaleX) && frame.scaleY > 0.5);
    }
  }

  const charSpec = imageAnalysisToCharacterSpec(analysis, '3D-Stack', {
    preserveOriginalGraphics: true,
    modelKind: 'floating_spirit',
    pattern: 'hover_float',
    sheetLayout: 'grid_2x2',
    cameraPerspective: 'hexagonal',
  });
  assert.equal(charSpec.preserveOriginalGraphics, true);
  assert.equal(charSpec.originalImageDataUrl, fakeOriginalPng);
  assert.equal(charSpec.originalWidth, 256);
  assert.equal(charSpec.originalHeight, 256);
  assert.equal(charSpec.imageMovementRig?.modelKind, 'floating_spirit');
  assert.equal(charSpec.imageMovementRig?.cols, 2);
  assert.equal(charSpec.imageMovementRig?.rows, 2);
  assert.equal(charSpec.imageMovementRig?.defaultPerspective, 'hexagonal');
});

test('Typed Mungil IR optimizer folds constants, disassembles cleanly, and verifier rejects self-loops', () => {
  const src = `
    cap hud
    let a: int = 3 + 4 * 5
    if (a > 10) {
      call host.hud(1, a)
    } else {
      call host.hud(1, 0)
    }
    return a
  `;
  const compiled = compileTypedMungilToMbin2(src);
  assert.equal(compiled.ok, true);
  assert.ok(compiled.irOptimization.afterInstrCount <= compiled.irOptimization.beforeInstrCount);
  assert.ok(compiled.disassembly.includes('MBIN2 v2'));
  assert.ok(compiled.disassembly.includes('CALL_HOST hud'));

  const vmRes = executeMbin2Vm(compiled.binary);
  assert.equal(vmRes.verified, true);
  assert.equal(vmRes.trapped, false);
  assert.equal(vmRes.returnValue, 23);

  // Direct constant-folding & self-move elimination unit verification
  const rawIr = {
    capMask: 0,
    constants: [],
    symbolRegisters: {},
    instructions: [
      { op: 'LOADI' as const, typeTag: 'int' as const, rd: 10, ra: 0, rb: 0, imm14: 12 },
      { op: 'LOADI' as const, typeTag: 'int' as const, rd: 11, ra: 0, rb: 0, imm14: 30 },
      { op: 'ADD' as const, typeTag: 'int' as const, rd: 12, ra: 10, rb: 11, imm14: 0 },
      { op: 'MOV' as const, typeTag: 'int' as const, rd: 15, ra: 12, rb: 0, imm14: 0 },
      { op: 'MOV' as const, typeTag: 'int' as const, rd: 15, ra: 15, rb: 0, imm14: 0 },
      { op: 'RET' as const, typeTag: 'int' as const, rd: 15, ra: 15, rb: 0, imm14: 0 },
    ],
  };
  const opt = optimizeTypedIr(rawIr);
  assert.equal(opt.report.foldedConstants, 1);
  assert.ok(opt.report.afterInstrCount < opt.report.beforeInstrCount);
  const optBytes = lowerTypedIrToMbin2(opt.ir);
  assert.equal(executeMbin2Vm(optBytes).returnValue, 42);
  assert.ok(disassembleMbin2ToAsm(optBytes).includes('LOADI r15, 42'));

  // Craft binary with JMP pc=0 -> 0 self-loop + HALT at pc=1 and assert verifier rejects it
  const badBin = lowerTypedIrToMbin2({
    capMask: 0,
    constants: [],
    symbolRegisters: {},
    instructions: [
      { op: 'JMP', typeTag: 'int', rd: 0, ra: 0, rb: 0, imm14: 0 },
      { op: 'HALT', typeTag: 'int', rd: 0, ra: 0, rb: 0, imm14: 0 },
    ],
  });
  const ver = verifyMbin2Binary(badBin);
  assert.equal(ver.valid, false);
  assert.ok(ver.errors.some((e) => e.includes('self-loop')));
  assert.equal(MBIN2_HEADER_BYTES, 28);
  assert.equal(MBIN2_MAGIC[0], 0x4d);
  assert.equal(MBIN2_VERSION, 2);
  assert.equal(MBIN2_OPCODES.HALT, 63);
});
