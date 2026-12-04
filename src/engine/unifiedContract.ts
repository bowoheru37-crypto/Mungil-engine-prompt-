import {
  crc32Bytes,
  fnv1a32Hex,
  readF32LE,
  readU16LE,
  readU32LE,
  safeAssetPath,
  writeF32LE,
  writeU16LE,
  writeU32LE,
} from './binaryFoundation';
import type { OpenWorldSandboxState, SandboxBiomeId, SandboxDimension, SandboxPrefabKind } from './openWorldSandbox';
import type { ArtStyleId, PhysicsMode, PromptGenerationTraits, WeatherKind } from './types';
import type { GlbExtractedMesh } from './universalAssetImporter';

// ============================================================================
// 1. UNIFIED GAME PROJECT CONTRACT (Native Android/C99 + Web Studio v1.0.0)
// ============================================================================

export const UNIFIED_PROJECT_SCHEMA_VERSION = '1.0.0' as const;

export interface AssetProvenanceRecord {
  assetId: string;
  name: string;
  mimeType: string;
  sourceType: 'procedural' | 'upload' | 'github' | 'external_engine';
  sourceRef: string;
  licenseSpdx: string;
  attribution: string;
  byteSize: number;
  crc32: string;
  fnv1a: string;
  importedAt: string;
  disposed: boolean;
}

export interface UnifiedSceneEntitySpec {
  id: string;
  kind: SandboxPrefabKind | 'npc' | 'player' | 'companion';
  label: string;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  colorHex?: string;
  meshAssetId?: string;
}

export interface UnifiedNpcSummarySpec {
  id: string;
  name: string;
  role: 'scout' | 'merchant' | 'quest_giver' | 'guardian';
  mood: string;
  position: [number, number, number];
  questId?: string;
}

export interface GameProjectSpec {
  schema: 'mungil.project.unified';
  version: string;
  migratedFrom?: string;
  projectId: string;
  title: string;
  prompt: string;
  seed: number;
  genreId: string;
  dimension: SandboxDimension;
  styleId: ArtStyleId;
  biome: SandboxBiomeId;
  weather: WeatherKind;
  physicsMode: PhysicsMode;
  targetFps: 30 | 60;
  traits: PromptGenerationTraits;
  entities: UnifiedSceneEntitySpec[];
  npcs: UnifiedNpcSummarySpec[];
  provenance: AssetProvenanceRecord[];
  createdAt: string;
  updatedAt: string;
  integrityFnv1a: string;
}

const VALID_DIMENSIONS = new Set<SandboxDimension>(['3d', '2.5d', '2d']);
const VALID_BIOMES = new Set<SandboxBiomeId>(['meadow', 'ruins', 'cyber_grid', 'volcanic', 'coastal']);
const VALID_WEATHERS = new Set<WeatherKind>(['Cerah', 'Hujan', 'Salju']);
const VALID_PHYSICS = new Set<PhysicsMode>(['Arcade', 'Realistis', 'Zero-G']);

function clampFinite(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeText(raw: unknown, fallback: string, maxLen = 180): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim();
  return (cleaned || fallback).slice(0, maxLen);
}

export function computeGameProjectIntegrity(spec: Omit<GameProjectSpec, 'integrityFnv1a'>): string {
  return fnv1a32Hex(
    JSON.stringify({
      schema: spec.schema,
      version: spec.version,
      projectId: spec.projectId,
      title: spec.title,
      seed: spec.seed,
      genreId: spec.genreId,
      dimension: spec.dimension,
      styleId: spec.styleId,
      biome: spec.biome,
      entities: spec.entities,
      npcs: spec.npcs,
      provenance: spec.provenance,
    })
  );
}

export function createUnifiedGameProjectSpec(input: {
  projectId?: string;
  title: string;
  prompt: string;
  seed: number;
  genreId: string;
  dimension: SandboxDimension;
  styleId: ArtStyleId;
  biome?: SandboxBiomeId;
  weather?: WeatherKind;
  physicsMode?: PhysicsMode;
  targetFps?: 30 | 60;
  traits: PromptGenerationTraits;
  sandbox?: OpenWorldSandboxState;
  npcs?: UnifiedNpcSummarySpec[];
  provenance?: AssetProvenanceRecord[];
}): GameProjectSpec {
  const now = new Date().toISOString();
  const cleanTitle = sanitizeText(input.title, 'Mungil Unified Project', 80);
  const cleanPrompt = sanitizeText(input.prompt, 'Action adventure world', 480);
  const seed = (Math.floor(Math.abs(Number(input.seed) || 1337)) >>> 0) || 1337;
  const projectId =
    sanitizeText(input.projectId, '', 64) || `proj_${fnv1a32Hex(`${cleanTitle}:${seed}:${input.genreId}`)}`;

  const entities: UnifiedSceneEntitySpec[] = input.sandbox
    ? [
        {
          id: 'player_hero',
          kind: 'player',
          label: cleanTitle,
          position: [
            Number(input.sandbox.player.x.toFixed(3)),
            Number(input.sandbox.player.y.toFixed(3)),
            Number(input.sandbox.player.z.toFixed(3)),
          ],
          rotationY: Number(input.sandbox.player.yaw.toFixed(3)),
          scale: 1,
        },
        ...input.sandbox.props.slice(0, 260).map((p) => ({
          id: `prop_${p.id}`,
          kind: p.kind,
          label: sanitizeText(p.label ?? p.kind, p.kind, 48),
          position: [p.x, p.y, p.z] as [number, number, number],
          rotationY: p.rotY,
          scale: p.scale,
          ...(p.colorHex ? { colorHex: p.colorHex } : {}),
          ...(p.customMeshId ? { meshAssetId: p.customMeshId } : {}),
        })),
      ]
    : [];

  const core: Omit<GameProjectSpec, 'integrityFnv1a'> = {
    schema: 'mungil.project.unified',
    version: UNIFIED_PROJECT_SCHEMA_VERSION,
    projectId,
    title: cleanTitle,
    prompt: cleanPrompt,
    seed,
    genreId: sanitizeText(input.genreId, 'open_world_3d', 36),
    dimension: VALID_DIMENSIONS.has(input.dimension) ? input.dimension : '3d',
    styleId: input.styleId,
    biome: input.biome && VALID_BIOMES.has(input.biome) ? input.biome : input.sandbox?.biome ?? 'meadow',
    weather: input.weather && VALID_WEATHERS.has(input.weather) ? input.weather : input.sandbox?.weather ?? 'Cerah',
    physicsMode: input.physicsMode && VALID_PHYSICS.has(input.physicsMode) ? input.physicsMode : 'Arcade',
    targetFps: input.targetFps === 60 ? 60 : 30,
    traits: { ...input.traits },
    entities,
    npcs: (input.npcs ?? []).slice(0, 32),
    provenance: (input.provenance ?? []).slice(0, 128),
    createdAt: now,
    updatedAt: now,
  };

  return {
    ...core,
    integrityFnv1a: computeGameProjectIntegrity(core),
  };
}

/**
 * Migrates legacy v2/v6/v7 project payloads or verifies a Unified v1.0.0 spec deterministically.
 */
export function migrateGameProjectSpec(
  raw: unknown,
  fallbackTraits: PromptGenerationTraits
): { spec: GameProjectSpec; migrated: boolean; integrityValid: boolean } {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rawVersion = typeof obj.version === 'string' ? obj.version : String(obj.schema ?? 'legacy-v6');
  const isUnifiedCurrent = obj.schema === 'mungil.project.unified' && rawVersion === UNIFIED_PROJECT_SCHEMA_VERSION;

  const traitsObj =
    obj.traits && typeof obj.traits === 'object' && !Array.isArray(obj.traits)
      ? { ...fallbackTraits, ...(obj.traits as Partial<PromptGenerationTraits>) }
      : { ...fallbackTraits };

  const rawEntities = Array.isArray(obj.entities) ? obj.entities : [];
  const cleanEntities: UnifiedSceneEntitySpec[] = rawEntities
    .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
    .slice(0, 260)
    .map((e, idx) => {
      const pos = Array.isArray(e.position) ? e.position : [0, 0, 0];
      return {
        id: sanitizeText(e.id, `ent_${idx}`, 48),
        kind: (typeof e.kind === 'string' ? e.kind : 'rock') as UnifiedSceneEntitySpec['kind'],
        label: sanitizeText(e.label, 'Entity', 48),
        position: [
          clampFinite(pos[0], 0, -512, 512),
          clampFinite(pos[1], 0, -128, 256),
          clampFinite(pos[2], 0, -512, 512),
        ],
        rotationY: clampFinite(e.rotationY, 0, -Math.PI * 4, Math.PI * 4),
        scale: clampFinite(e.scale, 1, 0.1, 16),
      };
    });

  const rawNpcs = Array.isArray(obj.npcs) ? obj.npcs : [];
  const cleanNpcs: UnifiedNpcSummarySpec[] = rawNpcs
    .filter((n): n is Record<string, unknown> => Boolean(n) && typeof n === 'object')
    .slice(0, 32)
    .map((n, idx) => {
      const pos = Array.isArray(n.position) ? n.position : [0, 0, 0];
      const role = n.role === 'merchant' || n.role === 'quest_giver' || n.role === 'guardian' ? n.role : 'scout';
      return {
        id: sanitizeText(n.id, `npc_${idx}`, 48),
        name: sanitizeText(n.name, `NPC ${idx + 1}`, 48),
        role,
        mood: sanitizeText(n.mood, 'steady', 24),
        position: [
          clampFinite(pos[0], 0, -512, 512),
          clampFinite(pos[1], 0, -128, 256),
          clampFinite(pos[2], 0, -512, 512),
        ],
        ...(typeof n.questId === 'string' ? { questId: sanitizeText(n.questId, '', 48) } : {}),
      };
    });

  const rawProv = Array.isArray(obj.provenance) ? obj.provenance : [];
  const cleanProv: AssetProvenanceRecord[] = rawProv
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
    .slice(0, 128)
    .map((p, idx) => ({
      assetId: sanitizeText(p.assetId, `asset_${idx}`, 64),
      name: sanitizeText(p.name, 'asset.bin', 96),
      mimeType: sanitizeText(p.mimeType, 'application/octet-stream', 64),
      sourceType:
        p.sourceType === 'upload' || p.sourceType === 'github' || p.sourceType === 'external_engine'
          ? p.sourceType
          : 'procedural',
      sourceRef: sanitizeText(p.sourceRef, 'local://generated', 180),
      licenseSpdx: sanitizeText(p.licenseSpdx, 'UNSPECIFIED', 48),
      attribution: sanitizeText(p.attribution, 'Mungil Engine Author', 96),
      byteSize: Math.max(0, Math.round(clampFinite(p.byteSize, 0, 0, 128 * 1024 * 1024))),
      crc32: sanitizeText(p.crc32, '00000000', 16),
      fnv1a: sanitizeText(p.fnv1a, '00000000', 16),
      importedAt: sanitizeText(p.importedAt, new Date(0).toISOString(), 40),
      disposed: Boolean(p.disposed),
    }));

  const now = new Date().toISOString();
  const core: Omit<GameProjectSpec, 'integrityFnv1a'> = {
    schema: 'mungil.project.unified',
    version: UNIFIED_PROJECT_SCHEMA_VERSION,
    ...(!isUnifiedCurrent ? { migratedFrom: rawVersion } : {}),
    projectId: sanitizeText(obj.projectId, `proj_${fnv1a32Hex(JSON.stringify(obj))}`, 64),
    title: sanitizeText(obj.title, 'Migrated Mungil Game', 80),
    prompt: sanitizeText(obj.prompt, 'Restored game specification', 480),
    seed: (Math.floor(Math.abs(clampFinite(obj.seed, 1337, 1, 0xffffffff))) >>> 0) || 1337,
    genreId: sanitizeText(obj.genreId, 'platformer', 36),
    dimension: VALID_DIMENSIONS.has(obj.dimension as SandboxDimension) ? (obj.dimension as SandboxDimension) : '3d',
    styleId: (traitsObj.artStyleId || 'anime') as ArtStyleId,
    biome: VALID_BIOMES.has(obj.biome as SandboxBiomeId) ? (obj.biome as SandboxBiomeId) : 'meadow',
    weather: VALID_WEATHERS.has(obj.weather as WeatherKind) ? (obj.weather as WeatherKind) : 'Cerah',
    physicsMode: VALID_PHYSICS.has(obj.physicsMode as PhysicsMode) ? (obj.physicsMode as PhysicsMode) : 'Arcade',
    targetFps: obj.targetFps === 60 ? 60 : 30,
    traits: traitsObj,
    entities: cleanEntities,
    npcs: cleanNpcs,
    provenance: cleanProv,
    createdAt: sanitizeText(obj.createdAt, now, 40),
    updatedAt: sanitizeText(obj.updatedAt, now, 40),
  };

  const expectedIntegrity = computeGameProjectIntegrity(core);
  const integrityValid = isUnifiedCurrent ? obj.integrityFnv1a === expectedIntegrity : true;

  return {
    spec: {
      ...core,
      integrityFnv1a: expectedIntegrity,
    },
    migrated: !isUnifiedCurrent,
    integrityValid,
  };
}

// ============================================================================
// 2. NATIVE-COMPATIBLE BINARY CODECS: MGB3, MSH1, S3D1 (Bounds & CRC-32 Safe)
// ============================================================================

const MAGIC_MGB3 = 0x3342474d; // 'MGB3' LE
const MAGIC_MSH1 = 0x3148534d; // 'MSH1' LE
const MAGIC_S3D1 = 0x31443353; // 'S3D1' LE

const MAX_MGB3_ENTRIES = 256;
const MAX_MGB3_TOTAL_BYTES = 16 * 1024 * 1024;
const MAX_MSH1_VERTICES = 60_000;
const MAX_MSH1_INDICES = 180_000;
const MAX_S3D1_NODES = 1024;

export interface Mgb3EntryInput {
  path: string;
  kindTag: number; // 1=json/spec, 2=mesh(MSH1), 3=scene(S3D1), 4=texture, 5=audio
  data: Uint8Array;
}

export interface Mgb3DecodedEntry {
  path: string;
  kindTag: number;
  crc32: number;
  data: Uint8Array;
}

/**
 * MGB3 Container Layout (Little-Endian):
 * Header (16B): [magic 'MGB3' u32][version u16=3][count u16][totalSize u32][headerCrc32 u32]
 * TOC per entry: [pathLen u16][path UTF-8][kindTag u16][offset u32][length u32][payloadCrc32 u32]
 */
export function encodeMgb3Bundle(entries: Mgb3EntryInput[]): Uint8Array {
  if (entries.length > MAX_MGB3_ENTRIES) {
    throw new RangeError(`MGB3 entry limit exceeded (${entries.length} > ${MAX_MGB3_ENTRIES}).`);
  }
  const enc = new TextEncoder();
  const prepared = entries.map((e) => {
    const cleanPath = e.path.trim().replace(/^\/+/, '');
    if (!cleanPath || !safeAssetPath(cleanPath)) {
      throw new Error(`MGB3 rejected unsafe entry path: "${e.path}"`);
    }
    const pathBytes = enc.encode(cleanPath);
    if (pathBytes.length > 240) {
      throw new RangeError(`MGB3 path exceeds 240 bytes: "${cleanPath}"`);
    }
    return {
      pathBytes,
      kindTag: e.kindTag & 0xffff,
      data: e.data,
      crc: crc32Bytes(e.data),
    };
  });

  let tocBytes = 0;
  let dataBytes = 0;
  for (const item of prepared) {
    tocBytes += 2 + item.pathBytes.length + 2 + 4 + 4 + 4;
    dataBytes += item.data.length;
  }

  const totalSize = 16 + tocBytes + dataBytes;
  if (totalSize > MAX_MGB3_TOTAL_BYTES) {
    throw new RangeError(`MGB3 bundle size exceeded (${totalSize} > ${MAX_MGB3_TOTAL_BYTES}).`);
  }

  const out = new Uint8Array(totalSize);
  writeU32LE(out, 0, MAGIC_MGB3);
  writeU16LE(out, 4, 3);
  writeU16LE(out, 6, prepared.length);
  writeU32LE(out, 8, totalSize);

  let tocPtr = 16;
  let payloadPtr = 16 + tocBytes;
  for (const item of prepared) {
    writeU16LE(out, tocPtr, item.pathBytes.length);
    tocPtr += 2;
    out.set(item.pathBytes, tocPtr);
    tocPtr += item.pathBytes.length;
    writeU16LE(out, tocPtr, item.kindTag);
    tocPtr += 2;
    writeU32LE(out, tocPtr, payloadPtr);
    tocPtr += 4;
    writeU32LE(out, tocPtr, item.data.length);
    tocPtr += 4;
    writeU32LE(out, tocPtr, item.crc);
    tocPtr += 4;

    out.set(item.data, payloadPtr);
    payloadPtr += item.data.length;
  }

  // Whole-bundle CRC excluding bytes [12..16)
  const cloneHeaderForCrc = crc32Bytes(out, 16, totalSize - 16);
  writeU32LE(out, 12, cloneHeaderForCrc);
  return out;
}

export function decodeMgb3Bundle(bytes: Uint8Array): { version: number; entries: Mgb3DecodedEntry[] } {
  if (bytes.length < 16 || bytes.length > MAX_MGB3_TOTAL_BYTES) {
    throw new RangeError(`MGB3 buffer size invalid (${bytes.length}).`);
  }
  const magic = readU32LE(bytes, 0);
  if (magic !== MAGIC_MGB3) throw new Error('MGB3 invalid magic header.');
  const version = readU16LE(bytes, 4);
  if (version !== 3) throw new Error(`MGB3 unsupported version ${version}.`);
  const count = readU16LE(bytes, 6);
  if (count > MAX_MGB3_ENTRIES) throw new RangeError(`MGB3 entry count exceeds cap (${count}).`);
  const declaredTotal = readU32LE(bytes, 8);
  if (declaredTotal !== bytes.length) {
    throw new RangeError(`MGB3 length mismatch (declared ${declaredTotal}, actual ${bytes.length}).`);
  }
  const expectedBodyCrc = readU32LE(bytes, 12);
  const actualBodyCrc = crc32Bytes(bytes, 16, bytes.length - 16);
  if (expectedBodyCrc !== actualBodyCrc) {
    throw new Error('MGB3 container integrity CRC mismatch.');
  }

  const dec = new TextDecoder('utf-8', { fatal: true });
  const entries: Mgb3DecodedEntry[] = [];
  let ptr = 16;
  for (let i = 0; i < count; i++) {
    const pathLen = readU16LE(bytes, ptr);
    ptr += 2;
    if (pathLen === 0 || pathLen > 240 || ptr + pathLen + 14 > bytes.length) {
      throw new RangeError('MGB3 corrupt TOC entry path.');
    }
    const rawPath = dec.decode(bytes.subarray(ptr, ptr + pathLen));
    if (!safeAssetPath(rawPath)) {
      throw new Error(`MGB3 blocked unsafe path: ${rawPath}`);
    }
    ptr += pathLen;
    const kindTag = readU16LE(bytes, ptr);
    ptr += 2;
    const offset = readU32LE(bytes, ptr);
    ptr += 4;
    const length = readU32LE(bytes, ptr);
    ptr += 4;
    const crc = readU32LE(bytes, ptr);
    ptr += 4;

    if (offset < 16 || length > bytes.length || offset > bytes.length - length) {
      throw new RangeError(`MGB3 payload slice out of bounds at entry ${i}.`);
    }
    const slice = bytes.slice(offset, offset + length);
    if (crc32Bytes(slice) !== crc) {
      throw new Error(`MGB3 entry "${rawPath}" CRC-32 mismatch.`);
    }
    entries.push({ path: rawPath, kindTag, crc32: crc, data: slice });
  }

  return { version, entries };
}

/**
 * MSH1 Binary Mesh Format (Little-Endian):
 * Header (44B): [magic 'MSH1' u32][ver u16=1][flags u16][vCount u32][iCount u32][minXYZ f32*3][maxXYZ f32*3][crc32 u32]
 * Body: positions (vCount * 3 * f32) + normals (vCount * 3 * f32 if flag bit 0) + indices (iCount * u32)
 */
export function encodeMsh1Mesh(mesh: GlbExtractedMesh): Uint8Array {
  const vCount = Math.floor(mesh.positions.length / 3);
  const iCount = mesh.indices.length;
  if (vCount <= 0 || vCount > MAX_MSH1_VERTICES) {
    throw new RangeError(`MSH1 vertex count out of bounds: ${vCount}`);
  }
  if (iCount > MAX_MSH1_INDICES || iCount % 3 !== 0) {
    throw new RangeError(`MSH1 triangle index count invalid: ${iCount}`);
  }
  const hasNormals = mesh.normals.length === vCount * 3;
  const headerSize = 44;
  const posBytes = vCount * 12;
  const normBytes = hasNormals ? vCount * 12 : 0;
  const idxBytes = iCount * 4;
  const total = headerSize + posBytes + normBytes + idxBytes;

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < vCount * 3; i += 3) {
    const x = mesh.positions[i];
    const y = mesh.positions[i + 1];
    const z = mesh.positions[i + 2];
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error('MSH1 rejected non-finite vertex coordinate.');
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const out = new Uint8Array(total);
  writeU32LE(out, 0, MAGIC_MSH1);
  writeU16LE(out, 4, 1);
  writeU16LE(out, 6, hasNormals ? 1 : 0);
  writeU32LE(out, 8, vCount);
  writeU32LE(out, 12, iCount);
  writeF32LE(out, 16, minX);
  writeF32LE(out, 20, minY);
  writeF32LE(out, 24, minZ);
  writeF32LE(out, 28, maxX);
  writeF32LE(out, 32, maxY);
  writeF32LE(out, 36, maxZ);

  let ptr = headerSize;
  for (let i = 0; i < vCount * 3; i++) {
    writeF32LE(out, ptr, mesh.positions[i]);
    ptr += 4;
  }
  if (hasNormals) {
    for (let i = 0; i < vCount * 3; i++) {
      const n = mesh.normals[i];
      if (!Number.isFinite(n)) throw new Error('MSH1 rejected non-finite normal.');
      writeF32LE(out, ptr, n);
      ptr += 4;
    }
  }
  for (let i = 0; i < iCount; i++) {
    const idx = mesh.indices[i] >>> 0;
    if (idx >= vCount) throw new RangeError(`MSH1 index ${idx} exceeds vertex count ${vCount}.`);
    writeU32LE(out, ptr, idx);
    ptr += 4;
  }

  writeU32LE(out, 40, crc32Bytes(out, headerSize, total - headerSize));
  return out;
}

export function decodeMsh1Mesh(bytes: Uint8Array, name = 'Mesh_MSH1'): GlbExtractedMesh & {
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
} {
  if (bytes.length < 44) throw new RangeError('MSH1 header truncated.');
  if (readU32LE(bytes, 0) !== MAGIC_MSH1) throw new Error('MSH1 invalid magic header.');
  const version = readU16LE(bytes, 4);
  if (version !== 1) throw new Error(`MSH1 unsupported version ${version}.`);
  const flags = readU16LE(bytes, 6);
  const vCount = readU32LE(bytes, 8);
  const iCount = readU32LE(bytes, 12);
  if (vCount === 0 || vCount > MAX_MSH1_VERTICES || iCount > MAX_MSH1_INDICES || iCount % 3 !== 0) {
    throw new RangeError('MSH1 vertex/index count out of safe bounds.');
  }
  const hasNormals = (flags & 1) !== 0;
  const expectedLen = 44 + vCount * 12 + (hasNormals ? vCount * 12 : 0) + iCount * 4;
  if (bytes.length !== expectedLen) {
    throw new RangeError(`MSH1 size mismatch (expected ${expectedLen}, got ${bytes.length}).`);
  }
  const payloadCrc = readU32LE(bytes, 40);
  if (crc32Bytes(bytes, 44, bytes.length - 44) !== payloadCrc) {
    throw new Error('MSH1 payload CRC-32 mismatch.');
  }

  const boundsMin: [number, number, number] = [readF32LE(bytes, 16), readF32LE(bytes, 20), readF32LE(bytes, 24)];
  const boundsMax: [number, number, number] = [readF32LE(bytes, 28), readF32LE(bytes, 32), readF32LE(bytes, 36)];

  let ptr = 44;
  const positions: number[] = new Array(vCount * 3);
  for (let i = 0; i < vCount * 3; i++) {
    const val = readF32LE(bytes, ptr);
    if (!Number.isFinite(val)) throw new Error('MSH1 corrupt non-finite position.');
    positions[i] = val;
    ptr += 4;
  }
  const normals: number[] = hasNormals ? new Array(vCount * 3) : [];
  if (hasNormals) {
    for (let i = 0; i < vCount * 3; i++) {
      const val = readF32LE(bytes, ptr);
      if (!Number.isFinite(val)) throw new Error('MSH1 corrupt non-finite normal.');
      normals[i] = val;
      ptr += 4;
    }
  }
  const indices: number[] = new Array(iCount);
  for (let i = 0; i < iCount; i++) {
    const idx = readU32LE(bytes, ptr);
    if (idx >= vCount) throw new RangeError('MSH1 corrupt out-of-range triangle index.');
    indices[i] = idx;
    ptr += 4;
  }

  return {
    name,
    positions,
    normals,
    indices,
    baseColorHex: '#38bdf8',
    vertexCount: vCount,
    triangleCount: Math.floor(iCount / 3),
    boundsMin,
    boundsMax,
  };
}

/**
 * S3D1 Binary 3D Scene Layout (Little-Endian):
 * Header (24B): [magic 'S3D1' u32][ver u16=1][nodeCount u16][seed u32][biomeId u8][dimId u8][reserved u16][timeOfDay f32][crc32 u32]
 * Node (24B fixed record): [nodeId u32][kindId u16][flags u16][x f32][y f32][z f32][rotY f32][scale f32] -> 28B
 */
const S3D1_PREFAB_ORDER: SandboxPrefabKind[] = [
  'tree',
  'rock',
  'tower',
  'lantern',
  'crystal',
  'wall',
  'platform',
  'turret',
  'custom_glb',
  'custom_sprite',
];
const S3D1_BIOMES: SandboxBiomeId[] = ['meadow', 'ruins', 'cyber_grid', 'volcanic', 'coastal'];
const S3D1_DIMS: SandboxDimension[] = ['3d', '2.5d', '2d'];

export interface S3D1SceneSnapshot {
  seed: number;
  biome: SandboxBiomeId;
  dimension: SandboxDimension;
  timeOfDay: number;
  nodes: Array<{
    id: number;
    kind: SandboxPrefabKind;
    x: number;
    y: number;
    z: number;
    rotY: number;
    scale: number;
  }>;
}

export function encodeS3d1Scene(scene: S3D1SceneSnapshot): Uint8Array {
  const count = Math.min(scene.nodes.length, MAX_S3D1_NODES);
  const headerSize = 24;
  const stride = 28;
  const total = headerSize + count * stride;
  const out = new Uint8Array(total);

  writeU32LE(out, 0, MAGIC_S3D1);
  writeU16LE(out, 4, 1);
  writeU16LE(out, 6, count);
  writeU32LE(out, 8, scene.seed >>> 0);
  out[12] = Math.max(0, S3D1_BIOMES.indexOf(scene.biome));
  out[13] = Math.max(0, S3D1_DIMS.indexOf(scene.dimension));
  writeU16LE(out, 14, 0);
  writeF32LE(out, 16, Number.isFinite(scene.timeOfDay) ? scene.timeOfDay : 12);

  let ptr = headerSize;
  for (let i = 0; i < count; i++) {
    const n = scene.nodes[i];
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y) || !Number.isFinite(n.z)) {
      throw new Error(`S3D1 rejected non-finite node coordinates on id=${n.id}`);
    }
    const kindIdx = Math.max(0, S3D1_PREFAB_ORDER.indexOf(n.kind));
    writeU32LE(out, ptr, n.id >>> 0);
    writeU16LE(out, ptr + 4, kindIdx);
    writeU16LE(out, ptr + 6, 1);
    writeF32LE(out, ptr + 8, n.x);
    writeF32LE(out, ptr + 12, n.y);
    writeF32LE(out, ptr + 16, n.z);
    writeF32LE(out, ptr + 20, Number.isFinite(n.rotY) ? n.rotY : 0);
    writeF32LE(out, ptr + 24, Number.isFinite(n.scale) ? n.scale : 1);
    ptr += stride;
  }

  writeU32LE(out, 20, crc32Bytes(out, headerSize, total - headerSize));
  return out;
}

export function decodeS3d1Scene(bytes: Uint8Array): S3D1SceneSnapshot {
  if (bytes.length < 24) throw new RangeError('S3D1 header truncated.');
  if (readU32LE(bytes, 0) !== MAGIC_S3D1) throw new Error('S3D1 invalid magic header.');
  const version = readU16LE(bytes, 4);
  if (version !== 1) throw new Error(`S3D1 unsupported version ${version}.`);
  const nodeCount = readU16LE(bytes, 6);
  if (nodeCount > MAX_S3D1_NODES) throw new RangeError(`S3D1 node cap exceeded (${nodeCount}).`);
  const expectedSize = 24 + nodeCount * 28;
  if (bytes.length !== expectedSize) {
    throw new RangeError(`S3D1 length mismatch (expected ${expectedSize}, got ${bytes.length}).`);
  }
  const crc = readU32LE(bytes, 20);
  if (crc32Bytes(bytes, 24, bytes.length - 24) !== crc) {
    throw new Error('S3D1 scene CRC-32 mismatch.');
  }

  const seed = readU32LE(bytes, 8);
  const biome = S3D1_BIOMES[bytes[12]] ?? 'meadow';
  const dimension = S3D1_DIMS[bytes[13]] ?? '3d';
  const timeOfDay = readF32LE(bytes, 16);

  const nodes: S3D1SceneSnapshot['nodes'] = [];
  let ptr = 24;
  for (let i = 0; i < nodeCount; i++) {
    const id = readU32LE(bytes, ptr);
    const kindIdx = readU16LE(bytes, ptr + 4);
    const kind = S3D1_PREFAB_ORDER[kindIdx] ?? 'rock';
    const x = readF32LE(bytes, ptr + 8);
    const y = readF32LE(bytes, ptr + 12);
    const z = readF32LE(bytes, ptr + 16);
    const rotY = readF32LE(bytes, ptr + 20);
    const scale = readF32LE(bytes, ptr + 24);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error('S3D1 corrupt non-finite transform.');
    }
    nodes.push({ id, kind, x, y, z, rotY, scale });
    ptr += 28;
  }

  return { seed, biome, dimension, timeOfDay, nodes };
}
