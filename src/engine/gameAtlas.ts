/**
 * GameSpriteAtlas & PAK1 Compressed Resource Pack (Mungil Engine V7).
 * - Bakes procedural coins, shards, floor switches, and terrain tiles into a single <=256x256 texture atlas
 *   (strictly under Itel A70 <= 1024x1024 ASTC cap).
 * - Compresses every sprite via Stage-1 Indexed Image RLE + packs into a sorted BinaryPakArchive ('PAK1')
 *   with IEEE CRC-32 integrity checksums.
 * - Zero-GC runtime lookups: caches baked offscreen HTMLCanvasElement per ArtStyleId for fast Canvas drawImage blitting,
 *   while degrading cleanly in headless Node.js unit test environments.
 */

import { getStyleSpec } from './artStyles.ts';
import { assetManager } from './assetManager.ts';
import {
  BinaryIndexedImage,
  BinaryPakArchive,
  crc32Bytes,
  encodeIndexedImage,
  encodePakArchive,
  hexPaletteToRgba,
} from './binaryFoundation.ts';
import type { ArtStyleId, AtlasRegionSpec, GameResourceStats } from './types.ts';

export type AtlasSpriteKey = AtlasRegionSpec['key'];

interface BakedStyleAtlas {
  styleId: ArtStyleId;
  atlasW: number;
  atlasH: number;
  pakBytes: Uint8Array;
  stats: GameResourceStats;
  regionMap: Record<AtlasSpriteKey, AtlasRegionSpec>;
  canvas: HTMLCanvasElement | null;
}

const ATLAS_CELL = 32;
const ATLAS_PAD = 2;
const ATLAS_STEP = ATLAS_CELL + ATLAS_PAD * 2; // 36px stride keeps 4px transparent margin between cells
const ATLAS_W = ATLAS_STEP * 4; // 144
const ATLAS_H = ATLAS_STEP * 2; // 72

const SPRITE_SLOTS: Array<{ id: number; key: AtlasSpriteKey; x: number; y: number; w: number; h: number }> = [
  { id: 1, key: 'coin', x: ATLAS_PAD + 0 * ATLAS_STEP, y: ATLAS_PAD, w: ATLAS_CELL, h: ATLAS_CELL },
  { id: 2, key: 'shard', x: ATLAS_PAD + 1 * ATLAS_STEP, y: ATLAS_PAD, w: ATLAS_CELL, h: ATLAS_CELL },
  { id: 3, key: 'switch_off', x: ATLAS_PAD + 2 * ATLAS_STEP, y: ATLAS_PAD, w: ATLAS_CELL, h: ATLAS_CELL },
  { id: 4, key: 'switch_on', x: ATLAS_PAD + 3 * ATLAS_STEP, y: ATLAS_PAD, w: ATLAS_CELL, h: ATLAS_CELL },
  { id: 5, key: 'ground_tile', x: ATLAS_PAD + 0 * ATLAS_STEP, y: ATLAS_PAD + ATLAS_STEP, w: ATLAS_CELL, h: ATLAS_CELL },
  { id: 6, key: 'platform_cap', x: ATLAS_PAD + 1 * ATLAS_STEP, y: ATLAS_PAD + ATLAS_STEP, w: ATLAS_CELL, h: ATLAS_CELL },
];

// Reusable static scratch buffer (Zero-GC pixel baking)
const SCRATCH_INDEX_BUF = new Uint8Array(ATLAS_CELL * ATLAS_CELL);
const SCRATCH_DECODER = new BinaryIndexedImage(ATLAS_CELL * ATLAS_CELL);

function buildAtlasPalette(styleId: ArtStyleId): Uint8Array {
  const spec = getStyleSpec(styleId);
  const p = spec.palette;
  // Index 0 is transparent, 1..9 are style + semantic sprite colors
  const hexList = [
    '#000000', // 0: transparent (alpha=0 handled by hexPaletteToRgba)
    p[1], // 1: ground base
    p[2], // 2: primary/leaf/platform top
    p[3], // 3: shadow/ground trim
    '#facc15', // 4: gold coin fill
    '#92400e', // 5: gold outline
    '#38bdf8', // 6: light shard cyan
    '#ffffff', // 7: bright specular / rim
    '#f97316', // 8: switch inactive orange
    '#22c55e', // 9: switch active green
  ];
  return hexPaletteToRgba(hexList);
}

function rasterizeSpriteIndices(key: AtlasSpriteKey, out: Uint8Array): void {
  out.fill(0);
  const w = ATLAS_CELL;
  const h = ATLAS_CELL;
  const cx = w * 0.5;
  const cy = h * 0.5;

  if (key === 'coin') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        if (d <= 11.5) {
          const isRim = d >= 9.2;
          const isInnerSlot = Math.abs(dx) <= 1.6 && Math.abs(dy) <= 4.8;
          const isSpec = dx < -2 && dy < -2 && d < 8.5;
          out[y * w + x] = isRim ? 5 : isSpec ? 7 : isInnerSlot ? 5 : 4;
        }
      }
    }
    return;
  }

  if (key === 'shard') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = Math.abs(x + 0.5 - cx) / 10;
        const dy = Math.abs(y + 0.5 - cy) / 14;
        const m = dx + dy;
        if (m <= 1.0) {
          const isEdge = m >= 0.82;
          const isCore = m <= 0.28;
          const isLitFacet = x + 0.5 < cx && y + 0.5 < cy;
          out[y * w + x] = isEdge || isCore || isLitFacet ? 7 : 6;
        }
      }
    }
    return;
  }

  if (key === 'switch_off' || key === 'switch_on') {
    const col = key === 'switch_on' ? 9 : 8;
    for (let y = 12; y < 24; y++) {
      for (let x = 2; x < 30; x++) {
        out[y * w + x] = y >= 15 && y <= 18 && x >= 6 && x <= 25 ? 7 : y === 12 || y === 23 ? 3 : col;
      }
    }
    return;
  }

  if (key === 'ground_tile') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (y < 6) {
          out[y * w + x] = y === 0 || (x + y) % 7 === 0 ? 7 : 2;
        } else if (y === 6 || y === 7) {
          out[y * w + x] = 3;
        } else {
          out[y * w + x] = (x * 7 + y * 13) % 11 === 0 ? 3 : 1;
        }
      }
    }
    return;
  }

  // platform_cap
  for (let y = 0; y < 18; y++) {
    for (let x = 0; x < w; x++) {
      out[y * w + x] = y === 0 ? 7 : y < 5 ? 2 : y === 17 || (y === 11 && x % 8 === 0) ? 3 : 1;
    }
  }
}

export class GameAtlasManager {
  private readonly cache = new Map<ArtStyleId, BakedStyleAtlas>();
  private lastWarmed: GameResourceStats | null = null;

  warmupStyle(styleId: ArtStyleId): GameResourceStats {
    const baked = this.getOrBake(styleId);
    this.lastWarmed = baked.stats;
    assetManager.registerAsset({
      id: `atlas_pak_${styleId}`,
      label: `Sprite Atlas + PAK1 (${styleId})`,
      category: 'generated',
      levelScope: 1,
      estimatedBytes: baked.stats.compressedBytes,
      pinned: true,
    });
    assetManager.loadAsset(`atlas_pak_${styleId}`);
    return baked.stats;
  }

  getLastStats(): GameResourceStats | null {
    return this.lastWarmed;
  }

  getPackedArchive(styleId: ArtStyleId): BinaryPakArchive {
    return new BinaryPakArchive(this.getOrBake(styleId).pakBytes);
  }

  decodeSpriteToRgba(styleId: ArtStyleId, key: AtlasSpriteKey, target: Uint8ClampedArray): boolean {
    const baked = this.getOrBake(styleId);
    const region = baked.regionMap[key];
    if (!region || target.length < region.w * region.h * 4) return false;
    const pak = new BinaryPakArchive(baked.pakBytes);
    const slice = pak.sliceEntry(region.id);
    if (!slice || !SCRATCH_DECODER.decode(slice)) return false;

    const n = SCRATCH_DECODER.w * SCRATCH_DECODER.h;
    for (let i = 0; i < n; i++) {
      const idx = SCRATCH_DECODER.idx[i] * 4;
      target[i * 4 + 0] = SCRATCH_DECODER.pal[idx + 0];
      target[i * 4 + 1] = SCRATCH_DECODER.pal[idx + 1];
      target[i * 4 + 2] = SCRATCH_DECODER.pal[idx + 2];
      target[i * 4 + 3] = SCRATCH_DECODER.pal[idx + 3];
    }
    return true;
  }

  /**
   * Draws an atlas-cached sprite onto Canvas2D using a single drawImage blit (Zero-GC),
   * returning false if running headless without Canvas support so callers can fallback cleanly.
   */
  drawAtlasSprite(
    ctx: CanvasRenderingContext2D,
    styleId: ArtStyleId,
    key: AtlasSpriteKey,
    dx: number,
    dy: number,
    dw: number,
    dh: number
  ): boolean {
    const baked = this.getOrBake(styleId);
    if (!baked.canvas) return false;
    const reg = baked.regionMap[key];
    if (!reg) return false;
    ctx.drawImage(baked.canvas, reg.x, reg.y, reg.w, reg.h, dx, dy, dw, dh);
    return true;
  }

  private getOrBake(styleId: ArtStyleId): BakedStyleAtlas {
    const existing = this.cache.get(styleId);
    if (existing) return existing;

    const palRgba = buildAtlasPalette(styleId);
    const pakEntries: Array<{ id: number; data: Uint8Array }> = [];
    const regions: AtlasRegionSpec[] = [];
    const regionMap = {} as Record<AtlasSpriteKey, AtlasRegionSpec>;
    let rawBytesTotal = 0;

    for (const slot of SPRITE_SLOTS) {
      rasterizeSpriteIndices(slot.key, SCRATCH_INDEX_BUF);
      const encoded = encodeIndexedImage(slot.w, slot.h, palRgba, SCRATCH_INDEX_BUF, true);
      const rawRgbaBytes = slot.w * slot.h * 4;
      rawBytesTotal += rawRgbaBytes;

      const reg: AtlasRegionSpec = {
        id: slot.id,
        key: slot.key,
        x: slot.x,
        y: slot.y,
        w: slot.w,
        h: slot.h,
        rawBytes: rawRgbaBytes,
        packedBytes: encoded.length,
      };
      regions.push(reg);
      regionMap[slot.key] = reg;
      pakEntries.push({ id: slot.id, data: encoded });
    }

    const pakBytes = encodePakArchive(pakEntries);
    const compressedBytes = pakBytes.length;
    const compressionRatioPct =
      rawBytesTotal > 0 ? Math.max(0, Math.round((1 - compressedBytes / rawBytesTotal) * 100)) : 0;
    const pakCrc32Hex = crc32Bytes(pakBytes, 0, pakBytes.length).toString(16).padStart(8, '0');

    // Bake optional Canvas2D texture atlas sheet in browser runtimes (capped well within A70 <= 1024px)
    let atlasCanvas: HTMLCanvasElement | null = null;
    if (typeof document !== 'undefined') {
      try {
        const c = document.createElement('canvas');
        c.width = ATLAS_W;
        c.height = ATLAS_H;
        const cctx = c.getContext('2d');
        if (cctx && typeof ImageData !== 'undefined') {
          const pak = new BinaryPakArchive(pakBytes);
          const cellRgba = new Uint8ClampedArray(ATLAS_CELL * ATLAS_CELL * 4);
          for (const reg of regions) {
            const slice = pak.sliceEntry(reg.id);
            if (slice && SCRATCH_DECODER.decode(slice)) {
              const n = SCRATCH_DECODER.w * SCRATCH_DECODER.h;
              for (let i = 0; i < n; i++) {
                const pi = SCRATCH_DECODER.idx[i] * 4;
                cellRgba[i * 4 + 0] = SCRATCH_DECODER.pal[pi + 0];
                cellRgba[i * 4 + 1] = SCRATCH_DECODER.pal[pi + 1];
                cellRgba[i * 4 + 2] = SCRATCH_DECODER.pal[pi + 2];
                cellRgba[i * 4 + 3] = SCRATCH_DECODER.pal[pi + 3];
              }
              const imgData = new ImageData(cellRgba, reg.w, reg.h);
              cctx.putImageData(imgData, reg.x, reg.y);
            }
          }
          atlasCanvas = c;
        }
      } catch {
        atlasCanvas = null;
      }
    }

    const stats: GameResourceStats = {
      styleId,
      atlasWidth: ATLAS_W,
      atlasHeight: ATLAS_H,
      regionCount: regions.length,
      rawBytes: rawBytesTotal,
      compressedBytes,
      compressionRatioPct,
      pakCrc32Hex,
      regions,
    };

    const baked: BakedStyleAtlas = {
      styleId,
      atlasW: ATLAS_W,
      atlasH: ATLAS_H,
      pakBytes,
      stats,
      regionMap,
      canvas: atlasCanvas,
    };
    this.cache.set(styleId, baked);
    return baked;
  }
}

export const gameAtlasManager = new GameAtlasManager();
