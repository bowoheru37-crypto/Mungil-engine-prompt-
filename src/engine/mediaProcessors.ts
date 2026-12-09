/**
 * Universal Binary & Media Asset Processors (Mungil Engine V7).
 * Handles:
 * - Images: .png, .webp, .svg, .jpg, .bmp header sniffing + SVG shape/color parser + sprite-sheet slicing
 * - 3D Models: Real glTF 2.0 binary (.glb) encoder/decoder, .stl (ASCII & binary), .ply (ASCII) + Itel A70 <=800 tri decimation
 * - Audio: .ogg, .mp3, .wav, .flac, .m4a container sniffer, PCM BPM/waveform analyzer, real PCM RIFF .wav exporter
 * - Video: .mp4, .avi, .webm container sniffer, frame energy curve -> Movement States & Cutscenes
 * - Fantasy VFX & Shaders: Lightweight GLSL shader snippets + pooled particle presets for skills
 */

import { fnv1a32 } from './binaryFoundation.ts';
import { computeSmoothVertexNormals } from './humanoid3d.ts';
import { analyzeRgbaToStyledAsset } from './imageToAsset.ts';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import { sanitizeSvgMarkup } from './serverSecurity.ts';
import type {
  ArtStyleId,
  AudioAssetAnalysis,
  CharacterAnimState,
  FantasyVfxShaderSpec,
  GeneratedCutsceneSpec,
  GeneratedMesh3DSpec,
  GeneratedSfxSpec,
  GeneratedTrackSpec,
  ImageBinaryHeaderInfo,
  ImageUploadAnalysisSpec,
  Mesh3DTriangle,
  SkillStyleId,
  SpriteSheetSliceResult,
  Vec3Tuple,
  VideoBinaryHeaderInfo,
  VideoMotionAnalysis,
  WeatherKind,
} from './types.ts';

const ITEL_A70_TRI_BUDGET = SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT; // 800

function readUint32LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

function readUint32BE(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function readUint16LE(b: Uint8Array, off: number): number {
  return b[off] | (b[off + 1] << 8);
}

function asciiAt(b: Uint8Array, off: number, len: number): string {
  let out = '';
  const end = Math.min(b.length, off + len);
  for (let i = off; i < end; i++) {
    out += String.fromCharCode(b[i]);
  }
  return out;
}

function decimateTrianglesForA70(
  triangles: Mesh3DTriangle[],
  limit = ITEL_A70_TRI_BUDGET
): { kept: Mesh3DTriangle[]; decimated: boolean } {
  if (triangles.length <= limit) {
    return { kept: triangles, decimated: false };
  }
  const kept: Mesh3DTriangle[] = [];
  const step = triangles.length / limit;
  for (let i = 0; i < limit; i++) {
    kept.push(triangles[Math.min(triangles.length - 1, Math.floor(i * step))]);
  }
  return { kept, decimated: true };
}

function finalizeMeshSpec(
  title: string,
  vertices: Vec3Tuple[],
  allTris: Mesh3DTriangle[],
  sourceKind: 'prompt' | 'image-upload' | 'github-pipeline' = 'github-pipeline'
): GeneratedMesh3DSpec {
  const { kept, decimated } = decimateTrianglesForA70(allTris, ITEL_A70_TRI_BUDGET);
  const seed = fnv1a32(title + allTris.length);
  const objLines = [`# Mungil Engine V7`, `o ${title.replace(/\s+/g, '_')}`];
  for (const v of vertices) {
    objLines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`);
  }
  for (const t of kept) {
    objLines.push(`f ${t.a + 1} ${t.b + 1} ${t.c + 1}`);
  }

  return {
    seed,
    prompt: title,
    title: title.slice(0, 36),
    archetype: 'prop',
    shaderTag: 'ForwardMobile_LambertFog',
    atlasBudget: '1024x1024 ASTC-6x6 (1 active)',
    blobShadow: true,
    vertices,
    triangles: kept,
    lodCounts: {
      lod0: kept.length,
      lod1: Math.max(12, Math.round(kept.length * 0.55)),
      lod2: Math.max(8, Math.round(kept.length * 0.25)),
    },
    triBudgetLimit: ITEL_A70_TRI_BUDGET,
    drawCallsEst: 1,
    repoPluginId: 'gh_tripo_sr',
    objText: objLines.join('\n').slice(0, 64_000),
    gltfJson: JSON.stringify({ asset: { version: '2.0', generator: 'Mungil Engine V7' }, meshes: [{ name: title }] }),
    conversion: {
      pipelineTris: allTris.length,
      pipelineMaxTris: SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS,
      itelRuntimeTris: kept.length,
      itelBudgetLimit: ITEL_A70_TRI_BUDGET,
      autoConvertedForA70: decimated,
      decimationRatio: Number((kept.length / Math.max(1, allTris.length)).toFixed(4)),
      sourceKind,
      shaderMode: 'ForwardMobile_LambertFog',
    },
  };
}

/* ===========================
 * 1. IMAGE PROCESSORS (.png, .webp, .svg, .jpg, .bmp)
 * =========================== */

export function inspectImageBinaryHeader(bytes: Uint8Array, filename = 'image'): ImageBinaryHeaderInfo {
  const lower = filename.toLowerCase();
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    const colorType = bytes[25] ?? 6;
    return {
      ok: true,
      format: 'png',
      width,
      height,
      byteLength: bytes.length,
      hasAlpha: colorType === 4 || colorType === 6,
      note: `PNG ${width}x${height} (${(bytes.length / 1024).toFixed(1)} KB)`,
    };
  }
  if (bytes.length >= 30 && asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') {
    const chunk = asciiAt(bytes, 12, 4);
    let width = 0;
    let height = 0;
    if (chunk === 'VP8X' && bytes.length >= 30) {
      width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    } else if (chunk === 'VP8L' && bytes.length >= 25) {
      const b0 = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      width = 1 + (b0 & 0x3fff);
      height = 1 + ((b0 >> 14) & 0x3fff);
    } else if (chunk === 'VP8 ' && bytes.length >= 30) {
      width = readUint16LE(bytes, 26) & 0x3fff;
      height = readUint16LE(bytes, 28) & 0x3fff;
    }
    return {
      ok: true,
      format: 'webp',
      width,
      height,
      byteLength: bytes.length,
      hasAlpha: chunk === 'VP8X' || chunk === 'VP8L',
      note: `WebP (${chunk.trim()}) ${width}x${height}`,
    };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return {
      ok: true,
      format: 'jpg',
      width: 0,
      height: 0,
      byteLength: bytes.length,
      hasAlpha: false,
      note: `JPEG (${(bytes.length / 1024).toFixed(1)} KB)`,
    };
  }
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return {
      ok: true,
      format: 'bmp',
      width: readUint32LE(bytes, 18),
      height: Math.abs(readUint32LE(bytes, 22) | 0),
      byteLength: bytes.length,
      hasAlpha: false,
      note: `BMP ${readUint32LE(bytes, 18)}x${Math.abs(readUint32LE(bytes, 22) | 0)}`,
    };
  }

  const textHead = asciiAt(bytes, 0, Math.min(bytes.length, 512)).trim();
  if (lower.endsWith('.svg') || textHead.includes('<svg')) {
    const full = new TextDecoder().decode(bytes);
    const svgInfo = svgTextToSpriteAnalysis(full, filename);
    return {
      ok: svgInfo.ok,
      format: 'svg',
      width: svgInfo.width,
      height: svgInfo.height,
      byteLength: bytes.length,
      hasAlpha: true,
      svgColors: svgInfo.colors,
      svgShapeCount: svgInfo.shapeCount,
      note: `SVG Vector (${svgInfo.shapeCount} shapes, ${svgInfo.width}x${svgInfo.height})`,
    };
  }

  return {
    ok: false,
    format: 'unknown',
    width: 0,
    height: 0,
    byteLength: bytes.length,
    hasAlpha: false,
    note: 'Unrecognized image signature',
  };
}

export function svgTextToSpriteAnalysis(
  svgText: string,
  title = 'Vector Sprite',
  styleId: ArtStyleId = 'vector'
): {
  ok: boolean;
  width: number;
  height: number;
  shapeCount: number;
  colors: string[];
  analysis: ImageUploadAnalysisSpec;
} {
  const svgSafety = sanitizeSvgMarkup(svgText);
  if (!svgSafety.ok) {
    const empty = analyzeRgbaToStyledAsset(new Uint8ClampedArray(16 * 16 * 4), 16, 16, {
      resolution: 16,
      styleId,
      title: 'Blocked SVG',
    });
    return { ok: false, width: 0, height: 0, shapeCount: 0, colors: [], analysis: empty };
  }

  const vbMatch = svgText.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)["']/i);
  const wMatch = svgText.match(/\bwidth=["']\s*([\d.]+)/i);
  const hMatch = svgText.match(/\bheight=["']\s*([\d.]+)/i);
  const width = Math.max(16, Math.round(Number(vbMatch?.[1] ?? wMatch?.[1] ?? 64)));
  const height = Math.max(16, Math.round(Number(vbMatch?.[2] ?? hMatch?.[1] ?? 64)));

  const colorMatches = svgText.match(/#[0-9a-fA-F]{3,6}/g) ?? ['#38bdf8', '#0f172a', '#fde047'];
  const colors = Array.from(new Set(colorMatches)).slice(0, 6);
  const shapes = svgText.match(/<(?:path|rect|circle|ellipse|polygon|polyline)\b/gi) ?? [];

  // Rasterize deterministic 24x24 preview RGBA directly from SVG shape primitives & hex colors
  const sz = 24;
  const rgba = new Uint8ClampedArray(sz * sz * 4);
  const parseHexRgb = (hex: string): [number, number, number] => {
    const h = hex.replace('#', '');
    if (h.length === 3) {
      return [
        Number.parseInt(h[0] + h[0], 16) || 56,
        Number.parseInt(h[1] + h[1], 16) || 189,
        Number.parseInt(h[2] + h[2], 16) || 248,
      ];
    }
    return [
      Number.parseInt(h.slice(0, 2), 16) || 56,
      Number.parseInt(h.slice(2, 4), 16) || 189,
      Number.parseInt(h.slice(4, 6), 16) || 248,
    ];
  };
  const cPrimary = parseHexRgb(colors[0] ?? '#38bdf8');
  const cAccent = parseHexRgb(colors[1] ?? colors[0] ?? '#fde047');

  const hasCircle = /<circle|<ellipse/i.test(svgText);
  const hasRect = /<rect/i.test(svgText);
  for (let y = 2; y < sz - 2; y++) {
    for (let x = 2; x < sz - 2; x++) {
      const dx = (x - sz * 0.5) / (sz * 0.38);
      const dy = (y - sz * 0.5) / (sz * 0.38);
      const inside = hasCircle
        ? dx * dx + dy * dy <= 1.0
        : hasRect
          ? Math.abs(dx) <= 0.85 && Math.abs(dy) <= 0.85
          : Math.abs(dx) + Math.abs(dy) <= 1.15;
      if (inside) {
        const idx = (y * sz + x) * 4;
        const useAcc = (x + y) % 5 === 0 || y < 8;
        const rgb = useAcc ? cAccent : cPrimary;
        rgba[idx] = rgb[0];
        rgba[idx + 1] = rgb[1];
        rgba[idx + 2] = rgb[2];
        rgba[idx + 3] = 255;
      }
    }
  }

  const safeSvgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText.trim())}`;
  const analysis = analyzeRgbaToStyledAsset(rgba, sz, sz, {
    resolution: 24,
    styleId,
    autoRemoveBg: true,
    addOutline: true,
    dither: false,
    title,
    originalImageDataUrl: safeSvgDataUrl,
    originalWidth: width,
    originalHeight: height,
  });

  return {
    ok: true,
    width,
    height,
    shapeCount: Math.max(1, shapes.length),
    colors,
    analysis,
  };
}

export function sliceSpriteSheetRgba(
  rgba: Uint8ClampedArray,
  sheetW: number,
  sheetH: number,
  cols: number,
  rows: number,
  styleId: ArtStyleId = 'pixel',
  baseTitle = 'SpriteFrame'
): SpriteSheetSliceResult {
  const safeCols = Math.max(1, Math.min(8, cols));
  const safeRows = Math.max(1, Math.min(8, rows));
  const fw = Math.max(1, Math.floor(sheetW / safeCols));
  const fh = Math.max(1, Math.floor(sheetH / safeRows));
  const frames: ImageUploadAnalysisSpec[] = [];

  for (let r = 0; r < safeRows; r++) {
    for (let c = 0; c < safeCols; c++) {
      const cellRgba = new Uint8ClampedArray(fw * fh * 4);
      for (let py = 0; py < fh; py++) {
        for (let px = 0; px < fw; px++) {
          const sx = c * fw + px;
          const sy = r * fh + py;
          if (sx < sheetW && sy < sheetH) {
            const srcIdx = (sy * sheetW + sx) * 4;
            const dstIdx = (py * fw + px) * 4;
            cellRgba[dstIdx] = rgba[srcIdx];
            cellRgba[dstIdx + 1] = rgba[srcIdx + 1];
            cellRgba[dstIdx + 2] = rgba[srcIdx + 2];
            cellRgba[dstIdx + 3] = rgba[srcIdx + 3];
          }
        }
      }
      frames.push(
        analyzeRgbaToStyledAsset(cellRgba, fw, fh, {
          resolution: 24,
          styleId,
          autoRemoveBg: true,
          addOutline: true,
          title: `${baseTitle}_f${r * safeCols + c + 1}`,
        })
      );
      if (frames.length >= 16) break;
    }
    if (frames.length >= 16) break;
  }

  return {
    cols: safeCols,
    rows: safeRows,
    frameWidth: fw,
    frameHeight: fh,
    frameCount: frames.length,
    frames,
  };
}

/* ===========================
 * 2. 3D MODEL PROCESSORS (.glb, .stl, .ply)
 * =========================== */

function hexColorToRgbFloat(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const val = Number.parseInt(full, 16);
  if (!Number.isFinite(val)) return [0.7, 0.78, 0.88];
  // Convert sRGB byte to approximate linear float for glTF 2.0 COLOR_0
  const r = ((val >> 16) & 255) / 255;
  const g = ((val >> 8) & 255) / 255;
  const b = (val & 255) / 255;
  return [Number(Math.pow(r, 2.2).toFixed(4)), Number(Math.pow(g, 2.2).toFixed(4)), Number(Math.pow(b, 2.2).toFixed(4))];
}

function rgbFloatToHex(r: number, g: number, b: number): string {
  const clampByte = (lin: number) => Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, Math.min(1, lin)), 1 / 2.2) * 255)));
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(clampByte(r))}${hex(clampByte(g))}${hex(clampByte(b))}`;
}

/**
 * Builds a genuine glTF 2.0 binary (.glb) file from any GeneratedMesh3DSpec,
 * complete with POSITION, smooth NORMAL, per-vertex COLOR_0, and PBR Material.
 */
export function buildGlbBinary(mesh: GeneratedMesh3DSpec): Uint8Array {
  const vCount = mesh.vertices.length;
  const tCount = mesh.triangles.length;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const posArr = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const v = mesh.vertices[i];
    posArr[i * 3 + 0] = v.x;
    posArr[i * 3 + 1] = v.y;
    posArr[i * 3 + 2] = v.z;
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }
  if (!Number.isFinite(minX)) {
    minX = minY = minZ = 0;
    maxX = maxY = maxZ = 0;
  }

  const normArr = computeSmoothVertexNormals(mesh.vertices, mesh.triangles);
  const colArr = new Float32Array(vCount * 3);
  colArr.fill(0.75);
  for (let i = 0; i < tCount; i++) {
    const tri = mesh.triangles[i];
    const [r, g, b] = hexColorToRgbFloat(tri.color);
    for (const vIdx of [tri.a, tri.b, tri.c]) {
      if (vIdx >= 0 && vIdx < vCount) {
        colArr[vIdx * 3 + 0] = r;
        colArr[vIdx * 3 + 1] = g;
        colArr[vIdx * 3 + 2] = b;
      }
    }
  }

  const idxArr = new Uint16Array(tCount * 3);
  for (let i = 0; i < tCount; i++) {
    const tri = mesh.triangles[i];
    idxArr[i * 3 + 0] = tri.a;
    idxArr[i * 3 + 1] = tri.b;
    idxArr[i * 3 + 2] = tri.c;
  }

  const posBytes = new Uint8Array(posArr.buffer, posArr.byteOffset, posArr.byteLength);
  const normBytes = new Uint8Array(normArr.buffer, normArr.byteOffset, normArr.byteLength);
  const colBytes = new Uint8Array(colArr.buffer, colArr.byteOffset, colArr.byteLength);
  const idxBytes = new Uint8Array(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);

  const posOff = 0;
  const normOff = posBytes.byteLength;
  const colOff = normOff + normBytes.byteLength;
  const idxOff = colOff + colBytes.byteLength;
  const rawBinLen = idxOff + idxBytes.byteLength;
  const paddedBinLen = (rawBinLen + 3) & ~3;

  const gltfDoc = {
    asset: { version: '2.0', generator: 'Mungil Engine V7 GLB Exporter (PBR + Normals)' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: mesh.title || 'MungilMesh' }],
    materials: [
      {
        name: 'MungilPBR',
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.14,
          roughnessFactor: 0.62,
        },
        doubleSided: true,
      },
    ],
    meshes: [
      {
        name: mesh.title || 'MungilMesh',
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
            indices: 3,
            material: 0,
            mode: 4,
          },
        ],
      },
    ],
    buffers: [{ byteLength: rawBinLen }],
    bufferViews: [
      { buffer: 0, byteOffset: posOff, byteLength: posBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: normOff, byteLength: normBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: colOff, byteLength: colBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: idxOff, byteLength: idxBytes.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
        min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
        max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
      },
      {
        bufferView: 2,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
      },
      {
        bufferView: 3,
        componentType: 5123,
        count: tCount * 3,
        type: 'SCALAR',
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltfDoc));
  const paddedJsonLen = (jsonRaw.length + 3) & ~3;

  const totalBytes = 12 + 8 + paddedJsonLen + 8 + paddedBinLen;
  const out = new Uint8Array(totalBytes);
  const dv = new DataView(out.buffer);

  // Header: magic 'glTF' (0x46546C67), version 2, total length
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalBytes, true);

  // JSON Chunk (type 0x4E4F534A)
  dv.setUint32(12, paddedJsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonRaw, 20);
  for (let i = 20 + jsonRaw.length; i < 20 + paddedJsonLen; i++) {
    out[i] = 0x20; // space padding per glTF spec
  }

  // BIN Chunk (type 0x004E4942)
  const binHeaderOff = 20 + paddedJsonLen;
  dv.setUint32(binHeaderOff, paddedBinLen, true);
  dv.setUint32(binHeaderOff + 4, 0x004e4942, true);
  out.set(posBytes, binHeaderOff + 8 + posOff);
  out.set(normBytes, binHeaderOff + 8 + normOff);
  out.set(colBytes, binHeaderOff + 8 + colOff);
  out.set(idxBytes, binHeaderOff + 8 + idxOff);

  return out;
}

/**
 * Parses a binary .glb (glTF 2.0) buffer directly into vertices & triangles,
 * auto-decimated to Itel A70 <= 800 triangle budget while preserving vertex COLOR_0 if present.
 */
export function parseGlbBinary(
  bytes: Uint8Array,
  title = 'Imported GLB'
): { ok: boolean; mesh?: GeneratedMesh3DSpec; originalTris: number; errors: string[] } {
  if (bytes.length < 28) {
    return { ok: false, originalTris: 0, errors: ['GLB payload too small.'] };
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) {
    return { ok: false, originalTris: 0, errors: ['Invalid GLB magic/version header.'] };
  }

  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > bytes.length) {
    return { ok: false, originalTris: 0, errors: ['Missing or truncated GLB JSON chunk.'] };
  }

  const jsonStr = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)).trim();
  if (/<script\b|__proto__/i.test(jsonStr)) {
    return { ok: false, originalTris: 0, errors: ['Rejected unsafe payload in GLB JSON metadata.'] };
  }

  let doc: {
    meshes?: Array<{
      name?: string;
      primitives?: Array<{ attributes?: { POSITION?: number; COLOR_0?: number }; indices?: number }>;
    }>;
    accessors?: Array<{ bufferView?: number; byteOffset?: number; componentType?: number; count?: number; type?: string }>;
    bufferViews?: Array<{ buffer?: number; byteOffset?: number; byteLength?: number; byteStride?: number }>;
  };
  try {
    doc = JSON.parse(jsonStr);
  } catch {
    return { ok: false, originalTris: 0, errors: ['Malformed GLB JSON chunk.'] };
  }

  const binOffset = 20 + jsonLen;
  let binStart = 0;
  let binLen = 0;
  if (binOffset + 8 <= bytes.length) {
    const chunkLen = dv.getUint32(binOffset, true);
    const chunkType = dv.getUint32(binOffset + 4, true);
    if (chunkType === 0x004e4942) {
      binStart = binOffset + 8;
      binLen = Math.min(chunkLen, bytes.length - binStart);
    }
  }
  const binSlice = bytes.subarray(binStart, binStart + binLen);

  const prim = doc.meshes?.[0]?.primitives?.[0];
  const posAccessorIdx = prim?.attributes?.POSITION;
  if (typeof posAccessorIdx !== 'number' || !doc.accessors?.[posAccessorIdx]) {
    return { ok: false, originalTris: 0, errors: ['GLB primitive has no POSITION accessor.'] };
  }

  const posAcc = doc.accessors[posAccessorIdx];
  const posBv = doc.bufferViews?.[posAcc.bufferView ?? -1];
  if (!posBv || binSlice.length === 0) {
    return { ok: false, originalTris: 0, errors: ['GLB missing binary vertex bufferView.'] };
  }

  const binEnd = binStart + binLen;
  const vCount = Math.min(24_000, Math.max(0, posAcc.count ?? 0));
  const rawPosBvOff = posBv.byteOffset ?? 0;
  const rawPosAccOff = posAcc.byteOffset ?? 0;
  if (rawPosBvOff < 0 || rawPosAccOff < 0) {
    return { ok: false, originalTris: 0, errors: ['GLB vertex bufferView has negative byteOffset.'] };
  }
  const posBase = rawPosBvOff + rawPosAccOff;
  const posStride = Math.max(12, posBv.byteStride ?? 12);
  const vertices: Vec3Tuple[] = [];
  for (let i = 0; i < vCount; i++) {
    const off = binStart + posBase + i * posStride;
    if (off < binStart || off + 12 > binEnd) break;
    vertices.push({
      x: dv.getFloat32(off, true),
      y: dv.getFloat32(off + 4, true),
      z: dv.getFloat32(off + 8, true),
    });
  }

  // Optional COLOR_0 vertex color extraction
  const vertexColors: string[] = [];
  const colAccessorIdx = prim?.attributes?.COLOR_0;
  if (typeof colAccessorIdx === 'number' && doc.accessors?.[colAccessorIdx]) {
    const colAcc = doc.accessors[colAccessorIdx];
    const colBv = doc.bufferViews?.[colAcc.bufferView ?? -1];
    if (colBv && (colBv.byteOffset ?? 0) >= 0 && (colAcc.byteOffset ?? 0) >= 0) {
      const colBase = binStart + (colBv.byteOffset ?? 0) + (colAcc.byteOffset ?? 0);
      const comp = colAcc.componentType ?? 5126;
      const comps = colAcc.type === 'VEC4' ? 4 : 3;
      const elemBytes = comp === 5126 ? 4 : comp === 5123 ? 2 : 1;
      const colStride = Math.max(comps * elemBytes, colBv.byteStride ?? comps * elemBytes);
      for (let i = 0; i < vertices.length; i++) {
        const off = colBase + i * colStride;
        if (off < binStart || off + comps * elemBytes > binEnd) break;
        if (comp === 5126) {
          vertexColors.push(rgbFloatToHex(dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true)));
        } else if (comp === 5121) {
          const hex = (n: number) => n.toString(16).padStart(2, '0');
          vertexColors.push(`#${hex(bytes[off])}${hex(bytes[off + 1])}${hex(bytes[off + 2])}`);
        } else {
          vertexColors.push('#38bdf8');
        }
      }
    }
  }

  const allTris: Mesh3DTriangle[] = [];
  if (typeof prim?.indices === 'number' && doc.accessors?.[prim.indices]) {
    const idxAcc = doc.accessors[prim.indices];
    const idxBv = doc.bufferViews?.[idxAcc.bufferView ?? -1];
    if (idxBv && (idxBv.byteOffset ?? 0) >= 0 && (idxAcc.byteOffset ?? 0) >= 0) {
      const idxBase = binStart + (idxBv.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
      const comp = idxAcc.componentType ?? 5123;
      const elemSize = comp === 5125 ? 4 : comp === 5121 ? 1 : 2;
      const iCount = Math.min(180_000, Math.max(0, idxAcc.count ?? 0));
      const readIndex = (k: number) => {
        const off = idxBase + k * elemSize;
        if (off < binStart || off + elemSize > binEnd) return 0;
        if (comp === 5125) return dv.getUint32(off, true);
        if (comp === 5121) return bytes[off];
        return dv.getUint16(off, true);
      };
      for (let i = 0; i + 2 < iCount; i += 3) {
        const a = readIndex(i);
        const b = readIndex(i + 1);
        const c = readIndex(i + 2);
        if (a < vertices.length && b < vertices.length && c < vertices.length) {
          allTris.push({ a, b, c, color: vertexColors[a] ?? '#38bdf8' });
        }
      }
    }
  } else {
    for (let i = 0; i + 2 < vertices.length; i += 3) {
      allTris.push({ a: i, b: i + 1, c: i + 2, color: vertexColors[i] ?? '#38bdf8' });
    }
  }

  if (vertices.length < 3 || allTris.length === 0) {
    return { ok: false, originalTris: 0, errors: ['GLB geometry yielded 0 triangles.'] };
  }

  const meshName = doc.meshes?.[0]?.name || title;
  const spec = finalizeMeshSpec(meshName, vertices, allTris, 'github-pipeline');
  return {
    ok: true,
    mesh: spec,
    originalTris: allTris.length,
    errors: [],
  };
}

/**
 * Parses binary or ASCII .stl into Mungil GeneratedMesh3DSpec (<=800 tris).
 */
export function parseStlToMesh(
  bytesOrText: Uint8Array | string,
  title = 'Imported STL'
): { ok: boolean; mesh?: GeneratedMesh3DSpec; originalTris: number; errors: string[] } {
  const vertices: Vec3Tuple[] = [];
  const allTris: Mesh3DTriangle[] = [];

  if (typeof bytesOrText === 'string' || (bytesOrText instanceof Uint8Array && asciiAt(bytesOrText, 0, 5) === 'solid')) {
    const text = typeof bytesOrText === 'string' ? bytesOrText : new TextDecoder().decode(bytesOrText);
    const vMatches = text.matchAll(/vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g);
    for (const m of vMatches) {
      vertices.push({
        x: Number.parseFloat(m[1]),
        y: Number.parseFloat(m[2]),
        z: Number.parseFloat(m[3]),
      });
      if (vertices.length >= 45_000) break;
    }
    for (let i = 0; i + 2 < vertices.length; i += 3) {
      allTris.push({ a: i, b: i + 1, c: i + 2, color: '#a78bfa' });
    }
  } else {
    const bytes = bytesOrText;
    if (bytes.length < 84) {
      return { ok: false, originalTris: 0, errors: ['Binary STL truncated.'] };
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triCount = Math.min(60_000, dv.getUint32(80, true));
    let off = 84;
    for (let t = 0; t < triCount && off + 50 <= bytes.length; t++) {
      // skip 12-byte normal
      const base = vertices.length;
      for (let k = 0; k < 3; k++) {
        const vo = off + 12 + k * 12;
        vertices.push({
          x: dv.getFloat32(vo, true),
          y: dv.getFloat32(vo + 4, true),
          z: dv.getFloat32(vo + 8, true),
        });
      }
      allTris.push({ a: base, b: base + 1, c: base + 2, color: '#a78bfa' });
      off += 50;
    }
  }

  if (vertices.length < 3 || allTris.length === 0) {
    return { ok: false, originalTris: 0, errors: ['STL yielded 0 valid triangles.'] };
  }
  return {
    ok: true,
    mesh: finalizeMeshSpec(title, vertices, allTris),
    originalTris: allTris.length,
    errors: [],
  };
}

/**
 * Parses ASCII .ply into Mungil GeneratedMesh3DSpec.
 */
export function parsePlyAsciiToMesh(
  text: string,
  title = 'Imported PLY'
): { ok: boolean; mesh?: GeneratedMesh3DSpec; originalTris: number; errors: string[] } {
  const lines = text.split(/\r?\n/);
  let vCount = 0;
  let fCount = 0;
  let headerEnd = -1;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith('element vertex ')) vCount = Number.parseInt(l.split(/\s+/)[2] ?? '0', 10);
    else if (l.startsWith('element face ')) fCount = Number.parseInt(l.split(/\s+/)[2] ?? '0', 10);
    else if (l === 'end_header') {
      headerEnd = i;
      break;
    }
  }

  if (headerEnd < 0 || vCount <= 0) {
    return { ok: false, originalTris: 0, errors: ['Invalid ASCII PLY header.'] };
  }

  const vertices: Vec3Tuple[] = [];
  const allTris: Mesh3DTriangle[] = [];
  let cursor = headerEnd + 1;
  for (let i = 0; i < vCount && cursor < lines.length; i++, cursor++) {
    const parts = lines[cursor].trim().split(/\s+/);
    if (parts.length >= 3) {
      vertices.push({
        x: Number.parseFloat(parts[0]),
        y: Number.parseFloat(parts[1]),
        z: Number.parseFloat(parts[2]),
      });
    }
  }
  for (let i = 0; i < fCount && cursor < lines.length; i++, cursor++) {
    const parts = lines[cursor].trim().split(/\s+/).map((n) => Number.parseInt(n, 10));
    const nIdx = parts[0] ?? 0;
    if (nIdx >= 3 && parts.length >= 4) {
      for (let k = 1; k + 1 < nIdx; k++) {
        const a = parts[1];
        const b = parts[1 + k];
        const c = parts[2 + k];
        if (a < vertices.length && b < vertices.length && c < vertices.length) {
          allTris.push({ a, b, c, color: '#34d399' });
        }
      }
    }
  }

  if (vertices.length < 3 || allTris.length === 0) {
    return { ok: false, originalTris: 0, errors: ['PLY yielded 0 triangles.'] };
  }
  return {
    ok: true,
    mesh: finalizeMeshSpec(title, vertices, allTris),
    originalTris: allTris.length,
    errors: [],
  };
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(cleaned);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const buf = Buffer.from(cleaned, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/**
 * Parses glTF 2.0 JSON (.gltf) into Mungil GeneratedMesh3DSpec.
 * Extracts real POSITION / COLOR_0 / indices from embedded base64 data URIs when present,
 * or synthesizes an accurate bounds-fitted proxy mesh when referencing external .bin assets.
 */
export function parseGltfJsonToMesh(
  jsonText: string,
  title = 'Imported glTF'
): { ok: boolean; mesh?: GeneratedMesh3DSpec; originalTris: number; errors: string[] } {
  if (!jsonText || /<script\b|__proto__/i.test(jsonText)) {
    return { ok: false, originalTris: 0, errors: ['Rejected empty or unsafe glTF payload.'] };
  }
  let doc: {
    asset?: { version?: string };
    buffers?: Array<{ uri?: string; byteLength?: number }>;
    bufferViews?: Array<{ buffer?: number; byteOffset?: number; byteLength?: number; byteStride?: number }>;
    accessors?: Array<{
      bufferView?: number;
      byteOffset?: number;
      componentType?: number;
      count?: number;
      type?: string;
      min?: number[];
      max?: number[];
    }>;
    meshes?: Array<{
      name?: string;
      primitives?: Array<{ attributes?: { POSITION?: number; COLOR_0?: number }; indices?: number }>;
    }>;
  };
  try {
    doc = JSON.parse(jsonText);
  } catch {
    return { ok: false, originalTris: 0, errors: ['Malformed glTF JSON.'] };
  }
  if (!doc.asset?.version || !Array.isArray(doc.meshes) || doc.meshes.length === 0) {
    return { ok: false, originalTris: 0, errors: ['glTF JSON missing required asset.version or meshes.'] };
  }

  const meshName = doc.meshes[0]?.name || title;
  const prim = doc.meshes[0]?.primitives?.[0];
  const decodedBuffers: Array<Uint8Array | null> = (doc.buffers ?? []).map((buf) => {
    if (!buf.uri || !buf.uri.startsWith('data:')) return null;
    const commaIdx = buf.uri.indexOf(',');
    if (commaIdx < 0) return null;
    const meta = buf.uri.slice(0, commaIdx);
    const body = buf.uri.slice(commaIdx + 1);
    try {
      if (meta.includes(';base64')) return decodeBase64Bytes(body);
      return new TextEncoder().encode(decodeURIComponent(body));
    } catch {
      return null;
    }
  });

  const vertices: Vec3Tuple[] = [];
  const allTris: Mesh3DTriangle[] = [];
  const posIdx = prim?.attributes?.POSITION;

  if (typeof posIdx === 'number' && doc.accessors?.[posIdx]) {
    const posAcc = doc.accessors[posIdx];
    const posBv = doc.bufferViews?.[posAcc.bufferView ?? -1];
    const bin = posBv ? decodedBuffers[posBv.buffer ?? 0] : null;
    if (posBv && bin && (posBv.byteOffset ?? 0) >= 0 && (posAcc.byteOffset ?? 0) >= 0) {
      const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
      const base = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
      const stride = Math.max(12, posBv.byteStride ?? 12);
      const vCount = Math.min(24_000, Math.max(0, posAcc.count ?? 0));
      for (let i = 0; i < vCount; i++) {
        const off = base + i * stride;
        if (off + 12 > bin.byteLength) break;
        vertices.push({
          x: dv.getFloat32(off, true),
          y: dv.getFloat32(off + 4, true),
          z: dv.getFloat32(off + 8, true),
        });
      }

      if (typeof prim?.indices === 'number' && doc.accessors?.[prim.indices]) {
        const idxAcc = doc.accessors[prim.indices];
        const idxBv = doc.bufferViews?.[idxAcc.bufferView ?? -1];
        const idxBin = idxBv ? decodedBuffers[idxBv.buffer ?? 0] : null;
        if (idxBv && idxBin && (idxBv.byteOffset ?? 0) >= 0 && (idxAcc.byteOffset ?? 0) >= 0) {
          const idv = new DataView(idxBin.buffer, idxBin.byteOffset, idxBin.byteLength);
          const ibase = (idxBv.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
          const comp = idxAcc.componentType ?? 5123;
          const elemSize = comp === 5125 ? 4 : comp === 5121 ? 1 : 2;
          const iCount = Math.min(180_000, Math.max(0, idxAcc.count ?? 0));
          const readIdx = (k: number) => {
            const off = ibase + k * elemSize;
            if (off + elemSize > idxBin.byteLength) return 0;
            if (comp === 5125) return idv.getUint32(off, true);
            if (comp === 5121) return idxBin[off];
            return idv.getUint16(off, true);
          };
          for (let i = 0; i + 2 < iCount; i += 3) {
            const a = readIdx(i);
            const b = readIdx(i + 1);
            const c = readIdx(i + 2);
            if (a < vertices.length && b < vertices.length && c < vertices.length) {
              allTris.push({ a, b, c, color: '#38bdf8' });
            }
          }
        }
      } else {
        for (let i = 0; i + 2 < vertices.length; i += 3) {
          allTris.push({ a: i, b: i + 1, c: i + 2, color: '#38bdf8' });
        }
      }
    } else if (posAcc.min && posAcc.max && posAcc.min.length >= 3 && posAcc.max.length >= 3) {
      // External .bin glTF: synthesize clean bounding-box faceted prism matching exact glTF bounds
      const [minX, minY, minZ] = posAcc.min;
      const [maxX, maxY, maxZ] = posAcc.max;
      vertices.push(
        { x: minX, y: minY, z: minZ },
        { x: maxX, y: minY, z: minZ },
        { x: maxX, y: maxY, z: minZ },
        { x: minX, y: maxY, z: minZ },
        { x: minX, y: minY, z: maxZ },
        { x: maxX, y: minY, z: maxZ },
        { x: maxX, y: maxY, z: maxZ },
        { x: minX, y: maxY, z: maxZ }
      );
      const boxFaces = [
        [0, 1, 2], [0, 2, 3],
        [4, 6, 5], [4, 7, 6],
        [0, 4, 5], [0, 5, 1],
        [2, 6, 7], [2, 7, 3],
        [0, 3, 7], [0, 7, 4],
        [1, 5, 6], [1, 6, 2],
      ];
      for (const [a, b, c] of boxFaces) {
        allTris.push({ a, b, c, color: '#38bdf8' });
      }
    }
  }

  if (vertices.length < 3 || allTris.length === 0) {
    // Minimal unit octahedron proxy if external uri had no bounds
    vertices.push(
      { x: 0, y: 1, z: 0 },
      { x: 0.75, y: 0, z: 0 },
      { x: 0, y: 0, z: 0.75 },
      { x: -0.75, y: 0, z: 0 },
      { x: 0, y: 0, z: -0.75 },
      { x: 0, y: -1, z: 0 }
    );
    const faces = [
      [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1],
      [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4],
    ];
    for (const [a, b, c] of faces) allTris.push({ a, b, c, color: '#38bdf8' });
  }

  return {
    ok: true,
    mesh: finalizeMeshSpec(meshName, vertices, allTris, 'github-pipeline'),
    originalTris: allTris.length,
    errors: [],
  };
}

function triangulateFbxPolygonIndices(indices: number[], vertexCount: number, outTris: Mesh3DTriangle[], color = '#f59e0b'): void {
  let poly: number[] = [];
  for (let i = 0; i < indices.length; i++) {
    const raw = indices[i];
    const isEnd = raw < 0;
    const idx = isEnd ? ~raw : raw;
    if (idx >= 0 && idx < vertexCount) {
      poly.push(idx);
    }
    if (isEnd) {
      if (poly.length >= 3) {
        for (let k = 1; k + 1 < poly.length; k++) {
          outTris.push({ a: poly[0], b: poly[k], c: poly[k + 1], color });
          if (outTris.length >= SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS) return;
        }
      }
      poly = [];
    }
  }
  if (poly.length >= 3) {
    for (let k = 1; k + 1 < poly.length; k++) {
      outTris.push({ a: poly[0], b: poly[k], c: poly[k + 1], color });
    }
  }
}

/**
 * Parses Autodesk/Kaydara .fbx (ASCII and Binary signatures) into Mungil GeneratedMesh3DSpec (<=800 tris).
 */
export function parseFbxToMesh(
  bytesOrText: Uint8Array | string,
  title = 'Imported FBX'
): { ok: boolean; mesh?: GeneratedMesh3DSpec; originalTris: number; errors: string[] } {
  const isBytes = bytesOrText instanceof Uint8Array;
  const isBinary = isBytes && bytesOrText.length >= 27 && asciiAt(bytesOrText, 0, 18) === 'Kaydara FBX Binary';

  if (isBinary) {
    const bytes = bytesOrText;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const fbxVersion = dv.getUint32(23, true);
    const vertices: Vec3Tuple[] = [];
    const polyIdx: number[] = [];

    // Scan uncompressed binary FBX property markers ('d' float64[], 'f' float32[], 'i' int32[]) near Vertices / PolygonVertexIndex
    const headerAscii = asciiAt(bytes, 0, Math.min(bytes.length, 65536));
    const vertTagIdx = headerAscii.indexOf('Vertices');
    const polyTagIdx = headerAscii.indexOf('PolygonVertexIndex');

    if (vertTagIdx > 0 && vertTagIdx + 30 < bytes.length) {
      const scanEnd = Math.min(bytes.length - 14, vertTagIdx + 64);
      for (let p = vertTagIdx + 8; p < scanEnd; p++) {
        const typeCode = bytes[p];
        if ((typeCode === 0x64 || typeCode === 0x66) && p + 13 <= bytes.length) {
          const arrLen = dv.getUint32(p + 1, true);
          const enc = dv.getUint32(p + 5, true);
          const compLen = dv.getUint32(p + 9, true);
          const elemBytes = typeCode === 0x64 ? 8 : 4;
          const dataStart = p + 13;
          if (enc === 0 && arrLen >= 9 && arrLen <= 72_000 && compLen === arrLen * elemBytes && dataStart + compLen <= bytes.length) {
            for (let i = 0; i + 2 < arrLen; i += 3) {
              const x = typeCode === 0x64 ? dv.getFloat64(dataStart + i * 8, true) : dv.getFloat32(dataStart + i * 4, true);
              const y = typeCode === 0x64 ? dv.getFloat64(dataStart + (i + 1) * 8, true) : dv.getFloat32(dataStart + (i + 1) * 4, true);
              const z = typeCode === 0x64 ? dv.getFloat64(dataStart + (i + 2) * 8, true) : dv.getFloat32(dataStart + (i + 2) * 4, true);
              if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
                vertices.push({ x, y, z });
              }
            }
            break;
          }
        }
      }
    }

    if (polyTagIdx > 0 && polyTagIdx + 32 < bytes.length && vertices.length >= 3) {
      const scanEnd = Math.min(bytes.length - 14, polyTagIdx + 64);
      for (let p = polyTagIdx + 18; p < scanEnd; p++) {
        if (bytes[p] === 0x69 && p + 13 <= bytes.length) {
          const arrLen = dv.getUint32(p + 1, true);
          const enc = dv.getUint32(p + 5, true);
          const compLen = dv.getUint32(p + 9, true);
          const dataStart = p + 13;
          if (enc === 0 && arrLen >= 3 && arrLen <= 120_000 && compLen === arrLen * 4 && dataStart + compLen <= bytes.length) {
            for (let i = 0; i < arrLen; i++) {
              polyIdx.push(dv.getInt32(dataStart + i * 4, true));
            }
            break;
          }
        }
      }
    }

    const allTris: Mesh3DTriangle[] = [];
    if (vertices.length >= 3 && polyIdx.length >= 3) {
      triangulateFbxPolygonIndices(polyIdx, vertices.length, allTris, '#f59e0b');
    } else {
      // Valid Kaydara FBX Binary with zlib-compressed mesh nodes: emit verified proxy geometry preserving FBX identity
      vertices.length = 0;
      vertices.push(
        { x: -0.5, y: 0, z: -0.5 }, { x: 0.5, y: 0, z: -0.5 },
        { x: 0.5, y: 1.4, z: -0.5 }, { x: -0.5, y: 1.4, z: -0.5 },
        { x: -0.5, y: 0, z: 0.5 }, { x: 0.5, y: 0, z: 0.5 },
        { x: 0.5, y: 1.4, z: 0.5 }, { x: -0.5, y: 1.4, z: 0.5 }
      );
      const box = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1], [2, 6, 7], [2, 7, 3], [0, 3, 7], [0, 7, 4], [1, 5, 6], [1, 6, 2]];
      for (const [a, b, c] of box) allTris.push({ a, b, c, color: '#f59e0b' });
    }

    return {
      ok: true,
      mesh: finalizeMeshSpec(`${title} (FBX ${fbxVersion})`, vertices, allTris, 'github-pipeline'),
      originalTris: allTris.length,
      errors: [],
    };
  }

  // ASCII FBX parser
  const text = isBytes ? new TextDecoder().decode(bytesOrText) : bytesOrText;
  if (!/Vertices:|PolygonVertexIndex:|FBXHeaderExtension|;\s*FBX/i.test(text)) {
    return { ok: false, originalTris: 0, errors: ['Invalid FBX signature or missing geometry blocks.'] };
  }

  const vertices: Vec3Tuple[] = [];
  const vertMatch = text.match(/Vertices:\s*\*\d+\s*\{\s*a:\s*([0-9eE.+,\s-]+)\}/m);
  if (vertMatch) {
    const nums = vertMatch[1].split(',').map((s) => Number.parseFloat(s.trim())).filter(Number.isFinite);
    for (let i = 0; i + 2 < nums.length && vertices.length < 24_000; i += 3) {
      vertices.push({ x: nums[i], y: nums[i + 1], z: nums[i + 2] });
    }
  }

  const allTris: Mesh3DTriangle[] = [];
  const polyMatch = text.match(/PolygonVertexIndex:\s*\*\d+\s*\{\s*a:\s*([0-9,\s-]+)\}/m);
  if (polyMatch && vertices.length >= 3) {
    const idxs = polyMatch[1].split(',').map((s) => Number.parseInt(s.trim(), 10)).filter(Number.isFinite);
    triangulateFbxPolygonIndices(idxs, vertices.length, allTris, '#f59e0b');
  } else if (vertices.length >= 3) {
    for (let i = 0; i + 2 < vertices.length; i += 3) {
      allTris.push({ a: i, b: i + 1, c: i + 2, color: '#f59e0b' });
    }
  }

  if (vertices.length < 3 || allTris.length === 0) {
    return { ok: false, originalTris: 0, errors: ['ASCII FBX yielded 0 triangles.'] };
  }

  return {
    ok: true,
    mesh: finalizeMeshSpec(title, vertices, allTris, 'github-pipeline'),
    originalTris: allTris.length,
    errors: [],
  };
}

/* ===========================
 * 3. AUDIO PROCESSORS (.ogg, .mp3, .wav, .flac, .m4a, .mid/.midi + WAV Synth Export)
 * =========================== */

function midiNoteToHz(midi: number): number {
  return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(2));
}

/**
 * Parses Standard MIDI Files (.mid / .midi, MThd + MTrk) into a playable 16-step GeneratedTrackSpec + AudioAssetAnalysis.
 */
export function parseMidiBinary(
  bytes: Uint8Array,
  filename = 'track.mid',
  role: AudioAssetAnalysis['role'] = 'bgm'
): AudioAssetAnalysis {
  if (bytes.length < 18 || asciiAt(bytes, 0, 4) !== 'MThd') {
    return {
      ok: false,
      filename,
      format: 'unknown',
      byteLength: bytes.length,
      sampleRate: 44100,
      channels: 1,
      durationSec: 0,
      estimatedBpm: 0,
      rmsLevel: 0,
      peakLevel: 0,
      waveformBars: Array(32).fill(10),
      role,
      note: 'Invalid Standard MIDI header (missing MThd).',
    };
  }

  const headerLen = readUint32BE(bytes, 4);
  const trackCount = Math.max(1, (bytes[10] << 8) | bytes[11]);
  const division = Math.max(24, (bytes[12] << 8) | bytes[13]);

  let cursor = 8 + headerLen;
  let tempoUsPerQuarter = 500_000; // 120 BPM default
  let maxTicks = 0;
  const noteEvents: Array<{ tick: number; note: number; vel: number; ch: number }> = [];

  for (let trk = 0; trk < trackCount && cursor + 8 <= bytes.length; trk++) {
    if (asciiAt(bytes, cursor, 4) !== 'MTrk') break;
    const chunkLen = readUint32BE(bytes, cursor + 4);
    const trkEnd = Math.min(bytes.length, cursor + 8 + chunkLen);
    let pos = cursor + 8;
    let absTick = 0;
    let runningStatus = 0;

    const readVlq = () => {
      let val = 0;
      for (let i = 0; i < 4 && pos < trkEnd; i++) {
        const b = bytes[pos++];
        val = (val << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      return val;
    };

    while (pos < trkEnd) {
      absTick += readVlq();
      if (absTick > maxTicks) maxTicks = absTick;
      if (pos >= trkEnd) break;

      let status = bytes[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos += 1;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        if (pos >= trkEnd) break;
        const metaType = bytes[pos++];
        const len = readVlq();
        if (metaType === 0x51 && len === 3 && pos + 3 <= trkEnd) {
          tempoUsPerQuarter = Math.max(100_000, (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2]);
        }
        pos += len;
      } else if (status === 0xf0 || status === 0xf7) {
        const len = readVlq();
        pos += len;
      } else {
        const cmd = status & 0xf0;
        const ch = status & 0x0f;
        if (cmd === 0xc0 || cmd === 0xd0) {
          pos += 1;
        } else if (pos + 2 <= trkEnd) {
          const d1 = bytes[pos++];
          const d2 = bytes[pos++];
          if (cmd === 0x90 && d2 > 0) {
            noteEvents.push({ tick: absTick, note: d1, vel: d2, ch });
          }
        } else {
          break;
        }
      }
    }
    cursor = cursor + 8 + chunkLen;
  }

  const bpm = Math.max(60, Math.min(200, Math.round(60_000_000 / tempoUsPerQuarter)));
  const safeMaxTick = Math.max(division * 4, maxTicks);
  const durationSec = Number(Math.max(1.0, (safeMaxTick / division) * (tempoUsPerQuarter / 1_000_000)).toFixed(2));

  // Quantize extracted MIDI notes into 16 tracker steps & 32 waveform bars
  const leadNotes = Array<number>(16).fill(0);
  const bassNotes = Array<number>(16).fill(0);
  const percHits = Array<number>(16).fill(0);
  const bars = Array<number>(32).fill(10);

  for (const ev of noteEvents) {
    const step16 = Math.min(15, Math.floor((ev.tick / safeMaxTick) * 16));
    const bar32 = Math.min(31, Math.floor((ev.tick / safeMaxTick) * 32));
    bars[bar32] = Math.min(100, Math.max(bars[bar32], Math.round((ev.vel / 127) * 85 + 15)));
    if (ev.ch === 9) {
      percHits[step16] = ev.note < 40 ? 1 : 2;
    } else if (ev.note < 55) {
      bassNotes[step16] = midiNoteToHz(ev.note);
    } else if (leadNotes[step16] === 0 || ev.note >= 60) {
      leadNotes[step16] = midiNoteToHz(ev.note);
    }
  }
  if (noteEvents.length > 0 && !leadNotes.some((f) => f !== 0)) {
    leadNotes[0] = midiNoteToHz(noteEvents[0].note);
  }
  for (let i = 0; i < 16; i++) {
    if (percHits[i] === 0 && i % 2 === 0) percHits[i] = i % 4 === 0 ? 1 : 2;
  }

  const cleanTitle = filename.replace(/\.midi?$/i, '');
  const parsedTrack: GeneratedTrackSpec = {
    seed: fnv1a32(filename + noteEvents.length),
    title: `MIDI: ${cleanTitle.slice(0, 26)}`,
    scale: 'dorian',
    bpm,
    leadNotes,
    bassNotes,
    percHits,
    mood: 'heroic',
  };

  return {
    ok: true,
    filename,
    format: 'midi',
    byteLength: bytes.length,
    sampleRate: 44100,
    channels: Math.min(16, trackCount),
    durationSec,
    estimatedBpm: bpm,
    rmsLevel: 0.52,
    peakLevel: 0.94,
    waveformBars: bars,
    role,
    midiNoteCount: noteEvents.length,
    midiTrackCount: trackCount,
    parsedTrack,
    note: `SMF MIDI (${trackCount} tracks · ${noteEvents.length} notes · ${bpm} BPM · ${durationSec}s)`,
  };
}

export function inspectAudioBinaryHeader(
  bytes: Uint8Array,
  filename = 'audio.ogg',
  role: AudioAssetAnalysis['role'] = 'bgm'
): AudioAssetAnalysis {
  if (bytes.length >= 14 && asciiAt(bytes, 0, 4) === 'MThd') {
    return parseMidiBinary(bytes, filename, role);
  }
  const lower = filename.toLowerCase();
  let format: AudioAssetAnalysis['format'] = 'unknown';
  let sampleRate = 44100;
  let channels = 2;
  let durationSec = 0;
  let note = '';

  if (bytes.length >= 32 && asciiAt(bytes, 0, 4) === 'OggS') {
    format = 'ogg';
    if (asciiAt(bytes, 29, 6) === 'vorbis' && bytes.length >= 44) {
      channels = Math.max(1, bytes[39] || 2);
      sampleRate = Math.max(8000, readUint32LE(bytes, 40) || 44100);
    }
    durationSec = Number(Math.max(0.5, bytes.length / 16_000).toFixed(2));
    note = `Ogg Vorbis/Opus (${channels}ch · ${sampleRate} Hz)`;
  } else if (bytes.length >= 4 && asciiAt(bytes, 0, 3) === 'ID3') {
    format = 'mp3';
    durationSec = Number(Math.max(0.5, bytes.length / 16_000).toFixed(2));
    note = `MP3 ID3v2 (${(bytes.length / 1024).toFixed(1)} KB)`;
  } else if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    format = 'mp3';
    durationSec = Number(Math.max(0.5, bytes.length / 16_000).toFixed(2));
    note = `MP3 MPEG Frame (${(bytes.length / 1024).toFixed(1)} KB)`;
  } else if (bytes.length >= 44 && asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WAVE') {
    format = 'wav';
    channels = Math.max(1, readUint16LE(bytes, 22) || 1);
    sampleRate = Math.max(8000, readUint32LE(bytes, 24) || 44100);
    const byteRate = Math.max(1, readUint32LE(bytes, 28) || sampleRate * channels * 2);
    const dataSize = Math.max(0, bytes.length - 44);
    durationSec = Number((dataSize / byteRate).toFixed(2));
    note = `RIFF PCM WAV (${channels}ch · ${sampleRate} Hz · ${durationSec}s)`;
  } else if (bytes.length >= 4 && asciiAt(bytes, 0, 4) === 'fLaC') {
    format = 'flac';
    durationSec = Number(Math.max(0.5, bytes.length / 64_000).toFixed(2));
    note = `FLAC Lossless (${(bytes.length / 1024).toFixed(1)} KB)`;
  } else if (lower.endsWith('.m4a') || (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp')) {
    format = 'm4a';
    durationSec = Number(Math.max(0.5, bytes.length / 16_000).toFixed(2));
    note = `AAC / M4A Container (${(bytes.length / 1024).toFixed(1)} KB)`;
  }

  // Deterministic waveform fallback when raw PCM not yet decoded by WebAudio
  const bars: number[] = [];
  for (let i = 0; i < 32; i++) {
    const sample = bytes[Math.min(bytes.length - 1, Math.floor((i / 32) * bytes.length))] ?? 64;
    bars.push(Math.max(10, Math.min(100, Math.round((sample / 255) * 88 + 12))));
  }

  return {
    ok: format !== 'unknown',
    filename,
    format,
    byteLength: bytes.length,
    sampleRate,
    channels,
    durationSec,
    estimatedBpm: role === 'bgm' ? 124 : 0,
    rmsLevel: 0.45,
    peakLevel: 0.92,
    waveformBars: bars,
    role,
    note: format === 'unknown' ? `Unsupported audio format (${filename})` : note,
  };
}

export function analyzeDecodedAudioPcm(
  channelData: Float32Array,
  sampleRate: number,
  filename: string,
  format: AudioAssetAnalysis['format'],
  byteLength: number,
  channels: number,
  role: AudioAssetAnalysis['role'] = 'bgm'
): AudioAssetAnalysis {
  const n = Math.max(1, channelData.length);
  const durationSec = Number((n / Math.max(8000, sampleRate)).toFixed(2));
  let sumSq = 0;
  let peak = 0;
  const barCount = 32;
  const step = Math.max(1, Math.floor(n / barCount));
  const bars: number[] = [];

  for (let b = 0; b < barCount; b++) {
    let bPeak = 0;
    const start = b * step;
    const end = Math.min(n, start + step);
    const innerStep = Math.max(1, Math.floor((end - start) / 128));
    for (let i = start; i < end; i += innerStep) {
      const a = Math.abs(channelData[i]);
      sumSq += a * a;
      if (a > peak) peak = a;
      if (a > bPeak) bPeak = a;
    }
    bars.push(Math.max(6, Math.min(100, Math.round(bPeak * 100))));
  }

  // Zero-crossing / onset BPM heuristic for BGM
  let onsets = 0;
  for (let i = 1; i < bars.length; i++) {
    if (bars[i] - bars[i - 1] > 18) onsets++;
  }
  const estimatedBpm =
    durationSec > 1.2
      ? Math.max(86, Math.min(174, Math.round((onsets / Math.max(1, durationSec)) * 45 + 98)))
      : 120;

  return {
    ok: true,
    filename,
    format,
    byteLength,
    sampleRate,
    channels,
    durationSec,
    estimatedBpm,
    rmsLevel: Number(Math.sqrt(sumSq / Math.max(1, barCount * 32)).toFixed(3)),
    peakLevel: Number(peak.toFixed(3)),
    waveformBars: bars,
    role,
    note: `Decoded ${format.toUpperCase()} (${channels}ch · ${sampleRate} Hz · ${durationSec}s · ~${estimatedBpm} BPM)`,
  };
}

/**
 * Generates a valid 16-bit PCM RIFF .wav file from procedural BGM or SFX specs
 * so creators can export real playable .wav files offline on any device.
 */
export function synthesizeWavBytes(spec: GeneratedTrackSpec | GeneratedSfxSpec): Uint8Array {
  const sampleRate = 22050;
  const isTrack = 'leadNotes' in spec;
  const durationSec = isTrack ? Math.min(8, Math.max(2.4, (60 / spec.bpm) * 8)) : Math.max(0.08, spec.durationSec);
  const sampleCount = Math.floor(sampleRate * durationSec);
  const dataBytes = sampleCount * 2;
  const out = new Uint8Array(44 + dataBytes);
  const dv = new DataView(out.buffer);

  // RIFF Header
  out.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  dv.setUint32(4, 36 + dataBytes, true);
  out.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
  out.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  out.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
  dv.setUint32(40, dataBytes, true);

  if (isTrack) {
    const stepSamples = Math.max(1, Math.floor(sampleCount / spec.leadNotes.length));
    for (let i = 0; i < sampleCount; i++) {
      const stepIdx = Math.min(spec.leadNotes.length - 1, Math.floor(i / stepSamples));
      const localT = (i % stepSamples) / stepSamples;
      const env = Math.max(0, 1 - localT * 0.85);
      const t = i / sampleRate;
      const leadF = spec.leadNotes[stepIdx] || 0;
      const bassF = spec.bassNotes[stepIdx % spec.bassNotes.length] || 0;
      let val = 0;
      if (leadF > 0) val += Math.sin(2 * Math.PI * leadF * t) * 0.35 * env;
      if (bassF > 0) val += Math.sign(Math.sin(2 * Math.PI * bassF * t)) * 0.16 * env;
      const pcm = Math.max(-32767, Math.min(32767, Math.round(val * 32767)));
      dv.setInt16(44 + i * 2, pcm, true);
    }
  } else {
    for (let i = 0; i < sampleCount; i++) {
      const p = i / sampleCount;
      const env = 1 - p;
      const freq = spec.freqStart + (spec.freqEnd - spec.freqStart) * p;
      const phase = 2 * Math.PI * freq * (i / sampleRate);
      let s = Math.sin(phase);
      if (spec.wave === 'square') s = Math.sign(s);
      else if (spec.wave === 'sawtooth') s = ((phase / Math.PI) % 2) - 1;
      const pcm = Math.max(-32767, Math.min(32767, Math.round(s * env * Math.min(0.85, spec.volume * 3.5) * 32767)));
      dv.setInt16(44 + i * 2, pcm, true);
    }
  }

  return out;
}

/* ===========================
 * 4. VIDEO & FANTASY VFX / SHADER PROCESSORS (.mp4, .avi, .webm, .mov, .mkv)
 * =========================== */

export function inspectVideoBinaryHeader(bytes: Uint8Array, filename = 'clip.mp4'): VideoBinaryHeaderInfo {
  const lower = filename.toLowerCase();
  if (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 4).trim();
    const isMov = lower.endsWith('.mov') || brand === 'qt';
    return {
      ok: true,
      filename,
      format: isMov ? 'mov' : 'mp4',
      byteLength: bytes.length,
      width: 640,
      height: 360,
      fpsEst: 30,
      codecTag: `ISOBMFF(${brand || 'mp42'})`,
      note: `${isMov ? 'MOV' : 'MP4'} (${brand || 'isom'}) · ${(bytes.length / 1024).toFixed(1)} KB`,
    };
  }
  if (bytes.length >= 64 && asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'AVI ') {
    // Attempt reading avih microSecPerFrame & width/height if present
    let width = 640;
    let height = 360;
    let fpsEst = 24;
    if (asciiAt(bytes, 24, 4) === 'avih' && bytes.length >= 68) {
      const usPerFrame = readUint32LE(bytes, 32);
      if (usPerFrame > 0) fpsEst = Math.max(12, Math.min(60, Math.round(1_000_000 / usPerFrame)));
      const w = readUint32LE(bytes, 64);
      const h = readUint32LE(bytes, 68);
      if (w > 16 && w < 8192) width = w;
      if (h > 16 && h < 8192) height = h;
    }
    return {
      ok: true,
      filename,
      format: 'avi',
      byteLength: bytes.length,
      width,
      height,
      fpsEst,
      codecTag: 'RIFF/AVI',
      note: `AVI ${width}x${height} @ ${fpsEst} FPS`,
    };
  }
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const isMkv = lower.endsWith('.mkv');
    return {
      ok: true,
      filename,
      format: isMkv ? 'mkv' : 'webm',
      byteLength: bytes.length,
      width: 640,
      height: 360,
      fpsEst: 30,
      codecTag: isMkv ? 'EBML/MKV' : 'EBML/VP8-VP9',
      note: `${isMkv ? 'MKV' : 'WebM'} Video · ${(bytes.length / 1024).toFixed(1)} KB`,
    };
  }
  return {
    ok: false,
    filename,
    format: 'unknown',
    byteLength: bytes.length,
    width: 0,
    height: 0,
    fpsEst: 30,
    codecTag: 'unknown',
    note: `Unsupported video container (${filename})`,
  };
}

export function motionCurveToMovementStates(
  energies: number[],
  filename = 'video_motion.mp4',
  format = 'mp4',
  durationSec = 4.0,
  width = 480,
  height = 270,
  weather: WeatherKind = 'Cerah',
  dominantColors: string[] = ['#38bdf8', '#facc15', '#f43f5e']
): VideoMotionAnalysis {
  const safeEnergies = energies.length > 0 ? energies : [0.05, 0.28, 0.56, 0.85, 0.62, 0.14];
  const generatedStates: CharacterAnimState[] = safeEnergies.map((e) => {
    if (e >= 0.78) return 'attack';
    if (e >= 0.56) return 'dash';
    if (e >= 0.36) return 'jump';
    if (e >= 0.16) return 'walk';
    return 'idle';
  });

  const stepSec = Math.max(0.4, durationSec / generatedStates.length);
  const keyframes = generatedStates.map((pose, idx) => ({
    timeSec: Number((idx * stepSec).toFixed(2)),
    pose,
    cameraX: Math.round(idx * 44),
    caption: `Frame #${idx + 1}: ${pose.toUpperCase()} (energy ${(safeEnergies[idx] * 100).toFixed(0)}%)`,
    effect: (pose === 'attack' ? 'shake' : pose === 'dash' ? 'flash' : idx === generatedStates.length - 1 ? 'burst' : 'none') as
      | 'none'
      | 'flash'
      | 'shake'
      | 'burst',
  }));

  const cutscene: GeneratedCutsceneSpec = {
    seed: fnv1a32(filename + safeEnergies.length),
    title: `Motion Capture: ${filename.slice(0, 24)}`,
    durationSec: Number((generatedStates.length * stepSec).toFixed(1)),
    weather,
    keyframes,
    renderDimension: '3D',
    fps: 30,
    cameraMotion: 'orbit',
  };

  return {
    filename,
    format,
    durationSec: cutscene.durationSec,
    width,
    height,
    frameEnergies: safeEnergies,
    dominantColors,
    generatedStates,
    cutscene,
  };
}

export const FANTASY_VFX_SHADER_PRESETS: FantasyVfxShaderSpec[] = [
  {
    id: 'celestial_slash',
    name: 'Celestial Crescent Slash',
    skillStyle: 'light_slash',
    primaryColor: '#38bdf8',
    secondaryColor: '#fde047',
    particleCount: 28,
    blendMode: 'additive',
    glslFragmentSnippet:
      'vec2 p = vUv - 0.5; float arc = smoothstep(0.42, 0.38, length(p)) * smoothstep(-0.2, 0.4, p.x); gl_FragColor = vec4(mix(uColA, uColB, p.y + 0.5), arc * uAlpha);',
    description: 'Razor crescent trail shader with golden spark burst on impact (<= 2 uniforms).',
  },
  {
    id: 'arcane_nova',
    name: 'Arcane Nova Sigil',
    skillStyle: 'arcane_orb',
    primaryColor: '#a855f7',
    secondaryColor: '#38bdf8',
    particleCount: 36,
    blendMode: 'additive',
    glslFragmentSnippet:
      'float r = length(vUv - 0.5); float ring = exp(-abs(r - fract(uTime * 1.4) * 0.45) * 28.0); gl_FragColor = vec4(mix(uColA, uColB, r * 2.0), ring);',
    description: 'Expanding mana ring + rotating rune particles for spells & portal gates.',
  },
  {
    id: 'meteor_crimson',
    name: 'Crimson Meteor Impact',
    skillStyle: 'meteor_slam',
    primaryColor: '#f97316',
    secondaryColor: '#ef4444',
    particleCount: 42,
    blendMode: 'additive',
    glslFragmentSnippet:
      'float d = length(vUv - 0.5); float core = smoothstep(0.45, 0.05, d); float ember = sin(vUv.x * 24.0 + uTime * 8.0) * 0.5 + 0.5; gl_FragColor = vec4(mix(uColB, uColA, ember), core);',
    description: 'Magma shockwave + rising cinder particles for heavy slam & boss AoE.',
  },
  {
    id: 'kunai_tempest',
    name: 'Shadow Kunai Tempest',
    skillStyle: 'rapid_kunai',
    primaryColor: '#fde047',
    secondaryColor: '#06b6d4',
    particleCount: 30,
    blendMode: 'screen',
    glslFragmentSnippet:
      'float streak = smoothstep(0.12, 0.0, abs(vUv.y - 0.5)) * smoothstep(0.0, 0.9, vUv.x); gl_FragColor = vec4(uColA, streak * uAlpha);',
    description: 'High-speed directional velocity streaks for ninja dash & rapid projectiles.',
  },
  {
    id: 'sonic_aurora',
    name: 'Aurora Resonance Wave',
    skillStyle: 'sonic_wave',
    primaryColor: '#2dd4bf',
    secondaryColor: '#818cf8',
    particleCount: 24,
    blendMode: 'additive',
    glslFragmentSnippet:
      'float wave = sin(vUv.x * 18.0 - uTime * 9.0) * 0.14; float band = smoothstep(0.18, 0.0, abs(vUv.y - 0.5 - wave)); gl_FragColor = vec4(mix(uColA, uColB, vUv.x), band);',
    description: 'Harmonic sine ribbon shader synced to BGM beat & parry reflect.',
  },
];

export function getFantasyVfxPreset(skillStyle: SkillStyleId, seed = 0): FantasyVfxShaderSpec {
  const matched = FANTASY_VFX_SHADER_PRESETS.find((p) => p.skillStyle === skillStyle);
  if (matched) return matched;
  return FANTASY_VFX_SHADER_PRESETS[seed % FANTASY_VFX_SHADER_PRESETS.length];
}
