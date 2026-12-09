/**
 * Shared Procedural Character Anatomy & Equipment Renderer (Mungil Engine V7).
 * Unifies 2D and 3D-Stack character expression across Landing preview, Editor, Video Cutscenes, and Gameplay.
 * Zero-GC compliant: uses only primitive scalar math and direct Canvas 2D path calls.
 */

import type {
  ArtStyleSpec,
  CharacterAnimState,
  CharacterAuraAccessory,
  CharacterBodyBuild,
  CharacterCloakStyle,
  CharacterEmblemPattern,
  CharacterEyeStyle,
  CharacterHeadgear,
  CharacterOffhandKind,
  CharacterShoulderStyle,
  CharacterWeaponVariant,
  GeneratedCharacterSpec,
  HairStyleId,
  ImageAnimKeyframeSpec,
  PerspectivePoseProjection,
  SkillStyleId,
} from './types.ts';

export interface CharacterRenderMetrics {
  torsoW: number;
  torsoH: number;
  limbW: number;
  headR: number;
  headY: number;
  statureY: number;
  bodyColor: string;
  secondaryColor: string;
  accentColor: string;
  cloakColor: string;
  hairColor: string;
  skinColor: string;
  metalColor: string;
  outlineColor: string;
  bodyBuild: CharacterBodyBuild;
  shoulderStyle: CharacterShoulderStyle;
  cloakStyle: CharacterCloakStyle;
  headgear: CharacterHeadgear;
  auraAccessory: CharacterAuraAccessory;
  eyeStyle: CharacterEyeStyle;
  weaponKind: GeneratedCharacterSpec['weaponKind'];
  weaponVariant: CharacterWeaponVariant;
  offhandKind: CharacterOffhandKind;
  emblemPattern: CharacterEmblemPattern;
  hairStyle: HairStyleId;
}

export function resolveCharacterMetrics(
  size: number,
  style: ArtStyleSpec,
  customChar: GeneratedCharacterSpec | undefined,
  hairOverride?: HairStyleId,
  skillOverride?: SkillStyleId
): CharacterRenderMetrics {
  const p = style.palette;
  const build: CharacterBodyBuild =
    customChar?.bodyBuild ??
    (customChar?.archetype === 'Knight'
      ? 'armored'
      : customChar?.archetype === 'Mage'
        ? 'tall_mystic'
        : customChar?.archetype === 'Ranger'
          ? 'slim'
          : 'heroic');

  let wMul = 1;
  let hMul = 1;
  let limbMul = 1;
  let headMul = customChar?.headScale ?? 1;
  let statureY = 0;

  if (build === 'slim') {
    wMul = 0.84;
    hMul = 1.06;
    limbMul = 0.82;
    statureY = -size * 0.03;
  } else if (build === 'armored') {
    wMul = 1.24;
    hMul = 1.04;
    limbMul = 1.22;
    headMul *= 0.94;
  } else if (build === 'chibi') {
    wMul = 0.96;
    hMul = 0.82;
    limbMul = 0.92;
    headMul *= 1.24;
    statureY = size * 0.08;
  } else if (build === 'tall_mystic') {
    wMul = 0.92;
    hMul = 1.16;
    limbMul = 0.88;
    statureY = -size * 0.06;
  }

  const defaultWeaponVariant: CharacterWeaponVariant =
    customChar?.weaponVariant ??
    (customChar?.weaponKind === 'staff'
      ? 'crystal_wand'
      : customChar?.weaponKind === 'bow'
        ? 'energy_bow'
        : customChar?.weaponKind === 'hammer'
          ? 'war_maul'
          : 'standard');

  const skill = skillOverride ?? customChar?.skillStyle;
  const inferredEye: CharacterEyeStyle =
    customChar?.eyeStyle ??
    (style.id === 'cyberpunk' ? 'visor_bar' : style.id === 'dark' ? 'hooded_glow' : 'anime_sparkle');

  return {
    torsoW: size * 0.68 * wMul,
    torsoH: size * 0.54 * hMul,
    limbW: size * 0.16 * limbMul,
    headR: size * 0.3 * headMul,
    headY: -size * (0.56 - (build === 'chibi' ? 0.08 : build === 'tall_mystic' ? 0.06 : 0)),
    statureY,
    bodyColor: customChar?.primaryColor ?? p[2],
    secondaryColor: customChar?.secondaryColor ?? p[8],
    accentColor: customChar?.accentColor ?? p[6],
    cloakColor: customChar?.cloakColor ?? p[3],
    hairColor: customChar?.hairColor ?? customChar?.cloakColor ?? p[3],
    skinColor: customChar?.skinColor ?? p[4],
    metalColor: customChar?.metalColor ?? p[9],
    outlineColor: p[8],
    bodyBuild: build,
    shoulderStyle:
      customChar?.shoulderStyle ??
      (build === 'armored' ? 'layered_plates' : build === 'tall_mystic' ? 'mage_mantle' : 'none'),
    cloakStyle: customChar?.cloakStyle ?? 'flowing_cape',
    headgear: customChar?.headgear ?? 'none',
    auraAccessory:
      customChar?.auraAccessory ??
      (skill === 'arcane_orb' ? 'floating_orb' : skill === 'sonic_wave' ? 'orbiting_runes' : 'none'),
    eyeStyle: inferredEye,
    weaponKind: customChar?.weaponKind ?? 'blade',
    weaponVariant: defaultWeaponVariant,
    offhandKind: customChar?.offhandKind ?? 'none',
    emblemPattern: customChar?.emblemPattern ?? 'chevron',
    hairStyle: hairOverride ?? customChar?.hairStyle ?? 'spiky',
  };
}

/**
 * Draws the back cloak / scarf / wing layer in local character coordinates (facing normalized to +1).
 */
export function drawBackCloakLayer(
  ctx: CanvasRenderingContext2D,
  size: number,
  time: number,
  m: CharacterRenderMetrics,
  springX = 0,
  springY = 0
): void {
  if (m.cloakStyle === 'none') return;

  const wave = Math.sin(time * 8) * 3;
  ctx.fillStyle = m.cloakColor;

  if (m.cloakStyle === 'wing_pack') {
    // Upper + lower luminous wing fins
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.25, -size * 0.08);
    ctx.lineTo(-size * 0.88 + springX * 0.4, -size * 0.36 + wave);
    ctx.lineTo(-size * 0.56 + springX * 0.3, size * 0.04);
    ctx.lineTo(-size * 0.78 + springX * 0.35, size * 0.24 - wave * 0.6);
    ctx.lineTo(-m.torsoW * 0.2, size * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = m.accentColor;
    ctx.globalAlpha *= 0.82;
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.28, -size * 0.04);
    ctx.lineTo(-size * 0.74 + springX * 0.35, -size * 0.24 + wave);
    ctx.lineTo(-size * 0.48, size * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = Math.min(1, ctx.globalAlpha / 0.82);
  } else if (m.cloakStyle === 'scarf_tails') {
    const s1 = Math.sin(time * 10) * size * 0.07;
    const s2 = Math.cos(time * 9) * size * 0.06;
    // Neck wrap + two dynamic scarf tails
    ctx.fillRect(-m.torsoW * 0.42, -size * 0.2, m.torsoW * 0.84, size * 0.14);
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.3, -size * 0.14);
    ctx.lineTo(-size * 0.78 + springX, -size * 0.02 + s1);
    ctx.lineTo(-size * 0.66 + springX * 0.6, size * 0.14 + s1);
    ctx.lineTo(-m.torsoW * 0.24, -size * 0.04);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.28, -size * 0.1);
    ctx.lineTo(-size * 0.68 + springX, size * 0.2 + s2);
    ctx.lineTo(-size * 0.52 + springX * 0.6, size * 0.3 + s2);
    ctx.lineTo(-m.torsoW * 0.22, 0);
    ctx.closePath();
    ctx.fill();
  } else if (m.cloakStyle === 'split_coat') {
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.36, size * 0.04);
    ctx.lineTo(-size * 0.56 + springX * 0.6, size * 0.46 + wave * 0.5);
    ctx.lineTo(-m.torsoW * 0.12, size * 0.44);
    ctx.lineTo(m.torsoW * 0.12, size * 0.46 + springY * 0.3);
    ctx.lineTo(-m.torsoW * 0.02, size * 0.12);
    ctx.closePath();
    ctx.fill();
  } else {
    // Classic sweeping flowing cape with inner fold shadow
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.32, -size * 0.12);
    ctx.lineTo(-size * 0.64 + springX - wave, size * 0.38 + springY);
    ctx.lineTo(-m.torsoW * 0.18 + springX * 0.35, size * 0.42 + springY * 0.35);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = m.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-m.torsoW * 0.32, -size * 0.04);
    ctx.lineTo(-size * 0.5 + springX * 0.7 - wave * 0.6, size * 0.32 + springY * 0.7);
    ctx.lineTo(-m.torsoW * 0.22, size * 0.34 + springY * 0.3);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawShoulderArmorLayer(
  ctx: CanvasRenderingContext2D,
  size: number,
  m: CharacterRenderMetrics
): void {
  if (m.shoulderStyle === 'none') return;
  const topY = -size * 0.13 + m.statureY;
  const hw = m.torsoW * 0.5;

  if (m.shoulderStyle === 'pauldron_spikes') {
    ctx.fillStyle = m.metalColor;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(side * (hw - size * 0.08), topY + size * 0.14);
      ctx.lineTo(side * (hw + size * 0.18), topY - size * 0.14);
      ctx.lineTo(side * (hw + size * 0.04), topY + size * 0.18);
      ctx.closePath();
      ctx.fill();
    }
  } else if (m.shoulderStyle === 'layered_plates') {
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = m.secondaryColor;
      ctx.beginPath();
      ctx.roundRect(side === -1 ? -hw - size * 0.12 : hw - size * 0.08, topY - size * 0.02, size * 0.2, size * 0.18, size * 0.06);
      ctx.fill();
      ctx.fillStyle = m.accentColor;
      ctx.fillRect(side === -1 ? -hw - size * 0.1 : hw - size * 0.06, topY + size * 0.03, size * 0.16, size * 0.04);
    }
  } else if (m.shoulderStyle === 'mage_mantle') {
    ctx.fillStyle = m.cloakColor;
    ctx.beginPath();
    ctx.moveTo(-hw - size * 0.14, topY + size * 0.16);
    ctx.lineTo(-hw * 0.35, topY - size * 0.06);
    ctx.lineTo(hw * 0.35, topY - size * 0.06);
    ctx.lineTo(hw + size * 0.14, topY + size * 0.16);
    ctx.lineTo(0, topY + size * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.arc(0, topY + size * 0.11, size * 0.055, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.shoulderStyle === 'cyber_fins') {
    ctx.fillStyle = m.accentColor;
    for (const side of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(side * hw, topY + size * 0.08);
      ctx.lineTo(side * (hw + size * 0.2), topY - size * 0.12);
      ctx.lineTo(side * (hw + size * 0.14), topY + size * 0.14);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function drawChestEmblem(
  ctx: CanvasRenderingContext2D,
  size: number,
  m: CharacterRenderMetrics
): void {
  const cy = size * 0.12 + m.statureY;
  ctx.fillStyle = m.accentColor;
  ctx.strokeStyle = m.metalColor;
  ctx.lineWidth = 1.2;

  if (m.emblemPattern === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(0, cy - size * 0.1);
    ctx.lineTo(size * 0.09, cy);
    ctx.lineTo(0, cy + size * 0.1);
    ctx.lineTo(-size * 0.09, cy);
    ctx.closePath();
    ctx.fill();
  } else if (m.emblemPattern === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? size * 0.11 : size * 0.045;
      const px = Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (m.emblemPattern === 'cross') {
    ctx.fillRect(-size * 0.03, cy - size * 0.1, size * 0.06, size * 0.2);
    ctx.fillRect(-size * 0.09, cy - size * 0.03, size * 0.18, size * 0.06);
  } else if (m.emblemPattern === 'crescent') {
    ctx.beginPath();
    ctx.arc(0, cy, size * 0.09, 0.4, Math.PI * 1.85);
    ctx.arc(size * 0.035, cy - size * 0.02, size * 0.065, Math.PI * 1.8, 0.4, true);
    ctx.closePath();
    ctx.fill();
  } else {
    // Chevron V
    ctx.beginPath();
    ctx.moveTo(-size * 0.11, cy - size * 0.06);
    ctx.lineTo(0, cy + size * 0.08);
    ctx.lineTo(size * 0.11, cy - size * 0.06);
    ctx.lineTo(0, cy);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawOffhandGeometry(
  ctx: CanvasRenderingContext2D,
  size: number,
  time: number,
  m: CharacterRenderMetrics
): void {
  if (m.offhandKind === 'none') return;
  const ox = -m.torsoW * 0.56;
  const oy = size * 0.1 + m.statureY;

  if (m.offhandKind === 'buckler') {
    ctx.fillStyle = m.secondaryColor;
    ctx.beginPath();
    ctx.arc(ox, oy, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = m.metalColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.arc(ox, oy, size * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.offhandKind === 'arcane_tome') {
    const hover = Math.sin(time * 5) * size * 0.04;
    ctx.fillStyle = m.cloakColor;
    ctx.fillRect(ox - size * 0.11, oy - size * 0.14 + hover, size * 0.22, size * 0.26);
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(ox - size * 0.07, oy - size * 0.09 + hover, size * 0.14, size * 0.16);
  } else if (m.offhandKind === 'quiver') {
    ctx.fillStyle = m.secondaryColor;
    ctx.save();
    ctx.translate(-m.torsoW * 0.35, -size * 0.05 + m.statureY);
    ctx.rotate(-0.38);
    ctx.fillRect(-size * 0.06, -size * 0.24, size * 0.12, size * 0.38);
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(-size * 0.05, -size * 0.32, size * 0.04, size * 0.09);
    ctx.fillRect(size * 0.01, -size * 0.34, size * 0.04, size * 0.1);
    ctx.restore();
  } else if (m.offhandKind === 'kunai') {
    ctx.fillStyle = m.metalColor;
    ctx.beginPath();
    ctx.moveTo(ox - size * 0.16, oy + size * 0.14);
    ctx.lineTo(ox - size * 0.02, oy - size * 0.08);
    ctx.lineTo(ox + size * 0.04, oy + size * 0.04);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawWeaponGeometry(
  ctx: CanvasRenderingContext2D,
  size: number,
  pose: CharacterAnimState,
  comboStep: number | undefined,
  time: number,
  m: CharacterRenderMetrics
): void {
  const swingAngle =
    pose === 'attack'
      ? comboStep === 2
        ? -1.15
        : 1.2
      : pose === 'dash'
        ? -0.82
        : pose === 'jump'
          ? -0.52
          : -0.22;

  ctx.save();
  ctx.translate(m.torsoW * 0.54, size * 0.04 + m.statureY);
  ctx.rotate(swingAngle);

  const v = m.weaponVariant;
  if (v === 'crystal_wand' || m.weaponKind === 'staff') {
    // Arcane Staff + Glowing Crystal Orb Top
    ctx.fillStyle = m.secondaryColor;
    ctx.fillRect(-size * 0.045, -size * 0.62, size * 0.09, size * 0.8);
    ctx.fillStyle = m.metalColor;
    ctx.fillRect(-size * 0.09, -size * 0.64, size * 0.18, size * 0.08);
    const pulse = 1 + Math.sin(time * 7) * 0.14;
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.arc(0, -size * 0.76, size * 0.14 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-size * 0.03, -size * 0.79, size * 0.045, 0, Math.PI * 2);
    ctx.fill();
  } else if (v === 'energy_bow' || m.weaponKind === 'bow') {
    // Twin-limb Curved Bow + Bowstring + Arrow
    ctx.strokeStyle = m.accentColor;
    ctx.lineWidth = Math.max(2, size * 0.08);
    ctx.beginPath();
    ctx.arc(-size * 0.16, -size * 0.15, size * 0.42, -1.15, 1.15);
    ctx.stroke();

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-size * 0.01, -size * 0.54);
    ctx.lineTo(-size * 0.01, size * 0.24);
    ctx.stroke();

    ctx.fillStyle = m.metalColor;
    ctx.fillRect(-size * 0.05, -size * 0.17, size * 0.44, size * 0.05);
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.46, -size * 0.145);
    ctx.lineTo(size * 0.34, -size * 0.23);
    ctx.lineTo(size * 0.34, -size * 0.06);
    ctx.closePath();
    ctx.fill();
  } else if (v === 'war_maul' || m.weaponKind === 'hammer') {
    // Long Haft + Heavy Two-Sided Warhammer Head
    ctx.fillStyle = m.secondaryColor;
    ctx.fillRect(-size * 0.045, -size * 0.62, size * 0.09, size * 0.8);
    ctx.fillStyle = m.metalColor;
    ctx.beginPath();
    ctx.roundRect(-size * 0.24, -size * 0.78, size * 0.48, size * 0.24, size * 0.05);
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(-size * 0.2, -size * 0.71, size * 0.4, size * 0.08);
  } else if (v === 'halberd') {
    // Tall Polearm + Axe Crescent + Spear Tip
    ctx.fillStyle = m.secondaryColor;
    ctx.fillRect(-size * 0.035, -size * 0.76, size * 0.07, size * 0.96);
    ctx.fillStyle = m.metalColor;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.94);
    ctx.lineTo(size * 0.08, -size * 0.74);
    ctx.lineTo(-size * 0.08, -size * 0.74);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.03, -size * 0.72);
    ctx.lineTo(size * 0.25, -size * 0.6);
    ctx.lineTo(size * 0.2, -size * 0.44);
    ctx.lineTo(size * 0.03, -size * 0.52);
    ctx.closePath();
    ctx.fill();
  } else if (v === 'dual_daggers') {
    ctx.fillStyle = m.cloakColor;
    ctx.fillRect(-size * 0.04, -size * 0.05, size * 0.08, size * 0.18);
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.44);
    ctx.lineTo(size * 0.08, -size * 0.05);
    ctx.lineTo(-size * 0.06, -size * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = m.metalColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.16, -size * 0.34);
    ctx.lineTo(size * 0.22, size * 0.02);
    ctx.lineTo(size * 0.1, size * 0.02);
    ctx.closePath();
    ctx.fill();
  } else if (v === 'katana') {
    // Sleek Curved Katana
    ctx.fillStyle = m.secondaryColor;
    ctx.fillRect(-size * 0.04, -size * 0.04, size * 0.08, size * 0.2);
    ctx.fillStyle = m.metalColor;
    ctx.fillRect(-size * 0.1, -size * 0.06, size * 0.2, size * 0.04);
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.moveTo(-size * 0.035, -size * 0.06);
    ctx.quadraticCurveTo(size * 0.09, -size * 0.42, size * 0.02, -size * 0.74);
    ctx.lineTo(size * 0.08, -size * 0.7);
    ctx.quadraticCurveTo(size * 0.14, -size * 0.4, size * 0.035, -size * 0.06);
    ctx.closePath();
    ctx.fill();
  } else if (v === 'greatblade') {
    // Broad Greatblade
    ctx.fillStyle = m.cloakColor;
    ctx.fillRect(-size * 0.06, -size * 0.06, size * 0.12, size * 0.24);
    ctx.fillStyle = m.metalColor;
    ctx.fillRect(-size * 0.16, -size * 0.1, size * 0.32, size * 0.07);
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(-size * 0.1, -size * 0.76, size * 0.2, size * 0.66);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-size * 0.03, -size * 0.7, size * 0.06, size * 0.52);
  } else {
    // Standard Light Blade
    ctx.fillStyle = m.cloakColor;
    ctx.fillRect(-size * 0.05, -size * 0.08, size * 0.1, size * 0.26);
    ctx.fillStyle = m.metalColor;
    ctx.fillRect(-size * 0.11, -size * 0.1, size * 0.22, size * 0.05);
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(-size * 0.065, -size * 0.66, size * 0.13, size * 0.56);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-size * 0.025, -size * 0.63, size * 0.045, size * 0.46);
  }

  if (pose === 'attack') {
    ctx.strokeStyle = m.accentColor;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.74;
    ctx.beginPath();
    ctx.arc(0, -size * 0.22, size * 0.72, -1.2, 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHeadgearLayer(
  ctx: CanvasRenderingContext2D,
  size: number,
  m: CharacterRenderMetrics,
  headCenterX = 0
): void {
  const hy = m.headY;
  const r = m.headR;

  if (m.headgear === 'mage_hat') {
    ctx.fillStyle = m.cloakColor;
    ctx.beginPath();
    ctx.ellipse(headCenterX, hy - r * 0.55, r * 1.55, r * 0.32, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(headCenterX - r * 0.95, hy - r * 0.62);
    ctx.lineTo(headCenterX - r * 0.22, hy - r * 2.15);
    ctx.lineTo(headCenterX + r * 0.9, hy - r * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(headCenterX - r * 0.8, hy - r * 0.76, r * 1.6, r * 0.16);
  } else if (m.headgear === 'knight_visor') {
    ctx.fillStyle = m.metalColor;
    ctx.beginPath();
    ctx.arc(headCenterX, hy - r * 0.1, r * 1.08, Math.PI * 0.88, Math.PI * 2.12);
    ctx.fill();
    ctx.fillRect(headCenterX - r * 0.15, hy - r * 0.95, r * 0.95, r * 0.32);
    ctx.fillStyle = m.accentColor;
    // Helmet plume
    ctx.beginPath();
    ctx.moveTo(headCenterX - r * 0.2, hy - r * 1.05);
    ctx.lineTo(headCenterX - r * 0.9, hy - r * 1.65);
    ctx.lineTo(headCenterX + r * 0.3, hy - r * 1.35);
    ctx.closePath();
    ctx.fill();
  } else if (m.headgear === 'kitsune_ears') {
    for (const sx of [-0.58, 0.45]) {
      ctx.fillStyle = m.hairColor;
      ctx.beginPath();
      ctx.moveTo(headCenterX + r * (sx - 0.32), hy - r * 0.68);
      ctx.lineTo(headCenterX + r * sx, hy - r * 1.58);
      ctx.lineTo(headCenterX + r * (sx + 0.36), hy - r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = m.accentColor;
      ctx.beginPath();
      ctx.moveTo(headCenterX + r * (sx - 0.14), hy - r * 0.74);
      ctx.lineTo(headCenterX + r * sx, hy - r * 1.32);
      ctx.lineTo(headCenterX + r * (sx + 0.16), hy - r * 0.76);
      ctx.closePath();
      ctx.fill();
    }
  } else if (m.headgear === 'cyber_horns') {
    ctx.fillStyle = m.accentColor;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(headCenterX + dir * r * 0.45, hy - r * 0.72);
      ctx.lineTo(headCenterX + dir * r * 1.15, hy - r * 1.56);
      ctx.lineTo(headCenterX + dir * r * 0.72, hy - r * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  } else if (m.headgear === 'royal_crown') {
    ctx.fillStyle = m.metalColor;
    ctx.beginPath();
    ctx.moveTo(headCenterX - r * 0.78, hy - r * 0.72);
    ctx.lineTo(headCenterX - r * 0.75, hy - r * 1.38);
    ctx.lineTo(headCenterX - r * 0.25, hy - r * 1.0);
    ctx.lineTo(headCenterX, hy - r * 1.52);
    ctx.lineTo(headCenterX + r * 0.25, hy - r * 1.0);
    ctx.lineTo(headCenterX + r * 0.75, hy - r * 1.38);
    ctx.lineTo(headCenterX + r * 0.78, hy - r * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.arc(headCenterX, hy - r * 0.94, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.headgear === 'ninja_mask') {
    ctx.fillStyle = m.secondaryColor;
    ctx.beginPath();
    ctx.arc(headCenterX, hy + r * 0.08, r * 1.02, 0.05, Math.PI - 0.05);
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(headCenterX - r * 0.92, hy - r * 0.58, r * 1.84, r * 0.18);
  }
  void size;
}

export function drawEyesLayer(
  ctx: CanvasRenderingContext2D,
  m: CharacterRenderMetrics,
  eyeX: number
): void {
  const hy = m.headY;
  const r = m.headR;

  if (m.eyeStyle === 'visor_bar') {
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(eyeX - r * 0.3, hy - r * 0.18, r * 0.88, r * 0.3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(eyeX - r * 0.1, hy - r * 0.12, r * 0.32, r * 0.09);
  } else if (m.eyeStyle === 'hooded_glow') {
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.ellipse(eyeX + r * 0.14, hy - r * 0.02, r * 0.18, r * 0.1, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.eyeStyle === 'knight_slit') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(eyeX - r * 0.18, hy - r * 0.12, r * 0.68, r * 0.2);
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(eyeX + r * 0.04, hy - r * 0.07, r * 0.32, r * 0.09);
  } else if (m.eyeStyle === 'determined') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(eyeX - r * 0.05, hy - r * 0.22);
    ctx.lineTo(eyeX + r * 0.3, hy - r * 0.08);
    ctx.lineTo(eyeX + r * 0.26, hy + r * 0.2);
    ctx.lineTo(eyeX - r * 0.05, hy + r * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = m.accentColor;
    ctx.fillRect(eyeX + r * 0.06, hy - r * 0.08, r * 0.12, r * 0.14);
  } else {
    // Anime sparkle
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(eyeX - r * 0.02, hy - r * 0.14, r * 0.28, r * 0.34);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(eyeX + r * 0.04, hy - r * 0.1, r * 0.12, r * 0.14);
  }
}

export function drawAuraAccessoryLayer(
  ctx: CanvasRenderingContext2D,
  size: number,
  time: number,
  m: CharacterRenderMetrics
): void {
  if (m.auraAccessory === 'none') return;

  if (m.auraAccessory === 'light_halo') {
    ctx.strokeStyle = m.accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, m.headY - m.headR * 1.48 + Math.sin(time * 3) * 1.5, m.headR * 0.92, m.headR * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (m.auraAccessory === 'floating_orb') {
    const ox = -m.torsoW * 0.72 + Math.cos(time * 2.5) * size * 0.08;
    const oy = m.headY + Math.sin(time * 3.8) * size * 0.1;
    ctx.fillStyle = m.accentColor;
    ctx.beginPath();
    ctx.arc(ox, oy, size * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ox - size * 0.03, oy - size * 0.03, size * 0.045, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.auraAccessory === 'orbiting_runes') {
    ctx.fillStyle = m.accentColor;
    for (let i = 0; i < 3; i++) {
      const ang = time * 2.6 + (i * Math.PI * 2) / 3;
      const rx = Math.cos(ang) * size * 0.65;
      const ry = -size * 0.15 + Math.sin(ang) * size * 0.24;
      ctx.fillRect(rx - size * 0.045, ry - size * 0.045, size * 0.09, size * 0.09);
    }
  } else if (m.auraAccessory === 'ember_sparks') {
    ctx.fillStyle = m.accentColor;
    for (let i = 0; i < 4; i++) {
      const phase = ((time * 1.6 + i * 0.25) % 1);
      const sx = Math.sin(i * 2.1 + time * 3) * size * 0.45;
      const sy = size * 0.35 - phase * size * 1.15;
      ctx.globalAlpha = 1 - phase;
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }
}

const UPLOADED_CHAR_IMG_CACHE = new Map<string, HTMLImageElement>();
const MAX_UPLOADED_IMG_CACHE = 8;

export function getOrLoadUploadedImage(dataUrl: string): HTMLImageElement | null {
  if (typeof Image === 'undefined' || !dataUrl.startsWith('data:image/')) return null;
  const cached = UPLOADED_CHAR_IMG_CACHE.get(dataUrl);
  if (cached) {
    // Refresh LRU order
    UPLOADED_CHAR_IMG_CACHE.delete(dataUrl);
    UPLOADED_CHAR_IMG_CACHE.set(dataUrl, cached);
    return cached;
  }
  if (UPLOADED_CHAR_IMG_CACHE.size >= MAX_UPLOADED_IMG_CACHE) {
    const oldestKey = UPLOADED_CHAR_IMG_CACHE.keys().next().value;
    if (oldestKey) UPLOADED_CHAR_IMG_CACHE.delete(oldestKey);
  }
  const img = new Image();
  img.src = dataUrl;
  UPLOADED_CHAR_IMG_CACHE.set(dataUrl, img);
  return img;
}

/**
 * Draws lightweight camera-perspective ground anchor marker (diamond/hex/ring/thruster)
 * shared across 2D & 3D-Stack character renderers.
 */
export function drawPerspectiveGroundMarker(
  ctx: CanvasRenderingContext2D,
  footY: number,
  rx: number,
  ry: number,
  marker: PerspectivePoseProjection['groundMarker'],
  accentColor: string
): void {
  if (marker === 'none') return;
  ctx.save();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.4;
  ctx.globalAlpha = 0.52;
  if (marker === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(0, footY - ry * 1.15);
    ctx.lineTo(rx * 1.15, footY);
    ctx.lineTo(0, footY + ry * 1.15);
    ctx.lineTo(-rx * 1.15, footY);
    ctx.closePath();
    ctx.stroke();
  } else if (marker === 'hex') {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const px = Math.cos(a) * rx * 1.15;
      const py = footY + Math.sin(a) * ry * 1.2;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (marker === 'thruster') {
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.45, footY);
    ctx.lineTo(0, footY + ry * 2.1);
    ctx.lineTo(rx * 0.45, footY);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, footY, rx * 1.1, ry * 1.1, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders uploaded character avatar onto hero slot:
 * - Lossless exact aspect-preserved graphic when `preserveOriginalGraphics && originalImageDataUrl` is present
 * - Supports sprite-sheet frame cropping when `imageMovementRig.sheetLayout !== 'single_rig'`
 * - Quantized 12x12 bitmap fallback when stylized pixel mode or still decoding
 */
export function drawUploadedPixelCrest(
  ctx: CanvasRenderingContext2D,
  size: number,
  customChar: GeneratedCharacterSpec,
  m: CharacterRenderMetrics,
  activeRigFrame?: ImageAnimKeyframeSpec
): void {
  if (!customChar.customUploadAvatar) {
    return;
  }

  if (customChar.preserveOriginalGraphics && customChar.originalImageDataUrl) {
    const img = getOrLoadUploadedImage(customChar.originalImageDataUrl);
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const natW = img.naturalWidth;
      const natH = img.naturalHeight;
      const rig = customChar.imageMovementRig;
      const hasMultiFrames =
        rig && rig.sheetLayout !== 'single_rig' && rig.cols * rig.rows > 1;

      const prevSmooth = ctx.imageSmoothingEnabled;
      const footY = size * 0.56;
      const targetH = size * 1.48;

      if (hasMultiFrames && rig) {
        const cols = Math.max(1, rig.cols);
        const rows = Math.max(1, rig.rows);
        const fIdx = Math.max(0, (activeRigFrame?.sheetFrameIndex ?? 0) % (cols * rows));
        const col = fIdx % cols;
        const row = Math.floor(fIdx / cols);
        const srcCellW = natW / cols;
        const srcCellH = natH / rows;
        const aspect = Math.max(0.35, Math.min(2.4, srcCellW / Math.max(1, srcCellH)));
        const targetW = targetH * aspect;
        ctx.imageSmoothingEnabled = !(customChar.artStyleId === 'pixel' && srcCellW <= 64 && srcCellH <= 64);
        ctx.drawImage(
          img,
          col * srcCellW,
          row * srcCellH,
          srcCellW,
          srcCellH,
          -targetW * 0.5,
          footY - targetH,
          targetW,
          targetH
        );
      } else {
        const rawW = customChar.originalWidth || natW || 128;
        const rawH = customChar.originalHeight || natH || 128;
        const aspect = Math.max(0.35, Math.min(2.4, rawW / Math.max(1, rawH)));
        const targetW = targetH * aspect;
        ctx.imageSmoothingEnabled = !(customChar.artStyleId === 'pixel' && rawW <= 64 && rawH <= 64);
        ctx.drawImage(img, -targetW * 0.5, footY - targetH, targetW, targetH);
      }

      ctx.imageSmoothingEnabled = prevSmooth;
      return;
    }
  }

  if (!Array.isArray(customChar.spriteGrid) || customChar.spriteGrid.length === 0) {
    return;
  }
  const rows = customChar.spriteGrid.length;
  const cols = customChar.spriteGrid[0]?.length ?? rows;
  const totalSize = size * 0.92;
  const cell = totalSize / Math.max(1, rows);
  const ox = -totalSize * 0.5;
  const oy = m.headY - m.headR * 0.85;
  const pal = [m.bodyColor, m.secondaryColor, m.accentColor, m.cloakColor];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = customChar.spriteGrid[r]?.[c] ?? 0;
      if (v <= 0) continue;
      ctx.fillStyle = pal[(v - 1) % pal.length];
      ctx.fillRect(ox + c * cell, oy + r * cell, cell + 0.4, cell + 0.4);
    }
  }
}
