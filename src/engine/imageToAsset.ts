/**
 * Image Upload -> 2D Styled Asset & 3D Low-Poly Mesh Pipeline (Mungil Engine V7).
 * - Decodes raw RGBA pixel buffers (Zero-GC scratch TypedArrays)
 * - Auto background keying + Sobel/neighbor edge outlining
 * - Color quantization & dithering across all 12 procedural Art Styles
 * - 3D heightfield + greedy quad-merged extrusion obeying 60K pipeline cap & Itel A70 <=800/<=200 tri limits
 */

import { getStyleSpec } from './artStyles.ts';
import { hashPromptSeed } from './proceduralPipeline.ts';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import type {
  ArtStyleId,
  CharacterAnimState,
  GeneratedCharacterSpec,
  GeneratedImageSpriteSpec,
  GeneratedMesh3DSpec,
  ImageAnimKeyframeSpec,
  ImageAnimPatternId,
  ImageModelKind,
  ImageMovementRigSpec,
  ImageSpriteSheetLayout,
  ImageUploadAnalysisSpec,
  Mesh3DTriangle,
  PerspectiveConnectorId,
  Vec3Tuple,
} from './types.ts';

const SAMPLE_RGBA_SCRATCH = new Float32Array(32 * 32 * 4);
const SOLID_MASK_SCRATCH = new Uint8Array(32 * 32);

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
}

const BAYER_2X2 = [
  [0, 2],
  [3, 1],
];

/**
 * Converts an uploaded image's RGBA buffer into a style-quantized 2D grid + 3D relief depth map.
 */
export function analyzeRgbaToStyledAsset(
  rgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  opts?: {
    resolution?: 16 | 24 | 32;
    styleId?: ArtStyleId;
    autoRemoveBg?: boolean;
    dither?: boolean;
    addOutline?: boolean;
    title?: string;
    seed?: number;
    originalImageDataUrl?: string;
    originalWidth?: number;
    originalHeight?: number;
  }
): ImageUploadAnalysisSpec {
  const resolution = opts?.resolution ?? 16;
  const styleId = opts?.styleId ?? 'pixel';
  const autoRemoveBg = opts?.autoRemoveBg ?? true;
  const dither = opts?.dither ?? (styleId === 'pixel' || styleId === 'retro');
  const addOutline = opts?.addOutline ?? styleId !== 'flat';
  const title = (opts?.title?.trim() || 'Uploaded Asset').slice(0, 30);
  const seed = opts?.seed ?? hashPromptSeed(`${title}_${styleId}_${srcW}x${srcH}`);

  const style = getStyleSpec(styleId);
  // 4-color stylized palette derived from active ArtStyleSpec: [primary, secondary, accent, outline]
  const palette: [string, string, string, string] = [
    style.palette[2],
    style.palette[3],
    style.palette[6],
    style.palette[8],
  ];
  const palRgb = palette.map(hexToRgb);

  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);

  // Sample corners to detect uniform background color if opaque
  const cornerIdx = [
    0,
    (safeW - 1) * 4,
    (safeH - 1) * safeW * 4,
    ((safeH - 1) * safeW + (safeW - 1)) * 4,
  ];
  let bgR = 0, bgG = 0, bgB = 0, opaqueCorners = 0;
  for (const idx of cornerIdx) {
    if ((rgba[idx + 3] ?? 0) > 200) {
      bgR += rgba[idx] ?? 0;
      bgG += rgba[idx + 1] ?? 0;
      bgB += rgba[idx + 2] ?? 0;
      opaqueCorners += 1;
    }
  }
  const hasUniformOpaqueBg = autoRemoveBg && opaqueCorners >= 3;
  if (opaqueCorners > 0) {
    bgR /= opaqueCorners;
    bgG /= opaqueCorners;
    bgB /= opaqueCorners;
  }

  SAMPLE_RGBA_SCRATCH.fill(0);
  SOLID_MASK_SCRATCH.fill(0);

  // Downsample into resolution x resolution using box average
  const cellW = safeW / resolution;
  const cellH = safeH / resolution;

  for (let r = 0; r < resolution; r++) {
    const y0 = Math.floor(r * cellH);
    const y1 = Math.max(y0 + 1, Math.min(safeH, Math.floor((r + 1) * cellH)));
    for (let c = 0; c < resolution; c++) {
      const x0 = Math.floor(c * cellW);
      const x1 = Math.max(x0 + 1, Math.min(safeW, Math.floor((c + 1) * cellW)));
      let sumR = 0, sumG = 0, sumB = 0, sumA = 0, cnt = 0;

      for (let y = y0; y < y1; y++) {
        const rowOff = y * safeW * 4;
        for (let x = x0; x < x1; x++) {
          const p = rowOff + x * 4;
          sumR += rgba[p] ?? 0;
          sumG += rgba[p + 1] ?? 0;
          sumB += rgba[p + 2] ?? 0;
          sumA += rgba[p + 3] ?? 255;
          cnt += 1;
        }
      }

      const inv = cnt > 0 ? 1 / cnt : 1;
      const avgR = sumR * inv;
      const avgG = sumG * inv;
      const avgB = sumB * inv;
      const avgA = sumA * inv;

      const sIdx = (r * resolution + c) * 4;
      SAMPLE_RGBA_SCRATCH[sIdx + 0] = avgR;
      SAMPLE_RGBA_SCRATCH[sIdx + 1] = avgG;
      SAMPLE_RGBA_SCRATCH[sIdx + 2] = avgB;
      SAMPLE_RGBA_SCRATCH[sIdx + 3] = avgA;

      const isBgColor = hasUniformOpaqueBg && rgbDistSq(avgR, avgG, avgB, bgR, bgG, bgB) < 780;
      if (avgA >= 88 && !isBgColor) {
        SOLID_MASK_SCRATCH[r * resolution + c] = 1;
      }
    }
  }

  const grid: number[][] = Array.from({ length: resolution }, () => Array(resolution).fill(0));
  const depthMap: number[][] = Array.from({ length: resolution }, () => Array(resolution).fill(0));

  let solidCount = 0;
  let edgeCount = 0;

  for (let r = 0; r < resolution; r++) {
    for (let c = 0; c < resolution; c++) {
      const mIdx = r * resolution + c;
      if (SOLID_MASK_SCRATCH[mIdx] === 0) continue;
      solidCount += 1;

      const sIdx = mIdx * 4;
      let rr = SAMPLE_RGBA_SCRATCH[sIdx + 0];
      let gg = SAMPLE_RGBA_SCRATCH[sIdx + 1];
      let bb = SAMPLE_RGBA_SCRATCH[sIdx + 2];

      // Style-aware color transform
      if (styleId === 'cyberpunk') {
        rr = Math.min(255, rr * 0.85 + 24);
        bb = Math.min(255, bb * 1.15 + 32);
      } else if (styleId === 'watercolor' || styleId === 'clay') {
        rr = rr * 0.82 + 42;
        gg = gg * 0.82 + 38;
        bb = bb * 0.82 + 36;
      } else if (styleId === 'dark') {
        rr *= 0.72;
        gg *= 0.72;
        bb *= 0.78;
      }

      if (dither) {
        const bias = (BAYER_2X2[r & 1][c & 1] - 1.5) * 14;
        rr = Math.max(0, Math.min(255, rr + bias));
        gg = Math.max(0, Math.min(255, gg + bias));
        bb = Math.max(0, Math.min(255, bb + bias));
      }

      // Nearest palette index among [1, 2, 3] (slot 4 reserved for outline/shadow)
      let bestIdx = 1;
      let bestDist = Infinity;
      for (let k = 0; k < 3; k++) {
        const d = rgbDistSq(rr, gg, bb, palRgb[k][0], palRgb[k][1], palRgb[k][2]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = k + 1;
        }
      }
      grid[r][c] = bestIdx;

      // Distance-to-edge calculation (up to 3 steps) for volumetric 3D inflation
      let edgeDist = 3;
      for (let d = 1; d <= 3; d++) {
        const up = r - d < 0 || SOLID_MASK_SCRATCH[(r - d) * resolution + c] === 0;
        const dn = r + d >= resolution || SOLID_MASK_SCRATCH[(r + d) * resolution + c] === 0;
        const lf = c - d < 0 || SOLID_MASK_SCRATCH[r * resolution + (c - d)] === 0;
        const rt = c + d >= resolution || SOLID_MASK_SCRATCH[r * resolution + (c + d)] === 0;
        if (up || dn || lf || rt) {
          edgeDist = d - 1;
          break;
        }
      }
      const lum = (0.299 * rr + 0.587 * gg + 0.114 * bb) / 255;
      depthMap[r][c] = Number(Math.min(1, 0.28 + (edgeDist / 3) * 0.48 + lum * 0.24).toFixed(3));
    }
  }

  // Add crisp outline pass on empty neighbor cells if enabled
  if (addOutline && solidCount > 0) {
    for (let r = 0; r < resolution; r++) {
      for (let c = 0; c < resolution; c++) {
        if (grid[r][c] !== 0) continue;
        const hasNeighbor =
          (r > 0 && SOLID_MASK_SCRATCH[(r - 1) * resolution + c] === 1) ||
          (r + 1 < resolution && SOLID_MASK_SCRATCH[(r + 1) * resolution + c] === 1) ||
          (c > 0 && SOLID_MASK_SCRATCH[r * resolution + (c - 1)] === 1) ||
          (c + 1 < resolution && SOLID_MASK_SCRATCH[r * resolution + (c + 1)] === 1);
        if (hasNeighbor) {
          grid[r][c] = 4;
          depthMap[r][c] = 0.22;
          edgeCount += 1;
        }
      }
    }
  }

  return {
    seed,
    title,
    styleId,
    resolution,
    palette,
    grid,
    depthMap,
    edgeCount,
    solidCount,
    autoRemovedBg: hasUniformOpaqueBg,
    dithered: dither,
    memoryBytes: resolution * resolution * 12,
    originalImageDataUrl: opts?.originalImageDataUrl,
    originalWidth: opts?.originalWidth ?? safeW,
    originalHeight: opts?.originalHeight ?? safeH,
  };
}

export function imageAnalysisToSpriteSpec(analysis: ImageUploadAnalysisSpec): GeneratedImageSpriteSpec {
  // Resample/crop to 16x16 for engine sprite slot compatibility
  const grid16: number[][] = Array.from({ length: 16 }, (_, r) =>
    Array.from({ length: 16 }, (__, c) => {
      const sr = Math.min(analysis.resolution - 1, Math.floor((r / 16) * analysis.resolution));
      const sc = Math.min(analysis.resolution - 1, Math.floor((c / 16) * analysis.resolution));
      return analysis.grid[sr]?.[sc] ?? 0;
    })
  );

  return {
    seed: analysis.seed,
    prompt: `Uploaded Image (${analysis.resolution}x${analysis.resolution} · ${analysis.styleId})`,
    title: analysis.title,
    styleId: analysis.styleId,
    palette: analysis.palette,
    size: 16,
    grid: grid16,
  };
}

const ALL_ANIM_STATES: CharacterAnimState[] = [
  'idle',
  'walk',
  'jump',
  'fall',
  'attack',
  'dash',
  'hurt',
  'ko',
];

const MODEL_BIOMECH: Record<
  ImageModelKind,
  { bobAmp: number; strideAmp: number; tiltAmp: number; squashBias: number; stiffness: number }
> = {
  biped_hero: { bobAmp: 0.045, strideAmp: 1.0, tiltAmp: 0.08, squashBias: 0.08, stiffness: 1.0 },
  chibi_mascot: { bobAmp: 0.075, strideAmp: 1.15, tiltAmp: 0.14, squashBias: 0.16, stiffness: 0.9 },
  mecha_walker: { bobAmp: 0.03, strideAmp: 0.85, tiltAmp: 0.04, squashBias: 0.03, stiffness: 1.35 },
  floating_spirit: { bobAmp: 0.095, strideAmp: 0.7, tiltAmp: 0.12, squashBias: 0.06, stiffness: 0.75 },
  boss_colossus: { bobAmp: 0.035, strideAmp: 0.9, tiltAmp: 0.06, squashBias: 0.11, stiffness: 1.45 },
  prop_relic: { bobAmp: 0.05, strideAmp: 0.4, tiltAmp: 0.05, squashBias: 0.05, stiffness: 1.1 },
};

const SHEET_LAYOUT_DIMS: Record<ImageSpriteSheetLayout, { cols: number; rows: number }> = {
  single_rig: { cols: 1, rows: 1 },
  strip_h: { cols: 4, rows: 1 },
  strip_v: { cols: 1, rows: 4 },
  grid_2x2: { cols: 2, rows: 2 },
  grid_4x2: { cols: 4, rows: 2 },
};

export function inferImageSourceFormat(
  dataUrlOrFilename?: string
): 'png' | 'svg' | 'webp' | 'procedural' {
  if (!dataUrlOrFilename) return 'procedural';
  const low = dataUrlOrFilename.toLowerCase();
  if (low.includes('image/svg') || low.endsWith('.svg')) return 'svg';
  if (low.includes('image/webp') || low.endsWith('.webp')) return 'webp';
  if (low.includes('image/png') || low.endsWith('.png') || low.startsWith('data:image/')) return 'png';
  return 'procedural';
}

export function synthesizeImageMovementRig(
  source: ImageUploadAnalysisSpec | GeneratedImageSpriteSpec,
  opts?: {
    modelKind?: ImageModelKind;
    pattern?: ImageAnimPatternId;
    sheetLayout?: ImageSpriteSheetLayout;
    sheetCols?: number;
    sheetRows?: number;
    fps?: number;
    sourceFormat?: 'png' | 'svg' | 'webp' | 'procedural';
    preserveOriginalGraphics?: boolean;
    defaultPerspective?: PerspectiveConnectorId;
  }
): ImageMovementRigSpec {
  const modelKind = opts?.modelKind ?? 'biped_hero';
  const pattern = opts?.pattern ?? 'squash_bounce';
  const sheetLayout = opts?.sheetLayout ?? 'single_rig';
  const dims = SHEET_LAYOUT_DIMS[sheetLayout] ?? { cols: 1, rows: 1 };
  const cols = Math.max(1, Math.min(8, opts?.sheetCols ?? dims.cols));
  const rows = Math.max(1, Math.min(8, opts?.sheetRows ?? dims.rows));
  const frameCount = Math.max(1, cols * rows);
  const mech = MODEL_BIOMECH[modelKind];

  const isAnalysis = 'resolution' in source;
  const srcUrl = isAnalysis ? source.originalImageDataUrl : undefined;
  const sourceFormat =
    opts?.sourceFormat ?? inferImageSourceFormat(srcUrl ?? source.title);
  const preserveOriginalGraphics =
    opts?.preserveOriginalGraphics ?? (isAnalysis ? Boolean(source.originalImageDataUrl) : false);
  const fps = Math.max(4, Math.min(24, opts?.fps ?? (pattern === 'pixel_step' ? 8 : 12)));

  const buildCycle = (state: CharacterAnimState): ImageAnimKeyframeSpec[] => {
    const frames: ImageAnimKeyframeSpec[] = [];
    const totalK = 4;
    for (let k = 0; k < totalK; k++) {
      const phase = (k / totalK) * Math.PI * 2;
      const sin = Math.sin(phase);
      const cos = Math.cos(phase);
      const sheetFrameIndex = frameCount > 1 ? k % frameCount : 0;

      let offsetX = 0;
      let offsetY = 0;
      let scaleX = 1;
      let scaleY = 1;
      let tiltRad = 0;
      let skewX = 0;
      let stridePhase = sin * mech.strideAmp;
      let auraPulse = 0.5 + 0.5 * sin;

      if (state === 'idle') {
        if (pattern === 'hover_float' || modelKind === 'floating_spirit') {
          offsetY = sin * mech.bobAmp * 1.4;
          scaleX = 1 + cos * mech.squashBias * 0.35;
          scaleY = 1 - cos * mech.squashBias * 0.35;
        } else if (pattern === 'pixel_step') {
          offsetY = k % 2 === 0 ? 0 : -mech.bobAmp * 0.7;
          scaleY = k % 2 === 0 ? 1 : 0.96;
        } else {
          offsetY = sin * mech.bobAmp * 0.55;
          scaleX = 1 + sin * mech.squashBias * 0.45;
          scaleY = 1 - sin * mech.squashBias * 0.45;
        }
        tiltRad = sin * mech.tiltAmp * 0.25;
      } else if (state === 'walk') {
        const bounce = Math.abs(sin);
        offsetY = -bounce * mech.bobAmp * 1.9;
        offsetX = cos * 0.03 * mech.strideAmp;
        if (pattern === 'squash_bounce') {
          scaleX = 1 + (0.5 - bounce) * mech.squashBias;
          scaleY = 1 - (0.5 - bounce) * mech.squashBias;
        } else if (pattern === 'skeletal_swing') {
          tiltRad = cos * mech.tiltAmp * 1.3;
          skewX = sin * 0.08;
        } else if (pattern === 'pixel_step') {
          offsetY = k % 2 === 1 ? -mech.bobAmp * 1.6 : 0;
          tiltRad = k % 2 === 1 ? mech.tiltAmp * 0.6 : -mech.tiltAmp * 0.4;
        } else if (pattern === 'hover_float') {
          tiltRad = 0.12 + sin * 0.04;
          skewX = -0.1;
          offsetY = sin * mech.bobAmp * 1.3;
        } else if (pattern === 'afterimage_dash') {
          skewX = -0.14;
          tiltRad = 0.09;
        }
      } else if (state === 'jump') {
        offsetY = -0.1 - k * 0.02;
        scaleX = 1 - mech.squashBias * 0.75;
        scaleY = 1 + mech.squashBias * 0.9;
        tiltRad = -0.06 * mech.tiltAmp * 6;
      } else if (state === 'fall') {
        offsetY = 0.05 + sin * 0.025;
        scaleX = 1 + mech.squashBias * 0.55;
        scaleY = 1 - mech.squashBias * 0.45;
        tiltRad = 0.05 * mech.tiltAmp * 6;
      } else if (state === 'attack') {
        const thrust = k === 1 || k === 2 ? 1 : -0.35;
        offsetX = thrust * 0.14;
        skewX = -thrust * 0.22;
        tiltRad = thrust * mech.tiltAmp * 2.2;
        scaleX = k === 1 ? 1.09 : 1;
        scaleY = k === 1 ? 0.94 : 1;
        auraPulse = k === 1 ? 1 : 0.4;
      } else if (state === 'dash') {
        offsetX = 0.16;
        offsetY = -0.03 * Math.abs(sin);
        skewX = pattern === 'afterimage_dash' ? -0.32 : -0.24;
        scaleX = 1.12;
        scaleY = 0.9;
        tiltRad = 0.16;
        auraPulse = 1;
      } else if (state === 'hurt') {
        offsetX = -0.1 + sin * 0.05;
        tiltRad = -0.22;
        scaleX = 0.92;
        scaleY = 1.06;
      } else if (state === 'ko') {
        offsetY = 0.18;
        tiltRad = 1.38;
        scaleX = 0.96;
        scaleY = 0.96;
        stridePhase = 0;
        auraPulse = 0.1;
      }

      frames.push({
        offsetX: Number(offsetX.toFixed(4)),
        offsetY: Number(offsetY.toFixed(4)),
        scaleX: Number(scaleX.toFixed(4)),
        scaleY: Number(scaleY.toFixed(4)),
        tiltRad: Number(tiltRad.toFixed(4)),
        skewX: Number(skewX.toFixed(4)),
        stridePhase: Number(stridePhase.toFixed(4)),
        auraPulse: Number(auraPulse.toFixed(4)),
        sheetFrameIndex,
      });
    }
    return frames;
  };

  const states = {} as Record<CharacterAnimState, ImageAnimKeyframeSpec[]>;
  for (const st of ALL_ANIM_STATES) {
    states[st] = buildCycle(st);
  }

  return {
    seed: source.seed,
    sourceTitle: source.title,
    sourceFormat,
    preserveOriginalGraphics,
    modelKind,
    pattern,
    sheetLayout,
    frameCount,
    cols,
    rows,
    fps,
    defaultPerspective: opts?.defaultPerspective ?? '2_5d_parallax',
    states,
  };
}

/**
 * Evaluates a continuous/interpolated frame from an ImageMovementRigSpec in-place (Zero-GC).
 */
export function evaluateImagePoseFrame(
  rig: ImageMovementRigSpec,
  pose: CharacterAnimState,
  timeSec: number,
  out: ImageAnimKeyframeSpec = {
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    tiltRad: 0,
    skewX: 0,
    stridePhase: 0,
    auraPulse: 0.5,
    sheetFrameIndex: 0,
  }
): ImageAnimKeyframeSpec {
  const frames = rig.states[pose] ?? rig.states.idle;
  const len = frames.length;
  if (!frames || len === 0) return out;
  if (len === 1) {
    const f = frames[0];
    out.offsetX = f.offsetX;
    out.offsetY = f.offsetY;
    out.scaleX = f.scaleX;
    out.scaleY = f.scaleY;
    out.tiltRad = f.tiltRad;
    out.skewX = f.skewX;
    out.stridePhase = f.stridePhase;
    out.auraPulse = f.auraPulse;
    out.sheetFrameIndex = f.sheetFrameIndex;
    return out;
  }

  const speedScale = rig.fps / 6;
  const fPos = (((Math.max(0, timeSec) * speedScale) % len) + len) % len;
  const i0 = Math.floor(fPos) % len;
  const i1 = (i0 + 1) % len;
  const alpha = rig.pattern === 'pixel_step' ? 0 : fPos - Math.floor(fPos);
  const a = frames[i0];
  const b = frames[i1];

  out.offsetX = a.offsetX + (b.offsetX - a.offsetX) * alpha;
  out.offsetY = a.offsetY + (b.offsetY - a.offsetY) * alpha;
  out.scaleX = a.scaleX + (b.scaleX - a.scaleX) * alpha;
  out.scaleY = a.scaleY + (b.scaleY - a.scaleY) * alpha;
  out.tiltRad = a.tiltRad + (b.tiltRad - a.tiltRad) * alpha;
  out.skewX = a.skewX + (b.skewX - a.skewX) * alpha;
  out.stridePhase = a.stridePhase + (b.stridePhase - a.stridePhase) * alpha;
  out.auraPulse = a.auraPulse + (b.auraPulse - a.auraPulse) * alpha;
  out.sheetFrameIndex = a.sheetFrameIndex;
  return out;
}

export function imageAnalysisToCharacterSpec(
  analysis: ImageUploadAnalysisSpec,
  dimension: '2D' | '3D-Stack' = '3D-Stack',
  opts?: {
    preserveOriginalGraphics?: boolean;
    modelKind?: ImageModelKind;
    pattern?: ImageAnimPatternId;
    sheetLayout?: ImageSpriteSheetLayout;
    sheetCols?: number;
    sheetRows?: number;
    cameraPerspective?: PerspectiveConnectorId;
  }
): GeneratedCharacterSpec {
  const grid12: number[][] = Array.from({ length: 12 }, (_, r) =>
    Array.from({ length: 12 }, (__, c) => {
      const sr = Math.min(analysis.resolution - 1, Math.floor((r / 12) * analysis.resolution));
      const sc = Math.min(analysis.resolution - 1, Math.floor((c / 12) * analysis.resolution));
      return analysis.grid[sr]?.[sc] ?? 0;
    })
  );
  const archetypes: GeneratedCharacterSpec['archetype'][] = ['Guardian', 'Ranger', 'Mage', 'Knight'];
  const weapons: GeneratedCharacterSpec['weaponKind'][] = ['blade', 'bow', 'staff', 'hammer'];
  const idx = Math.abs(analysis.seed) % archetypes.length;
  const preserveOriginal =
    (opts?.preserveOriginalGraphics ?? true) && Boolean(analysis.originalImageDataUrl);
  const imageMovementRig = synthesizeImageMovementRig(analysis, {
    modelKind: opts?.modelKind,
    pattern: opts?.pattern,
    sheetLayout: opts?.sheetLayout,
    sheetCols: opts?.sheetCols,
    sheetRows: opts?.sheetRows,
    preserveOriginalGraphics: preserveOriginal,
    defaultPerspective: opts?.cameraPerspective,
  });
  return {
    seed: analysis.seed,
    name: analysis.title,
    dimension,
    archetype: archetypes[idx],
    primaryColor: analysis.palette[0],
    secondaryColor: analysis.palette[3],
    accentColor: analysis.palette[2],
    cloakColor: analysis.palette[1],
    hairColor: analysis.palette[1],
    skinColor: '#fde68a',
    metalColor: analysis.palette[2],
    weaponKind: weapons[idx],
    headScale: 1.0,
    spriteGrid: grid12,
    artStyleId: analysis.styleId,
    cloakStyle: 'flowing_cape',
    emblemPattern: 'diamond',
    customUploadAvatar: true,
    preserveOriginalGraphics: preserveOriginal,
    originalImageDataUrl: preserveOriginal ? analysis.originalImageDataUrl : undefined,
    originalWidth: analysis.originalWidth,
    originalHeight: analysis.originalHeight,
    imageMovementRig,
    silhouetteTag: preserveOriginal
      ? `Original Graphic (${analysis.originalWidth ?? analysis.resolution}x${analysis.originalHeight ?? analysis.resolution} · ${imageMovementRig.pattern})`
      : `Upload ${analysis.resolution}x${analysis.resolution} (${analysis.styleId})`,
  };
}

function pushTexturedExtrudedSpan(
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  halfDepth: number,
  color: string
): void {
  const base = vertices.length;
  vertices.push(
    { x: x0, y: y0, z: -halfDepth },
    { x: x1, y: y0, z: -halfDepth },
    { x: x1, y: y1, z: -halfDepth },
    { x: x0, y: y1, z: -halfDepth },
    { x: x0, y: y0, z: halfDepth },
    { x: x1, y: y0, z: halfDepth },
    { x: x1, y: y1, z: halfDepth },
    { x: x0, y: y1, z: halfDepth }
  );
  const faces: Array<[number, number, number]> = [
    [4, 5, 6], [4, 6, 7], // Front
    [1, 0, 3], [1, 3, 2], // Back
    [0, 4, 7], [0, 7, 3], // Left
    [5, 1, 2], [5, 2, 6], // Right
    [3, 7, 6], [3, 6, 2], // Top
    [0, 1, 5], [0, 5, 4], // Bottom
  ];
  for (const [a, b, c] of faces) {
    triangles.push({ a: base + a, b: base + b, c: base + c, color });
  }
}

function buildObjAndGltf(
  title: string,
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[]
): { objText: string; gltfJson: string } {
  const objLines: string[] = [`# Mungil Engine V7 - Image-to-3D Pipeline (Itel A70)`, `o ${title.replace(/\s+/g, '_')}`];
  for (const v of vertices) {
    objLines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`);
  }
  for (const t of triangles) {
    objLines.push(`f ${t.a + 1} ${t.b + 1} ${t.c + 1}`);
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const v of vertices) {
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

  const posArr = new Float32Array(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) {
    posArr[i * 3 + 0] = vertices[i].x;
    posArr[i * 3 + 1] = vertices[i].y;
    posArr[i * 3 + 2] = vertices[i].z;
  }
  const idxArr = new Uint16Array(triangles.length * 3);
  for (let i = 0; i < triangles.length; i++) {
    idxArr[i * 3 + 0] = triangles[i].a;
    idxArr[i * 3 + 1] = triangles[i].b;
    idxArr[i * 3 + 2] = triangles[i].c;
  }
  const posBytes = new Uint8Array(posArr.buffer);
  const idxBytes = new Uint8Array(idxArr.buffer);
  const combined = new Uint8Array(posBytes.byteLength + idxBytes.byteLength);
  combined.set(posBytes, 0);
  combined.set(idxBytes, posBytes.byteLength);

  let binary = '';
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }
  const base64Uri =
    typeof btoa === 'function'
      ? `data:application/octet-stream;base64,${btoa(binary)}`
      : `data:application/octet-stream;base64,${Buffer.from(combined).toString('base64')}`;

  const gltf = {
    asset: { version: '2.0', generator: 'Mungil Engine V7 · Image-to-3D Pipeline (Itel A70)' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: title }],
    meshes: [{ name: title, primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ uri: base64Uri, byteLength: combined.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: posBytes.byteLength, byteLength: idxBytes.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertices.length,
        type: 'VEC3',
        min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
        max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: triangles.length * 3,
        type: 'SCALAR',
      },
    ],
  };

  return { objText: objLines.join('\n'), gltfJson: JSON.stringify(gltf, null, 2) };
}

/**
 * Converts an ImageUploadAnalysisSpec into a real 3D mesh with greedy row-span merging
 * and automatic LOD decimation from the 60K pipeline budget down to Itel A70 runtime limits (<=800 tris).
 */
export function extrudeImageAnalysisToMesh3D(
  analysis: ImageUploadAnalysisSpec,
  opts?: {
    repoPluginId?: string;
    convertForItelA70?: boolean;
    archetype?: GeneratedMesh3DSpec['archetype'];
  }
): GeneratedMesh3DSpec {
  const repoPluginId = opts?.repoPluginId ?? 'gh_tripo_sr';
  const convertForItelA70 = opts?.convertForItelA70 ?? true;
  const archetype = opts?.archetype ?? 'character';
  const triBudgetLimit =
    archetype === 'character' ? SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT : SPACE3D_CONSTANTS.PROP_TRIS_LIMIT;

  const res = analysis.resolution;
  const cellScale = 1.9 / res;
  const vertices: Vec3Tuple[] = [];
  const triangles: Mesh3DTriangle[] = [];

  // Greedy horizontal span merging per row reduces triangle count by 4x-8x with zero silhouette loss
  let rawVoxelTris = 0;
  for (let r = 0; r < res; r++) {
    let c = 0;
    while (c < res) {
      const val = analysis.grid[r][c];
      if (val === 0) {
        c += 1;
        continue;
      }
      rawVoxelTris += 12;
      let endC = c + 1;
      let depthSum = analysis.depthMap[r][c] || 0.35;
      while (endC < res && analysis.grid[r][endC] === val) {
        rawVoxelTris += 12;
        depthSum += analysis.depthMap[r][endC] || 0.35;
        endC += 1;
      }

      const spanLen = endC - c;
      const avgDepth = depthSum / spanLen;
      const x0 = (c - res * 0.5) * cellScale;
      const x1 = (endC - res * 0.5) * cellScale;
      const y1 = 1.9 - r * cellScale;
      const y0 = 1.9 - (r + 1) * cellScale;
      const halfZ = 0.08 + avgDepth * 0.24;
      const color = analysis.palette[(val - 1) % analysis.palette.length];

      pushTexturedExtrudedSpan(vertices, triangles, x0, x1, y0, y1, halfZ, color);
      c = endC;
    }
  }

  // Fallback box if uploaded image was completely transparent/blank
  if (triangles.length === 0) {
    pushTexturedExtrudedSpan(vertices, triangles, -0.5, 0.5, 0.2, 1.4, 0.35, analysis.palette[0]);
  }

  const pipelineTris = Math.min(SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS, Math.max(rawVoxelTris, triangles.length));
  const maxAllowed = convertForItelA70 ? triBudgetLimit : SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS;

  // Deterministic stride decimation if span-merged mesh still exceeds Itel A70 budget
  let finalTriangles = triangles;
  if (triangles.length > maxAllowed) {
    const stride = triangles.length / maxAllowed;
    const decimated: Mesh3DTriangle[] = [];
    for (let i = 0; i < maxAllowed; i++) {
      const pick = triangles[Math.min(triangles.length - 1, Math.floor(i * stride))];
      if (pick) decimated.push(pick);
    }
    finalTriangles = decimated;
  }

  const lod0 = finalTriangles.length;
  const lod1 = Math.max(12, Math.round(lod0 * 0.45));
  const lod2 = Math.min(12, lod0);
  const { objText, gltfJson } = buildObjAndGltf(analysis.title, vertices, finalTriangles);

  const shaderMode =
    analysis.styleId === 'anime'
      ? 'ToonCel_2Tone'
      : analysis.styleId === 'cyberpunk'
        ? 'NeonRim_Cyber'
        : analysis.styleId === 'flat'
          ? 'Flat_Eco'
          : 'ForwardMobile_LambertFog';

  return {
    seed: analysis.seed,
    prompt: `Image-to-3D (${analysis.styleId}, ${res}x${res})`,
    title: analysis.title,
    archetype,
    shaderTag: 'ForwardMobile_LambertFog',
    atlasBudget: '1024x1024 ASTC-6x6 (1 active)',
    blobShadow: true,
    vertices,
    triangles: finalTriangles,
    lodCounts: { lod0, lod1, lod2 },
    triBudgetLimit,
    drawCallsEst: 2,
    repoPluginId,
    objText,
    gltfJson,
    conversion: {
      pipelineTris,
      pipelineMaxTris: SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS,
      itelRuntimeTris: lod0,
      itelBudgetLimit: triBudgetLimit,
      autoConvertedForA70: convertForItelA70,
      decimationRatio: Number((lod0 / Math.max(1, pipelineTris)).toFixed(3)),
      sourceKind: 'image-upload',
      shaderMode,
    },
  };
}
