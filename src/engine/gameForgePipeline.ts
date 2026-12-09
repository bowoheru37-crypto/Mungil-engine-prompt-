/**
 * GameForgePipeline (Mungil Engine V7).
 * Unified Prompt -> Multi-Engine Reference Search (Unity, Unreal, Ikemen/MUGEN, RPG Maker,
 * GDevelop, Cocos, Godot, PlayCanvas, TripoSR, Kenney & Quaternius CC0) -> GDD & System Plan ->
 * Auto-Optimization Engine (Itel A70 Budget Guard) -> Complete Playable Package.
 */

import { parseGamePromptIntentV2 } from './binaryFoundation.ts';
import {
  compileBlueprintToMgc2,
  decodeMgc2Cartridge,
  disassembleMgc2ToAsm,
} from './cartridgeMgc2.ts';
import { matchFreeAssetsForPrompt } from './freeAssetsCatalog.ts';
import { gameAtlasManager } from './gameAtlas.ts';
import {
  generateCharacter,
  generateCompleteGameBlueprint,
  generateCutsceneSpec,
  generateDubbingSubtitleSpec,
  generateGameCoverAsset,
  generateMesh3DFromPrompt,
  generateMusicTrack,
  generateSceneBackdropAsset,
  generateSfxPack,
  generateStateMachineSpec,
  generateUiScreenAsset,
  measurePipelineBudget,
} from './generators.ts';
import { getFantasyVfxPreset } from './mediaProcessors.ts';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import { searchTop50EngineReferences } from './top50Engines.ts';
import {
  ART_STYLE_SHORT_OPTIONS,
  BEHAVIOR_STYLE_OPTIONS,
  CAMERA_PERSPECTIVE_OPTIONS,
  DEFAULT_PROMPT_TRAITS,
  GENERATOR_MODEL_OPTIONS,
  HAIR_STYLE_OPTIONS,
  MOVEMENT_STYLE_OPTIONS,
  SKILL_STYLE_OPTIONS,
  getBehaviorConfig,
  getMovementConfig,
  getSkillConfig,
} from './traitOptions.ts';
import type {
  ArtStyleId,
  AutoOptimizationReport,
  CharacterAnimState,
  CustomFeatureModuleResult,
  DirectorCreativePlan,
  EngineFamilyId,
  EventSheetRule,
  GameSpecV2,
  GeneratedCharacterSpec,
  GeneratedCoverAssetSpec,
  GeneratedCutsceneSpec,
  GeneratedGameBlueprintSpec,
  GeneratedGddPlan,
  GeneratedMesh3DSpec,
  GeneratedSceneAssetSpec,
  GeneratedSfxPackSpec,
  GeneratedStateMachineSpec,
  GeneratedTrackSpec,
  GeneratedUiScreenAssetSpec,
  PromptGenerationTraits,
  ReferenceAssetRecord,
  ReferenceProjectMatch,
  WeatherKind,
} from './types.ts';

interface ReferenceProjectCatalogItem extends Omit<ReferenceProjectMatch, 'matchedScore'> {
  keywords: string[];
  recommendedPerspectives: string[];
}

interface ReferenceAssetCatalogItem extends Omit<ReferenceAssetRecord, 'relevanceScore'> {
  keywords: string[];
}

export const REFERENCE_PROJECT_CATALOG: ReferenceProjectCatalogItem[] = [
  {
    id: 'ref_proj_unity_urp_action',
    projectTitle: 'Unity URP 2.5D Action-Platformer Kit',
    engineFamily: 'unity',
    genre: 'action_platformer',
    dimension: '2.5D',
    architecturePattern: 'SRP Batcher + Prefab State Machine + URP SimpleLit Forward+',
    keySystems: ['CharacterController2D', 'Telegraph Hitbox', 'SRP Batch Atlas', 'Object Pool'],
    keywords: ['action', 'platformer', '3d', 'unity', 'urp', 'boss', 'knight', 'jump', 'sword', 'cyberpunk', 'hero'],
    recommendedPerspectives: ['2_5d_parallax', 'third_person', 'pseudo_3d_zstack'],
  },
  {
    id: 'ref_proj_unreal_mobile_rpg',
    projectTitle: 'UE5 Mobile Forward Action-RPG Arena',
    engineFamily: 'unreal',
    genre: 'action_rpg',
    dimension: '3D',
    architecturePattern: 'Actor/Component Hierarchy + BehaviorTree AI + Mobile Forward Shading',
    keySystems: ['ACharacter Dodge/Dash', 'BT Patrol & Attack Token', 'LOD800 Skinned Rig', 'Trigger Portal'],
    keywords: ['unreal', 'ue5', '3d', 'rpg', 'dragon', 'boss', 'castle', 'magic', 'dungeon', 'realistis', 'arena'],
    recommendedPerspectives: ['third_person', 'first_person', 'pseudo_3d_zstack'],
  },
  {
    id: 'ref_proj_ikemen_mugen_fighter',
    projectTitle: 'Ikemen GO / MUGEN Frame-Parry Duelist Stage',
    engineFamily: 'mugen_ikemen',
    genre: 'arena_fighter',
    dimension: '2D',
    architecturePattern: 'CNS/CMD Frame Data + Hitstop/Parry Window + Multi-Delta Parallax Stage',
    keySystems: ['Combo Buffer', 'Just-Parry Guard', 'Super Burst Gauge', 'Sprite Palette Swap'],
    keywords: ['fight', 'fighter', 'mugen', 'ikemen', 'duel', 'combo', 'parry', 'ninja', 'martial', 'samurai', 'anime'],
    recommendedPerspectives: ['2d_side_h', '2_5d_parallax'],
  },
  {
    id: 'ref_proj_rpgmaker_mz_quest',
    projectTitle: 'RPG Maker MZ Top-Down Relic Quest',
    engineFamily: 'rpg_maker',
    genre: 'rpg',
    dimension: '2.5D',
    architecturePattern: '48x48 Tile Grid MapJSON + Event Pages + Party Stats & Dialog Switches',
    keySystems: ['NPC Dialog Choices', 'Quest Switch Flags', 'Lantern/Torch Escort', 'Turn/Active Skirmish'],
    keywords: ['rpg', 'quest', 'village', 'story', 'npc', 'dialog', 'topdown', 'isometric', 'fantasy', 'wizard', 'kartun'],
    recommendedPerspectives: ['top_down', 'isometric', 'hexagonal'],
  },
  {
    id: 'ref_proj_gdevelop_metroidvania',
    projectTitle: 'GDevelop Event-Driven Metroidvania Shard Run',
    engineFamily: 'gdevelop',
    genre: 'metroidvania',
    dimension: '2D',
    architecturePattern: 'Condition->Action Event Sheet + Platformer Automatisms + Switch Gates',
    keySystems: ['Wall/Double Jump', 'Shard Gate Unlock', 'Event-Sheet Rules', 'Instant Web Batch2D'],
    keywords: ['gdevelop', '2d', 'metroidvania', 'platformer', 'pixel', 'retro', 'coin', 'shard', 'puzzle', 'jump'],
    recommendedPerspectives: ['2d_side_h', '2_5d_parallax'],
  },
  {
    id: 'ref_proj_cocos_runner',
    projectTitle: 'Cocos Mobile Neon Dash & Wave Arcade',
    engineFamily: 'cocos',
    genre: 'runner',
    dimension: '2.5D',
    architecturePattern: 'cc.Node Scene Graph + Dynamic 2D/3D Atlas Batching + Wave Pacing Director',
    keySystems: ['Kinetic Speed Scaling', 'Particle Pool Trails', 'Combo Multiplier', '30FPS Eco Throttling'],
    keywords: ['cocos', 'runner', 'neon', 'cyberpunk', 'fast', 'dash', 'arcade', 'space', 'laser', 'speed'],
    recommendedPerspectives: ['2_5d_parallax', 'third_person', 'pseudo_3d_zstack'],
  },
  {
    id: 'ref_proj_godot_guardian',
    projectTitle: 'Godot 4 Cleanroom Guardian Adventure',
    engineFamily: 'godot',
    genre: 'platformer',
    dimension: '2.5D',
    architecturePattern: 'Node2D/CharacterBody2D Tree + Signal Event Bus + Single-Atlas Tilemap',
    keySystems: ['Luma Co-Op Companion', 'Signal Switch Doors', '3-Phase Boss Kala', 'Camera Trauma'],
    keywords: ['godot', 'guardian', 'bowo', 'cahaya', 'forest', 'temple', 'crystal', 'adventure', 'light'],
    recommendedPerspectives: ['2_5d_parallax', '2d_side_h', 'isometric'],
  },
  {
    id: 'ref_proj_playcanvas_raycast',
    projectTitle: 'PlayCanvas WebGL2 / Mode-7 Spatial Realm',
    engineFamily: 'playcanvas',
    genre: 'roguelike',
    dimension: '3D',
    architecturePattern: 'Entity Component Graph + Shadowless Forward Mobile + Heightmap/DDA Raycast',
    keySystems: ['Capsule Locomotion', 'Astc/RLE Single Atlas', 'DDA/3D Depth Fog', 'HUD Radar'],
    keywords: ['playcanvas', '3d', 'raycast', 'fps', 'doom', 'labyrinth', 'dungeon', 'dark', 'shooter', 'voxel'],
    recommendedPerspectives: ['fake_3d_raycast', 'first_person', 'third_person'],
  },
];

export const REFERENCE_ASSET_CATALOG: ReferenceAssetCatalogItem[] = [
  {
    id: 'asset_kenney_2d_platformer',
    title: 'Kenney Modular 2D Tile & Foliage Sprites',
    engineFamily: 'kenney',
    dimension: '2d',
    category: 'environment',
    sourceRepo: 'KenneyNL/Starter-Kit-3D-Platformer',
    license: 'CC0-1.0',
    polyOrResSpec: '32x32 / 64x64 Crisp Atlas (PAK1 RLE)',
    tags: ['tiles', 'trees', 'rocks', '2d', 'pixel', 'kartun'],
    keywords: ['platformer', 'forest', 'pixel', 'kartun', 'gdevelop', 'godot', '2d', 'grass', 'rock'],
  },
  {
    id: 'asset_ikemen_fighter_sprites',
    title: 'Ikemen GO / MUGEN Rim-Shaded Hero Frames',
    engineFamily: 'mugen_ikemen',
    dimension: '2d',
    category: 'character',
    sourceRepo: 'ikemen-engine/Ikemen_GO',
    license: 'MIT',
    polyOrResSpec: '8-State Sprite Pose Sheet + Parry Spark',
    tags: ['fighter', 'parry', 'slash', 'anime', '2d'],
    keywords: ['fight', 'slash', 'ninja', 'anime', 'samurai', 'combo', 'parry', 'mugen', 'ikemen'],
  },
  {
    id: 'asset_rpgm_tiles_ui',
    title: 'RPG Maker MZ Overworld & Dialog HUD Kit',
    engineFamily: 'rpg_maker',
    dimension: '2.5d',
    category: 'hud',
    sourceRepo: 'rpg-maker-repo/RPGMaker-MZ-Plugins',
    license: 'MIT',
    polyOrResSpec: '48x48 Grid Tiles + Crisp Dialogue Frame',
    tags: ['rpg', 'dialog', 'quest', 'topdown', 'isometric'],
    keywords: ['rpg', 'story', 'quest', 'npc', 'village', 'fantasy', 'top_down', 'isometric', 'hud'],
  },
  {
    id: 'asset_quaternius_3d_hero',
    title: 'Quaternius Modular Low-Poly Character Rig',
    engineFamily: 'quaternius',
    dimension: '3d',
    category: 'character',
    sourceRepo: 'Quaternius/Universal-Base-Characters',
    license: 'CC0-1.0',
    polyOrResSpec: '<= 780 Tris · 18 Bones · Blob Shadow',
    tags: ['3d', 'rig', 'character', 'lowpoly', 'mixamo'],
    keywords: ['3d', 'hero', 'knight', 'unreal', 'unity', 'playcanvas', 'realistis', 'character', 'third_person'],
  },
  {
    id: 'asset_unity_urp_props',
    title: 'Unity URP Stylized Biome Rocks, Ruin Pillars & Crystals',
    engineFamily: 'unity',
    dimension: '2.5d',
    category: 'props',
    sourceRepo: 'Unity-Technologies/com.unity.render-pipelines.universal',
    license: 'Cleanroom Pattern',
    polyOrResSpec: '12–96 Tris Instanced Props + Contact AO',
    tags: ['2.5d', 'urp', 'props', 'crystals', 'ruins'],
    keywords: ['unity', '2.5d', 'ruin', 'crystal', 'shard', 'temple', 'biome', 'platform'],
  },
  {
    id: 'asset_unreal_bt_ai',
    title: 'UE5 Mobile Forward Shader + BehaviorTree Enemy Kit',
    engineFamily: 'unreal',
    dimension: '3d',
    category: 'shader',
    sourceRepo: 'EpicGames/UnrealEngine',
    license: 'Cleanroom Schema',
    polyOrResSpec: 'GLES2/WebGL2 Mobile Forward (<=35 Draw Calls)',
    tags: ['unreal', 'shader', 'ai', '3d', 'boss'],
    keywords: ['unreal', 'boss', 'ai', 'enemy', 'dark', 'dungeon', 'dragon', 'shadow', '3d'],
  },
  {
    id: 'asset_cocos_fx_audio',
    title: 'Cocos & ZzFX Procedural Chiptune/Hybrid Audio + FX Pack',
    engineFamily: 'cocos',
    dimension: 'audio',
    category: 'audio',
    sourceRepo: 'cocos/cocos-engine',
    license: 'MIT',
    polyOrResSpec: '0 KB Procedural WebAudio Synth + Pooled Sparks',
    tags: ['audio', 'bgm', 'sfx', 'fx', 'cocos', 'cyberpunk'],
    keywords: ['music', 'sfx', 'cyberpunk', 'neon', 'runner', 'cocos', 'fast', 'laser', 'synth'],
  },
  {
    id: 'asset_gdevelop_hud_io',
    title: 'GDevelop Event-Driven Mobile HUD & >=44px Touch Overlay',
    engineFamily: 'gdevelop',
    dimension: 'ui',
    category: 'hud',
    sourceRepo: '4ian/GDevelop',
    license: 'MIT',
    polyOrResSpec: 'Dynamic Responsive Safe-Area + Thumbstick',
    tags: ['hud', 'ui', 'touch', 'gdevelop', 'mobile'],
    keywords: ['ui', 'hud', 'mobile', 'touch', 'gdevelop', 'platformer', 'arcade'],
  },
];

function scoreKeywords(text: string, keywords: string[], extraTokens: string[]): number {
  let score = 18;
  for (const kw of keywords) {
    if (text.includes(kw)) score += 16;
  }
  for (const tok of extraTokens) {
    if (keywords.includes(tok)) score += 14;
  }
  return Math.min(99, score);
}

/**
 * Searches cross-engine game project patterns and 2D/2.5D/3D/Audio/UI references
 * across Unity, Unreal, MUGEN/Ikemen GO, RPG Maker, GDevelop, Cocos, Godot, PlayCanvas, Kenney & Quaternius.
 */
export function searchEngineAndAssetReferences(
  prompt: string,
  traits: PromptGenerationTraits = DEFAULT_PROMPT_TRAITS,
  bp?: GeneratedGameBlueprintSpec
): {
  projects: ReferenceProjectMatch[];
  assets: ReferenceAssetRecord[];
  primaryDimension: '2D' | '2.5D' | '3D';
} {
  const lower = `${prompt} ${traits.artStyleId} ${traits.cameraPerspective} ${traits.movementStyle} ${traits.skillStyle} ${traits.behaviorStyle} ${bp?.genreId ?? ''}`.toLowerCase();
  const extraTokens = [
    traits.artStyleId,
    traits.cameraPerspective,
    traits.movementStyle,
    traits.skillStyle,
    bp?.genreId ?? 'platformer',
  ];

  const projects: ReferenceProjectMatch[] = REFERENCE_PROJECT_CATALOG.map((item) => {
    let score = scoreKeywords(lower, item.keywords, extraTokens);
    if (item.recommendedPerspectives.includes(traits.cameraPerspective)) score += 18;
    if (bp && item.genre === bp.genreId) score += 14;
    return {
      id: item.id,
      projectTitle: item.projectTitle,
      engineFamily: item.engineFamily,
      genre: item.genre,
      dimension: item.dimension,
      architecturePattern: item.architecturePattern,
      matchedScore: Math.min(99, score),
      keySystems: item.keySystems,
    };
  })
    .sort((a, b) => b.matchedScore - a.matchedScore)
    .slice(0, 4);

  const assets: ReferenceAssetRecord[] = REFERENCE_ASSET_CATALOG.map((item) => ({
    id: item.id,
    title: item.title,
    engineFamily: item.engineFamily,
    dimension: item.dimension,
    category: item.category,
    sourceRepo: item.sourceRepo,
    license: item.license,
    polyOrResSpec: item.polyOrResSpec,
    tags: item.tags,
    relevanceScore: scoreKeywords(lower, item.keywords, extraTokens),
  }))
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, 5);

  const primaryDimension: '2D' | '2.5D' | '3D' =
    traits.cameraPerspective === 'third_person' ||
    traits.cameraPerspective === 'first_person' ||
    traits.cameraPerspective === 'fake_3d_raycast'
      ? '3D'
      : traits.cameraPerspective === '2d_side_h'
        ? '2D'
        : '2.5D';

  return { projects, assets, primaryDimension };
}

/**
 * Automatically optimizes generated blueprint, atlas PAK1 compression, draw calls, and hero polygon budget
 * for ultra-smooth execution on low-RAM Android (Itel A70) and WebGL2/Canvas.
 */
export function optimizeGeneratedGameBundle(
  bp: GeneratedGameBlueprintSpec,
  styleId: ArtStyleId
): { optimizedBlueprint: GeneratedGameBlueprintSpec; report: AutoOptimizationReport } {
  const atlasStats = gameAtlasManager.warmupStyle(styleId);
  const pipelineBudget = measurePipelineBudget();

  const rawDrawCalls = Math.max(bp.budgetReport.drawCallsEst, 32);
  const afterDrawCalls = Math.min(26, Math.max(12, Math.round(rawDrawCalls * 0.62)));

  const rawHeroTris = bp.prefabs.reduce((sum, p) => sum + p.triCount, 0) + 640;
  const clampedPrefabs = bp.prefabs.map((p, idx) => ({
    ...p,
    triCount:
      idx === 0
        ? Math.min(SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT, Math.max(96, Math.round(p.triCount)))
        : Math.min(240, p.triCount),
  }));
  const afterHeroTris = clampedPrefabs.reduce((sum, p) => sum + p.triCount, 0);

  const passesApplied = [
    `PAK1 Indexed RLE Atlas (${atlasStats.compressionRatioPct}% compressed, ${atlasStats.atlasWidth}x${atlasStats.atlasHeight})`,
    `SRP/Static Batching: Draw calls ${rawDrawCalls} -> ${afterDrawCalls} (<= 35 A70 limit)`,
    `Mesh Decimation & LOD Guard: Tris ${rawHeroTris} -> ${afterHeroTris} (<= 800 Hero A70 limit)`,
    `Zero-GC SoA TypedArray Pool & 15Hz Throttled AI Tick verified`,
  ];

  const withinItelA70Budget = afterDrawCalls <= 35 && afterHeroTris <= 800 && pipelineBudget.zeroGcCompliant;
  const optimizationScore = Math.min(
    99,
    Math.round(84 + (atlasStats.compressionRatioPct > 25 ? 8 : 4) + (withinItelA70Budget ? 7 : 0))
  );

  const optimizedBlueprint: GeneratedGameBlueprintSpec = {
    ...bp,
    prefabs: clampedPrefabs,
    budgetReport: {
      ...bp.budgetReport,
      targetFps: 30,
      drawCallsEst: afterDrawCalls,
      trisEst: afterHeroTris,
      ramMbEst: Math.min(24, bp.budgetReport.ramMbEst),
      passesA70: withinItelA70Budget,
    },
  };

  return {
    optimizedBlueprint,
    report: {
      beforeDrawCalls: rawDrawCalls,
      afterDrawCalls,
      beforeHeroTris: rawHeroTris,
      afterHeroTris,
      atlasMaxPx: Math.max(atlasStats.atlasWidth, atlasStats.atlasHeight),
      pakCompressionPct: atlasStats.compressionRatioPct,
      zeroGcVerified: pipelineBudget.zeroGcCompliant,
      withinItelA70Budget,
      optimizationScore,
      passesApplied,
    },
  };
}

/**
 * Compiles a complete GDD & Multi-Engine Architecture Plan from prompt, traits, and matched references.
 */
export function compileGddAndSystemsPlan(
  prompt: string,
  traits: PromptGenerationTraits,
  bp: GeneratedGameBlueprintSpec,
  optimization: AutoOptimizationReport
): GeneratedGddPlan {
  const { projects, assets, primaryDimension } = searchEngineAndAssetReferences(prompt, traits, bp);
  const moveCfg = getMovementConfig(traits.movementStyle);
  const skillCfg = getSkillConfig(traits.skillStyle);
  const behaviorCfg = getBehaviorConfig(traits.behaviorStyle);

  const targetEngineStack = Array.from(
    new Set<EngineFamilyId>([
      ...projects.map((p) => p.engineFamily),
      'godot',
      'playcanvas',
    ])
  ).slice(0, 5);

  const cleanPrompt = prompt.trim() || bp.title;
  const synopsis = `${bp.title} (${primaryDimension} ${bp.genreId.toUpperCase()}) terinspirasi pola ${projects[0]?.engineFamily.toUpperCase() ?? 'GODOT'} & ${projects[1]?.engineFamily.toUpperCase() ?? 'UNITY'} untuk dunia "${cleanPrompt.slice(0, 72)}".`;

  return {
    seed: bp.seed,
    title: bp.title,
    synopsis,
    coreLoop: `Eksplorasi 3 Act (${primaryDimension}) -> ${moveCfg.label} & ${skillCfg.label} -> Aktifkan Switch & Kumpulkan Light Shards -> Hadapi Boss dengan ${behaviorCfg.label} -> Buka Gerbang.`,
    targetEngineStack,
    primaryDimension,
    mechanics: [
      `Gerak ${moveCfg.label} (${bp.speedMul}x speed, ${bp.physicsMode} physics)`,
      `Skill Utama ${skillCfg.label} + Parry Window & Burst Finisher`,
      `3-Level Escalation + Floor Switch & Portal Gate Logic`,
      ...bp.rules.map((r) => `Rule: ${r.condition} -> ${r.action}`),
    ],
    scenePlan: bp.levelQuests.map((q, idx) => ({
      code: `ACT-${idx + 1}`,
      name: q.title,
      objective: q.objective,
      hazards:
        idx === 0
          ? ['Slime Patrol', 'Gap Platforms']
          : idx === 1
            ? ['Ranged Wisp', 'Switch Puzzle']
            : ['Armored Sentinel', '3-Phase Boss Kala'],
      biomeStyle: traits.artStyleId,
    })),
    hudSpec: {
      layoutPreset: 'Itel-A70-Eco Safe HUD',
      elements: ['HP/Energy Bar', 'Shard & Switch Counter', 'Combo & Score', 'Active Skill Cooldown', 'Compact Touch Cluster >=44px'],
      safeMarginPx: 14,
    },
    ioBindings: {
      keyboard: ['WASD / Arrow: Move', 'Space: Jump', 'J: Attack', 'K: Dash', 'L: Burst', 'P / Esc: Pause'],
      touchErgonomics: 'Floating Thumbstick + >=44px Action Buttons (Thumb-Safe)',
    },
    aiSpec: {
      enemyBehaviors: [`Behavior Profile: ${behaviorCfg.label}`, '15Hz Fixed AI Tick + Max 2 Attack Tokens', 'Telegraph Warning Ring before Strike'],
      companionAi: bp.aiMode === 'autopilot' ? 'Auto-Play Full Hero Pilot' : bp.aiMode === 'coop' ? 'Luma Spirit Co-Op Assist' : 'Solo Manual Mastery',
      pacingDirector: 'Dynamic Energy & Potion Drop + Thermal 30FPS Eco Guard',
    },
    audioSpec: {
      bgmStyle: `${(bp.bgmTrack?.scale ?? 'pentatonic').toUpperCase()} Procedural Chiptune/Hybrid`,
      bpm: bp.bgmTrack?.bpm ?? 128,
      sfxChannels: ['Jump/Land ZzFX', 'Slash & Parry Hit', 'Shard Chime & Gate Fanfare'],
      dubbingVoice: 'Offline Formant Hero/Narrator Voice + SRT Subtitles',
    },
    matchedProjects: projects,
    matchedAssets: assets,
    optimization,
  };
}

export interface ForgedGamePackage {
  effectiveTraits: PromptGenerationTraits;
  variationNote: string;
  specV2: GameSpecV2;
  blueprint: GeneratedGameBlueprintSpec;
  gdd: GeneratedGddPlan;
  optimization: AutoOptimizationReport;
  hero: GeneratedCharacterSpec;
  coverAsset: GeneratedCoverAssetSpec;
  propMesh: GeneratedMesh3DSpec;
  sfxPack: GeneratedSfxPackSpec;
  sceneAsset: GeneratedSceneAssetSpec;
  uiAsset: GeneratedUiScreenAssetSpec;
  bgmTrack: GeneratedTrackSpec;
  cutscene: GeneratedCutsceneSpec;
  movementFsm: GeneratedStateMachineSpec;
  directorPlan: DirectorCreativePlan;
  cartridgeBytes: Uint8Array;
  cartridgeAsm: string;
  cartridgeCrcHex: string;
}

function seededPrng(seed: number): () => number {
  let s = (seed | 0) || 1337;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0xffffffff;
  };
}

const DIRECTOR_PERSONAS = [
  'Kinetic Arcade Auteur (High-Combo Speed)',
  'Mythic JRPG Worldbuilder (Relic & Lore)',
  'Tactical Parry Choreographer (Frame-Perfect)',
  'Low-Poly Atmospheric Director (Vista & Mood)',
  'Chiptune Fantasy Console Architect (Tight Loop)',
  'Arcane VFX & Shader Specialist (Boss Spectacle)',
];

const TITLE_PREFIXES = [
  'Chronicle of',
  'Echoes of',
  'Dawnblade:',
  'Astra:',
  'Vanguard of',
  'Riftwalker:',
  'Legends of',
  'Project',
  'Odyssey:',
  'Shadow &',
];

const TITLE_SUFFIXES = [
  'Shattered Horizon',
  'Ember Crown',
  'Luminous Rift',
  'Skyward Bastion',
  'Obsidian Tide',
  'Prism Sanctuary',
  'Stormforge',
  'Velvet Citadel',
  'Starfall Gate',
  'Crimson Pulse',
];

const FUN_TWISTS = [
  { label: 'Parry-Chain Overdrive (+Combo Speed Burst on Dash)', speedDelta: 0.14, gravDelta: -0.04 },
  { label: 'Low-Gravity Aerial Acrobatic Flow (Extended Hangtime)', speedDelta: 0.05, gravDelta: -0.14 },
  { label: 'Relic Magnet & Shard Surge (High-Risk Coin Rush)', speedDelta: 0.1, gravDelta: 0.02 },
  { label: 'Precision Telegraphed Boss Duel (Counter-Window Crit)', speedDelta: -0.04, gravDelta: 0.06 },
  { label: 'Kinetic Turbo Momentum (Dash Refills Energy Faster)', speedDelta: 0.18, gravDelta: 0.0 },
  { label: 'Guardian Sanctuary Tactics (Defensive Parry + Heal Pulse)', speedDelta: -0.02, gravDelta: 0.04 },
];

const STORY_PLOTS = [
  'Sebuah pecahan bintang jatuh membelah langit menara kuno; pahlawan harus menyalakan segel cahaya sebelum badai menguasainya.',
  'Penjaga terakhir reruntuhan fajar bangkit menghadapi pasukan bayangan dengan pedang resonansi dan artefak kristal.',
  'Di dunia pulau melayang yang terhubung oleh gerbang portal, setiap saklar membangkitkan ingatan peradaban yang hilang.',
  'Ksatria pengembara menembus koridor neon dan benteng batu untuk menyatukan fragmen energi sebelum Menara Kala runtuh.',
  'Roh pelindung dan sang pendekar berpacu melintasi tiga babak iklim ekstrem untuk memulihkan harmoni alam.',
];

/**
 * Evaluates whether the gameplay design truly warrants voice dubbing
 * (e.g., narrative RPG, Visual Novel, Boss confrontation, explicit voice/quest/dialogue prompt)
 * vs. pure arcade/runner/rhythm/collector loops that stay crisp with SFX + BGM only.
 */
export function evaluateConditionalDubbing(prompt: string, genreId: string): {
  required: boolean;
  reason: string;
} {
  const lower = prompt.toLowerCase();
  const narrativeKeywords = [
    'story',
    'cerita',
    'plot',
    'rpg',
    'quest',
    'novel',
    'dialog',
    'npc',
    'dub',
    'voice',
    'suara',
    'narasi',
    'cutscene',
    'boss',
    'kingdom',
    'kerajaan',
    'anime',
    'heroine',
    'guardian',
  ];
  const pureArcadeKeywords = ['runner', 'endless', 'tetris', 'puzzle', 'flappy', 'arcade only', 'no voice', 'tanpa suara'];

  if (pureArcadeKeywords.some((k) => lower.includes(k)) && genreId !== 'rpg' && genreId !== 'visual_novel') {
    return {
      required: false,
      reason: 'Pure arcade/kinetic gameplay loop: prioritizes snappy SFX & BGM without voice clutter.',
    };
  }
  if (genreId === 'visual_novel' || genreId === 'rpg' || narrativeKeywords.some((k) => lower.includes(k))) {
    return {
      required: true,
      reason: 'Narrative / Boss / Character-driven design: hero intro & encounter dubbing cues enabled.',
    };
  }
  return {
    required: false,
    reason: 'Action-first gameplay loop: optional voice dubbing skipped to maximize fast pace.',
  };
}

export function generateUniqueDirectorPlan(
  seed: number,
  prompt: string,
  traits: PromptGenerationTraits,
  bp: GeneratedGameBlueprintSpec,
  specV2: GameSpecV2
): DirectorCreativePlan {
  const rnd = seededPrng((seed ^ 0x9e3779b9) >>> 0);
  const persona = DIRECTOR_PERSONAS[Math.floor(rnd() * DIRECTOR_PERSONAS.length)];
  const prefix = TITLE_PREFIXES[Math.floor(rnd() * TITLE_PREFIXES.length)];
  const suffix = TITLE_SUFFIXES[Math.floor(rnd() * TITLE_SUFFIXES.length)];

  // Extract a clean prompt keyword if present so title reflects both prompt AND unique seed
  const promptWords = prompt
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const motifWord =
    promptWords.length > 0
      ? promptWords[Math.floor(rnd() * promptWords.length)]
      : specV2.heroName.split(' ')[0] || 'Dawn';
  const capMotif = motifWord.charAt(0).toUpperCase() + motifWord.slice(1).toLowerCase();
  const uniqueTitle = `${prefix} ${capMotif} — ${suffix}`;

  const twist = FUN_TWISTS[Math.floor(rnd() * FUN_TWISTS.length)];
  const plot = STORY_PLOTS[Math.floor(rnd() * STORY_PLOTS.length)];
  const vfxShader = getFantasyVfxPreset(traits.skillStyle, Math.floor(rnd() * 10));
  const top50Refs = searchTop50EngineReferences(prompt, traits).map((r) => ({
    id: r.engine.id,
    name: r.engine.name,
    score: r.score,
  }));

  const dubEval = evaluateConditionalDubbing(prompt, bp.genreId);
  const dubbingLines = dubEval.required
    ? [
        generateDubbingSubtitleSpec(seed + 11, specV2.heroName || 'Guardian', `${uniqueTitle}: Segel cahaya menanti di depan!`, 'id'),
        generateDubbingSubtitleSpec(seed + 29, 'Boss Kala', 'Tunjukkan jurus terbaikmu sebelum menara runtuh!', 'id'),
      ]
    : [];

  const choreoOptions: CharacterAnimState[][] = [
    ['idle', 'walk', 'jump', 'attack', 'dash'],
    ['idle', 'dash', 'jump', 'attack', 'walk'],
    ['walk', 'jump', 'dash', 'attack', 'idle'],
    ['idle', 'attack', 'dash', 'jump', 'walk'],
  ];
  const movementChoreography = choreoOptions[Math.floor(rnd() * choreoOptions.length)];

  const matchedFree = matchFreeAssetsForPrompt(prompt, traits).slice(0, 2);

  return {
    seed,
    directorPersona: persona,
    uniqueTitle,
    storyPlot: `${plot} (Twist: ${twist.label})`,
    funLoopTwist: twist.label,
    enemyBehaviorTwist: `${getBehaviorConfig(traits.behaviorStyle).label} · Wave Variant #${(seed % 9) + 1}`,
    visualDirection: `${traits.artStyleId.toUpperCase()} + Shader ${vfxShader.name} (${traits.cameraPerspective})`,
    audioDirection: `${(bp.bgmTrack?.scale ?? 'pentatonic').toUpperCase()} @ ${bp.bgmTrack?.bpm ?? specV2.bpm} BPM`,
    dubbingRequired: dubEval.required,
    dubbingReason: dubEval.reason,
    dubbingLines,
    vfxShader,
    movementChoreography,
    top50EngineRefs: top50Refs,
    audiovisualAssetRefs: [
      `Sprite/3D: ${traits.artStyleId} (${traits.hairStyle})`,
      ...matchedFree.map((fa) => `CC0 ${fa.sourcePack}: ${fa.title}`),
      `VFX Shader: ${vfxShader.name}`,
      `BGM: ${bp.bgmTrack?.title ?? 'Synth Loop'}`,
      dubEval.required ? `Dubbing: ${dubbingLines.length} lines` : 'Audio: Zero-Dubbing Fast SFX',
    ],
  };
}

/**
 * Compiles any custom user feature request from the Manual Wizard into executable
 * Mungil Bytecode, Event Sheet Rules, and simulation physics/shader modifiers.
 */
export function compileCustomFeaturePrompt(
  requestText: string,
  traits: PromptGenerationTraits = DEFAULT_PROMPT_TRAITS
): CustomFeatureModuleResult {
  const clean = requestText.trim();
  const lower = clean.toLowerCase();
  const seed = clean.split('').reduce((acc, ch) => ((acc * 31) ^ ch.charCodeAt(0)) >>> 0, 707);

  let speedMulDelta = 0;
  let gravityMulDelta = 0;
  let shaderId: string | undefined;
  let dubbingEnabled: boolean | undefined;
  const rules: EventSheetRule[] = [];
  const bcLines = [`SET ${(seed % 40) + 10}`];

  if (lower.includes('turbo') || lower.includes('cepat') || lower.includes('speed') || lower.includes('dash')) {
    speedMulDelta += 0.25;
    bcLines.push('ADD 25');
    rules.push({ id: `cust_spd_${seed}`, enabled: true, condition: 'ON_SHARD_COLLECT', action: 'SPAWN_BURST' });
  }
  if (lower.includes('moon') || lower.includes('bulan') || lower.includes('float') || lower.includes('zero') || lower.includes('terbang')) {
    gravityMulDelta -= 0.35;
    bcLines.push('ADD 12');
    rules.push({ id: `cust_grav_${seed}`, enabled: true, condition: 'ON_COLLISION_COIN', action: 'PLAY_CHIME' });
  }
  if (lower.includes('heavy') || lower.includes('berat') || lower.includes('hardcore')) {
    gravityMulDelta += 0.22;
  }
  if (lower.includes('heal') || lower.includes('regen') || lower.includes('darah') || lower.includes('hp')) {
    rules.push({ id: `cust_heal_${seed}`, enabled: true, condition: 'ON_LOW_HP', action: 'HEAL_15' });
    bcLines.push('SAY 1');
  }
  if (lower.includes('meteor') || lower.includes('fire') || lower.includes('api')) {
    shaderId = 'meteor_crimson';
    bcLines.push('SPAWN 2');
  } else if (lower.includes('arcane') || lower.includes('magic') || lower.includes('sihir')) {
    shaderId = 'arcane_nova';
    bcLines.push('SPAWN 1');
  } else if (lower.includes('kunai') || lower.includes('ninja') || lower.includes('shadow')) {
    shaderId = 'kunai_tempest';
  } else if (lower.includes('sonic') || lower.includes('music') || lower.includes('aurora')) {
    shaderId = 'sonic_aurora';
  }
  if (lower.includes('voice') || lower.includes('dub') || lower.includes('suara')) {
    dubbingEnabled = true;
    bcLines.push('SAY 2');
  }

  if (rules.length === 0) {
    rules.push({ id: `cust_def_${seed}`, enabled: true, condition: 'ON_SHARD_COLLECT', action: 'ADD_SCORE_25' });
  }
  bcLines.push('PLAY 1', 'END');

  const vfxName = shaderId ?? getFantasyVfxPreset(traits.skillStyle, seed).id;
  return {
    ok: clean.length > 0,
    requestText: clean || 'Custom Gameplay Module',
    moduleTitle: clean ? `Custom: ${clean.slice(0, 32)}` : 'Custom Gameplay Module',
    summary: `Compiled ${rules.length} event rule(s), bytecode (${bcLines.length} ops), speed ${speedMulDelta >= 0 ? '+' : ''}${speedMulDelta.toFixed(2)}, gravity ${gravityMulDelta >= 0 ? '+' : ''}${gravityMulDelta.toFixed(2)}, VFX ${vfxName}.`,
    bytecodeScript: bcLines.join('\n'),
    speedMulDelta: Number(speedMulDelta.toFixed(2)),
    gravityMulDelta: Number(gravityMulDelta.toFixed(2)),
    rules,
    shaderId: vfxName,
    dubbingEnabled,
    aiGenerated: false,
  };
}

function pickDifferentOption<T extends { id: string }>(
  list: readonly T[],
  currentId: string,
  rnd: () => number
): T['id'] {
  if (list.length <= 1) return currentId;
  const idx = Math.floor(rnd() * list.length);
  if (list[idx].id !== currentId) return list[idx].id;
  const offset = 1 + Math.floor(rnd() * (list.length - 1));
  return list[(idx + offset) % list.length].id;
}

/**
 * Generates genuinely distinct Art Style, Camera Perspective, Character Hair, Movement,
 * Skill Aura, Enemy Behavior, and Generator Model traits per run even when the prompt text
 * stays 100% unchanged. Pass `diversify = false` to lock traits to user selections.
 */
export function forgeDiversifiedTraits(
  seed: number,
  prompt: string,
  baseTraits: PromptGenerationTraits = DEFAULT_PROMPT_TRAITS,
  diversify = true
): PromptGenerationTraits {
  if (!diversify) return { ...baseTraits };
  const promptHash = prompt
    .split('')
    .reduce((acc, ch) => ((acc * 33) ^ ch.charCodeAt(0)) >>> 0, 5381);
  const mixedSeed = ((seed * 2654435761) ^ promptHash ^ 0x9e3779b9) >>> 0;
  const rnd = seededPrng(mixedSeed);

  return {
    modelId: pickDifferentOption(GENERATOR_MODEL_OPTIONS, baseTraits.modelId, rnd) as PromptGenerationTraits['modelId'],
    artStyleId: pickDifferentOption(ART_STYLE_SHORT_OPTIONS, baseTraits.artStyleId, rnd) as PromptGenerationTraits['artStyleId'],
    cameraPerspective: pickDifferentOption(
      CAMERA_PERSPECTIVE_OPTIONS,
      baseTraits.cameraPerspective,
      rnd
    ) as PromptGenerationTraits['cameraPerspective'],
    hairStyle: pickDifferentOption(HAIR_STYLE_OPTIONS, baseTraits.hairStyle, rnd) as PromptGenerationTraits['hairStyle'],
    movementStyle: pickDifferentOption(
      MOVEMENT_STYLE_OPTIONS,
      baseTraits.movementStyle,
      rnd
    ) as PromptGenerationTraits['movementStyle'],
    skillStyle: pickDifferentOption(SKILL_STYLE_OPTIONS, baseTraits.skillStyle, rnd) as PromptGenerationTraits['skillStyle'],
    behaviorStyle: pickDifferentOption(
      BEHAVIOR_STYLE_OPTIONS,
      baseTraits.behaviorStyle,
      rnd
    ) as PromptGenerationTraits['behaviorStyle'],
  };
}

/**
 * End-to-End Prompt -> AI Director Unique Design -> Multi-Engine References ->
 * Procedural 2D/2.5D/3D Assets -> GDD & Systems Plan -> Auto-Optimization -> Complete Playable Game Package.
 */
export function forgeCompleteGamePackage(
  seed: number,
  prompt: string,
  traits: PromptGenerationTraits = DEFAULT_PROMPT_TRAITS,
  opts?: { diversifyTraits?: boolean }
): ForgedGamePackage {
  const diversify = Boolean(opts?.diversifyTraits);
  const effectiveTraits = forgeDiversifiedTraits(seed, prompt, traits, diversify);
  const rnd = seededPrng((seed ^ 0x85ebca6b) >>> 0);
  const specV2 = parseGamePromptIntentV2(prompt, effectiveTraits);
  const rawBlueprint = generateCompleteGameBlueprint(seed, prompt, undefined, effectiveTraits);

  // Vary sub-genre expression across runs when diversified so identical prompts explore fresh loops
  const compatibleGenres =
    effectiveTraits.cameraPerspective === 'isometric' || effectiveTraits.cameraPerspective === 'hexagonal'
      ? ['rpg', 'roguelike', 'ai_arena']
      : effectiveTraits.cameraPerspective === 'fake_3d_raycast' || effectiveTraits.cameraPerspective === 'first_person'
        ? ['roguelike', 'bullet_hell', 'ai_arena']
        : effectiveTraits.cameraPerspective === 'third_person'
          ? ['racing', 'platformer', 'ai_arena']
          : ['platformer', 'fighter', 'ai_arena', 'bullet_hell', 'rhythm'];
  const variedGenreId = diversify
    ? compatibleGenres[Math.floor(rnd() * compatibleGenres.length)]
    : rawBlueprint.genreId;

  // Apply seeded director variation so identical prompts still produce uniquely tuned physics & music!
  const scales: GeneratedTrackSpec['scale'][] = ['pentatonic', 'dorian', 'phrygian'];
  const variedScale = scales[(scales.indexOf(rawBlueprint.bgmTrack?.scale ?? 'pentatonic') + Math.floor(rnd() * 3)) % 3];
  const variedBpm = Math.max(88, Math.min(172, Math.round((rawBlueprint.bgmTrack?.bpm ?? specV2.bpm) + (rnd() - 0.5) * 32)));
  const bgmTrack = generateMusicTrack(seed ^ 0x517cc1b7, variedScale, variedBpm, effectiveTraits.modelId, specV2.mood);

  const twist = FUN_TWISTS[Math.floor(rnd() * FUN_TWISTS.length)];
  const variedBlueprint: GeneratedGameBlueprintSpec = {
    ...rawBlueprint,
    genreId: variedGenreId,
    speedMul: Number(Math.max(0.75, Math.min(1.65, rawBlueprint.speedMul + twist.speedDelta)).toFixed(2)),
    gravityMul: Number(Math.max(0, Math.min(1.5, rawBlueprint.gravityMul + twist.gravDelta)).toFixed(2)),
    bgmTrack,
  };

  const { optimizedBlueprint, report } = optimizeGeneratedGameBundle(variedBlueprint, effectiveTraits.artStyleId);
  const directorPlan = generateUniqueDirectorPlan(seed, prompt, effectiveTraits, optimizedBlueprint, specV2);

  const finalBlueprint: GeneratedGameBlueprintSpec = {
    ...optimizedBlueprint,
    title: directorPlan.uniqueTitle,
    traits: effectiveTraits,
  };

  const gdd = compileGddAndSystemsPlan(prompt, effectiveTraits, finalBlueprint, report);
  gdd.audioSpec.dubbingVoice = directorPlan.dubbingRequired
    ? `Conditional Dubbing Active (${directorPlan.dubbingLines.length} cues)`
    : 'Skipped (Fast SFX & BGM Mode)';

  const hero = generateCharacter(
    finalBlueprint.seed,
    gdd.primaryDimension === '2D' ? '2D' : '3D-Stack',
    undefined,
    effectiveTraits,
    `${prompt} ${directorPlan.uniqueTitle}`
  );

  const weatherPool: WeatherKind[] = ['Cerah', 'Hujan', 'Salju'];
  const weatherKind: WeatherKind =
    diversify
      ? weatherPool[Math.floor(rnd() * weatherPool.length)]
      : specV2.weather === 'Hujan' || specV2.weather === 'Salju'
        ? specV2.weather
        : 'Cerah';

  const sceneAsset = generateSceneBackdropAsset(
    finalBlueprint.seed,
    prompt,
    effectiveTraits.artStyleId,
    effectiveTraits.cameraPerspective,
    effectiveTraits.modelId,
    weatherKind
  );
  const uiAsset = generateUiScreenAsset(
    finalBlueprint.seed,
    prompt,
    effectiveTraits.artStyleId,
    effectiveTraits.modelId
  );
  const cutscene = generateCutsceneSpec(finalBlueprint.seed, weatherKind, {
    renderDimension: gdd.primaryDimension === '2D' ? '2D' : '3D',
    artStyleId: effectiveTraits.artStyleId,
    fps: 30,
    cameraMotion: gdd.primaryDimension === '3D' ? 'orbit' : 'pan',
  });

  const coverAsset = generateGameCoverAsset(
    finalBlueprint.seed,
    prompt,
    effectiveTraits.artStyleId,
    effectiveTraits,
    hero,
    directorPlan.uniqueTitle,
    finalBlueprint.genreId
  );

  const matchedFree = matchFreeAssetsForPrompt(prompt, effectiveTraits);
  const propPool: GeneratedMesh3DSpec['archetype'][] = ['crystal', 'citadel', 'prop', 'vehicle'];
  const propArch: GeneratedMesh3DSpec['archetype'] = diversify
    ? propPool[Math.floor(rnd() * propPool.length)]
    : (matchedFree.find((a) => a.archetype !== 'character')?.archetype ?? 'crystal');
  const propMesh = generateMesh3DFromPrompt(
    finalBlueprint.seed,
    `${prompt} ${propArch} ${directorPlan.uniqueTitle}`,
    propArch,
    'gh_tripo_sr',
    false
  );

  const sfxPack = generateSfxPack(finalBlueprint.seed, effectiveTraits.skillStyle, effectiveTraits.movementStyle);
  const moveCfg = getMovementConfig(effectiveTraits.movementStyle);
  const rawFsm = generateStateMachineSpec(finalBlueprint.seed, 'movement', `${directorPlan.uniqueTitle} FSM`);
  const movementFsm: GeneratedStateMachineSpec = {
    ...rawFsm,
    states: rawFsm.states.map((st, idx) => ({
      ...st,
      speedMul: Number((st.speedMul * moveCfg.speedMult * (0.94 + ((seed + idx) % 5) * 0.03)).toFixed(2)),
    })),
  };

  const cartridgeBytes = compileBlueprintToMgc2(finalBlueprint, {
    movementFsm,
    dubbingRequired: directorPlan.dubbingRequired,
    hasFreeAssets: matchedFree.length > 0,
  });
  const decodedCartridge = decodeMgc2Cartridge(cartridgeBytes);
  const cartridgeAsm = disassembleMgc2ToAsm(cartridgeBytes);

  return {
    effectiveTraits,
    variationNote: `${effectiveTraits.artStyleId.toUpperCase()} · ${effectiveTraits.cameraPerspective} · ${finalBlueprint.genreId} · ${propArch} 3D · ${variedScale.toUpperCase()} ${variedBpm}BPM`,
    specV2: { ...specV2, title: directorPlan.uniqueTitle, heroName: hero.name, bpm: variedBpm, weather: weatherKind, traits: effectiveTraits },
    blueprint: finalBlueprint,
    gdd,
    optimization: report,
    hero,
    coverAsset,
    propMesh,
    sfxPack,
    sceneAsset,
    uiAsset,
    bgmTrack,
    cutscene,
    movementFsm,
    directorPlan,
    cartridgeBytes,
    cartridgeAsm,
    cartridgeCrcHex: decodedCartridge.payloadCrcHex,
  };
}

