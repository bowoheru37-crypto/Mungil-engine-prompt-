import assert from 'node:assert/strict';
import test from 'node:test';

import { parseGamePromptIntentV2 } from '../engine/binaryFoundation.ts';
import { forgeCompleteGamePackage } from '../engine/gameForgePipeline.ts';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions.ts';

const cases: Array<[string, string]> = [
  ['side scrolling platform game with jumps', 'platformer'],
  ['isometric puzzle maze with switches', 'puzzle'],
  ['3D metroidvania with ability gated ruins', 'metroidvania'],
  ['Mode 7 kart racing on a highway', 'racing'],
  ['space shooter with blasters', 'shooter'],
  ['danmaku bullet hell with radial curtains', 'bullet_hell'],
  ['procedural roguelike dungeon run', 'roguelike'],
  ['survive the night patrol with scarce resources', 'survival'],
  ['1v1 arena fighter with combos', 'fighter'],
  ['interactive logic puzzle with blocks', 'puzzle'],
  ['branching visual novel with dialogue choices', 'visual_novel'],
  ['tower defense with turrets and waves', 'tower_defense'],
  ['idle incremental coin clicker', 'idle'],
  ['three lane rhythm game with beatmap', 'rhythm'],
  ['AI arena co-op companion battle', 'ai_arena'],
  ['top down RPG quest in a dungeon', 'rpg'],
  ['3D balapan mobil dengan drift di jalan raya', 'racing'],
  ['teka-teki isometrik dengan sakelar', 'puzzle'],
  ['game bertahan hidup saat malam', 'survival'],
  ['menara pertahanan dengan turret dan gelombang musuh', 'tower_defense'],
  ['novel visual dengan pilihan dialog', 'visual_novel'],
  ['permainan ritme dengan ketukan musik', 'rhythm'],
  ['pertarungan arena satu lawan satu', 'fighter'],
  ['penembak luar angkasa dengan senjata', 'shooter'],
  ['hujan peluru dan pola danmaku', 'bullet_hell'],
  ['game klik otomatis inkremental', 'idle'],
  ['permainan peran RPG dengan misi', 'rpg'],
];

test('prompt intent recognizes all supported genre families without broad-keyword collisions', () => {
  for (const [prompt, expected] of cases) {
    assert.equal(parseGamePromptIntentV2(prompt).genreId, expected, prompt);
  }
});

test('every supported genre receives a non-generic GDD loop and three named objectives', () => {
  for (const [prompt, expected] of cases) {
    const forged = forgeCompleteGamePackage(9001, prompt, DEFAULT_PROMPT_TRAITS);
    assert.equal(forged.blueprint.genreId, expected, prompt);
    assert.equal(forged.gdd.scenePlan.length, 3, prompt);
    assert.ok(forged.gdd.coreLoop.length > 40, prompt);
    assert.ok(forged.gdd.scenePlan.every((scene) => scene.name.includes(forged.blueprint.title)), prompt);
    assert.ok(!forged.gdd.coreLoop.includes('Explore the 2.5D play space'), prompt);
  }
});

test('unsupported online and rendered-media requests are disclosed in the generated GDD', () => {
  const forged = forgeCompleteGamePackage(
    9876,
    '3D racing game with online multiplayer, cinematic video cutscenes and voice narration',
    DEFAULT_PROMPT_TRAITS
  );
  assert.ok(forged.gdd.warnings?.some((warning) => warning.includes('Online multiplayer is not connected')));
  assert.ok(forged.gdd.warnings?.some((warning) => warning.includes('Video output is currently')));
  assert.ok(forged.gdd.warnings?.some((warning) => warning.includes('Voice/dubbing output is a plan only')));
});

test('unrecognized genres are flagged as fallback instead of silently claiming prompt fidelity', () => {
  const prompt = 'A peaceful city builder with farms, roads and resource management';
  const intent = parseGamePromptIntentV2(prompt);
  const forged = forgeCompleteGamePackage(4321, prompt, DEFAULT_PROMPT_TRAITS);

  assert.equal(intent.genreResolution, 'fallback');
  assert.ok(intent.warnings?.some((warning) => warning.includes('Platformer is only a fallback')));
  assert.ok(forged.gdd.warnings?.some((warning) => warning.includes('No supported genre was recognized')));
});

test('racing prompts produce a truthful 2.5D lane-runner plan rather than a fabricated vehicle simulator', () => {
  const forged = forgeCompleteGamePackage(123456, 'Mode-7 kart racing on a highway', DEFAULT_PROMPT_TRAITS);
  assert.equal(forged.blueprint.genreId, 'racing');
  assert.equal(forged.blueprint.simKind, 'runner');
  assert.equal(forged.blueprint.renderMode, '2.5D');
  assert.equal(forged.gdd.primaryDimension, '2.5D');
  assert.match(forged.gdd.coreLoop, /3-lane Mode-7 sprint/);
  assert.ok(forged.gdd.mechanics.some((item) => item.includes('vehicle dynamics')));
  assert.match(forged.gdd.hudSpec.layoutPreset, /Mode-7 Race HUD/);
  assert.match(forged.blueprint.levelQuests[0].objective, /three-lane sprint/);
  assert.equal(forged.blueprint.rules.length, 0);
});

test('performance report does not claim synthetic batching, mesh decimation, RAM caps or device verification', () => {
  const forged = forgeCompleteGamePackage(2468, 'pixel platformer with a forest map', DEFAULT_PROMPT_TRAITS);
  const report = forged.gdd.optimization;
  const estimatedTriangles = forged.blueprint.prefabs.reduce((sum, prefab) => sum + prefab.triCount, 0);

  assert.equal(report.measurementStatus, 'not_measured');
  assert.equal(report.metricsAreEstimates, true);
  assert.equal(report.zeroGcVerified, false);
  assert.equal(report.withinItelA70Budget, false);
  assert.equal(report.optimizationScore, 0);
  assert.equal(report.afterDrawCalls, forged.blueprint.budgetReport.drawCallsEst);
  assert.equal(report.afterHeroTris, estimatedTriangles);
  assert.equal(forged.blueprint.budgetReport.trisEst, estimatedTriangles);
  assert.equal(forged.blueprint.budgetReport.passesA70, false);
  assert.ok(report.notes?.some((note) => note.includes('physical low-end Android')));
});

test('identical prompt and explicit seed replay identically; a new seed changes generated output', () => {
  const prompt = 'pixel-art platformer with a forest map and jumping';
  const a = forgeCompleteGamePackage(777, prompt, DEFAULT_PROMPT_TRAITS);
  const replay = forgeCompleteGamePackage(777, prompt, DEFAULT_PROMPT_TRAITS);
  const varied = forgeCompleteGamePackage(778, prompt, DEFAULT_PROMPT_TRAITS);
  assert.deepEqual(a.blueprint, replay.blueprint);
  assert.deepEqual(a.hero, replay.hero);
  assert.notEqual(a.blueprint.seed, varied.blueprint.seed);
  assert.notDeepEqual(a.hero, varied.hero);
});
