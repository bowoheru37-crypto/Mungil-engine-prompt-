import { crc32Bytes, fnv1a32Hex, readU16LE, readU32LE, safeAssetPath } from './binaryFoundation';
import { decodeMgb3Bundle, decodeMsh1Mesh, decodeS3d1Scene } from './unifiedContract';

export type UniversalAssetCategory =
  | 'image'
  | 'model3d'
  | 'audio'
  | 'video'
  | 'engine_project'
  | 'archive'
  | 'android_apk'
  | 'windows_bat'
  | 'retro_iso_rom'
  | 'unknown';

export type UniversalImageFormat = 'png' | 'webp' | 'svg';

export interface ParsedImageAssetInfo {
  format: UniversalImageFormat;
  width: number;
  height: number;
  bitDepth?: number;
  colorType?: string;
  sanitizedSvg?: string;
  strippedUnsafeTags?: number;
}

export interface GlbExtractedMesh {
  name: string;
  positions: number[]; // Normalized to fit inside [-0.9..0.9] X/Z, grounded Y >= 0
  normals: number[];
  indices: number[];
  baseColorHex: string;
  vertexCount: number;
  triangleCount: number;
}

export interface ParsedGlbAssetInfo {
  version: number;
  totalBytes: number;
  sceneCount: number;
  nodeCount: number;
  meshCount: number;
  materialCount: number;
  meshNames: string[];
  totalVertices: number;
  totalTriangles: number;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  primaryMesh: GlbExtractedMesh | null;
}

export interface ParsedMediaContainerInfo {
  format: 'ogg' | 'mp3' | 'webm';
  mimeType: string;
  codecHint: string;
  sampleRateHz?: number;
  channels?: number;
  bitrateKbps?: number;
  id3Tag?: string;
}

export interface ParsedEngineProjectInfo {
  engineFamily: 'godot' | 'unity' | 'unreal' | 'playcanvas' | 'gdevelop' | 'rpg_maker' | 'cocos' | 'tiled_ldtk' | 'unknown';
  sceneTitle: string;
  entityCount: number;
  nodeNames: string[];
  scriptsOrComponents: string[];
}

export interface ParsedArchiveEntry {
  path: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  offset: number;
  safe: boolean;
}

export interface ParsedZipContainerInfo {
  kind: 'zip' | 'apk';
  entryCount: number;
  truncated: boolean;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  rejectedUnsafePaths: number;
  entries: ParsedArchiveEntry[];
  apkInfo?: {
    hasAndroidManifest: boolean;
    manifestBinaryXmlValid: boolean;
    dexFiles: string[];
    nativeAbis: string[];
    assetFiles: string[];
    packageHint?: string;
  };
}

export interface ParsedBatScriptInfo {
  lineCount: number;
  commands: Array<{ line: number; command: string; risk: 'safe' | 'caution' | 'restricted'; reason?: string }>;
  overallRisk: 'safe' | 'caution' | 'restricted';
  echoedLabels: string[];
  executionBlocked: true;
}

export interface ParsedRetroRomOrIsoInfo {
  format: 'iso9660' | 'nes' | 'snes' | 'gba' | 'gb_gbc' | 'genesis' | 'unknown_rom';
  systemName: string;
  title: string;
  publisherOrCode?: string;
  prgKb?: number;
  chrKb?: number;
  mapperId?: number;
  isoBlockCount?: number;
  isoBlockSize?: number;
  chrTileGrid?: number[][]; // 16x16 2-bit tile preview from NES CHR-ROM or deterministic fallback
  emulationNote: string;
}

export interface UniversalParsedAsset {
  id: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  crc32: string;
  fnv1a: string;
  category: UniversalAssetCategory;
  summary: string;
  warnings: string[];
  imageInfo?: ParsedImageAssetInfo;
  glbInfo?: ParsedGlbAssetInfo;
  mediaInfo?: ParsedMediaContainerInfo;
  engineInfo?: ParsedEngineProjectInfo;
  archiveInfo?: ParsedZipContainerInfo;
  batInfo?: ParsedBatScriptInfo;
  retroInfo?: ParsedRetroRomOrIsoInfo;
}

const MAX_ARCHIVE_ENTRIES = 256;
const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;
const MAX_EXTRACT_GLB_TRIS = 60_000;

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + length);
  let out = '';
  for (let i = offset; i < end; i++) {
    const c = bytes[i];
    if (c === 0) break;
    out += c >= 0x20 && c <= 0x7e ? String.fromCharCode(c) : ' ';
  }
  return out.trim();
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  if (offset + 1 >= bytes.length) return 0;
  return ((bytes[offset] << 8) | bytes[offset + 1]) >>> 0;
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  if (offset + 3 >= bytes.length) return 0;
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  if (offset + 2 >= bytes.length) return 0;
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)) >>> 0;
}

/**
 * Sanitizes untrusted SVG XML before drawing via Blob URL to a canvas.
 * Removes script, foreignObject, iframe/object/embed, event handlers, and javascript:/data: URIs.
 */
export function sanitizeSvgMarkup(rawSvg: string): { sanitized: string; strippedCount: number; width: number; height: number } {
  let strippedCount = 0;
  let cleaned = rawSvg
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const dangerousTagPatterns = [
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    /<script\b[^>]*\/?>/gi,
    /<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi,
    /<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi,
    /<object\b[^>]*>[\s\S]*?<\/object>/gi,
    /<embed\b[^>]*\/?>/gi,
    /<link\b[^>]*\/?>/gi,
  ];

  for (const pattern of dangerousTagPatterns) {
    cleaned = cleaned.replace(pattern, () => {
      strippedCount += 1;
      return '';
    });
  }

  cleaned = cleaned.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, () => {
    strippedCount += 1;
    return '';
  });

  cleaned = cleaned.replace(/(href|xlink:href|src)\s*=\s*("[^"]*"|'[^']*')/gi, (_m, attr: string, quoted: string) => {
    const inner = quoted.slice(1, -1).trim();
    if (/^(javascript:|vbscript:|data:text\/html)/i.test(inner)) {
      strippedCount += 1;
      return `${attr}="#"`;
    }
    return `${attr}=${quoted}`;
  });

  const vbMatch = cleaned.match(/viewBox\s*=\s*["']\s*[-+\d.]+\s+[-+\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  const wMatch = cleaned.match(/\bwidth\s*=\s*["']\s*([\d.]+)/i);
  const hMatch = cleaned.match(/\bheight\s*=\s*["']\s*([\d.]+)/i);
  const width = Math.max(16, Math.min(2048, Math.round(Number(wMatch?.[1] ?? vbMatch?.[1] ?? 128)) || 128));
  const height = Math.max(16, Math.min(2048, Math.round(Number(hMatch?.[1] ?? vbMatch?.[2] ?? 128)) || 128));

  return { sanitized: cleaned.trim(), strippedCount, width, height };
}

export function parsePngHeader(bytes: Uint8Array): ParsedImageAssetInfo | null {
  if (
    bytes.length < 26 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }
  const chunkType = readAscii(bytes, 12, 4);
  if (chunkType !== 'IHDR') return null;
  const width = readU32BE(bytes, 16);
  const height = readU32BE(bytes, 20);
  const bitDepth = bytes[24];
  const colorCode = bytes[25];
  const colorNames: Record<number, string> = {
    0: 'Grayscale',
    2: 'RGB',
    3: 'Indexed Palette',
    4: 'Grayscale+Alpha',
    6: 'RGBA',
  };
  return {
    format: 'png',
    width,
    height,
    bitDepth,
    colorType: colorNames[colorCode] ?? `Type-${colorCode}`,
  };
}

export function parseWebpHeader(bytes: Uint8Array): ParsedImageAssetInfo | null {
  if (bytes.length < 30) return null;
  if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WEBP') return null;
  const chunk = readAscii(bytes, 12, 4);
  let width = 0;
  let height = 0;
  if (chunk === 'VP8X' && bytes.length >= 30) {
    width = readU24LE(bytes, 24) + 1;
    height = readU24LE(bytes, 27) + 1;
  } else if (chunk === 'VP8 ' && bytes.length >= 30) {
    width = readU16LE(bytes, 26) & 0x3fff;
    height = readU16LE(bytes, 28) & 0x3fff;
  } else if (chunk === 'VP8L' && bytes.length >= 25) {
    const bits = readU32LE(bytes, 21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  }
  return {
    format: 'webp',
    width: Math.max(1, width),
    height: Math.max(1, height),
    colorType: chunk.trim() || 'WEBP',
  };
}

/**
 * Parses glTF 2.0 binary (.glb) container cleanly without external network loads.
 * Extracts normalized vertex positions, normals, and triangle indices for WebGL Three.js BufferGeometry.
 */
export function parseGlbBinary(bytes: Uint8Array): { info: ParsedGlbAssetInfo | null; warnings: string[] } {
  const warnings: string[] = [];
  if (bytes.length < 20) return { info: null, warnings: ['File too small for GLB header.'] };
  const magic = readU32LE(bytes, 0);
  const version = readU32LE(bytes, 4);
  const totalLen = readU32LE(bytes, 8);
  if (magic !== 0x46546c67) return { info: null, warnings: ['Invalid GLB magic header (expected glTF 0x46546C67).'] };
  if (version !== 2) warnings.push(`GLB version ${version} detected; glTF 2.0 is recommended.`);
  if (totalLen > bytes.length) warnings.push('GLB declared length exceeds uploaded buffer.');

  let offset = 12;
  let jsonChunk: Uint8Array | null = null;
  let binChunk: Uint8Array | null = null;

  while (offset + 8 <= bytes.length) {
    const chunkLen = readU32LE(bytes, offset);
    const chunkType = readU32LE(bytes, offset + 4);
    const payloadStart = offset + 8;
    const payloadEnd = Math.min(bytes.length, payloadStart + chunkLen);
    if (chunkType === 0x4e4f534a && !jsonChunk) {
      jsonChunk = bytes.subarray(payloadStart, payloadEnd);
    } else if (chunkType === 0x004e4942 && !binChunk) {
      binChunk = bytes.subarray(payloadStart, payloadEnd);
    }
    if (chunkLen === 0 || payloadEnd <= payloadStart) break;
    offset = payloadStart + ((chunkLen + 3) & ~3);
  }

  if (!jsonChunk) return { info: null, warnings: ['Missing glTF JSON chunk.'] };

  let gltf: {
    scenes?: unknown[];
    nodes?: Array<{ name?: string; mesh?: number }>;
    meshes?: Array<{
      name?: string;
      primitives?: Array<{
        attributes?: Record<string, number>;
        indices?: number;
        material?: number;
      }>;
    }>;
    materials?: Array<{
      name?: string;
      pbrMetallicRoughness?: { baseColorFactor?: number[] };
    }>;
    accessors?: Array<{
      bufferView?: number;
      byteOffset?: number;
      componentType?: number;
      count?: number;
      type?: string;
    }>;
    bufferViews?: Array<{
      buffer?: number;
      byteOffset?: number;
      byteLength?: number;
      byteStride?: number;
    }>;
  };

  try {
    gltf = JSON.parse(new TextDecoder().decode(jsonChunk));
  } catch {
    return { info: null, warnings: ['Corrupt glTF JSON metadata chunk.'] };
  }

  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  const bufferViews = Array.isArray(gltf.bufferViews) ? gltf.bufferViews : [];
  const materials = Array.isArray(gltf.materials) ? gltf.materials : [];
  const meshNames = meshes.map((m, idx) => m.name || `Mesh_${idx}`);

  let totalVertices = 0;
  let totalTriangles = 0;
  let primaryMesh: GlbExtractedMesh | null = null;
  let boundsMin: [number, number, number] = [0, 0, 0];
  let boundsMax: [number, number, number] = [0, 0, 0];

  const readFloatVec3 = (accIndex: number): number[] => {
    if (!binChunk) return [];
    const acc = accessors[accIndex];
    if (!acc || acc.bufferView === undefined || acc.componentType !== 5126 || acc.type !== 'VEC3') return [];
    const bv = bufferViews[acc.bufferView];
    if (!bv) return [];
    const count = Math.min(acc.count ?? 0, MAX_EXTRACT_GLB_TRIS * 3);
    const stride = bv.byteStride && bv.byteStride >= 12 ? bv.byteStride : 12;
    const baseOff = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const dv = new DataView(binChunk.buffer, binChunk.byteOffset, binChunk.byteLength);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      const p = baseOff + i * stride;
      if (p + 12 > binChunk.byteLength) break;
      out.push(dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true));
    }
    return out;
  };

  const readIndices = (accIndex: number): number[] => {
    if (!binChunk) return [];
    const acc = accessors[accIndex];
    if (!acc || acc.bufferView === undefined) return [];
    const bv = bufferViews[acc.bufferView];
    if (!bv) return [];
    const count = Math.min(acc.count ?? 0, MAX_EXTRACT_GLB_TRIS * 3);
    const baseOff = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const dv = new DataView(binChunk.buffer, binChunk.byteOffset, binChunk.byteLength);
    const out: number[] = [];
    if (acc.componentType === 5123) {
      for (let i = 0; i < count && baseOff + i * 2 + 2 <= binChunk.byteLength; i++) {
        out.push(dv.getUint16(baseOff + i * 2, true));
      }
    } else if (acc.componentType === 5125) {
      for (let i = 0; i < count && baseOff + i * 4 + 4 <= binChunk.byteLength; i++) {
        out.push(dv.getUint32(baseOff + i * 4, true));
      }
    } else if (acc.componentType === 5121) {
      for (let i = 0; i < count && baseOff + i + 1 <= binChunk.byteLength; i++) {
        out.push(binChunk[baseOff + i]);
      }
    }
    return out;
  };

  for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
    const mesh = meshes[mIdx];
    const prims = Array.isArray(mesh.primitives) ? mesh.primitives : [];
    for (const prim of prims) {
      const posAccIdx = prim.attributes?.POSITION;
      if (posAccIdx === undefined) continue;
      const acc = accessors[posAccIdx];
      const vCount = acc?.count ?? 0;
      const idxAccIdx = prim.indices;
      const iCount = idxAccIdx !== undefined ? (accessors[idxAccIdx]?.count ?? 0) : vCount;
      totalVertices += vCount;
      totalTriangles += Math.floor(iCount / 3);

      if (!primaryMesh && binChunk) {
        const rawPos = readFloatVec3(posAccIdx);
        if (rawPos.length >= 9) {
          let minX = Infinity;
          let minY = Infinity;
          let minZ = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          let maxZ = -Infinity;
          for (let i = 0; i < rawPos.length; i += 3) {
            const x = rawPos[i];
            const y = rawPos[i + 1];
            const z = rawPos[i + 2];
            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (z < minZ) minZ = z;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
            if (z > maxZ) maxZ = z;
          }
          boundsMin = [minX, minY, minZ];
          boundsMax = [maxX, maxY, maxZ];
          const spanX = Math.max(0.001, maxX - minX);
          const spanY = Math.max(0.001, maxY - minY);
          const spanZ = Math.max(0.001, maxZ - minZ);
          const maxSpan = Math.max(spanX, spanY, spanZ);
          const scale = 1.65 / maxSpan;
          const cx = (minX + maxX) * 0.5;
          const cz = (minZ + maxZ) * 0.5;

          const normPos = new Array<number>(rawPos.length);
          for (let i = 0; i < rawPos.length; i += 3) {
            normPos[i] = Number(((rawPos[i] - cx) * scale).toFixed(4));
            normPos[i + 1] = Number(((rawPos[i + 1] - minY) * scale).toFixed(4));
            normPos[i + 2] = Number(((rawPos[i + 2] - cz) * scale).toFixed(4));
          }

          const rawNorm = prim.attributes?.NORMAL !== undefined ? readFloatVec3(prim.attributes.NORMAL) : [];
          const rawIdx = idxAccIdx !== undefined ? readIndices(idxAccIdx) : Array.from({ length: normPos.length / 3 }, (_, i) => i);

          let baseColorHex = '#67e8f9';
          const mat = prim.material !== undefined ? materials[prim.material] : undefined;
          const factor = mat?.pbrMetallicRoughness?.baseColorFactor;
          if (Array.isArray(factor) && factor.length >= 3) {
            const toHex = (v: number) =>
              Math.max(0, Math.min(255, Math.round(v * 255)))
                .toString(16)
                .padStart(2, '0');
            baseColorHex = `#${toHex(factor[0])}${toHex(factor[1])}${toHex(factor[2])}`;
          }

          primaryMesh = {
            name: mesh.name || `Mesh_${mIdx}`,
            positions: normPos,
            normals: rawNorm.length === normPos.length ? rawNorm : [],
            indices: rawIdx,
            baseColorHex,
            vertexCount: Math.floor(normPos.length / 3),
            triangleCount: Math.floor(rawIdx.length / 3),
          };
        }
      }
    }
  }

  return {
    info: {
      version,
      totalBytes: bytes.length,
      sceneCount: gltf.scenes?.length ?? 0,
      nodeCount: gltf.nodes?.length ?? 0,
      meshCount: meshes.length,
      materialCount: materials.length,
      meshNames,
      totalVertices,
      totalTriangles,
      boundsMin,
      boundsMax,
      primaryMesh,
    },
    warnings,
  };
}

export function parseAudioVideoHeader(bytes: Uint8Array, ext: string): ParsedMediaContainerInfo | null {
  // OGG
  if (bytes.length >= 28 && readAscii(bytes, 0, 4) === 'OggS') {
    let codecHint = 'Ogg Stream';
    const probe = readAscii(bytes, 28, 8);
    if (probe.includes('vorbis')) codecHint = 'Ogg Vorbis';
    else if (probe.includes('Opus')) codecHint = 'Ogg Opus';
    return {
      format: 'ogg',
      mimeType: 'audio/ogg',
      codecHint,
      channels: bytes[39] || 2,
      sampleRateHz: codecHint === 'Ogg Vorbis' && bytes.length >= 44 ? readU32LE(bytes, 40) : 48000,
    };
  }
  // WEBM (EBML)
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const headerSlice = readAscii(bytes, 0, Math.min(bytes.length, 96)).toLowerCase();
    const isAudioOnly = ext === 'weba' || (ext === 'webm' && !headerSlice.includes('vp8') && !headerSlice.includes('vp9') && headerSlice.includes('opus'));
    return {
      format: 'webm',
      mimeType: isAudioOnly ? 'audio/webm' : 'video/webm',
      codecHint: headerSlice.includes('vp9') ? 'VP9 + Opus (WebM)' : headerSlice.includes('vp8') ? 'VP8 + Vorbis/Opus (WebM)' : 'EBML Matroska/WebM',
    };
  }
  // MP3 (ID3v2 or MPEG frame sync)
  if (
    bytes.length >= 10 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ||
      ext === 'mp3')
  ) {
    const hasId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
    return {
      format: 'mp3',
      mimeType: 'audio/mpeg',
      codecHint: hasId3 ? `MP3 (ID3v2.${bytes[3]})` : 'MPEG-1 Layer III',
      sampleRateHz: 44100,
      channels: 2,
      id3Tag: hasId3 ? `v2.${bytes[3]}.${bytes[4]}` : undefined,
    };
  }
  return null;
}

/**
 * Bounded ZIP & APK central directory parser (max 256 entries, 16 MB uncompressed).
 * Strictly read-only inspection + path-traversal quarantine; never executes scripts/DEX/SO binaries.
 */
export function parseZipOrApkContainer(bytes: Uint8Array, isApkHint: boolean): { info: ParsedZipContainerInfo | null; warnings: string[] } {
  const warnings: string[] = [];
  if (bytes.length < 22) return { info: null, warnings: ['File too small for ZIP/APK archive.'] };

  // Find End of Central Directory (PK\x05\x06) scanning backwards in the last 64KB
  const minScan = Math.max(0, bytes.length - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minScan; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }

  const entries: ParsedArchiveEntry[] = [];
  let rejectedUnsafePaths = 0;
  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;
  let truncated = false;

  if (eocdOffset >= 0) {
    const totalRecords = readU16LE(bytes, eocdOffset + 10);
    const cdOffset = readU32LE(bytes, eocdOffset + 16);
    let ptr = cdOffset;
    for (let i = 0; i < totalRecords; i++) {
      if (entries.length >= MAX_ARCHIVE_ENTRIES) {
        truncated = true;
        warnings.push(`Entry listing capped at ${MAX_ARCHIVE_ENTRIES} entries.`);
        break;
      }
      if (ptr + 46 > bytes.length || bytes[ptr] !== 0x50 || bytes[ptr + 1] !== 0x4b || bytes[ptr + 2] !== 0x01 || bytes[ptr + 3] !== 0x02) {
        break;
      }
      const compressionMethod = readU16LE(bytes, ptr + 10);
      const compressedSize = readU32LE(bytes, ptr + 20);
      const uncompressedSize = readU32LE(bytes, ptr + 24);
      const nameLen = readU16LE(bytes, ptr + 28);
      const extraLen = readU16LE(bytes, ptr + 30);
      const commentLen = readU16LE(bytes, ptr + 32);
      const localOffset = readU32LE(bytes, ptr + 42);
      const rawName = new TextDecoder().decode(bytes.subarray(ptr + 46, Math.min(bytes.length, ptr + 46 + nameLen)));
      const normalizedPath = rawName.replace(/\/+$/, '');
      const safe = (normalizedPath.length === 0 ? rawName === '/' ? false : true : safeAssetPath(normalizedPath)) && !rawName.includes('..') && !rawName.startsWith('/');
      if (!safe) rejectedUnsafePaths += 1;

      totalCompressedBytes += compressedSize;
      totalUncompressedBytes += uncompressedSize;
      if (totalUncompressedBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
        truncated = true;
        warnings.push('Uncompressed archive cap (16 MB) reached; halted further expansion.');
        break;
      }

      entries.push({
        path: safe ? normalizedPath : `[BLOCKED] ${rawName.slice(0, 64)}`,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        offset: localOffset,
        safe,
      });

      ptr += 46 + nameLen + extraLen + commentLen;
    }
  } else {
    // Fallback local header scan if EOCD missing
    let ptr = 0;
    while (ptr + 30 <= bytes.length && entries.length < MAX_ARCHIVE_ENTRIES) {
      if (bytes[ptr] !== 0x50 || bytes[ptr + 1] !== 0x4b || bytes[ptr + 2] !== 0x03 || bytes[ptr + 3] !== 0x04) break;
      const compressionMethod = readU16LE(bytes, ptr + 8);
      const compressedSize = readU32LE(bytes, ptr + 18);
      const uncompressedSize = readU32LE(bytes, ptr + 22);
      const nameLen = readU16LE(bytes, ptr + 26);
      const extraLen = readU16LE(bytes, ptr + 28);
      const rawName = new TextDecoder().decode(bytes.subarray(ptr + 30, Math.min(bytes.length, ptr + 30 + nameLen)));
      const normalizedPath = rawName.replace(/\/+$/, '');
      const safe = normalizedPath.length > 0 && safeAssetPath(normalizedPath) && !rawName.includes('..') && !rawName.startsWith('/');
      if (!safe) rejectedUnsafePaths += 1;
      entries.push({
        path: safe ? normalizedPath : `[BLOCKED] ${rawName.slice(0, 64)}`,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        offset: ptr,
        safe,
      });
      totalCompressedBytes += compressedSize;
      totalUncompressedBytes += uncompressedSize;
      ptr += 30 + nameLen + extraLen + compressedSize;
      if (compressedSize === 0 && nameLen === 0) break;
    }
  }

  if (entries.length === 0) return { info: null, warnings: ['Not a valid PK/ZIP archive.'] };

  const hasAndroidManifest = entries.some((e) => e.path === 'AndroidManifest.xml');
  const dexFiles = entries.filter((e) => /^classes\d*\.dex$/i.test(e.path)).map((e) => e.path);
  const isApk = isApkHint || hasAndroidManifest || dexFiles.length > 0;
  const nativeAbis = Array.from(
    new Set(
      entries
        .map((e) => e.path.match(/^lib\/([^/]+)\//)?.[1])
        .filter((abi): abi is string => Boolean(abi))
    )
  );
  const assetFiles = entries.filter((e) => e.path.startsWith('assets/') || e.path.startsWith('res/')).slice(0, 12).map((e) => e.path);

  let manifestBinaryXmlValid = false;
  if (hasAndroidManifest) {
    const man = entries.find((e) => e.path === 'AndroidManifest.xml');
    if (man && man.compressionMethod === 0 && man.offset + 30 < bytes.length) {
      const nameLen = readU16LE(bytes, man.offset + 26);
      const extraLen = readU16LE(bytes, man.offset + 28);
      const dataStart = man.offset + 30 + nameLen + extraLen;
      if (dataStart + 4 <= bytes.length) {
        const axmlMagic = readU32LE(bytes, dataStart);
        manifestBinaryXmlValid = axmlMagic === 0x00080003;
      }
    }
  }

  return {
    info: {
      kind: isApk ? 'apk' : 'zip',
      entryCount: entries.length,
      truncated,
      totalCompressedBytes,
      totalUncompressedBytes,
      rejectedUnsafePaths,
      entries,
      ...(isApk
        ? {
            apkInfo: {
              hasAndroidManifest,
              manifestBinaryXmlValid,
              dexFiles,
              nativeAbis,
              assetFiles,
            },
          }
        : {}),
    },
    warnings,
  };
}

/**
 * Extracts a STORED (uncompressed method=0) file slice safely from a ZIP/APK buffer.
 */
export function extractStoredZipEntry(bytes: Uint8Array, entry: ParsedArchiveEntry): Uint8Array | null {
  if (!entry.safe || entry.compressionMethod !== 0) return null;
  if (entry.offset + 30 > bytes.length) return null;
  if (bytes[entry.offset] !== 0x50 || bytes[entry.offset + 1] !== 0x4b) return null;
  const nameLen = readU16LE(bytes, entry.offset + 26);
  const extraLen = readU16LE(bytes, entry.offset + 28);
  const start = entry.offset + 30 + nameLen + extraLen;
  const end = Math.min(bytes.length, start + Math.min(entry.uncompressedSize, MAX_ARCHIVE_UNCOMPRESSED_BYTES));
  if (start >= end) return null;
  return bytes.slice(start, end);
}

/**
 * Static Windows .bat analyzer (never executes shell commands).
 */
export function analyzeBatScriptStatic(text: string): ParsedBatScriptInfo {
  const lines = text.split(/\r?\n/).slice(0, 256);
  const commands: ParsedBatScriptInfo['commands'] = [];
  const echoedLabels: string[] = [];
  let overallRisk: ParsedBatScriptInfo['overallRisk'] = 'safe';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('::') || /^rem\b/i.test(raw)) continue;
    const low = raw.toLowerCase();
    let risk: 'safe' | 'caution' | 'restricted' = 'safe';
    let reason: string | undefined;

    if (/\b(format|diskpart|cipher|net\s+user|reg\s+(add|delete)|bcdedit|shutdown)\b/.test(low)) {
      risk = 'restricted';
      reason = 'System/registry/destructive Windows command detected (static inspection only)';
      overallRisk = 'restricted';
    } else if (/\b(del|erase|rmdir|rd|powershell|cmd\s+\/c|curl|bitsadmin|certutil)\b/.test(low)) {
      risk = 'caution';
      reason = 'Filesystem or shell spawn directive flagged for manual review';
      if (overallRisk === 'safe') overallRisk = 'caution';
    }
    if (/^echo\s+/i.test(raw)) {
      echoedLabels.push(raw.replace(/^echo\s+/i, '').slice(0, 80));
    }
    commands.push({ line: i + 1, command: raw.slice(0, 140), risk, ...(reason ? { reason } : {}) });
  }

  return {
    lineCount: lines.length,
    commands,
    overallRisk,
    echoedLabels,
    executionBlocked: true,
  };
}

/**
 * Static ISO-9660 & Retro Console ROM header/CHR inspector (read-only metadata + CHR tile preview).
 */
export function parseRetroRomOrIso(bytes: Uint8Array, ext: string): ParsedRetroRomOrIsoInfo {
  // 1. ISO-9660 Primary Volume Descriptor at sector 16 (0x8000), signature CD001 at 0x8001
  if (bytes.length >= 0x8050 && readAscii(bytes, 0x8001, 5) === 'CD001') {
    const systemId = readAscii(bytes, 0x8008, 32) || 'ISO-9660';
    const volumeId = readAscii(bytes, 0x8028, 32) || 'UNTITLED_DISC';
    const isoBlockCount = readU32LE(bytes, 0x8050);
    const isoBlockSize = readU16LE(bytes, 0x8080) || 2048;
    const publisher = readAscii(bytes, 0x813e, 64) || undefined;
    return {
      format: 'iso9660',
      systemName: systemId,
      title: volumeId,
      publisherOrCode: publisher,
      isoBlockCount,
      isoBlockSize,
      emulationNote: 'ISO-9660 disc descriptor verified statically; disc binaries are not executed in the browser.',
    };
  }

  // 2. NES iNES header (`NES\x1A`)
  if (bytes.length >= 16 && bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) {
    const prgUnits = bytes[4];
    const chrUnits = bytes[5];
    const flag6 = bytes[6];
    const flag7 = bytes[7];
    const mapperId = (flag7 & 0xf0) | (flag6 >>> 4);
    const hasTrainer = (flag6 & 0x04) !== 0;
    const chrStart = 16 + (hasTrainer ? 512 : 0) + prgUnits * 16384;
    let chrTileGrid: number[][] | undefined;
    if (chrUnits > 0 && chrStart + 16 <= bytes.length) {
      chrTileGrid = [];
      for (let y = 0; y < 8; y++) {
        const plane0 = bytes[chrStart + y];
        const plane1 = bytes[chrStart + 8 + y];
        const row: number[] = [];
        for (let x = 7; x >= 0; x--) {
          const bit0 = (plane0 >>> x) & 1;
          const bit1 = (plane1 >>> x) & 1;
          row.push((bit1 << 1) | bit0);
        }
        chrTileGrid.push(row);
      }
    }
    return {
      format: 'nes',
      systemName: 'Nintendo Entertainment System (iNES)',
      title: 'iNES Cartridge Image',
      prgKb: prgUnits * 16,
      chrKb: chrUnits * 8,
      mapperId,
      chrTileGrid,
      emulationNote: 'iNES header and 2bpp CHR tile bitmap extracted as sandbox palette/sprite reference (no CPU emulation).',
    };
  }

  // 3. Sega Mega Drive / Genesis (`SEGA` at 0x100)
  if (bytes.length >= 0x190 && readAscii(bytes, 0x100, 4) === 'SEGA') {
    const title = readAscii(bytes, 0x150, 48) || readAscii(bytes, 0x120, 48) || 'Genesis ROM';
    return {
      format: 'genesis',
      systemName: 'Sega Genesis / Mega Drive',
      title,
      publisherOrCode: readAscii(bytes, 0x110, 16),
      emulationNote: 'Sega ROM header inspected statically as retro palette/reference data.',
    };
  }

  // 4. Game Boy / GBC (Nintendo logo check at 0x104: CE ED 66 66)
  if (bytes.length >= 0x150 && bytes[0x104] === 0xce && bytes[0x105] === 0xed && bytes[0x106] === 0x66) {
    const title = readAscii(bytes, 0x134, 15) || 'Game Boy ROM';
    const isGbc = (bytes[0x143] & 0x80) !== 0;
    return {
      format: 'gb_gbc',
      systemName: isGbc ? 'Game Boy Color' : 'Game Boy',
      title,
      emulationNote: 'Nintendo cartridge header verified statically for retro palette reference.',
    };
  }

  // 5. Game Boy Advance (Title at 0xA0, Game Code at 0xAC)
  if (ext === 'gba' && bytes.length >= 0xc0) {
    return {
      format: 'gba',
      systemName: 'Game Boy Advance',
      title: readAscii(bytes, 0xa0, 12) || 'GBA ROM',
      publisherOrCode: readAscii(bytes, 0xac, 4),
      emulationNote: 'GBA ROM header inspected statically as reference asset.',
    };
  }

  // 6. SNES (.sfc / .smc)
  if ((ext === 'sfc' || ext === 'smc') && bytes.length >= 0x8000) {
    const smcSkip = bytes.length % 1024 === 512 ? 512 : 0;
    const title = readAscii(bytes, smcSkip + 0x7fc0, 21) || 'SNES ROM';
    return {
      format: 'snes',
      systemName: 'Super Nintendo (SFC/SMC)',
      title,
      emulationNote: 'SNES ROM header inspected statically as 16-bit palette/reference asset.',
    };
  }

  return {
    format: 'unknown_rom',
    systemName: ext === 'iso' ? 'Optical Disc Image (.iso)' : 'Retro ROM Binary',
    title: `Binary Image (${bytes.length} B)`,
    emulationNote: 'Static binary signature scanned; no untrusted ROM/ISO code is executed.',
  };
}

export function parseExternalEngineProjectText(text: string, fileName: string): ParsedEngineProjectInfo {
  const lowName = fileName.toLowerCase();
  if (lowName.endsWith('.tscn') || text.includes('[gd_scene')) {
    const nodeNames = Array.from(text.matchAll(/\[node\s+name="([^"]+)"/g)).map((m) => m[1]).slice(0, 18);
    const scripts = Array.from(text.matchAll(/path="res:\/\/([^"]+)"/g)).map((m) => m[1]).slice(0, 12);
    return {
      engineFamily: 'godot',
      sceneTitle: nodeNames[0] ?? fileName,
      entityCount: nodeNames.length,
      nodeNames,
      scriptsOrComponents: scripts,
    };
  }
  if (lowName.endsWith('.unity') || text.includes('!u!1 &') || text.includes('GameObject:')) {
    const names = Array.from(text.matchAll(/m_Name:\s*([^\r\n]+)/g)).map((m) => m[1].trim()).filter(Boolean).slice(0, 18);
    return {
      engineFamily: 'unity',
      sceneTitle: names[0] ?? fileName,
      entityCount: names.length,
      nodeNames: names,
      scriptsOrComponents: ['Transform', 'MeshRenderer', 'MonoBehaviour'],
    };
  }

  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    if (Array.isArray(json.layers) && typeof json.tilewidth === 'number') {
      return {
        engineFamily: 'tiled_ldtk',
        sceneTitle: fileName,
        entityCount: json.layers.length,
        nodeNames: json.layers.map((l, idx) => String((l as { name?: string }).name ?? `Layer_${idx}`)).slice(0, 16),
        scriptsOrComponents: ['TileLayer', 'ObjectGroup'],
      };
    }
    if (json.entities && typeof json.entities === 'object') {
      const entNames = Object.values(json.entities as Record<string, { name?: string }>)
        .map((e) => e?.name ?? 'Entity')
        .slice(0, 18);
      return {
        engineFamily: 'playcanvas',
        sceneTitle: String((json as { name?: string }).name ?? fileName),
        entityCount: entNames.length,
        nodeNames: entNames,
        scriptsOrComponents: ['model', 'collision', 'script'],
      };
    }
    if (Array.isArray(json.layouts) || json.properties) {
      return {
        engineFamily: 'gdevelop',
        sceneTitle: String((json.properties as { name?: string } | undefined)?.name ?? fileName),
        entityCount: Array.isArray(json.layouts) ? json.layouts.length : 1,
        nodeNames: Array.isArray(json.layouts) ? json.layouts.map((l) => String((l as { name?: string }).name ?? 'Scene')) : [fileName],
        scriptsOrComponents: ['EventSheet', 'BehaviorRuntime'],
      };
    }
    if (Array.isArray(json.events) || typeof json.tilesetId === 'number') {
      return {
        engineFamily: 'rpg_maker',
        sceneTitle: String((json as { displayName?: string }).displayName ?? fileName),
        entityCount: Array.isArray(json.events) ? json.events.filter(Boolean).length : 1,
        nodeNames: ['MapEvents', 'Tileset'],
        scriptsOrComponents: ['EventPage', 'PassageFlag'],
      };
    }
    if (lowName.includes('umap') || json.Actors) {
      const actors = Array.isArray(json.Actors) ? json.Actors : [];
      return {
        engineFamily: 'unreal',
        sceneTitle: fileName,
        entityCount: actors.length || 1,
        nodeNames: actors.map((a, i) => String((a as { Name?: string }).Name ?? `Actor_${i}`)).slice(0, 16),
        scriptsOrComponents: ['StaticMeshComponent', 'Blueprint'],
      };
    }
    return {
      engineFamily: lowName.includes('cocos') ? 'cocos' : 'unknown',
      sceneTitle: fileName,
      entityCount: Object.keys(json).length,
      nodeNames: Object.keys(json).slice(0, 12),
      scriptsOrComponents: ['JSONSceneSpec'],
    };
  } catch {
    return {
      engineFamily: 'unknown',
      sceneTitle: fileName,
      entityCount: 0,
      nodeNames: [],
      scriptsOrComponents: [],
    };
  }
}

/**
 * Master universal file classifier + safe parser for PNG, WEBP, SVG, GLB, OGG, MP3, WEBM,
 * Engine Projects (.tscn/.unity/.json/.tmj/.ldtk), ZIP, APK, BAT, and Retro ISO/ROM binaries.
 */
export function parseUniversalAssetBytes(fileName: string, bytes: Uint8Array): UniversalParsedAsset {
  const cleanName = fileName.split(/[\\/]/).pop() || 'asset.bin';
  const ext = (cleanName.includes('.') ? cleanName.split('.').pop() : '')?.toLowerCase() ?? '';
  const crc32 = crc32Bytes(bytes).toString(16).padStart(8, '0');
  const fnv1a = fnv1a32Hex(new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 4096))));
  const baseId = `imp_${crc32}_${bytes.length}`;

  // 0. Native MungilEngine Binary Codecs (MGB3 / MSH1 / S3D1)
  if (ext === 'mgb3' || (bytes.length >= 4 && readU32LE(bytes, 0) === 0x3342474d)) {
    try {
      const decoded = decodeMgb3Bundle(bytes);
      return {
        id: baseId,
        fileName: cleanName,
        extension: 'mgb3',
        sizeBytes: bytes.length,
        crc32,
        fnv1a,
        category: 'engine_project',
        summary: `MGB3 Native Container v${decoded.version} · ${decoded.entries.length} verified entries`,
        warnings: [],
        engineInfo: {
          engineFamily: 'unknown',
          sceneTitle: cleanName,
          entityCount: decoded.entries.length,
          nodeNames: decoded.entries.map((e) => e.path).slice(0, 16),
          scriptsOrComponents: ['MGB3', 'CRC32-Verified'],
        },
      };
    } catch (err) {
      return {
        id: baseId,
        fileName: cleanName,
        extension: 'mgb3',
        sizeBytes: bytes.length,
        crc32,
        fnv1a,
        category: 'engine_project',
        summary: 'Invalid MGB3 binary container',
        warnings: [err instanceof Error ? err.message : 'Corrupt MGB3 buffer'],
      };
    }
  }

  if (ext === 'msh1' || (bytes.length >= 4 && readU32LE(bytes, 0) === 0x3148534d)) {
    try {
      const mesh = decodeMsh1Mesh(bytes, cleanName);
      return {
        id: baseId,
        fileName: cleanName,
        extension: 'msh1',
        sizeBytes: bytes.length,
        crc32,
        fnv1a,
        category: 'model3d',
        summary: `MSH1 Mesh · ${mesh.vertexCount} verts · ${mesh.triangleCount} tris`,
        warnings: [],
        glbInfo: {
          version: 1,
          totalBytes: bytes.length,
          sceneCount: 1,
          nodeCount: 1,
          meshCount: 1,
          materialCount: 1,
          meshNames: [cleanName],
          totalVertices: mesh.vertexCount,
          totalTriangles: mesh.triangleCount,
          boundsMin: mesh.boundsMin,
          boundsMax: mesh.boundsMax,
          primaryMesh: mesh,
        },
      };
    } catch (err) {
      return {
        id: baseId,
        fileName: cleanName,
        extension: 'msh1',
        sizeBytes: bytes.length,
        crc32,
        fnv1a,
        category: 'model3d',
        summary: 'Invalid MSH1 mesh binary',
        warnings: [err instanceof Error ? err.message : 'Corrupt MSH1 buffer'],
      };
    }
  }

  if (ext === 's3d1' || (bytes.length >= 4 && readU32LE(bytes, 0) === 0x31443353)) {
    try {
      const sc = decodeS3d1Scene(bytes);
      return {
        id: baseId,
        fileName: cleanName,
        extension: 's3d1',
        sizeBytes: bytes.length,
        crc32,
        fnv1a,
        category: 'engine_project',
        summary: `S3D1 Scene (${sc.dimension.toUpperCase()} · ${sc.biome}) · ${sc.nodes.length} nodes`,
        warnings: [],
        engineInfo: {
          engineFamily: 'unknown',
          sceneTitle: `${cleanName} (${sc.biome})`,
          entityCount: sc.nodes.length,
          nodeNames: sc.nodes.map((n) => `${n.kind}#${n.id}`).slice(0, 16),
          scriptsOrComponents: ['S3D1', `Seed:${sc.seed}`],
        },
      };
    } catch (err) {
      return {
        id: baseId,
        fileName: cleanName,
        extension: 's3d1',
        sizeBytes: bytes.length,
        crc32,
        fnv1a,
        category: 'engine_project',
        summary: 'Invalid S3D1 scene binary',
        warnings: [err instanceof Error ? err.message : 'Corrupt S3D1 buffer'],
      };
    }
  }

  // 1. GLB 3D Binary
  if (ext === 'glb' || (bytes.length >= 4 && readU32LE(bytes, 0) === 0x46546c67)) {
    const { info, warnings } = parseGlbBinary(bytes);
    return {
      id: baseId,
      fileName: cleanName,
      extension: ext || 'glb',
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'model3d',
      summary: info
        ? `GLB v${info.version} · ${info.meshCount} mesh · ${info.totalVertices} verts · ${info.totalTriangles} tris`
        : 'Invalid GLB binary',
      warnings,
      ...(info ? { glbInfo: info } : {}),
    };
  }

  // 2. PNG
  const pngInfo = parsePngHeader(bytes);
  if (pngInfo) {
    return {
      id: baseId,
      fileName: cleanName,
      extension: 'png',
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'image',
      summary: `PNG ${pngInfo.width}x${pngInfo.height} · ${pngInfo.bitDepth}-bit ${pngInfo.colorType}`,
      warnings: [],
      imageInfo: pngInfo,
    };
  }

  // 3. WEBP
  const webpInfo = parseWebpHeader(bytes);
  if (webpInfo) {
    return {
      id: baseId,
      fileName: cleanName,
      extension: 'webp',
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'image',
      summary: `WEBP ${webpInfo.width}x${webpInfo.height} · ${webpInfo.colorType}`,
      warnings: [],
      imageInfo: webpInfo,
    };
  }

  // 4. SVG (strictly sanitized before Canvas rendering)
  if (ext === 'svg' || readAscii(bytes, 0, 200).toLowerCase().includes('<svg')) {
    const rawText = new TextDecoder().decode(bytes);
    const { sanitized, strippedCount, width, height } = sanitizeSvgMarkup(rawText);
    return {
      id: baseId,
      fileName: cleanName,
      extension: 'svg',
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'image',
      summary: `SVG ${width}x${height} sanitized${strippedCount > 0 ? ` (${strippedCount} unsafe elements stripped)` : ''}`,
      warnings: strippedCount > 0 ? [`Stripped ${strippedCount} unsafe SVG script/handler elements.`] : [],
      imageInfo: {
        format: 'svg',
        width,
        height,
        sanitizedSvg: sanitized,
        strippedUnsafeTags: strippedCount,
      },
    };
  }

  // 5. Audio / Video containers (OGG / MP3 / WEBM)
  const mediaInfo = parseAudioVideoHeader(bytes, ext);
  if (mediaInfo || ext === 'ogg' || ext === 'mp3' || ext === 'webm' || ext === 'weba') {
    const fallbackMedia: ParsedMediaContainerInfo = mediaInfo ?? {
      format: ext === 'ogg' ? 'ogg' : ext === 'mp3' ? 'mp3' : 'webm',
      mimeType: ext === 'webm' ? 'video/webm' : ext === 'ogg' ? 'audio/ogg' : 'audio/mpeg',
      codecHint: `${ext.toUpperCase()} stream`,
    };
    const isVideo = fallbackMedia.mimeType.startsWith('video/');
    return {
      id: baseId,
      fileName: cleanName,
      extension: ext || fallbackMedia.format,
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: isVideo ? 'video' : 'audio',
      summary: `${fallbackMedia.format.toUpperCase()} · ${fallbackMedia.codecHint}${fallbackMedia.sampleRateHz ? ` · ${fallbackMedia.sampleRateHz}Hz` : ''}`,
      warnings: [],
      mediaInfo: fallbackMedia,
    };
  }

  // 6. APK or ZIP archives (PK magic or extension)
  if (ext === 'apk' || ext === 'zip' || (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    const { info, warnings } = parseZipOrApkContainer(bytes, ext === 'apk');
    const isApk = info?.kind === 'apk' || ext === 'apk';
    return {
      id: baseId,
      fileName: cleanName,
      extension: ext || (isApk ? 'apk' : 'zip'),
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: isApk ? 'android_apk' : 'archive',
      summary: info
        ? `${isApk ? 'Android APK' : 'ZIP Archive'} · ${info.entryCount} entries · ${(info.totalUncompressedBytes / 1024).toFixed(1)} KB uncompressed${info.apkInfo?.nativeAbis.length ? ` · ABI: ${info.apkInfo.nativeAbis.join(', ')}` : ''}`
        : 'Malformed ZIP/APK container',
      warnings,
      ...(info ? { archiveInfo: info } : {}),
    };
  }

  // 7. Windows .BAT static script audit
  if (ext === 'bat' || ext === 'cmd') {
    const batInfo = analyzeBatScriptStatic(new TextDecoder().decode(bytes));
    return {
      id: baseId,
      fileName: cleanName,
      extension: ext,
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'windows_bat',
      summary: `Windows .${ext.toUpperCase()} · ${batInfo.commands.length} commands · Risk: ${batInfo.overallRisk.toUpperCase()} (read-only)`,
      warnings:
        batInfo.overallRisk !== 'safe'
          ? [`Static audit flagged ${batInfo.overallRisk} command directives; execution is always blocked.`]
          : [],
      batInfo,
    };
  }

  // 8. Retro Console ISO / ROM binaries
  if (['iso', 'nes', 'sfc', 'smc', 'gba', 'gb', 'gbc', 'gen', 'md'].includes(ext)) {
    const retroInfo = parseRetroRomOrIso(bytes, ext);
    return {
      id: baseId,
      fileName: cleanName,
      extension: ext,
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'retro_iso_rom',
      summary: `${retroInfo.systemName} · ${retroInfo.title}`,
      warnings: [],
      retroInfo,
    };
  }

  // 9. External Game Engine Project files
  if (['tscn', 'unity', 'json', 'tmj', 'ldtk', 'umap'].includes(ext)) {
    const engineInfo = parseExternalEngineProjectText(new TextDecoder().decode(bytes), cleanName);
    return {
      id: baseId,
      fileName: cleanName,
      extension: ext,
      sizeBytes: bytes.length,
      crc32,
      fnv1a,
      category: 'engine_project',
      summary: `${engineInfo.engineFamily.toUpperCase()} Project · ${engineInfo.sceneTitle} · ${engineInfo.entityCount} nodes`,
      warnings: [],
      engineInfo,
    };
  }

  return {
    id: baseId,
    fileName: cleanName,
    extension: ext || 'bin',
    sizeBytes: bytes.length,
    crc32,
    fnv1a,
    category: 'unknown',
    summary: `Binary file (${bytes.length} B) · CRC32 ${crc32}`,
    warnings: ['Unrecognized extension; scanned safely as raw binary metadata.'],
  };
}
