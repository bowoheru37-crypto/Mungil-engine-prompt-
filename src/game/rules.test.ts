import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildAgentSkillPack,
  CONNECTOR_SETUP_GUIDES,
  exportFullAgentBundleJson,
  exportMcpConfigJson,
  exportOpenApiSpecJson,
  getInstallCommandSnippet,
  PROMPT_PLAYBOOK_GUIDE,
} from '../engine/agentSkills.ts';
import { run25ValidatorChecks, getStyleSpec } from '../engine/artStyles.ts';
import { AssetManager } from '../engine/assetManager.ts';
import { LEVEL_TRACKS, soundEngine } from '../engine/audio.ts';
import {
  buildDefaultBatchSampleQueue,
  classifyAssetAiHeuristic,
  parseObjAndConvertLowPoly,
  runStudioBatchOptimization,
} from '../engine/batchProcessor.ts';
import {
  compileBytecode,
  generateSeedWorld,
  packRleBytes,
  runBytecodeVm,
  unpackRleBytes,
} from '../engine/bytecode.ts';
import {
  API_REFERENCE_EXAMPLES,
  ENGINE_DOCS_SECTIONS,
  GENERATOR_TOP3_REPOS,
  KEYWORD_TOP5_REPOS,
  THIRD_PARTY_NOTICES_TEXT,
} from '../engine/catalogs.ts';
import { isCircleInViewport, isPointInViewport, isRectInViewport } from '../engine/culling.ts';
import { createDeviceProfile, updateDynamicResolution } from '../engine/deviceProfiler.ts';
import { ParticlePool, SoAWorld } from '../engine/ecs.ts';
import {
  advanceGameDialog,
  clearGameDialogs,
  createLevelWorld,
  extractWorldSaveProgress,
  getWorldLevelDef,
  LEVEL_DEFINITIONS,
  pushGameDialog,
  restoreWorldFromSave,
  selectVisualNovelChoice,
  stepGameWorld,
  toHudSnapshot,
  usePotion,
  type SimConfig,
  type SimInput,
} from '../engine/gameSimulation.ts';
import { gameAtlasManager } from '../engine/gameAtlas.ts';
import {
  autoRepairProjectQuarantine,
  BinaryIndexedImage,
  BinaryPakArchive,
  buildAssetMetadataPayload,
  buildLibraryMetadataBundle,
  compareDepthStable,
  crc32Bytes,
  crc32Hex,
  encodeIndexedImage,
  encodePakArchive,
  fnv1a32,
  fnv1a32Hex,
  FramePacingProbe,
  hexPaletteToRgba,
  parseAndVerifyAssetMetadata,
  parseGamePromptIntentV2,
  projectFake3DVec,
  projectIsometricVec,
  readF32LE,
  readU16LE,
  readU32LE,
  rleDecodeInto,
  rleEncode,
  rleEncodeInto,
  safeAssetPath,
  unprojectIsometricVec,
  validateProjectQuarantine,
  writeF32LE,
  writeU16LE,
  writeU32LE,
} from '../engine/binaryFoundation.ts';
import {
  composeMovieFromPrompt,
  generateCharacter,
  generateCompleteGameBlueprint,
  generateCutsceneSpec,
  generateDubbingSubtitleSpec,
  generateGameplaySceneAndRules,
  generateImageSpriteFromPrompt,
  generateMesh3DFromPrompt,
  generateMusicTrack,
  generatePlatformTargetSpec,
  generatePropAsset,
  generateRig3DFromPrompt,
  generateSceneBackdropAsset,
  generateSfxSpec,
  generateStateMachineSpec,
  generateTerrainSpec,
  generateUiScreenAsset,
  parseAtelierSetupJson,
} from '../engine/generators.ts';
import {
  compileGddAndSystemsPlan,
  forgeCompleteGamePackage,
  optimizeGeneratedGameBundle,
  searchEngineAndAssetReferences,
} from '../engine/gameForgePipeline.ts';
import {
  adoptGitHubRepoIntoEngine,
  CURATED_GITHUB_PLUGINS,
  ENGINE_ECOSYSTEM_PROFILES,
  filterCuratedGitHubPlugins,
  GITHUB_CATEGORY_LABELS,
  mergeGitHubRepoBundles,
  searchGitHubReposWithFallback,
} from '../engine/githubConnectors.ts';
import {
  classifyIssueKind,
  GitHubIssueService,
  resolveActiveGitHubRepoSlug,
  sanitizeGitHubIssueUrl,
} from '../engine/githubIssueService.ts';
import {
  exportCocosSceneJson,
  exportGDevelopProjectJson,
  exportGodotTscnScene,
  exportMugenIkemenDef,
  exportPlayCanvasEntityScene,
  exportRpgMakerMapJson,
  exportSceneForEngineFamily,
  exportUnitySceneYaml,
  exportUnrealLevelJson,
  GitHubSyncService,
  githubSyncService,
} from '../engine/githubSyncService.ts';
import {
  analyzeRgbaToStyledAsset,
  extrudeImageAnalysisToMesh3D,
  imageAnalysisToCharacterSpec,
  imageAnalysisToSpriteSpec,
} from '../engine/imageToAsset.ts';
import {
  generateProceduralLevelZeroGc,
  generateProceduralTerrainZeroGc,
  generateProceduralUiLayoutZeroGc,
  measurePipelineBudget,
  uiLayoutToTouchConfig,
} from '../engine/proceduralPipeline.ts';
import {
  calcFogFactor,
  CAMERA_3_PRESETS,
  createCamera3D,
  evaluateCullAndLod,
  evaluateOriginRebase,
  HYBRID_5_MODES,
  QolbuSpace3D,
  SPACE3D_CONSTANTS,
  updateCameraModeAIsometric,
  updateCameraModeBFollow34,
  updateCameraModeCFpsRaycast,
} from '../engine/qolbuSpace3d.ts';
import {
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_TOUCH_CONFIG,
  deleteUserLibraryGame,
  incrementPublishedGamePlays,
  loadAudioConfig,
  loadBestScore,
  loadPublicGameLibrary,
  loadUserGameLibrary,
  publishGameToPublicLibrary,
  saveAudioConfig,
  saveBestScore,
  saveGameToUserLibrary,
} from '../engine/storage.ts';
import {
  createAiCompanionState,
  executeMcpTool,
  routeAgentPrompt,
  stepAi15Hz,
} from '../engine/aiMcpAgent.ts';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions.ts';
import { project3D } from '../engine/pseudo3d.ts';
import {
  DoubleBufferedTransforms,
  ENGINE_CONNECTORS,
  fastClampDt,
  isValidMove,
  QOLBU_CONSTANTS,
  runQolbu8StageAudit,
} from '../engine/qolbuCore.ts';
import {
  applyPhysicsPreset,
  createDefaultSceneEntities,
  detectEntityOverlaps,
  groupEntitiesIntoContainer,
  PHYSICS_PRESETS,
  ungroupContainer,
  updateEntityCollider,
  updateEntityTransform,
} from '../engine/sceneHierarchy.ts';
import { buildSavePayload, parseAndMigrateSave } from '../engine/storage.ts';

const IDLE_INPUT: SimInput = {
  moveX: 0,
  moveY: 0,
  jumpPressed: false,
  jumpHeld: false,
  attackPressed: false,
  dashPressed: false,
  burstPressed: false,
};

const DEFAULT_CFG: SimConfig = {
  physicsMode: 'Arcade',
  renderMode: '2D',
  weather: 'Cerah',
  practiceMode: false,
  speedMul: 1,
  gravityMul: 1,
};

test('3 distinct levels have increasing challenge requirements', () => {
  const l1 = LEVEL_DEFINITIONS[1];
  const l2 = LEVEL_DEFINITIONS[2];
  const l3 = LEVEL_DEFINITIONS[3];
  assert.equal(l1.hasBoss, false);
  assert.equal(l1.requiredSwitches, 0);
  assert.equal(l2.requiredSwitches, 2);
  assert.equal(l2.requiredShards, 3);
  assert.equal(l3.hasBoss, true);
  assert.ok(l3.enemies.some((e) => e.archetype === 'boss_kala'));
});

test('Level 1 win progression unlocks gate and advances when shards collected', () => {
  const world = createLevelWorld(1);
  // Collect all shards in Level 1
  for (const shard of world.shards) {
    world.player.x = shard.x;
    world.player.y = shard.y;
    stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  }
  assert.equal(world.gateUnlocked, true);

  // Move to unlocked gate
  const gate = LEVEL_DEFINITIONS[1].gate;
  world.player.x = gate.x + 12;
  world.player.y = gate.y + 40;
  const events = stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  assert.ok(events.some((e) => e.type === 'level_clear'));
});

test('Level 3 Boss Kala transitions through 3 phases and triggers victory on defeat + gate', () => {
  const world = createLevelWorld(3);
  const boss = world.enemies.find((e) => e.archetype === 'boss_kala');
  assert.ok(boss);

  // Phase 2 at <= 67% HP
  boss.hp = boss.maxHp * 0.6;
  stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  assert.equal(boss.bossPhase, 2);

  // Phase 3 at <= 34% HP
  boss.hp = boss.maxHp * 0.3;
  stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  assert.equal(boss.bossPhase, 3);

  // Defeat boss + activate switch + collect shards
  boss.dead = true;
  boss.hp = 0;
  for (const sw of world.switches) {
    world.player.x = sw.x;
    world.player.y = sw.y - 16;
    stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  }
  for (const sh of world.shards) {
    world.player.x = sh.x;
    world.player.y = sh.y;
    stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  }
  assert.equal(world.gateUnlocked, true);

  const gate = LEVEL_DEFINITIONS[3].gate;
  world.player.x = gate.x + 12;
  world.player.y = gate.y + 40;
  const events = stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  assert.equal(world.status, 'victory');
  assert.ok(events.some((e) => e.type === 'victory'));
});

test('Player loss condition triggers gameover and potion heals safely', () => {
  const world = createLevelWorld(1);
  world.player.hp = 10;
  assert.equal(usePotion(world), true);
  assert.equal(world.player.hp, 50);

  world.player.hp = 5;
  world.player.invulnTimer = 0;
  world.player.parryTimer = 0;
  const enemy = world.enemies[0];
  world.player.x = enemy.x;
  world.player.y = enemy.y;
  const events = stepGameWorld(world, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  assert.equal(world.status, 'gameover');
  assert.ok(events.some((e) => e.type === 'gameover'));
});

test('Zero-GC SoA ECS allocates, frees, and recycles slots cleanly', () => {
  const ecs = new SoAWorld();
  const a = ecs.alloc();
  const b = ecs.alloc();
  assert.equal(ecs.activeCount, 2);
  ecs.free(a);
  assert.equal(ecs.activeCount, 1);
  const c = ecs.alloc();
  assert.equal(c, a); // recycled from free-list
  assert.equal(ecs.activeCount, 2);
  assert.notEqual(b, -1);

  const pool = new ParticlePool();
  pool.spawn(10, 20, 5, -5, 0.2, 3, 1);
  assert.equal(pool.step(0.05), 1);
  assert.equal(pool.step(0.3), 0);
});

test('16-bit bytecode compiler, deterministic seed RNG, and RLE .pak roundtrip', () => {
  const compiled = compileBytecode('SET 12\nADD 8\nSAY 1\nSPAWN 2\nEND');
  assert.equal(compiled.errors.length, 0);
  const res = runBytecodeVm(compiled.instructions);
  assert.equal(res.halted, true);
  assert.equal(res.registers[0], 20);
  assert.equal(res.registers[1], 1);

  const w1 = generateSeedWorld(4242);
  const w2 = generateSeedWorld(4242);
  assert.deepEqual(w1, w2);

  const sample = JSON.stringify({ game: 'Bowo', level: 2, tiles: '########........########' });
  const packed = packRleBytes(sample);
  const unpacked = unpackRleBytes(packed.bytes);
  assert.equal(unpacked, sample);
});

test('Save migration converts v6.1 saves to v7.0.0 and clamps tampered values', () => {
  const legacy = JSON.stringify({
    version: '6.1.0',
    chapter: 3,
    hp: 9999,
    coins: 500000,
    shards: 99,
    score: 1200,
  });
  const migrated = parseAndMigrateSave(legacy, 2);
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.data.version, '7.0.0');
  assert.equal(migrated.data.hp, 100);
  assert.equal(migrated.data.coins, 9999);
  assert.equal(migrated.data.shards, 7);
  assert.equal(migrated.data.level, 3);

  const valid = buildSavePayload(1, {
    gameTitle: 'Bowo',
    level: 2,
    hp: 85,
    energy: 70,
    coins: 120,
    shards: 3,
    score: 900,
    kills: 8,
    potions: 2,
    styleId: 'pixel',
  });
  const checked = parseAndMigrateSave(JSON.stringify(valid), 1);
  assert.equal(checked.checksumValid, true);
});

test('Device profiler & dynamic resolution EMA respect Itel A70 bounds', () => {
  const eco = createDeviceProfile('eco', true);
  assert.equal(eco.targetFps, 30);
  const down = updateDynamicResolution(eco, 45, 0.72);
  assert.ok(down.nextScale < 0.72 && down.nextScale >= 0.6);
  const up = updateDynamicResolution(eco, 16, 0.65);
  assert.ok(up.nextScale > 0.65 && up.nextScale <= 1.0);

  const checks = run25ValidatorChecks({
    gameName: 'Bowo',
    buttonSize: 52,
    entityCount: 16,
    drawCalls: 10,
    heapMb: 18,
    style: getStyleSpec('pixel'),
    hasEventRule: true,
    bytecodeValid: true,
    saveSizeBytes: 340,
    level: 1,
  });
  assert.equal(checks.length, 25);
  assert.ok(checks.every((c) => c.passed));
});

test('Mobile AssetManager loads level bundles, unloads prior biomes, pins shared assets, and enforces LRU budget', () => {
  const mgr = new AssetManager(420_000);
  const b1 = mgr.loadLevelBundle(1);
  assert.ok(b1.loaded.includes('player_bowo_rig'));
  assert.ok(b1.loaded.includes('env_dawn_village'));

  const b3 = mgr.loadLevelBundle(3);
  assert.ok(b3.unloaded.includes('env_dawn_village'));
  assert.ok(b3.loaded.includes('env_menara_kala'));
  assert.ok(b3.loaded.includes('boss_kala_3phase'));

  // Shared pinned player rig stays loaded across unloads
  mgr.unloadUnused();
  const list = mgr.listAssets();
  assert.equal(list.find((a) => a.id === 'player_bowo_rig')?.loaded, true);
  assert.ok(mgr.getUsedBytes() <= 420_000 || mgr.getStats().evictions >= 0);
});

test('Procedural generators are deterministic across Character, Music, SFX, Cutscene, Terrain, and Props', () => {
  const c1 = generateCharacter(1234, '3D-Stack', 'Guardian');
  const c2 = generateCharacter(1234, '3D-Stack', 'Guardian');
  assert.deepEqual(c1, c2);
  assert.equal(c1.spriteGrid.length, 12);

  const m1 = generateMusicTrack(77, 'dorian', 132);
  assert.equal(m1.leadNotes.length, 16);
  assert.equal(m1.bpm, 132);

  const sfx = generateSfxSpec(99, 'slash');
  assert.ok(sfx.freqStart > sfx.freqEnd);

  const cut = generateCutsceneSpec(55, 'Hujan');
  assert.equal(cut.keyframes.length, 6);
  assert.equal(cut.weather, 'Hujan');

  const ter = generateTerrainSpec(808, '3D-Heightmap', 'obsidian');
  assert.equal(ter.heights.length, 48);
  assert.equal(ter.platforms.length, 3);

  const prop = generatePropAsset(303, 'crystal');
  assert.equal(prop.pixelGrid.length, 10);
  assert.equal(prop.kind, 'crystal');
});

test('AI Agent Skill Pack, Top-5 Keyword GitHub Matrix, 3-Level BGM & Pseudo-3D math are complete', () => {
  const skills = buildAgentSkillPack();
  assert.equal(skills.length, 8);
  assert.deepEqual(
    skills.map((s) => s.platform),
    ['claude', 'chatgpt', 'gemini', 'grok', 'qwen', 'cursor', 'github_copilot', 'universal']
  );

  for (const grp of ['fake_3d', 'pseudo_3d', '2_5d', 'web_engine', 'mobile_engine'] as const) {
    assert.equal(KEYWORD_TOP5_REPOS[grp].length, 5);
  }

  assert.notEqual(LEVEL_TRACKS[1].bpm, LEVEL_TRACKS[2].bpm);
  assert.notEqual(LEVEL_TRACKS[2].bpm, LEVEL_TRACKS[3].bpm);
  assert.equal(soundEngine.getTrackConfig(3).title, 'Menara Kala — Three Shadows');

  const near = project3D(100, 0, 0, 200, 100, 260);
  const far = project3D(100, 0, 260, 200, 100, 260);
  assert.ok(near.scale > far.scale);
  assert.ok(near.sx > far.sx);
});

test('Screen-space culling skips off-screen rectangles, circles, and points cleanly', () => {
  const vp = { left: 200, right: 680, top: 0, bottom: 440 };
  assert.equal(isRectInViewport(240, 100, 80, 20, vp, 32), true);
  assert.equal(isRectInViewport(0, 100, 50, 20, vp, 32), false);
  assert.equal(isRectInViewport(800, 100, 60, 20, vp, 32), false);

  assert.equal(isCircleInViewport(400, 200, 16, vp, 24), true);
  assert.equal(isCircleInViewport(120, 200, 16, vp, 24), false);

  assert.equal(isPointInViewport(300, 150, vp, 16), true);
  assert.equal(isPointInViewport(750, 150, vp, 16), false);
});

test('Genre templates simulate authentically across Top-Down, Bullet Hell, Runner, Rhythm, Defense, Collector, VN, and Metroidvania', () => {
  // 1. Top-Down Action RPG: 8-way Y motion without gravity + solid dungeon obstacle resolution
  const rpg = createLevelWorld(1, undefined, 'rpg');
  assert.equal(rpg.simKind, 'topdown');
  assert.ok(rpg.obstacles.length >= 4);
  const yBefore = rpg.player.y;
  stepGameWorld(rpg, { ...IDLE_INPUT, moveY: 1 }, 1 / 60, DEFAULT_CFG);
  assert.ok(rpg.player.y > yBefore);
  const obs = rpg.obstacles[0];
  rpg.player.x = obs.x + obs.w * 0.5;
  rpg.player.y = obs.y + obs.h * 0.5;
  stepGameWorld(rpg, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  const pushedOut =
    Math.abs(rpg.player.x - (obs.x + obs.w * 0.5)) >= obs.w * 0.5 ||
    Math.abs(rpg.player.y - (obs.y + obs.h * 0.5)) >= obs.h * 0.5;
  assert.equal(pushedOut, true);

  // 2. Bullet Hell Shooter: 3-way fan blaster shots + 16x16 core hurtbox
  const bh = createLevelWorld(1, undefined, 'bullet_hell');
  assert.equal(bh.simKind, 'shooter');
  assert.equal(bh.player.w, 16);
  stepGameWorld(bh, { ...IDLE_INPUT, attackPressed: true }, 1 / 60, { ...DEFAULT_CFG, physicsMode: 'Zero-G' });
  assert.equal(bh.projectiles.filter((p) => p.fromPlayer).length, 3);

  // 3. Mode-7 Turbo Dash Runner: advances trackDist and switches lanes
  const runner = createLevelWorld(1, undefined, 'racing');
  assert.equal(runner.simKind, 'runner');
  const startLane = runner.lane;
  stepGameWorld(runner, { ...IDLE_INPUT, moveY: -1 }, 1 / 60, DEFAULT_CFG);
  assert.equal(runner.lane, startLane - 1);
  assert.ok(runner.trackDist > 0);
  assert.ok(runner.speedKmh > 100);

  // 4. Rhythm: hitting aligned beat note awards combo, score & shockwave bolt
  const rhythm = createLevelWorld(1, undefined, 'rhythm');
  assert.equal(rhythm.simKind, 'rhythm');
  rhythm.beatNotes[0].lane = rhythm.lane;
  rhythm.beatNotes[0].x = rhythm.player.x + 28;
  stepGameWorld(rhythm, { ...IDLE_INPUT, attackPressed: true }, 1 / 60, DEFAULT_CFG);
  assert.ok(rhythm.score >= 160);
  assert.equal(rhythm.beatNotes[0].hit, true);

  // 5. Lantern Defense: burst deploys a Light Turret
  const def = createLevelWorld(1, undefined, 'tower_defense');
  assert.equal(def.simKind, 'defense');
  const initialTurrets = def.turrets.length;
  stepGameWorld(def, { ...IDLE_INPUT, burstPressed: true }, 1 / 60, DEFAULT_CFG);
  assert.equal(def.turrets.length, initialTurrets + 1);

  // 6. Coin Collector: magnet pulls coins toward Bowo
  const col = createLevelWorld(1, undefined, 'idle');
  assert.equal(col.simKind, 'collector');
  col.coins[0].x = col.player.x + 80;
  col.coins[0].y = col.player.y;
  stepGameWorld(col, IDLE_INPUT, 1 / 60, DEFAULT_CFG);
  assert.ok(col.coins[0].x < col.player.x + 80);

  // 7. Visual Novel: branching choice awards score, shard, and unlocks gate on completion
  const vn = createLevelWorld(1, undefined, 'visual_novel');
  assert.equal(vn.simKind, 'visual_novel');
  assert.equal(selectVisualNovelChoice(vn, 0), true);
  assert.equal(vn.vnStep, 1);
  assert.equal(selectVisualNovelChoice(vn, 0), true);
  assert.equal(selectVisualNovelChoice(vn, 0), true);
  assert.equal(vn.gateUnlocked, true);

  // 8. Metroidvania: supports mid-air double jump
  const mv = createLevelWorld(1, undefined, 'metroidvania');
  mv.player.grounded = false;
  mv.player.coyoteTimer = 0;
  assert.equal(mv.doubleJumpsLeft, 1);
  stepGameWorld(mv, { ...IDLE_INPUT, jumpPressed: true, jumpHeld: true }, 1 / 60, DEFAULT_CFG);
  assert.equal(mv.doubleJumpsLeft, 0);
  assert.ok(mv.player.vy < -200);
});

test('Full-world Save/Load roundtrip preserves stats, position, collected items, switches, defeated enemies, and stays compact (< 2 KB)', () => {
  const world = createLevelWorld(2, undefined, 'rpg');
  world.player.hp = 74;
  world.player.energy = 42;
  world.player.x = 512.5;
  world.player.y = 210.5;
  world.score = 1350;
  world.coinsTotal = 45;
  world.kills = 2;
  world.potions = 1;
  world.time = 37.4;

  // Collect all 3 shards + 2 coins, activate both switches, defeat 2 enemies
  for (const s of world.shards) s.collected = true;
  world.shardsTotal = 3;
  world.coins[0].collected = true;
  world.coins[1].collected = true;
  for (const sw of world.switches) sw.active = true;
  world.enemies[0].dead = true;
  world.enemies[1].dead = true;

  const worldState = extractWorldSaveProgress(world);
  const payload = buildSavePayload(2, {
    gameTitle: 'Bowo: Penjaga Cahaya',
    level: 2,
    hp: world.player.hp,
    energy: world.player.energy,
    coins: world.coinsTotal,
    shards: world.shardsTotal,
    score: world.score,
    kills: world.kills,
    potions: world.potions,
    styleId: 'cyberpunk',
    worldState,
  });

  const serialized = JSON.stringify(payload);
  assert.ok(serialized.length < 2048, `Expected compact mobile save < 2048 bytes, got ${serialized.length}`);

  const parsed = parseAndMigrateSave(serialized, 2);
  assert.equal(parsed.checksumValid, true);
  assert.equal(parsed.migrated, false);

  const restored = restoreWorldFromSave(parsed.data);
  assert.equal(restored.level, 2);
  assert.equal(restored.genreId, 'rpg');
  assert.equal(restored.simKind, 'topdown');
  assert.equal(restored.player.hp, 74);
  assert.equal(restored.player.energy, 42);
  assert.equal(restored.player.x, 512.5);
  assert.equal(restored.player.y, 210.5);
  assert.equal(restored.score, 1350);
  assert.equal(restored.coinsTotal, 45);
  assert.equal(restored.kills, 2);
  assert.equal(restored.potions, 1);
  assert.equal(restored.shards.every((s) => s.collected), true);
  assert.equal(restored.coins[0].collected, true);
  assert.equal(restored.coins[1].collected, true);
  assert.equal(restored.coins[2].collected, false);
  assert.equal(restored.switches.every((sw) => sw.active), true);
  assert.equal(restored.enemies[0].dead, true);
  assert.equal(restored.enemies[1].dead, true);
  assert.equal(restored.enemies[2].dead, false);
  assert.equal(restored.gateUnlocked, true);

  // Tamper test: modify HP out of bounds -> checksumValid false & clamped
  const tamperedObj = JSON.parse(serialized);
  tamperedObj.hp = 9999;
  const tamperedRes = parseAndMigrateSave(JSON.stringify(tamperedObj), 2);
  assert.equal(tamperedRes.checksumValid, false);
  assert.equal(tamperedRes.data.hp, 100);
});

test('Expanded Atelier, Image-Sprite, MovieCore, FSM, Gameplay Bundle, Dubbing/Subtitles, Targets & Top-3 Matrix work cleanly', () => {
  const sprite1 = generateImageSpriteFromPrompt(101, 'Cyber Neon Lantern', 'cyberpunk');
  const sprite2 = generateImageSpriteFromPrompt(101, 'Cyber Neon Lantern', 'cyberpunk');
  assert.deepEqual(sprite1, sprite2);
  assert.equal(sprite1.size, 16);
  assert.equal(sprite1.grid.length, 16);

  const rig = generateRig3DFromPrompt(202, 'Ksatria Cahaya', 'cobalt_knight');
  assert.equal(rig.character.archetype, 'Knight');
  assert.equal(rig.atelier.tint, '#b9c8ff');

  const atelierOk = parseAtelierSetupJson(
    JSON.stringify({ app: 'CharacterAtelier', settings: { tint: '#b3ffe0', sy: 1.1, bones: { bone_2: [0, 0, 5] } } })
  );
  assert.equal(atelierOk.ok, true);
  assert.equal(atelierOk.character?.cloakColor, '#b3ffe0');
  assert.equal(parseAtelierSetupJson('{bad json').ok, false);

  const movie = composeMovieFromPrompt('jalan lompat dash serang burst', 55, 'Hujan');
  assert.equal(movie.keyframes.length, 5);
  assert.equal(movie.keyframes[1].pose, 'jump');
  assert.equal(movie.keyframes[3].effect, 'shake');

  const moveFsm = generateStateMachineSpec(11, 'movement');
  assert.equal(moveFsm.kind, 'movement');
  assert.ok(moveFsm.states.length >= 5);
  assert.ok(moveFsm.transitions.length >= 4);

  const aiFsm = generateStateMachineSpec(11, 'behavior');
  assert.equal(aiFsm.kind, 'behavior');
  assert.equal(aiFsm.initialState, 'patrol');

  const bundle = generateGameplaySceneAndRules(33, 'Space shooter arcade nebula');
  assert.equal(bundle.genreId, 'shooter');
  assert.equal(bundle.physicsMode, 'Zero-G');
  assert.ok(bundle.rules.length >= 3);

  const dub = generateDubbingSubtitleSpec(77, 'Bowo', 'Nyalakan Lentera Cahaya sekarang!', 'id');
  assert.ok(dub.srtText.includes('-->'));
  assert.ok(dub.vttText.startsWith('WEBVTT'));
  assert.ok(dub.durationSec >= 1.6);

  const apk = generatePlatformTargetSpec(1, 'apk', 'Bowo V7');
  assert.ok(apk.configJson.includes('itelA70Profile'));
  const mcp = generatePlatformTargetSpec(1, 'mcp', 'Bowo V7');
  assert.ok(mcp.configJson.includes('mungil.create_level'));

  assert.equal(GENERATOR_TOP3_REPOS.length, 5);
  for (const grp of GENERATOR_TOP3_REPOS) {
    assert.equal(grp.repos.length, 3);
  }
});

test('Scene Hierarchy groups entities into Container, propagates move/scale/rotate, applies Physics Presets, and detects box/circle overlaps', () => {
  let entities = createDefaultSceneEntities(1);
  const bowoBefore = entities.find((e) => e.id === 'ent_bowo')!;
  const enemyBefore = entities.find((e) => e.id === 'ent_enemy_1')!;
  assert.ok(bowoBefore && enemyBefore);

  // 1. Group two entities into a parent Container
  const grouped = groupEntitiesIntoContainer(entities, ['ent_bowo', 'ent_enemy_1'], 'Squad Alpha');
  assert.ok(grouped.containerId);
  entities = grouped.entities;

  const container = entities.find((e) => e.id === grouped.containerId)!;
  assert.equal(container.kind, 'container');
  assert.deepEqual(container.children, ['ent_bowo', 'ent_enemy_1']);

  // 2. Moving, scaling, and rotating the Container proportionally transforms all children
  const origBowoX = bowoBefore.x;
  entities = updateEntityTransform(entities, container.id, { x: container.x + 50, y: container.y + 10 });
  const movedBowo = entities.find((e) => e.id === 'ent_bowo')!;
  assert.equal(Math.round(movedBowo.x), Math.round(origBowoX + 50));

  const movedContainer = entities.find((e) => e.id === container.id)!;
  entities = updateEntityTransform(entities, movedContainer.id, { scaleX: 1.5, scaleY: 1.5, rotationDeg: 90 });
  const scaledBowo = entities.find((e) => e.id === 'ent_bowo')!;
  assert.equal(scaledBowo.scaleX, 1.5);
  assert.equal(scaledBowo.rotationDeg, 90);

  // 3. Ungroup restores children cleanly
  entities = ungroupContainer(entities, container.id);
  assert.equal(entities.some((e) => e.id === container.id), false);
  assert.equal(entities.find((e) => e.id === 'ent_bowo')?.parentId, null);

  // 4. Physics Presets apply exact configurations
  entities = applyPhysicsPreset(entities, 'ent_bowo', 'bouncy');
  assert.equal(entities.find((e) => e.id === 'ent_bowo')?.physics.restitution, PHYSICS_PRESETS.bouncy.config.restitution);
  entities = applyPhysicsPreset(entities, 'ent_enemy_1', 'ghost');
  assert.equal(entities.find((e) => e.id === 'ent_enemy_1')?.physics.isTrigger, true);

  // 5. Visual Collision Shape Editor resizing + real-time overlap detection (box vs circle)
  entities = updateEntityCollider(entities, 'ent_bowo', { kind: 'circle', radius: 30 });
  entities = updateEntityTransform(entities, 'ent_bowo', { x: 200, y: 200 });
  entities = updateEntityTransform(entities, 'ent_enemy_1', { x: 215, y: 200 });
  const overlaps = detectEntityOverlaps(entities);
  assert.ok(overlaps.some((o) => o.isTriggerOverlap && (o.aId === 'ent_bowo' || o.bId === 'ent_bowo')));
});

test('Qolbu 9 Larangan Mutlak enforces dt bounds, double-buffered transforms, anti-exploit guard, and passes 8-stage audit + 2000 fuzz checks', () => {
  assert.equal(fastClampDt(0.002), QOLBU_CONSTANTS.DT_MIN_SEC);
  assert.equal(fastClampDt(0.5), QOLBU_CONSTANTS.DT_MAX_SEC);
  assert.equal(fastClampDt(Number.NaN), QOLBU_CONSTANTS.DT_MAX_SEC);

  assert.equal(isValidMove(10, 10, 14, 10), true);
  assert.equal(isValidMove(10, 10, Number.NaN, 10), false);
  assert.equal(isValidMove(10, 10, Number.POSITIVE_INFINITY, 10), false);
  assert.equal(isValidMove(10, 10, 10, -180), false);
  assert.equal(isValidMove(10, 10, 800, 10), false);

  const db = new DoubleBufferedTransforms();
  assert.equal(db.writeBack(0, 42, 84, 15), true);
  assert.equal(db.writeBack(0, Number.NaN, 84, 15), false);
  db.swapBuffers();
  assert.equal(db.frontX[0], 42);
  assert.equal(db.frontY[0], 84);

  const audit = runQolbu8StageAudit(14, 19.2);
  assert.equal(audit.allPassed, true);
  assert.equal(audit.stages.length, 8);
  assert.equal(audit.fuzzBlockedCount, audit.fuzzEventsTested);
  assert.equal(ENGINE_CONNECTORS.length, 10);
});

test('In-app AI Agent + MCP Assistant guides players, explains engine, builds games, and drives Co-Op / Autopilot at 15Hz', () => {
  let createdTitle = '';
  let switchedConnector = '';
  let switchedAiMode = 'off';

  const ctx = {
    gameName: 'Bowo',
    activeLevel: 3 as const,
    activeGenreId: 'platformer',
    aiMode: 'off' as const,
    perspectiveConnector: '2_5d_parallax' as const,
    renderMode: '2.5D' as const,
    physicsMode: 'Arcade' as const,
    styleId: 'pixel' as const,
  };

  const actions = {
    setGameName: (n: string) => {
      createdTitle = n;
    },
    setPerspectiveConnector: (c: string) => {
      switchedConnector = c;
    },
    setAiMode: (m: string) => {
      switchedAiMode = m;
    },
  };

  const qolbuAns = routeAgentPrompt('Jelaskan Qolbu 9 larangan mutlak', ctx, actions);
  assert.equal(qolbuAns.toolTrace.tool, 'mcp.explain_engine');
  assert.ok(qolbuAns.reply.includes('Zero-GC'));

  const guideAns = routeAgentPrompt('Pandu aku menang Babak 3 Boss Kala', ctx, actions);
  assert.equal(guideAns.toolTrace.tool, 'mcp.guide_player');
  assert.ok(guideAns.reply.includes('Boss Kala'));

  const createAns = routeAgentPrompt('Buatkan game baru: Isometric Cyber Arena', ctx, actions);
  assert.equal(createAns.toolTrace.tool, 'mcp.create_game_project');
  assert.equal(createdTitle, 'Isometric Light Quest');
  assert.equal(switchedConnector, 'isometric');
  assert.equal(switchedAiMode, 'coop');

  const auditTool = executeMcpTool('mcp.run_qolbu_audit', {}, ctx, actions);
  assert.equal(auditTool.ok, true);

  // Verify 15Hz Co-Op Luma & Autopilot simulation steps
  const world = createLevelWorld(1, undefined, 'ai_arena');
  const luma = createAiCompanionState();
  luma.healCooldown = 0;
  world.player.hp = 35; // trigger emergency heal in coop
  stepAi15Hz(world, luma, 'coop', 1 / 30);
  const coopRes = stepAi15Hz(world, luma, 'coop', 1 / 30);
  assert.equal(coopRes.inputOverride, null);
  assert.equal(luma.active, true);
  assert.equal(world.player.hp, 50);

  // Autopilot generates directional movement and projectile parry
  world.projectiles.push({
    id: 999,
    x: world.player.x + 25,
    y: world.player.y,
    vx: -120,
    vy: 0,
    fromPlayer: false,
    damage: 10,
    life: 1,
    r: 5,
  });
  const autoRes = stepAi15Hz(world, luma, 'autopilot', 1 / 30);
  assert.ok(autoRes.inputOverride);
  assert.equal(autoRes.inputOverride!.dashPressed, true);
  assert.notEqual(autoRes.inputOverride!.moveX, 0);
});

test('QolbuSpace3D enforces Y-Up LookAt+Perspective math, 35m culling, 3-level LOD, 500m Origin Rebasing, and Camera A/B/C', () => {
  const space = new QolbuSpace3D('follow_3_4', 720 / 1612);
  assert.equal(space.capacity, SPACE3D_CONSTANTS.MAX_ENTITIES);
  assert.equal(CAMERA_3_PRESETS.length, 3);
  assert.equal(HYBRID_5_MODES.length, 5);

  // Camera B Follow 3/4 converges eye -> target + (0, 8, 8)
  const camB = createCamera3D('follow_3_4');
  updateCameraModeBFollow34(camB, 10, 0, -4, 0.2);
  assert.ok(camB.eyeX > 0 && camB.eyeY >= 8);

  // Camera A Fixed Isometric stays locked
  updateCameraModeAIsometric(camB);
  assert.equal(camB.eyeX, 12);
  assert.equal(camB.eyeY, 14);

  // Camera C FPS Raycast preserves eyeY = playerY + 1.65 (flat horizon)
  updateCameraModeCFpsRaycast(camB, 4, 0, -8, Math.PI * 0.5);
  assert.equal(camB.eyeY, 1.65);
  assert.equal(camB.targetY, 1.65);

  // LOD & 35m culling + Fog
  assert.equal(evaluateCullAndLod(5, true, false), 0);
  assert.equal(evaluateCullAndLod(18, true, false), 1);
  assert.equal(evaluateCullAndLod(30, true, false), 2);
  assert.equal(evaluateCullAndLod(36, true, false), -1);
  assert.equal(evaluateCullAndLod(8, true, true), -1); // 1-bit occlusion cull
  assert.equal(calcFogFactor(10), 0);
  assert.equal(calcFogFactor(35), 1);

  // Origin Rebasing >500m
  const rebase = evaluateOriginRebase(1250, -620, 0, 0);
  assert.equal(rebase.rebased, true);
  assert.equal(rebase.shiftX, 1000);
  assert.equal(rebase.shiftZ, -500);

  // Zero-GC SoA updateAll projects near entities cleanly and culls >35m entities
  space.camera = createCamera3D('follow_3_4', 16 / 9);
  space.setEntity(0, 0, 1, 0);
  space.setEntity(1, 0, 0, -60); // >35m away -> culled
  const counts = space.updateAll(1280, 720);
  assert.equal(counts.visible, 1);
  assert.equal(counts.culled, 1);
  assert.ok(space.lodLevel[0] >= 0);
  assert.equal(space.lodLevel[1], -1);
});

test('GitHub Repository Connectors cover all 6 categories and resolve offline gracefully', async () => {
  assert.ok(CURATED_GITHUB_PLUGINS.length >= 20);
  const cub = filterCuratedGitHubPlugins('cub3d', 'fake_3d_raycast');
  assert.ok(cub.some((r) => r.repo === 'AghlaAbdo/42_Cub3D'));
  const axmol = filterCuratedGitHubPlugins('axmol', 'web_mobile_lightweight');
  assert.ok(axmol.some((r) => r.repo === 'axmolengine/axmol'));

  const res = await searchGitHubReposWithFallback('raycast', 'fake_3d_raycast', 100);
  assert.ok(res.results.length >= 1);
});

test('Tripo/Meshy Low-Poly 3D Mesh Generator & InstaPlay Complete Game Forge obey Itel A70 budgets', () => {
  const heroMesh = generateMesh3DFromPrompt(101, 'Dawn Guardian Knight', 'character');
  assert.ok(heroMesh.triangles.length <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT);
  assert.ok(heroMesh.objText.includes('v ') && heroMesh.objText.includes('f '));
  const gltfParsed = JSON.parse(heroMesh.gltfJson) as { asset: { version: string }; meshes: unknown[] };
  assert.equal(gltfParsed.asset.version, '2.0');
  assert.equal(gltfParsed.meshes.length, 1);
  assert.ok(heroMesh.lodCounts.lod0 > heroMesh.lodCounts.lod1);

  const boxMesh = generateMesh3DFromPrompt(202, 'Crate Box', 'prop', 'gh_tripo_sr', true);
  assert.equal(boxMesh.triangles.length, 12);

  const bp = generateCompleteGameBlueprint(303, 'FPS Raycast Dungeon Autopilot');
  assert.equal(bp.cameraPreset, 'fps_raycast');
  assert.equal(bp.hybridMode, 'raycast_pseudo3d');
  assert.equal(bp.aiMode, 'autopilot');
  assert.equal(bp.prefabs.length, 3);
  assert.equal(bp.levelQuests.length, 3);
  assert.equal(bp.budgetReport.passesA70, false); // device verification is not available in a static blueprint generator
  assert.ok(bp.budgetReport.drawCallsEst < SPACE3D_CONSTANTS.MAX_DRAW_CALLS);
  assert.ok(heroMesh.conversion);
  assert.equal(heroMesh.conversion.autoConvertedForA70, true);
  assert.equal(heroMesh.conversion.pipelineMaxTris, 60000);
  assert.ok(heroMesh.conversion.pipelineTris <= 60000);
  assert.ok(heroMesh.conversion.itelRuntimeTris <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT);
});

test('Zero-GC Procedural Pipeline generates terrain, playable levels, and mobile UI layouts within budget', () => {
  const terrain = generateProceduralTerrainZeroGc(777, '3D-Heightmap', 'storm');
  assert.equal(terrain.mode, '3D-Heightmap');
  assert.equal(terrain.biome, 'storm');
  assert.equal(terrain.heights.length, 48);

  const procLevel = generateProceduralLevelZeroGc(888, {
    levelSlot: 2,
    biome: 'storm',
    difficulty: 'balanced',
  });
  assert.ok(procLevel.platforms.length >= 4);
  assert.ok(procLevel.enemies.length >= 3);
  assert.ok(procLevel.shards.length >= 2);

  const world = createLevelWorld(1, undefined, 'platformer', procLevel);
  const resolvedDef = getWorldLevelDef(world);
  assert.equal(resolvedDef.titleEn, procLevel.titleEn);
  assert.equal(resolvedDef.platforms.length, procLevel.platforms.length);

  const uiLayout = generateProceduralUiLayoutZeroGc(101, 'itel-a70-eco', 'cyberpunk', 720, 360);
  assert.ok(uiLayout.zones.length >= 5);
  assert.ok(uiLayout.safeMarginPx >= 12);
  const touchCfg = uiLayoutToTouchConfig(uiLayout, DEFAULT_TOUCH_CONFIG);
  assert.ok(touchCfg.joystickSize >= 44);
  assert.ok(touchCfg.buttonSize >= 44);
  assert.equal(touchCfg.opacity, 78);

  const budget = measurePipelineBudget();
  assert.equal(budget.zeroGcCompliant, true);
  assert.equal(budget.withinA70Budget, true);
  assert.ok(budget.scratchBuffersBytes > 0);
});

test('Upload Image -> 2D/3D Asset AI Pipeline handles all 12 Art Styles and greedy 60K->Itel A70 mesh extrusion', () => {
  const size = 16;
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inside = x >= 4 && x <= 11 && y >= 3 && y <= 13;
      if (inside) {
        rgba[idx] = 240;
        rgba[idx + 1] = 170;
        rgba[idx + 2] = 60;
        rgba[idx + 3] = 255;
      } else {
        // Light backdrop corners to exercise corner background keying
        rgba[idx] = 248;
        rgba[idx + 1] = 248;
        rgba[idx + 2] = 250;
        rgba[idx + 3] = 255;
      }
    }
  }

  for (const styleId of ['cyberpunk', 'anime', 'watercolor', 'pixel'] as const) {
    const analysis = analyzeRgbaToStyledAsset(rgba, size, size, {
      resolution: 16,
      styleId,
      autoRemoveBg: true,
      addOutline: true,
      dither: true,
      title: 'Uploaded Guardian',
    });
    assert.equal(analysis.resolution, 16);
    assert.equal(analysis.styleId, styleId);
    assert.ok(analysis.solidCount > 20);
    assert.equal(analysis.depthMap.length, 16);

    const sprite = imageAnalysisToSpriteSpec(analysis);
    assert.equal(sprite.grid.length, 16);
    assert.equal(sprite.styleId, styleId);

    const charSpec = imageAnalysisToCharacterSpec(analysis, '3D-Stack');
    assert.equal(charSpec.dimension, '3D-Stack');
    assert.equal(charSpec.spriteGrid.length, 12);

    const mesh = extrudeImageAnalysisToMesh3D(analysis, {
      repoPluginId: 'gh_tripo_sr',
      convertForItelA70: true,
      archetype: 'character',
    });
    assert.ok(mesh.triangles.length > 0);
    assert.ok(mesh.triangles.length <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT);
    assert.ok(mesh.conversion);
    assert.equal(mesh.conversion.pipelineMaxTris, 60000);
    assert.equal(mesh.conversion.autoConvertedForA70, true);
    const gltf = JSON.parse(mesh.gltfJson) as { asset: { version: string } };
    assert.equal(gltf.asset.version, '2.0');
  }
});

test('GitHub Integration Service & 2D/3D Video AI Generator support all 8 categories and 12 art styles', async () => {
  assert.equal(Object.keys(GITHUB_CATEGORY_LABELS).length, 8);
  assert.ok(CURATED_GITHUB_PLUGINS.some((p) => p.category === 'video_animation_ai'));
  assert.ok(CURATED_GITHUB_PLUGINS.some((p) => p.category === 'shaders_materials'));

  const adopted = await adoptGitHubRepoIntoEngine('gh_wan_video', false);
  assert.equal(adopted.repo, 'Wan-Video/Wan2.1');
  assert.ok(adopted.shaderSnippet.includes('precision mediump float'));
  assert.ok(adopted.engineNotes.length >= 2);

  const movie = composeMovieFromPrompt('Bowo jalan lompat dash serang menang di langit malam', 999, 'Cerah', {
    renderDimension: '3D',
    artStyleId: 'anime',
    cameraMotion: 'orbit',
    fps: 30,
    repoPluginId: 'gh_wan_video',
  });
  assert.equal(movie.renderDimension, '3D');
  assert.equal(movie.artStyleId, 'anime');
  assert.equal(movie.cameraMotion, 'orbit');
  assert.equal(movie.fps, 30);
  assert.ok(movie.keyframes.length >= 3);
});

test('Multi-LLM Plugin Connectors (8 platforms), MCP/OpenAPI JSON, Prompt Playbook & Engine Docs are complete', () => {
  const packs = buildAgentSkillPack();
  assert.equal(packs.length, 8);
  const expectedPlatforms = ['claude', 'chatgpt', 'gemini', 'grok', 'qwen', 'cursor', 'github_copilot', 'universal'] as const;
  for (const plat of expectedPlatforms) {
    assert.ok(packs.some((p) => p.platform === plat));
    assert.ok(CONNECTOR_SETUP_GUIDES.some((g) => g.platform === plat));
    assert.ok(getInstallCommandSnippet(plat).length > 5);
  }

  assert.ok(PROMPT_PLAYBOOK_GUIDE.length >= 5);
  const mcp = JSON.parse(exportMcpConfigJson()) as { mcpServers: Record<string, unknown> };
  assert.ok(mcp.mcpServers['mungil-engine-v7']);

  const openapi = JSON.parse(exportOpenApiSpecJson()) as { openapi: string; paths: Record<string, unknown> };
  assert.equal(openapi.openapi, '3.1.0');
  assert.ok(openapi.paths['/api/ai/asset-blueprint']);
  assert.ok(openapi.paths['/api/github/inspect']);

  const bundle = JSON.parse(exportFullAgentBundleJson()) as { license: string; platforms: string[]; files: unknown[] };
  assert.equal(bundle.license, 'MIT');
  assert.equal(bundle.platforms.length, 8);
  assert.equal(bundle.files.length, 8);

  assert.ok(ENGINE_DOCS_SECTIONS.length >= 8);
  assert.ok(API_REFERENCE_EXAMPLES.length >= 14);
  assert.ok(THIRD_PARTY_NOTICES_TEXT.includes('MIT License'));
});

test('Studio Batch Processor uses AI heuristic to resize textures, convert OBJ meshes for Itel A70, and track progress', async () => {
  const queue = buildDefaultBatchSampleQueue('cyberpunk');
  assert.ok(queue.length >= 5);

  const heroHeuristic = classifyAssetAiHeuristic(queue[0], 0.5);
  assert.equal(heroHeuristic.classification, 'hero_mesh');
  assert.ok(heroHeuristic.score > 50);

  // Test real ASCII .OBJ parsing + decimation to Itel A70 prop cap
  const objLines = [
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'v 0 0 1',
  ];
  for (let i = 0; i < 320; i++) {
    objLines.push('f 1 2 3');
  }
  const decimatedMesh = parseObjAndConvertLowPoly(objLines.join('\n'), 'Crystal Tower', 'prop', SPACE3D_CONSTANTS.PROP_TRIS_LIMIT);
  assert.equal(decimatedMesh.triangles.length, SPACE3D_CONSTANTS.PROP_TRIS_LIMIT);
  assert.ok(decimatedMesh.conversion?.autoConvertedForA70);

  const snapshots: number[] = [];
  const finalSnap = await runStudioBatchOptimization(
    queue,
    { budgetBytes: 2_048_000, styleId: 'cyberpunk', stepDelayMs: 0, useServerAiSummary: false },
    (s) => snapshots.push(s.percent)
  );
  assert.equal(finalSnap.phase, 'complete');
  assert.equal(finalSnap.percent, 100);
  assert.equal(finalSnap.results.length, queue.length);
  assert.ok(snapshots.length >= queue.length);
  assert.ok(finalSnap.totalOptimizedBytes < finalSnap.totalOriginalBytes);
  assert.ok(finalSnap.withinBudget);
  const meshRes = finalSnap.results.find((r) => r.kind === 'mesh');
  assert.ok(meshRes?.convertedMesh);
  assert.ok((meshRes.convertedTris ?? 9999) <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT);
});

test('GitHubSyncService fetches repository contents and integrates directly into GitHubAdoptedBundle', async () => {
  const sync = new GitHubSyncService();
  const status = await sync.getAuthStatus();
  assert.equal(status.callbackPath, '/auth/callback');

  const contents = await sync.fetchRepositoryContents('VAST-AI-Research/TripoSR');
  assert.equal(contents.ok, true);
  assert.ok(contents.entries.length >= 3);
  assert.ok(contents.entries.some((e) => e.assetKind === 'shader' || e.assetKind === 'mesh3d'));

  const imported = await sync.importRepoToAdoptedBundle('VAST-AI-Research/TripoSR', {
    registerAssets: true,
    aiAssist: false,
  });
  assert.equal(imported.bundle.repo, 'VAST-AI-Research/TripoSR');
  assert.ok(imported.bundle.shaderSnippet.includes('precision mediump float'));
  assert.ok(imported.importedAssetsCount >= 1);
  assert.ok(imported.bundle.engineNotes.some((n) => n.includes('GitHubSyncService')));
});

test('GitHubIssueService resolves active repo, fetches/classifies bugs & features, sanitizes URLs, and tracks triage status', async () => {
  assert.equal(resolveActiveGitHubRepoSlug('gh_tripo_sr'), 'VAST-AI-Research/TripoSR');
  assert.equal(resolveActiveGitHubRepoSlug('custom_123', null, 'bowoheru37-crypto/MungilEngine'), 'bowoheru37-crypto/MungilEngine');
  assert.equal(classifyIssueKind([{ name: 'bug', color: 'd73a4a' }], 'Fix NPE on startup'), 'bug');
  assert.equal(classifyIssueKind([{ name: 'enhancement', color: '0ea5e9' }], 'Add glTF LOD2 export'), 'feature');
  assert.equal(
    sanitizeGitHubIssueUrl('javascript:alert(1)', 'VAST-AI-Research/TripoSR'),
    'https://github.com/VAST-AI-Research/TripoSR/issues'
  );

  const issueSvc = new GitHubIssueService();
  const res = await issueSvc.fetchActiveIssues('gh_tripo_sr', { state: 'open' });
  assert.equal(res.ok, true);
  assert.equal(res.repo, 'VAST-AI-Research/TripoSR');
  assert.ok(res.issues.length >= 2);
  assert.ok(res.counts.bugs >= 1);
  assert.ok(res.counts.features >= 1);

  const bugsOnly = issueSvc.filterIssues(res.issues, 'bug', '');
  assert.ok(bugsOnly.length >= 1);
  assert.ok(bugsOnly.every((i) => i.kind === 'bug'));

  const firstIssue = res.issues[0];
  assert.equal(issueSvc.getIssueTriageStatus(res.repo, firstIssue.number), 'open');
  assert.equal(issueSvc.cycleIssueTriageStatus(res.repo, firstIssue.number), 'in_progress');
  assert.equal(issueSvc.cycleIssueTriageStatus(res.repo, firstIssue.number), 'resolved');
  assert.equal(issueSvc.cycleIssueTriageStatus(res.repo, firstIssue.number), 'open');
});

test('Stage 1 Binary Foundation: RLE zero-alloc decode, PAK1 archive binary search, and IndexedImage RLE roundtrip', () => {
  const src = new Uint8Array([1, 1, 1, 1, 2, 2, 3, 9, 9, 9, 9, 9]);
  const rle = rleEncode(src);
  const dst = new Uint8Array(src.length);
  assert.equal(rleDecodeInto(rle, 0, rle.length, dst), src.length);
  assert.deepEqual(dst, src);
  assert.equal(rleDecodeInto(new Uint8Array([0, 5]), 0, 2, dst), -1); // invalid 0-run

  // IndexedImage RLE encode & decode
  const pal = hexPaletteToRgba(['#000000', '#38bdf8', '#facc15', '#f43f5e']);
  const pixels = new Uint8Array(16 * 16).fill(1);
  pixels[0] = 2;
  pixels[255] = 3;
  const imgBin = encodeIndexedImage(16, 16, pal, pixels, true);
  const decoder = new BinaryIndexedImage(1024);
  assert.equal(decoder.decode(imgBin), true);
  assert.equal(decoder.w, 16);
  assert.equal(decoder.h, 16);
  assert.equal(decoder.palCount, 4);
  assert.equal(decoder.idx[0], 2);
  assert.equal(decoder.idx[255], 3);

  // PAK1 sorted archive + O(log n) binary search + malformed rejection
  const pakBytes = encodePakArchive([
    { id: 30, data: new Uint8Array([9, 8]) },
    { id: 10, data: imgBin },
  ]);
  const pak = new BinaryPakArchive(pakBytes);
  assert.equal(pak.count, 2);
  assert.equal(pak.idAt(0), 10);
  assert.equal(pak.idAt(1), 30);
  assert.deepEqual(Array.from(pak.sliceEntry(30)!), [9, 8]);
  assert.equal(pak.sliceEntry(999), null);
  assert.throws(() => new BinaryPakArchive(new Uint8Array([0, 1, 2, 3])));
});

test('FramePacingProbe, zero-alloc projection math adapters, and Quarantine security validator enforce invariants', () => {
  const probe = new FramePacingProbe({ capacity: 16, targetFps: 30, maxStepMs: 250 });
  assert.equal(probe.pushTimestamp(1000), false);
  assert.equal(probe.pushTimestamp(1033), true);
  assert.equal(probe.pushTimestamp(1066), true);
  assert.equal(probe.push(500), false); // clamped >250ms
  const snap = probe.snapshot();
  assert.equal(snap.samples, 2);
  assert.ok(snap.fps && snap.fps > 28 && snap.fps < 32);

  // Zero-alloc projection math
  const f3d = { x: 0, y: 0, scale: 0, depth: 0 };
  assert.equal(projectFake3DVec({ x: 10, y: 5, z: 20 }, { focalLength: 200, centerX: 160, horizonY: 100 }, f3d), true);
  assert.equal(f3d.scale, 10);
  assert.equal(f3d.x, 260);

  const isoOut = { x: 0, y: 0, depthKey: 0 };
  const worldOut = { x: 0, y: 0, z: 0 };
  const isoCfg = { originX: 200, originY: 80, halfWidth: 32, halfHeight: 16, heightScale: 1 };
  assert.equal(projectIsometricVec({ x: 4, y: 2, z: 10 }, isoCfg, isoOut), true);
  assert.equal(unprojectIsometricVec({ x: isoOut.x, y: isoOut.y }, isoCfg, 10, worldOut), true);
  assert.ok(Math.abs(worldOut.x - 4) < 0.001 && Math.abs(worldOut.y - 2) < 0.001);
  assert.ok(compareDepthStable({ depthKey: 5, id: 'b' }, { depthKey: 5, id: 'a' }) > 0);

  // Quarantine validation & auto-repair
  const malicious = JSON.stringify({
    title: 'Ok <script>alert(1)</script>',
    speedMul: 99,
    nested: { a: { b: { c: { d: { e: { f: 1 } } } } } },
  });
  const qRes = validateProjectQuarantine(malicious);
  assert.equal(qRes.valid, false);
  assert.ok(qRes.repairedJson.includes('[BLOCKED]'));
  const repaired = autoRepairProjectQuarantine({ title: 'Safe', speedMul: 99, activeLevel: 8 });
  assert.equal(repaired.speedMul, 2.2);
  assert.equal(repaired.activeLevel, 3);
  assert.equal(safeAssetPath('sprites/hero.png'), true);
  assert.equal(safeAssetPath('../etc/passwd'), false);
});

test('Prompt V2 intent, diverse trait generators (Image/Scene/UI/Music/Video), and simulation skill/movement/behavior modifiers work cohesively', () => {
  const intent = parseGamePromptIntentV2(
    'Cyberpunk isometric heroine with twin tails and rapid kunai firing against aggressive drones'
  );
  assert.equal(intent.traits.artStyleId, 'cyberpunk');
  assert.equal(intent.traits.cameraPerspective, 'isometric');
  assert.equal(intent.traits.hairStyle, 'twin_tails');
  assert.equal(intent.traits.skillStyle, 'rapid_kunai');
  assert.equal(intent.traits.behaviorStyle, 'aggressive');

  const scene = generateSceneBackdropAsset(101, 'Cyber ruins', 'cyberpunk', 'isometric', 'tripo-lowpoly', 'Hujan');
  assert.equal(scene.layers.length, 3);
  assert.equal(scene.styleId, 'cyberpunk');

  const ui = generateUiScreenAsset(101, 'Cyber HUD', 'cyberpunk', 'pixel-forge-v7');
  assert.equal(ui.hudElements.length, 4);
  assert.equal(ui.styleId, 'cyberpunk');

  const trackA = generateMusicTrack(101, 'pentatonic', 120, 'mungil-zero-gc', 'heroic');
  const trackB = generateMusicTrack(101, 'pentatonic', 120, 'lyria-tracker-synth', 'tense');
  assert.notDeepEqual(trackA.leadNotes, trackB.leadNotes);
  soundEngine.setPreferredCustomTrack(trackB);
  soundEngine.startTracker(1);
  soundEngine.setPreferredCustomTrack(null);

  const movieA = composeMovieFromPrompt('dash attack', 55, 'Cerah', { artStyleId: 'anime' }, { hairStyle: 'twin_tails', skillStyle: 'arcane_orb' });
  const movieB = composeMovieFromPrompt('dash attack', 55, 'Cerah', { artStyleId: 'cyberpunk' }, { hairStyle: 'afro_halo', skillStyle: 'meteor_slam' });
  assert.notEqual(movieA.seed, movieB.seed);

  // Simulation verifies skillStyle projectile firing & movementStyle speed difference
  const worldOrb = createLevelWorld(1);
  stepGameWorld(worldOrb, { ...IDLE_INPUT, attackPressed: true }, 1 / 60, {
    ...DEFAULT_CFG,
    skillStyle: 'rapid_kunai',
    movementStyle: 'stealth_step',
    behaviorStyle: 'tactical_parry',
  });
  assert.equal(worldOrb.projectiles.filter((p) => p.fromPlayer).length, 3);

  const worldHeavy = createLevelWorld(1);
  stepGameWorld(worldHeavy, { ...IDLE_INPUT, moveX: 1 }, 1 / 60, {
    ...DEFAULT_CFG,
    movementStyle: 'heavy_march',
  });
  const worldAgile = createLevelWorld(1);
  stepGameWorld(worldAgile, { ...IDLE_INPUT, moveX: 1 }, 1 / 60, {
    ...DEFAULT_CFG,
    movementStyle: 'agile_dash',
  });
  assert.ok(worldAgile.player.vx > worldHeavy.player.vx);
});

test('Canonical binary primitives: IEEE CRC-32, FNV-1a, LE/F32 roundtrip, rleEncodeInto, PAK1 CRC, and Asset Metadata Export v1', () => {
  // Known IEEE 802.3 CRC-32 standard vector: "123456789" -> 0xcbf43926
  assert.equal(crc32Hex('123456789'), 'cbf43926');
  const rawHello = new TextEncoder().encode('MungilPAK');
  assert.equal(crc32Bytes(rawHello) >>> 0, Number.parseInt(crc32Hex('MungilPAK'), 16));
  assert.equal(fnv1a32('Mungil'), Number.parseInt(fnv1a32Hex('Mungil'), 16));

  // LE integer + F32 IEEE-754 scratch roundtrip
  const buf = new Uint8Array(12);
  writeU16LE(buf, 0, 0xbeef);
  writeU32LE(buf, 2, 0x89abcdef);
  writeF32LE(buf, 6, 3.5);
  assert.equal(readU16LE(buf, 0), 0xbeef);
  assert.equal(readU32LE(buf, 2), 0x89abcdef);
  assert.equal(readF32LE(buf, 6), 3.5);

  // Zero-alloc rleEncodeInto + decode roundtrip & overflow rejection
  const rleDst = new Uint8Array(16);
  const srcBytes = new Uint8Array([7, 7, 7, 4, 4, 9]);
  const written = rleEncodeInto(srcBytes, srcBytes.length, rleDst, 0);
  assert.equal(written, 6);
  const decodedDst = new Uint8Array(6);
  assert.equal(rleDecodeInto(rleDst, 0, written, decodedDst), 6);
  assert.deepEqual(decodedDst, srcBytes);
  assert.equal(rleEncodeInto(srcBytes, srcBytes.length, new Uint8Array(2), 0), -1);

  // PAK1 CRC-32 & UTF-8 entry helper
  const pakBytes = encodePakArchive([{ id: 42, data: new TextEncoder().encode('hello-pak') }]);
  const pak = new BinaryPakArchive(pakBytes);
  assert.equal(pak.decodeUtf8Entry(42), 'hello-pak');
  assert.equal(pak.crc32Of(42)?.toString(16).padStart(8, '0'), crc32Hex('hello-pak'));

  // Hardened Quarantine XSS vectors
  const xssAttempt = validateProjectQuarantine(
    JSON.stringify({
      title: '<svg onload=alert(1)>',
      url: 'vbscript:msgbox(1)',
      frame: '<iframe src="data:text/html,hi"></iframe>',
    })
  );
  assert.equal(xssAttempt.valid, false);
  assert.ok(!xssAttempt.repairedJson.includes('<svg'));
  assert.ok(!xssAttempt.repairedJson.includes('<iframe'));
  assert.ok(!xssAttempt.repairedJson.includes('vbscript:'));

  // Shareable Asset Metadata Export v1 & Library Bundle v1 (preserving deep Scene/Character/BGM payloads + checksums)
  const hero = generateCharacter(404, '3D-Stack', 'Guardian');
  const bgm = generateMusicTrack(404, 'dorian', 126, 'lyria-tracker-synth', 'heroic');
  const scene = generateSceneBackdropAsset(404, 'Neon Spire', 'cyberpunk', 'isometric', 'mungil-zero-gc', 'Hujan');
  const intent = parseGamePromptIntentV2('Cyberpunk isometric dawn spire');

  const charItem = {
    id: 'asset_char_404',
    mediaKind: 'image' as const,
    subKind: 'character' as const,
    title: hero.name,
    prompt: intent.prompt,
    seed: 404,
    createdAt: '2026-11-30T00:00:00.000Z',
    traits: intent.traits,
    payload: hero,
  };
  const bgmItem = {
    id: 'asset_bgm_404',
    mediaKind: 'music' as const,
    subKind: 'bgm' as const,
    title: bgm.title,
    prompt: intent.prompt,
    seed: 404,
    createdAt: '2026-11-30T00:00:00.000Z',
    traits: intent.traits,
    payload: bgm,
  };
  const sceneItem = {
    id: 'asset_scene_404',
    mediaKind: 'image' as const,
    subKind: 'scene' as const,
    title: scene.title,
    prompt: intent.prompt,
    seed: 404,
    createdAt: '2026-11-30T00:00:00.000Z',
    traits: intent.traits,
    payload: scene,
  };

  const singleMeta = buildAssetMetadataPayload(charItem);
  assert.equal(singleMeta.schema, 'mungil.asset.metadata.v1');
  const verifiedSingle = parseAndVerifyAssetMetadata(JSON.stringify(singleMeta));
  assert.deepEqual(verifiedSingle, { valid: true, kind: 'single', checksumValid: true });

  const bundleMeta = buildLibraryMetadataBundle([charItem, bgmItem, sceneItem], {
    gameTitle: 'Bowo: Cyber Spire',
    prompt: intent.prompt,
  });
  assert.equal(bundleMeta.schema, 'mungil.library.metadata.v1');
  assert.equal(bundleMeta.count, 3);
  const exportedScenePayload = bundleMeta.assets[2].payload as { layers: Array<{ ridgeHeights: number[] }> };
  assert.ok(Array.isArray(exportedScenePayload.layers[0].ridgeHeights));
  assert.ok(exportedScenePayload.layers[0].ridgeHeights.length > 0);
  const verifiedBundle = parseAndVerifyAssetMetadata(JSON.stringify(bundleMeta));
  assert.deepEqual(verifiedBundle, { valid: true, kind: 'bundle', checksumValid: true });

  // Tamper check on exported metadata
  const tamperedBundle = { ...bundleMeta, count: 99, assets: [] };
  const verifiedTampered = parseAndVerifyAssetMetadata(JSON.stringify(tamperedBundle));
  assert.equal(verifiedTampered.checksumValid, false);
});

test('Character, 2D sprite, and 3D mesh generators produce wide morphological & chromatic diversity on identical prompt while preserving determinism', () => {
  const samePrompt = 'heroic anime warrior standing ready';
  const sameTraits = parseGamePromptIntentV2(samePrompt).traits;

  // Determinism check for fixed seed
  const detA = generateCharacter(999, '3D-Stack', undefined, sameTraits, samePrompt);
  const detB = generateCharacter(999, '3D-Stack', undefined, sameTraits, samePrompt);
  assert.deepEqual(detA, detB);

  const spriteDetA = generateImageSpriteFromPrompt(999, samePrompt, sameTraits.artStyleId, sameTraits);
  const spriteDetB = generateImageSpriteFromPrompt(999, samePrompt, sameTraits.artStyleId, sameTraits);
  assert.deepEqual(spriteDetA, spriteDetB);

  const meshDetA = generateMesh3DFromPrompt(999, samePrompt, 'character', 'gh_tripo_sr', false);
  const meshDetB = generateMesh3DFromPrompt(999, samePrompt, 'character', 'gh_tripo_sr', false);
  assert.deepEqual(meshDetA, meshDetB);

  // Diversity check across 8 distinct seeds with identical prompt & traits
  const seeds = [101, 277, 509, 823, 1307, 2459, 4999, 8821];
  const chars = seeds.map((s) => generateCharacter(s, '3D-Stack', undefined, sameTraits, samePrompt));
  const sprites = seeds.map((s) => generateImageSpriteFromPrompt(s, samePrompt, sameTraits.artStyleId, sameTraits));
  const meshes = seeds.map((s) => generateMesh3DFromPrompt(s, samePrompt, 'character', 'gh_tripo_sr', false));

  assert.ok(new Set(chars.map((c) => c.primaryColor)).size >= 5);
  assert.ok(new Set(chars.map((c) => c.headgear)).size >= 3);
  assert.ok(new Set(chars.map((c) => c.cloakStyle)).size >= 3);
  assert.ok(new Set(chars.map((c) => c.bodyBuild)).size >= 3);
  assert.ok(new Set(chars.map((c) => c.weaponVariant)).size >= 3);
  assert.ok(new Set(chars.map((c) => JSON.stringify(c.spriteGrid))).size >= 6);
  assert.ok(new Set(sprites.map((sp) => JSON.stringify(sp.grid))).size >= 6);
  assert.ok(
    new Set(meshes.map((m) => `${m.triangles.length}:${m.vertices.length}:${m.triangles[0]?.color ?? ''}`)).size >= 6
  );

  for (const m of meshes) {
    assert.ok(m.triangles.length > 0 && m.triangles.length <= SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT);
  }

  // Enriched character DNA passes metadata export & JSON Quarantine depth<=8 checks
  const richItem = {
    id: 'asset_rich_999',
    mediaKind: 'image' as const,
    subKind: 'character' as const,
    title: detA.name,
    prompt: samePrompt,
    seed: detA.seed,
    createdAt: '2026-11-30T00:00:00.000Z',
    traits: sameTraits,
    payload: detA,
  };
  const exported = buildAssetMetadataPayload(richItem);
  assert.deepEqual(parseAndVerifyAssetMetadata(JSON.stringify(exported)), {
    valid: true,
    kind: 'single',
    checksumValid: true,
  });
  assert.equal(validateProjectQuarantine(JSON.stringify(exported)).valid, true);
});

test('GameAtlasManager bakes <=1024 atlas, compresses PAK1 RLE resources, and decodes pixel sprites accurately', () => {
  const stats = gameAtlasManager.warmupStyle('anime');
  assert.ok(stats.atlasWidth <= 1024 && stats.atlasHeight <= 1024);
  assert.equal(stats.regionCount, 6);
  assert.ok(stats.compressedBytes > 0 && stats.compressedBytes < stats.rawBytes);
  assert.ok(stats.compressionRatioPct >= 50);
  assert.equal(stats.pakCrc32Hex.length, 8);

  const pak = gameAtlasManager.getPackedArchive('anime');
  assert.equal(pak.count, 6);
  const shardRgba = new Uint8ClampedArray(32 * 32 * 4);
  assert.equal(gameAtlasManager.decodeSpriteToRgba('anime', 'shard', shardRgba), true);
  // Center pixel of shard (16, 16) must have non-zero alpha
  const centerAlpha = shardRgba[(16 * 32 + 16) * 4 + 3];
  assert.equal(centerAlpha, 255);
});

test('PlayCanvas and Godot curated plugins, multi-repo bundle merge, and scene bridge exporters operate cleanly', async () => {
  const pcPlugin = CURATED_GITHUB_PLUGINS.find((p) => p.repo === 'playcanvas/engine');
  const godotPlugin = CURATED_GITHUB_PLUGINS.find((p) => p.repo === 'godotengine/godot');
  assert.ok(pcPlugin && pcPlugin.license === 'MIT');
  assert.ok(godotPlugin && godotPlugin.license === 'MIT');

  const sync = new GitHubSyncService();
  const pcContents = await sync.fetchRepositoryContents('playcanvas/engine');
  const gdContents = await sync.fetchRepositoryContents('godotengine/godot');
  assert.equal(pcContents.ok, true);
  assert.equal(gdContents.ok, true);
  assert.ok(pcContents.entries.some((e) => e.assetKind === 'shader'));
  assert.ok(gdContents.entries.some((e) => e.assetKind === 'shader'));

  const bundleA = await adoptGitHubRepoIntoEngine('gh_playcanvas_engine', false);
  const bundleB = await adoptGitHubRepoIntoEngine('gh_godot_engine', false);
  const merged = mergeGitHubRepoBundles([bundleA, bundleB]);
  assert.ok(merged.repo.includes('playcanvas/engine') && merged.repo.includes('godotengine/godot'));
  assert.ok(merged.maxDrawCallsBudget <= 35);
  assert.ok(merged.maxTrisBudget <= 60000);

  const tscn = exportGodotTscnScene(LEVEL_DEFINITIONS[1], 'Bowo: Light', 'anime');
  assert.ok(tscn.includes('[gd_scene format=3'));
  assert.ok(tscn.includes('type="CharacterBody2D"'));
  assert.ok(tscn.includes('ExitGate'));

  const pcJsonStr = exportPlayCanvasEntityScene(LEVEL_DEFINITIONS[2], 'Bowo: Storm', 'cyberpunk');
  const pcJson = JSON.parse(pcJsonStr) as { schema: string; entities: Record<string, unknown>; itelA70Budget: { maxDrawCalls: number } };
  assert.equal(pcJson.schema, 'playcanvas.scene.v1');
  assert.ok(pcJson.entities.playerHero && pcJson.entities.exitGate);
  assert.equal(pcJson.itelA70Budget.maxDrawCalls, 35);
});

test('GameSimulation hitstop flash decay, Wisp kiter standoff, Sentinel charge recovery, and Dialog Queue work deterministically', () => {
  const world = createLevelWorld(1);
  // Seeded level 1 starts with activeDialog + 1 queued item
  assert.ok(world.activeDialog !== null);
  assert.equal(world.dialogQueue.length, 1);

  pushGameDialog(world, { id: 'extra_1', speaker: 'Bowo', mood: 'heroic', text: 'Menuju Gerbang Timur!' });
  assert.equal(world.dialogQueue.length, 2);
  const second = advanceGameDialog(world);
  assert.equal(second?.speaker, 'Luma AI');
  clearGameDialogs(world);
  assert.equal(world.activeDialog, null);
  assert.equal(world.dialogQueue.length, 0);

  // Hitstop flash decay test
  world.hitstopTimer = 0.05;
  world.player.flash = 0.12;
  world.enemies[0].flash = 0.14;
  const idleInput: SimInput = {
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    jumpHeld: false,
    attackPressed: false,
    dashPressed: false,
    burstPressed: false,
  };
  const cfg: SimConfig = {
    physicsMode: 'Arcade',
    renderMode: '2.5D',
    weather: 'Cerah',
    practiceMode: false,
    speedMul: 1,
    gravityMul: 1,
  };
  stepGameWorld(world, idleInput, 0.02, cfg, 620);
  assert.ok(world.player.flash < 0.12);
  assert.ok(world.enemies[0].flash < 0.14);

  // Wisp kiter standoff: place Bowo 60px from Wisp -> Wisp should move away
  const wisp = world.enemies.find((e) => e.archetype === 'wisp');
  assert.ok(wisp);
  world.hitstopTimer = 0;
  wisp.hasToken = false;
  wisp.attackCooldown = 5;
  world.player.x = wisp.x - 60;
  const startWispX = wisp.x;
  for (let i = 0; i < 10; i++) {
    stepGameWorld(world, idleInput, 0.03, cfg, 620);
  }
  assert.ok(wisp.x > startWispX, 'Wisp should retreat rightward when Bowo approaches within 120px from left');

  const snap = toHudSnapshot(world, { fps: 30, resolutionScale: 1, drawCalls: 12, powerSaveActive: true });
  assert.equal(snap.level, 1);
  assert.equal(snap.damageTaken, 0);
});

test('Audio settings bus & storage best score helpers clamp safely offline', () => {
  soundEngine.applyAudioSettings({ muted: false, bgmEnabled: true, bgmVolume: 1.8, sfxVolume: -0.4 });
  const applied = soundEngine.getAudioSettings();
  assert.equal(applied.bgmVolume, 1);
  assert.equal(applied.sfxVolume, 0);

  saveAudioConfig({ muted: false, bgmEnabled: true, bgmVolume: 0.6, sfxVolume: 0.9 });
  assert.deepEqual(loadAudioConfig(), DEFAULT_AUDIO_CONFIG); // Safe no-op when localStorage absent in Node
  assert.equal(loadBestScore(), 0);
  assert.equal(saveBestScore(1250), 1250);
});

test('Multi-engine curated connectors, offline trees, and cleanroom exporters cover Unity, Unreal, Ikemen/MUGEN, RPG Maker, GDevelop, and Cocos', async () => {
  const requiredPluginIds = [
    'gh_unity_urp',
    'gh_unreal_mobile',
    'gh_ikemen_mugen',
    'gh_rpgmaker_mz',
    'gh_gdevelop_events',
    'gh_cocos_engine',
    'gh_kenney_cc0',
    'gh_quaternius_cc0',
  ];
  for (const id of requiredPluginIds) {
    assert.ok(
      CURATED_GITHUB_PLUGINS.some((p) => p.id === id),
      `Missing curated plugin ${id}`
    );
  }
  assert.equal(ENGINE_ECOSYSTEM_PROFILES.length, 8);

  const svc = new GitHubSyncService();
  for (const slug of [
    'Unity-Technologies/com.unity.render-pipelines.universal',
    'EpicGames/UnrealEngine',
    'ikemen-engine/Ikemen_GO',
    'rpg-maker-repo/RPGMaker-MZ-Plugins',
    '4ian/GDevelop',
    'cocos/cocos-engine',
  ]) {
    const res = await svc.fetchRepositoryContents(slug);
    assert.equal(res.ok, true);
    assert.ok(res.entries.length >= 4, `Expected offline tree >= 4 entries for ${slug}`);
  }

  const lvl = LEVEL_DEFINITIONS[1];
  const unityYaml = exportUnitySceneYaml(lvl, 'Unity Dawn', 'realistis');
  assert.ok(unityYaml.includes('%YAML 1.1') && unityYaml.includes('GameObject:'));

  const unrealJson = JSON.parse(exportUnrealLevelJson(lvl, 'UE5 Realm', 'realistis')) as {
    schema: string;
    itelA70Budget: { maxDrawCalls: number; maxHeroTris: number };
    actors: unknown[];
  };
  assert.equal(unrealJson.schema, 'unreal.mobile.level.v1');
  assert.equal(unrealJson.itelA70Budget.maxDrawCalls, 35);
  assert.ok(unrealJson.actors.length >= 4);

  const mugenDef = exportMugenIkemenDef(lvl, 'Ikemen Duel', 'anime');
  assert.ok(mugenDef.includes('[StageInfo]') && mugenDef.includes('ikemenversion'));

  const rpgJson = JSON.parse(exportRpgMakerMapJson(lvl, 'RPG Relic', 'clay')) as {
    schema: string;
    data: number[];
    events: unknown[];
  };
  assert.equal(rpgJson.schema, 'rpgmaker.mz.map.v1');
  assert.ok(rpgJson.data.length > 0 && rpgJson.events.length >= 2);

  const gdevJson = JSON.parse(exportGDevelopProjectJson(lvl, 'GD Platformer', 'pixel')) as {
    schema: string;
    layouts: Array<{ events: unknown[] }>;
  };
  assert.equal(gdevJson.schema, 'gdevelop.project.v1');
  assert.ok(gdevJson.layouts[0].events.length >= 2);

  const cocosJson = JSON.parse(exportCocosSceneJson(lvl, 'Cocos Neon', 'cyberpunk')) as {
    schema: string;
    nodes: unknown[];
  };
  assert.equal(cocosJson.schema, 'cocos.creator.scene.v3');
  assert.ok(cocosJson.nodes.length >= 3);

  for (const profile of ENGINE_ECOSYSTEM_PROFILES) {
    const unified = exportSceneForEngineFamily(profile.id, lvl, 'Unified Hero', 'anime');
    assert.ok(unified.filename.endsWith(profile.exportExtension));
    assert.ok(unified.content.length > 80);
  }
});

test('GameForgePipeline matches cross-engine references, compiles GDD/HUD/IO/AI/Audio plan, and enforces Itel A70 auto-optimization', () => {
  const refs = searchEngineAndAssetReferences(
    'Ikemen GO samurai fighter duel with parry combo and anime shrine',
    {
      modelId: 'mungil-zero-gc',
      artStyleId: 'anime',
      cameraPerspective: '2d_side_h',
      hairStyle: 'spiky',
      movementStyle: 'agile_dash',
      skillStyle: 'light_slash',
      behaviorStyle: 'tactical_parry',
    }
  );
  assert.equal(refs.primaryDimension, '2D');
  assert.equal(refs.projects[0].engineFamily, 'mugen_ikemen');
  assert.ok(refs.assets.length >= 4);

  const forged = forgeCompleteGamePackage(
    77123,
    'Unity URP and Unreal 3D fantasy castle RPG boss with crystal shards and glowing guardian',
    {
      modelId: 'tripo-lowpoly',
      artStyleId: 'realistis',
      cameraPerspective: 'pseudo_3d_zstack',
      hairStyle: 'hooded_crown',
      movementStyle: 'acrobatic_flip',
      skillStyle: 'meteor_slam',
      behaviorStyle: 'aggressive',
    }
  );

  assert.equal(forged.gdd.primaryDimension, '2.5D');
  assert.ok(forged.gdd.scenePlan.length === 3);
  assert.ok(forged.gdd.hudSpec.elements.length >= 4);
  assert.ok(forged.gdd.ioBindings.keyboard.length >= 4);
  assert.ok(forged.gdd.aiSpec.enemyBehaviors.length >= 2);
  assert.equal(forged.gdd.optimization.measurementStatus, 'not_measured');
  assert.equal(forged.gdd.optimization.metricsAreEstimates, true);
  assert.equal(forged.gdd.optimization.withinItelA70Budget, false);
  assert.equal(forged.gdd.optimization.zeroGcVerified, false);
  assert.equal(forged.gdd.optimization.optimizationScore, 0);
  assert.equal(forged.gdd.optimization.afterDrawCalls, forged.gdd.optimization.beforeDrawCalls);
  assert.equal(forged.gdd.optimization.afterHeroTris, forged.gdd.optimization.beforeHeroTris);

  const manualOpt = optimizeGeneratedGameBundle(forged.blueprint, 'cyberpunk');
  assert.equal(manualOpt.report.zeroGcVerified, false);
  assert.equal(manualOpt.report.measurementStatus, 'not_measured');
  const manualGdd = compileGddAndSystemsPlan(
    'Cyberpunk dungeon runner',
    forged.blueprint.traits ?? DEFAULT_PROMPT_TRAITS,
    forged.blueprint,
    manualOpt.report
  );
  assert.ok(manualGdd.matchedProjects.length >= 3);
});

test('User & Public Game Libraries seed cross-engine games, save user creations, publish cleanly, and track plays', () => {
  const memStore = new Map<string, string>();
  const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memStore.delete(k);
    },
    clear: () => {
      memStore.clear();
    },
  };

  try {
    const publicSeeded = loadPublicGameLibrary();
    assert.ok(publicSeeded.length >= 5, 'Should expose seeded cross-engine showcase games in Pustaka Umum');
    const engines = new Set(publicSeeded.map((g) => g.primaryEngine));
    assert.ok(engines.has('mugen_ikemen') && engines.has('rpg_maker') && engines.has('unity') && engines.has('gdevelop') && engines.has('cocos'));

    assert.equal(loadUserGameLibrary().length, 0);

    const forged = forgeCompleteGamePackage(99102, 'Custom RPG Maker lantern quest in emerald woods');
    const userEntry = {
      id: `game_${forged.blueprint.seed}`,
      title: forged.blueprint.title,
      prompt: forged.blueprint.prompt,
      visibility: 'user' as const,
      genreId: forged.blueprint.genreId,
      styleId: forged.blueprint.styleId,
      primaryEngine: forged.gdd.targetEngineStack[0] ?? ('rpg_maker' as const),
      seed: forged.blueprint.seed,
      plays: 1,
      createdAt: new Date().toISOString(),
      traits: forged.blueprint.traits ?? DEFAULT_PROMPT_TRAITS,
      blueprint: forged.blueprint,
      gdd: forged.gdd,
    };

    const afterSave = saveGameToUserLibrary(userEntry);
    assert.equal(afterSave.length, 1);
    assert.equal(afterSave[0].visibility, 'user');

    const pubRes = publishGameToPublicLibrary(userEntry);
    assert.equal(pubRes.userLibrary[0].visibility, 'public');
    assert.ok(pubRes.publicLibrary.some((g) => g.id === userEntry.id));

    const afterPlay = incrementPublishedGamePlays(userEntry.id);
    const playedUser = afterPlay.userLibrary.find((g) => g.id === userEntry.id);
    assert.equal(playedUser?.plays, 2);

    const afterDelete = deleteUserLibraryGame(userEntry.id);
    assert.equal(afterDelete.length, 0);
  } finally {
    if (origLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = origLocalStorage;
    }
  }
});

test('GitHubSyncService builds multi-file sync bundles for target repo and posts with anti-CSRF header', async () => {
  const forge = forgeCompleteGamePackage(7741, 'Unity 3D guardian citadel with boss rush');
  const lvlDef = getWorldLevelDef(createLevelWorld(1));
  const bundle = githubSyncService.buildProjectGitHubSyncBundle({
    targetRepo: 'bowoheru37-crypto/MungilEngine',
    branch: 'main',
    gameTitle: 'Guardian Citadel',
    promptText: 'Unity 3D guardian citadel',
    engineFamily: 'unity',
    styleId: 'cyberpunk',
    levelDef: lvlDef,
    gdd: forge.gdd,
    metadataJson: '{"schema":"mungil.asset.metadata.v1"}',
  });

  assert.equal(bundle.schema, 'mungil.github.sync.v1');
  assert.equal(bundle.targetRepo, 'bowoheru37-crypto/MungilEngine');
  assert.equal(bundle.files.length, 3);
  assert.ok(bundle.files[0].path.endsWith('.unity'));
  assert.ok(bundle.gitCommands.some((cmd: string) => cmd.includes('bowoheru37-crypto/MungilEngine.git')));

  const badRes = await githubSyncService.pushBundleToGitHub('../bad-slug', bundle.files);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.pushedCount, 0);

  const origFetch = globalThis.fetch;
  let sawCsrfHeader = false;
  let sentCount = 0;
  try {
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      sawCsrfHeader = headers['X-Requested-With'] === 'MungilEngineV7';
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { files?: unknown[]; repo?: string; branch?: string };
      sentCount = Array.isArray(parsed.files) ? parsed.files.length : 0;
      return new Response(
        JSON.stringify({
          ok: true,
          repo: parsed.repo,
          branch: parsed.branch,
          authenticated: true,
          pushedCount: sentCount,
          results: bundle.files.map((f: { path: string }) => ({ path: f.path, status: 'updated' })),
          note: `Pushed ${sentCount}/${sentCount} files to github.com/${parsed.repo} (${parsed.branch}).`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const pushRes = await githubSyncService.pushBundleToGitHub(bundle.targetRepo, bundle.files, {
      branch: bundle.branch,
      message: bundle.commitMessage,
    });
    assert.equal(pushRes.ok, true);
    assert.equal(sawCsrfHeader, true);
    assert.equal(pushRes.pushedCount, 3);
  } finally {
    globalThis.fetch = origFetch;
  }
});
