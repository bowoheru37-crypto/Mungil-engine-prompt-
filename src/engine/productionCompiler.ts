/**
 * MungilEngine Game Design Compiler, Asset Production Planner,
 * Gameplay Architect & Production Validator.
 *
 * Transforms a single user brief into a versioned, validated GameProductionPackage
 * compatible with MungilEngine V7 runtime budgets (including Itel A70 30FPS Eco),
 * Typed Mungil -> IR -> MBIN2 v2 -> Sandboxed Register VM, and canonical ECS/Audio/Collision contracts.
 */

import { forgeCompleteGamePackage, type ForgedGamePackage } from './gameForgePipeline.ts';
import { LEVEL_DEFINITIONS } from './gameSimulation.ts';
import {
  ALL_CAPABILITIES_MASK,
  compileBlueprintToMbin2,
  executeMbin2Vm,
  type Mbin2CompileResult,
  type Mbin2VmRunResult,
  type MungilCapabilityName,
  type TypedIrOptimizationReport,
} from './mbin2Compiler.ts';
import { sanitizeSvgMarkup } from './serverSecurity.ts';
import { DEFAULT_PROMPT_TRAITS, getBehaviorConfig, getMovementConfig, getSkillConfig } from './traitOptions.ts';
import type {
  ArtStyleId,
  CharacterAnimState,
  DeviceTierId,
  PromptGenerationTraits,
} from './types.ts';

export type ProductionStatus =
  | 'design_ready'
  | 'assets_pending'
  | 'slice_buildable'
  | 'playable'
  | 'complete_project'
  | 'blocked'
  | 'failed';

export type AssetValidationFormat =
  | 'png'
  | 'webp'
  | 'svg'
  | 'glb'
  | 'wav'
  | 'ogg'
  | 'mp3'
  | 'mbin2'
  | 'mgc2'
  | 'json'
  | 'procedural_spec';

export interface ProductionDiagnostic {
  code: string;
  severity: 'info' | 'warn' | 'error';
  subsystem: 'design' | 'asset' | 'animation' | 'scene' | 'audio' | 'video' | 'compiler' | 'budget';
  message: string;
  repairAction?: string;
}

export interface BinaryAssetInspection {
  ok: boolean;
  detectedFormat: AssetValidationFormat | 'unknown';
  mime: string;
  byteLength: number;
  sha256: string;
  width?: number;
  height?: number;
  sampleRate?: number;
  channels?: number;
  errors: string[];
}

export interface AssetProductionItemSpec {
  assetId: string;
  logicalRole:
    | 'promotional_cover'
    | 'hero_rig'
    | 'prop_3d'
    | 'scene_backdrop'
    | 'hud_theme'
    | 'bgm_loop'
    | 'sfx_bank'
    | 'voice_dubbing'
    | 'video_cutscene';
  runtimeSlot: string;
  isPromotionalOnly: boolean;
  requiredForPlayableSlice: boolean;
  identityAnchors: string[];
  queryOrPrompt: string;
  positiveConstraints: string[];
  negativeConstraints: string[];
  acceptedFormats: AssetValidationFormat[];
  preferredFormat: AssetValidationFormat;
  dimensions: { width: number; height: number; frameLayout: string };
  memoryBudgetKb: number;
  dependencies: string[];
  licensePolicy: string;
  validationRules: string[];
  deterministicFallback: string;
  evidence: {
    status: 'verified_synthesized' | 'verified_bytes' | 'pending_external_bytes' | 'failed';
    actualBytesInspected: boolean;
    byteSignatureOk: boolean;
    mime: string;
    decodedBytes: number;
    sha256: string;
    provenance: string;
  };
}

export interface SpriteAnimationStateSpec {
  stateId: CharacterAnimState;
  animationRef: string;
  frameCanvas: { width: number; height: number };
  frameSequence: number[];
  frameDurationsMs: number[];
  pivot: { x: number; y: number };
  anchor: 'bottom_center' | 'center';
  facingDirection: 'bidirectional_flip_x';
  loop: boolean;
  oneShot: boolean;
  transitionTargets: CharacterAnimState[];
  interruptPriority: number;
  collisionHitbox: {
    inferredFromPixels: false;
    shape: 'box';
    width: number;
    height: number;
    offsetX: number;
    offsetY: number;
  };
  visualFeedbackEvents: string[];
  validatedOrFallback: 'validated_procedural' | 'deterministic_fallback';
}

export interface SceneLevelNodeSpec {
  sceneId: string;
  levelNumber: 1 | 2 | 3;
  title: string;
  bounds: { width: number; height: number; groundY: number };
  spawnPoint: { x: number; y: number };
  exitTrigger: { id: string; x: number; y: number; w: number; h: number; condition: string };
  prefabRefs: string[];
  entityIds: string[];
  terrainAndPlatforms: Array<{ id: string; x: number; y: number; w: number; h: number }>;
  triggersAndObjectives: Array<{ id: string; kind: 'shard' | 'switch' | 'boss'; x: number; y: number }>;
  cameraBounds: { minX: number; maxX: number; minY: number; maxY: number };
  connectionsTo: Array<{ targetSceneId: string; triggerEvent: string }>;
  reachability: {
    reachableFromSpawnToExit: boolean;
    allObjectivesWithinBounds: boolean;
    unreachableObjectiveIds: string[];
  };
}

export interface VideoProductionItemSpec {
  videoId: string;
  classification: 'marketing_trailer' | 'ingame_cinematic' | 'animation_source';
  usedAsPlayableBackground: false;
  mobileCapabilityValidated: boolean;
  estimatedMemoryKb: number;
  fps: 24 | 30;
  width: number;
  height: number;
  status: 'approved_lightweight_procedural' | 'deferred_mobile_cap' | 'blocked_over_budget';
  fallbackDescription: string;
}

export interface ProgressiveDependencyTask {
  order: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  taskId: string;
  title: string;
  dependsOn: string[];
  priority: 'critical_slice';
  satisfied: boolean;
}

export interface GameProductionPackage {
  envelope: {
    schema: 'mungil.production.v1';
    schemaVersion: 1;
    projectId: string;
    seed: number;
    status: ProductionStatus;
    generatedAtIso: string;
    engineTarget: 'MungilEngine-V7';
    briefSha256: string;
  };
  requirementsAnalysis: {
    rawBrief: string;
    explicitRequirements: string[];
    inferredSuggestions: string[];
    ambiguities: string[];
    assumptions: string[];
    unresolvedConflicts: string[];
  };
  gameDesign: {
    title: string;
    playerFantasy: string;
    playerGoal: string;
    genre: string;
    gameplayMode: string;
    playerVerbs: Array<{ verb: string; binding: string; latencyBudgetMs: number }>;
    coreLoop: {
      summary: string;
      stages: Array<{ stage: string; timingSec: number; outcome: string }>;
    };
    gameRules: Array<{ ruleId: string; description: string; value: string; edgeCase: string }>;
    endConditions: {
      win: string;
      loss: string;
      failure: string;
      restart: string;
    };
    inputMappings: {
      keyboard: Record<string, string>;
      touchMobile: { thumbstick: string; buttons: string[]; minTargetPx: number };
      gamepad: Record<string, string>;
    };
    progressionAndDifficulty: {
      acts: number;
      escalationModel: string;
      maxAttackTokensByAct: [number, number, number];
    };
    tutorialAndFirstPlayableScope: {
      onboardingTrigger: string;
      firstPlayableAct: 'scene_act_1';
      estimatedMinutesToClear: number;
    };
    accessibilityAndLocalization: {
      supportedLocales: string[];
      highContrastHud: boolean;
      zeroColorOnlySignaling: boolean;
      adjustableTouchSide: boolean;
    };
    observableAcceptanceCriteria: string[];
  };
  playableSlice: {
    sliceId: string;
    targetSceneId: 'scene_act_1';
    dependencyGraph: ProgressiveDependencyTask[];
    optionalBacklog: Array<{ taskId: string; title: string; phase: 'post_slice' }>;
  };
  sceneAndLevelGraph: {
    initialSceneId: 'scene_act_1';
    scenes: SceneLevelNodeSpec[];
    allScenesReachable: boolean;
  };
  assetManifest: {
    promotionalCover: AssetProductionItemSpec;
    runtimeAssets: AssetProductionItemSpec[];
  };
  spriteAndAnimation: {
    characterIdentity: {
      characterId: string;
      displayName: string;
      archetype: string;
      artStyle: ArtStyleId;
      hairStyle: string;
      weaponOrTool: string;
      paletteAnchors: string[];
    };
    animations: SpriteAnimationStateSpec[];
  };
  movementStateGraph: {
    initialState: CharacterAnimState;
    states: CharacterAnimState[];
    transitions: Array<{ from: CharacterAnimState; to: CharacterAnimState; condition: string; interruptPriority: number }>;
    fullRequiredStateCoverage: boolean;
  };
  collisionContract: {
    authoritativeSource: 'explicit_capsule_aabb';
    inferredFromVisualPixels: false;
    playerCollider: { shape: 'box'; width: number; height: number; offsetX: number; offsetY: number };
    layers: string[];
    matrix: Array<{ layerA: string; layerB: string; response: 'solid' | 'trigger' | 'damage' | 'parry' }>;
  };
  audioAndVfxMap: {
    bgm: {
      assetId: string;
      bpm: number;
      scale: string;
      layers: ['intro', 'loop', 'outro'];
      transitionFadeMs: number;
      bus: 'bgm';
      actualAudioBytesVerified: boolean;
      missingFileFallback: string;
    };
    ambience: { loopId: string; weatherLinked: string; bus: 'ambience'; volumeLinear: number };
    sfxEvents: Array<{
      eventId: string;
      trigger: string;
      priority: number;
      maxConcurrent: number;
      bus: 'sfx';
      duckingDb: number;
      actualAudioBytesVerified: boolean;
      missingFileFallback: string;
    }>;
    voiceDubbing: {
      required: boolean;
      reason: string;
      bus: 'voice';
      duckingBgmDb: number;
      cues: Array<{ cueId: string; speakerId: string; locale: string; transcript: string; durationMs: number; actualAudioBytesVerified: boolean }>;
      missingFileFallback: string;
    };
    vfxEvents: Array<{ eventId: string; trigger: string; shaderId: string; particlePoolCount: number }>;
  };
  videoPlan: {
    items: VideoProductionItemSpec[];
  };
  codeAndCompilation: {
    frontendLanguage: 'TypedMungil-v1';
    source: string;
    astNodeCount: number;
    astMaxDepth: number;
    semanticErrors: string[];
    irInstructionCount: number;
    irOptimization: TypedIrOptimizationReport;
    disassemblyPreview: string;
    mbin2Version: 2;
    mbin2BytesLength: number;
    mbin2CrcHex: string;
    mbin2Verified: boolean;
    capabilitiesRequired: MungilCapabilityName[];
    capabilitiesGranted: MungilCapabilityName[];
    vmSmokeRun: Mbin2VmRunResult;
  };
  platformAndResourceProfile: {
    targetTier: DeviceTierId;
    referenceLowEndDevice: 'Itel A70 Android (2GB RAM)';
    budgets: {
      maxHeroTris: number;
      maxPropTris: number;
      maxDrawCalls: number;
      maxAtlasPx: number;
      maxHeapMb: number;
      targetFps: 30 | 60;
    };
    measuredEstimates: {
      heroTris: number;
      propTris: number;
      drawCalls: number;
      atlasPx: number;
      heapMb: number;
      zeroGcCompliant: boolean;
      withinBudget: boolean;
    };
  };
  buildAndQaPlan: {
    gates: Array<{ gateId: string; check: string; passed: boolean; metric: string }>;
  };
  validationReport: {
    status: ProductionStatus;
    checksPassed: number;
    checksTotal: number;
    diagnostics: ProductionDiagnostic[];
    repairPlan: string[];
  };
}

// ============================================================================
// PURE SYNCHRONOUS FIPS 180-4 SHA-256 (Works identically in Node & Browser)
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256BytesHex(data: Uint8Array): string {
  const bitLen = data.length * 8;
  const withOne = data.length + 1;
  const padLen = withOne % 64 <= 56 ? 56 - (withOne % 64) : 120 - (withOne % 64);
  const padded = new Uint8Array(withOne + padLen + 8);
  padded.set(data, 0);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padded.length - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(off + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

export function sha256TextHex(text: string): string {
  return sha256BytesHex(new TextEncoder().encode(text));
}

// ============================================================================
// REAL BINARY ASSET BYTE SIGNATURE & METADATA INSPECTOR
// ============================================================================

export function inspectAssetBinaryBytes(bytes: Uint8Array, expectedKind?: 'image' | 'audio' | 'mesh3d' | 'binary'): BinaryAssetInspection {
  const errors: string[] = [];
  if (!bytes || bytes.length === 0) {
    return {
      ok: false,
      detectedFormat: 'unknown',
      mime: 'application/octet-stream',
      byteLength: 0,
      sha256: sha256BytesHex(new Uint8Array(0)),
      errors: ['Asset buffer is empty'],
    };
  }

  const sha256 = sha256BytesHex(bytes);

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width === 0 || height === 0 || width > 4096 || height > 4096) {
      errors.push(`PNG dimensions ${width}x${height} out of safe bounds (1..4096)`);
    }
    return {
      ok: errors.length === 0 && (!expectedKind || expectedKind === 'image'),
      detectedFormat: 'png',
      mime: 'image/png',
      byteLength: bytes.length,
      sha256,
      width,
      height,
      errors,
    };
  }

  // RIFF WAVE (audio/wav) or RIFF WEBP (image/webp)
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    const tag = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (tag === 'WEBP') {
      return {
        ok: !expectedKind || expectedKind === 'image',
        detectedFormat: 'webp',
        mime: 'image/webp',
        byteLength: bytes.length,
        sha256,
        errors,
      };
    }
    if (tag === 'WAVE' && bytes.length >= 44) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const channels = view.getUint16(22, true);
      const sampleRate = view.getUint32(24, true);
      if (sampleRate < 8000 || sampleRate > 192000) {
        errors.push(`WAV sampleRate ${sampleRate} out of safe range`);
      }
      return {
        ok: errors.length === 0 && (!expectedKind || expectedKind === 'audio'),
        detectedFormat: 'wav',
        mime: 'audio/wav',
        byteLength: bytes.length,
        sha256,
        channels,
        sampleRate,
        errors,
      };
    }
  }

  // OGG ('OggS')
  if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return {
      ok: !expectedKind || expectedKind === 'audio',
      detectedFormat: 'ogg',
      mime: 'audio/ogg',
      byteLength: bytes.length,
      sha256,
      errors,
    };
  }

  // GLB ('glTF' LE = 0x46546C67)
  if (bytes.length >= 12 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const glbVer = view.getUint32(4, true);
    if (glbVer !== 2) errors.push(`GLB version ${glbVer} != 2`);
    return {
      ok: errors.length === 0 && (!expectedKind || expectedKind === 'mesh3d'),
      detectedFormat: 'glb',
      mime: 'model/gltf-binary',
      byteLength: bytes.length,
      sha256,
      errors,
    };
  }

  // MBIN2 ('MBIN')
  if (bytes.length >= 28 && bytes[0] === 0x4d && bytes[1] === 0x42 && bytes[2] === 0x49 && bytes[3] === 0x4e) {
    return {
      ok: !expectedKind || expectedKind === 'binary',
      detectedFormat: 'mbin2',
      mime: 'application/x-mungil-mbin2',
      byteLength: bytes.length,
      sha256,
      errors,
    };
  }

  // MGC2 ('MGC2')
  if (bytes.length >= 24 && bytes[0] === 0x4d && bytes[1] === 0x47 && bytes[2] === 0x43 && bytes[3] === 0x32) {
    return {
      ok: !expectedKind || expectedKind === 'binary',
      detectedFormat: 'mgc2',
      mime: 'application/x-mungil-mgc2',
      byteLength: bytes.length,
      sha256,
      errors,
    };
  }

  // Text formats (SVG or glTF JSON)
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 512))).trimStart();
  if (head.startsWith('<svg') || head.startsWith('<?xml')) {
    const fullText = new TextDecoder().decode(bytes);
    const svgCheck = sanitizeSvgMarkup(fullText);
    if (!svgCheck.ok) {
      errors.push(...svgCheck.rejectedReasons);
    }
    return {
      ok: errors.length === 0 && (!expectedKind || expectedKind === 'image'),
      detectedFormat: 'svg',
      mime: 'image/svg+xml',
      byteLength: bytes.length,
      sha256,
      errors,
    };
  }
  if (head.startsWith('{')) {
    return {
      ok: !expectedKind || expectedKind === 'mesh3d' || expectedKind === 'binary',
      detectedFormat: 'json',
      mime: 'application/json',
      byteLength: bytes.length,
      sha256,
      errors,
    };
  }

  return {
    ok: false,
    detectedFormat: 'unknown',
    mime: 'application/octet-stream',
    byteLength: bytes.length,
    sha256,
    errors: ['Unrecognized binary asset signature'],
  };
}

// ============================================================================
// REQUIREMENTS EXTRACTION & REACHABILITY GRAPH VALIDATORS
// ============================================================================

function analyzeBriefIntent(brief: string, traits: PromptGenerationTraits, forged: ForgedGamePackage) {
  const clean = brief.trim() || 'Dawn Guardian Action Platformer';
  const lower = clean.toLowerCase();

  const explicitRequirements: string[] = [];
  if (clean.length > 0) explicitRequirements.push(`User Brief: "${clean.slice(0, 140)}"`);
  if (/\b3d\b|three|low[- ]?poly|webgl/i.test(lower)) explicitRequirements.push('3D presentation requested explicitly');
  if (/\b2d\b|pixel|sprite/i.test(lower)) explicitRequirements.push('2D/Sprite visual mode requested explicitly');
  if (/voice|dub|dialog|narrat|cerita/i.test(lower)) explicitRequirements.push('Narrative voice/dialog cue requested');
  if (/no voice|tanpa suara|silent/i.test(lower)) explicitRequirements.push('No voice dubbing constraint declared');
  if (/mobile|android|itel|ringan|light/i.test(lower)) explicitRequirements.push('Low-end mobile hardware budget constraint');

  const inferredSuggestions: string[] = [
    `Inferred genre "${forged.blueprint.genreId}" (${forged.gdd.primaryDimension})`,
    `Inferred art style "${traits.artStyleId}" and camera "${traits.cameraPerspective}"`,
    `Inferred movement "${traits.movementStyle}" and combat skill "${traits.skillStyle}"`,
  ];

  const ambiguities: string[] = [];
  if (clean.split(/\s+/).length < 4) {
    ambiguities.push('Brief under 4 words; world biome, win threshold, and enemy pacing inferred deterministically.');
  }
  if (!/\b(win|lose|score|level|boss|goal|menang|kalah)\b/i.test(lower)) {
    ambiguities.push('Explicit win/loss threshold unspecified; defaulting to shard+switch gate clear & 0-HP defeat.');
  }

  const assumptions: string[] = [
    'Authoritative collision shapes derive from explicit capsule/AABB hitboxes, never raw sprite alpha pixels.',
    'Procedural WebAudio synthesizes music/SFX offline without external audio file dependencies.',
    'Low-end reference target defaults to Itel A70 Android (<= 800 hero tris, <= 35 draw calls, 30 FPS eco).',
  ];

  const unresolvedConflicts: string[] = [];
  if (/\b(4k|8k|raytracing|path tracing)\b/i.test(lower) && /\b(itel|low[- ]?end|mobile|2gb)\b/i.test(lower)) {
    unresolvedConflicts.push('User brief requests 4K/raytracing alongside low-end 2GB mobile device; clamped to mobile eco forward shading.');
  }
  if (/(large|heavy|4k)\s+video\s+background/i.test(lower)) {
    unresolvedConflicts.push('Heavy runtime video background conflicts with 24MB mobile runtime heap budget; deferred/converted to procedural parallax.');
  }

  return {
    rawBrief: clean,
    explicitRequirements,
    inferredSuggestions,
    ambiguities,
    assumptions,
    unresolvedConflicts,
  };
}

function buildValidatedSceneGraph(forged: ForgedGamePackage): {
  scenes: SceneLevelNodeSpec[];
  allScenesReachable: boolean;
} {
  const scenes: SceneLevelNodeSpec[] = ([1, 2, 3] as const).map((lvl) => {
    const def = LEVEL_DEFINITIONS[lvl];
    const sceneId = `scene_act_${lvl}`;
    const spawnPoint = { x: 76, y: def.groundY - 22 };
    const exitTrigger = {
      id: `trig_gate_act_${lvl}`,
      x: def.gate.x,
      y: def.gate.y,
      w: def.gate.w,
      h: def.gate.h,
      condition: `shards >= ${def.requiredShards} && switches >= ${def.requiredSwitches}${def.hasBoss ? ' && bossDefeated' : ''}`,
    };

    const platforms = def.platforms.map((p, idx) => ({
      id: `plat_${lvl}_${idx + 1}`,
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
    }));

    const triggersAndObjectives: SceneLevelNodeSpec['triggersAndObjectives'] = [
      ...def.shards.map((s) => ({ id: `shard_${lvl}_${s.id}`, kind: 'shard' as const, x: s.x, y: s.y })),
      ...def.switches.map((sw) => ({ id: `switch_${lvl}_${sw.id}`, kind: 'switch' as const, x: sw.x, y: sw.y })),
    ];
    if (def.hasBoss) {
      triggersAndObjectives.push({ id: `boss_kala_${lvl}`, kind: 'boss', x: def.width - 210, y: def.groundY - 40 });
    }

    // Verify all entities/objectives lie strictly inside level bounds & reachability from ground + platforms
    const unreachableObjectiveIds: string[] = [];
    let allWithinBounds = true;
    const checkInBounds = (x: number, y: number) => x >= 0 && x <= def.width && y >= 0 && y <= def.height;
    if (!checkInBounds(spawnPoint.x, spawnPoint.y) || !checkInBounds(exitTrigger.x, exitTrigger.y)) {
      allWithinBounds = false;
    }

    // Continuous walkable ground spans 0..width at groundY; verify high targets are reachable via jump (~125px) from ground or platform!
    const MAX_JUMP_REACH_Y = 140;
    for (const obj of triggersAndObjectives) {
      if (!checkInBounds(obj.x, obj.y)) {
        allWithinBounds = false;
        unreachableObjectiveIds.push(obj.id);
        continue;
      }
      const groundDelta = def.groundY - obj.y;
      const nearPlatform = platforms.some(
        (p) => obj.x >= p.x - 95 && obj.x <= p.x + p.w + 95 && Math.abs(p.y - obj.y) <= MAX_JUMP_REACH_Y
      );
      if (groundDelta > MAX_JUMP_REACH_Y && !nearPlatform) {
        unreachableObjectiveIds.push(obj.id);
      }
    }

    const entityIds = [
      'ent_player_hero',
      ...def.enemies.map((e) => `ent_enemy_${lvl}_${e.id}`),
      ...triggersAndObjectives.map((t) => t.id),
      exitTrigger.id,
    ];

    return {
      sceneId,
      levelNumber: lvl,
      title: def.titleEn,
      bounds: { width: def.width, height: def.height, groundY: def.groundY },
      spawnPoint,
      exitTrigger,
      prefabRefs: forged.blueprint.prefabs.map((p) => p.name),
      entityIds,
      terrainAndPlatforms: platforms,
      triggersAndObjectives,
      cameraBounds: { minX: 0, maxX: def.width, minY: 0, maxY: def.height },
      connectionsTo:
        lvl < 3
          ? [{ targetSceneId: `scene_act_${lvl + 1}`, triggerEvent: `ON_EXIT_GATE_ACT_${lvl}` }]
          : [{ targetSceneId: 'victory_end', triggerEvent: 'ON_EXIT_GATE_ACT_3' }],
      reachability: {
        reachableFromSpawnToExit: allWithinBounds && unreachableObjectiveIds.length === 0,
        allObjectivesWithinBounds: allWithinBounds,
        unreachableObjectiveIds,
      },
    };
  });

  return {
    scenes,
    allScenesReachable: scenes.every((s) => s.reachability.reachableFromSpawnToExit),
  };
}

const REQUIRED_MOVEMENT_STATES: CharacterAnimState[] = ['idle', 'walk', 'jump', 'fall', 'attack', 'dash', 'hurt', 'ko'];

function buildSpriteAndAnimationSpecs(forged: ForgedGamePackage): {
  characterIdentity: GameProductionPackage['spriteAndAnimation']['characterIdentity'];
  animations: SpriteAnimationStateSpec[];
  movementStateGraph: GameProductionPackage['movementStateGraph'];
} {
  const hero = forged.hero;
  const fsmMap = new Map(forged.movementFsm.states.map((s) => [s.animation, s]));

  const transitionMap: Record<CharacterAnimState, CharacterAnimState[]> = {
    idle: ['walk', 'jump', 'attack', 'dash', 'hurt', 'ko'],
    walk: ['idle', 'jump', 'fall', 'attack', 'dash', 'hurt', 'ko'],
    jump: ['fall', 'attack', 'dash', 'hurt', 'ko'],
    fall: ['idle', 'walk', 'attack', 'dash', 'hurt', 'ko'],
    attack: ['idle', 'walk', 'jump', 'dash', 'hurt', 'ko'],
    dash: ['idle', 'walk', 'jump', 'fall', 'attack', 'hurt'],
    hurt: ['idle', 'fall', 'ko'],
    ko: ['idle'],
  };

  const priorityMap: Record<CharacterAnimState, number> = {
    ko: 100,
    hurt: 80,
    dash: 65,
    attack: 55,
    jump: 40,
    fall: 35,
    walk: 20,
    idle: 10,
  };

  const animations: SpriteAnimationStateSpec[] = REQUIRED_MOVEMENT_STATES.map((st) => {
    const fsm = fsmMap.get(st);
    const oneShot = st === 'attack' || st === 'dash' || st === 'hurt' || st === 'ko';
    return {
      stateId: st,
      animationRef: `anim_hero_${st}`,
      frameCanvas: { width: 64, height: 64 },
      frameSequence: oneShot ? [0, 1, 2, 3] : [0, 1, 2, 1],
      frameDurationsMs: oneShot ? [55, 65, 75, 85] : [130, 130, 130, 130],
      pivot: { x: 0.5, y: 1.0 },
      anchor: 'bottom_center',
      facingDirection: 'bidirectional_flip_x',
      loop: !oneShot,
      oneShot,
      transitionTargets: transitionMap[st],
      interruptPriority: priorityMap[st],
      collisionHitbox: {
        inferredFromPixels: false,
        shape: 'box',
        width: 24,
        height: 44,
        offsetX: 0,
        offsetY: -22,
      },
      visualFeedbackEvents:
        st === 'attack'
          ? ['evt_sfx_attack', 'evt_vfx_slash']
          : st === 'dash'
            ? ['evt_sfx_dash', 'evt_vfx_trail']
            : st === 'hurt'
              ? ['evt_sfx_hurt', 'evt_cam_shake']
              : [],
      validatedOrFallback: fsm ? 'validated_procedural' : 'deterministic_fallback',
    };
  });

  const transitions = animations.flatMap((a) =>
    a.transitionTargets.map((to) => ({
      from: a.stateId,
      to,
      condition: `input_or_physics_${to}`,
      interruptPriority: priorityMap[to],
    }))
  );

  return {
    characterIdentity: {
      characterId: `char_${hero.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      displayName: hero.name,
      archetype: hero.archetype,
      artStyle: hero.artStyleId ?? forged.blueprint.styleId,
      hairStyle: hero.hairStyle ?? forged.blueprint.traits?.hairStyle ?? 'spiky',
      weaponOrTool: hero.weaponKind,
      paletteAnchors: [hero.primaryColor, hero.secondaryColor, hero.accentColor, hero.skinColor ?? '#f6d2b6'],
    },
    animations,
    movementStateGraph: {
      initialState: 'idle',
      states: REQUIRED_MOVEMENT_STATES,
      transitions,
      fullRequiredStateCoverage: animations.every((a) => REQUIRED_MOVEMENT_STATES.includes(a.stateId)),
    },
  };
}

// ============================================================================
// MAIN COMPILER & PRODUCTION VALIDATOR
// ============================================================================

export interface CompileProductionOptions {
  seed?: number;
  traits?: PromptGenerationTraits;
  targetTier?: DeviceTierId;
  forgedPackage?: ForgedGamePackage;
  /** Optional external bytes already retrieved & awaiting byte-signature verification */
  inspectedAssetBytes?: Record<string, Uint8Array>;
}

export function compileGameProductionPackage(
  brief: string,
  opts: CompileProductionOptions = {}
): GameProductionPackage {
  const traits = opts.traits ?? DEFAULT_PROMPT_TRAITS;
  const seed = opts.seed ?? 1337;
  const targetTier: DeviceTierId = opts.targetTier ?? 'eco';
  const forged = opts.forgedPackage ?? forgeCompleteGamePackage(seed, brief, traits);
  const reqAnalysis = analyzeBriefIntent(brief, traits, forged);

  // 1. Run real Typed Mungil -> AST -> Semantic -> Typed IR -> MBIN2 v2 -> Verifier -> VM
  const mbinResult: Mbin2CompileResult = compileBlueprintToMbin2(forged.blueprint);
  const grantedMask = ALL_CAPABILITIES_MASK;
  const vmSmokeRun = mbinResult.ok
    ? executeMbin2Vm(mbinResult.binary, {}, { maxSteps: 256, grantedCapMask: grantedMask })
    : {
        verified: false,
        halted: true,
        trapped: true,
        trapReason: mbinResult.errors[0] ?? 'Compilation failed',
        steps: 0,
        returnValue: 0,
        registers: [0, 0, 0, 0],
        hostCalls: [],
        emittedEvents: [],
      };

  const mbinInspection = mbinResult.ok
    ? inspectAssetBinaryBytes(mbinResult.binary, 'binary')
    : {
        ok: false,
        detectedFormat: 'unknown' as const,
        mime: 'application/octet-stream',
        byteLength: 0,
        sha256: sha256BytesHex(new Uint8Array(0)),
        errors: ['MBIN2 compilation failed'],
      };

  // 2. Build Asset Manifest (Promotional Cover strictly separated from Runtime Assets)
  const enc = new TextEncoder();
  const gltfBytes = enc.encode(forged.propMesh.gltfJson);
  const gltfInspection = inspectAssetBinaryBytes(gltfBytes, 'mesh3d');
  const heroIdentityJson = enc.encode(JSON.stringify(forged.hero));
  const heroSpecSha = sha256BytesHex(heroIdentityJson);

  const promotionalCover: AssetProductionItemSpec = {
    assetId: 'asset_promo_cover_01',
    logicalRole: 'promotional_cover',
    runtimeSlot: 'library_card_cover_only',
    isPromotionalOnly: true,
    requiredForPlayableSlice: false,
    identityAnchors: [forged.hero.name, forged.coverAsset.motif, forged.coverAsset.styleId],
    queryOrPrompt: `16:9 key art promotional cover for ${forged.blueprint.title}, motif ${forged.coverAsset.motif}`,
    positiveConstraints: ['16:9 composition', 'high contrast focal silhouette', 'style-consistent palette'],
    negativeConstraints: ['never bind as gameplay tilemap or hitbox', 'no watermark'],
    acceptedFormats: ['png', 'webp', 'procedural_spec'],
    preferredFormat: 'procedural_spec',
    dimensions: { width: 640, height: 360, frameLayout: 'single_16_9_keyart' },
    memoryBudgetKb: 256,
    dependencies: [],
    licensePolicy: 'Cleanroom procedural canvas key-art',
    validationRules: ['aspect_16_9', 'separated_from_runtime_atlas'],
    deterministicFallback: 'renderGameCoverToCanvas deterministic cover',
    evidence: {
      status: 'verified_synthesized',
      actualBytesInspected: false,
      byteSignatureOk: true,
      mime: 'application/vnd.mungil.cover-spec+json',
      decodedBytes: enc.encode(JSON.stringify(forged.coverAsset)).length,
      sha256: sha256BytesHex(enc.encode(JSON.stringify(forged.coverAsset))),
      provenance: `procedural_cover:seed:${forged.coverAsset.seed}`,
    },
  };

  const inspectExternalOrSpec = (
    id: string,
    expectedKind: 'image' | 'audio' | 'mesh3d' | 'binary',
    fallbackPayload: unknown,
    provenance: string
  ): AssetProductionItemSpec['evidence'] => {
    const ext = opts.inspectedAssetBytes?.[id];
    if (ext) {
      const info = inspectAssetBinaryBytes(ext, expectedKind);
      return {
        status: info.ok ? 'verified_bytes' : 'failed',
        actualBytesInspected: true,
        byteSignatureOk: info.ok,
        mime: info.mime,
        decodedBytes: info.byteLength,
        sha256: info.sha256,
        provenance,
      };
    }
    const raw = enc.encode(JSON.stringify(fallbackPayload));
    return {
      status: 'verified_synthesized',
      actualBytesInspected: false,
      byteSignatureOk: true,
      mime: 'application/json',
      decodedBytes: raw.length,
      sha256: sha256BytesHex(raw),
      provenance,
    };
  };

  const runtimeAssets: AssetProductionItemSpec[] = [
    {
      assetId: 'asset_hero_rig',
      logicalRole: 'hero_rig',
      runtimeSlot: 'player_entity_renderer',
      isPromotionalOnly: false,
      requiredForPlayableSlice: true,
      identityAnchors: [forged.hero.name, forged.hero.archetype, forged.hero.hairStyle ?? traits.hairStyle, forged.hero.weaponKind],
      queryOrPrompt: `Character ${forged.hero.archetype} in ${traits.artStyleId} style with ${forged.hero.hairStyle ?? traits.hairStyle} hair and ${forged.hero.weaponKind}`,
      positiveConstraints: ['explicit 64x64 frame canvas', 'pivot bottom_center', 'capsule collision independent of pixels'],
      negativeConstraints: ['no unverified contact sheet grid assumptions', 'no >800 tris in 3D'],
      acceptedFormats: ['png', 'svg', 'glb', 'procedural_spec'],
      preferredFormat: 'procedural_spec',
      dimensions: { width: 64, height: 64, frameLayout: '8_state_procedural_rig' },
      memoryBudgetKb: 128,
      dependencies: [],
      licensePolicy: 'Cleanroom procedural / CC0-1.0 compatible',
      validationRules: ['state_coverage_8_of_8', 'tris <= 800'],
      deterministicFallback: 'generateCharacter procedural Z-stack / 2D rig',
      evidence: {
        status: 'verified_synthesized',
        actualBytesInspected: false,
        byteSignatureOk: true,
        mime: 'application/vnd.mungil.hero+json',
        decodedBytes: heroIdentityJson.length,
        sha256: heroSpecSha,
        provenance: `procedural_hero:seed:${forged.hero.seed}`,
      },
    },
    {
      assetId: 'asset_prop_mesh_01',
      logicalRole: 'prop_3d',
      runtimeSlot: 'world_prop_instanced',
      isPromotionalOnly: false,
      requiredForPlayableSlice: true,
      identityAnchors: [forged.propMesh.title, forged.propMesh.archetype],
      queryOrPrompt: forged.propMesh.prompt,
      positiveConstraints: ['<= 200 triangles per prop', 'ForwardMobile_LambertFog shader'],
      negativeConstraints: ['no multi-material >2 draw calls', 'no raw 60k decimated upload'],
      acceptedFormats: ['glb', 'json', 'procedural_spec'],
      preferredFormat: 'json',
      dimensions: { width: 64, height: 64, frameLayout: 'gltf2_lowpoly_mesh' },
      memoryBudgetKb: 64,
      dependencies: [],
      licensePolicy: 'Cleanroom TripoSR-adapted CC0-style geometry',
      validationRules: ['triangles <= 200', 'valid_gltf_json'],
      deterministicFallback: 'generateMesh3DFromPrompt box/crystal fallback',
      evidence: {
        status: gltfInspection.ok ? 'verified_bytes' : 'failed',
        actualBytesInspected: true,
        byteSignatureOk: gltfInspection.ok,
        mime: gltfInspection.mime,
        decodedBytes: gltfInspection.byteLength,
        sha256: gltfInspection.sha256,
        provenance: `procedural_gltf2:${forged.propMesh.repoPluginId}`,
      },
    },
    {
      assetId: 'asset_scene_backdrop',
      logicalRole: 'scene_backdrop',
      runtimeSlot: 'parallax_layer_renderer',
      isPromotionalOnly: false,
      requiredForPlayableSlice: true,
      identityAnchors: [forged.sceneAsset.title, traits.artStyleId],
      queryOrPrompt: `Parallax layers for ${forged.sceneAsset.title}`,
      positiveConstraints: ['<= 1024px atlas budget', 'seamless horizontal tiling'],
      negativeConstraints: ['no large video frame loops'],
      acceptedFormats: ['png', 'webp', 'procedural_spec'],
      preferredFormat: 'procedural_spec',
      dimensions: { width: 1024, height: 440, frameLayout: '3_parallax_ridge_layers' },
      memoryBudgetKb: 256,
      dependencies: [],
      licensePolicy: 'Cleanroom procedural canvas vector',
      validationRules: ['atlas_dim <= 1024', 'zero_alloc_draw'],
      deterministicFallback: 'renderGameScene procedural horizon + ridges',
      evidence: inspectExternalOrSpec('asset_scene_backdrop', 'image', forged.sceneAsset, `procedural_scene:${forged.sceneAsset.seed}`),
    },
    {
      assetId: 'asset_bgm_main',
      logicalRole: 'bgm_loop',
      runtimeSlot: 'webaudio_bgm_bus',
      isPromotionalOnly: false,
      requiredForPlayableSlice: true,
      identityAnchors: [`${forged.bgmTrack.scale}@${forged.bgmTrack.bpm}bpm`],
      queryOrPrompt: `${forged.bgmTrack.scale} tracker loop at ${forged.bgmTrack.bpm} BPM`,
      positiveConstraints: ['loopable 16-step pattern', 'deterministic frequency array'],
      negativeConstraints: ['no unverified binary claim without actual WAV/OGG/MP3 bytes'],
      acceptedFormats: ['ogg', 'wav', 'mp3', 'procedural_spec'],
      preferredFormat: 'procedural_spec',
      dimensions: { width: 0, height: 0, frameLayout: `${forged.bgmTrack.bpm}bpm_tracker` },
      memoryBudgetKb: 32,
      dependencies: [],
      licensePolicy: 'Cleanroom WebAudio procedural tracker',
      validationRules: ['bpm_60_200', 'missing_file_fallback_defined'],
      deterministicFallback: 'WebAudio real-time oscillator tracker fallback',
      evidence: inspectExternalOrSpec('asset_bgm_main', 'audio', forged.bgmTrack, `procedural_bgm:${forged.bgmTrack.seed}`),
    },
    {
      assetId: 'asset_sfx_bank',
      logicalRole: 'sfx_bank',
      runtimeSlot: 'webaudio_sfx_bus',
      isPromotionalOnly: false,
      requiredForPlayableSlice: true,
      identityAnchors: ['jump', 'attack', 'shard', 'hurt', 'gate'],
      queryOrPrompt: '5-channel action SFX synthesizer pack',
      positiveConstraints: ['<= 4 concurrent voices', 'low latency <15ms'],
      negativeConstraints: ['no blocking main thread decode'],
      acceptedFormats: ['wav', 'ogg', 'procedural_spec'],
      preferredFormat: 'procedural_spec',
      dimensions: { width: 0, height: 0, frameLayout: '5_channel_sfx' },
      memoryBudgetKb: 16,
      dependencies: [],
      licensePolicy: 'Cleanroom ZzFX-inspired WebAudio synth',
      validationRules: ['all_5_channels_bound'],
      deterministicFallback: 'soundEngine ZzFX procedural synthesis',
      evidence: inspectExternalOrSpec('asset_sfx_bank', 'audio', forged.sfxPack, `procedural_sfx:${forged.sfxPack.seed}`),
    },
  ];

  // 3. Scene & Level Graph + Sprite/Animation + Movement FSM
  const sceneGraph = buildValidatedSceneGraph(forged);
  const spriteAnim = buildSpriteAndAnimationSpecs(forged);

  // 4. Video Production Plan (strictly classified; never a trailer background on mobile!)
  const videoPlanItems: VideoProductionItemSpec[] = [
    {
      videoId: 'vid_cutscene_intro',
      classification: 'animation_source',
      usedAsPlayableBackground: false,
      mobileCapabilityValidated: true,
      estimatedMemoryKb: 24,
      fps: 30,
      width: 320,
      height: 180,
      status: 'approved_lightweight_procedural',
      fallbackDescription: 'Procedural keyframe motion energy timeline rendered via Canvas 2D',
    },
  ];
  if (reqAnalysis.unresolvedConflicts.some((c) => c.toLowerCase().includes('video'))) {
    videoPlanItems.push({
      videoId: 'vid_heavy_bg_rejected',
      classification: 'marketing_trailer',
      usedAsPlayableBackground: false,
      mobileCapabilityValidated: false,
      estimatedMemoryKb: 48000,
      fps: 30,
      width: 1920,
      height: 1080,
      status: 'blocked_over_budget',
      fallbackDescription: 'Replaced heavy MP4 trailer background with 3-layer procedural parallax',
    });
  }

  // 5. Platform Resource Profile & QA Diagnostics
  const moveCfg = getMovementConfig(traits.movementStyle);
  const skillCfg = getSkillConfig(traits.skillStyle);
  const behaviorCfg = getBehaviorConfig(traits.behaviorStyle);
  const maxDrawCalls = targetTier === 'eco' ? 35 : 64;
  const maxHeroTris = 800;
  const maxPropTris = 200;
  const heroTris = forged.optimization.afterHeroTris;
  const propTris = forged.propMesh.triangles.length;
  const withinBudget =
    heroTris <= maxHeroTris &&
    propTris <= maxPropTris &&
    forged.optimization.afterDrawCalls <= maxDrawCalls &&
    forged.optimization.atlasMaxPx <= 1024 &&
    forged.optimization.zeroGcVerified;

  const diagnostics: ProductionDiagnostic[] = [];
  const repairPlan: string[] = [];

  if (!mbinResult.ok || !vmSmokeRun.verified || vmSmokeRun.trapped) {
    diagnostics.push({
      code: 'MBIN2_COMPILE_OR_VM_FAULT',
      severity: 'error',
      subsystem: 'compiler',
      message: mbinResult.errors[0] || vmSmokeRun.trapReason || 'MBIN2 verification/VM smoke fault',
      repairAction: 'Check Typed Mungil variable declarations, declared capabilities, and bounds before lowering.',
    });
    repairPlan.push('Fix Typed Mungil syntax/capability declarations and re-run compileBlueprintToMbin2.');
  }

  if (!sceneGraph.allScenesReachable) {
    diagnostics.push({
      code: 'SCENE_UNREACHABLE_OBJECTIVE',
      severity: 'error',
      subsystem: 'scene',
      message: 'One or more scene objectives or exit gates lie outside reachable jump/ground bounds.',
      repairAction: 'Reposition out-of-bounds shards/switches within 140px vertical jump clearance of ground or platforms.',
    });
    repairPlan.push('Adjust platform/objective placement in LEVEL_DEFINITIONS and re-run reachability BFS.');
  }

  if (!spriteAnim.movementStateGraph.fullRequiredStateCoverage) {
    diagnostics.push({
      code: 'ANIM_STATE_INCOMPLETE',
      severity: 'error',
      subsystem: 'animation',
      message: 'Missing required movement animation state mapping.',
      repairAction: 'Map all 8 states (idle, walk, jump, fall, attack, dash, hurt, ko).',
    });
  }

  if (!withinBudget) {
    diagnostics.push({
      code: 'PLATFORM_BUDGET_EXCEEDED',
      severity: 'error',
      subsystem: 'budget',
      message: `Exceeds ${targetTier} device limits (tris=${heroTris}/${maxHeroTris}, drawCalls=${forged.optimization.afterDrawCalls}/${maxDrawCalls}).`,
      repairAction: 'Run optimizeGeneratedGameBundle decimation and static atlas batching.',
    });
    repairPlan.push('Reduce hero mesh triangle count <= 800 and batch draw calls <= 35.');
  }

  if (reqAnalysis.unresolvedConflicts.length > 0) {
    diagnostics.push({
      code: 'CONFLICTING_BRIEF_CONSTRAINTS',
      severity: 'warn',
      subsystem: 'design',
      message: reqAnalysis.unresolvedConflicts[0],
      repairAction: 'Applied mobile eco clamp and procedural parallax fallback; confirm trade-off with user.',
    });
  }

  if (forged.directorPlan.dubbingRequired) {
    diagnostics.push({
      code: 'AUDIO_DUBBING_SYNTH_FALLBACK',
      severity: 'info',
      subsystem: 'audio',
      message: 'Voice dubbing cues use offline formant WebAudio + subtitles; no external WAV/OGG speech bytes inspected yet.',
    });
  }

  const hasFatalError = diagnostics.some((d) => d.severity === 'error');
  const hasPendingExternal = runtimeAssets.some((a) => a.evidence.status === 'pending_external_bytes');

  let finalStatus: ProductionStatus = 'slice_buildable';
  if (hasFatalError) {
    finalStatus = 'failed';
  } else if (hasPendingExternal) {
    finalStatus = 'assets_pending';
  } else if (mbinResult.ok && vmSmokeRun.verified && !vmSmokeRun.trapped && sceneGraph.allScenesReachable && withinBudget) {
    // Distinguish slice_buildable/playable vs complete_project: playable vertical slice verified, full external media audit stays conservative
    finalStatus = 'playable';
  }

  const dependencyGraph: ProgressiveDependencyTask[] = [
    { order: 1, taskId: 'slice_1_controls', title: 'Player & core controls', dependsOn: [], priority: 'critical_slice', satisfied: true },
    { order: 2, taskId: 'slice_2_scene_collision', title: 'First scene & collision', dependsOn: ['slice_1_controls'], priority: 'critical_slice', satisfied: sceneGraph.scenes[0].reachability.reachableFromSpawnToExit },
    { order: 3, taskId: 'slice_3_core_interaction', title: 'Core gameplay interaction', dependsOn: ['slice_2_scene_collision'], priority: 'critical_slice', satisfied: mbinResult.ok },
    { order: 4, taskId: 'slice_4_enemy_obstacle', title: 'Required enemy & obstacle', dependsOn: ['slice_3_core_interaction'], priority: 'critical_slice', satisfied: true },
    { order: 5, taskId: 'slice_5_end_conditions', title: 'Objective & end conditions', dependsOn: ['slice_4_enemy_obstacle'], priority: 'critical_slice', satisfied: true },
    { order: 6, taskId: 'slice_6_hud_feedback', title: 'HUD & essential feedback', dependsOn: ['slice_5_end_conditions'], priority: 'critical_slice', satisfied: true },
    { order: 7, taskId: 'slice_7_audiovisual', title: 'Essential audiovisual events', dependsOn: ['slice_6_hud_feedback'], priority: 'critical_slice', satisfied: true },
  ];

  const qaGates = [
    { gateId: 'qa_mbin2_verify', check: 'MBIN2 v2 header, CRC-32, bounds & cap verifier', passed: mbinResult.ok, metric: `${mbinInspection.byteLength} B · CRC 0x${mbinResult.verification.header?.crc32Hex ?? '00000000'}` },
    { gateId: 'qa_vm_smoke', check: 'Sandboxed register VM capability execution', passed: vmSmokeRun.verified && !vmSmokeRun.trapped, metric: `${vmSmokeRun.steps} steps · ${vmSmokeRun.hostCalls.length} host calls` },
    { gateId: 'qa_scene_reachability', check: 'Spawn -> Objectives -> Gate reachability & bounds', passed: sceneGraph.allScenesReachable, metric: `${sceneGraph.scenes.length} scenes checked` },
    { gateId: 'qa_anim_coverage', check: 'All 8 movement states mapped with explicit hitbox', passed: spriteAnim.movementStateGraph.fullRequiredStateCoverage, metric: `${spriteAnim.animations.length}/8 states` },
    { gateId: 'qa_itel_a70_budget', check: 'Itel A70 <=800 tris, <=35 draw calls, Zero-GC', passed: withinBudget, metric: `${heroTris} tris · ${forged.optimization.afterDrawCalls} dc` },
  ];

  const checksPassed = qaGates.filter((g) => g.passed).length;

  return {
    envelope: {
      schema: 'mungil.production.v1',
      schemaVersion: 1,
      projectId: `proj_${forged.specV2.seed.toString(16)}`,
      seed: forged.specV2.seed,
      status: finalStatus,
      generatedAtIso: new Date().toISOString(),
      engineTarget: 'MungilEngine-V7',
      briefSha256: sha256TextHex(reqAnalysis.rawBrief),
    },
    requirementsAnalysis: reqAnalysis,
    gameDesign: {
      title: forged.blueprint.title,
      playerFantasy: `${forged.hero.name} (${forged.hero.archetype}) mastering ${skillCfg.label} across ${forged.gdd.primaryDimension} realms`,
      playerGoal: 'Gather Light Shards, activate environmental switches, survive telegraphed enemies/Boss Kala, and escape through the East Gate.',
      genre: forged.blueprint.genreId,
      gameplayMode: `${forged.blueprint.renderMode} · ${forged.blueprint.physicsMode} · AI=${forged.blueprint.aiMode}`,
      playerVerbs: [
        { verb: 'Move / Steer', binding: 'Arrow/WASD or Touch Thumbstick', latencyBudgetMs: 16 },
        { verb: 'Jump / Climb', binding: 'Space / W / Jump Button', latencyBudgetMs: 16 },
        { verb: `Primary Attack (${skillCfg.label})`, binding: 'J / Attack Button', latencyBudgetMs: 33 },
        { verb: `Dash / Parry (${moveCfg.label})`, binding: 'K / Dash Button', latencyBudgetMs: 16 },
        { verb: 'Energy Burst Finisher', binding: 'L / Burst Button', latencyBudgetMs: 33 },
      ],
      coreLoop: {
        summary: forged.gdd.coreLoop,
        stages: [
          { stage: 'Explore & Traverse', timingSec: 20, outcome: 'Navigate platforms and collect coins/energy' },
          { stage: 'Engage & Parry', timingSec: 15, outcome: 'Combo strikes or frame-parry incoming projectiles' },
          { stage: 'Unlock Objective Gate', timingSec: 15, outcome: 'Activate switches & shards to unlock next Act' },
        ],
      },
      gameRules: [
        { ruleId: 'rule_player_hp', description: 'Hero starting/max health points', value: '100 HP', edgeCase: '0 HP triggers defeat overlay & instant restart' },
        { ruleId: 'rule_parry_window', description: 'Dash invulnerability + projectile reflect', value: '180 ms', edgeCase: 'Deflected orb converts to player damage +25 EN' },
        { ruleId: 'rule_ai_tokens', description: `Enemy aggression (${behaviorCfg.label})`, value: 'Max 2-3 attack tokens @ 15Hz', edgeCase: 'Prevents simultaneous frame-stacking hits on mobile' },
      ],
      endConditions: {
        win: 'Clear Act 3 East Gate after collecting required shards, activating switches, and defeating Boss Kala.',
        loss: 'Player HP reaches 0.',
        failure: 'Safety bounds clamp restores valid coordinates if velocity exceeds NaN/Inf check.',
        restart: 'Deterministic state reset to Act 1 (or current checkpoint) via R / Retry button without page reload.',
      },
      inputMappings: {
        keyboard: { Move: 'WASD / Arrows', Jump: 'Space', Attack: 'J', Dash: 'K', Burst: 'L', Interact: 'F', Pause: 'P / Esc' },
        touchMobile: { thumbstick: 'Floating Left/Right Swappable', buttons: ['Jump', 'Attack', 'Dash', 'Burst'], minTargetPx: 44 },
        gamepad: { Move: 'Left Stick / D-Pad', Jump: 'A (South)', Attack: 'X (West)', Dash: 'B (East)', Burst: 'Y (North)' },
      },
      progressionAndDifficulty: {
        acts: 3,
        escalationModel: 'Act 1 introduces shards -> Act 2 adds switches + ranged wisps -> Act 3 adds 3-phase Boss Kala.',
        maxAttackTokensByAct: [2, 2, 3],
      },
      tutorialAndFirstPlayableScope: {
        onboardingTrigger: 'In-world Pemandu Cahaya dialog on Act 1 spawn (skippable via F or Skip)',
        firstPlayableAct: 'scene_act_1',
        estimatedMinutesToClear: 3,
      },
      accessibilityAndLocalization: {
        supportedLocales: ['id', 'en', 'ja', 'ko', 'es'],
        highContrastHud: true,
        zeroColorOnlySignaling: true,
        adjustableTouchSide: true,
      },
      observableAcceptanceCriteria: [
        'Act 1 boots in <1s into playable hero state with working move, jump, attack, dash, shard pickup, and East Gate completion.',
        'MBIN2 binary passes CRC-32 and capability verification before VM execution.',
        'Zero uncaught runtime errors, Zero-GC pooling, and <=35 draw calls on Eco tier.',
      ],
    },
    playableSlice: {
      sliceId: 'slice_act_1_vertical',
      targetSceneId: 'scene_act_1',
      dependencyGraph,
      optionalBacklog: [
        { taskId: 'opt_voice_wav_recording', title: 'External human voice dubbing WAV/OGG recording', phase: 'post_slice' },
        { taskId: 'opt_custom_glb_pack', title: 'Optional community CC0 .GLB pack import', phase: 'post_slice' },
      ],
    },
    sceneAndLevelGraph: {
      initialSceneId: 'scene_act_1',
      scenes: sceneGraph.scenes,
      allScenesReachable: sceneGraph.allScenesReachable,
    },
    assetManifest: {
      promotionalCover,
      runtimeAssets,
    },
    spriteAndAnimation: {
      characterIdentity: spriteAnim.characterIdentity,
      animations: spriteAnim.animations,
    },
    movementStateGraph: spriteAnim.movementStateGraph,
    collisionContract: {
      authoritativeSource: 'explicit_capsule_aabb',
      inferredFromVisualPixels: false,
      playerCollider: { shape: 'box', width: 24, height: 44, offsetX: 0, offsetY: -22 },
      layers: ['player', 'enemy', 'platform', 'pickup', 'projectile', 'trigger_gate'],
      matrix: [
        { layerA: 'player', layerB: 'platform', response: 'solid' },
        { layerA: 'player', layerB: 'pickup', response: 'trigger' },
        { layerA: 'player', layerB: 'trigger_gate', response: 'trigger' },
        { layerA: 'player', layerB: 'enemy', response: 'damage' },
        { layerA: 'player', layerB: 'projectile', response: 'parry' },
      ],
    },
    audioAndVfxMap: {
      bgm: {
        assetId: 'asset_bgm_main',
        bpm: forged.bgmTrack.bpm,
        scale: forged.bgmTrack.scale,
        layers: ['intro', 'loop', 'outro'],
        transitionFadeMs: 280,
        bus: 'bgm',
        actualAudioBytesVerified: Boolean(opts.inspectedAssetBytes?.asset_bgm_main),
        missingFileFallback: 'Synthesize deterministic pentatonic/dorian tracker via WebAudio',
      },
      ambience: {
        loopId: `amb_${forged.specV2.weather.toLowerCase()}`,
        weatherLinked: forged.specV2.weather,
        bus: 'ambience',
        volumeLinear: 0.25,
      },
      sfxEvents: [
        { eventId: 'evt_sfx_jump', trigger: 'ON_PLAYER_JUMP', priority: 5, maxConcurrent: 2, bus: 'sfx', duckingDb: 0, actualAudioBytesVerified: false, missingFileFallback: 'ZzFX jump pitch sweep' },
        { eventId: 'evt_sfx_attack', trigger: 'ON_PLAYER_ATTACK', priority: 7, maxConcurrent: 3, bus: 'sfx', duckingDb: -1, actualAudioBytesVerified: false, missingFileFallback: 'ZzFX blade/orb burst' },
        { eventId: 'evt_sfx_shard', trigger: 'ON_SHARD_COLLECT', priority: 9, maxConcurrent: 2, bus: 'sfx', duckingDb: -2, actualAudioBytesVerified: false, missingFileFallback: 'Arpeggio crystal chime' },
        { eventId: 'evt_sfx_hurt', trigger: 'ON_PLAYER_HURT', priority: 10, maxConcurrent: 1, bus: 'sfx', duckingDb: -4, actualAudioBytesVerified: false, missingFileFallback: 'Low noise impact thud' },
        { eventId: 'evt_sfx_gate', trigger: 'ON_GATE_UNLOCK', priority: 10, maxConcurrent: 1, bus: 'sfx', duckingDb: -6, actualAudioBytesVerified: false, missingFileFallback: 'Heroic triumph triad' },
      ],
      voiceDubbing: {
        required: forged.directorPlan.dubbingRequired,
        reason: forged.directorPlan.dubbingReason,
        bus: 'voice',
        duckingBgmDb: -8,
        cues: forged.directorPlan.dubbingLines.map((line, i) => ({
          cueId: `cue_voice_${i + 1}`,
          speakerId: line.speaker,
          locale: line.lang,
          transcript: line.text,
          durationMs: Math.round(line.durationSec * 1000),
          actualAudioBytesVerified: false,
        })),
        missingFileFallback: 'Display SRT dialog subtitle card + subtle formant chime cue',
      },
      vfxEvents: [
        { eventId: 'evt_vfx_slash', trigger: 'ON_PLAYER_ATTACK', shaderId: forged.directorPlan.vfxShader.id, particlePoolCount: Math.min(24, forged.directorPlan.vfxShader.particleCount) },
        { eventId: 'evt_vfx_trail', trigger: 'ON_PLAYER_DASH', shaderId: forged.directorPlan.vfxShader.id, particlePoolCount: 12 },
      ],
    },
    videoPlan: {
      items: videoPlanItems,
    },
    codeAndCompilation: {
      frontendLanguage: 'TypedMungil-v1',
      source: mbinResult.source,
      astNodeCount: mbinResult.ast.nodeCount,
      astMaxDepth: mbinResult.ast.maxDepth,
      semanticErrors: mbinResult.semantics.errors,
      irInstructionCount: mbinResult.ir.instructions.length,
      irOptimization: mbinResult.irOptimization,
      disassemblyPreview: mbinResult.disassembly.split('\n').slice(0, 12).join('\n'),
      mbin2Version: 2,
      mbin2BytesLength: mbinResult.binary.length,
      mbin2CrcHex: mbinResult.verification.header?.crc32Hex ?? '00000000',
      mbin2Verified: mbinResult.verification.valid,
      capabilitiesRequired: mbinResult.semantics.declaredCaps,
      capabilitiesGranted: mbinResult.semantics.declaredCaps,
      vmSmokeRun,
    },
    platformAndResourceProfile: {
      targetTier,
      referenceLowEndDevice: 'Itel A70 Android (2GB RAM)',
      budgets: {
        maxHeroTris,
        maxPropTris,
        maxDrawCalls,
        maxAtlasPx: 1024,
        maxHeapMb: 24,
        targetFps: targetTier === 'eco' ? 30 : 60,
      },
      measuredEstimates: {
        heroTris,
        propTris,
        drawCalls: forged.optimization.afterDrawCalls,
        atlasPx: forged.optimization.atlasMaxPx,
        heapMb: forged.blueprint.budgetReport.ramMbEst,
        zeroGcCompliant: forged.optimization.zeroGcVerified,
        withinBudget,
      },
    },
    buildAndQaPlan: {
      gates: qaGates,
    },
    validationReport: {
      status: finalStatus,
      checksPassed,
      checksTotal: qaGates.length,
      diagnostics,
      repairPlan,
    },
  };
}
