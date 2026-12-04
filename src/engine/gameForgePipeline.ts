/**
 * GameForgePipeline (Mungil Engine V7).
 * Unified Prompt -> Multi-Engine Reference Search (Unity, Unreal, Ikemen/MUGEN, RPG Maker,
 * GDevelop, Cocos, Godot, PlayCanvas, TripoSR, Kenney & Quaternius CC0) -> GDD & System Plan ->
 * Auto-Optimization Engine (Itel A70 Budget Guard) -> Complete Playable Package.
 */

import { parseGamePromptIntentV2 } from './binaryFoundation';
import { gameAtlasManager } from './gameAtlas';
import {
  generateCharacter,
  generateCompleteGameBlueprint,
  generateCutsceneSpec,
  generateMusicTrack,
  generateSceneBackdropAsset,
  generateUiScreenAsset,
  measurePipelineBudget,
} from './generators';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d';
import { DEFAULT_PROMPT_TRAITS, getBehaviorConfig, getMovementConfig, getSkillConfig } from './traitOptions';
import type {
  ArtStyleId,
  AutoOptimizationReport,
  EngineFamilyId,
  GameSpecV2,
  GeneratedCharacterSpec,
  GeneratedCutsceneSpec,
  GeneratedGameBlueprintSpec,
  GeneratedGddPlan,
  GeneratedSceneAssetSpec,
  GeneratedTrackSpec,
  GeneratedUiScreenAssetSpec,
  PromptGenerationTraits,
  ReferenceAssetRecord,
  ReferenceProjectMatch,
  WeatherKind,
} from './types';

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

  // Return '3D' strictly for genres backed by the real Three.js WebGL renderer (`open_world_3d`).
  const primaryDimension: '2D' | '2.5D' | '3D' = bp
    ? bp.genreId === 'open_world_3d'
      ? '3D'
      : bp.renderMode === '2D'
        ? '2D'
        : '2.5D'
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

  // Preserve estimates. The current Canvas renderer does not perform GPU batching,
  // mesh decimation or physical-device memory measurement in this function.
  const estimatedDrawCalls = Number.isFinite(bp.budgetReport.drawCallsEst)
    ? Math.max(0, Math.round(bp.budgetReport.drawCallsEst))
    : 0;
  const estimatedHeroTris = bp.prefabs.reduce(
    (sum, prefab) => sum + (Number.isFinite(prefab.triCount) ? Math.max(0, prefab.triCount) : 0),
    0
  );
  const preservedPrefabs = bp.prefabs.map((prefab) => ({ ...prefab }));
  const notes = [
    'Draw calls, triangle counts and RAM are blueprint estimates, not renderer/device measurements.',
    'No SRP batching, GPU draw-call reduction or mesh decimation is performed by this planning function.',
    'A physical low-end Android/WebView benchmark is required before marking the itel A70 budget as passed.',
    'The static hot-path audit is a source-level heuristic and does not prove zero runtime garbage collection.',
  ];

  const optimizedBlueprint: GeneratedGameBlueprintSpec = {
    ...bp,
    prefabs: preservedPrefabs,
    budgetReport: {
      ...bp.budgetReport,
      targetFps: 30,
      drawCallsEst: estimatedDrawCalls,
      trisEst: estimatedHeroTris,
      ramMbEst: bp.budgetReport.ramMbEst,
      passesA70: false,
    },
  };

  return {
    optimizedBlueprint,
    report: {
      beforeDrawCalls: estimatedDrawCalls,
      afterDrawCalls: estimatedDrawCalls,
      beforeHeroTris: estimatedHeroTris,
      afterHeroTris: estimatedHeroTris,
      atlasMaxPx: Math.max(atlasStats.atlasWidth, atlasStats.atlasHeight),
      pakCompressionPct: atlasStats.compressionRatioPct,
      zeroGcVerified: false,
      withinItelA70Budget: false,
      optimizationScore: 0,
      passesApplied: [
        `PAK1 indexed RLE atlas warmed: ${atlasStats.compressionRatioPct}% compression metadata.`,
        'Blueprint estimates preserved without claiming unmeasured renderer optimizations.',
      ],
      measurementStatus: 'not_measured',
      metricsAreEstimates: true,
      staticHotPathAudit: pipelineBudget.zeroGcCompliant,
      notes,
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
  const promptIntent = parseGamePromptIntentV2(prompt, traits);
  const capabilityWarnings: Record<string, string> = {
    rpg: 'Full quest graph, dialogue branches, inventory and persistent progression are not connected to the current starter runtime.',
    metroidvania: 'Persistent ability unlocks and interconnected room transitions are not connected.',
    roguelike: 'Procedural room graph, permadeath and meta-progression are not fully implemented.',
    survival: 'Long-lived resource simulation, crafting and survival meters are not connected.',
    fighter: 'Frame-accurate fighting-game combat, hitstop and full move-cancel data are not implemented.',
    visual_novel: 'Branching dialogue state, localization and save-backed story flags are not connected.',
    tower_defense: 'Tower placement, targeting, wave simulation and upgrade economy are not implemented.',
    idle: 'Persistent economy, offline progress and long-duration timers are not implemented.',
    rhythm: 'A beat-chart timing engine and audio-synchronized note judge are not connected.',
    ai_arena: 'Online co-op and authoritative multiplayer simulation are not implemented.',
    racing: 'Vehicle dynamics, car models, track spline simulation and true 3D driving are not implemented; the current template is a 3-lane runner.',
  };
  const promptWarnings = [
    ...(promptIntent.warnings ?? []),
    ...(capabilityWarnings[bp.genreId] ? [capabilityWarnings[bp.genreId]] : []),
    ...(/\b(multiplayer|online|networked|co[- ]?op)\b/i.test(prompt)
      ? ['Online multiplayer is not connected; the current game runs locally and has no authoritative race/game server.']
      : []),
    ...(/\bvideo\b|cutscene|cinematic|video export/i.test(prompt)
      ? ['Video output is currently a cutscene/storyboard specification; no rendered video encoder or hosted video generator is connected to this local forge.']
      : []),
    ...(/\bvoice\b|dubbing|narration|voice[- ]?over/i.test(prompt)
      ? ['Voice/dubbing output is a plan only; no speech synthesis or recorded voice asset is produced by this local forge.']
      : []),
  ];
  const { projects, assets, primaryDimension } = searchEngineAndAssetReferences(prompt, traits, bp);
  const moveCfg = getMovementConfig(traits.movementStyle);
  const skillCfg = getSkillConfig(traits.skillStyle);
  const behaviorCfg = getBehaviorConfig(traits.behaviorStyle);
  const targetEngineStack = Array.from(
    new Set<EngineFamilyId>([...projects.map((p) => p.engineFamily), 'godot', 'playcanvas'])
  ).slice(0, 5);
  const cleanPrompt = prompt.trim() || bp.title;
  const synopsis = `${bp.title} (${primaryDimension} ${bp.genreId.toUpperCase()}) adapts ${projects[0]?.engineFamily.toUpperCase() ?? 'GODOT'} patterns to "${cleanPrompt.slice(0, 72)}".`;

  const plan = (() => {
    switch (bp.genreId) {
      case 'racing':
        return {
          loop: 'Enter a 3-lane Mode-7 sprint → shift lanes to avoid traffic and track hazards → collect permitted pickups → maintain speed → cross the finish gate.',
          mechanics: ['Lane-based steering and bounded acceleration', 'Obstacle/traffic avoidance and checkpoint progression', 'Boost/pickup scoring and finish-gate condition'],
          hazards: [['Traffic barriers', 'Lane hazards'], ['Dense traffic patterns', 'Road obstacles'], ['Final sprint hazards', 'Finish gate']],
          hud: ['Distance / race progress', 'Speed and score', 'Lane indicator', 'Boost / pickup state', 'Touch lane controls'],
          keyboard: ['A / Left: move one lane left', 'D / Right: move one lane right', 'Space: action where supported', 'P / Esc: pause'],
          touch: 'Large left/right lane buttons with contextual action; this runtime is a 3-lane runner, not a vehicle cockpit.',
          ai: ['Bounded obstacle/traffic pattern pacing', '15Hz AI budget where AI actors are enabled', 'Vehicle-rival simulation is not connected'],
          pacing: 'Distance and obstacle cadence scale within bounded runner difficulty limits.',
          sfx: ['Lane shift / movement cue', 'Pickup chime', 'Obstacle impact and finish cue'],
        };
      case 'rhythm':
        return {
          loop: 'Select a track → read incoming beat lanes → hit notes on the timing line → maintain combo → finish the chart and compare score.',
          mechanics: ['Beat-lane timing windows', 'Combo and accuracy scoring', 'Tempo-synchronized procedural tracker'],
          hazards: [['Intro beat sequence'], ['Tempo variation'], ['Final note pattern']],
          hud: ['Track title and BPM', 'Timing line and lanes', 'Combo / accuracy', 'Score and progress'],
          keyboard: ['A / Left: lane 1', 'S / Down: lane 2', 'D / Right: lane 3', 'P / Esc: pause'],
          touch: 'Three large beat-lane touch targets with timing feedback.',
          ai: ['Beat chart timing is deterministic from the track seed', 'No enemy combat AI is required'],
          pacing: 'Beat timing follows the declared BPM; timing must not depend on render frame rate.',
          sfx: ['Perfect / good / miss cues', 'Combo accent', 'Track transition cue'],
        };
      case 'fighter':
        return {
          loop: 'Read opponent telegraphs → move into range → attack, guard or parry → build a combo → win the round.',
          mechanics: ['Bounded attack windows and hitstop', 'Guard / parry timing', 'Round and combo scoring'],
          hazards: [['Opponent opening attacks'], ['Combo pressure'], ['Round finisher']],
          hud: ['Player and opponent health', 'Round timer', 'Combo / guard meter', 'Round result'],
          keyboard: ['A / D: move', 'J: attack', 'K: guard / parry', 'Space: jump', 'P / Esc: pause'],
          touch: 'Thumbstick plus separated attack, guard and jump buttons.',
          ai: [`Opponent behavior: ${behaviorCfg.label}`, 'Bounded attack tokens and telegraph windows', 'No unbounded per-frame AI work'],
          pacing: 'Round-based escalation with bounded opponent aggression.',
          sfx: ['Attack and impact', 'Guard / parry', 'Round win / loss'],
        };
      case 'bullet_hell':
      case 'shooter':
        return {
          loop: 'Navigate the arena → aim and fire → dodge projectiles → manage cooldowns → clear the wave and survive.',
          mechanics: ['Directional movement and firing', 'Projectile pattern avoidance', 'Bounded projectile pool and cooldowns'],
          hazards: [['Entry wave'], ['Crossfire pattern'], ['Final wave / boss pattern']],
          hud: ['Health / shield', 'Weapon state', 'Wave progress', 'Score'],
          keyboard: ['WASD / Arrows: move', 'J / Space: fire', 'K: special action', 'P / Esc: pause'],
          touch: 'Virtual movement pad with a large fire and special-action cluster.',
          ai: [`Enemy profile: ${behaviorCfg.label}`, 'Projectile count and update cadence are capped', 'Telegraph before high-density patterns'],
          pacing: 'Wave density increases only within the device-tier entity budget.',
          sfx: ['Weapon fire', 'Hit / shield', 'Wave clear'],
        };
      case 'tower_defense':
        return {
          loop: 'Inspect the route → place a defensive unit → spend resources on upgrades → stop incoming waves → protect the objective.',
          mechanics: ['Placement and range validation', 'Wave-based enemy routing', 'Resource and upgrade economy'],
          hazards: [['First enemy wave'], ['Mixed enemy wave'], ['Final pressure wave']],
          hud: ['Objective health', 'Wave count', 'Currency / upgrade cost', 'Tower cooldowns'],
          keyboard: ['Mouse / touch: select and place', '1–3: select unit where supported', 'P / Esc: pause'],
          touch: 'Tap-to-select placement with large upgrade and cancel targets.',
          ai: ['Enemy route following', 'Bounded wave spawn queue', 'Tower target selection with capped scans'],
          pacing: 'Wave cadence and unit count obey fixed spawn and entity caps.',
          sfx: ['Placement confirmation', 'Tower fire', 'Objective damage / wave clear'],
        };
      case 'visual_novel':
        return {
          loop: 'Read the current scene → choose a dialogue response → update story flags → follow the selected branch → reach an ending.',
          mechanics: ['Dialogue queue and choice selection', 'Persistent story flags', 'Branch and ending conditions'],
          hazards: [['Opening scene'], ['Choice consequence'], ['Final branch / ending']],
          hud: ['Speaker and dialogue text', 'Choice list', 'Chapter / scene progress', 'Story log where available'],
          keyboard: ['Enter / Space: advance', '1–4: choose option', 'P / Esc: pause'],
          touch: 'Tap dialogue to advance and use full-width choice targets.',
          ai: ['No enemy AI is required', 'Choice evaluation is deterministic from story flags'],
          pacing: 'Scene progression is user-driven; no continuous simulation loop is required.',
          sfx: ['Dialogue confirm', 'Choice select', 'Scene transition'],
        };
      case 'puzzle':
        return {
          loop: 'Inspect the board → identify the rule → move or activate pieces → validate the solution → unlock the next puzzle.',
          mechanics: ['Grid / switch interaction', 'Rule validation', 'Move limits and completion condition'],
          hazards: [['Intro puzzle'], ['Multi-step board'], ['Final logic challenge']],
          hud: ['Objective / hint', 'Move count', 'Puzzle state', 'Completion feedback'],
          keyboard: ['WASD / Arrows: move selection', 'Enter / Space: activate', 'R: reset', 'P / Esc: pause'],
          touch: 'Direct board taps with visible reset and hint controls.',
          ai: ['No combat AI is required', 'Puzzle state transitions are deterministic'],
          pacing: 'Difficulty increases through rule combinations, not frame-rate-dependent timing.',
          sfx: ['Selection', 'Valid / invalid action', 'Puzzle solved'],
        };
      case 'open_world_3d':
      case 'open_world_2_5d':
      case 'open_world_2d':
        return {
          loop: 'Explore multi-biome procedural terrain → harvest wood, stone & Aether Crystals → snap-build structures with CAD grid alignment → bind custom GLB/SVG/Audio assets → switch seamlessly across 3D, 2.5D & 2D views.',
          mechanics: [
            'Continuous multi-octave heightfield terrain with quadrant biomes',
            'CAD grid-snapped building/editing & resource harvesting',
            'Live 3D WebGL (Three.js), 2.5D Isometric, and 2D Top-Down sandbox parity',
            'Safe client-side GLB, SVG, PNG/WEBP, and OGG/MP3/WEBM asset binding',
          ],
          hazards: [['Cliff ridges & Sanctuary approach'], ['Ruins & Cyber sector perimeter'], ['Volcanic & Coastal frontier']],
          hud: ['Coordinates & local biome', 'Wood / Stone / Crystal inventory', 'CAD grid snap & dimension switcher', 'Compact build hotbar'],
          keyboard: ['WASD / Arrows: move', 'Space: jump', 'E: build prop', 'F: gather / harvest', 'Q / X: remove prop', '1-8: select prefab'],
          touch: 'Smooth mobile D-pad / thumbstick with separated Gather, Build, Jump, and Dimension buttons.',
          ai: ['Companion drone tracks player over continuous terrain heightfield', 'Bounded prop collision and harvest state'],
          pacing: 'Self-paced creative exploration & construction across day-night lighting cycles.',
          sfx: ['Footstep & terrain harvest cues', 'CAD snap placement chime', 'Shard crystal resonance'],
        };
      case 'rpg':
        return {
          loop: 'Explore the area → inspect the quest objective → interact with available characters or objects → complete the chapter goal → reach the exit.',
          mechanics: ['Top-down exploration and quest objective planning', 'Dialogue, inventory and persistent quest flags are not fully connected in the current starter', 'Objective and exit-state tracking'],
          hazards: [['Opening quest challenge'], ['Quest-route obstacle'], ['Final chapter challenge']],
          hud: ['Quest objective', 'Health / status', 'Interaction prompt', 'Area progress'],
          keyboard: ['WASD / Arrows: move', 'E / Enter: interact', 'J: primary action', 'P / Esc: pause'],
          touch: 'Virtual movement pad with a large contextual interact/action button.',
          ai: [`Behavior profile: ${behaviorCfg.label}`, 'Bounded enemy update cadence', 'Quest/NPC decision trees are planning-only until implemented'],
          pacing: 'Quest stages progress through explicit objectives; persistent quest graph is not yet implemented.',
          sfx: ['Interaction confirm', 'Objective update', 'Encounter feedback'],
        };
      case 'metroidvania':
        return {
          loop: 'Explore interconnected rooms → discover traversal obstacles → locate ability-gated passages → revisit routes → reach the area objective.',
          mechanics: ['Interconnected route and exploration planning', 'Ability-gated backtracking is not connected to persistent unlock state', 'Checkpoint and exit objective'],
          hazards: [['Traversal tutorial'], ['Ability-gate obstacle'], ['Final route challenge']],
          hud: ['Area map / direction', 'Health', 'Ability state', 'Checkpoint'],
          keyboard: ['WASD / Arrows: move', 'Space: jump', 'J: primary action', 'P / Esc: pause'],
          touch: 'Floating movement pad with jump and action buttons; layout is configurable.',
          ai: [`Enemy profile: ${behaviorCfg.label}`, 'Bounded actor count and update cadence'],
          pacing: 'Route difficulty escalates; persistent ability unlocks and room transitions remain unsupported.',
          sfx: ['Jump / ability cue', 'Gate feedback', 'Checkpoint / exit'],
        };
      case 'roguelike':
        return {
          loop: 'Start a seeded run → explore an encounter room → manage health and resources → clear the room → advance to the next challenge.',
          mechanics: ['Seeded run identity and replay metadata', 'Room generation, loot tables, permadeath and persistent meta-progression are not fully implemented', 'Bounded encounter and completion state'],
          hazards: [['Opening encounter'], ['Risk/reward room'], ['Final encounter']],
          hud: ['Health / resources', 'Run seed / stage', 'Inventory request (not connected)', 'Objective'],
          keyboard: ['WASD / Arrows: move', 'J: primary action', 'K: secondary action', 'P / Esc: pause'],
          touch: 'Virtual movement pad with contextual action controls.',
          ai: [`Enemy profile: ${behaviorCfg.label}`, 'Bounded actor/projectile counts', 'Deterministic seed is retained for replay'],
          pacing: 'Encounter density must remain within the device-tier entity budget.',
          sfx: ['Action / hit', 'Pickup / reward', 'Room clear'],
        };
      case 'survival':
        return {
          loop: 'Explore a bounded area → avoid threats → secure the current objective → preserve health/resources → reach the safe point.',
          mechanics: ['Health and hazard avoidance', 'Hunger, thirst, crafting and long-term resource simulation are not connected', 'Safe-point objective and stage completion'],
          hazards: [['Initial threat'], ['Resource-route hazard'], ['Final survival sequence']],
          hud: ['Health', 'Objective / timer where requested', 'Resource placeholders only when implemented', 'Safe-point indicator'],
          keyboard: ['WASD / Arrows: move', 'J: primary action', 'E: interact', 'P / Esc: pause'],
          touch: 'Virtual movement pad with contextual interaction/action controls.',
          ai: [`Threat profile: ${behaviorCfg.label}`, 'Bounded spawn queue and actor count'],
          pacing: 'Threat escalation is bounded; persistent world simulation is not implemented.',
          sfx: ['Threat cue', 'Damage / recovery', 'Safe-point completion'],
        };
      case 'idle':
        return {
          loop: 'Activate a producer → earn a resource → purchase an upgrade → increase production → reach the next milestone.',
          mechanics: ['Click/tap resource action', 'Upgrade cost and production-rate planning', 'Offline progress and persistent economy are not connected'],
          hazards: [['First resource target'], ['Upgrade milestone'], ['Final milestone']],
          hud: ['Primary resource', 'Production rate', 'Upgrade cost', 'Milestone progress'],
          keyboard: ['Enter / Space: activate', '1–3: upgrade slot where supported', 'P / Esc: pause'],
          touch: 'Large tap targets for the primary action and upgrade slots.',
          ai: ['No combat AI required', 'Economy ticks must be bounded and independent from render FPS'],
          pacing: 'Progression should be event/time-based and persisted; offline progress is not implemented.',
          sfx: ['Resource gain', 'Upgrade purchase', 'Milestone completion'],
        };
      case 'ai_arena':
        return {
          loop: 'Enter a local arena → coordinate with supported local actors → avoid hazards → complete the wave objective → advance to the next round.',
          mechanics: ['Local arena encounter planning', 'AI companion coordination is limited by current runtime support', 'Online co-op and multiplayer authority are not connected'],
          hazards: [['Arena warm-up'], ['Mixed local encounter'], ['Final arena wave']],
          hud: ['Player status', 'Wave / objective', 'Companion status where available', 'Score'],
          keyboard: ['WASD / Arrows: move', 'J: primary action', 'K: secondary action', 'P / Esc: pause'],
          touch: 'Virtual movement pad with separated primary/secondary action buttons.',
          ai: [`Behavior profile: ${behaviorCfg.label}`, 'AI work capped at the configured simulation tick', 'No online peer is treated as trusted authority'],
          pacing: 'Local wave pacing with bounded entity counts; network play remains disabled.',
          sfx: ['Arena start', 'Action / hit', 'Wave clear'],
        };
      case 'platformer':
        return {
          loop: 'Move through the platform route → jump across gaps → avoid hazards → collect only requested objectives → reach the exit.',
          mechanics: ['Platform movement and jump physics', 'Ground/air collision and hazard handling', 'Objective and exit-state tracking'],
          hazards: [['Opening jump sequence'], ['Moving / static obstacles'], ['Final platform challenge']],
          hud: ['Health / lives', 'Score / objective', 'Checkpoint', 'Touch movement and jump'],
          keyboard: ['A / D or Arrows: move', 'Space / W / Up: jump', 'J: primary action', 'P / Esc: pause'],
          touch: 'Large directional and jump/action controls with pointer-cancel recovery.',
          ai: [`Enemy profile: ${behaviorCfg.label}`, 'Bounded actor count and fixed AI tick'],
          pacing: 'Platform spacing and hazard density increase within the scene budget.',
          sfx: ['Jump / land', 'Objective pickup', 'Damage / stage clear'],
        };
      default:
        return {
          loop: `Explore the ${primaryDimension} play space → use ${moveCfg.label} and ${skillCfg.label} → complete the ${bp.genreId} objective → progress to the next stage.`,
          mechanics: [
            `Movement: ${moveCfg.label} (${bp.speedMul}x speed, ${bp.physicsMode} physics)`,
            `Primary action: ${skillCfg.label}; behavior profile: ${behaviorCfg.label}`,
            'Genre objective, stage progression and bounded interaction rules',
          ],
          hazards: [['Entry challenge'], ['Genre-specific obstacle pattern'], ['Final stage challenge']],
          hud: ['Health / objective state', 'Score / progress', 'Active action state', 'Compact touch controls >=44px'],
          keyboard: ['WASD / Arrow: Move', 'Space: Jump / confirm', 'J: Primary action', 'K: Secondary action', 'P / Esc: Pause'],
          touch: 'Floating thumbstick with contextual action buttons >=44px.',
          ai: [`Behavior profile: ${behaviorCfg.label}`, '15Hz fixed AI tick with bounded work', 'Telegraph before high-impact actions'],
          pacing: 'Stage escalation with bounded entity and effect counts.',
          sfx: ['Primary action', 'Objective feedback', 'Stage transition'],
        };
    }
  })();

  const runtimeNote = primaryDimension === '2.5D'
    ? 'Runtime capability: Canvas 2D with pseudo-3D / Mode-7 presentation; a production perspective-3D GPU renderer is not connected.'
    : 'Runtime capability: Canvas 2D gameplay path.';
  const racingLimit = bp.genreId === 'racing'
    ? ['Racing scope: current gameplay is a 3-lane runner prototype; vehicle dynamics, garage vehicles and true 3D driving are not implemented.']
    : [];

  return {
    seed: bp.seed,
    warnings: promptWarnings,
    title: bp.title,
    synopsis,
    coreLoop: plan.loop,
    targetEngineStack,
    primaryDimension,
    mechanics: [...plan.mechanics, runtimeNote, ...bp.rules.map((r) => `Rule: ${r.condition} -> ${r.action}`), ...racingLimit],
    scenePlan: bp.levelQuests.map((q, idx) => ({
      code: `ACT-${idx + 1}`,
      name: q.title,
      objective: q.objective,
      hazards: plan.hazards[idx] ?? [],
      biomeStyle: traits.artStyleId,
    })),
    hudSpec: {
      layoutPreset: bp.genreId === 'racing' ? 'Compact Mode-7 Race HUD' : 'Responsive Mobile HUD',
      elements: plan.hud,
      safeMarginPx: 14,
    },
    ioBindings: { keyboard: plan.keyboard, touchErgonomics: plan.touch },
    aiSpec: {
      enemyBehaviors: plan.ai,
      companionAi: bp.aiMode === 'autopilot'
        ? 'Autopilot mode selected; implementation remains genre/runtime bounded.'
        : bp.aiMode === 'coop'
          ? 'Co-op companion mode selected where supported.'
          : 'Solo manual play.',
      pacingDirector: plan.pacing,
    },
    audioSpec: {
      bgmStyle: `${(bp.bgmTrack?.scale ?? 'pentatonic').toUpperCase()} Procedural Chiptune/Hybrid`,
      bpm: bp.bgmTrack?.bpm ?? 128,
      sfxChannels: plan.sfx,
      dubbingVoice: bp.genreId === 'visual_novel'
        ? 'Dialogue voice synthesis with subtitle export where available.'
        : 'Optional synthesized voice / subtitle export.',
    },
    matchedProjects: projects,
    matchedAssets: assets,
    optimization,
  };
}

export interface ForgedGamePackage {
  specV2: GameSpecV2;
  blueprint: GeneratedGameBlueprintSpec;
  gdd: GeneratedGddPlan;
  optimization: AutoOptimizationReport;
  hero: GeneratedCharacterSpec;
  sceneAsset: GeneratedSceneAssetSpec;
  uiAsset: GeneratedUiScreenAssetSpec;
  bgmTrack: GeneratedTrackSpec;
  cutscene: GeneratedCutsceneSpec;
}

/**
 * End-to-End Prompt -> Multi-Engine References -> Procedural 2D/2.5D/3D Assets ->
 * GDD & Systems Plan -> Auto-Optimization -> Complete Playable Game Package.
 */
export function forgeCompleteGamePackage(
  seed: number,
  prompt: string,
  traits: PromptGenerationTraits = DEFAULT_PROMPT_TRAITS
): ForgedGamePackage {
  const specV2 = parseGamePromptIntentV2(prompt, traits);
  const rawBlueprint = generateCompleteGameBlueprint(seed, prompt, undefined, traits);
  const { optimizedBlueprint, report } = optimizeGeneratedGameBundle(rawBlueprint, traits.artStyleId);
  const gdd = compileGddAndSystemsPlan(prompt, traits, optimizedBlueprint, report);

  const hero = generateCharacter(
    optimizedBlueprint.seed,
    gdd.primaryDimension === '2D' ? '2D' : '3D-Stack',
    undefined,
    traits,
    prompt
  );
  const weatherKind: WeatherKind =
    specV2.weather === 'Hujan' || specV2.weather === 'Salju' ? specV2.weather : 'Cerah';
  const sceneAsset = generateSceneBackdropAsset(
    optimizedBlueprint.seed,
    prompt,
    traits.artStyleId,
    traits.cameraPerspective,
    traits.modelId,
    weatherKind
  );
  const uiAsset = generateUiScreenAsset(
    optimizedBlueprint.seed,
    prompt,
    traits.artStyleId,
    traits.modelId
  );
  const bgmTrack: GeneratedTrackSpec =
    optimizedBlueprint.bgmTrack ??
    generateMusicTrack(optimizedBlueprint.seed, 'pentatonic', specV2.bpm, traits.modelId, specV2.mood);
  const cutscene = generateCutsceneSpec(optimizedBlueprint.seed, weatherKind, {
    renderDimension: gdd.primaryDimension === '2D' ? '2D' : '3D',
    artStyleId: traits.artStyleId,
    fps: 30,
    cameraMotion: gdd.primaryDimension === '3D' ? 'orbit' : 'pan',
  });

  return {
    specV2,
    blueprint: optimizedBlueprint,
    gdd,
    optimization: report,
    hero,
    sceneAsset,
    uiAsset,
    bgmTrack,
    cutscene,
  };
}
