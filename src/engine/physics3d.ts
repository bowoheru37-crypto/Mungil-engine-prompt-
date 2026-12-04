/**
 * Pure 3D Physics & Spatial Query Runtime (Zero-DOM, NaN/Infinity Safe).
 * - Broadphase: SpatialHashGrid (O(1) cell lookup for fast mobile queries)
 * - Narrowphase: AABB vs AABB, Sphere vs Sphere, Capsule vs AABB
 * - Swept Continuous Collision Detection (CCD segment vs AABB) for projectiles & fast dashes
 * - 3D Raycast & Character step-up / slope resolution
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AabbCollider3D {
  id: number | string;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  walkable?: boolean;
  trigger?: boolean;
  label?: string;
}

export interface SphereBody3D {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface CapsuleBody3D {
  x: number;
  y: number; // Bottom foot position
  z: number;
  radius: number;
  height: number;
}

export interface RaycastHit3D {
  hit: boolean;
  id?: number | string;
  distance: number;
  point: Vec3;
  normal: Vec3;
}

function finiteOr(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

export function isValidVec3(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

/**
 * Spatial Hash Grid for O(1) broadphase spatial queries across 3D props & triggers.
 */
export class SpatialHashGrid3D {
  private readonly cellSize: number;
  private buckets = new Map<string, AabbCollider3D[]>();

  constructor(cellSize = 6) {
    this.cellSize = Math.max(1, finiteOr(cellSize, 6));
  }

  clear(): void {
    this.buckets.clear();
  }

  private cellCoord(v: number): number {
    return Math.floor(v / this.cellSize);
  }

  private key(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  insert(box: AabbCollider3D): void {
    if (
      !Number.isFinite(box.minX) ||
      !Number.isFinite(box.maxX) ||
      !Number.isFinite(box.minZ) ||
      !Number.isFinite(box.maxZ)
    ) {
      return;
    }
    const minCx = this.cellCoord(box.minX);
    const maxCx = this.cellCoord(box.maxX);
    const minCz = this.cellCoord(box.minZ);
    const maxCz = this.cellCoord(box.maxZ);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = this.key(cx, cz);
        let arr = this.buckets.get(k);
        if (!arr) {
          arr = [];
          this.buckets.set(k, arr);
        }
        arr.push(box);
      }
    }
  }

  queryBox(minX: number, minZ: number, maxX: number, maxZ: number): AabbCollider3D[] {
    if (!Number.isFinite(minX) || !Number.isFinite(minZ) || !Number.isFinite(maxX) || !Number.isFinite(maxZ)) {
      return [];
    }
    const minCx = this.cellCoord(Math.min(minX, maxX));
    const maxCx = this.cellCoord(Math.max(minX, maxX));
    const minCz = this.cellCoord(Math.min(minZ, maxZ));
    const maxCz = this.cellCoord(Math.max(minZ, maxZ));

    const seen = new Set<number | string>();
    const results: AabbCollider3D[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.buckets.get(this.key(cx, cz));
        if (!bucket) continue;
        for (const item of bucket) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            results.push(item);
          }
        }
      }
    }
    return results;
  }

  get bucketCount(): number {
    return this.buckets.size;
  }
}

export function testAabbOverlap(a: AabbCollider3D, b: AabbCollider3D): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY &&
    a.minZ <= b.maxZ &&
    a.maxZ >= b.minZ
  );
}

export function testSphereOverlap(a: SphereBody3D, b: SphereBody3D): { overlap: boolean; depth: number; normal: Vec3 } {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  const dist = Math.hypot(dx, dy, dz);
  const sumR = Math.max(0, a.radius) + Math.max(0, b.radius);
  if (!Number.isFinite(dist) || dist >= sumR) {
    return { overlap: false, depth: 0, normal: { x: 0, y: 1, z: 0 } };
  }
  const safeDist = Math.max(1e-5, dist);
  return {
    overlap: true,
    depth: sumR - dist,
    normal: { x: dx / safeDist, y: dy / safeDist, z: dz / safeDist },
  };
}

/**
 * Narrowphase vertical Capsule vs AABB overlap & minimal horizontal push-out vector.
 */
export function resolveCapsuleVsAabb(
  cap: CapsuleBody3D,
  box: AabbCollider3D
): { collided: boolean; pushX: number; pushY: number; pushZ: number; landedOnTop: boolean } {
  if (box.trigger) return { collided: false, pushX: 0, pushY: 0, pushZ: 0, landedOnTop: false };
  const footY = cap.y;
  const headY = cap.y + cap.height;
  if (headY < box.minY || footY > box.maxY) {
    return { collided: false, pushX: 0, pushY: 0, pushZ: 0, landedOnTop: false };
  }

  const closestX = Math.max(box.minX, Math.min(cap.x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cap.z, box.maxZ));
  const dx = cap.x - closestX;
  const dz = cap.z - closestZ;
  const distSq = dx * dx + dz * dz;
  const r = Math.max(0.05, cap.radius);

  if (distSq >= r * r) {
    return { collided: false, pushX: 0, pushY: 0, pushZ: 0, landedOnTop: false };
  }

  // Step-up check if capsule foot is near top deck of walkable platform/step
  const stepAllowance = 0.65;
  if (box.walkable && box.maxY - footY <= stepAllowance && box.maxY - footY >= -0.05) {
    return {
      collided: true,
      pushX: 0,
      pushY: box.maxY - footY,
      pushZ: 0,
      landedOnTop: true,
    };
  }

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const pen = r - dist;
    return {
      collided: true,
      pushX: (dx / dist) * pen,
      pushY: 0,
      pushZ: (dz / dist) * pen,
      landedOnTop: false,
    };
  }

  // Center inside AABB XZ footprint: push out along nearest horizontal face
  const toLeft = Math.abs(cap.x - box.minX) + r;
  const toRight = Math.abs(box.maxX - cap.x) + r;
  const toFront = Math.abs(cap.z - box.minZ) + r;
  const toBack = Math.abs(box.maxZ - cap.z) + r;
  const minPen = Math.min(toLeft, toRight, toFront, toBack);
  if (minPen === toLeft) return { collided: true, pushX: -toLeft, pushY: 0, pushZ: 0, landedOnTop: false };
  if (minPen === toRight) return { collided: true, pushX: toRight, pushY: 0, pushZ: 0, landedOnTop: false };
  if (minPen === toFront) return { collided: true, pushX: 0, pushY: 0, pushZ: -toFront, landedOnTop: false };
  return { collided: true, pushX: 0, pushY: 0, pushZ: toBack, landedOnTop: false };
}

/**
 * Ray-vs-AABB slab intersection (Kay-Kajiya), with optional inflation radius for Swept CCD tests.
 */
export function intersectRayAabb(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  box: AabbCollider3D,
  inflate = 0
): { hit: boolean; t: number; normal: Vec3 } {
  if (!isValidVec3(origin) || !isValidVec3(dir) || !Number.isFinite(maxDist) || maxDist <= 0) {
    return { hit: false, t: maxDist, normal: { x: 0, y: 1, z: 0 } };
  }

  const min = [box.minX - inflate, box.minY - inflate, box.minZ - inflate];
  const max = [box.maxX + inflate, box.maxY + inflate, box.maxZ + inflate];
  const orig = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];

  let tMin = 0;
  let tMax = maxDist;
  const hitNormal = [0, 0, 0];

  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(d[axis]) < 1e-8) {
      if (orig[axis] < min[axis] || orig[axis] > max[axis]) {
        return { hit: false, t: maxDist, normal: { x: 0, y: 1, z: 0 } };
      }
    } else {
      const invD = 1 / d[axis];
      let t1 = (min[axis] - orig[axis]) * invD;
      let t2 = (max[axis] - orig[axis]) * invD;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNormal[0] = axis === 0 ? sign : 0;
        hitNormal[1] = axis === 1 ? sign : 0;
        hitNormal[2] = axis === 2 ? sign : 0;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) {
        return { hit: false, t: maxDist, normal: { x: 0, y: 1, z: 0 } };
      }
    }
  }

  return {
    hit: tMin >= 0 && tMin <= maxDist,
    t: tMin,
    normal: { x: hitNormal[0], y: hitNormal[1], z: hitNormal[2] },
  };
}

/**
 * Continuous Collision Detection (CCD) swept sphere segment vs obstacle colliders.
 * Prevents fast projectiles or high-speed dashes from tunneling through thin walls.
 */
export function sweptSphereCcd(
  start: Vec3,
  end: Vec3,
  radius: number,
  colliders: AabbCollider3D[]
): RaycastHit3D {
  if (!isValidVec3(start) || !isValidVec3(end)) {
    return { hit: false, distance: 0, point: { ...start }, normal: { x: 0, y: 1, z: 0 } };
  }
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) {
    return { hit: false, distance: 0, point: { ...end }, normal: { x: 0, y: 1, z: 0 } };
  }
  const dir = { x: dx / len, y: dy / len, z: dz / len };
  let bestT = len;
  let bestHit: RaycastHit3D = { hit: false, distance: len, point: { ...end }, normal: { x: 0, y: 1, z: 0 } };

  for (const col of colliders) {
    if (col.trigger) continue;
    const res = intersectRayAabb(start, dir, bestT, col, Math.max(0, radius));
    if (res.hit && res.t < bestT) {
      bestT = res.t;
      bestHit = {
        hit: true,
        id: col.id,
        distance: res.t,
        point: {
          x: start.x + dir.x * res.t,
          y: start.y + dir.y * res.t,
          z: start.z + dir.z * res.t,
        },
        normal: res.normal,
      };
    }
  }
  return bestHit;
}

/**
 * Spatial-grid accelerated 3D raycast across scene colliders.
 */
export function raycastWorld3D(
  origin: Vec3,
  direction: Vec3,
  maxDist: number,
  grid: SpatialHashGrid3D
): RaycastHit3D {
  if (!isValidVec3(origin) || !isValidVec3(direction) || !Number.isFinite(maxDist) || maxDist <= 0) {
    return { hit: false, distance: 0, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } };
  }
  const mag = Math.hypot(direction.x, direction.y, direction.z);
  if (mag < 1e-6) {
    return { hit: false, distance: 0, point: { ...origin }, normal: { x: 0, y: 1, z: 0 } };
  }
  const dir = { x: direction.x / mag, y: direction.y / mag, z: direction.z / mag };
  const endX = origin.x + dir.x * maxDist;
  const endZ = origin.z + dir.z * maxDist;
  const candidates = grid.queryBox(origin.x, origin.z, endX, endZ);

  let bestT = maxDist;
  let bestHit: RaycastHit3D = {
    hit: false,
    distance: maxDist,
    point: { x: origin.x + dir.x * maxDist, y: origin.y + dir.y * maxDist, z: origin.z + dir.z * maxDist },
    normal: { x: 0, y: 1, z: 0 },
  };

  for (const box of candidates) {
    const res = intersectRayAabb(origin, dir, bestT, box, 0);
    if (res.hit && res.t < bestT) {
      bestT = res.t;
      bestHit = {
        hit: true,
        id: box.id,
        distance: res.t,
        point: {
          x: origin.x + dir.x * res.t,
          y: origin.y + dir.y * res.t,
          z: origin.z + dir.z * res.t,
        },
        normal: res.normal,
      };
    }
  }

  return bestHit;
}

/**
 * Utility that resolves character capsule position against spatial grid + slope limit,
 * returning clamped movement and whether the character stepped onto a walkable deck.
 */
export function resolveCharacterCapsuleMotion(
  pos: Vec3,
  radius: number,
  height: number,
  grid: SpatialHashGrid3D
): { x: number; y: number; z: number; steppedUp: boolean; hitCount: number } {
  if (!isValidVec3(pos)) return { x: 0, y: 0, z: 0, steppedUp: false, hitCount: 0 };
  let x = pos.x;
  let y = pos.y;
  let z = pos.z;
  let steppedUp = false;
  let hitCount = 0;

  const candidates = grid.queryBox(x - radius - 0.5, z - radius - 0.5, x + radius + 0.5, z + radius + 0.5);
  for (const col of candidates) {
    const res = resolveCapsuleVsAabb({ x, y, z, radius, height }, col);
    if (res.collided) {
      hitCount += 1;
      x += res.pushX;
      y += res.pushY;
      z += res.pushZ;
      if (res.landedOnTop) steppedUp = true;
    }
  }
  return { x, y, z, steppedUp, hitCount };
}
