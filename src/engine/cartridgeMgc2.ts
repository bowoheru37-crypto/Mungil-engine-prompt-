/**
 * MGC2 (Morphogenic Game Cartridge v2) + MASM (Mungil Assembly)
 * Self-contained deterministic binary cartridge (< 4 KB) combining:
 * - 24-byte LE header with IEEE CRC-32 payload integrity verification
 * - Packed engine trait/genre/physics indices (Q8.8 fixed-point speed & gravity)
 * - Compact FSM state table, tracker audio stream, and 16-bit VM bytecode ops
 * - Bidirectional MASM text disassembler <-> assembler with bit-exact parity
 */

import { crc32Bytes, readU16LE, readU32LE, writeU16LE, writeU32LE } from './binaryFoundation.ts';
import { compileBytecode, OPCODES, runBytecodeVm, type VmRunResult } from './bytecode.ts';
import type {
  ArtStyleId,
  BehaviorStyleId,
  CharacterAnimState,
  GeneratedGameBlueprintSpec,
  GeneratedStateMachineSpec,
  GeneratedTrackSpec,
  HairStyleId,
  MovementStyleId,
  PerspectiveConnectorId,
  PhysicsMode,
  PromptGenerationTraits,
  RenderMode,
  SkillStyleId,
} from './types.ts';

export const MGC2_MAGIC = [0x4d, 0x47, 0x43, 0x32] as const; // 'MGC2'
export const MGC2_HEADER_SIZE = 24;
export const MGC2_VERSION = 2;
export const MGC2_MAX_BYTES = 4096;

const GENRE_TABLE: readonly string[] = [
  'platformer',
  'rpg',
  'roguelike',
  'bullet_hell',
  'racing',
  'rhythm',
  'fighter',
  'tower_defense',
  'ai_arena',
];

const ART_STYLE_TABLE: readonly ArtStyleId[] = [
  'pixel',
  'anime',
  'realistis',
  'flat',
  'retro',
  'cyberpunk',
  'watercolor',
  'clay',
  'vector',
  'dark',
  'isometric',
  'raycast',
];

const PERSPECTIVE_TABLE: readonly PerspectiveConnectorId[] = [
  '2d_side_h',
  '2d_side_v',
  '2_5d_parallax',
  'fake_3d_raycast',
  'pseudo_3d_zstack',
  'isometric',
  'hexagonal',
  'top_down',
  'first_person',
  'third_person',
];

const HAIR_TABLE: readonly HairStyleId[] = [
  'spiky',
  'ponytail',
  'bob',
  'twin_tails',
  'hooded_crown',
  'afro_halo',
  'long_flowing',
];

const MOVEMENT_TABLE: readonly MovementStyleId[] = [
  'agile_dash',
  'heavy_march',
  'acrobatic_flip',
  'hover_glide',
  'stealth_step',
];

const SKILL_TABLE: readonly SkillStyleId[] = [
  'light_slash',
  'arcane_orb',
  'rapid_kunai',
  'meteor_slam',
  'sonic_wave',
];

const BEHAVIOR_TABLE: readonly BehaviorStyleId[] = [
  'aggressive',
  'tactical_parry',
  'balanced',
  'defensive_guardian',
  'chaotic_swarm',
];

const ANIM_STATE_TABLE: readonly CharacterAnimState[] = [
  'idle',
  'walk',
  'jump',
  'fall',
  'attack',
  'dash',
  'hurt',
  'ko',
];

const RENDER_MODE_TABLE: readonly RenderMode[] = ['2D', '2.5D', '3D Ringan'];
const PHYSICS_MODE_TABLE: readonly PhysicsMode[] = ['Arcade', 'Realistis', 'Zero-G'];

const OPCODE_NAMES_BY_ID: Record<number, string> = Object.fromEntries(
  Object.entries(OPCODES).map(([name, id]) => [id, name])
);

export interface Mgc2CompileInput {
  seed: number;
  title: string;
  genreId: string;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  speedMul: number;
  gravityMul: number;
  dubbingRequired?: boolean;
  hasFreeAssets?: boolean;
  traits: PromptGenerationTraits;
  movementFsm?: GeneratedStateMachineSpec;
  bgmTrack?: GeneratedTrackSpec;
  bytecodeScript: string;
}

export interface Mgc2FsmRow {
  anim: CharacterAnimState;
  speedMulQ8: number;
  speedMul: number;
  durationDeciSec: number;
  durationSec: number;
}

export interface Mgc2AudioStep {
  leadHz: number;
  bassHz: number;
}

export interface Mgc2DecodedCartridge {
  version: number;
  flags: number;
  dubbingRequired: boolean;
  hasFreeAssets: boolean;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  seed: number;
  speedMul: number;
  gravityMul: number;
  genreId: string;
  traits: PromptGenerationTraits;
  bpm: number;
  title: string;
  fsmRows: Mgc2FsmRow[];
  audioSteps: Mgc2AudioStep[];
  instructions: Int16Array;
  payloadCrc32: number;
  payloadCrcHex: string;
  byteLength: number;
}

export interface Mgc2RuntimeBoot {
  cartridge: Mgc2DecodedCartridge;
  vmResult: VmRunResult;
  simOverrides: {
    speedMul: number;
    gravityMul: number;
    physicsMode: PhysicsMode;
    renderMode: RenderMode;
    fsmBoostedSpeedMul: number;
  };
}

function indexOrZero<T>(arr: readonly T[], val: T): number {
  const idx = arr.indexOf(val);
  return idx >= 0 ? idx : 0;
}

function clampU16Q8(val: number, fallback: number): number {
  const safe = Number.isFinite(val) ? val : fallback;
  return Math.max(32, Math.min(2048, Math.round(safe * 256)));
}

export function compileBlueprintToMgc2(
  blueprint: GeneratedGameBlueprintSpec,
  opts?: {
    movementFsm?: GeneratedStateMachineSpec;
    dubbingRequired?: boolean;
    hasFreeAssets?: boolean;
  }
): Uint8Array {
  const fallbackTraits: PromptGenerationTraits = {
    modelId: 'mungil-zero-gc',
    artStyleId: blueprint.styleId,
    cameraPerspective: blueprint.connectorId,
    hairStyle: 'spiky',
    movementStyle: 'agile_dash',
    skillStyle: 'light_slash',
    behaviorStyle: 'balanced',
  };
  return compileGameToMgc2({
    seed: blueprint.seed,
    title: blueprint.title,
    genreId: blueprint.genreId,
    renderMode: blueprint.renderMode,
    physicsMode: blueprint.physicsMode,
    speedMul: blueprint.speedMul,
    gravityMul: blueprint.gravityMul,
    dubbingRequired: opts?.dubbingRequired ?? false,
    hasFreeAssets: opts?.hasFreeAssets ?? true,
    traits: blueprint.traits ?? fallbackTraits,
    movementFsm: opts?.movementFsm,
    bgmTrack: blueprint.bgmTrack,
    bytecodeScript: blueprint.bytecodeScript,
  });
}

/**
 * Compiles a complete game spec, FSM states, tracker audio steps, and 16-bit bytecode
 * into a self-contained <4KB MGC2 binary cartridge with CRC-32 verification.
 */
export function compileGameToMgc2(input: Mgc2CompileInput): Uint8Array {
  const dimCode = Math.max(0, RENDER_MODE_TABLE.indexOf(input.renderMode)) & 0x3;
  const physCode = Math.max(0, PHYSICS_MODE_TABLE.indexOf(input.physicsMode)) & 0x3;
  const flags =
    (input.dubbingRequired ? 1 : 0) |
    (dimCode << 1) |
    (physCode << 3) |
    (input.hasFreeAssets ? 1 << 5 : 0);

  const enc = new TextEncoder();
  const cleanTitle = (input.title || 'Mungil Cartridge').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48);
  let titleBytes = enc.encode(cleanTitle);
  if (titleBytes.length > 48) {
    titleBytes = titleBytes.subarray(0, 48);
  }

  const rawFsm = input.movementFsm?.states ?? [
    { id: 'idle', speedMul: 1.0, durationSec: 0.4, animation: 'idle' as CharacterAnimState },
    { id: 'walk', speedMul: input.speedMul || 1.0, durationSec: 0.5, animation: 'walk' as CharacterAnimState },
    { id: 'dash', speedMul: Math.min(2.2, (input.speedMul || 1.0) * 1.45), durationSec: 0.3, animation: 'dash' as CharacterAnimState },
  ];
  const fsmRows = rawFsm.slice(0, 12);

  const lead = input.bgmTrack?.leadNotes ?? [440, 523, 587, 659];
  const bass = input.bgmTrack?.bassNotes ?? [110, 130, 146, 165];
  const audioCount = Math.min(16, Math.max(lead.length, bass.length));

  const compiledBc = compileBytecode(input.bytecodeScript || 'SET 1\nSPAWN 1\nPLAY 1\nEND');
  const bcCount = Math.min(128, compiledBc.instructions.length);

  // Payload layout:
  // 8 bytes traits/bpm + 1 byte titleLen + titleBytes + fsmCount * 4 + audioCount * 2 + bcCount * 2
  const payloadSize = 8 + 1 + titleBytes.length + fsmRows.length * 4 + audioCount * 2 + bcCount * 2;
  const totalSize = MGC2_HEADER_SIZE + payloadSize;
  if (totalSize > MGC2_MAX_BYTES) {
    throw new Error(`MGC2 cartridge exceeds ${MGC2_MAX_BYTES} bytes (${totalSize})`);
  }

  const out = new Uint8Array(totalSize);
  out[0] = MGC2_MAGIC[0];
  out[1] = MGC2_MAGIC[1];
  out[2] = MGC2_MAGIC[2];
  out[3] = MGC2_MAGIC[3];
  writeU16LE(out, 4, MGC2_VERSION);
  writeU16LE(out, 6, flags);
  writeU32LE(out, 8, input.seed >>> 0);
  writeU16LE(out, 12, clampU16Q8(input.speedMul, 1.0));
  writeU16LE(out, 14, clampU16Q8(input.gravityMul, 1.0));
  out[16] = fsmRows.length & 0xff;
  out[17] = audioCount & 0xff;
  writeU16LE(out, 18, bcCount);

  let p = MGC2_HEADER_SIZE;
  out[p++] = indexOrZero(GENRE_TABLE, input.genreId);
  out[p++] = indexOrZero(ART_STYLE_TABLE, input.traits.artStyleId);
  out[p++] = indexOrZero(PERSPECTIVE_TABLE, input.traits.cameraPerspective);
  out[p++] = indexOrZero(HAIR_TABLE, input.traits.hairStyle);
  out[p++] = indexOrZero(MOVEMENT_TABLE, input.traits.movementStyle);
  out[p++] = indexOrZero(SKILL_TABLE, input.traits.skillStyle);
  out[p++] = indexOrZero(BEHAVIOR_TABLE, input.traits.behaviorStyle);
  out[p++] = Math.max(60, Math.min(200, Math.round(input.bgmTrack?.bpm ?? 116))) & 0xff;

  out[p++] = titleBytes.length & 0xff;
  out.set(titleBytes, p);
  p += titleBytes.length;

  for (const row of fsmRows) {
    out[p++] = indexOrZero(ANIM_STATE_TABLE, row.animation);
    writeU16LE(out, p, clampU16Q8(row.speedMul, 1.0));
    p += 2;
    out[p++] = Math.max(1, Math.min(255, Math.round((row.durationSec || 0.3) * 10))) & 0xff;
  }

  for (let i = 0; i < audioCount; i++) {
    const lFreq = Math.max(0, Math.round((lead[i % lead.length] ?? 0) / 4));
    const bFreq = Math.max(0, Math.round((bass[i % bass.length] ?? 0) / 4));
    out[p++] = Math.min(255, lFreq);
    out[p++] = Math.min(255, bFreq);
  }

  for (let i = 0; i < bcCount; i++) {
    writeU16LE(out, p, compiledBc.instructions[i] & 0xffff);
    p += 2;
  }

  const crc = crc32Bytes(out, MGC2_HEADER_SIZE, totalSize - MGC2_HEADER_SIZE);
  writeU32LE(out, 20, crc);
  return out;
}

/**
 * Decodes and strictly validates an MGC2 binary cartridge (Magic, Bounds, CRC-32).
 */
export function decodeMgc2Cartridge(bytes: Uint8Array): Mgc2DecodedCartridge {
  if (!bytes || bytes.length < MGC2_HEADER_SIZE + 9) {
    throw new Error('MGC2: cartridge buffer truncated');
  }
  if (bytes.length > MGC2_MAX_BYTES) {
    throw new Error(`MGC2: cartridge exceeds ${MGC2_MAX_BYTES} bytes limit`);
  }
  if (
    bytes[0] !== MGC2_MAGIC[0] ||
    bytes[1] !== MGC2_MAGIC[1] ||
    bytes[2] !== MGC2_MAGIC[2] ||
    bytes[3] !== MGC2_MAGIC[3]
  ) {
    throw new Error('MGC2: invalid header magic');
  }

  const version = readU16LE(bytes, 4);
  if (version !== MGC2_VERSION) {
    throw new Error(`MGC2: unsupported version ${version}`);
  }

  const expectedCrc = readU32LE(bytes, 20);
  const actualCrc = crc32Bytes(bytes, MGC2_HEADER_SIZE, bytes.length - MGC2_HEADER_SIZE);
  if (expectedCrc !== actualCrc) {
    throw new Error(
      `MGC2: CRC-32 mismatch (expected 0x${expectedCrc.toString(16).padStart(8, '0')}, got 0x${actualCrc
        .toString(16)
        .padStart(8, '0')})`
    );
  }

  const flags = readU16LE(bytes, 6);
  const dubbingRequired = (flags & 1) !== 0;
  const dimCode = (flags >>> 1) & 0x3;
  const physCode = (flags >>> 3) & 0x3;
  const hasFreeAssets = (flags & (1 << 5)) !== 0;
  const renderMode = RENDER_MODE_TABLE[dimCode] ?? '2.5D';
  const physicsMode = PHYSICS_MODE_TABLE[physCode] ?? 'Arcade';

  const seed = readU32LE(bytes, 8);
  const speedMul = Number((readU16LE(bytes, 12) / 256).toFixed(3));
  const gravityMul = Number((readU16LE(bytes, 14) / 256).toFixed(3));
  const fsmCount = bytes[16] & 0xff;
  const audioCount = bytes[17] & 0xff;
  const bcCount = readU16LE(bytes, 18);

  let p = MGC2_HEADER_SIZE;
  const genreIdx = bytes[p++];
  const artIdx = bytes[p++];
  const perspIdx = bytes[p++];
  const hairIdx = bytes[p++];
  const moveIdx = bytes[p++];
  const skillIdx = bytes[p++];
  const behaviorIdx = bytes[p++];
  const bpm = bytes[p++];

  if (
    genreIdx >= GENRE_TABLE.length ||
    artIdx >= ART_STYLE_TABLE.length ||
    perspIdx >= PERSPECTIVE_TABLE.length ||
    hairIdx >= HAIR_TABLE.length ||
    moveIdx >= MOVEMENT_TABLE.length ||
    skillIdx >= SKILL_TABLE.length ||
    behaviorIdx >= BEHAVIOR_TABLE.length
  ) {
    throw new Error('MGC2: trait table index out of bounds');
  }

  const titleLen = bytes[p++];
  if (p + titleLen + fsmCount * 4 + audioCount * 2 + bcCount * 2 !== bytes.length) {
    throw new Error('MGC2: payload length mismatch');
  }

  const title = new TextDecoder().decode(bytes.subarray(p, p + titleLen));
  p += titleLen;

  const fsmRows: Mgc2FsmRow[] = [];
  for (let i = 0; i < fsmCount; i++) {
    const animIdx = bytes[p++];
    const anim = ANIM_STATE_TABLE[animIdx] ?? 'idle';
    const speedMulQ8 = readU16LE(bytes, p);
    p += 2;
    const durationDeciSec = bytes[p++];
    fsmRows.push({
      anim,
      speedMulQ8,
      speedMul: Number((speedMulQ8 / 256).toFixed(3)),
      durationDeciSec,
      durationSec: Number((durationDeciSec / 10).toFixed(1)),
    });
  }

  const audioSteps: Mgc2AudioStep[] = [];
  for (let i = 0; i < audioCount; i++) {
    const l = bytes[p++] * 4;
    const b = bytes[p++] * 4;
    audioSteps.push({ leadHz: l, bassHz: b });
  }

  const instructions = new Int16Array(bcCount);
  for (let i = 0; i < bcCount; i++) {
    instructions[i] = readU16LE(bytes, p);
    p += 2;
  }

  return {
    version,
    flags,
    dubbingRequired,
    hasFreeAssets,
    renderMode,
    physicsMode,
    seed,
    speedMul,
    gravityMul,
    genreId: GENRE_TABLE[genreIdx],
    traits: {
      modelId: 'mungil-zero-gc',
      artStyleId: ART_STYLE_TABLE[artIdx],
      cameraPerspective: PERSPECTIVE_TABLE[perspIdx],
      hairStyle: HAIR_TABLE[hairIdx],
      movementStyle: MOVEMENT_TABLE[moveIdx],
      skillStyle: SKILL_TABLE[skillIdx],
      behaviorStyle: BEHAVIOR_TABLE[behaviorIdx],
    },
    bpm,
    title,
    fsmRows,
    audioSteps,
    instructions,
    payloadCrc32: actualCrc,
    payloadCrcHex: actualCrc.toString(16).padStart(8, '0'),
    byteLength: bytes.length,
  };
}

/**
 * Disassembles an MGC2 binary cartridge into deterministic MASM v2 assembly source.
 */
export function disassembleMgc2ToAsm(bytes: Uint8Array): string {
  const dec = decodeMgc2Cartridge(bytes);
  const lines: string[] = [
    `; MASM v2 — Mungil Morphogenic Game Assembly (${dec.byteLength} bytes, CRC32 0x${dec.payloadCrcHex})`,
    `.HEADER title="${dec.title.replace(/"/g, "'")}" seed=0x${dec.seed.toString(16).padStart(8, '0')} genre=${dec.genreId} render="${dec.renderMode}" physics=${dec.physicsMode}`,
    `.FLAGS dubbing=${dec.dubbingRequired ? 1 : 0} free_assets=${dec.hasFreeAssets ? 1 : 0} speed=${dec.speedMul.toFixed(3)} gravity=${dec.gravityMul.toFixed(3)} bpm=${dec.bpm}`,
    `.TRAITS art=${dec.traits.artStyleId} cam=${dec.traits.cameraPerspective} hair=${dec.traits.hairStyle} move=${dec.traits.movementStyle} skill=${dec.traits.skillStyle} behavior=${dec.traits.behaviorStyle}`,
  ];

  for (const row of dec.fsmRows) {
    lines.push(`.FSM anim=${row.anim} speed_q8=${row.speedMulQ8} dur_ds=${row.durationDeciSec}`);
  }
  for (const step of dec.audioSteps) {
    lines.push(`.NOTE lead_hz=${step.leadHz} bass_hz=${step.bassHz}`);
  }
  lines.push('.BYTECODE');
  for (let i = 0; i < dec.instructions.length; i++) {
    const word = dec.instructions[i] & 0xffff;
    const op = (word >>> 10) & 0x3f;
    const arg = word & 0x3ff;
    const opName = OPCODE_NAMES_BY_ID[op] ?? 'END';
    lines.push(`  ${opName} ${arg}`);
  }
  return lines.join('\n');
}

function parseKvTokens(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z0-9_]+)=("([^"]*)"|([^\s]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    out[m[1]] = m[3] !== undefined ? m[3] : m[4] ?? '';
  }
  return out;
}

/**
 * Assembles MASM v2 source back into a verified MGC2 binary cartridge (bit-exact roundtrip).
 */
export function assembleAsmToMgc2(asmSource: string): Uint8Array {
  const lines = asmSource.split(/\r?\n/);
  let title = 'Mungil Cartridge';
  let seed = 7070;
  let genreId = 'platformer';
  let renderMode: RenderMode = '2.5D';
  let physicsMode: PhysicsMode = 'Arcade';
  let dubbingRequired = false;
  let hasFreeAssets = false;
  let speedMul = 1.0;
  let gravityMul = 1.0;
  let bpm = 116;

  const traits: PromptGenerationTraits = {
    modelId: 'mungil-zero-gc',
    artStyleId: 'anime',
    cameraPerspective: '2_5d_parallax',
    hairStyle: 'spiky',
    movementStyle: 'agile_dash',
    skillStyle: 'light_slash',
    behaviorStyle: 'balanced',
  };

  const fsmStates: NonNullable<GeneratedStateMachineSpec['states']> = [];
  const leadNotes: number[] = [];
  const bassNotes: number[] = [];
  const bcLines: string[] = [];
  let inBytecode = false;

  for (const rawLine of lines) {
    const clean = rawLine.replace(/;.*$/, '').trim();
    if (!clean) continue;

    if (clean.startsWith('.HEADER')) {
      inBytecode = false;
      const kv = parseKvTokens(clean);
      if (kv.title !== undefined) title = kv.title;
      if (kv.seed !== undefined) seed = Number.parseInt(kv.seed, 16) || Number.parseInt(kv.seed, 10) || seed;
      if (kv.genre && GENRE_TABLE.includes(kv.genre)) genreId = kv.genre;
      if (kv.render && RENDER_MODE_TABLE.includes(kv.render as RenderMode)) renderMode = kv.render as RenderMode;
      if (kv.physics && PHYSICS_MODE_TABLE.includes(kv.physics as PhysicsMode)) physicsMode = kv.physics as PhysicsMode;
      continue;
    }

    if (clean.startsWith('.FLAGS')) {
      inBytecode = false;
      const kv = parseKvTokens(clean);
      dubbingRequired = kv.dubbing === '1';
      hasFreeAssets = kv.free_assets === '1';
      if (kv.speed !== undefined) speedMul = Number.parseFloat(kv.speed) || 1.0;
      if (kv.gravity !== undefined) gravityMul = Number.parseFloat(kv.gravity) || 1.0;
      if (kv.bpm !== undefined) bpm = Number.parseInt(kv.bpm, 10) || 116;
      continue;
    }

    if (clean.startsWith('.TRAITS')) {
      inBytecode = false;
      const kv = parseKvTokens(clean);
      if (kv.art && ART_STYLE_TABLE.includes(kv.art as ArtStyleId)) traits.artStyleId = kv.art as ArtStyleId;
      if (kv.cam && PERSPECTIVE_TABLE.includes(kv.cam as PerspectiveConnectorId)) {
        traits.cameraPerspective = kv.cam as PerspectiveConnectorId;
      }
      if (kv.hair && HAIR_TABLE.includes(kv.hair as HairStyleId)) traits.hairStyle = kv.hair as HairStyleId;
      if (kv.move && MOVEMENT_TABLE.includes(kv.move as MovementStyleId)) {
        traits.movementStyle = kv.move as MovementStyleId;
      }
      if (kv.skill && SKILL_TABLE.includes(kv.skill as SkillStyleId)) traits.skillStyle = kv.skill as SkillStyleId;
      if (kv.behavior && BEHAVIOR_TABLE.includes(kv.behavior as BehaviorStyleId)) {
        traits.behaviorStyle = kv.behavior as BehaviorStyleId;
      }
      continue;
    }

    if (clean.startsWith('.FSM')) {
      inBytecode = false;
      const kv = parseKvTokens(clean);
      const anim = ANIM_STATE_TABLE.includes(kv.anim as CharacterAnimState)
        ? (kv.anim as CharacterAnimState)
        : 'idle';
      const q8 = Number.parseInt(kv.speed_q8 ?? '256', 10) || 256;
      const durDs = Number.parseInt(kv.dur_ds ?? '4', 10) || 4;
      fsmStates.push({
        id: anim,
        animation: anim,
        speedMul: q8 / 256,
        durationSec: durDs / 10,
      });
      continue;
    }

    if (clean.startsWith('.NOTE')) {
      inBytecode = false;
      const kv = parseKvTokens(clean);
      leadNotes.push(Number.parseInt(kv.lead_hz ?? '440', 10) || 0);
      bassNotes.push(Number.parseInt(kv.bass_hz ?? '110', 10) || 0);
      continue;
    }

    if (clean === '.BYTECODE') {
      inBytecode = true;
      continue;
    }

    if (inBytecode) {
      bcLines.push(clean);
    }
  }

  return compileGameToMgc2({
    seed,
    title,
    genreId,
    renderMode,
    physicsMode,
    speedMul,
    gravityMul,
    dubbingRequired,
    hasFreeAssets,
    traits,
    movementFsm: {
      seed,
      kind: 'movement',
      name: `${title} FSM`,
      initialState: fsmStates[0]?.id ?? 'idle',
      states: fsmStates,
      transitions: [],
      bytecodeSnippet: bcLines.join('\n'),
    },
    bgmTrack: {
      seed,
      title,
      scale: 'pentatonic',
      bpm,
      leadNotes,
      bassNotes,
      percHits: [],
    },
    bytecodeScript: bcLines.join('\n'),
  });
}

/**
 * Verifies an MGC2 cartridge, runs its embedded 16-bit bytecode VM,
 * and returns authoritative runtime physics & FSM boot parameters.
 */
export function executeMgc2Cartridge(bytes: Uint8Array): Mgc2RuntimeBoot {
  const cartridge = decodeMgc2Cartridge(bytes);
  const vmResult = runBytecodeVm(cartridge.instructions, 256);
  const walkFsm = cartridge.fsmRows.find((r) => r.anim === 'walk') ?? cartridge.fsmRows[0];
  const regBonus = Math.min(0.18, Math.max(0, (vmResult.registers[0] ?? 0) * 0.001));
  const fsmBoostedSpeedMul = Number(
    Math.max(0.55, Math.min(2.1, (walkFsm ? walkFsm.speedMul : cartridge.speedMul) + regBonus)).toFixed(3)
  );

  return {
    cartridge,
    vmResult,
    simOverrides: {
      speedMul: cartridge.speedMul,
      gravityMul: cartridge.gravityMul,
      physicsMode: cartridge.physicsMode,
      renderMode: cartridge.renderMode,
      fsmBoostedSpeedMul,
    },
  };
}
