import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { computeThreeCameraPose } from '../engine/dimensionEngine';
import { getStyleSpec } from '../engine/artStyles';
import { getWorldLevelDef, type GameWorld } from '../engine/gameSimulation';
import {
  animateHumanoidRig,
  buildRealisticHumanoidGroup,
  buildUploadedCharacter3DGroup,
} from '../engine/humanoid3d';
import { generateWorldChunk, simCoordsTo3D, WORLD_PX_TO_METERS, type WorldBiomeKind } from '../engine/openWorldSandbox';
import type {
  AiPlayMode,
  ArtStyleId,
  Camera3DPresetId,
  DeviceProfile,
  FantasyVfxShaderSpec,
  GeneratedCharacterSpec,
  GeneratedMesh3DSpec,
  GameShellState,
  PerspectiveConnectorId,
  StyleOverrides,
  WeatherKind,
} from '../engine/types';

export interface OpenWorld3DCanvasProps {
  worldRefExternal: React.MutableRefObject<GameWorld | null>;
  shellState: GameShellState;
  styleId: ArtStyleId;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  cameraPreset: Camera3DPresetId;
  perspectiveConnector?: PerspectiveConnectorId;
  weather: WeatherKind;
  deviceProfile: DeviceProfile;
  customCharacter?: GeneratedCharacterSpec | null;
  customPropMesh?: GeneratedMesh3DSpec | null;
  vfxShader?: FantasyVfxShaderSpec | null;
  aiMode?: AiPlayMode;
  reduceShake?: boolean;
  onWebGlStatus?: (active: boolean) => void;
}

function disposeMaterialAndTextures(m: THREE.Material): void {
  const std = m as THREE.MeshStandardMaterial;
  if (std.map) {
    std.map.dispose();
  }
  if (std.emissiveMap) {
    std.emissiveMap.dispose();
  }
  m.dispose();
}

function disposeObjectSubtree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach(disposeMaterialAndTextures);
    } else if (mat) {
      disposeMaterialAndTextures(mat);
    }
  });
}

function createContactShadow(radius: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 16);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x050914,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(geo, mat);
  disc.position.y = 0.02;
  return disc;
}

/**
 * Builds a multi-part 3-to-5-part enemy group pivoted at bottom-center (y = 0).
 */
function buildEnemyGroup(archetype: string, enemyHex: string, accentHex: string): THREE.Group {
  const root = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: enemyHex, roughness: 0.45, metalness: 0.2 });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });

  if (archetype === 'boss_kala') {
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), baseMat);
    core.position.y = 1.25;
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.12, 8, 18), eyeMat);
    crown.position.y = 2.15;
    crown.rotation.x = Math.PI / 2;
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.72, 6), eyeMat);
    hornL.position.set(-0.58, 2.35, 0);
    hornL.rotation.z = 0.45;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.72, 6), eyeMat);
    hornR.position.set(0.58, 2.35, 0);
    hornR.rotation.z = -0.45;
    root.add(core, crown, hornL, hornR, createContactShadow(1.3));
    return root;
  }

  if (archetype === 'wisp') {
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), baseMat);
    body.position.y = 0.85;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 16), eyeMat);
    ring.position.y = 0.85;
    ring.rotation.x = Math.PI / 3;
    root.add(body, ring, createContactShadow(0.55));
    return root;
  }

  if (archetype === 'sentinel') {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 1.05, 8), baseMat);
    torso.position.y = 0.54;
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.44), baseMat);
    helm.position.y = 1.26;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.12), eyeMat);
    visor.position.set(0, 1.26, 0.22);
    root.add(torso, helm, visor, createContactShadow(0.62));
    return root;
  }

  // Slime (default)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), baseMat);
  dome.scale.set(1.1, 0.78, 1.0);
  dome.position.y = 0.36;
  const eyeGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.15, 0.44, 0.36);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.15, 0.44, 0.36);
  root.add(dome, eyeL, eyeR, createContactShadow(0.52));
  return root;
}

function buildTreeProp(trunkHex: string, leafHex: string, scale: number): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18 * scale, 0.26 * scale, 1.4 * scale, 7),
    new THREE.MeshStandardMaterial({ color: trunkHex, roughness: 0.88 })
  );
  trunk.position.y = 0.7 * scale;
  const crownMat = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.76 });
  const cone1 = new THREE.Mesh(new THREE.ConeGeometry(1.05 * scale, 1.6 * scale, 7), crownMat);
  cone1.position.y = 1.9 * scale;
  const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.75 * scale, 1.3 * scale, 7), crownMat);
  cone2.position.y = 2.75 * scale;
  g.add(trunk, cone1, cone2, createContactShadow(0.95 * scale));
  return g;
}

function buildCustomPropGroup(spec: GeneratedMesh3DSpec, accentHex: string): THREE.Group {
  const grp = new THREE.Group();
  if (spec.vertices.length < 3 || spec.triangles.length === 0) return grp;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const v of spec.vertices) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const span = Math.max(0.25, maxX - minX, maxY - minY, maxZ - minZ);
  const normScale = 1.65 / span;

  const positions = new Float32Array(spec.triangles.length * 9);
  let ptr = 0;
  for (const tri of spec.triangles) {
    const va = spec.vertices[tri.a];
    const vb = spec.vertices[tri.b];
    const vc = spec.vertices[tri.c];
    if (!va || !vb || !vc) continue;
    positions[ptr++] = (va.x - cx) * normScale;
    positions[ptr++] = (va.y - minY) * normScale;
    positions[ptr++] = (va.z - cz) * normScale;
    positions[ptr++] = (vb.x - cx) * normScale;
    positions[ptr++] = (vb.y - minY) * normScale;
    positions[ptr++] = (vb.z - cz) * normScale;
    positions[ptr++] = (vc.x - cx) * normScale;
    positions[ptr++] = (vc.y - minY) * normScale;
    positions[ptr++] = (vc.z - cz) * normScale;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, ptr), 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: spec.triangles[0]?.color || accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.18,
    roughness: 0.42,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'customPropRelic';
  grp.add(mesh, createContactShadow(0.75));
  return grp;
}

export function OpenWorld3DCanvas({
  worldRefExternal,
  shellState,
  styleId,
  customPalettes,
  cameraPreset,
  perspectiveConnector = '2_5d_parallax',
  weather,
  deviceProfile,
  customCharacter,
  customPropMesh,
  vfxShader,
  aiMode = 'off',
  onWebGlStatus,
}: OpenWorld3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const liveConfigRef = useRef({
    shellState,
    styleId,
    customPalettes,
    cameraPreset,
    perspectiveConnector,
    weather,
    deviceProfile,
    customCharacter,
    customPropMesh,
    vfxShader,
    aiMode,
  });
  liveConfigRef.current = {
    shellState,
    styleId,
    customPalettes,
    cameraPreset,
    perspectiveConnector,
    weather,
    deviceProfile,
    customCharacter,
    customPropMesh,
    vfxShader,
    aiMode,
  };

  const onWebGlStatusRef = useRef(onWebGlStatus);
  onWebGlStatusRef.current = onWebGlStatus;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: liveConfigRef.current.deviceProfile.activeTier !== 'eco',
        powerPreference: liveConfigRef.current.deviceProfile.activeTier === 'eco' ? 'low-power' : 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      onWebGlStatusRef.current?.(false);
      return;
    }

    onWebGlStatusRef.current?.(true);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, liveConfigRef.current.deviceProfile.activeTier === 'eco' ? 1.25 : 2)
    );
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    // Detect Software WebGL (SwiftShader / llvmpipe) to pace GPU fence safely
    const gl = renderer.getContext();
    let rendererName = '';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      rendererName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch {
      rendererName = '';
    }
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Subzero|WARP/i.test(rendererName);
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (isSoftwareGl) {
      renderer.setPixelRatio(1);
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(56, Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight), 0.2, 160);

    // RoomEnvironment + PMREMGenerator only on hardware GPU (too heavy for software GL / low-end rasterizers)
    let pmrem: THREE.PMREMGenerator | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      pmrem = new THREE.PMREMGenerator(renderer);
      envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.7;
    }

    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, isSoftwareGl ? 1.05 : 0.72);
    const dirLight = new THREE.DirectionalLight(0xfff1d6, isSoftwareGl ? 1.7 : 1.45);
    dirLight.position.set(14, 24, 16);
    scene.add(hemiLight, dirLight);

    const worldGroup = new THREE.Group();
    const dynamicGroup = new THREE.Group();
    scene.add(worldGroup, dynamicGroup);

    const resize = () => {
      const w = Math.max(320, mount.clientWidth);
      const h = Math.max(240, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(mount);
    window.addEventListener('resize', resize);

    // Track rebuilt world signature & initial camera snap
    let builtSignature = '';
    let cameraInitialized = false;
    let heroGroup: THREE.Group | null = null;
    let customRelicGroup: THREE.Group | null = null;
    let companionMesh: THREE.Mesh | null = null;
    let gatePortalMesh: THREE.Mesh | null = null;
    const enemyNodes = new Map<number, THREE.Group>();
    const shardNodes = new Map<number, THREE.Mesh>();
    const coinNodes = new Map<number, THREE.Mesh>();
    const switchNodes = new Map<number, THREE.Mesh>();
    const projectilePool: THREE.Mesh[] = [];
    const projGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const projPlayerMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.7,
      roughness: 0.3,
    });
    const projEnemyMat = new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#f43f5e',
      emissiveIntensity: 0.65,
      roughness: 0.3,
    });

    const rebuildWorldMeshes = (world: GameWorld, activeStyleId: ArtStyleId) => {
      disposeObjectSubtree(worldGroup);
      worldGroup.clear();
      disposeObjectSubtree(dynamicGroup);
      dynamicGroup.clear();
      enemyNodes.clear();
      shardNodes.clear();
      coinNodes.clear();
      switchNodes.clear();
      projectilePool.length = 0;

      const style = getStyleSpec(activeStyleId, liveConfigRef.current.customPalettes);
      const p = style.palette;
      const def = getWorldLevelDef(world);
      const levelWidthM = Math.max(60, def.width * WORLD_PX_TO_METERS);

      scene.background = new THREE.Color(p[0]);
      scene.fog = new THREE.Fog(p[0], 20, 72);
      hemiLight.groundColor.set(p[1]);

      // Ground plane + clean walkway lane strip
      const groundShade = new THREE.Color(p[1]).multiplyScalar(0.74);
      const groundMat = new THREE.MeshStandardMaterial({ color: groundShade, roughness: 0.9, metalness: 0.04 });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(levelWidthM + 80, 64), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(levelWidthM * 0.5, 0, 0);
      worldGroup.add(ground);

      const laneMat = new THREE.MeshStandardMaterial({ color: p[1], roughness: 0.76, metalness: 0.06 });
      const lane = new THREE.Mesh(new THREE.BoxGeometry(levelWidthM + 8, 0.14, 4.4), laneMat);
      lane.position.set(levelWidthM * 0.5, -0.04, 0);
      worldGroup.add(lane);

      // Platforms mapped 1:1 from LevelDefinition
      const platMat = new THREE.MeshStandardMaterial({ color: p[2], roughness: 0.62, metalness: 0.12 });
      for (const plat of def.platforms) {
        const wM = Math.max(1.2, plat.w * WORLD_PX_TO_METERS);
        const hM = Math.max(0.35, plat.h * WORLD_PX_TO_METERS);
        const pos = simCoordsTo3D(plat.x + plat.w * 0.5, plat.y + plat.h * 0.5, def.groundY, 0);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(wM, hM, 2.2), platMat);
        mesh.position.set(pos.x, Math.max(0.25, pos.y), 0);
        worldGroup.add(mesh);
      }

      // Background trees/rocks & open-world sandbox chunks
      const biome: WorldBiomeKind =
        activeStyleId === 'dark' ? 'obsidian' : activeStyleId === 'cyberpunk' ? 'cyber' : 'meadow';
      const chunksToSpawn = Math.max(2, Math.min(4, Math.ceil(levelWidthM / 24)));
      for (let cx = 0; cx < chunksToSpawn; cx++) {
        const chunk = generateWorldChunk(world.level * 1337 + 404, cx, 0, biome, 24);
        for (const prop of chunk.props) {
          if (prop.kind === 'tree') {
            const tGroup = buildTreeProp('#6b4f3a', p[2], prop.scale);
            tGroup.position.set(prop.x, 0, prop.z);
            worldGroup.add(tGroup);
          } else {
            const box = new THREE.Mesh(
              new THREE.DodecahedronGeometry(0.55 * prop.scale, 0),
              new THREE.MeshStandardMaterial({
                color: prop.kind === 'lantern' ? p[6] : p[3],
                emissive: prop.kind === 'lantern' ? p[6] : '#000000',
                emissiveIntensity: prop.kind === 'lantern' ? 0.45 : 0,
                roughness: 0.68,
              })
            );
            box.position.set(prop.x, 0.5 * prop.scale, prop.z);
            worldGroup.add(box);
          }
        }
      }

      // Exit Gate (4-part group pivoted at ground)
      const gatePos = simCoordsTo3D(def.gate.x + def.gate.w * 0.5, def.gate.y + def.gate.h, def.groundY, 0);
      const gateGroup = new THREE.Group();
      const pillarMat = new THREE.MeshStandardMaterial({ color: p[3], roughness: 0.48, metalness: 0.3 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.55), pillarMat);
      pL.position.set(-1.1, 1.6, 0);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.55), pillarMat);
      pR.position.set(1.1, 1.6, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, 0.65), pillarMat);
      lintel.position.set(0, 3.35, 0);
      gatePortalMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.75, 2.9),
        new THREE.MeshStandardMaterial({
          color: p[6],
          emissive: p[6],
          emissiveIntensity: 0.25,
          roughness: 0.3,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        })
      );
      gatePortalMesh.position.set(0, 1.55, 0);
      gateGroup.add(pL, pR, lintel, gatePortalMesh);
      gateGroup.position.set(gatePos.x, 0, 0);
      worldGroup.add(gateGroup);

      // Shards
      const shardGeo = new THREE.OctahedronGeometry(0.38, 0);
      const shardMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 0.55,
        roughness: 0.28,
        metalness: 0.4,
      });
      for (const sh of world.shards) {
        const sp = simCoordsTo3D(sh.x, sh.y, def.groundY, 0);
        const m = new THREE.Mesh(shardGeo, shardMat);
        m.position.set(sp.x, Math.max(0.65, sp.y), 0);
        dynamicGroup.add(m);
        shardNodes.set(sh.id, m);
      }

      // Coins
      const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
      coinGeo.rotateX(Math.PI / 2);
      const coinMat = new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#ca8a04',
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.6,
      });
      for (const co of world.coins) {
        const cp = simCoordsTo3D(co.x, co.y, def.groundY, 0);
        const m = new THREE.Mesh(coinGeo, coinMat);
        m.position.set(cp.x, Math.max(0.55, cp.y), 0);
        dynamicGroup.add(m);
        coinNodes.set(co.id, m);
      }

      // Switches
      const swGeo = new THREE.CylinderGeometry(0.32, 0.4, 0.5, 8);
      for (const sw of world.switches) {
        const swPos = simCoordsTo3D(sw.x, sw.y, def.groundY, 0);
        const m = new THREE.Mesh(
          swGeo,
          new THREE.MeshStandardMaterial({
            color: sw.active ? '#4ade80' : '#f97316',
            emissive: sw.active ? '#22c55e' : '#ea580c',
            emissiveIntensity: 0.5,
            roughness: 0.35,
          })
        );
        m.position.set(swPos.x, Math.max(0.25, swPos.y), 0);
        dynamicGroup.add(m);
        switchNodes.set(sw.id, m);
      }

      // Enemies
      for (const e of world.enemies) {
        const grp = buildEnemyGroup(e.archetype, p[5], p[6]);
        const ep = simCoordsTo3D(e.x, e.y, def.groundY, 0);
        grp.position.set(ep.x, Math.max(0, ep.y - e.r * WORLD_PX_TO_METERS), 0);
        dynamicGroup.add(grp);
        enemyNodes.set(e.id, grp);
      }

      // Hero (Lossless Uploaded Character Card OR Articulated 7.5-Head Realistic Humanoid Rig)
      const charSpec = liveConfigRef.current.customCharacter;
      const vfxAccent = liveConfigRef.current.vfxShader?.primaryColor ?? p[6];
      if (charSpec?.preserveOriginalGraphics && charSpec.originalImageDataUrl) {
        heroGroup = buildUploadedCharacter3DGroup(
          THREE,
          charSpec.originalImageDataUrl,
          charSpec.originalWidth ?? 128,
          charSpec.originalHeight ?? 128
        );
      } else {
        heroGroup = buildRealisticHumanoidGroup(THREE, {
          primaryHex: charSpec?.primaryColor ?? p[2],
          secondaryHex: charSpec?.secondaryColor ?? p[3],
          accentHex: vfxAccent,
          cloakHex: charSpec?.cloakColor ?? p[7],
          hairHex: charSpec?.hairColor,
          skinHex: charSpec?.skinColor,
          metalHex: charSpec?.metalColor,
          character: charSpec,
        });
      }
      const hp = simCoordsTo3D(world.player.x, world.player.y, def.groundY, 0);
      heroGroup.position.set(hp.x, Math.max(0, hp.y - world.player.h * 0.5 * WORLD_PX_TO_METERS), 0);
      dynamicGroup.add(heroGroup);

      // Imported / Custom 3D Prop Relic Mesh (.glb / .obj / .stl / .ply)
      const propMeshSpec = liveConfigRef.current.customPropMesh;
      if (propMeshSpec && propMeshSpec.triangles.length > 0) {
        customRelicGroup = buildCustomPropGroup(propMeshSpec, vfxAccent);
        customRelicGroup.position.set(hp.x + 3.2, 0.02, -1.6);
        dynamicGroup.add(customRelicGroup);
      } else {
        customRelicGroup = null;
      }

      // AI Companion Drone
      companionMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28, 0),
        new THREE.MeshStandardMaterial({
          color: vfxAccent,
          emissive: vfxAccent,
          emissiveIntensity: 0.65,
          roughness: 0.25,
        })
      );
      companionMesh.visible = false;
      dynamicGroup.add(companionMesh);
    };

    // Pacing loop: GPU uses rAF, Software/slow GL dynamically engages WebGL2 fenceSync + 80ms pacing
    let disposed = false;
    let rafId = 0;
    let softTimerId = 0;
    let activeSync: WebGLSync | null = null;
    let lastTickMs = performance.now();
    let usePacedSoftwareLoop = isSoftwareGl;
    let slowDrawStreak = 0;
    const threeCamOut = { camX: 0, camY: 4.2, camZ: 11.4, lookX: 0, lookY: 1.1, lookZ: 0, fov: 56 };

    const afterDraw = (onReady: () => void) => {
      if (disposed) return;
      if (isWebGL2 && 'fenceSync' in gl) {
        if (activeSync) {
          gl.deleteSync(activeSync);
          activeSync = null;
        }
        activeSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          if (activeSync && gl.getSyncParameter(activeSync, gl.SYNC_STATUS) !== gl.SIGNALED) {
            softTimerId = window.setTimeout(poll, 16);
            return;
          }
          if (activeSync) {
            gl.deleteSync(activeSync);
            activeSync = null;
          }
          softTimerId = window.setTimeout(onReady, 80);
        };
        softTimerId = window.setTimeout(poll, 80);
      } else {
        softTimerId = window.setTimeout(onReady, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min(0.1, Math.max(0.008, (nowMs - lastTickMs) / 1000));
      lastTickMs = nowMs;

      const cfg = liveConfigRef.current;
      const world = worldRefExternal.current;
      if (world && cfg.shellState !== 'studio' && cfg.shellState !== 'landing' && cfg.shellState !== 'generating') {
        const cc = cfg.customCharacter;
        const sig = `${world.level}:${world.genreId}:${cfg.styleId}:${cc?.seed ?? 0}:${cc?.preserveOriginalGraphics ? 1 : 0}:${cc?.originalImageDataUrl?.length ?? 0}:${cc?.bodyBuild ?? ''}:${cc?.hairStyle ?? ''}:${cc?.weaponKind ?? ''}:${cc?.cloakColor ?? ''}:${cfg.customPropMesh?.seed ?? 0}:${cfg.vfxShader?.id ?? ''}`;
        if (sig !== builtSignature) {
          builtSignature = sig;
          cameraInitialized = false;
          rebuildWorldMeshes(world, cfg.styleId);
        }

        const def = getWorldLevelDef(world);
        const t = nowMs * 0.001;

        if (customRelicGroup) {
          customRelicGroup.rotation.y = t * 0.65;
        }

        // Sync Hero (Articulated Realistic Humanoid Gait OR Lossless Uploaded Card)
        if (heroGroup) {
          const hp = simCoordsTo3D(world.player.x, world.player.y, def.groundY, 0);
          const baseGroundY = Math.max(0, hp.y - world.player.h * 0.5 * WORLD_PX_TO_METERS);
          const isMoving = Math.abs(world.player.vx) > 20;

          if (heroGroup.name === 'uploadedHero3DRoot') {
            heroGroup.position.set(
              hp.x,
              baseGroundY + (isMoving && world.player.grounded ? Math.abs(Math.sin(t * 10)) * 0.08 : 0),
              0
            );
            heroGroup.scale.x = world.player.facing >= 0 ? 1 : -1;
            heroGroup.rotation.y = world.player.facing * 0.14;
          } else {
            heroGroup.position.set(hp.x, baseGroundY, 0);
            heroGroup.scale.x = 1;
            heroGroup.rotation.y = world.player.facing >= 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
            const pose =
              world.player.hp <= 0
                ? 'ko'
                : world.player.dashTimer > 0
                  ? 'dash'
                  : !world.player.grounded
                    ? world.player.vy < 0
                      ? 'jump'
                      : 'fall'
                    : isMoving
                      ? 'walk'
                      : 'idle';
            animateHumanoidRig(heroGroup, {
              pose,
              time: t,
              attackActive: world.player.attackTimer > 0,
              moving: isMoving,
              grounded: world.player.grounded,
            });
          }
        }

        // Sync Companion
        if (companionMesh && heroGroup) {
          companionMesh.visible = cfg.aiMode !== 'off';
          if (companionMesh.visible) {
            companionMesh.position.set(
              heroGroup.position.x - world.player.facing * 0.9,
              heroGroup.position.y + 1.9 + Math.sin(t * 3.4) * 0.16,
              -0.4
            );
            companionMesh.rotation.y = t * 2.2;
          }
        }

        // Sync Gate state
        if (gatePortalMesh) {
          const gateMat = gatePortalMesh.material as THREE.MeshStandardMaterial;
          gateMat.emissiveIntensity = world.gateUnlocked ? 1.1 : 0.2;
          gateMat.opacity = world.gateUnlocked ? 0.88 : 0.35;
        }

        // Sync Shards, Coins, Switches
        for (const sh of world.shards) {
          const node = shardNodes.get(sh.id);
          if (node) {
            node.visible = !sh.collected;
            node.rotation.y = t * 2.4 + sh.id;
          }
        }
        for (const co of world.coins) {
          const node = coinNodes.get(co.id);
          if (node) {
            node.visible = !co.collected;
            node.rotation.y = t * 3.1 + co.id;
          }
        }
        for (const sw of world.switches) {
          const node = switchNodes.get(sw.id);
          if (node) {
            const mat = node.material as THREE.MeshStandardMaterial;
            mat.color.set(sw.active ? '#4ade80' : '#f97316');
            mat.emissive.set(sw.active ? '#22c55e' : '#ea580c');
          }
        }

        // Sync Enemies
        for (const e of world.enemies) {
          const node = enemyNodes.get(e.id);
          if (!node) continue;
          node.visible = !e.dead;
          if (!e.dead) {
            const ep = simCoordsTo3D(e.x, e.y, def.groundY, 0);
            node.position.set(ep.x, Math.max(0, ep.y - e.r * WORLD_PX_TO_METERS), 0);
            node.rotation.y = e.vx >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          }
        }

        // Sync Projectiles via pooled meshes
        for (let i = 0; i < world.projectiles.length; i++) {
          const pr = world.projectiles[i];
          let mesh = projectilePool[i];
          if (!mesh) {
            mesh = new THREE.Mesh(projGeo, pr.fromPlayer ? projPlayerMat : projEnemyMat);
            projectilePool.push(mesh);
            dynamicGroup.add(mesh);
          }
          mesh.material = pr.fromPlayer ? projPlayerMat : projEnemyMat;
          const pp = simCoordsTo3D(pr.x, pr.y, def.groundY, 0);
          mesh.position.set(pp.x, Math.max(0.2, pp.y), 0);
          mesh.visible = true;
        }
        for (let i = world.projectiles.length; i < projectilePool.length; i++) {
          projectilePool[i].visible = false;
        }

        // Smooth Exponential Camera Tracking unified across all 10 perspectives via dimensionEngine
        if (heroGroup) {
          computeThreeCameraPose(
            cfg.perspectiveConnector,
            cfg.cameraPreset,
            heroGroup.position.x,
            heroGroup.position.y,
            world.player.facing,
            threeCamOut
          );
          if (Math.abs(camera.fov - threeCamOut.fov) > 0.5) {
            camera.fov = threeCamOut.fov;
            camera.updateProjectionMatrix();
          }

          const smooth = cameraInitialized ? 1 - Math.exp(-8.5 * dt) : 1;
          cameraInitialized = true;
          camera.position.x += (threeCamOut.camX - camera.position.x) * smooth;
          camera.position.y += (Math.max(0.8, threeCamOut.camY) - camera.position.y) * smooth;
          camera.position.z += (threeCamOut.camZ - camera.position.z) * smooth;
          camera.lookAt(threeCamOut.lookX, threeCamOut.lookY, threeCamOut.lookZ);
        }

        const drawStartMs = performance.now();
        renderer.render(scene, camera);
        const drawMs = performance.now() - drawStartMs;
        if (!usePacedSoftwareLoop) {
          if (drawMs > 28) {
            slowDrawStreak += 1;
            if (slowDrawStreak >= 2) {
              usePacedSoftwareLoop = true;
              renderer.setPixelRatio(1);
              scene.environment = null;
              resize();
            }
          } else {
            slowDrawStreak = 0;
          }
        }
      }

      if (usePacedSoftwareLoop) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // Render first frame immediately so paced software GL never shows an empty buffer
    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(softTimerId);
      if (activeSync && isWebGL2 && 'deleteSync' in gl) {
        gl.deleteSync(activeSync);
      }
      ro?.disconnect();
      window.removeEventListener('resize', resize);
      disposeObjectSubtree(worldGroup);
      disposeObjectSubtree(dynamicGroup);
      projGeo.dispose();
      projPlayerMat.dispose();
      projEnemyMat.dispose();
      envRT?.dispose();
      pmrem?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [worldRefExternal]);

  return <div ref={mountRef} data-testid="mungil-3d-webgl-container" className="h-full w-full" />;
}
