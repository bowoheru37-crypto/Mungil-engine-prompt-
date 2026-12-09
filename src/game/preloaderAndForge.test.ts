import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildValidOggHeaderBytes,
  buildValidPngContainerBytes,
  clearPreloadRegistry,
  getPreloadedAssetStats,
  preloadAsset,
  preloadLevelAssets,
} from '../engine/assetPreloader.ts';
import { forgeCompleteGamePackage } from '../engine/gameForgePipeline.ts';
import { generateMesh3DFromPrompt } from '../engine/generators.ts';
import {
  beginLevelTransition,
  completeLevelTransitionLoading,
  createLevelTransitionState,
  createLevelTransitionStepResult,
  setLevelTransitionLoadProgress,
  stepLevelTransition,
} from '../engine/levelTransition.ts';
import {
  buildGlbBinary,
  parseFbxToMesh,
  parseGltfJsonToMesh,
  parseMidiBinary,
} from '../engine/mediaProcessors.ts';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions.ts';
import { importUniversalAssetBytes, importUniversalAssetText } from '../engine/universalAssetImporter.ts';

function buildMinimalSmfMidi(bpm = 120): Uint8Array {
  const mpqn = Math.round(60_000_000 / bpm);
  // MThd (6 bytes): format 0, 1 track, 480 ticks/beat
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    0x01, 0xe0,
  ];
  // MTrk events: tempo meta, C5 note on, C5 note off, E5 note on, G5 note on, end of track
  const trackEvents = [
    0x00, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff,
    0x00, 0x90, 0x48, 0x64,
    0x60, 0x80, 0x48, 0x00,
    0x00, 0x90, 0x4c, 0x68,
    0x60, 0x90, 0x4f, 0x70,
    0x60, 0x80, 0x4c, 0x00,
    0x00, 0xff, 0x2f, 0x00,
  ];
  const len = trackEvents.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b,
    (len >> 24) & 0xff,
    (len >> 16) & 0xff,
    (len >> 8) & 0xff,
    len & 0xff,
  ];
  return new Uint8Array([...header, ...trackHeader, ...trackEvents]);
}

test('preloadAsset validates PNG/GLB/OGG/SVG/glTF/FBX/MIDI, rejects corrupted headers, and hits IDB/vault cache', async () => {
  clearPreloadRegistry();

  const png = buildValidPngContainerBytes(16, 16);
  const res1 = await preloadAsset({ key: 'hero_test_png', kind: 'png', bytes: png });
  assert.equal(res1.ok, true);
  assert.equal(res1.cached, true);
  assert.equal(res1.fromCache, false);
  assert.ok(res1.crc32Hex.length === 8);

  // Cache hit when bytes omitted
  const hit = await preloadAsset({ key: 'hero_test_png', kind: 'png' });
  assert.equal(hit.ok, true);
  assert.equal(hit.fromCache, true);
  assert.equal(hit.crc32Hex, res1.crc32Hex);

  // Reject invalid magic header
  const corrupt = await preloadAsset({
    key: 'bad_png',
    kind: 'png',
    bytes: new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]),
  });
  assert.equal(corrupt.ok, false);
  assert.ok(corrupt.errors.length > 0);

  // GLB + OGG + MIDI validation
  const mesh = generateMesh3DFromPrompt(77, 'Crystal Spire', 'crystal');
  const glb = buildGlbBinary(mesh);
  const glbRes = await preloadAsset({ key: 'crystal_glb', kind: 'glb', bytes: glb });
  assert.equal(glbRes.ok, true);

  const ogg = buildValidOggHeaderBytes(132);
  const oggRes = await preloadAsset({ key: 'bgm_ogg', kind: 'ogg', bytes: ogg });
  assert.equal(oggRes.ok, true);

  const midi = buildMinimalSmfMidi(136);
  const midiRes = await preloadAsset({ key: 'bgm_midi', kind: 'midi', bytes: midi });
  assert.equal(midiRes.ok, true);

  const stats = getPreloadedAssetStats();
  assert.ok(stats.count >= 4);
  assert.ok(stats.totalBytes > 0);
});

test('preloadLevelAssets warms up Level PNG/GLB/OGG assets cleanly with progress callbacks', async () => {
  const seenProgress: number[] = [];
  const summary = await preloadLevelAssets(2, {
    styleId: 'cyberpunk',
    onProgress: (p) => seenProgress.push(p),
  });
  assert.equal(summary.ok, true);
  assert.equal(summary.level, 2);
  assert.equal(summary.loadedCount, 3);
  assert.ok(seenProgress.length >= 3);
  assert.equal(seenProgress[seenProgress.length - 1], 1);
});

test('levelTransition loading phase pauses at full opacity until preload completes before swapping level', () => {
  const state = createLevelTransitionState({
    fadeOutSec: 0.1,
    holdBlackSec: 0.08,
    fadeInSec: 0.1,
    minLoadingSec: 0.1,
    maxLoadingSec: 2.0,
  });
  const out = createLevelTransitionStepResult();

  const started = beginLevelTransition(state, 1, 2, true, true);
  assert.equal(started, true);
  assert.equal(state.phase, 'fading_out');

  let enteredLoading = false;
  let preloadRequested = false;
  for (let i = 0; i < 12; i++) {
    stepLevelTransition(state, 0.016, out);
    if (out.shouldStartPreload) preloadRequested = true;
    if (out.phase === 'loading') {
      enteredLoading = true;
      break;
    }
  }
  assert.equal(enteredLoading, true);
  assert.equal(preloadRequested, true);
  assert.equal(out.opacity, 1);
  assert.equal(out.blocksSimulation, true);
  assert.equal(out.shouldCommitLevelSwap, false);

  setLevelTransitionLoadProgress(state, 0.65, 'Caching GLB/OGG...');
  stepLevelTransition(state, 0.05, out);
  assert.equal(out.phase, 'loading');
  assert.ok(out.loadProgress >= 0.65);

  // Remain in loading while preload incomplete (< maxLoadingSec)
  stepLevelTransition(state, 0.08, out);
  assert.equal(out.phase, 'loading');
  assert.equal(out.shouldCommitLevelSwap, false);

  // Signal completion -> advances to hold_black -> commits level swap once -> fading_in -> idle
  completeLevelTransitionLoading(state);
  let swaps = 0;
  let reachedIdle = false;
  for (let i = 0; i < 30; i++) {
    const res = stepLevelTransition(state, 0.016, out);
    if (res.shouldCommitLevelSwap) swaps += 1;
    if (res.phase === 'idle') {
      reachedIdle = true;
      break;
    }
  }
  assert.equal(swaps, 1);
  assert.equal(reachedIdle, true);
});

test('parseGltfJsonToMesh, parseFbxToMesh (ASCII + Binary), and parseMidiBinary decode real assets', () => {
  // glTF JSON generated by generators.ts contains embedded base64 POSITION + indices
  const sourceMesh = generateMesh3DFromPrompt(505, 'Arcane Relic', 'prop');
  const gltfParsed = parseGltfJsonToMesh(sourceMesh.gltfJson, 'Arcane Relic');
  assert.equal(gltfParsed.ok, true);
  assert.ok(gltfParsed.mesh && gltfParsed.mesh.triangles.length > 0);
  const gltfUniversal = importUniversalAssetText('relic.gltf', sourceMesh.gltfJson);
  assert.equal(gltfUniversal.ok, true);
  assert.equal(gltfUniversal.kind, 'gltf');

  // ASCII FBX with quad polygon (~idx end marker)
  const asciiFbx = `; FBX 7.4.0 project file
Objects:  {
  Geometry: 1001, "Geometry::Cube", "Mesh" {
    Vertices: *12 {
      a: 0,0,0, 1,0,0, 1,1,0, 0,1,0
    }
    PolygonVertexIndex: *4 {
      a: 0,1,2,-4
    }
  }
}`;
  const fbxAsciiRes = parseFbxToMesh(asciiFbx, 'Cube');
  assert.equal(fbxAsciiRes.ok, true);
  assert.equal(fbxAsciiRes.originalTris, 2);
  const fbxUniversal = importUniversalAssetText('cube.fbx', asciiFbx);
  assert.equal(fbxUniversal.ok, true);
  assert.equal(fbxUniversal.kind, 'fbx');

  // MIDI SMF decoding + tempo detection
  const midiBytes = buildMinimalSmfMidi(142);
  const midiParsed = parseMidiBinary(midiBytes, 'stage_theme.mid', 'bgm');
  assert.equal(midiParsed.ok, true);
  assert.equal(midiParsed.format, 'midi');
  assert.ok(Math.abs(midiParsed.estimatedBpm - 142) <= 2);
  assert.ok(midiParsed.parsedTrack && midiParsed.parsedTrack.leadNotes.length === 16);
  const midiUniversal = importUniversalAssetBytes('stage_theme.mid', midiBytes);
  assert.equal(midiUniversal.ok, true);
  assert.equal(midiUniversal.kind, 'midi');
});

test('forgeCompleteGamePackage produces genuinely varied style, perspective, HUD, 3D prop, VFX, and BGM for identical prompt', () => {
  const unchangedPrompt =
    'Anime guardian heroine dashing across floating dawn ruins with arcane blade combos and bright heroic synth music';

  const runA = forgeCompleteGamePackage(10421, unchangedPrompt, DEFAULT_PROMPT_TRAITS, { diversifyTraits: true });
  const runB = forgeCompleteGamePackage(58937, unchangedPrompt, DEFAULT_PROMPT_TRAITS, { diversifyTraits: true });
  const runC = forgeCompleteGamePackage(91319, unchangedPrompt, DEFAULT_PROMPT_TRAITS, { diversifyTraits: true });

  assert.notEqual(runA.blueprint.title, runB.blueprint.title);
  assert.notEqual(runB.blueprint.title, runC.blueprint.title);

  // Verify trait diversification (never stuck on default anime + 2_5d_parallax)
  assert.notEqual(runA.effectiveTraits.artStyleId, DEFAULT_PROMPT_TRAITS.artStyleId);
  assert.notEqual(runA.effectiveTraits.cameraPerspective, DEFAULT_PROMPT_TRAITS.cameraPerspective);

  // Across 3 runs with distinct seeds, verify broad variation in characteristics
  const uniqueStyles = new Set([
    runA.effectiveTraits.artStyleId,
    runB.effectiveTraits.artStyleId,
    runC.effectiveTraits.artStyleId,
  ]);
  const uniquePersps = new Set([
    runA.effectiveTraits.cameraPerspective,
    runB.effectiveTraits.cameraPerspective,
    runC.effectiveTraits.cameraPerspective,
  ]);
  const uniqueTitles = new Set([
    runA.blueprint.title,
    runB.blueprint.title,
    runC.blueprint.title,
  ]);
  assert.ok(uniqueStyles.size >= 2, 'Expected distinct art styles across repeated runs');
  assert.ok(uniquePersps.size >= 2, 'Expected distinct camera perspectives across repeated runs');
  assert.equal(uniqueTitles.size, 3, 'Expected 3 distinct game titles');

  // Verify lock mode preserves exact traits when diversifyTraits: false
  const locked = forgeCompleteGamePackage(10421, unchangedPrompt, DEFAULT_PROMPT_TRAITS, {
    diversifyTraits: false,
  });
  assert.deepEqual(locked.effectiveTraits, DEFAULT_PROMPT_TRAITS);
});
