import {
  crc32Bytes,
  readF32LE,
  readU16LE,
  readU32LE,
  writeF32LE,
  writeU16LE,
  writeU32LE,
} from './binaryFoundation';
import type { ArtStyleId, PerspectiveConnectorId, PhysicsMode, RenderMode } from './types';

export interface GameProjectContractSpec {
  version: 1;
  seed: number;
  title: string;
  genreId: string;
  styleId: ArtStyleId;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  activeLevel: 1 | 2 | 3;
  speedMul: number;
  gravityMul: number;
  connectorId?: PerspectiveConnectorId;
}

export interface PackedMesh3DRecord {
  version: 1;
  vertices: Float32Array; // xyz packed
  indices: Uint16Array; // triangle vertex indices
}

export interface PackedScene3DRecord {
  version: 1;
  timeOfDay: number;
  gravity: number;
  fogDensity: number;
  nodeCount: number;
  positions: Float32Array; // xyz per node
  radii: Float32Array; // radius per node
}

const MAGIC_MGB3 = [0x4d, 0x47, 0x42, 0x33] as const; // 'MGB3'
const MAGIC_MSH1 = [0x4d, 0x53, 0x48, 0x31] as const; // 'MSH1'
const MAGIC_S3D1 = [0x53, 0x33, 0x44, 0x31] as const; // 'S3D1'

function hasMagic(bytes: Uint8Array, magic: readonly [number, number, number, number]): boolean {
  return (
    bytes.length >= 16 &&
    bytes[0] === magic[0] &&
    bytes[1] === magic[1] &&
    bytes[2] === magic[2] &&
    bytes[3] === magic[3]
  );
}

/**
 * Encodes a portable MGB3 game project binary packet:
 * [0..3] Magic 'MGB3'
 * [4..5] Version u16
 * [6..7] Flags/Level u16
 * [8..11] Payload byte length u32
 * [12..15] IEEE CRC-32 of payload u32
 * [16..] UTF-8 canonical JSON payload
 */
export function encodeMgb3Contract(spec: GameProjectContractSpec): Uint8Array {
  const sanitized: GameProjectContractSpec = {
    version: 1,
    seed: spec.seed >>> 0,
    title: String(spec.title || 'Mungil Game').slice(0, 80),
    genreId: String(spec.genreId || 'platformer').slice(0, 32),
    styleId: spec.styleId,
    renderMode: spec.renderMode,
    physicsMode: spec.physicsMode,
    activeLevel: spec.activeLevel === 2 || spec.activeLevel === 3 ? spec.activeLevel : 1,
    speedMul: Math.max(0.4, Math.min(2.2, Number.isFinite(spec.speedMul) ? spec.speedMul : 1)),
    gravityMul: Math.max(0.3, Math.min(2.2, Number.isFinite(spec.gravityMul) ? spec.gravityMul : 1)),
    ...(spec.connectorId ? { connectorId: spec.connectorId } : {}),
  };
  const payload = new TextEncoder().encode(JSON.stringify(sanitized));
  const crc = crc32Bytes(payload, 0, payload.length);
  const out = new Uint8Array(16 + payload.length);
  out.set(MAGIC_MGB3, 0);
  writeU16LE(out, 4, 1);
  writeU16LE(out, 6, sanitized.activeLevel);
  writeU32LE(out, 8, payload.length);
  writeU32LE(out, 12, crc);
  out.set(payload, 16);
  return out;
}

export function decodeMgb3Contract(bytes: Uint8Array): GameProjectContractSpec {
  if (!hasMagic(bytes, MAGIC_MGB3)) {
    throw new Error('MGB3: invalid magic header');
  }
  const version = readU16LE(bytes, 4);
  if (version !== 1) throw new Error(`MGB3: unsupported version ${version}`);
  const payloadLen = readU32LE(bytes, 8);
  const expectedCrc = readU32LE(bytes, 12);
  if (payloadLen === 0 || 16 + payloadLen > bytes.length) {
    throw new Error('MGB3: payload length out of bounds');
  }
  const actualCrc = crc32Bytes(bytes, 16, payloadLen);
  if (actualCrc !== expectedCrc) {
    throw new Error('MGB3: CRC-32 checksum mismatch');
  }
  const jsonText = new TextDecoder().decode(bytes.subarray(16, 16 + payloadLen));
  const parsed = JSON.parse(jsonText) as GameProjectContractSpec;
  if (!parsed || typeof parsed !== 'object' || typeof parsed.title !== 'string') {
    throw new Error('MGB3: malformed contract payload');
  }
  return parsed;
}

/**
 * Encodes little-endian MSH1 binary 3D mesh buffer with CRC-32 guard.
 * Header (20B): 'MSH1', version u16, flags u16, vertexCount u16, triCount u16, payloadBytes u32, crc32 u32
 */
export function encodeMsh1Mesh(vertices: Float32Array, indices: Uint16Array): Uint8Array {
  const vertexCount = Math.floor(vertices.length / 3);
  const triCount = Math.floor(indices.length / 3);
  if (vertexCount <= 0 || vertexCount > 65535 || triCount <= 0 || triCount > 65535) {
    throw new Error('MSH1: invalid vertex or triangle count');
  }
  for (let i = 0; i < triCount * 3; i++) {
    if (indices[i] >= vertexCount) {
      throw new Error(`MSH1: index ${indices[i]} exceeds vertexCount ${vertexCount}`);
    }
  }
  const payloadBytes = vertexCount * 12 + triCount * 6;
  const out = new Uint8Array(20 + payloadBytes);
  out.set(MAGIC_MSH1, 0);
  writeU16LE(out, 4, 1);
  writeU16LE(out, 6, 0);
  writeU16LE(out, 8, vertexCount);
  writeU16LE(out, 10, triCount);
  writeU32LE(out, 12, payloadBytes);

  let off = 20;
  for (let i = 0; i < vertexCount * 3; i++) {
    writeF32LE(out, off, vertices[i]);
    off += 4;
  }
  for (let i = 0; i < triCount * 3; i++) {
    writeU16LE(out, off, indices[i]);
    off += 2;
  }
  const crc = crc32Bytes(out, 20, payloadBytes);
  writeU32LE(out, 16, crc);
  return out;
}

export function decodeMsh1Mesh(bytes: Uint8Array): PackedMesh3DRecord {
  if (bytes.length < 20 || !hasMagic(bytes, MAGIC_MSH1)) {
    throw new Error('MSH1: invalid magic header');
  }
  const version = readU16LE(bytes, 4);
  if (version !== 1) throw new Error(`MSH1: unsupported version ${version}`);
  const vertexCount = readU16LE(bytes, 8);
  const triCount = readU16LE(bytes, 10);
  const payloadBytes = readU32LE(bytes, 12);
  const expectedCrc = readU32LE(bytes, 16);
  const expectedSize = vertexCount * 12 + triCount * 6;
  if (payloadBytes !== expectedSize || 20 + payloadBytes > bytes.length) {
    throw new Error('MSH1: truncated or corrupt mesh payload');
  }
  if (crc32Bytes(bytes, 20, payloadBytes) !== expectedCrc) {
    throw new Error('MSH1: CRC-32 checksum mismatch');
  }
  const vertices = new Float32Array(vertexCount * 3);
  const indices = new Uint16Array(triCount * 3);
  let off = 20;
  for (let i = 0; i < vertices.length; i++) {
    vertices[i] = readF32LE(bytes, off);
    off += 4;
  }
  for (let i = 0; i < indices.length; i++) {
    const idx = readU16LE(bytes, off);
    if (idx >= vertexCount) throw new Error('MSH1: index out of range');
    indices[i] = idx;
    off += 2;
  }
  return { version: 1, vertices, indices };
}

/**
 * Encodes little-endian S3D1 3D scene snapshot with CRC-32 verification.
 * Header (24B): 'S3D1', version u16, nodeCount u16, timeOfDay f32, gravity f32, fogDensity f32, crc32 u32
 */
export function encodeS3d1Scene(scene: Omit<PackedScene3DRecord, 'version'>): Uint8Array {
  const nodeCount = Math.max(0, Math.min(2048, scene.nodeCount | 0));
  if (scene.positions.length < nodeCount * 3 || scene.radii.length < nodeCount) {
    throw new Error('S3D1: position/radius buffer too small for nodeCount');
  }
  const payloadBytes = nodeCount * 16;
  const out = new Uint8Array(24 + payloadBytes);
  out.set(MAGIC_S3D1, 0);
  writeU16LE(out, 4, 1);
  writeU16LE(out, 6, nodeCount);
  writeF32LE(out, 8, scene.timeOfDay);
  writeF32LE(out, 12, scene.gravity);
  writeF32LE(out, 16, scene.fogDensity);

  let off = 24;
  for (let i = 0; i < nodeCount; i++) {
    writeF32LE(out, off, scene.positions[i * 3]);
    writeF32LE(out, off + 4, scene.positions[i * 3 + 1]);
    writeF32LE(out, off + 8, scene.positions[i * 3 + 2]);
    writeF32LE(out, off + 12, scene.radii[i]);
    off += 16;
  }
  const crc = crc32Bytes(out, 24, payloadBytes);
  writeU32LE(out, 20, crc);
  return out;
}

export function decodeS3d1Scene(bytes: Uint8Array): PackedScene3DRecord {
  if (bytes.length < 24 || !hasMagic(bytes, MAGIC_S3D1)) {
    throw new Error('S3D1: invalid magic header');
  }
  const version = readU16LE(bytes, 4);
  if (version !== 1) throw new Error(`S3D1: unsupported version ${version}`);
  const nodeCount = readU16LE(bytes, 6);
  const payloadBytes = nodeCount * 16;
  if (24 + payloadBytes > bytes.length) {
    throw new Error('S3D1: truncated payload');
  }
  const expectedCrc = readU32LE(bytes, 20);
  if (crc32Bytes(bytes, 24, payloadBytes) !== expectedCrc) {
    throw new Error('S3D1: CRC-32 checksum mismatch');
  }
  const timeOfDay = readF32LE(bytes, 8);
  const gravity = readF32LE(bytes, 12);
  const fogDensity = readF32LE(bytes, 16);
  const positions = new Float32Array(nodeCount * 3);
  const radii = new Float32Array(nodeCount);
  let off = 24;
  for (let i = 0; i < nodeCount; i++) {
    positions[i * 3] = readF32LE(bytes, off);
    positions[i * 3 + 1] = readF32LE(bytes, off + 4);
    positions[i * 3 + 2] = readF32LE(bytes, off + 8);
    radii[i] = readF32LE(bytes, off + 12);
    off += 16;
  }
  return { version: 1, timeOfDay, gravity, fogDensity, nodeCount, positions, radii };
}
