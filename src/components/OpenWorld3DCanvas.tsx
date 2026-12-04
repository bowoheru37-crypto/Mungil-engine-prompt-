import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  harvestOrInteractNearest,
  placeSandboxProp,
  removeNearestProp,
  sampleTerrainHeight,
  stepOpenWorldSandbox,
  type OpenWorldSandboxState,
  type SandboxProp,
} from '../engine/openWorldSandbox';
import type { PromptGenerationTraits } from '../engine/types';
import { getStyleSpec } from '../engine/artStyles';
import { soundEngine } from '../engine/audio';

export interface OpenWorldHudSnapshot {
  x: number;
  y: number;
  z: number;
  biome: string;
  wood: number;
  stone: number;
  crystal: number;
  score: number;
  propCount: number;
  npcCount: number;
  timeOfDay: number;
  statusMessage: string;
  rendererLabel: string;
}

interface Props {
  sandboxRef: React.MutableRefObject<OpenWorldSandboxState>;
  traits: PromptGenerationTraits;
  mobileInputRef: React.MutableRefObject<{ moveX: number; moveZ: number; jump: boolean; sprint: boolean }>;
  commandQueueRef: React.MutableRefObject<Array<'build' | 'harvest' | 'remove'>>;
  paused: boolean;
  onHudSnapshot: (snap: OpenWorldHudSnapshot) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function createProceduralGroundTexture(primaryHex: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 256, 256);

  // Organic grass/stone speckle
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, 3, 3);
  }

  // Subtle CAD reference grid lines
  ctx.strokeStyle = `${accentHex}38`;
  ctx.lineWidth = 1;
  for (let g = 0; g <= 256; g += 32) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(256, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  return tex;
}

function buildHeroGroup(traits: PromptGenerationTraits, primaryHex: string, accentHex: string, skinHex: string): {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  weaponArm: THREE.Group;
} {
  const root = new THREE.Group();
  const cloakMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.72, metalness: 0.1 });
  const armorMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.25, metalness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.62, metalness: 0.05 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.15 });

  // Soft contact shadow disc (flush y=0.02)
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Legs (pivoted at hip)
  const legGeo = new THREE.BoxGeometry(0.24, 0.55, 0.24);
  const leftLeg = new THREE.Mesh(legGeo, armorMat);
  leftLeg.position.set(-0.18, 0.28, 0);
  leftLeg.castShadow = true;
  root.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, armorMat);
  rightLeg.position.set(0.18, 0.28, 0);
  rightLeg.castShadow = true;
  root.add(rightLeg);

  // Torso cloak
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 0.78, 10), cloakMat);
  torso.position.y = 0.92;
  torso.castShadow = true;
  root.add(torso);

  // Shoulder pauldrons (metallic accent contrast >= 0.35 roughness delta)
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.2, 0.36), armorMat);
  chestPlate.position.y = 1.24;
  root.add(chestPlate);

  // Head + Visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), skinMat);
  head.position.y = 1.58;
  head.castShadow = true;
  root.add(head);

  const hairCrown = new THREE.Mesh(
    traits.hairStyle === 'twin_tails'
      ? new THREE.OctahedronGeometry(0.32, 0)
      : traits.hairStyle === 'hooded_crown'
        ? new THREE.ConeGeometry(0.36, 0.42, 8)
        : new THREE.DodecahedronGeometry(0.3, 0),
    hairMat
  );
  hairCrown.position.set(0, 1.72, 0.05);
  root.add(hairCrown);

  // Weapon arm (forward staff / blade)
  const weaponArm = new THREE.Group();
  weaponArm.position.set(0.42, 1.1, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.05, 8), armorMat);
  shaft.rotation.x = Math.PI / 3;
  shaft.position.set(0, 0.08, -0.28);
  weaponArm.add(shaft);
  const tipMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.65,
    roughness: 0.15,
    metalness: 0.8,
  });
  const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), tipMat);
  tip.position.set(0, 0.35, -0.74);
  weaponArm.add(tip);
  root.add(weaponArm);

  return { root, leftLeg, rightLeg, weaponArm };
}

function buildCompanionGroup(accentHex: string): THREE.Group {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.045, 8, 24),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.8 })
  );
  ring.rotation.x = Math.PI / 2.2;
  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 10),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#38bdf8', emissiveIntensity: 1.0 })
  );
  eye.position.z = -0.24;
  grp.add(body, ring, eye);
  return grp;
}

function buildNpcMeshGroup(role: string): THREE.Group {
  const grp = new THREE.Group();
  const cloakHex = role === 'merchant' ? '#eab308' : role === 'guardian' ? '#10b981' : '#06b6d4';
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.34, 0.9, 8),
    new THREE.MeshStandardMaterial({ color: cloakHex, roughness: 0.65, metalness: 0.15 })
  );
  body.position.y = 0.65;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.55, metalness: 0.05 })
  );
  head.position.y = 1.32;
  const crest = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: cloakHex, emissiveIntensity: 0.9 })
  );
  crest.position.y = 1.85;
  grp.add(body, head, crest);
  return grp;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map) std.map.dispose();
      mat.dispose();
    }
  });
}

function buildPropGroup(
  prop: SandboxProp,
  state: OpenWorldSandboxState,
  palette: [string, string, string]
): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(prop.x, prop.y, prop.z);
  grp.rotation.y = prop.rotY;
  grp.scale.setScalar(prop.scale);

  const [primaryHex, secondaryHex, accentHex] = palette;
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.86, metalness: 0.08 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.42, metalness: 0.55 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#784e2e', roughness: 0.85, metalness: 0.04 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.72,
  });

  // Contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(prop.kind === 'tower' ? 1.8 : 1.0, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  grp.add(shadow);

  if (prop.kind === 'custom_glb' && prop.customMeshId) {
    const slot = state.customAssets.find((a) => a.id === prop.customMeshId);
    if (slot?.mesh && slot.mesh.positions.length >= 9) {
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.22, 16), darkTrimMat);
      pedestal.position.y = 0.11;
      grp.add(pedestal);

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(slot.mesh.positions, 3));
      if (slot.mesh.normals.length === slot.mesh.positions.length) {
        geom.setAttribute('normal', new THREE.Float32BufferAttribute(slot.mesh.normals, 3));
      }
      if (slot.mesh.indices.length >= 3) {
        geom.setIndex(slot.mesh.indices);
      }
      if (slot.mesh.normals.length !== slot.mesh.positions.length) {
        geom.computeVertexNormals();
      }
      const glbMat = new THREE.MeshStandardMaterial({
        color: prop.colorHex || slot.mesh.baseColorHex || '#67e8f9',
        roughness: 0.38,
        metalness: 0.32,
        side: THREE.DoubleSide,
      });
      const customMesh = new THREE.Mesh(geom, glbMat);
      customMesh.position.y = 0.22;
      customMesh.castShadow = true;
      grp.add(customMesh);
      return grp;
    }
  }

  if (prop.kind === 'custom_sprite') {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 8), woodMat);
    post.position.y = 0.6;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.12), darkTrimMat);
    frame.position.y = 1.65;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.32, 1.32),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    face.position.set(0, 1.65, 0.07);
    if (prop.customSpriteUrl) {
      const loader = new THREE.TextureLoader();
      loader.load(prop.customSpriteUrl, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        (face.material as THREE.MeshBasicMaterial).map = tex;
        (face.material as THREE.MeshBasicMaterial).needsUpdate = true;
      });
    }
    grp.add(post, frame, face);
    return grp;
  }

  switch (prop.kind) {
    case 'tower': {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.6, 8), stoneMat);
      plinth.position.y = 0.3;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.22, 3.8, 8), stoneMat);
      shaft.position.y = 2.5;
      shaft.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.1, 0.5, 8), darkTrimMat);
      cap.position.y = 4.65;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.82, 1.4, 8), darkTrimMat);
      spire.position.y = 5.6;
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), accentMat);
      beacon.position.y = 6.65;
      grp.add(plinth, shaft, cap, spire, beacon);
      break;
    }
    case 'lantern': {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.55), stoneMat);
      plinth.position.y = 0.18;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.1, 8), darkTrimMat);
      pole.position.y = 1.35;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.32, 4), darkTrimMat);
      roof.position.y = 2.58;
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 10, 10),
        new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#f59e0b', emissiveIntensity: 1.2, roughness: 0.15 })
      );
      core.position.y = 2.28;
      grp.add(plinth, pole, roof, core);
      break;
    }
    case 'crystal': {
      const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), stoneMat);
      base.scale.set(1.2, 0.5, 1.2);
      base.position.y = 0.22;
      const main = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.75, 6), accentMat);
      main.position.y = 1.08;
      main.rotation.z = 0.1;
      const shardL = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.05, 6), accentMat);
      shardL.position.set(-0.34, 0.72, 0.15);
      shardL.rotation.z = 0.42;
      const shardR = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.85, 6), accentMat);
      shardR.position.set(0.32, 0.64, -0.14);
      shardR.rotation.z = -0.38;
      grp.add(base, main, shardL, shardR);
      break;
    }
    case 'tree': {
      const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 0.5, 7), woodMat);
      rootFlare.position.y = 0.25;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.7, 7), woodMat);
      trunk.position.y = 1.15;
      trunk.castShadow = true;
      const leafMat = new THREE.MeshStandardMaterial({ color: secondaryHex, roughness: 0.78, metalness: 0.02 });
      const canopyA = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), leafMat);
      canopyA.position.set(0, 2.35, 0);
      canopyA.castShadow = true;
      const canopyB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 1), leafMat);
      canopyB.position.set(0.45, 2.85, -0.2);
      grp.add(rootFlare, trunk, canopyA, canopyB);
      break;
    }
    case 'rock': {
      const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 0), stoneMat);
      boulder.scale.set(1.15, 0.78, 1.0);
      boulder.position.y = 0.48;
      const side = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 0), darkTrimMat);
      side.position.set(0.55, 0.28, 0.3);
      const moss = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.52, 0.12, 7),
        new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.9 })
      );
      moss.position.y = 0.94;
      grp.add(boulder, side, moss);
      break;
    }
    case 'wall': {
      const footing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 0.65), stoneMat);
      footing.position.y = 0.18;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.55, 0.45), woodMat);
      body.position.y = 1.1;
      body.castShadow = true;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.18, 0.54), darkTrimMat);
      beam.position.y = 1.92;
      grp.add(footing, body, beam);
      break;
    }
    case 'platform': {
      const pillarA = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, 0.32), stoneMat);
      pillarA.position.set(-1.35, 0.28, -1.35);
      const pillarB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, 0.32), stoneMat);
      pillarB.position.set(1.35, 0.28, 1.35);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.26, 3.8), woodMat);
      deck.position.y = 0.38;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(3.96, 0.12, 3.96), darkTrimMat);
      rim.position.y = 0.26;
      grp.add(pillarA, pillarB, rim, deck);
      break;
    }
    case 'turret': {
      const tripod = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 0.55, 6), stoneMat);
      tripod.position.y = 0.28;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.75, 12), darkTrimMat);
      drum.position.y = 0.92;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.2, 8), accentMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 1.08, -0.68);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), accentMat);
      dome.position.y = 1.35;
      grp.add(tripod, drum, barrel, dome);
      break;
    }
  }
  return grp;
}

export const OpenWorld3DCanvas: React.FC<Props> = ({
  sandboxRef,
  traits,
  mobileInputRef,
  commandQueueRef,
  paused,
  onHudSnapshot,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const traitsRef = useRef(traits);
  traitsRef.current = traits;
  const onHudRef = useRef(onHudSnapshot);
  onHudRef.current = onHudSnapshot;
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        preserveDrawingBuffer: true,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglError('WebGL unavailable on this device — switching to 2.5D/2D canvas mode.');
      return;
    }

    const width = Math.max(320, container.clientWidth || 960);
    const height = Math.max(240, container.clientHeight || 540);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const domEl = renderer.domElement;
    domEl.style.width = '100%';
    domEl.style.height = '100%';
    domEl.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(domEl);

    const scene = new THREE.Scene();
    const state = sandboxRef.current;
    const styleSpec = getStyleSpec(state.styleId);
    const skyHex = styleSpec.palette[0] || '#1e3a5f';
    const groundHex = styleSpec.palette[1] || '#2f4f3f';
    const primaryHex = styleSpec.palette[2] || '#3b82f6';
    const secondaryHex = styleSpec.palette[3] || '#22c55e';
    const skinHex = styleSpec.palette[4] || '#f6d2b6';
    const accentHex = styleSpec.palette[6] || '#38bdf8';

    scene.background = new THREE.Color(skyHex);
    scene.fog = new THREE.FogExp2(skyHex, 0.0115);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.25, 220);

    // Warm/cool contrast lighting
    const hemi = new THREE.HemisphereLight('#bfe2ff', '#27303f', 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2d6', 2.2);
    sun.position.set(28, 44, 24);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.bias = -0.0005;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 140;
      sun.shadow.camera.left = -45;
      sun.shadow.camera.right = 45;
      sun.shadow.camera.top = 45;
      sun.shadow.camera.bottom = -45;
    }
    scene.add(sun);

    // Terrain mesh (48x48 segments = smooth hills & crisp FPS)
    const groundTex = createProceduralGroundTexture(groundHex, accentHex);
    groundTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const terrainGeo = new THREE.PlaneGeometry(144, 144, 48, 48);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, sampleTerrainHeight(vx, vz, state.seed, state.biome));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: groundTex,
      roughness: 0.88,
      metalness: 0.05,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = !isSoftwareGl;
    scene.add(terrainMesh);

    // Subtle Sanctuary compass ring on spawn plateau
    const plazaRing = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.1, 36),
      new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    plazaRing.rotation.x = -Math.PI / 2;
    plazaRing.position.y = sampleTerrainHeight(0, 0, state.seed, state.biome) + 0.04;
    scene.add(plazaRing);

    // Natural perimeter cliffs via InstancedMesh (framing horizon)
    const cliffGeo = new THREE.DodecahedronGeometry(4.2, 0);
    const cliffMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9, metalness: 0.06 });
    const cliffInst = new THREE.InstancedMesh(cliffGeo, cliffMat, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const cx = Math.cos(a) * 67;
      const cz = Math.sin(a) * 67;
      const cy = sampleTerrainHeight(cx, cz, state.seed, state.biome);
      dummy.position.set(cx, cy + 1.4, cz);
      dummy.scale.set(1.2 + (i % 3) * 0.25, 1.1 + (i % 2) * 0.4, 1.1);
      dummy.rotation.y = a;
      dummy.updateMatrix();
      cliffInst.setMatrixAt(i, dummy.matrix);
    }
    cliffInst.computeBoundingSphere();
    scene.add(cliffInst);

    // Build hero & companion
    const heroRig = buildHeroGroup(traitsRef.current, primaryHex, accentHex, skinHex);
    scene.add(heroRig.root);
    const companionGroup = buildCompanionGroup(accentHex);
    scene.add(companionGroup);

    // Track synced prop meshes by prop.id & NPC meshes by npc.id
    const propMeshes = new Map<number, THREE.Group>();
    const npcMeshes = new Map<string, THREE.Group>();
    const syncProps = (cur: OpenWorldSandboxState) => {
      const activeIds = new Set<number>();
      for (const prop of cur.props) {
        activeIds.add(prop.id);
        if (!propMeshes.has(prop.id)) {
          const g = buildPropGroup(prop, cur, [primaryHex, secondaryHex, accentHex]);
          propMeshes.set(prop.id, g);
          scene.add(g);
        }
      }
      for (const [id, mesh] of propMeshes.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(mesh);
          disposeObject3D(mesh);
          propMeshes.delete(id);
        }
      }
      if (Array.isArray(cur.npcs)) {
        for (const npc of cur.npcs) {
          let ng = npcMeshes.get(npc.id);
          if (!ng) {
            ng = buildNpcMeshGroup(npc.role);
            npcMeshes.set(npc.id, ng);
            scene.add(ng);
          }
          ng.position.set(npc.x, npc.y, npc.z);
          ng.rotation.y = npc.yaw;
        }
      }
    };
    syncProps(state);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Input & camera orbit state
    const keys = new Set<string>();
    let camYaw = 0;
    let camPitch = 0.34;
    let camDist = 11.5;
    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragMoved = false;

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const camPos = new THREE.Vector3();
    const camTarget = new THREE.Vector3();

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      keys.add(k);
      if (pausedRef.current) return;
      if (k === 'e') commandQueueRef.current.push('build');
      else if (k === 'f') commandQueueRef.current.push('harvest');
      else if (k === 'q' || k === 'x') commandQueueRef.current.push('remove');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
    };
    const clearKeys = () => {
      keys.clear();
      dragging = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.hypot(dx, dy) > 4) dragMoved = true;
      camYaw -= dx * 0.0065;
      camPitch = Math.max(0.14, Math.min(1.05, camPitch + dy * 0.005));
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragging && !dragMoved && !pausedRef.current) {
        // Click on terrain places prop or moves focus cleanly
        const rect = domEl.getBoundingClientRect();
        ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObject(terrainMesh, false);
        if (hits.length > 0 && e.shiftKey) {
          const hitPt = hits[0].point;
          const res = placeSandboxProp(sandboxRef.current, hitPt.x, hitPt.z);
          if (res.ok) soundEngine.playSfx('switch');
        }
      }
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camDist = Math.max(5.5, Math.min(24, camDist + e.deltaY * 0.01));
    };

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });

    // Initialize camera behind hero looking forward (-Z toward Sanctuary Spire)
    const curInit = sandboxRef.current;
    camera.position.set(curInit.player.x, curInit.player.y + 4.8, curInit.player.z + 10.5);
    camera.lookAt(curInit.player.x, curInit.player.y + 1.4, curInit.player.z - 8);

    const glCtx = isSoftwareGl ? renderer.getContext() : null;
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && glCtx instanceof WebGL2RenderingContext;

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let hudEmitTimer = 0;

    const afterDraw = (fn: () => void) => {
      if (disposed) return;
      if (isSoftwareGl && isWebGL2 && glCtx) {
        const sync = glCtx.fenceSync(glCtx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        glCtx.flush();
        const poll = () => {
          if (disposed) return;
          if (!sync || glCtx.clientWaitSync(sync, 0, 0) !== glCtx.TIMEOUT_EXPIRED) {
            if (sync) glCtx.deleteSync(sync);
            timerId = window.setTimeout(fn, 80);
          } else {
            timerId = window.setTimeout(poll, 16);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cur = sandboxRef.current;
      if (!pausedRef.current) {
        // Process queued one-shot sandbox commands
        let processedCmd = false;
        while (commandQueueRef.current.length > 0) {
          processedCmd = true;
          const cmd = commandQueueRef.current.shift()!;
          if (cmd === 'build') {
            const placeDist = 2.8;
            const px = cur.player.x + Math.sin(cur.player.yaw) * placeDist;
            const pz = cur.player.z + Math.cos(cur.player.yaw) * placeDist;
            const r = placeSandboxProp(cur, px, pz);
            soundEngine.playSfx(r.ok ? 'switch' : 'ui_error');
          } else if (cmd === 'harvest') {
            const r = harvestOrInteractNearest(cur);
            soundEngine.playSfx(r.harvested ? 'shard' : 'ui_click');
          } else if (cmd === 'remove') {
            const ok = removeNearestProp(cur);
            soundEngine.playSfx(ok ? 'hit' : 'ui_click');
          }
        }
        if (processedCmd) hudEmitTimer = 1;

        const mob = mobileInputRef.current;
        const moveX = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + mob.moveX;
        const moveZ = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0) + mob.moveZ;
        const jumpPressed = keys.has(' ') || mob.jump;
        const sprintHeld = keys.has('shift') || mob.sprint;

        stepOpenWorldSandbox(
          cur,
          { moveX, moveZ, jumpPressed, sprintHeld, actionPressed: false, yawRadians: camYaw },
          dt
        );
      }

      syncProps(cur);

      // Update hero rig + gait stride
      heroRig.root.position.set(cur.player.x, cur.player.y, cur.player.z);
      heroRig.root.rotation.y = cur.player.yaw + Math.PI;
      const stride = Math.sin(cur.player.moveDist * 2.4) * (cur.player.grounded ? 0.55 : 0.15);
      heroRig.leftLeg.rotation.x = stride;
      heroRig.rightLeg.rotation.x = -stride;
      heroRig.weaponArm.rotation.x = Math.cos(cur.player.moveDist * 2.4) * 0.25;

      // Update companion drone
      companionGroup.position.set(cur.companion.x, cur.companion.y, cur.companion.z);
      companionGroup.rotation.y = now * 0.0014;

      // Subtle day/night light curve
      const sunAngle = ((cur.timeOfDay - 6) / 12) * Math.PI;
      const daylight = Math.max(0.28, Math.sin(Math.max(0.15, Math.min(Math.PI - 0.15, sunAngle))));
      sun.intensity = 1.0 + daylight * 1.4;
      hemi.intensity = 0.48 + daylight * 0.45;

      // Exponentially damped 3rd person chase camera
      const targetCamX = cur.player.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
      const targetCamY = cur.player.y + 1.8 + Math.sin(camPitch) * camDist;
      const targetCamZ = cur.player.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
      const terrainAtCam = sampleTerrainHeight(targetCamX, targetCamZ, cur.seed, cur.biome) + 1.25;
      const damp = 1 - Math.exp(-8.5 * dt);
      camPos.set(targetCamX, Math.max(targetCamY, terrainAtCam), targetCamZ);
      camera.position.lerp(camPos, damp);
      camTarget.set(cur.player.x, cur.player.y + 1.35, cur.player.z);
      camera.lookAt(camTarget);

      renderer.render(scene, camera);

      hudEmitTimer += dt;
      if (hudEmitTimer >= 0.14) {
        hudEmitTimer = 0;
        onHudRef.current({
          x: Math.round(cur.player.x),
          y: Math.round(cur.player.y),
          z: Math.round(cur.player.z),
          biome: cur.biome,
          wood: cur.resources.wood,
          stone: cur.resources.stone,
          crystal: cur.resources.crystal,
          score: cur.resources.score,
          propCount: cur.props.length,
          npcCount: cur.npcs?.length ?? 0,
          timeOfDay: cur.timeOfDay,
          statusMessage: cur.statusMessage,
          rendererLabel: isSoftwareGl ? 'WebGL2 (CPU-Safe)' : 'WebGL2 (3D PBR)',
        });
      }

      afterDraw(tick);
    };

    afterDraw(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      for (const mesh of propMeshes.values()) {
        disposeObject3D(mesh);
      }
      propMeshes.clear();
      for (const mesh of npcMeshes.values()) {
        disposeObject3D(mesh);
      }
      npcMeshes.clear();
      disposeObject3D(heroRig.root);
      disposeObject3D(companionGroup);
      groundTex.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      cliffGeo.dispose();
      cliffMat.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      domEl.remove();
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-center text-sm text-amber-300">
        {webglError}
      </div>
    );
  }

  return <div ref={mountRef} className="relative h-full w-full touch-none select-none" data-testid="open-world-3d-canvas" />;
};
