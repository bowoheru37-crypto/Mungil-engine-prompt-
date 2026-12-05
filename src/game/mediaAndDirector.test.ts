import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileCustomFeaturePrompt,
  evaluateConditionalDubbing,
  forgeCompleteGamePackage,
} from '../engine/gameForgePipeline';
import {
  buildGlbBinary,
  FANTASY_VFX_SHADER_PRESETS,
  inspectAudioBinaryHeader,
  inspectImageBinaryHeader,
  inspectVideoBinaryHeader,
  motionCurveToMovementStates,
  parseGlbBinary,
  parsePlyAsciiToMesh,
  parseStlToMesh,
  sliceSpriteSheetRgba,
  svgTextToSpriteAnalysis,
  synthesizeWavBytes,
} from '../engine/mediaProcessors';
import { parseTop50EngineProject, TOP_50_GAME_ENGINES } from '../engine/top50Engines';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions';
import { importUniversalAssetBytes, importUniversalAssetText } from '../engine/universalAssetImporter';

test('Top 50 game engine catalog contains 50 unique entries and parses multi-engine formats', () => {
  assert.equal(TOP_50_GAME_ENGINES.length, 50);
  const ranks = new Set(TOP_50_GAME_ENGINES.map((e) => e.rank));
  assert.equal(ranks.size, 50);

  const godot = parseTop50EngineProject(
    'project.godot',
    '[application]\nconfig/name="Aurora Knight"\n[node name="Player"]\n[node name="Enemy"]\n'
  );
  assert.equal(godot.ok, true);
  assert.equal(godot.engineId, 'godot');
  assert.equal(godot.projectTitle, 'Aurora Knight');

  const unity = parseTop50EngineProject(
    'Dungeon.unity',
    '%YAML 1.1\n--- !u!1 &100\nGameObject:\n  m_Name: DawnHero\n--- !u!1 &101\nGameObject:\n  m_Name: SlimeBoss\n'
  );
  assert.equal(unity.ok, true);
  assert.equal(unity.engineId, 'unity');

  const unreal = parseTop50EngineProject(
    'SkyCitadel.uproject',
    JSON.stringify({ EngineAssociation: '5.4', Description: 'Sky Citadel 3D Action' })
  );
  assert.equal(unreal.ok, true);
  assert.equal(unreal.engineId, 'unreal');

  const gdev = parseTop50EngineProject(
    'game.gdevelop.json',
    JSON.stringify({ properties: { name: 'GDev Hero' }, layouts: [{ name: 'Stage1', instances: [{ name: 'P1' }] }] })
  );
  assert.equal(gdev.ok, true);
  assert.equal(gdev.engineId, 'gdevelop');

  const ikemen = parseTop50EngineProject(
    'ryu_kfm.def',
    '[Info]\nname = "Kung Fu Guardian"\nauthor = "Mungil"\n'
  );
  assert.equal(ikemen.ok, true);
  assert.equal(ikemen.engineId, 'ikemen_go');
  assert.equal(ikemen.genreId, 'brawler');

  const renpy = parseTop50EngineProject(
    'script.rpy',
    'define e = Character("Eileen")\nlabel start:\n  e "Welcome to Dawn Academy!"\n'
  );
  assert.equal(renpy.ok, true);
  assert.equal(renpy.engineId, 'renpy');
  assert.equal(renpy.genreId, 'visual_novel');

  const pico8 = parseTop50EngineProject(
    'celeste.p8',
    'pico-8 cartridge // http://www.pico-8.com\nversion 41\n__lua__\nfunction _init() end\n'
  );
  assert.equal(pico8.ok, true);
  assert.equal(pico8.engineId, 'pico8');

  const rpgMaker = parseTop50EngineProject(
    'Map001.json',
    JSON.stringify({ displayName: 'Crystal Town', events: [null, { id: 1, name: 'Elder' }] })
  );
  assert.equal(rpgMaker.ok, true);
  assert.equal(rpgMaker.engineId, 'rpg_maker_mz');
  assert.equal(rpgMaker.genreId, 'rpg');
});

test('3D GLB roundtrip, decimation to <= 800 tris, STL, and PLY importers enforce Itel A70 budget', () => {
  // Build high-poly mesh (> 900 tris) and roundtrip via binary .glb
  const vertices = [];
  const triangles = [];
  for (let i = 0; i < 950; i++) {
    const base = vertices.length;
    vertices.push({ x: i * 0.01, y: 0, z: 0 });
    vertices.push({ x: i * 0.01 + 0.2, y: 0.4, z: 0 });
    vertices.push({ x: i * 0.01 + 0.1, y: 0, z: 0.3 });
    triangles.push({ a: base, b: base + 1, c: base + 2, color: '#38bdf8' });
  }
  const glbBytes = buildGlbBinary({
    seed: 12,
    prompt: 'HighPoly',
    title: 'HighPolyRelic',
    archetype: 'prop',
    shaderTag: 'ForwardMobile_LambertFog',
    atlasBudget: '1024x1024 ASTC-6x6 (1 active)',
    blobShadow: true,
    vertices,
    triangles,
    lodCounts: { lod0: 950, lod1: 450, lod2: 200 },
    triBudgetLimit: 800,
    drawCallsEst: 1,
    repoPluginId: 'gh_tripo_sr',
    objText: '',
    gltfJson: '',
  });
  const parsedGlb = parseGlbBinary(glbBytes, 'HighPolyRelic');
  assert.equal(parsedGlb.ok, true);
  assert.equal(parsedGlb.originalTris, 950);
  assert.ok((parsedGlb.mesh?.triangles.length ?? 999) <= 800);
  assert.equal(parsedGlb.mesh?.conversion?.autoConvertedForA70, true);

  const importedGlb = importUniversalAssetBytes('relic.glb', glbBytes);
  assert.equal(importedGlb.ok, true);
  assert.equal(importedGlb.kind, 'glb');
  assert.equal(importedGlb.withinBudget, true);

  const asciiStl = `solid prism
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 1 0 0
      vertex 0 1 0
    endloop
  endfacet
  endsolid prism`;
  const stlRes = parseStlToMesh(asciiStl, 'Prism');
  assert.equal(stlRes.ok, true);
  assert.equal(stlRes.mesh?.triangles.length, 1);

  const asciiPly = `ply
format ascii 1.0
element vertex 3
property float x
property float y
property float z
element face 1
property list uchar int vertex_indices
end_header
0 0 0
1 0 0
0 1 1
3 0 1 2`;
  const plyRes = parsePlyAsciiToMesh(asciiPly, 'TrianglePly');
  assert.equal(plyRes.ok, true);
  assert.equal(plyRes.mesh?.triangles.length, 1);
});

test('Images (PNG, WebP, SVG + XSS guard, Sprite Sheet slicer), Audio (OGG, MP3, WAV synth), and Video motion extraction work cleanly', () => {
  // Minimal valid PNG header (24+ bytes)
  const pngBytes = new Uint8Array(32);
  pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  pngBytes[19] = 64; // width = 64
  pngBytes[23] = 32; // height = 32
  pngBytes[25] = 6; // RGBA
  const pngInfo = inspectImageBinaryHeader(pngBytes, 'hero.png');
  assert.equal(pngInfo.ok, true);
  assert.equal(pngInfo.format, 'png');
  assert.equal(pngInfo.width, 64);
  assert.equal(pngInfo.height, 32);
  assert.equal(pngInfo.hasAlpha, true);

  // Minimal RIFF WEBP VP8X header
  const webpBytes = new Uint8Array(32);
  webpBytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  webpBytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  webpBytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  webpBytes[24] = 47; // width = 48
  webpBytes[27] = 47; // height = 48
  const webpInfo = inspectImageBinaryHeader(webpBytes, 'tile.webp');
  assert.equal(webpInfo.ok, true);
  assert.equal(webpInfo.format, 'webp');
  assert.equal(webpInfo.width, 48);

  const svgSafe = svgTextToSpriteAnalysis(
    '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#38bdf8"/><rect x="10" y="10" width="8" height="8" fill="#fde047"/></svg>',
    'OrbIcon'
  );
  assert.equal(svgSafe.ok, true);
  assert.equal(svgSafe.shapeCount, 2);
  assert.ok(svgSafe.analysis.solidCount > 10);

  const svgUnsafe = importUniversalAssetText('evil.svg', '<svg><script>alert(1)</script></svg>');
  assert.equal(svgUnsafe.ok, false);

  // Sprite sheet 2x2 slice
  const sheetRgba = new Uint8ClampedArray(32 * 32 * 4).fill(200);
  const sliced = sliceSpriteSheetRgba(sheetRgba, 32, 32, 2, 2, 'pixel', 'HeroSheet');
  assert.equal(sliced.frameCount, 4);
  assert.equal(sliced.frameWidth, 16);

  // Audio synthesis & header inspection
  const wavBytes = synthesizeWavBytes({
    seed: 11,
    name: 'Slash',
    wave: 'sawtooth',
    freqStart: 420,
    freqEnd: 140,
    durationSec: 0.2,
    volume: 0.2,
  });
  const wavInfo = inspectAudioBinaryHeader(wavBytes, 'slash.wav', 'sfx');
  assert.equal(wavInfo.ok, true);
  assert.equal(wavInfo.format, 'wav');

  const oggHeader = new Uint8Array(48);
  oggHeader.set([0x4f, 0x67, 0x67, 0x53], 0); // OggS
  const oggInfo = inspectAudioBinaryHeader(oggHeader, 'bgm.ogg', 'bgm');
  assert.equal(oggInfo.ok, true);
  assert.equal(oggInfo.format, 'ogg');

  // Video binary sniffing + motion state extraction
  const mp4Bytes = new Uint8Array(32);
  mp4Bytes.set([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32], 0);
  const mp4Info = inspectVideoBinaryHeader(mp4Bytes, 'combo.mp4');
  assert.equal(mp4Info.ok, true);
  assert.equal(mp4Info.format, 'mp4');

  const motion = motionCurveToMovementStates([0.05, 0.25, 0.45, 0.65, 0.9], 'combo.mp4');
  assert.deepEqual(motion.generatedStates, ['idle', 'walk', 'jump', 'dash', 'attack']);
  assert.ok(FANTASY_VFX_SHADER_PRESETS.length >= 5);
});

test('AI Director generates unique games for identical prompts and applies conditional dubbing accurately', () => {
  const prompt = 'Anime shadow ninja fighting ancient guardian bosses in floating dawn citadel';
  const pkgA = forgeCompleteGamePackage(1101, prompt, DEFAULT_PROMPT_TRAITS);
  const pkgB = forgeCompleteGamePackage(7723, prompt, DEFAULT_PROMPT_TRAITS);

  assert.notEqual(pkgA.blueprint.title, pkgB.blueprint.title);
  assert.notEqual(pkgA.directorPlan.storyPlot, pkgB.directorPlan.storyPlot);
  assert.equal(pkgA.directorPlan.dubbingRequired, true);

  const arcadeDub = evaluateConditionalDubbing('fast endless runner dodge blocks no voice', 'runner');
  assert.equal(arcadeDub.required, false);

  const storyDub = evaluateConditionalDubbing('narrative RPG quest with boss dialogue cutscene', 'rpg');
  assert.equal(storyDub.required, true);

  const mod = compileCustomFeaturePrompt('Add moon low gravity jump, turbo dash speed, fire shader, and voice dub', DEFAULT_PROMPT_TRAITS);
  assert.ok(mod.speedMulDelta > 0);
  assert.ok(mod.gravityMulDelta < 0);
  assert.equal(mod.dubbingEnabled, true);
  assert.ok(mod.rules.length > 0);
  assert.ok(mod.bytecodeScript.length > 0);
});
