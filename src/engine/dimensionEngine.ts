/**
 * Unified Shared Cross-Dimension Engine (Mungil Engine V7).
 *
 * Powers all 6 Dimension Classes (`2d`, `2.5d`, `fake_3d`, `pseudo_3d`, `light_3d`, `full_3d`)
 * and all 10 Camera Perspectives (`2d_side_h`, `2d_side_v`, `2_5d_parallax`, `fake_3d_raycast`,
 * `pseudo_3d_zstack`, `isometric`, `hexagonal`, `top_down`, `first_person`, `third_person`)
 * through one single-source-of-truth canonical profile, Zero-GC world-to-screen projector,
 * Three.js camera adapter, and character perspective pose transformer.
 */

import { SPACE3D_CONSTANTS } from './qolbuSpace3d.ts';
import type {
  Camera3DPresetId,
  CharacterAnimState,
  DeviceTierId,
  DimensionClass,
  DimensionProfileSpec,
  PerspectiveConnectorId,
  PerspectivePoseProjection,
  RenderMode,
} from './types.ts';

export const DIMENSION_CLASS_ORDER: readonly DimensionClass[] = [
  '2d',
  '2.5d',
  'fake_3d',
  'pseudo_3d',
  'light_3d',
  'full_3d',
] as const;

export const DIMENSION_PROFILES: Record<PerspectiveConnectorId, DimensionProfileSpec> = {
  '2d_side_h': {
    connectorId: '2d_side_h',
    dimensionClass: '2d',
    projectionKind: 'orthographic_side',
    label: '2D Side-Scroll Horizontal',
    renderMode: '2D',
    cameraPreset: 'follow_3_4',
    hybridMode: 'hybrid_2_5d_billboard',
    parallaxBands: 2,
    zStackSlices: 1,
    fovDeg: 45,
    pitchDeg: 0,
    yawDeg: 0,
    isoSkew: 0,
    maxDrawCallsEco: 24,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  '2d_side_v': {
    connectorId: '2d_side_v',
    dimensionClass: '2d',
    projectionKind: 'orthographic_vertical',
    label: '2D Vertical Spire / Climber',
    renderMode: '2D',
    cameraPreset: 'follow_3_4',
    hybridMode: 'hybrid_2_5d_billboard',
    parallaxBands: 3,
    zStackSlices: 1,
    fovDeg: 48,
    pitchDeg: 6,
    yawDeg: 0,
    isoSkew: 0,
    maxDrawCallsEco: 26,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  '2_5d_parallax': {
    connectorId: '2_5d_parallax',
    dimensionClass: '2.5d',
    projectionKind: 'parallax_2_5d',
    label: '2.5D Multi-Layer Parallax',
    renderMode: '2.5D',
    cameraPreset: 'follow_3_4',
    hybridMode: 'hybrid_2_5d_billboard',
    parallaxBands: 4,
    zStackSlices: 3,
    fovDeg: 54,
    pitchDeg: 18,
    yawDeg: 8,
    isoSkew: 0.14,
    maxDrawCallsEco: 30,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  fake_3d_raycast: {
    connectorId: 'fake_3d_raycast',
    dimensionClass: 'fake_3d',
    projectionKind: 'dda_raycast',
    label: 'Fake 3D DDA Raycast',
    renderMode: '3D Ringan',
    cameraPreset: 'fps_raycast',
    hybridMode: 'raycast_pseudo3d',
    parallaxBands: 2,
    zStackSlices: 2,
    fovDeg: 66,
    pitchDeg: 0,
    yawDeg: 0,
    isoSkew: 0,
    maxDrawCallsEco: 28,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  pseudo_3d_zstack: {
    connectorId: 'pseudo_3d_zstack',
    dimensionClass: 'pseudo_3d',
    projectionKind: 'zstack_voxel',
    label: 'Pseudo 3D Sprite-Stack / Mode-7',
    renderMode: '3D Ringan',
    cameraPreset: 'follow_3_4',
    hybridMode: 'real_3d_lowpoly',
    parallaxBands: 4,
    zStackSlices: 5,
    fovDeg: 58,
    pitchDeg: 22,
    yawDeg: 20,
    isoSkew: 0.25,
    maxDrawCallsEco: SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  isometric: {
    connectorId: 'isometric',
    dimensionClass: 'pseudo_3d',
    projectionKind: 'isometric_diamond',
    label: 'Isometric 2.5D Diamond',
    renderMode: '2.5D',
    cameraPreset: 'iso_fixed',
    hybridMode: 'isometric_painter',
    parallaxBands: 3,
    zStackSlices: 4,
    fovDeg: 50,
    pitchDeg: 35.264,
    yawDeg: 45,
    isoSkew: 0.5,
    maxDrawCallsEco: 30,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  hexagonal: {
    connectorId: 'hexagonal',
    dimensionClass: 'pseudo_3d',
    projectionKind: 'hexagonal_grid',
    label: 'Hexagonal Tactics Grid',
    renderMode: '2.5D',
    cameraPreset: 'iso_fixed',
    hybridMode: 'isometric_painter',
    parallaxBands: 3,
    zStackSlices: 3,
    fovDeg: 52,
    pitchDeg: 42,
    yawDeg: 30,
    isoSkew: 0.43,
    maxDrawCallsEco: 30,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  top_down: {
    connectorId: 'top_down',
    dimensionClass: '2d',
    projectionKind: 'topdown_ortho',
    label: 'Top-Down Arena / Zelda',
    renderMode: '2D',
    cameraPreset: 'follow_3_4',
    hybridMode: 'hybrid_2_5d_billboard',
    parallaxBands: 1,
    zStackSlices: 2,
    fovDeg: 46,
    pitchDeg: 78,
    yawDeg: 0,
    isoSkew: 0,
    maxDrawCallsEco: 26,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: false,
  },
  first_person: {
    connectorId: 'first_person',
    dimensionClass: 'light_3d',
    projectionKind: 'dda_raycast',
    label: 'First-Person 3D Ringan',
    renderMode: '3D Ringan',
    cameraPreset: 'fps_raycast',
    hybridMode: 'raycast_pseudo3d',
    parallaxBands: 2,
    zStackSlices: 4,
    fovDeg: 72,
    pitchDeg: 2,
    yawDeg: 0,
    isoSkew: 0,
    maxDrawCallsEco: SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: true,
  },
  third_person: {
    connectorId: 'third_person',
    dimensionClass: 'full_3d',
    projectionKind: 'mode7_chase',
    label: 'Third-Person 3D Open World',
    renderMode: '3D Ringan',
    cameraPreset: 'follow_3_4',
    hybridMode: 'mode7_voxel',
    parallaxBands: 4,
    zStackSlices: 5,
    fovDeg: 60,
    pitchDeg: 20,
    yawDeg: 14,
    isoSkew: 0.2,
    maxDrawCallsEco: SPACE3D_CONSTANTS.MAX_DRAW_CALLS - 1,
    heroTriCapEco: SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT,
    propTriCapEco: SPACE3D_CONSTANTS.PROP_TRIS_LIMIT,
    requiresWebGl: true,
  },
};

export interface DimensionScreenPoint {
  sx: number;
  sy: number;
  scale: number;
  depthKey: number;
}

export interface ThreeCameraPose {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
}

export function resolveDimensionProfile(
  connectorId: PerspectiveConnectorId | undefined,
  renderModeOverride?: RenderMode,
  deviceTier: DeviceTierId = 'eco'
): DimensionProfileSpec {
  const base = DIMENSION_PROFILES[connectorId ?? '2d_side_h'] ?? DIMENSION_PROFILES['2d_side_h'];
  const tierCap = deviceTier === 'hd' ? 68 : deviceTier === 'mid' ? 48 : base.maxDrawCallsEco;
  return {
    ...base,
    renderMode: renderModeOverride ?? base.renderMode,
    maxDrawCallsEco: Math.min(tierCap, deviceTier === 'eco' ? SPACE3D_CONSTANTS.MAX_DRAW_CALLS : tierCap),
  };
}

/**
 * Shared Zero-GC Three.js camera solver used across all 10 camera perspectives and 3 presets.
 */
export function computeThreeCameraPose(
  connectorId: PerspectiveConnectorId | undefined,
  cameraPreset: Camera3DPresetId,
  heroX: number,
  heroY: number,
  facing: number,
  out: ThreeCameraPose = { camX: 0, camY: 4, camZ: 11, lookX: 0, lookY: 1, lookZ: 0, fov: 56 }
): ThreeCameraPose {
  const dir = facing >= 0 ? 1 : -1;
  const profile = DIMENSION_PROFILES[connectorId ?? '2_5d_parallax'];

  if (cameraPreset === 'fps_raycast' || connectorId === 'first_person' || connectorId === 'fake_3d_raycast') {
    out.camX = heroX - dir * 1.1;
    out.camY = heroY + 1.85;
    out.camZ = 1.65;
    out.lookX = heroX + dir * 7.5;
    out.lookY = heroY + 1.4;
    out.lookZ = 0;
    out.fov = profile.fovDeg;
    return out;
  }

  if (cameraPreset === 'iso_fixed' || connectorId === 'isometric' || connectorId === 'hexagonal') {
    out.camX = heroX + (connectorId === 'hexagonal' ? 6.2 : 7.5);
    out.camY = heroY + (connectorId === 'hexagonal' ? 9.4 : 8.5);
    out.camZ = connectorId === 'hexagonal' ? 7.6 : 8.5;
    out.lookX = heroX;
    out.lookY = heroY + 0.8;
    out.lookZ = 0;
    out.fov = profile.fovDeg;
    return out;
  }

  if (connectorId === 'top_down') {
    out.camX = heroX;
    out.camY = heroY + 13.5;
    out.camZ = 2.6;
    out.lookX = heroX;
    out.lookY = heroY + 0.5;
    out.lookZ = 0;
    out.fov = profile.fovDeg;
    return out;
  }

  if (connectorId === '2d_side_h' || connectorId === '2d_side_v') {
    out.camX = heroX + dir * (connectorId === '2d_side_v' ? 0.5 : 1.1);
    out.camY = heroY + (connectorId === '2d_side_v' ? 3.2 : 2.1);
    out.camZ = connectorId === '2d_side_v' ? 12.6 : 11.8;
    out.lookX = heroX + dir * 0.9;
    out.lookY = heroY + 1.3;
    out.lookZ = 0;
    out.fov = profile.fovDeg;
    return out;
  }

  if (connectorId === 'third_person') {
    out.camX = heroX - dir * 4.4;
    out.camY = heroY + 3.4;
    out.camZ = 6.2;
    out.lookX = heroX + dir * 3.8;
    out.lookY = heroY + 1.35;
    out.lookZ = 0;
    out.fov = profile.fovDeg;
    return out;
  }

  // Default 2.5D Parallax / Pseudo-3D Z-Stack 3/4 Follow Camera
  out.camX = heroX + dir * 1.4;
  out.camY = heroY + 4.2;
  out.camZ = 11.4;
  out.lookX = heroX + dir * 1.6;
  out.lookY = heroY + 1.1;
  out.lookZ = 0;
  out.fov = profile.fovDeg;
  return out;
}

/**
 * Shared Zero-GC projection mapping world coordinates (worldX, worldY, worldZ)
 * cleanly into screen coordinates for any of the 10 camera perspectives.
 */
export function projectWorldToDimensionScreen(
  worldX: number,
  worldY: number,
  worldZ: number,
  connectorId: PerspectiveConnectorId,
  camX: number,
  camY: number,
  viewportW: number,
  viewportH: number,
  out: DimensionScreenPoint = { sx: 0, sy: 0, scale: 1, depthKey: 0 }
): DimensionScreenPoint {
  const rx = worldX - camX;
  const ry = worldY - camY;

  if (connectorId === 'isometric') {
    const isoX = (rx - worldZ) * 0.866;
    const isoY = (rx + worldZ) * 0.433 + ry;
    out.sx = viewportW * 0.25 + isoX;
    out.sy = isoY;
    out.scale = 1;
    out.depthKey = rx + worldZ;
    return out;
  }

  if (connectorId === 'hexagonal') {
    const hexX = rx + worldZ * 0.5;
    const hexY = worldZ * 0.72 + ry;
    out.sx = hexX;
    out.sy = hexY;
    out.scale = 1;
    out.depthKey = worldZ * 1.2 + ry * 0.1;
    return out;
  }

  if (connectorId === 'top_down') {
    out.sx = rx;
    out.sy = ry * 0.96 + worldZ * 0.88;
    out.scale = 1;
    out.depthKey = worldY + worldZ;
    return out;
  }

  if (connectorId === 'fake_3d_raycast' || connectorId === 'first_person' || connectorId === 'third_person') {
    const fov = connectorId === 'first_person' ? 320 : 280;
    const safeZ = Math.max(40, fov + worldZ);
    const scale = fov / safeZ;
    out.sx = viewportW * 0.5 + (rx - viewportW * 0.5) * scale;
    out.sy = viewportH * 0.5 + (ry - viewportH * 0.5) * scale;
    out.scale = scale;
    out.depthKey = -safeZ;
    return out;
  }

  if (connectorId === '2_5d_parallax' || connectorId === 'pseudo_3d_zstack') {
    const zFactor = 1 / Math.max(0.55, 1 + worldZ * 0.0022);
    out.sx = viewportW * 0.5 + (rx - viewportW * 0.5) * zFactor;
    out.sy = ry - worldZ * 0.22;
    out.scale = zFactor;
    out.depthKey = -worldZ;
    return out;
  }

  if (connectorId === '2d_side_v') {
    out.sx = rx;
    out.sy = ry * 1.04 - worldZ * 0.1;
    out.scale = 1;
    out.depthKey = worldY;
    return out;
  }

  // 2d_side_h orthographic default
  out.sx = rx;
  out.sy = ry;
  out.scale = 1;
  out.depthKey = worldZ;
  return out;
}

/**
 * Shared perspective character & sprite pose transform for all 10 camera angles.
 * Adapts proportion/foreshortening and ground shadow anchor while remaining purely geometric
 * so uploaded PNG/SVG/WebP images retain 100% lossless graphic quality.
 */
export function projectPoseForCameraPerspective(
  connectorId: PerspectiveConnectorId | undefined,
  facing: 1 | -1,
  pose: CharacterAnimState,
  timeSec: number,
  out: PerspectivePoseProjection = {
    connectorId: '2d_side_h',
    dimensionClass: '2d',
    scaleX: 1,
    scaleY: 1,
    tiltRad: 0,
    skewX: 0,
    offsetY: 0,
    shadowRadiusX: 0.76,
    shadowRadiusY: 0.14,
    crownCompression: 1,
    groundMarker: 'none',
  }
): PerspectivePoseProjection {
  const id = connectorId ?? '2d_side_h';
  const prof = DIMENSION_PROFILES[id];
  out.connectorId = id;
  out.dimensionClass = prof.dimensionClass;
  out.scaleX = 1;
  out.scaleY = 1;
  out.tiltRad = 0;
  out.skewX = 0;
  out.offsetY = 0;
  out.shadowRadiusX = 0.76;
  out.shadowRadiusY = 0.14;
  out.crownCompression = 1;
  out.groundMarker = 'none';

  switch (id) {
    case '2d_side_v':
      out.tiltRad = pose === 'jump' || pose === 'dash' ? facing * -0.1 : 0;
      out.offsetY = pose === 'idle' ? Math.sin(timeSec * 4.5) * 0.04 : 0;
      out.groundMarker = 'thruster';
      break;
    case '2_5d_parallax':
      out.scaleY = 0.96;
      out.skewX = facing * -0.05;
      out.shadowRadiusX = 0.88;
      out.shadowRadiusY = 0.2;
      break;
    case 'isometric':
      out.scaleX = 0.98;
      out.scaleY = 0.91;
      out.skewX = facing * 0.09;
      out.shadowRadiusX = 0.95;
      out.shadowRadiusY = 0.34;
      out.crownCompression = 0.9;
      out.groundMarker = 'diamond';
      break;
    case 'hexagonal':
      out.scaleX = 0.96;
      out.scaleY = 0.89;
      out.shadowRadiusX = 0.98;
      out.shadowRadiusY = 0.38;
      out.crownCompression = 0.88;
      out.groundMarker = 'hex';
      break;
    case 'top_down':
      out.scaleX = 1.05;
      out.scaleY = 0.82;
      out.shadowRadiusX = 0.92;
      out.shadowRadiusY = 0.48;
      out.crownCompression = 0.76;
      out.groundMarker = 'ring';
      break;
    case 'fake_3d_raycast':
    case 'first_person':
      out.scaleX = 1.08;
      out.scaleY = 1.08;
      out.offsetY = pose === 'attack' ? -0.04 : 0;
      out.shadowRadiusX = 0.82;
      out.shadowRadiusY = 0.18;
      out.groundMarker = 'ring';
      break;
    case 'pseudo_3d_zstack':
      out.scaleX = 1.02;
      out.scaleY = 0.96;
      out.skewX = facing * 0.06;
      out.shadowRadiusX = 0.9;
      out.shadowRadiusY = 0.24;
      break;
    case 'third_person':
      out.scaleX = 1.04;
      out.scaleY = 0.95;
      out.skewX = facing * -0.06;
      out.shadowRadiusX = 0.94;
      out.shadowRadiusY = 0.26;
      out.groundMarker = 'ring';
      break;
    default:
      break;
  }

  return out;
}
