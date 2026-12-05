export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Aabb3D {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface Sphere3D {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface Capsule3D {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  r: number;
}

export interface RaycastHit3D {
  hit: boolean;
  distance: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export function aabbIntersectsAabb3D(a: Aabb3D, b: Aabb3D): boolean {
  return (
    a.minX <= b.maxX &&
    a.maxX >= b.minX &&
    a.minY <= b.maxY &&
    a.maxY >= b.minY &&
    a.minZ <= b.maxZ &&
    a.maxZ >= b.minZ
  );
}

export function sphereIntersectsAabb3D(s: Sphere3D, box: Aabb3D): boolean {
  const cx = Math.max(box.minX, Math.min(s.x, box.maxX));
  const cy = Math.max(box.minY, Math.min(s.y, box.maxY));
  const cz = Math.max(box.minZ, Math.min(s.z, box.maxZ));
  const dx = s.x - cx;
  const dy = s.y - cy;
  const dz = s.z - cz;
  return dx * dx + dy * dy + dz * dz <= s.r * s.r;
}

function closestPointOnSegmentSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): { x: number; y: number; z: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq <= 1e-8) return { x: ax, y: ay, z: az };
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq));
  return {
    x: ax + abx * t,
    y: ay + aby * t,
    z: az + abz * t,
  };
}

export function capsuleIntersectsSphere3D(cap: Capsule3D, s: Sphere3D): boolean {
  const closest = closestPointOnSegmentSq(s.x, s.y, s.z, cap.ax, cap.ay, cap.az, cap.bx, cap.by, cap.bz);
  const dx = s.x - closest.x;
  const dy = s.y - closest.y;
  const dz = s.z - closest.z;
  const sumR = cap.r + s.r;
  return dx * dx + dy * dy + dz * dz <= sumR * sumR;
}

export function raycastSphere3D(origin: Vec3, dir: Vec3, sphere: Sphere3D, maxDist = 200): RaycastHit3D {
  const dLen = Math.hypot(dir.x, dir.y, dir.z);
  if (dLen <= 1e-8) return { hit: false, distance: maxDist, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
  const dx = dir.x / dLen;
  const dy = dir.y / dLen;
  const dz = dir.z / dLen;

  const ocx = origin.x - sphere.x;
  const ocy = origin.y - sphere.y;
  const ocz = origin.z - sphere.z;
  const b = ocx * dx + ocy * dy + ocz * dz;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - sphere.r * sphere.r;
  const disc = b * b - c;
  if (disc < 0) return { hit: false, distance: maxDist, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };

  const sqrtDisc = Math.sqrt(disc);
  let t = -b - sqrtDisc;
  if (t < 0) t = -b + sqrtDisc;
  if (t < 0 || t > maxDist) return { hit: false, distance: maxDist, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };

  const hx = origin.x + dx * t;
  const hy = origin.y + dy * t;
  const hz = origin.z + dz * t;
  const nLen = Math.hypot(hx - sphere.x, hy - sphere.y, hz - sphere.z) || 1;
  return {
    hit: true,
    distance: t,
    x: hx,
    y: hy,
    z: hz,
    nx: (hx - sphere.x) / nLen,
    ny: (hy - sphere.y) / nLen,
    nz: (hz - sphere.z) / nLen,
  };
}

export function raycastAabb3D(origin: Vec3, dir: Vec3, box: Aabb3D, maxDist = 200): RaycastHit3D {
  const dLen = Math.hypot(dir.x, dir.y, dir.z);
  if (dLen <= 1e-8) return { hit: false, distance: maxDist, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
  const dx = dir.x / dLen;
  const dy = dir.y / dLen;
  const dz = dir.z / dLen;

  let tMin = 0;
  let tMax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  const axes: Array<[number, number, number, number, number, number, number]> = [
    [origin.x, dx, box.minX, box.maxX, 1, 0, 0],
    [origin.y, dy, box.minY, box.maxY, 0, 1, 0],
    [origin.z, dz, box.minZ, box.maxZ, 0, 0, 1],
  ];

  for (const [o, d, minB, maxB, ax, ay, az] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < minB || o > maxB) {
        return { hit: false, distance: maxDist, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
      }
      continue;
    }
    const invD = 1 / d;
    let t1 = (minB - o) * invD;
    let t2 = (maxB - o) * invD;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = ax * sign;
      ny = ay * sign;
      nz = az * sign;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) {
      return { hit: false, distance: maxDist, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
    }
  }

  return {
    hit: true,
    distance: tMin,
    x: origin.x + dx * tMin,
    y: origin.y + dy * tMin,
    z: origin.z + dz * tMin,
    nx,
    ny,
    nz,
  };
}

/**
 * Continuous Swept Sphere vs AABB (prevents fast bullets/dashes tunneling through thin walls).
 */
export function sweepSphereVsAabb3D(
  sphere: Sphere3D,
  velocity: Vec3,
  dt: number,
  box: Aabb3D
): { toi: number; hit: boolean; nx: number; ny: number; nz: number } {
  const expanded: Aabb3D = {
    minX: box.minX - sphere.r,
    minY: box.minY - sphere.r,
    minZ: box.minZ - sphere.r,
    maxX: box.maxX + sphere.r,
    maxY: box.maxY + sphere.r,
    maxZ: box.maxZ + sphere.r,
  };
  const dispX = velocity.x * dt;
  const dispY = velocity.y * dt;
  const dispZ = velocity.z * dt;
  const dist = Math.hypot(dispX, dispY, dispZ);
  if (dist <= 1e-6) {
    return { toi: 1, hit: false, nx: 0, ny: 1, nz: 0 };
  }
  const hit = raycastAabb3D(
    { x: sphere.x, y: sphere.y, z: sphere.z },
    { x: dispX, y: dispY, z: dispZ },
    expanded,
    dist
  );
  if (!hit.hit) return { toi: 1, hit: false, nx: 0, ny: 1, nz: 0 };
  return {
    toi: Math.max(0, Math.min(1, hit.distance / dist)),
    hit: true,
    nx: hit.nx,
    ny: hit.ny,
    nz: hit.nz,
  };
}

/**
 * Low-GC 3D Spatial Hash Grid for O(1) average broadphase neighbor queries on mobile CPUs.
 */
export class SpatialHashGrid3D<T extends { id: number; x: number; y: number; z: number; r: number }> {
  readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();

  constructor(cellSize = 8) {
    this.cellSize = Math.max(1, cellSize);
  }

  private key(cx: number, cy: number, cz: number): string {
    return `${cx},${cy},${cz}`;
  }

  clear(): void {
    this.cells.clear();
  }

  insert(item: T): void {
    const inv = 1 / this.cellSize;
    const minCx = Math.floor((item.x - item.r) * inv);
    const maxCx = Math.floor((item.x + item.r) * inv);
    const minCy = Math.floor((item.y - item.r) * inv);
    const maxCy = Math.floor((item.y + item.r) * inv);
    const minCz = Math.floor((item.z - item.r) * inv);
    const maxCz = Math.floor((item.z + item.r) * inv);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const k = this.key(cx, cy, cz);
          const bucket = this.cells.get(k);
          if (bucket) bucket.push(item);
          else this.cells.set(k, [item]);
        }
      }
    }
  }

  queryRadius(x: number, y: number, z: number, radius: number): T[] {
    const inv = 1 / this.cellSize;
    const minCx = Math.floor((x - radius) * inv);
    const maxCx = Math.floor((x + radius) * inv);
    const minCy = Math.floor((y - radius) * inv);
    const maxCy = Math.floor((y + radius) * inv);
    const minCz = Math.floor((z - radius) * inv);
    const maxCz = Math.floor((z + radius) * inv);

    const seen = new Set<number>();
    const out: T[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const bucket = this.cells.get(this.key(cx, cy, cz));
          if (!bucket) continue;
          for (const item of bucket) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            const dx = item.x - x;
            const dy = item.y - y;
            const dz = item.z - z;
            const sumR = item.r + radius;
            if (dx * dx + dy * dy + dz * dz <= sumR * sumR) {
              out.push(item);
            }
          }
        }
      }
    }
    return out;
  }
}
