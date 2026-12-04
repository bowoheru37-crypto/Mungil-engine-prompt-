import { createXorshift32, fnv1a32, fnv1a32Hex } from './binaryFoundation';
import {
  createInitialNpcRoster,
  interactWithNearestNpc,
  stepNpcRoster,
  type NpcAgentState,
} from './npcWorldAgent';
import {
  SpatialHashGrid3D,
  raycastWorld3D,
  resolveCharacterCapsuleMotion,
  type AabbCollider3D,
  type RaycastHit3D,
  type Vec3,
} from './physics3d';
import type { ArtStyleId, WeatherKind } from './types';
import type { GlbExtractedMesh } from './universalAssetImporter';

export type SandboxDimension = '3d' | '2.5d' | '2d';
export type SandboxBiomeId = 'meadow' | 'ruins' | 'cyber_grid' | 'volcanic' | 'coastal';
export type SandboxPrefabKind =
  | 'tree'
  | 'rock'
  | 'tower'
  | 'lantern'
  | 'crystal'
  | 'wall'
  | 'platform'
  | 'turret'
  | 'custom_glb'
  | 'custom_sprite';

export interface SandboxProp {
  id: number;
  kind: SandboxPrefabKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  colorHex?: string;
  resourceLeft: number;
  label?: string;
  customMeshId?: string;
  customSpriteUrl?: string;
}

export interface SandboxCompanion {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  bobPhase: number;
}

export interface SandboxInputFrame {
  moveX: number; // -1..1 (A/D)
  moveZ: number; // -1..1 (W/S, negative forward in 3D)
  jumpPressed: boolean;
  sprintHeld: boolean;
  actionPressed: boolean;
  yawRadians?: number;
}

export interface SandboxCustomAssetSlot {
  id: string;
  name: string;
  kind: 'glb' | 'sprite';
  mesh?: GlbExtractedMesh;
  dataUrl?: string;
}

export interface OpenWorldSandboxState {
  seed: number;
  dimension: SandboxDimension;
  styleId: ArtStyleId;
  biome: SandboxBiomeId;
  weather: WeatherKind;
  worldRadius: number;
  gridSnap: number; // 0 = free, 1 = 1m CAD snap, 2 = 2m snap
  creativeFreeBuild: boolean;
  selectedPrefab: SandboxPrefabKind;
  timeOfDay: number; // 0..24 hours (14.5 = crisp sunlit afternoon)
  player: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    yaw: number;
    grounded: boolean;
    hp: number;
    maxHp: number;
    stamina: number;
    moveDist: number;
    facingSign: 1 | -1;
  };
  companion: SandboxCompanion;
  resources: {
    wood: number;
    stone: number;
    crystal: number;
    score: number;
  };
  props: SandboxProp[];
  npcs: NpcAgentState[];
  tickCount: number;
  builtPropCount: number;
  nextPropId: number;
  customAssets: SandboxCustomAssetSlot[];
  activeCustomAssetId: string | null;
  statusMessage: string;
}

export function buildSandboxColliderList(props: SandboxProp[]): AabbCollider3D[] {
  const colliders: AabbCollider3D[] = [];
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.kind === 'tower') {
      const r = 1.4 * p.scale;
      colliders.push({
        id: p.id,
        minX: p.x - r,
        minY: p.y,
        minZ: p.z - r,
        maxX: p.x + r,
        maxY: p.y + 5.8 * p.scale,
        maxZ: p.z + r,
        label: p.label ?? 'Tower',
      });
    } else if (p.kind === 'wall') {
      const hw = 1.05 * p.scale;
      colliders.push({
        id: p.id,
        minX: p.x - hw,
        minY: p.y,
        minZ: p.z - hw,
        maxX: p.x + hw,
        maxY: p.y + 2.0 * p.scale,
        maxZ: p.z + hw,
        label: p.label ?? 'Wall',
      });
    } else if (p.kind === 'rock') {
      const r = 0.85 * p.scale;
      colliders.push({
        id: p.id,
        minX: p.x - r,
        minY: p.y,
        minZ: p.z - r,
        maxX: p.x + r,
        maxY: p.y + 1.2 * p.scale,
        maxZ: p.z + r,
        label: p.label ?? 'Boulder',
      });
    } else if (p.kind === 'platform') {
      const hs = 1.95 * p.scale;
      colliders.push({
        id: p.id,
        minX: p.x - hs,
        minY: p.y,
        minZ: p.z - hs,
        maxX: p.x + hs,
        maxY: p.y + 0.45 * p.scale,
        maxZ: p.z + hs,
        walkable: true,
        label: p.label ?? 'Platform',
      });
    }
  }
  return colliders;
}

export function raycastSandboxWorld(
  state: OpenWorldSandboxState,
  origin: Vec3,
  direction: Vec3,
  maxDist = 64
): RaycastHit3D {
  const grid = new SpatialHashGrid3D(8);
  const colliders = buildSandboxColliderList(state.props);
  for (const col of colliders) grid.insert(col);
  return raycastWorld3D(origin, direction, maxDist, grid);
}

export const SANDBOX_PREFAB_META: Array<{
  kind: SandboxPrefabKind;
  label: string;
  shortRole: string;
  cost: { wood: number; stone: number; crystal: number };
}> = [
  { kind: 'tower', label: 'Ruins Tower', shortRole: 'Landmark Spire', cost: { wood: 2, stone: 3, crystal: 0 } },
  { kind: 'lantern', label: 'Sun Lantern', shortRole: 'Warm Point Light', cost: { wood: 1, stone: 1, crystal: 1 } },
  { kind: 'crystal', label: 'Aether Crystal', shortRole: 'Energy Beacon', cost: { wood: 0, stone: 1, crystal: 2 } },
  { kind: 'tree', label: 'Canopy Tree', shortRole: 'Organic Cover', cost: { wood: 1, stone: 0, crystal: 0 } },
  { kind: 'rock', label: 'Basalt Boulder', shortRole: 'Terrain Stone', cost: { wood: 0, stone: 1, crystal: 0 } },
  { kind: 'wall', label: 'Timber Wall', shortRole: 'CAD Fortification', cost: { wood: 2, stone: 1, crystal: 0 } },
  { kind: 'platform', label: 'Sky Platform', shortRole: 'Walkable Deck', cost: { wood: 2, stone: 2, crystal: 0 } },
  { kind: 'turret', label: 'Pulse Turret', shortRole: 'Defense Node', cost: { wood: 1, stone: 2, crystal: 2 } },
];

export function snapCadCoordinate(value: number, step: number): number {
  if (!Number.isFinite(step) || step <= 0) return Number(value.toFixed(3));
  return Math.round(value / step) * step;
}

export function resolveDimensionFromGenre(genreId: string): SandboxDimension {
  if (genreId === 'open_world_2d') return '2d';
  if (genreId === 'open_world_2_5d') return '2.5d';
  return '3d';
}

export function resolveBiomeFromPrompt(prompt: string, styleId: ArtStyleId): SandboxBiomeId {
  const low = prompt.toLowerCase();
  if (/\b(cyber|cyberpunk|neon|sci-fi|scifi|futuristic|matrix|tech)\b/.test(low) || styleId === 'cyberpunk') return 'cyber_grid';
  if (/\b(volcano|volcanic|lava|obsidian|ash|ashes|magma|dark)\b/.test(low) || styleId === 'dark') return 'volcanic';
  if (/\b(coast|coastal|beach|island|ocean|water|lake|pulau|pantai)\b/.test(low) || styleId === 'watercolor') return 'coastal';
  if (/\b(ruin|ruins|temple|ancient|candi|desert|stone|dungeon)\b/.test(low) || styleId === 'isometric') return 'ruins';
  return 'meadow';
}

/**
 * Continuous multi-octave deterministic terrain heightfield.
 * Keeps center spawn plateau (r < 7m) gently level so the hero never spawns buried or on a wall.
 */
export function sampleTerrainHeight(x: number, z: number, seed: number, biome: SandboxBiomeId): number {
  const phaseA = ((seed & 0xff) / 255) * Math.PI * 2;
  const phaseB = (((seed >>> 8) & 0xff) / 255) * Math.PI * 2;
  const r = Math.hypot(x, z);
  const spawnBlend = Math.min(1, Math.max(0, (r - 5.5) / 8.5));

  const w1 = Math.sin(x * 0.085 + phaseA) * Math.cos(z * 0.085 - phaseB);
  const w2 = Math.sin((x * 0.19 - z * 0.14) + phaseB) * 0.45;
  const w3 = Math.cos((x * 0.34 + z * 0.29) - phaseA) * 0.18;

  let amplitude = 2.6;
  if (biome === 'cyber_grid') amplitude = 1.6;
  else if (biome === 'volcanic') amplitude = 3.8;
  else if (biome === 'coastal') amplitude = 2.2;
  else if (biome === 'ruins') amplitude = 2.9;

  const rawHeight = (w1 + w2 + w3) * amplitude;
  // Gentle crater terrace around perimeter (r > 52m) to naturally frame the outdoor horizon
  const rimLift = Math.max(0, (r - 52) * 0.18);
  const plateau = biome === 'cyber_grid' ? Math.round(rawHeight * 2) * 0.5 : rawHeight;
  return Number((plateau * spawnBlend + rimLift).toFixed(3));
}

export function resolveLocalBiome(x: number, z: number, defaultBiome: SandboxBiomeId): SandboxBiomeId {
  const dist = Math.hypot(x, z);
  if (dist < 18) return defaultBiome;
  if (x > 22 && z < -12) return 'ruins';
  if (x < -22 && z < -14) return 'cyber_grid';
  if (z > 24 && x > -15) return 'coastal';
  if (x < -20 && z > 20) return 'volcanic';
  return defaultBiome;
}

export function createOpenWorldSandbox(opts: {
  seed?: number;
  prompt?: string;
  dimension?: SandboxDimension;
  styleId?: ArtStyleId;
  weather?: WeatherKind;
}): OpenWorldSandboxState {
  const seed = (opts.seed ?? fnv1a32(opts.prompt || 'Open World Sandbox')) >>> 0;
  const styleId = opts.styleId ?? 'anime';
  const biome = resolveBiomeFromPrompt(opts.prompt ?? '', styleId);
  const dimension: SandboxDimension = opts.dimension ?? '3d';
  const weather: WeatherKind = opts.weather ?? 'Cerah';
  const worldRadius = 64;
  const rng = createXorshift32(seed || 1337);

  const props: SandboxProp[] = [];
  let nextPropId = 1;

  const pushProp = (kind: SandboxPrefabKind, x: number, z: number, scale = 1, rotY = 0, label?: string) => {
    const y = sampleTerrainHeight(x, z, seed, biome);
    props.push({
      id: nextPropId++,
      kind,
      x: Number(x.toFixed(2)),
      y,
      z: Number(z.toFixed(2)),
      rotY,
      scale: Number(scale.toFixed(2)),
      resourceLeft: kind === 'crystal' ? 3 : kind === 'rock' || kind === 'tree' ? 2 : 1,
      ...(label ? { label } : {}),
    });
  };

  // Signature central vista landmarks visible immediately from spawn (0, 0) looking North (-Z)
  pushProp('tower', 0, -18, 1.35, 0, 'Sanctuary Spire');
  pushProp('lantern', -4.2, -7.5, 1.0, 0.4, 'Gate Lantern W');
  pushProp('lantern', 4.2, -7.5, 1.0, -0.4, 'Gate Lantern E');
  pushProp('crystal', 6.8, -11.5, 1.15, 0.2, 'Dawn Crystal');
  pushProp('platform', -8, -10, 1.1, 0, 'Timber Overlook');

  // Quadrant focal clusters at 20-44m so exploration always has landmarks & micro-vignettes every 8-12m
  const landmarkAngles = [0.25, 1.25, 2.35, 3.4, 4.45, 5.45];
  for (let i = 0; i < landmarkAngles.length; i++) {
    const a = landmarkAngles[i];
    const dist = 24 + rng() * 14;
    const lx = Math.cos(a) * dist;
    const lz = Math.sin(a) * dist;
    pushProp(i % 2 === 0 ? 'tower' : 'turret', lx, lz, 0.95 + rng() * 0.35, a);
    pushProp('lantern', lx + 3.2, lz + 2.4, 0.95, 0);
  }

  // Natural tree & rock groves + Aether Crystals (keep spawn circle r < 6m clear!)
  for (let i = 0; i < 64; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = 8.5 + rng() * (worldRadius - 12);
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    const roll = rng();
    const kind: SandboxPrefabKind =
      roll < 0.48 ? 'tree' : roll < 0.76 ? 'rock' : roll < 0.9 ? 'crystal' : 'wall';
    const sc = 0.85 + rng() * 0.45;
    pushProp(kind, px, pz, sc, rng() * Math.PI * 2);
  }

  const spawnY = sampleTerrainHeight(0, 0, seed, biome);
  const npcs = createInitialNpcRoster(seed, (nx, nz) => sampleTerrainHeight(nx, nz, seed, biome), biome);
  return {
    seed,
    dimension,
    styleId,
    biome,
    weather,
    worldRadius,
    gridSnap: 1,
    creativeFreeBuild: true,
    selectedPrefab: 'tower',
    timeOfDay: 14.5,
    player: {
      x: 0,
      y: spawnY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // Facing North (-Z) toward Sanctuary Spire landmark
      grounded: true,
      hp: 100,
      maxHp: 100,
      stamina: 100,
      moveDist: 0,
      facingSign: 1,
    },
    companion: {
      x: -2.1,
      y: spawnY + 1.4,
      z: 1.5,
      vx: 0,
      vz: 0,
      bobPhase: 0,
    },
    resources: {
      wood: 12,
      stone: 10,
      crystal: 6,
      score: 0,
    },
    props,
    npcs,
    tickCount: 0,
    builtPropCount: 0,
    nextPropId,
    customAssets: [],
    activeCustomAssetId: null,
    statusMessage: 'Open World Sandbox siap — eksplorasi, bangun CAD snap, temui NPC, atau pasang asset custom.',
  };
}

export function stepOpenWorldSandbox(
  state: OpenWorldSandboxState,
  input: SandboxInputFrame,
  rawDt: number
): void {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  // Advance subtle day-night cycle (~1 game hour per 25 real seconds)
  state.timeOfDay = (state.timeOfDay + dt * 0.04) % 24;

  const p = state.player;
  const speed = input.sprintHeld && p.stamina > 2 ? 12.8 : 8.2;
  if (input.sprintHeld && (Math.abs(input.moveX) > 0.05 || Math.abs(input.moveZ) > 0.05)) {
    p.stamina = Math.max(0, p.stamina - dt * 24);
  } else {
    p.stamina = Math.min(100, p.stamina + dt * 18);
  }

  // Camera-relative or world-axis velocity
  const mag = Math.hypot(input.moveX, input.moveZ);
  const nx = mag > 1 ? input.moveX / mag : input.moveX;
  const nz = mag > 1 ? input.moveZ / mag : input.moveZ;

  let worldDirX = nx;
  let worldDirZ = nz;
  if (typeof input.yawRadians === 'number' && Number.isFinite(input.yawRadians)) {
    const cy = Math.cos(input.yawRadians);
    const sy = Math.sin(input.yawRadians);
    worldDirX = nx * cy + nz * sy;
    worldDirZ = -nx * sy + nz * cy;
  }

  const targetVx = worldDirX * speed;
  const targetVz = worldDirZ * speed;
  const accel = 1 - Math.exp(-14 * dt);
  p.vx += (targetVx - p.vx) * accel;
  p.vz += (targetVz - p.vz) * accel;

  if (Math.abs(p.vx) > 0.15) {
    p.facingSign = p.vx >= 0 ? 1 : -1;
  }
  if (Math.hypot(p.vx, p.vz) > 0.35) {
    p.yaw = Math.atan2(p.vx, p.vz);
  }

  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.moveDist += Math.hypot(p.vx, p.vz) * dt;

  // Keep player smoothly inside circular open-world horizon perimeter
  const radialDist = Math.hypot(p.x, p.z);
  const maxR = state.worldRadius - 2;
  if (radialDist > maxR) {
    const s = maxR / radialDist;
    p.x *= s;
    p.z *= s;
  }

  // Broadphase SpatialHashGrid + Narrowphase Capsule vs AABB obstacle & walkable deck physics
  const physicsGrid = new SpatialHashGrid3D(8);
  const obstaclesForNpc: Array<{ x: number; z: number; radius: number }> = [];
  for (const col of buildSandboxColliderList(state.props)) {
    physicsGrid.insert(col);
  }
  for (const prop of state.props) {
    if (prop.kind === 'tower' || prop.kind === 'wall' || prop.kind === 'rock') {
      obstaclesForNpc.push({ x: prop.x, z: prop.z, radius: prop.kind === 'tower' ? 1.5 : 1.0 });
    }
  }

  const resolved = resolveCharacterCapsuleMotion({ x: p.x, y: p.y, z: p.z }, 0.45, 1.75, physicsGrid);
  p.x = resolved.x;
  p.z = resolved.z;

  const groundY = sampleTerrainHeight(p.x, p.z, state.seed, state.biome);
  let surfaceY = resolved.steppedUp ? Math.max(groundY, resolved.y) : groundY;
  for (const prop of state.props) {
    if (prop.kind === 'platform') {
      const halfSpan = 2.0 * prop.scale;
      if (Math.abs(p.x - prop.x) <= halfSpan && Math.abs(p.z - prop.z) <= halfSpan) {
        const deckY = prop.y + 0.45 * prop.scale;
        if (p.y >= deckY - 0.65 && deckY > surfaceY) {
          surfaceY = deckY;
        }
      }
    }
  }

  if (input.jumpPressed && p.grounded) {
    p.vy = 9.4;
    p.grounded = false;
  }

  p.vy -= 24.0 * dt;
  p.y += p.vy * dt;
  if (p.y <= surfaceY) {
    p.y = surfaceY;
    p.vy = 0;
    p.grounded = true;
  } else {
    p.grounded = false;
  }

  // Update dynamic biome display based on location
  state.biome = resolveLocalBiome(p.x, p.z, state.biome);
  state.tickCount = (state.tickCount || 0) + 1;

  // Step RUN77 NPC agents (every tick at smooth frame-independent dt)
  if (Array.isArray(state.npcs) && state.npcs.length > 0) {
    stepNpcRoster(
      state.npcs,
      p.x,
      p.z,
      state.tickCount * dt,
      dt,
      (nx, nz) => sampleTerrainHeight(nx, nz, state.seed, state.biome),
      obstaclesForNpc,
      state.builtPropCount || 0
    );
  }

  // Companion Luma Drone follows smoothly behind & above hero
  state.companion.bobPhase += dt * 3.1;
  const targetCompX = p.x - Math.sin(p.yaw) * 2.2 - 1.1;
  const targetCompZ = p.z - Math.cos(p.yaw) * 2.2 + 0.8;
  const compFollow = 1 - Math.exp(-5.2 * dt);
  state.companion.x += (targetCompX - state.companion.x) * compFollow;
  state.companion.z += (targetCompZ - state.companion.z) * compFollow;
  const compGround = sampleTerrainHeight(state.companion.x, state.companion.z, state.seed, state.biome);
  const targetCompY = Math.max(p.y, compGround) + 1.65 + Math.sin(state.companion.bobPhase) * 0.24;
  state.companion.y += (targetCompY - state.companion.y) * compFollow;
}

export function placeSandboxProp(
  state: OpenWorldSandboxState,
  targetX: number,
  targetZ: number,
  kindOverride?: SandboxPrefabKind
): { ok: boolean; prop?: SandboxProp; reason?: string } {
  const kind = kindOverride ?? state.selectedPrefab;
  const sx = snapCadCoordinate(targetX, state.gridSnap);
  const sz = snapCadCoordinate(targetZ, state.gridSnap);
  if (Math.hypot(sx, sz) > state.worldRadius - 1.5) {
    return { ok: false, reason: 'Di luar batas perimeter dunia.' };
  }
  if (state.props.length >= 260) {
    return { ok: false, reason: 'Batas prop dunia (260) tercapai untuk menjaga performa.' };
  }

  const meta = SANDBOX_PREFAB_META.find((m) => m.kind === kind);
  if (!state.creativeFreeBuild && meta) {
    if (
      state.resources.wood < meta.cost.wood ||
      state.resources.stone < meta.cost.stone ||
      state.resources.crystal < meta.cost.crystal
    ) {
      return { ok: false, reason: 'Material tidak cukup — panen crystal/tree/rock dulu.' };
    }
    state.resources.wood -= meta.cost.wood;
    state.resources.stone -= meta.cost.stone;
    state.resources.crystal -= meta.cost.crystal;
  }

  const sy = sampleTerrainHeight(sx, sz, state.seed, state.biome);
  const activeCustom = state.customAssets.find((a) => a.id === state.activeCustomAssetId);
  const prop: SandboxProp = {
    id: state.nextPropId++,
    kind,
    x: sx,
    y: sy,
    z: sz,
    rotY: Number((state.player.yaw || 0).toFixed(2)),
    scale: 1,
    resourceLeft: kind === 'crystal' ? 3 : 2,
    ...(kind === 'custom_glb' && activeCustom?.kind === 'glb'
      ? { customMeshId: activeCustom.id, label: activeCustom.name, colorHex: activeCustom.mesh?.baseColorHex }
      : {}),
    ...(kind === 'custom_sprite' && activeCustom?.kind === 'sprite'
      ? { customSpriteUrl: activeCustom.dataUrl, label: activeCustom.name }
      : {}),
  };
  state.props.push(prop);
  state.builtPropCount = (state.builtPropCount || 0) + 1;
  state.resources.score += 25;
  state.statusMessage = `Built ${prop.label ?? kind} at (${sx}, ${sz})`;
  return { ok: true, prop };
}

export function harvestOrInteractNearest(state: OpenWorldSandboxState, maxRadius = 4.2): {
  harvested: boolean;
  kind?: SandboxPrefabKind | 'npc';
  rewardText?: string;
} {
  if (Array.isArray(state.npcs) && state.npcs.length > 0) {
    const npcCmd = interactWithNearestNpc(
      state.npcs,
      state.player.x,
      state.player.z,
      state.resources,
      state.builtPropCount || 0,
      state.tickCount || 0,
      maxRadius
    );
    if (npcCmd) {
      state.statusMessage = npcCmd.text;
      return { harvested: true, kind: 'npc', rewardText: npcCmd.text };
    }
  }

  let bestIdx = -1;
  let bestDist = maxRadius;
  for (let i = 0; i < state.props.length; i++) {
    const prop = state.props[i];
    const d = Math.hypot(prop.x - state.player.x, prop.z - state.player.z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) {
    state.statusMessage = 'Dekati crystal, tree, rock, atau NPC lalu tekan Gather [F].';
    return { harvested: false };
  }

  const target = state.props[bestIdx];
  let rewardText = '+1 Material';
  if (target.kind === 'crystal') {
    state.resources.crystal += 2;
    state.resources.score += 60;
    rewardText = '+2 Crystal (+60 Score)';
  } else if (target.kind === 'tree') {
    state.resources.wood += 2;
    state.resources.score += 35;
    rewardText = '+2 Wood (+35 Score)';
  } else if (target.kind === 'rock' || target.kind === 'wall') {
    state.resources.stone += 2;
    state.resources.score += 35;
    rewardText = '+2 Stone (+35 Score)';
  } else {
    state.resources.stone += 1;
    state.resources.score += 20;
    rewardText = '+1 Salvage';
  }

  target.resourceLeft -= 1;
  if (target.resourceLeft <= 0) {
    state.props.splice(bestIdx, 1);
  }
  state.statusMessage = `Harvested ${target.kind}: ${rewardText}`;
  return { harvested: true, kind: target.kind, rewardText };
}

export function removeNearestProp(state: OpenWorldSandboxState, maxRadius = 4.8): boolean {
  let bestIdx = -1;
  let bestDist = maxRadius;
  for (let i = 0; i < state.props.length; i++) {
    const d = Math.hypot(state.props[i].x - state.player.x, state.props[i].z - state.player.z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return false;
  const removed = state.props.splice(bestIdx, 1)[0];
  state.statusMessage = `Removed ${removed.kind} (${removed.x}, ${removed.z})`;
  return true;
}

export function attachCustomAssetToSandbox(
  state: OpenWorldSandboxState,
  slot: SandboxCustomAssetSlot
): void {
  const existing = state.customAssets.findIndex((a) => a.id === slot.id);
  if (existing >= 0) {
    state.customAssets[existing] = slot;
  } else {
    state.customAssets = [slot, ...state.customAssets].slice(0, 12);
  }
  state.activeCustomAssetId = slot.id;
  state.selectedPrefab = slot.kind === 'glb' ? 'custom_glb' : 'custom_sprite';
  state.statusMessage = `Bound custom ${slot.kind.toUpperCase()} "${slot.name}" into Open World Sandbox.`;
}

export function serializeSandboxWorld(state: OpenWorldSandboxState): string {
  const compact = {
    v: 1,
    seed: state.seed,
    dimension: state.dimension,
    styleId: state.styleId,
    biome: state.biome,
    weather: state.weather,
    gridSnap: state.gridSnap,
    timeOfDay: Number(state.timeOfDay.toFixed(2)),
    player: {
      x: Number(state.player.x.toFixed(2)),
      y: Number(state.player.y.toFixed(2)),
      z: Number(state.player.z.toFixed(2)),
      yaw: Number(state.player.yaw.toFixed(2)),
    },
    resources: state.resources,
    props: state.props.slice(0, 260).map((p) => ({
      id: p.id,
      kind: p.kind,
      x: p.x,
      y: p.y,
      z: p.z,
      rotY: p.rotY,
      scale: p.scale,
      resourceLeft: p.resourceLeft,
      ...(p.label ? { label: p.label } : {}),
    })),
  };
  const body = JSON.stringify(compact);
  const checksum = fnv1a32Hex(body);
  return JSON.stringify({ ...compact, checksum });
}

export function deserializeSandboxWorld(rawJson: string): OpenWorldSandboxState | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (parsed.v !== 1 || typeof parsed.seed !== 'number') return null;
    const { checksum, ...rest } = parsed;
    if (typeof checksum !== 'string' || fnv1a32Hex(JSON.stringify(rest)) !== checksum) return null;

    const base = createOpenWorldSandbox({
      seed: parsed.seed,
      dimension: (parsed.dimension as SandboxDimension) || '3d',
      styleId: (parsed.styleId as ArtStyleId) || 'anime',
      weather: (parsed.weather as WeatherKind) || 'Cerah',
    });

    const pObj = (parsed.player as Record<string, number> | undefined) ?? {};
    if (Number.isFinite(pObj.x) && Number.isFinite(pObj.z)) {
      base.player.x = pObj.x;
      base.player.z = pObj.z;
      base.player.y = Number.isFinite(pObj.y)
        ? pObj.y
        : sampleTerrainHeight(pObj.x, pObj.z, base.seed, base.biome);
      base.player.yaw = Number.isFinite(pObj.yaw) ? pObj.yaw : 0;
    }
    if (typeof parsed.gridSnap === 'number') base.gridSnap = parsed.gridSnap;
    if (typeof parsed.timeOfDay === 'number') base.timeOfDay = parsed.timeOfDay;
    if (parsed.resources && typeof parsed.resources === 'object') {
      const r = parsed.resources as Record<string, number>;
      base.resources = {
        wood: Number.isFinite(r.wood) ? r.wood : 12,
        stone: Number.isFinite(r.stone) ? r.stone : 10,
        crystal: Number.isFinite(r.crystal) ? r.crystal : 6,
        score: Number.isFinite(r.score) ? r.score : 0,
      };
    }
    if (Array.isArray(parsed.props)) {
      base.props = parsed.props
        .filter((pr): pr is SandboxProp => Boolean(pr && typeof pr.x === 'number' && typeof pr.z === 'number' && typeof pr.kind === 'string'))
        .slice(0, 260);
      base.nextPropId = base.props.reduce((max, pr) => Math.max(max, pr.id || 0), 0) + 1;
    }
    return base;
  } catch {
    return null;
  }
}
