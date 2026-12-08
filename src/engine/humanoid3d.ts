/**
 * Anatomical 3D Humanoid Rig & Mesh Builder (Mungil Engine V7).
 * Modeled after Mixamo / Quaternius Universal Base Character proportions:
 * - 7.5-head anatomical scale (~1.76m grounded at y = 0)
 * - Articulated hierarchy: Hips -> Spine -> Chest -> Neck -> Head,
 *   Left/Right Shoulder -> Arm -> ForeArm -> Hand, Left/Right Thigh -> Shin -> Foot
 * - Lofted tapered rings (no blocky cubes) strictly <= 800 triangles for Itel A70 Mobile GPU
 * - Supports both CPU glTF/GLB/OBJ mesh generation AND Three.js live animated WebGL rigs
 *   plus lossless user-uploaded character texture hero display.
 */

import type * as THREE_NS from 'three';
import type {
  CharacterAnimState,
  GeneratedCharacterSpec,
  Mesh3DTriangle,
  Vec3Tuple,
} from './types.ts';

function appendLoftedLimb(
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[],
  rings: Array<{ cx: number; cy: number; cz: number; rx: number; rz: number }>,
  sides: number,
  color: string,
  capEnds = true
): void {
  if (rings.length < 2) return;
  const safeSides = Math.max(4, Math.min(10, sides));
  const ringStarts: number[] = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    ringStarts.push(vertices.length);
    for (let s = 0; s < safeSides; s++) {
      const ang = (s / safeSides) * Math.PI * 2;
      vertices.push({
        x: Number((ring.cx + Math.cos(ang) * ring.rx).toFixed(4)),
        y: Number(ring.cy.toFixed(4)),
        z: Number((ring.cz + Math.sin(ang) * ring.rz).toFixed(4)),
      });
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const a0 = ringStarts[r];
    const b0 = ringStarts[r + 1];
    for (let s = 0; s < safeSides; s++) {
      const next = (s + 1) % safeSides;
      triangles.push({ a: a0 + s, b: b0 + s, c: b0 + next, color });
      triangles.push({ a: a0 + s, b: b0 + next, c: a0 + next, color });
    }
  }

  if (capEnds) {
    const first = rings[0];
    const botCenterIdx = vertices.length;
    vertices.push({ x: first.cx, y: first.cy, z: first.cz });
    const botRing = ringStarts[0];
    for (let s = 0; s < safeSides; s++) {
      const next = (s + 1) % safeSides;
      triangles.push({ a: botRing + next, b: botRing + s, c: botCenterIdx, color });
    }

    const last = rings[rings.length - 1];
    const topCenterIdx = vertices.length;
    vertices.push({ x: last.cx, y: last.cy, z: last.cz });
    const topRing = ringStarts[ringStarts.length - 1];
    for (let s = 0; s < safeSides; s++) {
      const next = (s + 1) % safeSides;
      triangles.push({ a: topRing + s, b: topRing + next, c: topCenterIdx, color });
    }
  }
}

function appendSculptedHead(
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[],
  cx: number,
  neckTopY: number,
  scale: number,
  skinColor: string,
  hairColor: string,
  accentColor: string,
  dna: GeneratedCharacterSpec
): void {
  // Anatomical cranium + jaw taper (6 rings x 8 sides = 80 tris + caps)
  appendLoftedLimb(
    vertices,
    triangles,
    [
      { cx, cy: neckTopY, cz: 0.01 * scale, rx: 0.065 * scale, rz: 0.072 * scale },
      { cx, cy: neckTopY + 0.055 * scale, cz: 0.025 * scale, rx: 0.095 * scale, rz: 0.112 * scale },
      { cx, cy: neckTopY + 0.125 * scale, cz: 0.022 * scale, rx: 0.112 * scale, rz: 0.128 * scale },
      { cx, cy: neckTopY + 0.195 * scale, cz: 0.008 * scale, rx: 0.116 * scale, rz: 0.132 * scale },
      { cx, cy: neckTopY + 0.245 * scale, cz: -0.004 * scale, rx: 0.092 * scale, rz: 0.105 * scale },
      { cx, cy: neckTopY + 0.275 * scale, cz: -0.01 * scale, rx: 0.042 * scale, rz: 0.052 * scale },
    ],
    8,
    skinColor,
    true
  );

  // Subtle nose bridge on +Z face
  appendLoftedLimb(
    vertices,
    triangles,
    [
      { cx, cy: neckTopY + 0.11 * scale, cz: 0.138 * scale, rx: 0.016 * scale, rz: 0.022 * scale },
      { cx, cy: neckTopY + 0.165 * scale, cz: 0.132 * scale, rx: 0.012 * scale, rz: 0.014 * scale },
    ],
    4,
    skinColor,
    true
  );

  // Sculpted Hair Cap & Style Silhouette
  const hairTopY = neckTopY + 0.22 * scale;
  appendLoftedLimb(
    vertices,
    triangles,
    [
      { cx, cy: neckTopY + 0.165 * scale, cz: -0.018 * scale, rx: 0.122 * scale, rz: 0.134 * scale },
      { cx, cy: hairTopY, cz: -0.014 * scale, rx: 0.126 * scale, rz: 0.138 * scale },
      { cx, cy: neckTopY + 0.272 * scale, cz: -0.016 * scale, rx: 0.098 * scale, rz: 0.108 * scale },
      { cx, cy: neckTopY + 0.296 * scale, cz: -0.018 * scale, rx: 0.044 * scale, rz: 0.048 * scale },
    ],
    8,
    hairColor,
    true
  );

  if (dna.hairStyle === 'ponytail' || dna.hairStyle === 'long_flowing') {
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx, cy: neckTopY + 0.18 * scale, cz: -0.14 * scale, rx: 0.052 * scale, rz: 0.045 * scale },
        { cx, cy: neckTopY + 0.02 * scale, cz: -0.21 * scale, rx: 0.068 * scale, rz: 0.052 * scale },
        { cx, cy: neckTopY - 0.14 * scale, cz: -0.24 * scale, rx: 0.028 * scale, rz: 0.028 * scale },
      ],
      6,
      hairColor,
      true
    );
  } else if (dna.hairStyle === 'twin_tails') {
    for (const side of [-1, 1] as const) {
      appendLoftedLimb(
        vertices,
        triangles,
        [
          { cx: side * 0.12 * scale, cy: neckTopY + 0.18 * scale, cz: -0.06 * scale, rx: 0.036 * scale, rz: 0.036 * scale },
          { cx: side * 0.17 * scale, cy: neckTopY - 0.02 * scale, cz: -0.09 * scale, rx: 0.042 * scale, rz: 0.042 * scale },
          { cx: side * 0.19 * scale, cy: neckTopY - 0.16 * scale, cz: -0.11 * scale, rx: 0.018 * scale, rz: 0.018 * scale },
        ],
        5,
        hairColor,
        true
      );
    }
  } else if (dna.headgear === 'mage_hat') {
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx, cy: neckTopY + 0.25 * scale, cz: 0, rx: 0.24 * scale, rz: 0.24 * scale },
        { cx, cy: neckTopY + 0.28 * scale, cz: 0, rx: 0.13 * scale, rz: 0.13 * scale },
        { cx, cy: neckTopY + 0.56 * scale, cz: -0.04 * scale, rx: 0.02 * scale, rz: 0.02 * scale },
      ],
      8,
      accentColor,
      true
    );
  } else if (dna.headgear === 'royal_crown' || dna.headgear === 'knight_visor') {
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx, cy: neckTopY + 0.24 * scale, cz: 0, rx: 0.132 * scale, rz: 0.142 * scale },
        { cx, cy: neckTopY + 0.34 * scale, cz: 0, rx: 0.118 * scale, rz: 0.128 * scale },
      ],
      6,
      dna.metalColor ?? accentColor,
      true
    );
  }
}

export interface AnatomicalHumanMeshData {
  vertices: Vec3Tuple[];
  triangles: Mesh3DTriangle[];
  colorsPerTriangle: string[];
  bonesHierarchy: Array<{ name: string; parent: string | null; position: [number, number, number] }>;
}

/**
 * Generates an anatomical 7.5-head A-Pose Humanoid mesh (~480–680 triangles, strictly <= 800 Itel A70 limit).
 * Includes torso ribcage/waist taper, sculpted cranium/jaw/hair, articulated arms/hands, and legs/boots.
 */
export function buildAnatomicalHumanMeshData(
  dna: GeneratedCharacterSpec,
  paletteOverride?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    cloak?: string;
    hair?: string;
    skin?: string;
    metal?: string;
  }
): AnatomicalHumanMeshData {
  const vertices: Vec3Tuple[] = [];
  const triangles: Mesh3DTriangle[] = [];

  const primary = paletteOverride?.primary ?? dna.primaryColor;
  const secondary = paletteOverride?.secondary ?? dna.secondaryColor;
  const accent = paletteOverride?.accent ?? dna.accentColor;
  const cloak = paletteOverride?.cloak ?? dna.cloakColor;
  const hair = paletteOverride?.hair ?? dna.hairColor ?? dna.cloakColor;
  const skin = paletteOverride?.skin ?? dna.skinColor ?? '#f3d1b0';
  const metal = paletteOverride?.metal ?? dna.metalColor ?? '#cbd5e1';

  const wScale =
    dna.bodyBuild === 'armored' ? 1.16 : dna.bodyBuild === 'slim' ? 0.88 : dna.bodyBuild === 'chibi' ? 0.96 : 1.0;
  const hScale = dna.bodyBuild === 'chibi' ? 0.82 : dna.bodyBuild === 'tall_mystic' ? 1.08 : 1.0;
  const headScale = dna.headScale || (dna.bodyBuild === 'chibi' ? 1.2 : 1.0);

  // 1. Sculpted Human Torso (Pelvis -> Waist -> Ribcage/Chest -> Shoulder Collar)
  appendLoftedLimb(
    vertices,
    triangles,
    [
      { cx: 0, cy: 0.82 * hScale, cz: 0, rx: 0.155 * wScale, rz: 0.105 },
      { cx: 0, cy: 0.96 * hScale, cz: 0.006, rx: 0.132 * wScale, rz: 0.095 },
      { cx: 0, cy: 1.15 * hScale, cz: 0.015, rx: 0.178 * wScale, rz: 0.118 },
      { cx: 0, cy: 1.32 * hScale, cz: 0.012, rx: 0.215 * wScale, rz: 0.112 },
      { cx: 0, cy: 1.41 * hScale, cz: 0, rx: 0.145 * wScale, rz: 0.088 },
    ],
    8,
    primary,
    true
  );

  // Waist belt & metallic buckle accent
  appendLoftedLimb(
    vertices,
    triangles,
    [
      { cx: 0, cy: 0.87 * hScale, cz: 0.004, rx: 0.152 * wScale, rz: 0.108 },
      { cx: 0, cy: 0.93 * hScale, cz: 0.006, rx: 0.148 * wScale, rz: 0.104 },
    ],
    8,
    metal,
    true
  );

  // 2. Neck
  appendLoftedLimb(
    vertices,
    triangles,
    [
      { cx: 0, cy: 1.4 * hScale, cz: 0, rx: 0.056, rz: 0.056 },
      { cx: 0, cy: 1.48 * hScale, cz: 0.005, rx: 0.048, rz: 0.05 },
    ],
    6,
    skin,
    false
  );

  // 3. Sculpted Craniofacial Head + Hair + Headgear
  appendSculptedHead(vertices, triangles, 0, 1.47 * hScale, headScale, skin, hair, accent, dna);

  // 4. Articulated Legs + Tapered Thighs + Calves + Grounded Boots (y = 0)
  for (const side of [-1, 1] as const) {
    const hx = side * 0.105 * wScale;
    const fx = side * 0.125 * wScale;
    // Thigh + Knee + Calf
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: fx, cy: 0.14 * hScale, cz: 0, rx: 0.052 * wScale, rz: 0.056 },
        { cx: fx * 0.96, cy: 0.36 * hScale, cz: -0.01, rx: 0.064 * wScale, rz: 0.068 },
        { cx: hx, cy: 0.48 * hScale, cz: 0.01, rx: 0.058 * wScale, rz: 0.062 },
        { cx: hx, cy: 0.72 * hScale, cz: 0, rx: 0.078 * wScale, rz: 0.082 },
        { cx: hx, cy: 0.86 * hScale, cz: 0, rx: 0.082 * wScale, rz: 0.085 },
      ],
      6,
      secondary,
      true
    );

    // Sculpted Boot (sole flat on y = 0, toe extended +Z)
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: fx, cy: 0.0, cz: 0.032, rx: 0.064 * wScale, rz: 0.105 },
        { cx: fx, cy: 0.055 * hScale, cz: 0.025, rx: 0.062 * wScale, rz: 0.095 },
        { cx: fx, cy: 0.14 * hScale, cz: 0.005, rx: 0.056 * wScale, rz: 0.062 },
      ],
      6,
      metal,
      true
    );
  }

  // 5. Articulated A-Pose Arms (Deltoid -> Bicep -> Elbow -> Forearm -> Hand)
  for (const side of [-1, 1] as const) {
    const sx = side * 0.22 * wScale;
    const ex = side * 0.29 * wScale;
    const wx = side * 0.34 * wScale;
    const armFwdZ = side === 1 ? 0.07 : 0.02;

    // Shoulder + Sleeve + Upper Arm
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: sx, cy: 1.34 * hScale, cz: 0, rx: 0.066 * wScale, rz: 0.064 },
        { cx: (sx + ex) * 0.5, cy: 1.2 * hScale, cz: armFwdZ * 0.4, rx: 0.056 * wScale, rz: 0.056 },
        { cx: ex, cy: 1.07 * hScale, cz: armFwdZ * 0.75, rx: 0.048 * wScale, rz: 0.048 },
      ],
      6,
      dna.shoulderStyle !== 'none' ? accent : primary,
      true
    );

    // Forearm + Hand
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: ex, cy: 1.07 * hScale, cz: armFwdZ * 0.75, rx: 0.045, rz: 0.045 },
        { cx: wx, cy: 0.9 * hScale, cz: armFwdZ * 1.4, rx: 0.036, rz: 0.038 },
        { cx: wx * 1.04, cy: 0.81 * hScale, cz: armFwdZ * 1.75, rx: 0.042, rz: 0.046 },
      ],
      5,
      skin,
      true
    );
  }

  // 6. Optional Cloak / Coat & Weapon
  if (dna.cloakStyle !== 'none') {
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: 0, cy: 1.36 * hScale, cz: -0.11, rx: 0.19 * wScale, rz: 0.026 },
        { cx: 0, cy: 0.95 * hScale, cz: -0.18, rx: 0.24 * wScale, rz: 0.032 },
        { cx: 0, cy: 0.52 * hScale, cz: -0.24, rx: 0.28 * wScale, rz: 0.026 },
      ],
      4,
      cloak,
      true
    );
  }

  // Right-hand Weapon Silhouette
  const handX = 0.36 * wScale;
  const handY = 0.84 * hScale;
  const handZ = 0.14;
  if (dna.weaponKind === 'staff') {
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: handX, cy: 0.18, cz: handZ + 0.04, rx: 0.024, rz: 0.024 },
        { cx: handX, cy: 1.42 * hScale, cz: handZ + 0.08, rx: 0.026, rz: 0.026 },
        { cx: handX, cy: 1.56 * hScale, cz: handZ + 0.08, rx: 0.08, rz: 0.08 },
        { cx: handX, cy: 1.72 * hScale, cz: handZ + 0.08, rx: 0.01, rz: 0.01 },
      ],
      5,
      accent,
      true
    );
  } else if (dna.weaponKind === 'hammer') {
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: handX, cy: handY - 0.18, cz: handZ, rx: 0.024, rz: 0.024 },
        { cx: handX, cy: handY + 0.52, cz: handZ + 0.14, rx: 0.028, rz: 0.028 },
      ],
      4,
      secondary,
      true
    );
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: handX - 0.12, cy: handY + 0.52, cz: handZ + 0.14, rx: 0.09, rz: 0.16 },
        { cx: handX + 0.12, cy: handY + 0.52, cz: handZ + 0.14, rx: 0.09, rz: 0.16 },
      ],
      4,
      metal,
      true
    );
  } else {
    // Sleek Light Sword / Blade
    appendLoftedLimb(
      vertices,
      triangles,
      [
        { cx: handX, cy: handY - 0.14, cz: handZ, rx: 0.024, rz: 0.024 },
        { cx: handX, cy: handY + 0.04, cz: handZ + 0.06, rx: 0.075, rz: 0.032 },
        { cx: handX, cy: handY + 0.42, cz: handZ + 0.2, rx: 0.044, rz: 0.016 },
        { cx: handX, cy: handY + 0.72, cz: handZ + 0.3, rx: 0.008, rz: 0.006 },
      ],
      4,
      accent,
      true
    );
  }

  return {
    vertices,
    triangles,
    colorsPerTriangle: triangles.map((t) => t.color),
    bonesHierarchy: [
      { name: 'Hips', parent: null, position: [0, 0.88 * hScale, 0] },
      { name: 'Spine', parent: 'Hips', position: [0, 0.22 * hScale, 0] },
      { name: 'Chest', parent: 'Spine', position: [0, 0.22 * hScale, 0] },
      { name: 'Neck', parent: 'Chest', position: [0, 0.12 * hScale, 0] },
      { name: 'Head', parent: 'Neck', position: [0, 0.14 * hScale, 0] },
      { name: 'LeftShoulder', parent: 'Chest', position: [-0.21 * wScale, 0.08 * hScale, 0] },
      { name: 'LeftArm', parent: 'LeftShoulder', position: [-0.07 * wScale, -0.24 * hScale, 0] },
      { name: 'RightShoulder', parent: 'Chest', position: [0.21 * wScale, 0.08 * hScale, 0] },
      { name: 'RightArm', parent: 'RightShoulder', position: [0.07 * wScale, -0.24 * hScale, 0.06] },
      { name: 'LeftUpLeg', parent: 'Hips', position: [-0.11 * wScale, -0.06 * hScale, 0] },
      { name: 'RightUpLeg', parent: 'Hips', position: [0.11 * wScale, -0.06 * hScale, 0] },
    ],
  };
}

/**
 * Computes smooth vertex normals (Float32Array of length vertices.length * 3).
 */
export function computeSmoothVertexNormals(
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[]
): Float32Array {
  const normals = new Float32Array(vertices.length * 3);
  for (const t of triangles) {
    const a = vertices[t.a];
    const b = vertices[t.b];
    const c = vertices[t.c];
    if (!a || !b || !c) continue;
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const uz = b.z - a.z;
    const vx = c.x - a.x;
    const vy = c.y - a.y;
    const vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    normals[t.a * 3 + 0] += nx;
    normals[t.a * 3 + 1] += ny;
    normals[t.a * 3 + 2] += nz;
    normals[t.b * 3 + 0] += nx;
    normals[t.b * 3 + 1] += ny;
    normals[t.b * 3 + 2] += nz;
    normals[t.c * 3 + 0] += nx;
    normals[t.c * 3 + 1] += ny;
    normals[t.c * 3 + 2] += nz;
  }
  for (let i = 0; i < vertices.length; i++) {
    const nx = normals[i * 3 + 0];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    normals[i * 3 + 0] = nx / len;
    normals[i * 3 + 1] = ny / len;
    normals[i * 3 + 2] = nz / len;
  }
  return normals;
}

/**
 * Builds an articulated, realistic Three.js Humanoid Rig Group pivoted at bottom-center (y = 0),
 * with named skeletal joints (`hips`, `torso`, `head`, `armL`, `armR`, `legL`, `legR`, `heroWeapon`)
 * ready for 60fps zero-GC runtime animation.
 */
export function buildRealisticHumanoidGroup(
  THREE: typeof THREE_NS,
  opts: {
    primaryHex: string;
    secondaryHex: string;
    accentHex: string;
    cloakHex: string;
    hairHex?: string;
    skinHex?: string;
    metalHex?: string;
    character?: GeneratedCharacterSpec | null;
  }
): THREE_NS.Group {
  const root = new THREE.Group();
  root.name = 'humanoidRoot';
  const char = opts.character;

  const wScale =
    char?.bodyBuild === 'armored' ? 1.15 : char?.bodyBuild === 'slim' ? 0.88 : char?.bodyBuild === 'chibi' ? 0.96 : 1.0;
  const hScale = char?.bodyBuild === 'chibi' ? 0.84 : char?.bodyBuild === 'tall_mystic' ? 1.08 : 1.0;
  const headScale = char?.headScale ?? (char?.bodyBuild === 'chibi' ? 1.2 : 1.0);

  const primaryMat = new THREE.MeshStandardMaterial({ color: opts.primaryHex, roughness: 0.62, metalness: 0.14 });
  const secondaryMat = new THREE.MeshStandardMaterial({ color: opts.secondaryHex, roughness: 0.72, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinHex ?? char?.skinColor ?? '#f3d1b0', roughness: 0.58, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: opts.hairHex ?? char?.hairColor ?? opts.cloakHex, roughness: 0.68, metalness: 0.05 });
  const cloakMat = new THREE.MeshStandardMaterial({ color: opts.cloakHex, roughness: 0.78, metalness: 0.04, side: THREE.DoubleSide });
  const metalMat = new THREE.MeshStandardMaterial({
    color: opts.metalHex ?? char?.metalColor ?? '#cbd5e1',
    roughness: 0.28,
    metalness: 0.68,
  });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const irisMat = new THREE.MeshStandardMaterial({
    color: opts.accentHex,
    emissive: opts.accentHex,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });
  const weaponMat = new THREE.MeshStandardMaterial({
    color: opts.accentHex,
    emissive: opts.accentHex,
    emissiveIntensity: 0.26,
    roughness: 0.28,
    metalness: 0.58,
  });

  // Ground contact shadow
  const shadowGeo = new THREE.CircleGeometry(0.52 * wScale, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x050914, transparent: true, opacity: 0.34, depthWrite: false })
  );
  shadow.position.y = 0.02;
  root.add(shadow);

  // Hips / Pelvis Pivot (y = 0.88 * hScale)
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.y = 0.88 * hScale;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * wScale, 0.16 * wScale, 0.18 * hScale, 10), secondaryMat);
  pelvisMesh.scale.set(1.15, 1, 0.72);
  hips.add(pelvisMesh);

  // Sculpted Lathe Torso (Waist -> Ribcage -> Shoulders)
  const torsoProfile = [
    new THREE.Vector2(0.01, -0.02),
    new THREE.Vector2(0.135 * wScale, 0.02 * hScale),
    new THREE.Vector2(0.128 * wScale, 0.14 * hScale),
    new THREE.Vector2(0.185 * wScale, 0.34 * hScale),
    new THREE.Vector2(0.205 * wScale, 0.46 * hScale),
    new THREE.Vector2(0.08 * wScale, 0.54 * hScale),
    new THREE.Vector2(0.01, 0.54 * hScale),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 12);
  const torsoMesh = new THREE.Mesh(torsoGeo, primaryMat);
  torsoMesh.scale.set(1.06, 1, 0.64);
  torsoMesh.name = 'torso';
  hips.add(torsoMesh);

  // Belt + Buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.148 * wScale, 0.156 * wScale, 0.065 * hScale, 10), metalMat);
  belt.scale.set(1.08, 1, 0.7);
  belt.position.y = 0.04 * hScale;
  hips.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.04), irisMat);
  buckle.position.set(0, 0.04 * hScale, 0.105);
  hips.add(buckle);

  // Flowing Cloak (attached to upper spine)
  if (char?.cloakStyle !== 'none') {
    const cloak = new THREE.Mesh(new THREE.PlaneGeometry(0.46 * wScale, 0.88 * hScale, 1, 2), cloakMat);
    cloak.position.set(0, 0.08 * hScale, -0.17);
    cloak.rotation.x = 0.18;
    cloak.name = 'cloak';
    hips.add(cloak);
  }

  // Neck + Sculpted Craniofacial Head
  const headPivot = new THREE.Group();
  headPivot.name = 'head';
  headPivot.position.set(0, 0.54 * hScale, 0);
  hips.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.12 * hScale, 8), skinMat);
  neck.position.y = 0.04 * hScale;
  headPivot.add(neck);

  // Sculpted Cranium + Tapered Jaw
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.145 * headScale, 14, 12), skinMat);
  cranium.scale.set(0.92, 1.06, 0.98);
  cranium.position.set(0, 0.21 * headScale, 0);
  headPivot.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * headScale, 0.065 * headScale, 0.11 * headScale, 8), skinMat);
  jaw.scale.set(0.88, 1, 0.92);
  jaw.position.set(0, 0.14 * headScale, 0.02 * headScale);
  headPivot.add(jaw);

  // Nose bridge + Eyes (sclera + iris)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018 * headScale, 0.055 * headScale, 5), skinMat);
  nose.rotation.x = 0.45;
  nose.position.set(0, 0.195 * headScale, 0.145 * headScale);
  headPivot.add(nose);

  for (const sx of [-1, 1] as const) {
    const sclera = new THREE.Mesh(new THREE.BoxGeometry(0.044 * headScale, 0.026 * headScale, 0.016), eyeWhiteMat);
    sclera.position.set(sx * 0.052 * headScale, 0.22 * headScale, 0.128 * headScale);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.022 * headScale, 0.022 * headScale, 0.018), irisMat);
    pupil.position.set(sx * 0.052 * headScale, 0.22 * headScale, 0.132 * headScale);
    headPivot.add(sclera, pupil);
  }

  // Sculpted Hair Cap + Hair Style Silhouette
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.156 * headScale, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCap.scale.set(0.94, 1.04, 1.0);
  hairCap.position.set(0, 0.225 * headScale, -0.01 * headScale);
  hairCap.rotation.x = -0.18;
  headPivot.add(hairCap);

  if (char?.hairStyle === 'ponytail' || char?.hairStyle === 'long_flowing') {
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.075 * headScale, 0.36 * headScale, 7), hairMat);
    tail.position.set(0, 0.12 * headScale, -0.18 * headScale);
    tail.rotation.x = 2.65;
    headPivot.add(tail);
  } else if (char?.hairStyle === 'twin_tails') {
    for (const sx of [-1, 1] as const) {
      const tMesh = new THREE.Mesh(new THREE.ConeGeometry(0.048 * headScale, 0.32 * headScale, 6), hairMat);
      tMesh.position.set(sx * 0.15 * headScale, 0.14 * headScale, -0.08 * headScale);
      tMesh.rotation.z = sx * 0.35;
      tMesh.rotation.x = 2.85;
      headPivot.add(tMesh);
    }
  } else if (char?.hairStyle === 'spiky') {
    for (let i = -1; i <= 1; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05 * headScale, 0.14 * headScale, 5), hairMat);
      spike.position.set(i * 0.07 * headScale, 0.36 * headScale, -0.02 * headScale);
      spike.rotation.z = -i * 0.32;
      headPivot.add(spike);
    }
  }

  // Headgear
  if (char?.headgear === 'mage_hat') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * headScale, 0.29 * headScale, 0.025, 12), cloakMat);
    brim.position.set(0, 0.32 * headScale, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16 * headScale, 0.34 * headScale, 10), cloakMat);
    cone.position.set(0, 0.48 * headScale, -0.02);
    cone.rotation.x = -0.12;
    headPivot.add(brim, cone);
  } else if (char?.headgear === 'royal_crown' || char?.headgear === 'knight_visor') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * headScale, 0.14 * headScale, 0.1 * headScale, 6), metalMat);
    crown.position.set(0, 0.35 * headScale, 0);
    headPivot.add(crown);
  }

  // Articulated Arms (Shoulder Joint -> Upper Arm -> Elbow -> Forearm -> Hand)
  for (const side of [-1, 1] as const) {
    const shoulder = new THREE.Group();
    shoulder.name = side === -1 ? 'armL' : 'armR';
    shoulder.position.set(side * 0.245 * wScale, 0.47 * hScale, 0);
    hips.add(shoulder);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.072 * wScale, 8, 8), char?.shoulderStyle && char.shoulderStyle !== 'none' ? metalMat : primaryMat);
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052 * wScale, 0.044 * wScale, 0.27 * hScale, 8), primaryMat);
    upperArm.position.y = -0.135 * hScale;
    shoulder.add(upperArm);

    const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042 * wScale, 0.034 * wScale, 0.25 * hScale, 8), skinMat);
    foreArm.position.set(0, -0.36 * hScale, 0.04);
    foreArm.rotation.x = -0.32;
    shoulder.add(foreArm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), skinMat);
    hand.position.set(0, -0.47 * hScale, 0.09);
    shoulder.add(hand);

    // Weapon in Right Hand
    if (side === 1) {
      const weaponPivot = new THREE.Group();
      weaponPivot.name = 'heroWeapon';
      weaponPivot.position.set(0, -0.47 * hScale, 0.1);
      if (char?.weaponKind === 'staff') {
        const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.35 * hScale, 6), secondaryMat);
        staff.position.y = 0.28;
        staff.rotation.x = 0.22;
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), weaponMat);
        orb.position.set(0, 0.96, 0.15);
        weaponPivot.add(staff, orb);
      } else {
        const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.18, 6), metalMat);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.045), metalMat);
        guard.position.y = 0.09;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.72, 0.016), weaponMat);
        blade.position.y = 0.46;
        weaponPivot.rotation.x = 1.05;
        weaponPivot.add(hilt, guard, blade);
      }
      shoulder.add(weaponPivot);
    }
  }

  // Articulated Legs (Hip Joint -> Tapered Thigh -> Knee -> Calf -> Grounded Boot)
  for (const side of [-1, 1] as const) {
    const legPivot = new THREE.Group();
    legPivot.name = side === -1 ? 'legL' : 'legR';
    legPivot.position.set(side * 0.105 * wScale, 0.86 * hScale, 0);
    root.add(legPivot);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.078 * wScale, 0.06 * wScale, 0.42 * hScale, 8), secondaryMat);
    thigh.position.y = -0.21 * hScale;
    legPivot.add(thigh);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.056 * wScale, 0.044 * wScale, 0.36 * hScale, 8), secondaryMat);
    shin.position.y = -0.58 * hScale;
    legPivot.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.115 * wScale, 0.11 * hScale, 0.21), metalMat);
    boot.position.set(0, -0.805 * hScale, 0.035);
    legPivot.add(boot);
  }

  return root;
}

/**
 * Animates a realistic humanoid rig built with `buildRealisticHumanoidGroup` in-place (zero allocations).
 */
export function animateHumanoidRig(
  root: THREE_NS.Group,
  state: {
    pose: CharacterAnimState;
    time: number;
    attackActive: boolean;
    moving: boolean;
    grounded: boolean;
  }
): void {
  const hips = root.getObjectByName('hips');
  const legL = root.getObjectByName('legL');
  const legR = root.getObjectByName('legR');
  const armL = root.getObjectByName('armL');
  const armR = root.getObjectByName('armR');
  const cloak = root.getObjectByName('cloak');
  if (!hips || !legL || !legR || !armL || !armR) return;

  const t = state.time;
  if (state.pose === 'ko') {
    hips.rotation.x = 1.25;
    legL.rotation.x = 0;
    legR.rotation.x = 0;
    return;
  }
  hips.rotation.x = state.pose === 'dash' ? 0.24 : 0;

  if (!state.grounded || state.pose === 'jump' || state.pose === 'fall') {
    legL.rotation.x = 0.42;
    legR.rotation.x = -0.32;
    armL.rotation.x = -0.65;
    armR.rotation.x = state.attackActive ? -1.45 : -0.45;
  } else if (state.moving || state.pose === 'walk' || state.pose === 'dash') {
    const freq = state.pose === 'dash' ? 14 : 9.5;
    const stride = Math.sin(t * freq) * 0.62;
    legL.rotation.x = stride;
    legR.rotation.x = -stride;
    armL.rotation.x = -stride * 0.72;
    armR.rotation.x = state.attackActive ? -1.55 + Math.sin(t * 24) * 0.45 : stride * 0.72 - 0.18;
    hips.position.y = 0.88 + Math.abs(Math.cos(t * freq)) * 0.045;
    hips.rotation.y = Math.sin(t * freq) * 0.08;
  } else {
    // Idle breathing
    legL.rotation.x = 0;
    legR.rotation.x = 0;
    armL.rotation.x = Math.sin(t * 2.2) * 0.04;
    armR.rotation.x = state.attackActive ? -1.55 : -Math.sin(t * 2.2) * 0.04 - 0.14;
    hips.position.y = 0.88 + Math.sin(t * 2.4) * 0.018;
    hips.rotation.y = 0;
  }

  if (cloak) {
    cloak.rotation.x = 0.18 + (state.moving ? 0.35 : 0) + Math.sin(t * 5.2) * 0.07;
  }
}

/**
 * Builds a lossless textured upright Hero Sprite Card for Three.js 3D gameplay when
 * the user uploaded an original custom character image (`preserveOriginalGraphics === true`).
 */
export function buildUploadedCharacter3DGroup(
  THREE: typeof THREE_NS,
  imageDataUrl: string,
  widthPx = 128,
  heightPx = 128
): THREE_NS.Group {
  const root = new THREE.Group();
  root.name = 'uploadedHero3DRoot';

  const safeW = Math.max(1, widthPx);
  const safeH = Math.max(1, heightPx);
  const aspect = Math.max(0.45, Math.min(2.2, safeW / safeH));
  const worldH = 1.78;
  const worldW = worldH * aspect;

  const loader = new THREE.TextureLoader();
  const texture = loader.load(imageDataUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.42,
    transparent: true,
    alphaTest: 0.18,
    roughness: 0.65,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const plane = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), mat);
  plane.position.y = worldH * 0.5;
  plane.name = 'uploadedHeroCard';
  root.add(plane);

  const shadowGeo = new THREE.CircleGeometry(Math.max(0.42, worldW * 0.42), 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x050914, transparent: true, opacity: 0.34, depthWrite: false })
  );
  shadow.position.y = 0.02;
  root.add(shadow);

  return root;
}
