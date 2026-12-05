import { createDeterministicStream, deriveChunkSeed } from './sessionSeed';
import type { WeatherKind } from './types';

export type WorldBiomeKind = 'meadow' | 'storm' | 'obsidian' | 'cyber' | 'sakura';

export interface WorldChunkProp {
  id: string;
  kind: 'tree' | 'rock' | 'pillar' | 'shrine' | 'lantern';
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface WorldChunkData {
  cx: number;
  cz: number;
  seed: number;
  biome: WorldBiomeKind;
  chunkSize: number;
  originX: number;
  originZ: number;
  props: WorldChunkProp[];
}

export interface OpenWorldClimateState {
  timeOfDay: number; // 0..1 (0.25 = dawn, 0.5 = noon, 0.75 = dusk, 0.0 = midnight)
  weather: WeatherKind;
  fogDensity: number;
  sunElevationRad: number;
  ambientBrightness: number;
}

/**
 * Deterministic multi-octave terrain heightfield sampler in meters/world units.
 */
export function sampleTerrainHeight(x: number, z: number, worldSeed: number, flatCorridor = true): number {
  const phaseA = (worldSeed & 0xff) * 0.05;
  const phaseB = ((worldSeed >>> 8) & 0xff) * 0.07;
  const hill = Math.sin(x * 0.065 + phaseA) * Math.cos(z * 0.065 + phaseB) * 1.4;
  const ridge = Math.sin((x + z) * 0.03 + phaseA) * 0.85;
  let h = hill + ridge;
  // Keep central gameplay lane near z = 0 smoothly walkable so 2.5D/3D platformer collisions stay exact
  if (flatCorridor) {
    const laneDist = Math.abs(z);
    const blend = Math.min(1, Math.max(0, (laneDist - 4.5) / 8));
    h *= blend;
  }
  return Math.round(h * 100) / 100;
}

export function generateWorldChunk(
  worldSeed: number,
  cx: number,
  cz: number,
  biome: WorldBiomeKind = 'meadow',
  chunkSize = 24
): WorldChunkData {
  const seed = deriveChunkSeed(worldSeed, cx, cz);
  const rng = createDeterministicStream(seed);
  const originX = cx * chunkSize;
  const originZ = cz * chunkSize;
  const props: WorldChunkProp[] = [];
  const propCount = 5;

  const kinds: WorldChunkProp['kind'][] =
    biome === 'obsidian'
      ? ['pillar', 'rock', 'lantern', 'shrine', 'rock']
      : biome === 'cyber'
        ? ['pillar', 'lantern', 'pillar', 'shrine', 'lantern']
        : ['tree', 'rock', 'tree', 'lantern', 'shrine'];

  for (let i = 0; i < propCount; i++) {
    const localX = rng.range(2.5, chunkSize - 2.5);
    // Bias background props away from central z=0 walkway so player path stays readable
    const side = i % 2 === 0 ? -1 : 1;
    const localZ = originZ === 0 ? side * rng.range(5.5, chunkSize * 0.45) : rng.range(-chunkSize * 0.45, chunkSize * 0.45);
    const wx = originX + localX;
    const wz = originZ + localZ;
    props.push({
      id: `prop_${cx}_${cz}_${i}`,
      kind: kinds[i % kinds.length],
      x: Math.round(wx * 100) / 100,
      y: sampleTerrainHeight(wx, wz, worldSeed, true),
      z: Math.round(wz * 100) / 100,
      scale: Math.round(rng.range(0.78, 1.32) * 100) / 100,
    });
  }

  return {
    cx,
    cz,
    seed,
    biome,
    chunkSize,
    originX,
    originZ,
    props,
  };
}

export function stepOpenWorldClimate(
  prevTimeOfDay: number,
  dtSec: number,
  weather: WeatherKind,
  dayDurationSec = 180
): OpenWorldClimateState {
  const safeDt = Math.max(0, Math.min(1, dtSec));
  const timeOfDay = (prevTimeOfDay + safeDt / Math.max(20, dayDurationSec)) % 1;
  const sunAngle = timeOfDay * Math.PI * 2;
  const sunElevationRad = Math.sin(sunAngle) * 1.15;
  const daylight = Math.max(0.22, 0.55 + Math.sin(sunAngle) * 0.45);
  const weatherAtten = weather === 'Hujan' ? 0.82 : weather === 'Salju' ? 0.9 : 1.0;

  return {
    timeOfDay,
    weather,
    fogDensity: weather === 'Hujan' ? 0.022 : weather === 'Salju' ? 0.026 : 0.012,
    sunElevationRad,
    ambientBrightness: Math.round(daylight * weatherAtten * 1000) / 1000,
  };
}

/**
 * Converts 2D GameWorld simulation coordinates (x in px, y in px, groundY) into 3D Three.js world meters.
 */
export const WORLD_PX_TO_METERS = 0.04; // 25 px = 1 meter -> 2400px level = 96 meters

export function simCoordsTo3D(
  xPx: number,
  yPx: number,
  groundYPx: number,
  zMeters = 0
): { x: number; y: number; z: number } {
  return {
    x: xPx * WORLD_PX_TO_METERS,
    y: (groundYPx - yPx) * WORLD_PX_TO_METERS,
    z: zMeters,
  };
}
