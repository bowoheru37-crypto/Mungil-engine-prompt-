import type {
  ArtStyleId,
  AudiovisualAssetItem,
  BehaviorStyleId,
  GameSpecV2,
  GeneratorModelId,
  HairStyleId,
  MovementStyleId,
  PerspectiveConnectorId,
  PromptGenerationTraits,
  QuarantineValidationResult,
  SkillStyleId,
  WeatherKind,
} from './types';

// ============================================================================
// 0. CANONICAL CHECKSUMS (FNV-1a & IEEE CRC-32) + ZERO-GC PRNG + LE PRIMITIVES
// ============================================================================

const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const F32_SCRATCH_VIEW = new DataView(new ArrayBuffer(4));

export function fnv1a32(input: string): number {
  let h = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

export function fnv1a32Hex(input: string): string {
  return fnv1a32(input).toString(16).padStart(8, '0');
}

export function fnv1aBytes(bytes: Uint8Array, off = 0, len = bytes.length - off): number {
  if (off < 0 || len < 0 || off + len > bytes.length) return 0;
  let h = FNV_OFFSET_BASIS;
  const end = off + len;
  for (let i = off; i < end; i++) {
    h ^= bytes[i];
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

/** Standard IEEE 802.3 CRC-32 over raw byte slices (zero heap allocation). */
export function crc32Bytes(bytes: Uint8Array, off = 0, len = bytes.length - off): number {
  if (off < 0 || len < 0 || off + len > bytes.length) return 0;
  let crc = 0xffffffff;
  const end = off + len;
  for (let i = off; i < end; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function crc32Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return crc32Bytes(bytes, 0, bytes.length).toString(16).padStart(8, '0');
}

/** Unified deterministic xorshift32 PRNG across bytecode, pipeline, and generators. */
export function createXorshift32(
  seed: number,
  opts?: { defaultSeed?: number; inclusiveMax?: boolean }
): () => number {
  const fallback = opts?.defaultSeed ?? 123456789;
  const divisor = opts?.inclusiveMax ? 0xffffffff : 4294967296;
  let state = (seed | 0) || fallback;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / divisor;
  };
}

function assertBinaryRange(bytes: Uint8Array, offset: number, size: number, operation: string): void {
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(size) || size < 0 || offset > bytes.length - size) {
    throw new RangeError(`${operation}: byte range [${offset}, ${offset + size}) exceeds buffer length ${bytes.length}.`);
  }
}

export function readU16LE(b: Uint8Array, o: number): number {
  assertBinaryRange(b, o, 2, 'readU16LE');
  return (b[o] & 0xff) | ((b[o + 1] & 0xff) << 8);
}

export function readI32LE(b: Uint8Array, o: number): number {
  assertBinaryRange(b, o, 4, 'readI32LE');
  return (b[o] & 0xff) | ((b[o + 1] & 0xff) << 8) | ((b[o + 2] & 0xff) << 16) | ((b[o + 3] & 0xff) << 24);
}

export function readU32LE(b: Uint8Array, o: number): number {
  return readI32LE(b, o) >>> 0;
}

export function writeU16LE(b: Uint8Array, o: number, v: number): void {
  assertBinaryRange(b, o, 2, 'writeU16LE');
  b[o] = v & 0xff;
  b[o + 1] = (v >>> 8) & 0xff;
}

export function writeI32LE(b: Uint8Array, o: number, v: number): void {
  assertBinaryRange(b, o, 4, 'writeI32LE');
  b[o] = v & 0xff;
  b[o + 1] = (v >>> 8) & 0xff;
  b[o + 2] = (v >>> 16) & 0xff;
  b[o + 3] = (v >>> 24) & 0xff;
}

export function writeU32LE(b: Uint8Array, o: number, v: number): void {
  writeI32LE(b, o, v >>> 0);
}

export function readF32LE(b: Uint8Array, o: number): number {
  F32_SCRATCH_VIEW.setUint32(0, readU32LE(b, o), true);
  return F32_SCRATCH_VIEW.getFloat32(0, true);
}

export function writeF32LE(b: Uint8Array, o: number, v: number): void {
  assertBinaryRange(b, o, 4, 'writeF32LE');
  F32_SCRATCH_VIEW.setFloat32(0, v, true);
  writeU32LE(b, o, F32_SCRATCH_VIEW.getUint32(0, true));
}

// ============================================================================
// 1. STAGE 1 BINARY RLE CODEC (Pairs of [run 1..255, byte], zero-alloc decode/encode)
// ============================================================================

/**
 * Encodes RLE byte stream directly into caller-owned `dst` without heap allocations.
 * Returns written byte count, or -1 if `dst` lacks capacity.
 */
export function rleEncodeInto(
  src: Uint8Array,
  length: number,
  dst: Uint8Array,
  dOff = 0
): number {
  const n = Math.max(0, Math.min(src.length, length));
  if (dOff < 0 || dOff > dst.length) return -1;
  let outIdx = dOff;
  let i = 0;
  while (i < n) {
    if (outIdx + 2 > dst.length) return -1;
    let j = i + 1;
    const v = src[i];
    while (j < n && src[j] === v && j - i < 255) {
      j++;
    }
    dst[outIdx++] = j - i;
    dst[outIdx++] = v;
    i = j;
  }
  return outIdx - dOff;
}

export function rleEncode(src: Uint8Array, length = src.length): Uint8Array {
  const n = Math.max(0, Math.min(src.length, length));
  if (n === 0) return new Uint8Array(0);
  const scratch = new Uint8Array(n * 2);
  const written = rleEncodeInto(src, n, scratch, 0);
  return written > 0 ? scratch.slice(0, written) : new Uint8Array(0);
}

/**
 * Decodes RLE byte stream directly into caller-owned `dst` without heap allocations.
 * Returns number of decoded bytes, or -1 if malformed (zero run, odd length, overflow).
 */
export function rleDecodeInto(
  src: Uint8Array,
  off: number,
  len: number,
  dst: Uint8Array,
  dOff = 0,
  dMax = dst.length - dOff
): number {
  if (off < 0 || len < 0 || off + len > src.length || dOff < 0 || dOff + dMax > dst.length) {
    return -1;
  }
  const end = off + len;
  const limit = dOff + dMax;
  let d = dOff;
  let p = off;
  while (p + 1 < end) {
    const run = src[p++];
    const val = src[p++];
    if (run === 0 || d + run > limit) return -1;
    dst.fill(val, d, d + run);
    d += run;
  }
  if (p !== end) return -1;
  return d - dOff;
}

// ============================================================================
// 2. STAGE 1 LITTLE-ENDIAN PAK1 BINARY ARCHIVE (Sorted TOC + Binary Search)
// ============================================================================

const PAK_HEADER_SIZE = 16;
const PAK_ENTRY_SIZE = 12;
const PAK_MAX_ENTRIES = 8192;

export interface PakEntryInput {
  id: number;
  data: Uint8Array;
}

export function encodePakArchive(entries: PakEntryInput[]): Uint8Array {
  if (entries.length > PAK_MAX_ENTRIES) {
    throw new Error(`pak: terlalu banyak entri (${entries.length} > ${PAK_MAX_ENTRIES})`);
  }
  const sorted = [...entries].sort((a, b) => (a.id | 0) - (b.id | 0));
  for (let i = 1; i < sorted.length; i++) {
    if ((sorted[i].id | 0) <= (sorted[i - 1].id | 0)) {
      throw new Error(`pak: duplicate entry id ${sorted[i].id}`);
    }
  }
  const count = sorted.length;
  const tableEnd = PAK_HEADER_SIZE + count * PAK_ENTRY_SIZE;
  let totalSize = tableEnd;
  for (const e of sorted) totalSize += e.data.length;

  const out = new Uint8Array(totalSize);
  // Magic: 'PAK1'
  out[0] = 0x50;
  out[1] = 0x41;
  out[2] = 0x4b;
  out[3] = 0x31;
  writeU16LE(out, 4, 1);
  writeU16LE(out, 6, count);
  writeU32LE(out, 8, tableEnd);
  writeU32LE(out, 12, totalSize);

  let dataOffset = tableEnd;
  for (let i = 0; i < count; i++) {
    const entry = sorted[i];
    const tocOff = PAK_HEADER_SIZE + i * PAK_ENTRY_SIZE;
    writeI32LE(out, tocOff, entry.id | 0);
    writeU32LE(out, tocOff + 4, dataOffset);
    writeU32LE(out, tocOff + 8, entry.data.length);
    out.set(entry.data, dataOffset);
    dataOffset += entry.data.length;
  }
  return out;
}

export class BinaryPakArchive {
  readonly data: Uint8Array;
  readonly count: number;
  readonly dataStart: number;
  readonly totalSize: number;

  constructor(bytes: Uint8Array) {
    if (!bytes || bytes.length < PAK_HEADER_SIZE) {
      throw new Error('pak: terlalu pendek');
    }
    if (bytes[0] !== 0x50 || bytes[1] !== 0x41 || bytes[2] !== 0x4b || bytes[3] !== 0x31) {
      throw new Error('pak: header magic bukan PAK1');
    }
    const version = readU16LE(bytes, 4);
    if (version !== 1) {
      throw new Error(`pak: versi ${version} tidak didukung`);
    }
    const count = readU16LE(bytes, 6);
    if (count > PAK_MAX_ENTRIES) {
      throw new Error(`pak: count ${count} melebihi batas`);
    }
    const dataStart = readU32LE(bytes, 8);
    const totalSize = readU32LE(bytes, 12);
    const tableEnd = PAK_HEADER_SIZE + count * PAK_ENTRY_SIZE;
    if (tableEnd > bytes.length || dataStart < tableEnd || totalSize > bytes.length) {
      throw new Error('pak: tabel TOC melebihi batas buffer');
    }
    let prevId = -0x80000000;
    for (let i = 0; i < count; i++) {
      const p = PAK_HEADER_SIZE + i * PAK_ENTRY_SIZE;
      const id = readI32LE(bytes, p);
      const off = readU32LE(bytes, p + 4);
      const len = readU32LE(bytes, p + 8);
      if (i > 0 && id <= prevId) {
        throw new Error('pak: id TOC tidak terurut');
      }
      if (off < tableEnd || off > bytes.length || len > bytes.length - off) {
        throw new Error('pak: entri di luar batas');
      }
      prevId = id;
    }
    this.data = bytes;
    this.count = count;
    this.dataStart = dataStart;
    this.totalSize = totalSize;
  }

  /** O(log n) binary search on sorted TOC ids */
  indexOf(id: number): number {
    const target = id | 0;
    let lo = 0;
    let hi = this.count - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const v = readI32LE(this.data, PAK_HEADER_SIZE + mid * PAK_ENTRY_SIZE);
      if (v < target) lo = mid + 1;
      else if (v > target) hi = mid - 1;
      else return mid;
    }
    return -1;
  }

  idAt(index: number): number {
    return readI32LE(this.data, PAK_HEADER_SIZE + index * PAK_ENTRY_SIZE);
  }

  offsetAt(index: number): number {
    return readU32LE(this.data, PAK_HEADER_SIZE + index * PAK_ENTRY_SIZE + 4);
  }

  lengthAt(index: number): number {
    return readU32LE(this.data, PAK_HEADER_SIZE + index * PAK_ENTRY_SIZE + 8);
  }

  sliceEntry(id: number): Uint8Array | null {
    const idx = this.indexOf(id);
    if (idx < 0) return null;
    const off = this.offsetAt(idx);
    const len = this.lengthAt(idx);
    return this.data.subarray(off, off + len);
  }

  crc32Of(id: number): number | null {
    const idx = this.indexOf(id);
    if (idx < 0) return null;
    return crc32Bytes(this.data, this.offsetAt(idx), this.lengthAt(idx));
  }

  decodeUtf8Entry(id: number): string | null {
    const slice = this.sliceEntry(id);
    return slice ? new TextDecoder().decode(slice) : null;
  }
}

// ============================================================================
// 3. STAGE 1 INDEXED IMAGE BINARY CONTAINER (<=64 RGBA palette + optional RLE)
// ============================================================================

export function encodeIndexedImage(
  w: number,
  h: number,
  palRGBA: Uint8Array,
  indices: Uint8Array,
  useRle = true
): Uint8Array {
  const palCount = Math.floor(palRGBA.length / 4);
  if (w <= 0 || h <= 0 || w > 1024 || h > 1024 || palCount < 1 || palCount > 64) {
    throw new Error('indexed-image: invalid dimensions (1..1024) or palette count (1..64)');
  }
  const pixelCount = w * h;
  if (indices.length < pixelCount) {
    throw new Error('indexed-image: pixel buffer smaller than w*h');
  }
  const pixelPayload = useRle ? rleEncode(indices, pixelCount) : indices.subarray(0, pixelCount);
  const out = new Uint8Array(6 + palCount * 4 + pixelPayload.length);
  writeU16LE(out, 0, w);
  writeU16LE(out, 2, h);
  out[4] = palCount & 0xff;
  out[5] = useRle ? 1 : 0;
  out.set(palRGBA.subarray(0, palCount * 4), 6);
  out.set(pixelPayload, 6 + palCount * 4);
  return out;
}

export class BinaryIndexedImage {
  w = 0;
  h = 0;
  palCount = 0;
  readonly idx: Uint8Array;
  readonly pal = new Uint8Array(64 * 4);

  constructor(maxPixels = 64 * 64) {
    this.idx = new Uint8Array(maxPixels);
  }

  decode(d: Uint8Array, off = 0, len = d.length - off): boolean {
    if (len < 6 || off < 0 || off > d.length - len) return false;
    const iw = readU16LE(d, off);
    const ih = readU16LE(d, off + 2);
    const pc = d[off + 4] & 0xff;
    const fl = d[off + 5] & 0xff;
    if (iw <= 0 || ih <= 0 || iw > 1024 || ih > 1024 || pc < 1 || pc > 64) return false;
    const n = iw * ih;
    if (n > this.idx.length) return false;
    const palBytes = pc * 4;
    let p = off + 6;
    const end = off + len;
    if (p + palBytes > end) return false;
    this.pal.set(d.subarray(p, p + palBytes), 0);
    p += palBytes;
    if ((fl & 1) !== 0) {
      if (rleDecodeInto(d, p, end - p, this.idx, 0, n) !== n) return false;
    } else {
      if (end - p < n) return false;
      this.idx.set(d.subarray(p, p + n), 0);
    }
    for (let i = 0; i < n; i++) {
      if ((this.idx[i] & 0xff) >= pc) return false;
    }
    this.w = iw;
    this.h = ih;
    this.palCount = pc;
    return true;
  }
}

export function hexPaletteToRgba(hexList: string[]): Uint8Array {
  const safe = hexList.slice(0, 64);
  const out = new Uint8Array(safe.length * 4);
  for (let i = 0; i < safe.length; i++) {
    const clean = safe[i].replace('#', '');
    if (clean.length === 6) {
      out[i * 4 + 0] = parseInt(clean.slice(0, 2), 16) || 0;
      out[i * 4 + 1] = parseInt(clean.slice(2, 4), 16) || 0;
      out[i * 4 + 2] = parseInt(clean.slice(4, 6), 16) || 0;
      out[i * 4 + 3] = i === 0 ? 0 : 255;
    } else {
      out[i * 4 + 0] = 255;
      out[i * 4 + 1] = 255;
      out[i * 4 + 2] = 255;
      out[i * 4 + 3] = i === 0 ? 0 : 255;
    }
  }
  return out;
}

// ============================================================================
// 4. FIXED-CAPACITY FRAME PACING PROBE (Float64Array ring buffer, >250ms guard)
// ============================================================================

export interface FramePacingSnapshot {
  targetFps: number;
  targetFrameMs: number;
  samples: number;
  averageFrameMs: number | null;
  fps: number | null;
  p95FrameMs: number | null;
  longFrames: number;
  longFrameThresholdMs: number;
  capacity: number;
}

export class FramePacingProbe {
  readonly capacity: number;
  readonly targetFps: number;
  readonly longFrameMs: number;
  readonly maxStepMs: number;
  private readonly samples: Float64Array;
  private next = 0;
  private count = 0;
  private sum = 0;
  private longCount = 0;
  private lastTimestampMs: number | null = null;

  constructor(opts?: { capacity?: number; targetFps?: number; longFrameMs?: number; maxStepMs?: number }) {
    this.capacity = Math.max(8, Math.min(2048, opts?.capacity ?? 120));
    this.targetFps = Math.max(15, opts?.targetFps ?? 30);
    this.longFrameMs = opts?.longFrameMs ?? (1000 / this.targetFps) * 1.35;
    this.maxStepMs = opts?.maxStepMs ?? 250;
    this.samples = new Float64Array(this.capacity);
  }

  pushTimestamp(nowMs: number): boolean {
    if (!Number.isFinite(nowMs)) return false;
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = nowMs;
      return false;
    }
    const dt = nowMs - this.lastTimestampMs;
    this.lastTimestampMs = nowMs;
    return this.push(dt);
  }

  push(dtMs: number): boolean {
    if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > this.maxStepMs) {
      return false;
    }
    if (this.count === this.capacity) {
      const evicted = this.samples[this.next];
      this.sum -= evicted;
      if (evicted > this.longFrameMs) this.longCount = Math.max(0, this.longCount - 1);
    } else {
      this.count++;
    }
    this.samples[this.next] = dtMs;
    this.sum += dtMs;
    if (dtMs > this.longFrameMs) this.longCount++;
    this.next = (this.next + 1) % this.capacity;
    return true;
  }

  reset(timestampMs?: number): void {
    this.samples.fill(0);
    this.next = 0;
    this.count = 0;
    this.sum = 0;
    this.longCount = 0;
    this.lastTimestampMs = Number.isFinite(Number(timestampMs)) ? Number(timestampMs) : null;
  }

  snapshot(): FramePacingSnapshot {
    if (this.count === 0) {
      return {
        targetFps: this.targetFps,
        targetFrameMs: 1000 / this.targetFps,
        samples: 0,
        averageFrameMs: null,
        fps: null,
        p95FrameMs: null,
        longFrames: 0,
        longFrameThresholdMs: this.longFrameMs,
        capacity: this.capacity,
      };
    }
    const avg = this.sum / this.count;
    const sorted = Array.from(this.samples.subarray(0, this.count)).sort((a, b) => a - b);
    const p95Idx = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
    return {
      targetFps: this.targetFps,
      targetFrameMs: 1000 / this.targetFps,
      samples: this.count,
      averageFrameMs: avg,
      fps: avg > 0 ? 1000 / avg : null,
      p95FrameMs: sorted[p95Idx],
      longFrames: this.longCount,
      longFrameThresholdMs: this.longFrameMs,
      capacity: this.capacity,
    };
  }
}

// ============================================================================
// 5. ZERO-ALLOC PROJECTION MATH ADAPTERS (Writes into caller `out` struct)
// ============================================================================

export interface Fake3DOut {
  x: number;
  y: number;
  scale: number;
  depth: number;
}

export interface IsometricOut {
  x: number;
  y: number;
  depthKey: number;
}

export interface WorldCoordOut {
  x: number;
  y: number;
  z: number;
}

export function projectFake3DVec(
  point: { x: number; y: number; z: number },
  camera: { cx?: number; cy?: number; cz?: number; centerX?: number; horizonY?: number; focalLength: number; nearClip?: number },
  out: Fake3DOut
): boolean {
  const depth = point.z - (camera.cz ?? 0);
  const near = Math.max(0.0001, camera.nearClip ?? 0.1);
  if (!Number.isFinite(depth) || depth <= near || camera.focalLength <= 0) return false;
  const scale = camera.focalLength / depth;
  out.x = (camera.centerX ?? 0) + (point.x - (camera.cx ?? 0)) * scale;
  out.y = (camera.horizonY ?? 0) - (point.y - (camera.cy ?? 0)) * scale;
  out.scale = scale;
  out.depth = depth;
  return Number.isFinite(out.x) && Number.isFinite(out.y);
}

export function projectIsometricVec(
  point: { x: number; y: number; z?: number },
  config: { originX?: number; originY?: number; halfWidth: number; halfHeight: number; heightScale?: number },
  out: IsometricOut
): boolean {
  if (config.halfWidth <= 0 || config.halfHeight <= 0) return false;
  const z = point.z ?? 0;
  const hs = config.heightScale ?? 1;
  out.x = (config.originX ?? 0) + (point.x - point.y) * config.halfWidth;
  out.y = (config.originY ?? 0) + (point.x + point.y) * config.halfHeight - z * hs;
  out.depthKey = point.x + point.y;
  return Number.isFinite(out.x) && Number.isFinite(out.y);
}

export function unprojectIsometricVec(
  screen: { x: number; y: number },
  config: { originX?: number; originY?: number; halfWidth: number; halfHeight: number; heightScale?: number },
  height: number,
  out: WorldCoordOut
): boolean {
  if (config.halfWidth <= 0 || config.halfHeight <= 0) return false;
  const hs = config.heightScale ?? 1;
  const diff = (screen.x - (config.originX ?? 0)) / config.halfWidth;
  const sum = (screen.y - (config.originY ?? 0) + height * hs) / config.halfHeight;
  out.x = (sum + diff) * 0.5;
  out.y = (sum - diff) * 0.5;
  out.z = height;
  return Number.isFinite(out.x) && Number.isFinite(out.y);
}

export function compareDepthStable(
  a: { depthKey?: number; id?: string | number },
  b: { depthKey?: number; id?: string | number }
): number {
  const aValid = Number.isFinite(a.depthKey);
  const bValid = Number.isFinite(b.depthKey);
  if (aValid && bValid && a.depthKey !== b.depthKey) {
    return (a.depthKey as number) - (b.depthKey as number);
  }
  if (aValid !== bValid) return aValid ? -1 : 1;
  const ia = a.id ?? '';
  const ib = b.id ?? '';
  if (typeof ia === 'number' && typeof ib === 'number') return ia - ib;
  const sa = String(ia);
  const sb = String(ib);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

// ============================================================================
// 6. SECURITY QUARANTINE VALIDATOR & AUTO-REPAIR (512KB / Depth<=5 / XSS Guard)
// ============================================================================

const MAX_QUARANTINE_BYTES = 512 * 1024;
const DEFAULT_QUARANTINE_MAX_DEPTH = 5;
const UNSAFE_SCRIPT_RE =
  /<script\b|<svg\b|<iframe\b|javascript:|vbscript:|data:\s*text\/html|eval\s*\(|new\s+Function\s*\(|on[a-z]{2,16}\s*=/gi;

function measureJsonDepthAndSanitize(
  val: unknown,
  depth: number,
  maxAllowedDepth: number,
  warnings: string[],
  errors: string[],
  seen: Set<unknown>
): { cleaned: unknown; maxDepth: number } {
  if (depth > maxAllowedDepth) {
    warnings.push(`Max nesting depth (${maxAllowedDepth}) truncated.`);
    return { cleaned: null, maxDepth: depth };
  }
  if (val === null || typeof val === 'boolean') return { cleaned: val, maxDepth: depth };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      warnings.push('Replaced non-finite number with 0.');
      return { cleaned: 0, maxDepth: depth };
    }
    return { cleaned: Math.max(-100000, Math.min(100000, val)), maxDepth: depth };
  }
  if (typeof val === 'string') {
    UNSAFE_SCRIPT_RE.lastIndex = 0;
    if (UNSAFE_SCRIPT_RE.test(val)) {
      UNSAFE_SCRIPT_RE.lastIndex = 0;
      errors.push('Blocked unsafe script / code injection token in string field.');
      return { cleaned: val.replace(UNSAFE_SCRIPT_RE, '[BLOCKED]'), maxDepth: depth };
    }
    return { cleaned: val.slice(0, 4096), maxDepth: depth };
  }
  if (typeof val !== 'object' || seen.has(val)) {
    return { cleaned: null, maxDepth: depth };
  }
  seen.add(val);
  let maxDepth = depth;
  if (Array.isArray(val)) {
    const arr: unknown[] = [];
    const cap = Math.min(val.length, 1024);
    if (val.length > 1024) warnings.push('Array truncated to 1024 elements.');
    for (let i = 0; i < cap; i++) {
      const sub = measureJsonDepthAndSanitize(val[i], depth + 1, maxAllowedDepth, warnings, errors, seen);
      arr.push(sub.cleaned);
      if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
    }
    seen.delete(val);
    return { cleaned: arr, maxDepth };
  }
  const obj: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'prototype' || k === 'constructor') {
      errors.push(`Blocked prototype pollution key "${k}".`);
      continue;
    }
    const sub = measureJsonDepthAndSanitize(v, depth + 1, maxAllowedDepth, warnings, errors, seen);
    obj[k] = sub.cleaned;
    if (sub.maxDepth > maxDepth) maxDepth = sub.maxDepth;
  }
  seen.delete(val);
  return { cleaned: obj, maxDepth };
}

export function validateProjectQuarantine(
  rawInput: string | Record<string, unknown>,
  opts?: { maxDepth?: number }
): QuarantineValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxAllowedDepth = Math.max(2, Math.min(12, opts?.maxDepth ?? DEFAULT_QUARANTINE_MAX_DEPTH));
  const rawString = typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput);
  const byteSize = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(rawString).length : rawString.length;

  if (byteSize > MAX_QUARANTINE_BYTES) {
    return {
      valid: false,
      sanitized: false,
      errors: [`Payload exceeds 512KB limit (${byteSize} bytes).`],
      warnings,
      byteSize,
      maxDepth: 0,
      repairedJson: '{}',
    };
  }

  let parsed: unknown;
  try {
    parsed = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
  } catch {
    return {
      valid: false,
      sanitized: false,
      errors: ['Malformed JSON syntax.'],
      warnings,
      byteSize,
      maxDepth: 0,
      repairedJson: '{}',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      sanitized: false,
      errors: ['Root project document must be a plain JSON object.'],
      warnings,
      byteSize,
      maxDepth: 0,
      repairedJson: '{}',
    };
  }

  const sanitizedTree = measureJsonDepthAndSanitize(parsed, 0, maxAllowedDepth, warnings, errors, new Set());
  const cleanedObj = sanitizedTree.cleaned as Record<string, unknown>;
  if (typeof cleanedObj.speedMul === 'number') {
    cleanedObj.speedMul = Math.max(0.4, Math.min(2.2, cleanedObj.speedMul));
  }
  if (typeof cleanedObj.gravityMul === 'number') {
    cleanedObj.gravityMul = Math.max(0.3, Math.min(2.2, cleanedObj.gravityMul));
  }
  if (typeof cleanedObj.activeLevel === 'number') {
    cleanedObj.activeLevel = Math.max(1, Math.min(3, Math.round(cleanedObj.activeLevel)));
  }

  return {
    valid: errors.length === 0,
    sanitized: errors.length > 0 || warnings.length > 0,
    errors,
    warnings,
    byteSize,
    maxDepth: sanitizedTree.maxDepth,
    repairedJson: JSON.stringify(cleanedObj, null, 2),
  };
}

export function autoRepairProjectQuarantine(
  obj: Record<string, unknown>,
  opts?: { maxDepth?: number }
): Record<string, unknown> {
  const res = validateProjectQuarantine(obj, opts);
  try {
    return JSON.parse(res.repairedJson) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function safeAssetPath(path: string): boolean {
  if (!path || path.length > 240 || path.startsWith('/') || path.includes('\\') || /[\u0000-\u001f\u007f]/.test(path)) {
    return false;
  }
  const parts = path.split('/');
  return parts.every((p) => p.length > 0 && p !== '.' && p !== '..') && !/^[a-z][a-z0-9+.-]*:/i.test(path);
}

// ============================================================================
// 6B. SHAREABLE ASSET METADATA EXPORT SCHEMA (`mungil.asset.metadata.v1`)
// ============================================================================

export interface AssetMetadataExportV1 {
  schema: 'mungil.asset.metadata.v1';
  engine: 'Mungil Engine V7';
  exportedAt: string;
  crc32: string;
  fnv1a: string;
  asset: Record<string, unknown>;
}

export interface LibraryMetadataBundleV1 {
  schema: 'mungil.library.metadata.v1';
  engine: 'Mungil Engine V7';
  exportedAt: string;
  gameTitle: string;
  prompt: string;
  count: number;
  crc32: string;
  fnv1a: string;
  assets: Array<Record<string, unknown>>;
}

function sanitizeAssetForExport(item: AudiovisualAssetItem): Record<string, unknown> {
  return autoRepairProjectQuarantine(
    {
      id: item.id,
      mediaKind: item.mediaKind,
      subKind: item.subKind,
      title: item.title,
      prompt: item.prompt,
      seed: item.seed,
      createdAt: item.createdAt,
      traits: item.traits,
      payload: item.payload,
    },
    { maxDepth: 8 }
  );
}

export function buildAssetMetadataPayload(item: AudiovisualAssetItem): AssetMetadataExportV1 {
  const sanitizedAsset = sanitizeAssetForExport(item);
  const canonicalAssetJson = JSON.stringify(sanitizedAsset);
  return {
    schema: 'mungil.asset.metadata.v1',
    engine: 'Mungil Engine V7',
    exportedAt: new Date().toISOString(),
    crc32: crc32Hex(canonicalAssetJson),
    fnv1a: fnv1a32Hex(canonicalAssetJson),
    asset: sanitizedAsset,
  };
}

export function buildLibraryMetadataBundle(
  items: AudiovisualAssetItem[],
  opts?: { gameTitle?: string; prompt?: string }
): LibraryMetadataBundleV1 {
  const sanitizedAssets = items.slice(0, 64).map(sanitizeAssetForExport);
  const canonicalAssetsJson = JSON.stringify(sanitizedAssets);
  const cleanMeta = autoRepairProjectQuarantine({
    gameTitle: opts?.gameTitle || 'Mungil Game Project',
    prompt: opts?.prompt || '',
  });
  return {
    schema: 'mungil.library.metadata.v1',
    engine: 'Mungil Engine V7',
    exportedAt: new Date().toISOString(),
    gameTitle: String(cleanMeta.gameTitle || 'Mungil Game Project'),
    prompt: String(cleanMeta.prompt || ''),
    count: sanitizedAssets.length,
    crc32: crc32Hex(canonicalAssetsJson),
    fnv1a: fnv1a32Hex(canonicalAssetsJson),
    assets: sanitizedAssets,
  };
}

export function parseAndVerifyAssetMetadata(rawJson: string): {
  valid: boolean;
  kind: 'single' | 'bundle' | 'unknown';
  checksumValid: boolean;
  error?: string;
} {
  try {
    const q = validateProjectQuarantine(rawJson, { maxDepth: 9 });
    if (!q.valid) {
      return { valid: false, kind: 'unknown', checksumValid: false, error: q.errors.join('; ') };
    }
    const parsed = JSON.parse(q.repairedJson) as Record<string, unknown>;
    if (parsed.schema === 'mungil.asset.metadata.v1' && parsed.asset && typeof parsed.asset === 'object') {
      const canonical = JSON.stringify(parsed.asset);
      const checksumValid = parsed.crc32 === crc32Hex(canonical) && parsed.fnv1a === fnv1a32Hex(canonical);
      return { valid: true, kind: 'single', checksumValid };
    }
    if (parsed.schema === 'mungil.library.metadata.v1' && Array.isArray(parsed.assets)) {
      const canonical = JSON.stringify(parsed.assets);
      const checksumValid = parsed.crc32 === crc32Hex(canonical) && parsed.fnv1a === fnv1a32Hex(canonical);
      return { valid: true, kind: 'bundle', checksumValid };
    }
    return { valid: false, kind: 'unknown', checksumValid: false, error: 'Unsupported metadata schema' };
  } catch {
    return { valid: false, kind: 'unknown', checksumValid: false, error: 'Invalid JSON' };
  }
}

// ============================================================================
// 7. PROMPT-TO-GAME INTENT PARSER V2 (Extracts full traits & sacred rules)
// ============================================================================

export function parseGamePromptIntentV2(
  prompt: string,
  overrides?: Partial<PromptGenerationTraits>
): GameSpecV2 {
  const clean = prompt.trim() || 'Heroic Dawn Guardian platformer adventure';
  const low = clean.toLowerCase();
  const seed = fnv1a32(clean);

  let artStyleId: ArtStyleId = overrides?.artStyleId ?? 'anime';
  if (!overrides?.artStyleId) {
    if (/pixel|8[- ]?bit|16[- ]?bit|retro/.test(low)) artStyleId = 'pixel';
    else if (/cyber|neon|synth|sci[- ]?fi|futur/.test(low)) artStyleId = 'cyberpunk';
    else if (/dark|shadow|obsidian|horror|cursed|citadel/.test(low)) artStyleId = 'dark';
    else if (/watercolor|cat air|painted|sakura/.test(low)) artStyleId = 'watercolor';
    else if (/clay|toy|plastisin/.test(low)) artStyleId = 'clay';
    else if (/iso|isometr/.test(low)) artStyleId = 'isometric';
    else if (/vector|flat|minimal/.test(low)) artStyleId = 'vector';
  }

  let cameraPerspective: PerspectiveConnectorId = overrides?.cameraPerspective ?? '2_5d_parallax';
  if (!overrides?.cameraPerspective) {
    if (/fps|first[- ]?person|raycast|corridor/.test(low)) cameraPerspective = 'fake_3d_raycast';
    else if (/iso|isometr|taktik|diamond/.test(low)) cameraPerspective = 'isometric';
    else if (/top[- ]?down|overhead|dungeon|roguelike/.test(low)) cameraPerspective = 'top_down';
    else if (/3d|low[- ]?poly|zstack|voxel/.test(low)) cameraPerspective = 'pseudo_3d_zstack';
    else if (/race|kart|chase|mode[- ]?7/.test(low)) cameraPerspective = 'third_person';
    else if (/side|2d/.test(low)) cameraPerspective = '2d_side_h';
  }

  let modelId: GeneratorModelId = overrides?.modelId ?? 'mungil-zero-gc';
  if (!overrides?.modelId) {
    if (/pixel|retro|8[- ]?bit|16[- ]?bit/.test(low)) modelId = 'pixel-forge-v7';
    else if (/3d|low[- ]?poly|tripo|mesh|voxel/.test(low)) modelId = 'tripo-lowpoly';
    else if (/video|motion|cutscene|cinematic|anime/.test(low)) modelId = 'wan-motion-2d3d';
    else if (/music|beat|rhythm|synth|song/.test(low)) modelId = 'lyria-tracker-synth';
  }

  let hairStyle: HairStyleId = overrides?.hairStyle ?? 'spiky';
  if (!overrides?.hairStyle) {
    if (/twin[- ]?tail|pigtail|kuncir dua/.test(low)) hairStyle = 'twin_tails';
    else if (/ponytail|ekor kuda|kuncir/.test(low)) hairStyle = 'ponytail';
    else if (/hood|cloak|robe|mage|assassin/.test(low)) hairStyle = 'hooded_crown';
    else if (/bob|short/.test(low)) hairStyle = 'bob';
    else if (/afro|halo|curly/.test(low)) hairStyle = 'afro_halo';
    else if (/long|flowing|rambut panjang/.test(low)) hairStyle = 'long_flowing';
  }

  let movementStyle: MovementStyleId = overrides?.movementStyle ?? 'agile_dash';
  if (!overrides?.movementStyle) {
    if (/heavy|knight|tank|armor|golem/.test(low)) movementStyle = 'heavy_march';
    else if (/flip|acrobat|ninja|parkour|leap/.test(low)) movementStyle = 'acrobatic_flip';
    else if (/hover|glide|float|mage|wing/.test(low)) movementStyle = 'hover_glide';
    else if (/stealth|shadow|assassin|sneak|courier/.test(low)) movementStyle = 'stealth_step';
  }

  let skillStyle: SkillStyleId = overrides?.skillStyle ?? 'light_slash';
  if (!overrides?.skillStyle) {
    if (/orb|magic|spell|arcane|cast|mage/.test(low)) skillStyle = 'arcane_orb';
    else if (/kunai|shuriken|fan|rapid|bow|shoot|gun/.test(low)) skillStyle = 'rapid_kunai';
    else if (/meteor|slam|hammer|smash|crush/.test(low)) skillStyle = 'meteor_slam';
    else if (/sonic|wave|sound|music|pulse/.test(low)) skillStyle = 'sonic_wave';
  }

  let behaviorStyle: BehaviorStyleId = overrides?.behaviorStyle ?? 'balanced';
  if (!overrides?.behaviorStyle) {
    if (/aggress|rush|fury|swarm|berserk|intense/.test(low)) behaviorStyle = 'aggressive';
    else if (/parry|tactic|duel|counter|precision/.test(low)) behaviorStyle = 'tactical_parry';
    else if (/defen|guard|shield|protect/.test(low)) behaviorStyle = 'defensive_guardian';
    else if (/chaos|chaotic|bullet|hell|horde/.test(low)) behaviorStyle = 'chaotic_swarm';
  }

  // Resolve specific genres before broad terms. Camera and art-style words must not
  // silently override an explicit gameplay genre.
  let genreId = 'platformer';
  if (/open[- ]?world|sandbox|dunia terbuka|kotak pasir|free[- ]?roam/.test(low)) {
    if (/2\.?5d|iso|isometr|parallax/.test(low)) genreId = 'open_world_2_5d';
    else if (/\b2d\b|top[- ]?down|pixel/.test(low) && !/\b3d\b/.test(low)) genreId = 'open_world_2d';
    else genreId = 'open_world_3d';
  }
  else if (/bullet[- ]?hell|danmaku|bullet curtain|hujan peluru|neraka peluru/.test(low)) genreId = 'bullet_hell';
  else if (/visual novel|novel visual|branching stor(y|ies)|interactive fiction|dialogue choices|cerita interaktif|pilihan dialog/.test(low)) genreId = 'visual_novel';
  else if (/tower[- ]?defen[cs]e|turret defen[cs]e|defend the (base|lantern|village)|tower wave|pertahanan menara|menara pertahanan/.test(low)) genreId = 'tower_defense';
  else if (/metroidvania|ability[- ]?gated|backtracking adventure/.test(low)) genreId = 'metroidvania';
  else if (/roguelike|rogue-like|run-based dungeon|procedural dungeon/.test(low)) genreId = 'roguelike';
  else if (/survival|survive|night patrol|resource scarcity|bertahan hidup/.test(low)) genreId = 'survival';
  else if (/racing|race|kart|turbo|drift|driving|vehicle|highway|race track|balap(?:an)?|mobil balap|balap mobil|mengemudi/.test(low)) genreId = 'racing';
  else if (/rhythm|beatmap|music\s*game|karaoke|dance game|ritme|irama|permainan musik|game musik|ketukan/.test(low)) genreId = 'rhythm';
  else if (/fighter|fighting|brawl|duel|martial arts|combo fighter|pertarungan|berkelahi|tarung/.test(low)) genreId = 'fighter';
  else if (/puzzle|logic game|block maze|brain teaser|switch puzzle|teka[- ]?teki|logika|labirin/.test(low)) genreId = 'puzzle';
  else if (/idle|incremental|clicker|coin collector|afk game|klik otomatis|inkremental|klik idle/.test(low)) genreId = 'idle';
  else if (/space shooter|shooter|shooting game|blaster|penembak|tembak|senjata/.test(low)) genreId = 'shooter';
  else if (/ai arena|arena co[- ]?op|co[- ]?op arena|ai companion arena|autoplay arena|arena ai|arena bersama ai/.test(low)) genreId = 'ai_arena';
  else if (/action rpg|\brpg\b|role[- ]playing|quest|dungeon|permainan peran/.test(low)) genreId = 'rpg';

  const explicitPlatformer = /platformer|platform game|side[- ]?scroll|jump[- ]?and[- ]?run|permainan platform/.test(low);
  const inferredPlatformer = /jump|platform|side[- ]?scroll|melompat|lompatan|lompat/.test(low);
  const genreResolution: NonNullable<GameSpecV2['genreResolution']> =
    genreId !== 'platformer' || explicitPlatformer
      ? 'explicit'
      : inferredPlatformer
        ? 'inferred'
        : 'fallback';
  const genreWarnings = genreResolution === 'fallback'
    ? ['No supported genre was recognized. Platformer is only a fallback; clarify the intended genre before treating this blueprint as prompt-faithful.']
    : [];

  const mood: GameSpecV2['mood'] = /dark|cursed|obsidian|boss|horror/.test(low)
    ? 'tense'
    : /mystic|arcane|magic|moon|dream/.test(low)
      ? 'mystic'
      : /dash|cyber|turbo|rush|rapid/.test(low)
        ? 'kinetic'
        : /calm|meadow|watercolor|peace/.test(low)
          ? 'tranquil'
          : 'heroic';

  const weather: WeatherKind = /rain|badai|storm|cyber|neon/.test(low)
    ? 'Hujan'
    : /snow|ice|frost|obsidian|tower/.test(low)
      ? 'Salju'
      : 'Cerah';

  const bpm = mood === 'kinetic' ? 138 : mood === 'tense' ? 124 : mood === 'tranquil' ? 92 : 112;
  const words = clean.split(/\s+/).filter(Boolean);
  const title = words.slice(0, 4).join(' ');
  const heroName = words[0] && words[0].length >= 3 ? words[0] : 'Bowo';

  return {
    seed,
    prompt: clean,
    title: title || 'Mungil Adventure',
    heroName,
    genreId,
    genreResolution,
    warnings: genreWarnings,
    mood,
    bpm,
    weather,
    sacredRules: [
      'Zero-GC hot render/physics loops',
      'Deterministic seeded audiovisual synthesis',
      'Itel A70 30 FPS mobile budget <= 800 hero tris',
      'Quarantine JSON schema & XSS protection active',
    ],
    traits: {
      modelId,
      artStyleId,
      cameraPerspective,
      hairStyle,
      movementStyle,
      skillStyle,
      behaviorStyle,
    },
  };
}
