import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FREE_ASSET_CATALOG,
  filterFreeAssets,
  matchFreeAssetsForPrompt,
  materializeFreeAsset,
} from '../engine/freeAssetsCatalog';
import { forgeCompleteGamePackage } from '../engine/gameForgePipeline';
import { generateCharacter, generateMesh3DFromPrompt } from '../engine/generators';
import { buildAnatomicalHumanMeshData, computeSmoothVertexNormals } from '../engine/humanoid3d';
import { analyzeRgbaToStyledAsset, imageAnalysisToCharacterSpec } from '../engine/imageToAsset';
import { buildGlbBinary, parseGlbBinary, svgTextToSpriteAnalysis } from '../engine/mediaProcessors';
import { SPACE3D_CONSTANTS } from '../engine/qolbuSpace3d';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions';

test('anatomical 3D human mesh adheres to Itel A70 <= 800 tris, 7.5-head proportions, and Mixamo bone hierarchy', () => {
  const dna = { ...generateCharacter(707, '3D-Stack', 'Knight', undefined, 'Dawn Paladin Knight'), bodyBuild: 'heroic' as const, headScale: 1.0 };
  const human = buildAnatomicalHumanMeshData(dna);

  assert.ok(human.triangles.length > 220, 'Expected detailed multi-part anatomical human triangles (>220)');
  assert.ok(
    human.triangles.length <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    `Expected <= ${SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT} tris for Itel A70, got ${human.triangles.length}`
  );

  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of human.vertices) {
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  assert.ok(minY >= -0.02 && minY <= 0.05, `Expected boots grounded near y=0, got ${minY}`);
  assert.ok(maxY >= 1.65, `Expected realistic standing human height >= 1.65m, got ${maxY}`);

  const boneNames = new Set(human.bonesHierarchy.map((b) => b.name));
  for (const required of ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg']) {
    assert.ok(boneNames.has(required), `Missing Mixamo standard bone: ${required}`);
  }

  const mesh3d = generateMesh3DFromPrompt(707, 'Dawn Paladin Knight', 'character', 'gh_tripo_sr', false);
  assert.ok(mesh3d.triangles.length > 220 && mesh3d.triangles.length <= 800);
});

test('GLB binary exporter emits NORMAL, COLOR_0, PBR material and roundtrips colors cleanly', () => {
  const mesh = generateMesh3DFromPrompt(909, 'Arcane Starlight Mage', 'character', 'gh_tripo_sr', false);
  const normals = computeSmoothVertexNormals(mesh.vertices, mesh.triangles);
  assert.equal(normals.length, mesh.vertices.length * 3);

  const glb = buildGlbBinary(mesh);
  assert.equal(glb.byteLength % 4, 0, 'GLB binary length must be 4-byte aligned');

  // Inspect JSON chunk to verify NORMAL, COLOR_0, and materials
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const jsonText = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)).trim();
  const doc = JSON.parse(jsonText);

  assert.equal(typeof doc.meshes[0].primitives[0].attributes.NORMAL, 'number');
  assert.equal(typeof doc.meshes[0].primitives[0].attributes.COLOR_0, 'number');
  assert.ok(Array.isArray(doc.materials) && doc.materials.length >= 1);

  const parsed = parseGlbBinary(glb, 'RoundtripHuman');
  assert.equal(parsed.ok, true);
  assert.ok(parsed.mesh);
  assert.equal(parsed.mesh.triangles.length, mesh.triangles.length);
  const uniqueColors = new Set(parsed.mesh.triangles.map((t) => t.color));
  assert.ok(uniqueColors.size > 1, 'Expected parsed GLB to preserve multiple COLOR_0 material colors');
});

test('Free CC0 asset catalog materializes 3D GLB, lossless 2D SVG, and Pixel sprites deterministically', () => {
  assert.ok(FREE_ASSET_CATALOG.length >= 8);
  assert.ok(filterFreeAssets('3d_glb').length >= 4);
  assert.ok(filterFreeAssets('2d_art').length >= 2);
  assert.ok(filterFreeAssets('pixel').length >= 2);

  const knightRes = materializeFreeAsset('quaternius_glb_knight');
  assert.ok(knightRes.character);
  assert.ok(knightRes.mesh3d && knightRes.mesh3d.triangles.length <= 800);
  assert.ok(knightRes.glbBytes && knightRes.glbBytes.byteLength > 1000);

  const svgRes = materializeFreeAsset('kenney_svg_vanguard');
  assert.ok(svgRes.character?.preserveOriginalGraphics);
  assert.ok(svgRes.character?.originalImageDataUrl?.startsWith('data:image/svg+xml'));

  const pixelRes = materializeFreeAsset('oga_pixel_ninja');
  assert.ok(pixelRes.sprite && pixelRes.sprite.size === 16);
  assert.ok(pixelRes.character);

  const promptMatches = matchFreeAssetsForPrompt('Cyberpunk neon runner katana', {
    ...DEFAULT_PROMPT_TRAITS,
    cameraPerspective: 'third_person',
  });
  assert.ok(promptMatches.length >= 1);
  assert.ok(promptMatches[0].id.includes('cyber') || promptMatches[0].dimension === '3D');
});

test('User uploaded raster and SVG character graphics preserve exact shape & DataURL when preserveOriginalGraphics is active', () => {
  const rgba = new Uint8ClampedArray(64 * 32 * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 64;
    rgba[i + 1] = 200;
    rgba[i + 2] = 255;
    rgba[i + 3] = 255;
  }
  const fakeDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const analysis = analyzeRgbaToStyledAsset(rgba, 64, 32, {
    resolution: 24,
    styleId: 'anime',
    title: 'WidePortraitHero',
    originalImageDataUrl: fakeDataUrl,
    originalWidth: 64,
    originalHeight: 32,
  });

  assert.equal(analysis.originalImageDataUrl, fakeDataUrl);
  assert.equal(analysis.originalWidth, 64);
  assert.equal(analysis.originalHeight, 32);

  const exactChar = imageAnalysisToCharacterSpec(analysis, '3D-Stack');
  assert.equal(exactChar.customUploadAvatar, true);
  assert.equal(exactChar.preserveOriginalGraphics, true);
  assert.equal(exactChar.originalImageDataUrl, fakeDataUrl);
  assert.equal(exactChar.originalWidth, 64);
  assert.equal(exactChar.originalHeight, 32);

  const stylizedChar = imageAnalysisToCharacterSpec(analysis, '3D-Stack', { preserveOriginalGraphics: false });
  assert.equal(stylizedChar.preserveOriginalGraphics, false);
  assert.equal(stylizedChar.originalImageDataUrl, undefined);

  const svgOk = svgTextToSpriteAnalysis(
    '<svg viewBox="0 0 120 160" xmlns="http://www.w3.org/2000/svg"><circle cx="60" cy="40" r="24" fill="#38bdf8"/></svg>',
    'CustomHeroSVG'
  );
  assert.equal(svgOk.ok, true);
  assert.equal(svgOk.width, 120);
  assert.equal(svgOk.height, 160);
  assert.ok(svgOk.analysis.originalImageDataUrl?.startsWith('data:image/svg+xml;charset=utf-8,'));

  const svgBlocked = svgTextToSpriteAnalysis('<svg><script>alert(1)</script></svg>', 'BadSVG');
  assert.equal(svgBlocked.ok, false);
});

test('forgeCompleteGamePackage includes CC0 free asset references alongside unique prompt design', () => {
  const pkg = forgeCompleteGamePackage(1234, '3D knight dragon citadel quest');
  assert.ok(
    pkg.directorPlan.audiovisualAssetRefs.some((line) => line.startsWith('CC0 ')),
    'Expected directorPlan.audiovisualAssetRefs to include matched CC0 free asset references'
  );
});
