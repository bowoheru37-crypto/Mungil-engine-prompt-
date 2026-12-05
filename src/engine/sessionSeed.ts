import { createXorshift32, fnv1a32, fnv1a32Hex } from './binaryFoundation';

export interface SessionSeedBundle {
  masterSeed: number;
  seedHex: string;
  worldSeed: number;
  npcSeed: number;
  audioSeed: number;
  lootSeed: number;
}

/**
 * Deterministic 32-bit FNV-1a + Murmur-style avalanche mixer for reproducible sessions.
 */
export function mixSeed32(baseSeed: number, salt: number): number {
  let h = (baseSeed ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

export function deriveSessionSeed(prompt: string, explicitSeed?: number): SessionSeedBundle {
  const normalized = prompt.trim().toLowerCase() || 'mungil-dawn-guardian';
  const masterSeed =
    typeof explicitSeed === 'number' && Number.isFinite(explicitSeed) && explicitSeed !== 0
      ? (explicitSeed >>> 0)
      : fnv1a32(normalized) || 404;

  return {
    masterSeed,
    seedHex: fnv1a32Hex(`${normalized}:${masterSeed}`),
    worldSeed: mixSeed32(masterSeed, 0x101),
    npcSeed: mixSeed32(masterSeed, 0x202),
    audioSeed: mixSeed32(masterSeed, 0x303),
    lootSeed: mixSeed32(masterSeed, 0x404),
  };
}

export function deriveChunkSeed(worldSeed: number, cx: number, cz: number): number {
  const xMix = Math.imul((cx | 0) + 0x7f4a7c15, 374761393);
  const zMix = Math.imul((cz | 0) + 0x1b873593, 668265263);
  return mixSeed32(worldSeed, xMix ^ zMix);
}

export function createDeterministicStream(seed: number): {
  next: () => number;
  range: (min: number, max: number) => number;
  int: (minInclusive: number, maxInclusive: number) => number;
  pick: <T>(items: readonly T[]) => T;
} {
  const rng = createXorshift32(seed, { defaultSeed: 133742 });
  return {
    next: rng,
    range: (min: number, max: number) => min + (max - min) * rng(),
    int: (minInclusive: number, maxInclusive: number) =>
      minInclusive + Math.floor(rng() * (Math.max(minInclusive, maxInclusive) - minInclusive + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length) % items.length],
  };
}
