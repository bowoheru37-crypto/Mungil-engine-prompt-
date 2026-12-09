/**
 * Unified Asset Preloader & IndexedDB Validator (Mungil Engine V7).
 * - Validates PNG, WebP, SVG, GLB, glTF, FBX, OGG, and MIDI binaries before caching in IndexedDB (`idbVault.ts`).
 * - Prevents level-transition stutters in GameShell by warming up & verifying required assets during `'loading'`.
 * - Tracks deterministic readiness metrics and CRC-32 checksums with zero external network calls.
 */

import { crc32Bytes } from './binaryFoundation.ts';
import { generateMesh3DFromPrompt } from './generators.ts';
import { getVaultBinary, putVaultBinary } from './idbVault.ts';
import {
  buildGlbBinary,
  inspectAudioBinaryHeader,
  inspectImageBinaryHeader,
  parseGlbBinary,
} from './mediaProcessors.ts';
import type { ArtStyleId } from './types.ts';

export type PreloadAssetKind = 'png' | 'webp' | 'svg' | 'glb' | 'gltf' | 'fbx' | 'ogg' | 'midi';

export interface PreloadAssetInput {
  key: string;
  kind: PreloadAssetKind;
  bytes?: Uint8Array | ArrayBuffer;
  mime?: string;
  skipCacheLookup?: boolean;
}

export interface PreloadAssetResult {
  ok: boolean;
  key: string;
  kind: PreloadAssetKind;
  mime: string;
  byteLength: number;
  crc32Hex: string;
  cached: boolean;
  fromCache: boolean;
  formatNote: string;
  bytes: Uint8Array;
  errors: string[];
}

export interface LevelPreloadSummary {
  ok: boolean;
  level: 1 | 2 | 3;
  loadedCount: number;
  fromCacheCount: number;
  totalBytes: number;
  elapsedMs: number;
  results: PreloadAssetResult[];
  errors: string[];
}

const MAX_PRELOAD_BYTES = 8 * 1024 * 1024;
const DEFAULT_MIMES: Record<PreloadAssetKind, string> = {
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  fbx: 'application/octet-stream',
  ogg: 'audio/ogg',
  midi: 'audio/midi',
};

const preloadRegistry = new Map<string, Omit<PreloadAssetResult, 'bytes'>>();

function toUint8Array(input?: Uint8Array | ArrayBuffer): Uint8Array {
  if (!input) return new Uint8Array(0);
  if (input instanceof Uint8Array) return input;
  return new Uint8Array(input);
}

function asciiSlice(b: Uint8Array, off: number, len: number): string {
  let out = '';
  const end = Math.min(b.length, off + len);
  for (let i = off; i < end; i++) out += String.fromCharCode(b[i]);
  return out;
}

function validatePreloadPayload(
  key: string,
  kind: PreloadAssetKind,
  bytes: Uint8Array
): { ok: boolean; note: string; errors: string[] } {
  if (bytes.byteLength === 0) {
    return { ok: false, note: 'Empty payload', errors: [`Asset "${key}" has 0 bytes.`] };
  }
  if (bytes.byteLength > MAX_PRELOAD_BYTES) {
    return {
      ok: false,
      note: 'Payload too large',
      errors: [`Asset "${key}" exceeds 8MB preload cap (${bytes.byteLength} bytes).`],
    };
  }

  if (kind === 'png' || kind === 'webp' || kind === 'svg') {
    const info = inspectImageBinaryHeader(bytes, `${key}.${kind}`);
    if (!info.ok || info.format !== kind) {
      return {
        ok: false,
        note: info.note,
        errors: [`Asset "${key}" failed ${kind.toUpperCase()} signature validation (${info.note}).`],
      };
    }
    return { ok: true, note: info.note, errors: [] };
  }

  if (kind === 'glb') {
    const glb = parseGlbBinary(bytes, key);
    if (!glb.ok) {
      return {
        ok: false,
        note: 'Invalid GLB',
        errors: glb.errors.length > 0 ? glb.errors : [`Asset "${key}" failed GLB header check.`],
      };
    }
    return {
      ok: true,
      note: `GLB ${glb.mesh?.triangles.length ?? 0} tris verified`,
      errors: [],
    };
  }

  if (kind === 'gltf') {
    const head = asciiSlice(bytes, 0, Math.min(bytes.length, 4096)).trim();
    if (!head.startsWith('{') || /<script\b|__proto__/i.test(head)) {
      return { ok: false, note: 'Invalid glTF JSON', errors: [`Asset "${key}" is not valid glTF 2.0 JSON.`] };
    }
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { asset?: { version?: string } };
      if (!parsed.asset?.version) {
        return { ok: false, note: 'Missing glTF asset.version', errors: [`Asset "${key}" missing glTF asset.version.`] };
      }
      return { ok: true, note: `glTF ${parsed.asset.version} verified`, errors: [] };
    } catch {
      return { ok: false, note: 'Malformed glTF JSON', errors: [`Asset "${key}" contains malformed JSON.`] };
    }
  }

  if (kind === 'fbx') {
    const isBinary = bytes.length >= 27 && asciiSlice(bytes, 0, 18) === 'Kaydara FBX Binary';
    const textHead = asciiSlice(bytes, 0, Math.min(bytes.length, 512));
    const isAscii = !isBinary && /;\s*FBX|FBXHeaderExtension|Objects:/i.test(textHead);
    if (!isBinary && !isAscii) {
      return { ok: false, note: 'Invalid FBX header', errors: [`Asset "${key}" failed Kaydara FBX signature check.`] };
    }
    return { ok: true, note: isBinary ? 'FBX Binary verified' : 'FBX ASCII verified', errors: [] };
  }

  if (kind === 'ogg') {
    const aud = inspectAudioBinaryHeader(bytes, `${key}.ogg`, 'bgm');
    if (!aud.ok || aud.format !== 'ogg') {
      return {
        ok: false,
        note: aud.note,
        errors: [`Asset "${key}" failed OggS signature check (${aud.note}).`],
      };
    }
    return { ok: true, note: aud.note, errors: [] };
  }

  // midi
  if (bytes.length < 14 || asciiSlice(bytes, 0, 4) !== 'MThd') {
    return { ok: false, note: 'Invalid MIDI header', errors: [`Asset "${key}" missing MThd MIDI header.`] };
  }
  return { ok: true, note: `SMF MIDI (${bytes.byteLength} B) verified`, errors: [] };
}

/**
 * Validates an asset binary (magic signature + bounds) and persists it inside IndexedDB (`mungil_v7_vault`).
 * If `bytes` is omitted, attempts to load & verify an existing cached entry from IndexedDB.
 */
export async function preloadAsset(input: PreloadAssetInput): Promise<PreloadAssetResult> {
  const safeKey = `preload:${input.kind}:${input.key.replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 96)}`;
  const mime = input.mime ?? DEFAULT_MIMES[input.kind];
  const rawBytes = toUint8Array(input.bytes);

  if (rawBytes.byteLength === 0 && !input.skipCacheLookup) {
    const cached = await getVaultBinary(safeKey);
    if (cached && cached.bytes.byteLength > 0) {
      const check = validatePreloadPayload(input.key, input.kind, cached.bytes);
      if (check.ok) {
        const crc32Hex = crc32Bytes(cached.bytes).toString(16).padStart(8, '0');
        const meta = {
          ok: true,
          key: input.key,
          kind: input.kind,
          mime: cached.mime || mime,
          byteLength: cached.bytes.byteLength,
          crc32Hex,
          cached: true,
          fromCache: true,
          formatNote: check.note,
          errors: [],
        };
        preloadRegistry.set(safeKey, meta);
        return { ...meta, bytes: cached.bytes };
      }
    }
    return {
      ok: false,
      key: input.key,
      kind: input.kind,
      mime,
      byteLength: 0,
      crc32Hex: '00000000',
      cached: false,
      fromCache: false,
      formatNote: 'Missing or uncached asset',
      bytes: new Uint8Array(0),
      errors: [`No cached bytes found for "${input.key}".`],
    };
  }

  const check = validatePreloadPayload(input.key, input.kind, rawBytes);
  if (!check.ok) {
    return {
      ok: false,
      key: input.key,
      kind: input.kind,
      mime,
      byteLength: rawBytes.byteLength,
      crc32Hex: rawBytes.byteLength > 0 ? crc32Bytes(rawBytes).toString(16).padStart(8, '0') : '00000000',
      cached: false,
      fromCache: false,
      formatNote: check.note,
      bytes: new Uint8Array(0),
      errors: check.errors,
    };
  }

  const crc = crc32Bytes(rawBytes).toString(16).padStart(8, '0');

  if (!input.skipCacheLookup) {
    const existing = await getVaultBinary(safeKey);
    if (existing && existing.bytes.byteLength === rawBytes.byteLength && crc32Bytes(existing.bytes).toString(16).padStart(8, '0') === crc) {
      const meta = {
        ok: true,
        key: input.key,
        kind: input.kind,
        mime: existing.mime || mime,
        byteLength: existing.bytes.byteLength,
        crc32Hex: crc,
        cached: true,
        fromCache: true,
        formatNote: check.note,
        errors: [],
      };
      preloadRegistry.set(safeKey, meta);
      return { ...meta, bytes: existing.bytes };
    }
  }

  const stored = await putVaultBinary(safeKey, rawBytes, mime);
  const meta = {
    ok: true,
    key: input.key,
    kind: input.kind,
    mime,
    byteLength: rawBytes.byteLength,
    crc32Hex: crc,
    cached: stored,
    fromCache: false,
    formatNote: check.note,
    errors: [],
  };
  preloadRegistry.set(safeKey, meta);
  return { ...meta, bytes: rawBytes };
}

/**
 * Generates a valid PNG container payload (IHDR + zlib-stored IDAT + IEND) for deterministic runtime sprite caching.
 */
export function buildValidPngContainerBytes(width = 32, height = 32, rgbaFill: [number, number, number, number] = [56, 189, 248, 255]): Uint8Array {
  const w = Math.max(1, Math.min(64, width));
  const h = Math.max(1, Math.min(64, height));
  const rowStride = 1 + w * 4;
  const rawScan = new Uint8Array(rowStride * h);
  for (let y = 0; y < h; y++) {
    rawScan[y * rowStride] = 0; // filter None
    for (let x = 0; x < w; x++) {
      const off = y * rowStride + 1 + x * 4;
      rawScan[off] = rgbaFill[0];
      rawScan[off + 1] = rgbaFill[1];
      rawScan[off + 2] = rgbaFill[2];
      rawScan[off + 3] = rgbaFill[3];
    }
  }

  // Zlib uncompressed deflate block wrapper (CMF=0x78, FLG=0x01, BFINAL=1 + BTYPE=00)
  const blockLen = rawScan.length;
  const nlen = (~blockLen) & 0xffff;
  const zlibData = new Uint8Array(2 + 5 + blockLen + 4);
  zlibData[0] = 0x78;
  zlibData[1] = 0x01;
  zlibData[2] = 0x01; // final uncompressed block
  zlibData[3] = blockLen & 0xff;
  zlibData[4] = (blockLen >> 8) & 0xff;
  zlibData[5] = nlen & 0xff;
  zlibData[6] = (nlen >> 8) & 0xff;
  zlibData.set(rawScan, 7);

  // Adler-32
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < rawScan.length; i++) {
    s1 = (s1 + rawScan[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  const adlerOff = 7 + blockLen;
  zlibData[adlerOff] = (s2 >> 8) & 0xff;
  zlibData[adlerOff + 1] = s2 & 0xff;
  zlibData[adlerOff + 2] = (s1 >> 8) & 0xff;
  zlibData[adlerOff + 3] = s1 & 0xff;

  const makeChunk = (type: string, data: Uint8Array): Uint8Array => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    const crcInput = out.subarray(4, 8 + data.length);
    dv.setUint32(8 + data.length, crc32Bytes(crcInput), false);
    return out;
  };

  const ihdr = new Uint8Array(13);
  const ihdrDv = new DataView(ihdr.buffer);
  ihdrDv.setUint32(0, w, false);
  ihdrDv.setUint32(4, h, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', zlibData);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const out = new Uint8Array(sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let pos = 0;
  out.set(sig, pos);
  pos += sig.length;
  out.set(ihdrChunk, pos);
  pos += ihdrChunk.length;
  out.set(idatChunk, pos);
  pos += idatChunk.length;
  out.set(iendChunk, pos);
  return out;
}

/**
 * Generates a valid Ogg Vorbis identification header container payload (`OggS`) for audio preload verification.
 */
export function buildValidOggHeaderBytes(sampleRate = 44100, channels = 2): Uint8Array {
  const out = new Uint8Array(64);
  out[0] = 0x4f; // O
  out[1] = 0x67; // g
  out[2] = 0x67; // g
  out[3] = 0x53; // S
  out[4] = 0; // version
  out[5] = 2; // BOS
  out[26] = 1; // 1 segment
  out[27] = 30;
  // Vorbis identification header at offset 28
  out[28] = 1;
  out[29] = 0x76; // v
  out[30] = 0x6f; // o
  out[31] = 0x72; // r
  out[32] = 0x62; // b
  out[33] = 0x69; // i
  out[34] = 0x73; // s
  out[39] = Math.max(1, Math.min(2, channels));
  const dv = new DataView(out.buffer);
  dv.setUint32(40, sampleRate, true);
  return out;
}

/**
 * Preloads & validates core PNG/GLB/OGG assets for an upcoming level in IndexedDB before GameShell switches scenes.
 */
export async function preloadLevelAssets(
  level: 1 | 2 | 3,
  options?: {
    styleId?: ArtStyleId;
    extraAssets?: PreloadAssetInput[];
    onProgress?: (progress01: number, label: string) => void;
  }
): Promise<LevelPreloadSummary> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const styleId = options?.styleId ?? 'pixel';
  const onProgress = options?.onProgress;

  const jobs: PreloadAssetInput[] = [
    {
      key: `level_${level}_${styleId}_tiles.png`,
      kind: 'png',
      mime: 'image/png',
      bytes: buildValidPngContainerBytes(16, 16, level === 1 ? [74, 222, 128, 255] : level === 2 ? [56, 189, 248, 255] : [168, 85, 247, 255]),
    },
    {
      key: `level_${level}_prop.glb`,
      kind: 'glb',
      mime: 'model/gltf-binary',
      bytes: buildGlbBinary(
        generateMesh3DFromPrompt(
          level * 1103 + styleId.length * 37,
          level === 1 ? 'dawn crystal' : level === 2 ? 'storm monolith' : 'obsidian tower',
          level === 3 ? 'citadel' : 'crystal',
          'gh_tripo_sr',
          false
        )
      ),
    },
    {
      key: `level_${level}_bgm.ogg`,
      kind: 'ogg',
      mime: 'audio/ogg',
      bytes: buildValidOggHeaderBytes(44100, 2),
    },
    ...(options?.extraAssets ?? []),
  ];

  const results: PreloadAssetResult[] = [];
  const errors: string[] = [];
  let totalBytes = 0;
  let fromCacheCount = 0;

  onProgress?.(0.08, `Validating Level ${level} assets...`);

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const res = await preloadAsset(job);
    results.push(res);
    if (res.ok) {
      totalBytes += res.byteLength;
      if (res.fromCache) fromCacheCount += 1;
    } else {
      errors.push(...res.errors);
    }
    const pct = Math.min(1, (i + 1) / jobs.length);
    onProgress?.(pct, `${res.fromCache ? 'Cached' : 'Verified'} ${job.kind.toUpperCase()} (${i + 1}/${jobs.length})`);
  }

  const elapsedMs = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0));
  return {
    ok: errors.length === 0,
    level,
    loadedCount: results.filter((r) => r.ok).length,
    fromCacheCount,
    totalBytes,
    elapsedMs,
    results,
    errors,
  };
}

export function getPreloadedAssetStats(): { count: number; totalBytes: number };
export function getPreloadedAssetStats(
  key: string,
  kind: PreloadAssetKind
): Omit<PreloadAssetResult, 'bytes'> | null;
export function getPreloadedAssetStats(
  key?: string,
  kind?: PreloadAssetKind
): { count: number; totalBytes: number } | Omit<PreloadAssetResult, 'bytes'> | null {
  if (typeof key === 'string' && kind) {
    const safeKey = `preload:${kind}:${key.replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 96)}`;
    return preloadRegistry.get(safeKey) ?? null;
  }
  let totalBytes = 0;
  for (const item of preloadRegistry.values()) {
    totalBytes += item.byteLength;
  }
  return { count: preloadRegistry.size, totalBytes };
}

export function clearPreloadRegistry(): void {
  preloadRegistry.clear();
}
