export type GameShellState = 'landing' | 'generating' | 'title' | 'playing' | 'paused' | 'victory' | 'gameover' | 'studio';

export type StudioTab =
  | 'play'
  | 'scene'
  | 'agent'
  | 'assets'
  | 'generators'
  | 'controls'
  | 'art'
  | 'lab'
  | 'skills'
  | 'services'
  | 'export';

export type EditorGeneratorTab = 'wizard' | 'image' | 'music' | 'video';

export type GeneratorModelId =
  | 'mungil-zero-gc'
  | 'pixel-forge-v7'
  | 'tripo-lowpoly'
  | 'wan-motion-2d3d'
  | 'lyria-tracker-synth'
  | 'gemini-hybrid'
  | 'openrouter-hybrid'
  | 'meta-muse-studio'
  | 'lmstudio-local-ts';

export type AiProviderId = 'auto' | 'offline' | 'gemini' | 'openrouter' | 'meta-ai' | 'lmstudio';

export type HairStyleId =
  | 'spiky'
  | 'ponytail'
  | 'bob'
  | 'twin_tails'
  | 'hooded_crown'
  | 'afro_halo'
  | 'long_flowing';

export type MovementStyleId =
  | 'agile_dash'
  | 'heavy_march'
  | 'acrobatic_flip'
  | 'hover_glide'
  | 'stealth_step';

export type SkillStyleId =
  | 'light_slash'
  | 'arcane_orb'
  | 'rapid_kunai'
  | 'meteor_slam'
  | 'sonic_wave';

export type BehaviorStyleId =
  | 'aggressive'
  | 'tactical_parry'
  | 'balanced'
  | 'defensive_guardian'
  | 'chaotic_swarm';

export interface PromptGenerationTraits {
  modelId: GeneratorModelId;
  artStyleId: ArtStyleId;
  cameraPerspective: PerspectiveConnectorId;
  hairStyle: HairStyleId;
  movementStyle: MovementStyleId;
  skillStyle: SkillStyleId;
  behaviorStyle: BehaviorStyleId;
}

export type ArtStyleId =
  | 'pixel'
  | 'anime'
  | 'realistis'
  | 'flat'
  | 'retro'
  | 'cyberpunk'
  | 'watercolor'
  | 'clay'
  | 'vector'
  | 'dark'
  | 'isometric'
  | 'raycast';

export type RenderMode = '2D' | '2.5D' | '3D Ringan';
export type PhysicsMode = 'Arcade' | 'Realistis' | 'Zero-G';
export type DeviceTierId = 'auto' | 'eco' | 'mid' | 'hd';
export type LanguageCode = 'id' | 'en' | 'ja' | 'ko' | 'es';
export type WeatherKind = 'Cerah' | 'Hujan' | 'Salju';
export type RendererBackend = 'WebGPU' | 'WebGL2' | 'Canvas';

export interface ArtStyleSpec {
  id: ArtStyleId;
  name: string;
  desc: string;
  /** [sky, ground, primary, secondary, skin, enemy, accent, highlight, outline, specular] */
  palette: [string, string, string, string, string, string, string, string, string, string];
  outline: number;
  outlineStyle: 'keras' | 'lembut' | 'tidak ada';
  edge: 'tajam' | 'bulat' | 'kasar';
  shading: 'flat' | '2-tone' | 'gradient' | 'dithering';
  lightType: string;
  lightColor: string;
  proportion: string;
  uiRadius: number;
}

export interface StyleOverrides {
  outlineOn: boolean;
  outlineW: number;
  shadowOn: boolean;
  glowOn: boolean;
  scanline: boolean;
  vignette: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface TouchControlConfig {
  joystickSide: 'left' | 'right';
  joystickOffsetX: number;
  joystickSize: number;
  buttonSize: number;
  opacity: number;
  deadzone: number;
  haptics: boolean;
  showLabels: boolean;
  keyMap: {
    up: string;
    down: string;
    left: string;
    right: string;
    jump: string;
    attack: string;
    dash: string;
    burst: string;
  };
}

export interface DeviceProfile {
  requestedTier: DeviceTierId;
  activeTier: 'eco' | 'mid' | 'hd';
  deviceMemoryGb: number;
  cpuCores: number;
  targetFps: 30 | 60;
  fixedStepSec: number;
  dynamicScale: number;
  minScale: number;
  maxScale: number;
  maxParticles: number;
  maxEnemies: number;
  powerSaveAuto: boolean;
  powerSaveActive: boolean;
  renderer: RendererBackend;
}

export type EnemyArchetype = 'slime' | 'wisp' | 'sentinel' | 'boss_kala';

export interface LevelDefinition {
  level: 1 | 2 | 3;
  code: string;
  titleId: string;
  titleEn: string;
  subtitleId: string;
  subtitleEn: string;
  width: number;
  height: number;
  groundY: number;
  requiredShards: number;
  requiredSwitches: number;
  maxAttackTokens: number;
  recommendedStyle: ArtStyleId;
  weather: WeatherKind;
  hasBoss: boolean;
  platforms: Array<{ x: number; y: number; w: number; h: number }>;
  trees: Array<{ x: number; y: number; scale: number }>;
  rocks: Array<{ x: number; y: number; scale: number }>;
  switches: Array<{ id: number; x: number; y: number }>;
  gate: { x: number; y: number; w: number; h: number };
  shards: Array<{ id: number; x: number; y: number }>;
  coins: Array<{ id: number; x: number; y: number }>;
  enemies: Array<{ id: number; archetype: EnemyArchetype; x: number; y: number; patrolMinX: number; patrolMaxX: number }>;
}

export interface HudSnapshot {
  level: 1 | 2 | 3;
  genreId?: string;
  simKind?: GenreSimulationKind;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  coins: number;
  shards: number;
  requiredShards: number;
  switchesActive: number;
  requiredSwitches: number;
  score: number;
  combo: number;
  kills: number;
  potions: number;
  bossHp: number;
  bossMaxHp: number;
  bossPhase: 1 | 2 | 3;
  bossActive: boolean;
  gateUnlocked: boolean;
  elapsedSec: number;
  fps: number;
  resolutionScale: number;
  drawCalls: number;
  culledCount?: number;
  activeEntities: number;
  powerSaveActive: boolean;
  dialogue: string;
  lanternHp?: number;
  speedKmh?: number;
  vnPrompt?: string;
  vnChoices?: string[];
  aiMode?: AiPlayMode;
  aiNote?: string;
  activeDialog?: GameDialogEntry | null;
  dialogQueueLength?: number;
  damageTaken?: number;
}

export type SaveSlotId = 1 | 2 | 3 | 'auto';

export interface SavedWorldProgress {
  genreId: string;
  playerX: number;
  playerY: number;
  lanternHp?: number;
  trackDist?: number;
  vnStep?: number;
  elapsedSec?: number;
  collectedShardIds: number[];
  collectedCoinIds: number[];
  activatedSwitchIds: number[];
  defeatedEnemyIds: number[];
}

export interface SaveSlotData {
  slot: 1 | 2 | 3;
  version: string;
  migratedFrom?: string;
  gameTitle: string;
  level: 1 | 2 | 3;
  hp: number;
  energy: number;
  coins: number;
  shards: number;
  score: number;
  kills: number;
  potions: number;
  styleId: ArtStyleId;
  updatedAt: string;
  worldState?: SavedWorldProgress;
  checksum: string;
}

export interface SaveSlotSummary {
  id: SaveSlotId;
  exists: boolean;
  bytes: number;
  level: 1 | 2 | 3;
  genreId: string;
  hp: number;
  coins: number;
  score: number;
  updatedAt: string;
  checksumValid: boolean;
  migrated: boolean;
  data: SaveSlotData | null;
}

export type GenreSimulationKind =
  | 'platformer'
  | 'topdown'
  | 'shooter'
  | 'runner'
  | 'rhythm'
  | 'brawler'
  | 'defense'
  | 'collector'
  | 'visual_novel';

export interface GenreTemplate {
  id: string;
  name: string;
  simKind: GenreSimulationKind;
  mechanic: string;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  defaultStyle: ArtStyleId;
  quest: string;
  speedMul: number;
  gravityMul: number;
  enemyDensity: number;
}

export interface RepoCredit {
  name: string;
  license: string;
  tier: 'A' | 'B' | 'C';
  keywordGroup?: 'fake_3d' | 'pseudo_3d' | '2_5d' | 'web_engine' | 'mobile_engine' | 'core';
  what: string;
  adapt: string;
}

export interface PerformanceGateResult {
  id: 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6';
  label: string;
  target: string;
  status: 'untested' | 'pass' | 'warn';
  metric: string;
}

export interface ValidatorCheck {
  id: number;
  name: string;
  passed: boolean;
  detail: string;
}

export interface EventSheetRule {
  id: string;
  enabled: boolean;
  condition: 'ON_COLLISION_COIN' | 'ON_LOW_HP' | 'ON_SHARD_COLLECT' | 'ON_BOSS_PHASE' | 'ON_SWITCH_ALL';
  action: 'ADD_SCORE_25' | 'HEAL_15' | 'SPAWN_BURST' | 'PLAY_CHIME' | 'OPEN_GATE';
}

export interface AssetEntry {
  id: string;
  category: 'character' | 'environment' | 'enemy' | 'ui';
  name: string;
  polyOrSpriteBudget: string;
  drawCost: string;
  description: string;
}

export interface AuthProfile {
  signedIn: boolean;
  provider: 'guest' | 'google_demo' | 'github_demo';
  displayName: string;
  playerId: string;
  lastSyncAt: string;
}

export interface AnalyticsSummary {
  sessions: number;
  totalPlaySeconds: number;
  levelsCleared: number;
  enemiesDefeated: number;
  parriesLanded: number;
  avgFps: number;
  lastEvent: string;
}

export interface PaymentSku {
  id: string;
  title: string;
  coinsBonus: number;
  potionsBonus: number;
  priceDisplay: string;
  owned: boolean;
}

export interface ManagedAssetRecord {
  id: string;
  label: string;
  category: 'character' | 'environment' | 'enemy' | 'ui' | 'generated';
  levelScope: 0 | 1 | 2 | 3;
  estimatedBytes: number;
  loaded: boolean;
  pinned: boolean;
  refCount: number;
  lastUsedMs: number;
  loadTimeMs: number;
}

export interface AssetManagerStats {
  budgetBytes: number;
  usedBytes: number;
  loadedCount: number;
  totalCount: number;
  pinnedCount: number;
  cacheHits: number;
  cacheMisses: number;
  evictions: number;
  lastLoadMs: number;
}

export type CharacterAnimState = 'idle' | 'walk' | 'jump' | 'fall' | 'attack' | 'dash' | 'hurt' | 'ko';

export type CharacterBodyBuild = 'slim' | 'heroic' | 'armored' | 'chibi' | 'tall_mystic';
export type CharacterShoulderStyle = 'none' | 'pauldron_spikes' | 'layered_plates' | 'mage_mantle' | 'cyber_fins';
export type CharacterCloakStyle = 'flowing_cape' | 'scarf_tails' | 'split_coat' | 'wing_pack' | 'none';
export type CharacterHeadgear =
  | 'none'
  | 'knight_visor'
  | 'mage_hat'
  | 'kitsune_ears'
  | 'cyber_horns'
  | 'royal_crown'
  | 'ninja_mask';
export type CharacterAuraAccessory = 'none' | 'floating_orb' | 'orbiting_runes' | 'light_halo' | 'ember_sparks';
export type CharacterEyeStyle = 'anime_sparkle' | 'visor_bar' | 'hooded_glow' | 'knight_slit' | 'determined';
export type CharacterWeaponVariant =
  | 'standard'
  | 'katana'
  | 'greatblade'
  | 'crystal_wand'
  | 'energy_bow'
  | 'war_maul'
  | 'dual_daggers'
  | 'halberd';
export type CharacterOffhandKind = 'none' | 'buckler' | 'arcane_tome' | 'quiver' | 'kunai';
export type CharacterEmblemPattern = 'chevron' | 'star' | 'diamond' | 'cross' | 'crescent';
export type CharacterHarmonyScheme = 'complementary' | 'split_comp' | 'triadic' | 'tetradic' | 'analogous';

export interface GeneratedCharacterSpec {
  seed: number;
  name: string;
  dimension: '2D' | '3D-Stack';
  archetype: 'Guardian' | 'Ranger' | 'Mage' | 'Knight';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  cloakColor: string;
  weaponKind: 'blade' | 'staff' | 'bow' | 'hammer';
  headScale: number;
  spriteGrid: number[][];
  modelId?: GeneratorModelId;
  hairStyle?: HairStyleId;
  movementStyle?: MovementStyleId;
  skillStyle?: SkillStyleId;
  behaviorStyle?: BehaviorStyleId;
  artStyleId?: ArtStyleId;
  bodyBuild?: CharacterBodyBuild;
  shoulderStyle?: CharacterShoulderStyle;
  cloakStyle?: CharacterCloakStyle;
  headgear?: CharacterHeadgear;
  auraAccessory?: CharacterAuraAccessory;
  eyeStyle?: CharacterEyeStyle;
  weaponVariant?: CharacterWeaponVariant;
  offhandKind?: CharacterOffhandKind;
  emblemPattern?: CharacterEmblemPattern;
  hairColor?: string;
  skinColor?: string;
  metalColor?: string;
  harmonyScheme?: CharacterHarmonyScheme;
  silhouetteTag?: string;
  customUploadAvatar?: boolean;
  originalImageDataUrl?: string;
  originalWidth?: number;
  originalHeight?: number;
  preserveOriginalGraphics?: boolean;
  imageMovementRig?: ImageMovementRigSpec;
}

export interface GeneratedTrackSpec {
  seed: number;
  title: string;
  scale: 'pentatonic' | 'dorian' | 'phrygian';
  bpm: number;
  leadNotes: number[];
  bassNotes: number[];
  percHits: number[];
  modelId?: GeneratorModelId;
  mood?: string;
}

export interface GeneratedSfxSpec {
  seed: number;
  name: string;
  wave: 'sine' | 'triangle' | 'square' | 'sawtooth';
  freqStart: number;
  freqEnd: number;
  durationSec: number;
  volume: number;
}

export interface CutsceneKeyframe {
  timeSec: number;
  pose: CharacterAnimState;
  cameraX: number;
  caption: string;
  effect: 'none' | 'flash' | 'shake' | 'burst';
}

export interface GeneratedCutsceneSpec {
  seed: number;
  title: string;
  durationSec: number;
  weather: WeatherKind;
  keyframes: CutsceneKeyframe[];
  renderDimension?: '2D' | '3D';
  artStyleId?: ArtStyleId;
  fps?: 24 | 30;
  cameraMotion?: 'static' | 'pan' | 'dolly' | 'orbit';
  repoPluginId?: string;
  modelId?: GeneratorModelId;
  hairStyle?: HairStyleId;
  movementStyle?: MovementStyleId;
  skillStyle?: SkillStyleId;
  behaviorStyle?: BehaviorStyleId;
  cameraPerspective?: PerspectiveConnectorId;
}

export interface GeneratedTerrainSpec {
  seed: number;
  mode: '2D' | '3D-Heightmap';
  biome: 'meadow' | 'storm' | 'obsidian';
  width: number;
  height: number;
  heights: number[];
  platforms: Array<{ x: number; y: number; w: number }>;
  trees: number[];
  rocks: number[];
}

export interface GeneratedPropSpec {
  seed: number;
  kind: 'potion' | 'chest' | 'crystal' | 'torch' | 'emblem';
  name: string;
  primaryColor: string;
  glowColor: string;
  pixelGrid: number[][];
}

export type AgentPlatformId =
  | 'claude'
  | 'chatgpt'
  | 'gemini'
  | 'grok'
  | 'qwen'
  | 'cursor'
  | 'github_copilot'
  | 'universal';

export interface AgentSkillFile {
  filename: string;
  platform: AgentPlatformId;
  title: string;
  summary: string;
  content: string;
}

export interface GeneratedImageSpriteSpec {
  seed: number;
  prompt: string;
  title: string;
  styleId: ArtStyleId;
  palette: [string, string, string, string];
  size: 16;
  grid: number[][];
  modelId?: GeneratorModelId;
  hairStyle?: HairStyleId;
  skillStyle?: SkillStyleId;
}

export interface AtelierBonePose {
  tint: string;
  roughness: number;
  sx: number;
  sy: number;
  sz: number;
  bones: Record<string, [number, number, number]>;
}

export interface GeneratedStateMachineSpec {
  seed: number;
  kind: 'movement' | 'behavior';
  name: string;
  initialState: string;
  states: Array<{ id: string; speedMul: number; durationSec: number; animation: CharacterAnimState }>;
  transitions: Array<{ from: string; event: string; to: string }>;
  bytecodeSnippet: string;
}

export interface GeneratedGameplayBundleSpec {
  seed: number;
  prompt: string;
  genreId: string;
  physicsMode: PhysicsMode;
  gravityMul: number;
  speedMul: number;
  uiTheme: { accent: string; radiusPx: number; hudLayout: 'compact-mobile' | 'arcade-wide' };
  rules: Array<{ condition: string; action: string }>;
  sceneTitle: string;
  enemiesCount: number;
  platformsCount: number;
}

export interface GeneratedDubbingSpec {
  seed: number;
  speaker: string;
  lang: LanguageCode;
  text: string;
  pitchHz: number;
  rate: number;
  durationSec: number;
  srtText: string;
  vttText: string;
}

export interface GeneratedTargetConfigSpec {
  seed: number;
  target: 'web' | 'apk' | 'mcp' | 'ai_engine';
  appName: string;
  packageId: string;
  summary: string;
  configJson: string;
}

export type PhysicsPresetId = 'default' | 'bouncy' | 'heavy' | 'ghost' | 'slippery' | 'zero_g';

export interface EntityPhysicsConfig {
  restitution: number;
  friction: number;
  gravityScale: number;
  density: number;
  isTrigger: boolean;
  collisionEnabled: boolean;
}

export type CollisionShapeKind = 'box' | 'circle';

export interface CollisionShapeSpec {
  kind: CollisionShapeKind;
  w: number;
  h: number;
  radius: number;
  offsetX: number;
  offsetY: number;
}

export type SceneEntityKind = 'player' | 'enemy' | 'platform' | 'obstacle' | 'pickup' | 'container';

export interface SceneEntityNode {
  id: string;
  name: string;
  kind: SceneEntityKind;
  parentId: string | null;
  children: string[];
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  color: string;
  physicsPreset: PhysicsPresetId;
  physics: EntityPhysicsConfig;
  collider: CollisionShapeSpec;
}

export interface CollisionOverlapInfo {
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  depth: number;
  isTriggerOverlap: boolean;
}

export type AiPlayMode = 'off' | 'coop' | 'autopilot';

export type PerspectiveConnectorId =
  | '2d_side_h'
  | '2d_side_v'
  | '2_5d_parallax'
  | 'fake_3d_raycast'
  | 'pseudo_3d_zstack'
  | 'isometric'
  | 'hexagonal'
  | 'top_down'
  | 'first_person'
  | 'third_person';

export type VisualQualityPresetId = 'pixel_retro' | 'mobile_eco' | 'hd_stylized' | 'ultra_pbr';

export interface AiCompanionState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  actionLabel: string;
  shootCooldown: number;
  healCooldown: number;
  tickParity: number;
}

export interface McpToolCallResult {
  tool: string;
  ok: boolean;
  summary: string;
  data: Record<string, unknown>;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  toolTrace?: McpToolCallResult;
  createdAt: string;
}

export interface EngineConnectorPlugin {
  id: PerspectiveConnectorId;
  label: string;
  category: '2D' | '2.5D / Fake-3D' | 'Grid / Top-Down' | '3D Camera';
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  recommendedStyle: ArtStyleId;
  summary: string;
}

export interface QolbuStageResult {
  stage: number;
  name: string;
  metric: string;
  target: string;
  passed: boolean;
}

export interface QolbuAuditReport {
  maxEntities: number;
  particlePoolSize: number;
  audioPoolSize: number;
  memoryBudgetMb: number;
  frameBudgetMs: number;
  aiHz: number;
  fuzzEventsTested: number;
  fuzzBlockedCount: number;
  stages: QolbuStageResult[];
  allPassed: boolean;
}

export type Camera3DPresetId = 'iso_fixed' | 'follow_3_4' | 'fps_raycast';

export type HybridRender5Mode =
  | 'hybrid_2_5d_billboard'
  | 'real_3d_lowpoly'
  | 'raycast_pseudo3d'
  | 'mode7_voxel'
  | 'isometric_painter';

export type GitHubRepoCategory =
  | 'fake_3d_raycast'
  | 'mode7_voxel'
  | 'isometric_2_5d'
  | 'web_mobile_lightweight'
  | '3d_mesh_generators'
  | 'video_animation_ai'
  | 'shaders_materials'
  | 'ai_game_generators';

export interface GitHubRepoPlugin {
  id: string;
  repo: string;
  url: string;
  category: GitHubRepoCategory;
  license: string;
  starsLabel: string;
  dnaPattern: string;
  supportedPerspectives: PerspectiveConnectorId[];
  recommendedHybridMode: HybridRender5Mode;
  recommendedCamera: Camera3DPresetId;
  maxDrawCallsBudget: number;
  maxTrisBudget: number;
  shaderTag?: string;
  recommendedStyle?: ArtStyleId;
  source?: 'curated-offline' | 'live-github';
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface Mesh3DTriangle {
  a: number;
  b: number;
  c: number;
  color: string;
}

export interface GeneratedMesh3DSpec {
  seed: number;
  prompt: string;
  title: string;
  archetype: 'character' | 'prop' | 'citadel' | 'vehicle' | 'crystal';
  shaderTag: 'ForwardMobile_LambertFog';
  atlasBudget: '1024x1024 ASTC-6x6 (1 active)';
  blobShadow: boolean;
  vertices: Vec3Tuple[];
  triangles: Mesh3DTriangle[];
  lodCounts: { lod0: number; lod1: number; lod2: number };
  triBudgetLimit: number;
  drawCallsEst: number;
  repoPluginId: string;
  objText: string;
  gltfJson: string;
  conversion?: Mesh3DRuntimeConversion;
}

export interface GeneratedGameBlueprintSpec {
  seed: number;
  prompt: string;
  title: string;
  genreId: string;
  simKind: GenreSimulationKind;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  connectorId: PerspectiveConnectorId;
  cameraPreset: Camera3DPresetId;
  hybridMode: HybridRender5Mode;
  aiMode: AiPlayMode;
  styleId: ArtStyleId;
  speedMul: number;
  gravityMul: number;
  levelQuests: Array<{ level: 1 | 2 | 3; title: string; objective: string }>;
  prefabs: Array<{ name: string; role: string; triCount: number; collider: string }>;
  rules: Array<{ condition: string; action: string }>;
  bytecodeScript: string;
  repoStack: string[];
  budgetReport: {
    targetFps: 30;
    drawCallsEst: number;
    trisEst: number;
    ramMbEst: number;
    passesA70: boolean;
  };
  traits?: PromptGenerationTraits;
  sacredRules?: string[];
  bgmTrack?: GeneratedTrackSpec;
}

export interface BoneSpringState {
  cloakOffsetX: number;
  cloakVelX: number;
  cloakOffsetY: number;
  cloakVelY: number;
  blendAlpha: number;
  prevPose: CharacterAnimState;
}

export interface FrameBudgetMetrics {
  simMs: number;
  renderMs: number;
  frameMs: number;
  drawCalls: number;
  culledCount: number;
  heapMb: number;
  aiHz: number;
}

export interface HardenedRuleCheck {
  code: string;
  title: string;
  status: 'pass' | 'warn';
  metric: string;
}

export interface EngineLayerSpec {
  layer: number;
  id: string;
  title: string;
  subtitle: string;
  mobileStrategy: string;
  itelA70Budget: string;
  systems: Array<{ code: string; name: string; detail: string }>;
}

export interface GitHubAdoptedBundle {
  repoId: string;
  repo: string;
  url: string;
  category: GitHubRepoCategory;
  adoptedAt: string;
  shaderTag: string;
  shaderSnippet: string;
  hybridMode: HybridRender5Mode;
  cameraPreset: Camera3DPresetId;
  perspectiveConnector: PerspectiveConnectorId;
  recommendedStyle: ArtStyleId;
  maxTrisBudget: number;
  maxDrawCallsBudget: number;
  engineNotes: string[];
  aiAssisted: boolean;
}

export interface ImageUploadAnalysisSpec {
  seed: number;
  title: string;
  styleId: ArtStyleId;
  resolution: 16 | 24 | 32;
  palette: [string, string, string, string];
  grid: number[][];
  depthMap: number[][];
  edgeCount: number;
  solidCount: number;
  autoRemovedBg: boolean;
  dithered: boolean;
  memoryBytes: number;
  originalImageDataUrl?: string;
  originalWidth?: number;
  originalHeight?: number;
}

export interface Mesh3DRuntimeConversion {
  pipelineTris: number;
  pipelineMaxTris: number;
  itelRuntimeTris: number;
  itelBudgetLimit: number;
  autoConvertedForA70: boolean;
  decimationRatio: number;
  sourceKind: 'prompt' | 'image-upload' | 'github-pipeline';
  shaderMode: 'ForwardMobile_LambertFog' | 'ToonCel_2Tone' | 'NeonRim_Cyber' | 'Flat_Eco';
}

export interface ProceduralUiZone {
  id: string;
  label: string;
  anchor: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'top-center';
  xPct: number;
  yPct: number;
  wPx: number;
  hPx: number;
  radiusPx: number;
  touchCompliant: boolean;
}

export interface GeneratedUiLayoutSpec {
  seed: number;
  preset: 'itel-a70-eco' | 'compact-mobile' | 'one-hand-thumb' | 'tablet-wide';
  viewportW: number;
  viewportH: number;
  styleId: ArtStyleId;
  uiRadiusPx: number;
  safeMarginPx: number;
  zones: ProceduralUiZone[];
  memoryBytes: number;
}

export interface ProceduralPipelineBudget {
  scratchBuffersBytes: number;
  assetCacheUsedBytes: number;
  assetCacheBudgetBytes: number;
  zeroGcCompliant: boolean;
  withinA70Budget: boolean;
}

export interface EnhancedCutsceneConfig {
  renderDimension: '2D' | '3D';
  artStyleId: ArtStyleId;
  fps: 24 | 30;
  cameraMotion: 'static' | 'pan' | 'dolly' | 'orbit';
  repoPluginId: string;
  uploadedSprite?: ImageUploadAnalysisSpec | null;
}

export type BatchAssetKind = 'texture' | 'mesh' | 'sprite' | 'bundle' | 'audio';

export type BatchHeuristicClassification =
  | 'hero_texture'
  | 'env_texture'
  | 'ui_atlas'
  | 'hero_mesh'
  | 'prop_mesh'
  | 'sprite_sheet'
  | 'lightweight_data';

export interface BatchAssetInput {
  id: string;
  name: string;
  kind: BatchAssetKind;
  sourceBytes: number;
  width?: number;
  height?: number;
  triangles?: number;
  format?: string;
  priority?: 'critical' | 'normal' | 'optional';
  styleId?: ArtStyleId;
  rawRgba?: { width: number; height: number; rgba: Uint8ClampedArray };
  rawObjText?: string;
}

export interface BatchProcessedAssetResult {
  id: string;
  name: string;
  kind: BatchAssetKind;
  classification: BatchHeuristicClassification;
  aiHeuristicScore: number;
  aiRecommendation: string;
  originalBytes: number;
  optimizedBytes: number;
  bytesSaved: number;
  originalDimensions?: string;
  resizedDimensions?: string;
  originalTris?: number;
  convertedTris?: number;
  convertedFormat?: string;
  status: 'optimized' | 'already_fit' | 'evicted_over_budget';
  registeredInAssetManager: boolean;
  convertedMesh?: GeneratedMesh3DSpec;
  resizedSprite?: ImageUploadAnalysisSpec;
}

export interface BatchProgressSnapshot {
  phase: 'idle' | 'scanning' | 'resizing_textures' | 'converting_meshes' | 'registering' | 'complete';
  total: number;
  processed: number;
  percent: number;
  currentAssetName: string;
  totalOriginalBytes: number;
  totalOptimizedBytes: number;
  budgetBytes: number;
  withinBudget: boolean;
  results: BatchProcessedAssetResult[];
  aiSummaryNote?: string;
}

export interface GitHubAuthStatus {
  authenticated: boolean;
  oauthConfigured: boolean;
  login: string | null;
  avatarUrl: string | null;
  name: string | null;
  scope: string;
  callbackPath: string;
  note: string;
}

export interface GitHubRepoContentEntry {
  name: string;
  path: string;
  type: 'file' | 'dir' | 'submodule' | 'symlink';
  size: number;
  sha: string;
  assetKind: 'shader' | 'mesh3d' | 'texture2d' | 'config' | 'dir' | 'code';
}

export interface GitHubRepoContentResult {
  ok: boolean;
  repo: string;
  path: string;
  source: 'live-github' | 'curated-offline';
  authenticated: boolean;
  entries: GitHubRepoContentEntry[];
  note: string;
}

export interface GitHubSyncImportResult {
  bundle: GitHubAdoptedBundle;
  contents: GitHubRepoContentResult;
  importedAssetsCount: number;
  importedShadersCount: number;
  importedShaderPaths: string[];
  importedAssetPaths: string[];
}

export type GitHubIssueKind = 'bug' | 'feature' | 'other';

export type GitHubIssueTriageStatus = 'open' | 'in_progress' | 'resolved';

export interface GitHubIssueLabel {
  name: string;
  color: string;
}

export interface GitHubIssueItem {
  id: number;
  number: number;
  title: string;
  state: 'open' | 'closed';
  kind: GitHubIssueKind;
  labels: GitHubIssueLabel[];
  author: string;
  comments: number;
  updatedAt: string;
  htmlUrl: string;
  bodyPreview: string;
}

export interface GitHubIssueFetchResult {
  ok: boolean;
  repo: string;
  source: 'live-github' | 'curated-offline';
  authenticated: boolean;
  issues: GitHubIssueItem[];
  counts: {
    total: number;
    bugs: number;
    features: number;
    other: number;
  };
  note: string;
}

export interface GitHubPushFile {
  path: string;
  content: string;
}

export interface GitHubPushFileStatus {
  path: string;
  status: 'created' | 'updated' | 'skipped' | 'failed';
  sha?: string;
  htmlUrl?: string;
  error?: string;
}

export interface GitHubPushResult {
  ok: boolean;
  repo: string;
  branch: string;
  authenticated: boolean;
  requiresAuth?: boolean;
  pushedCount: number;
  results: GitHubPushFileStatus[];
  note: string;
}

export interface GitHubProjectSyncBundle {
  schema: 'mungil.github.sync.v1';
  targetRepo: string;
  branch: string;
  commitMessage: string;
  generatedAt: string;
  files: GitHubPushFile[];
  gitCommands: string[];
}

export interface GeneratedSceneAssetSpec {
  seed: number;
  prompt: string;
  title: string;
  styleId: ArtStyleId;
  cameraPerspective: PerspectiveConnectorId;
  modelId: GeneratorModelId;
  weather: WeatherKind;
  palette: [string, string, string, string, string];
  layers: Array<{ name: string; depth: number; ridgeHeights: number[] }>;
  propsCount: number;
}

export interface GeneratedUiScreenAssetSpec {
  seed: number;
  prompt: string;
  title: string;
  styleId: ArtStyleId;
  modelId: GeneratorModelId;
  themeBg: string;
  surfaceBg: string;
  accentColor: string;
  textColor: string;
  radiusPx: number;
  hudElements: Array<{ label: string; kind: 'bar' | 'counter' | 'slot' | 'radar'; xPct: number; yPct: number }>;
}

export interface GeneratedCoverAssetSpec {
  seed: number;
  title: string;
  subtitle: string;
  genreId: string;
  styleId: ArtStyleId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  skyTop: string;
  skyBottom: string;
  motif: 'blade' | 'crystal' | 'citadel' | 'starfighter' | 'crown' | 'portal';
  aspectRatio: '16:9' | '4:3';
  heroName: string;
  heroArchetype: GeneratedCharacterSpec['archetype'];
}

export interface GeneratedSfxPackSpec {
  seed: number;
  jump: GeneratedSfxSpec;
  attack: GeneratedSfxSpec;
  shard: GeneratedSfxSpec;
  hurt: GeneratedSfxSpec;
  gate: GeneratedSfxSpec;
}

export interface AudiovisualAssetItem {
  id: string;
  mediaKind: 'image' | 'music' | 'video';
  subKind: 'character' | 'cover' | 'scene' | 'ui' | 'mesh3d' | 'upload2d' | 'bgm' | 'sfx' | 'dubbing' | 'cutscene';
  title: string;
  prompt: string;
  seed: number;
  createdAt: string;
  traits: PromptGenerationTraits;
  payload: unknown;
}

export interface GameSpecV2 {
  seed: number;
  prompt: string;
  title: string;
  heroName: string;
  genreId: string;
  mood: 'heroic' | 'tense' | 'mystic' | 'kinetic' | 'tranquil';
  bpm: number;
  weather: WeatherKind;
  sacredRules: string[];
  traits: PromptGenerationTraits;
}

export interface QuarantineValidationResult {
  valid: boolean;
  sanitized: boolean;
  errors: string[];
  warnings: string[];
  byteSize: number;
  maxDepth: number;
  repairedJson: string;
}

export interface GameDialogEntry {
  id: string;
  speaker: string;
  mood: 'heroic' | 'warn' | 'boss' | 'info' | 'victory';
  text: string;
  durationSec?: number;
}

export interface AudioSettingsConfig {
  muted: boolean;
  bgmEnabled: boolean;
  bgmVolume: number;
  sfxVolume: number;
}

export interface AtlasRegionSpec {
  id: number;
  key: 'coin' | 'shard' | 'switch_off' | 'switch_on' | 'ground_tile' | 'platform_cap';
  x: number;
  y: number;
  w: number;
  h: number;
  rawBytes: number;
  packedBytes: number;
}

export interface GameResourceStats {
  styleId: ArtStyleId;
  atlasWidth: number;
  atlasHeight: number;
  regionCount: number;
  rawBytes: number;
  compressedBytes: number;
  compressionRatioPct: number;
  pakCrc32Hex: string;
  regions: AtlasRegionSpec[];
}

export type EngineFamilyId =
  | 'godot'
  | 'playcanvas'
  | 'unity'
  | 'unreal'
  | 'mugen_ikemen'
  | 'rpg_maker'
  | 'gdevelop'
  | 'cocos'
  | 'mungil';

export interface EngineEcosystemProfile {
  id: EngineFamilyId;
  name: string;
  repo: string;
  license: string;
  exportExtension: string;
  primaryDimensions: Array<'2D' | '2.5D' | '3D'>;
  strengths: string[];
  recommendedGenres: string[];
  shaderPipeline: string;
}

export interface ReferenceAssetRecord {
  id: string;
  title: string;
  engineFamily: EngineFamilyId | 'kenney' | 'quaternius' | 'triposr';
  dimension: '2d' | '2.5d' | '3d' | 'audio' | 'ui';
  category: 'character' | 'environment' | 'props' | 'shader' | 'mechanics' | 'audio' | 'hud';
  sourceRepo: string;
  license: string;
  polyOrResSpec: string;
  tags: string[];
  relevanceScore: number;
}

export interface ReferenceProjectMatch {
  id: string;
  projectTitle: string;
  engineFamily: EngineFamilyId;
  genre: string;
  dimension: '2D' | '2.5D' | '3D';
  architecturePattern: string;
  matchedScore: number;
  keySystems: string[];
}

export interface AutoOptimizationReport {
  beforeDrawCalls: number;
  afterDrawCalls: number;
  beforeHeroTris: number;
  afterHeroTris: number;
  atlasMaxPx: number;
  pakCompressionPct: number;
  zeroGcVerified: boolean;
  withinItelA70Budget: boolean;
  optimizationScore: number;
  passesApplied: string[];
}

export interface GeneratedGddPlan {
  seed: number;
  title: string;
  synopsis: string;
  coreLoop: string;
  targetEngineStack: EngineFamilyId[];
  primaryDimension: '2D' | '2.5D' | '3D';
  mechanics: string[];
  scenePlan: Array<{
    code: string;
    name: string;
    objective: string;
    hazards: string[];
    biomeStyle: ArtStyleId;
  }>;
  hudSpec: {
    layoutPreset: string;
    elements: string[];
    safeMarginPx: number;
  };
  ioBindings: {
    keyboard: string[];
    touchErgonomics: string;
  };
  aiSpec: {
    enemyBehaviors: string[];
    companionAi: string;
    pacingDirector: string;
  };
  audioSpec: {
    bgmStyle: string;
    bpm: number;
    sfxChannels: string[];
    dubbingVoice: string;
  };
  matchedProjects: ReferenceProjectMatch[];
  matchedAssets: ReferenceAssetRecord[];
  optimization: AutoOptimizationReport;
}

export interface PublishedGameEntry {
  id: string;
  title: string;
  prompt: string;
  visibility: 'user' | 'public';
  genreId: string;
  styleId: ArtStyleId;
  primaryEngine: EngineFamilyId;
  seed: number;
  plays: number;
  createdAt: string;
  traits: PromptGenerationTraits;
  blueprint: GeneratedGameBlueprintSpec;
  gdd: GeneratedGddPlan;
  directorPlan?: DirectorCreativePlan;
  coverAsset?: GeneratedCoverAssetSpec;
  propMesh?: GeneratedMesh3DSpec;
  sfxPack?: GeneratedSfxPackSpec;
  sceneAsset?: GeneratedSceneAssetSpec;
  uiAsset?: GeneratedUiScreenAssetSpec;
  movementFsm?: GeneratedStateMachineSpec;
  cartridgeAsm?: string;
  cartridgeSizeBytes?: number;
}

export type Top50EngineCategory = '3D AAA/Indie' | '2D/2.5D Mobile' | 'WebGL/HTML5' | 'RPG/VN/Retro' | 'Fighter/Voxel';

export interface Top50EngineSpec {
  rank: number;
  id: string;
  name: string;
  category: Top50EngineCategory;
  dimensions: Array<'2D' | '2.5D' | '3D'>;
  projectExtensions: string[];
  assetFormats: string[];
  runtimeFootprint: 'Ultra-Light' | 'Mobile' | 'Heavy-Adapted';
  architectureNote: string;
  genres: string[];
}

export interface ImportedTop50Project {
  ok: boolean;
  engineId: string;
  engineName: string;
  detectedExtension: string;
  projectTitle: string;
  genreId: string;
  dimension: '2D' | '2.5D' | '3D';
  styleId: ArtStyleId;
  entitiesCount: number;
  scenesCount: number;
  assetsDetected: string[];
  recommendedSpeedMul: number;
  recommendedGravityMul: number;
  notes: string[];
  errors: string[];
}

export interface ImageBinaryHeaderInfo {
  ok: boolean;
  format: 'png' | 'webp' | 'svg' | 'jpg' | 'bmp' | 'avif' | 'unknown';
  width: number;
  height: number;
  byteLength: number;
  hasAlpha: boolean;
  svgColors?: string[];
  svgShapeCount?: number;
  note: string;
}

export interface SpriteSheetSliceResult {
  cols: number;
  rows: number;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  frames: ImageUploadAnalysisSpec[];
}

export interface AudioAssetAnalysis {
  ok: boolean;
  filename: string;
  format: 'ogg' | 'mp3' | 'wav' | 'flac' | 'm4a' | 'midi' | 'unknown';
  byteLength: number;
  sampleRate: number;
  channels: number;
  durationSec: number;
  estimatedBpm: number;
  rmsLevel: number;
  peakLevel: number;
  waveformBars: number[];
  role: 'bgm' | 'sfx' | 'dubbing';
  midiNoteCount?: number;
  midiTrackCount?: number;
  parsedTrack?: GeneratedTrackSpec;
  note: string;
}

export interface VideoBinaryHeaderInfo {
  ok: boolean;
  filename: string;
  format: 'mp4' | 'avi' | 'webm' | 'mov' | 'mkv' | 'unknown';
  byteLength: number;
  width: number;
  height: number;
  fpsEst: number;
  codecTag: string;
  note: string;
}

export interface VideoMotionAnalysis {
  filename: string;
  format: string;
  durationSec: number;
  width: number;
  height: number;
  frameEnergies: number[];
  dominantColors: string[];
  generatedStates: CharacterAnimState[];
  cutscene: GeneratedCutsceneSpec;
}

export interface FantasyVfxShaderSpec {
  id: string;
  name: string;
  skillStyle: SkillStyleId;
  primaryColor: string;
  secondaryColor: string;
  particleCount: number;
  blendMode: 'additive' | 'screen';
  glslFragmentSnippet: string;
  description: string;
}

export interface DirectorCreativePlan {
  seed: number;
  directorPersona: string;
  uniqueTitle: string;
  storyPlot: string;
  funLoopTwist: string;
  enemyBehaviorTwist: string;
  visualDirection: string;
  audioDirection: string;
  dubbingRequired: boolean;
  dubbingReason: string;
  dubbingLines: GeneratedDubbingSpec[];
  vfxShader: FantasyVfxShaderSpec;
  movementChoreography: CharacterAnimState[];
  top50EngineRefs: Array<{ id: string; name: string; score: number }>;
  audiovisualAssetRefs: string[];
  groundingSources?: Array<{ title: string; uri: string }>;
  aiPowered?: boolean;
}

export interface CustomFeatureModuleResult {
  ok: boolean;
  requestText: string;
  moduleTitle: string;
  summary: string;
  bytecodeScript: string;
  speedMulDelta: number;
  gravityMulDelta: number;
  rules: EventSheetRule[];
  shaderId?: string;
  dubbingEnabled?: boolean;
  aiGenerated: boolean;
}

export type FreeAssetCategory = 'pixel' | '2d_art' | '3d_glb';

export interface FreeAssetEntry {
  id: string;
  title: string;
  sourcePack: 'Kenney CC0' | 'Quaternius CC0' | 'KayKit CC0' | 'OpenGameArt CC0' | 'Mixamo Biped';
  license: 'CC0-1.0';
  category: FreeAssetCategory;
  dimension: '2D' | '2.5D' | '3D';
  archetype: 'character' | 'prop' | 'citadel' | 'crystal';
  triEstimate: number;
  tags: string[];
  palette: [string, string, string, string];
  summary: string;
  rigStandard?: string;
}

export interface ProviderReadinessItem {
  id: Exclude<AiProviderId, 'auto'>;
  label: string;
  configured: boolean;
  defaultModel: string;
  transport: 'local-deterministic' | 'google-genai' | 'openrouter-http' | 'meta-ai-http' | 'lmstudio-ts';
  note: string;
}

export interface ProviderStatusResponse {
  ok: boolean;
  recommendedProvider: AiProviderId;
  providers: ProviderReadinessItem[];
}

export type DimensionClass = '2d' | '2.5d' | 'fake_3d' | 'pseudo_3d' | 'light_3d' | 'full_3d';

export type DimensionProjectionKind =
  | 'orthographic_side'
  | 'orthographic_vertical'
  | 'parallax_2_5d'
  | 'dda_raycast'
  | 'zstack_voxel'
  | 'isometric_diamond'
  | 'hexagonal_grid'
  | 'topdown_ortho'
  | 'mode7_chase';

export interface DimensionProfileSpec {
  connectorId: PerspectiveConnectorId;
  dimensionClass: DimensionClass;
  projectionKind: DimensionProjectionKind;
  label: string;
  renderMode: RenderMode;
  cameraPreset: Camera3DPresetId;
  hybridMode: HybridRender5Mode;
  parallaxBands: number;
  zStackSlices: number;
  fovDeg: number;
  pitchDeg: number;
  yawDeg: number;
  isoSkew: number;
  maxDrawCallsEco: number;
  heroTriCapEco: number;
  propTriCapEco: number;
  requiresWebGl: boolean;
}

export type ImageAnimPatternId =
  | 'squash_bounce'
  | 'skeletal_swing'
  | 'afterimage_dash'
  | 'hover_float'
  | 'pixel_step'
  | 'sheet_cycle';

export type ImageModelKind =
  | 'biped_hero'
  | 'chibi_mascot'
  | 'mecha_walker'
  | 'floating_spirit'
  | 'boss_colossus'
  | 'prop_relic';

export type ImageSpriteSheetLayout = 'single_rig' | 'strip_h' | 'strip_v' | 'grid_2x2' | 'grid_4x2';

export interface ImageAnimKeyframeSpec {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  tiltRad: number;
  skewX: number;
  stridePhase: number;
  auraPulse: number;
  sheetFrameIndex: number;
}

export interface ImageMovementRigSpec {
  seed: number;
  sourceTitle: string;
  sourceFormat: 'png' | 'svg' | 'webp' | 'procedural';
  preserveOriginalGraphics: boolean;
  modelKind: ImageModelKind;
  pattern: ImageAnimPatternId;
  sheetLayout: ImageSpriteSheetLayout;
  frameCount: number;
  cols: number;
  rows: number;
  fps: number;
  defaultPerspective: PerspectiveConnectorId;
  states: Record<CharacterAnimState, ImageAnimKeyframeSpec[]>;
}

export interface PerspectivePoseProjection {
  connectorId: PerspectiveConnectorId;
  dimensionClass: DimensionClass;
  scaleX: number;
  scaleY: number;
  tiltRad: number;
  skewX: number;
  offsetY: number;
  shadowRadiusX: number;
  shadowRadiusY: number;
  crownCompression: number;
  groundMarker: 'none' | 'diamond' | 'hex' | 'ring' | 'thruster';
}
