/**
 * Deterministic Procedural Generator Suite (Mungil Engine V7).
 * Uses zero-dependency xorshift32 PRNG for reproducible low-RAM generation:
 * 1. Character 2D/3D Generator
 * 2. Music Tracker Generator (3 scales, 16-step lead/bass/percussion)
 * 3. SFX Synthesizer Generator
 * 4. Video / Animation State & Cutscene Sequencer Generator
 * 5. Terrain 2D/3D Heightmap & Platform Generator
 * 6. Other Assets (Items, Props, Pickups) Generator
 */

import { getStyleSpec } from './artStyles';
import { parseGamePromptIntentV2 } from './binaryFoundation';
import { GENRE_TEMPLATES } from './catalogs';
import { CURATED_GITHUB_PLUGINS } from './githubConnectors';
import {
  analyzeRgbaToStyledAsset,
  extrudeImageAnalysisToMesh3D,
  imageAnalysisToCharacterSpec,
  imageAnalysisToSpriteSpec,
} from './imageToAsset';
import {
  generateProceduralLevelZeroGc,
  generateProceduralTerrainZeroGc,
  generateProceduralUiLayoutZeroGc,
  measurePipelineBudget,
  uiLayoutToTouchConfig,
} from './proceduralPipeline';
import { SPACE3D_CONSTANTS } from './qolbuSpace3d';
import { DEFAULT_PROMPT_TRAITS, getBehaviorConfig, getMovementConfig, getSkillConfig } from './traitOptions';
import type {
  AiPlayMode,
  ArtStyleId,
  ArtStyleSpec,
  AtelierBonePose,
  Camera3DPresetId,
  CharacterAnimState,
  CharacterAuraAccessory,
  CharacterBodyBuild,
  CharacterCloakStyle,
  CharacterEmblemPattern,
  CharacterEyeStyle,
  CharacterHarmonyScheme,
  CharacterHeadgear,
  CharacterOffhandKind,
  CharacterShoulderStyle,
  CharacterWeaponVariant,
  CutsceneKeyframe,
  EnhancedCutsceneConfig,
  GeneratedCharacterSpec,
  GeneratedCutsceneSpec,
  GeneratedDubbingSpec,
  GeneratedGameBlueprintSpec,
  GeneratedGameplayBundleSpec,
  GeneratedImageSpriteSpec,
  GeneratedMesh3DSpec,
  GeneratedPropSpec,
  GeneratedSceneAssetSpec,
  GeneratedSfxSpec,
  GeneratedStateMachineSpec,
  GeneratedTargetConfigSpec,
  GeneratedTerrainSpec,
  GeneratedTrackSpec,
  GeneratedUiScreenAssetSpec,
  GeneratorModelId,
  HairStyleId,
  HybridRender5Mode,
  LanguageCode,
  Mesh3DRuntimeConversion,
  Mesh3DTriangle,
  PerspectiveConnectorId,
  PromptGenerationTraits,
  Vec3Tuple,
  WeatherKind,
} from './types';

export {
  analyzeRgbaToStyledAsset,
  extrudeImageAnalysisToMesh3D,
  generateProceduralLevelZeroGc,
  generateProceduralTerrainZeroGc,
  generateProceduralUiLayoutZeroGc,
  imageAnalysisToCharacterSpec,
  imageAnalysisToSpriteSpec,
  measurePipelineBudget,
  uiLayoutToTouchConfig,
};

function createPrng(seed: number): () => number {
  let s = (seed | 0) || 7070;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0xffffffff;
  };
}

function hashPrompt(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return (h >>> 0) || 7070;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hslToHex(hDeg: number, sPct: number, lPct: number): string {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  if (s === 0) {
    const v = clampByte(l * 255).toString(16).padStart(2, '0');
    return `#${v}${v}${v}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const r = clampByte(hue2rgb(h + 1 / 3) * 255);
  const g = clampByte(hue2rgb(h) * 255);
  const b = clampByte(hue2rgb(h - 1 / 3) * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

interface HarmonizedPalette {
  scheme: CharacterHarmonyScheme;
  p: string;
  s: string;
  a: string;
  c: string;
  hair: string;
  skin: string;
  metal: string;
}

/**
 * Resolve palette themes from complete words/phrases only.
 * This avoids substring collisions such as "es" inside "heroes" or "api" inside "rapid".
 */
export function getPromptPaletteTheme(prompt: string): 'fire' | 'ice' | 'forest' | 'void' | null {
  const text = prompt.toLocaleLowerCase();
  const has = (pattern: RegExp) => pattern.test(text);
  if (has(/(^|[^\\p{L}\\p{N}_])(?:fire|api|crimson)(?=$|[^\\p{L}\\p{N}_])/u)) return 'fire';
  if (has(/(^|[^\\p{L}\\p{N}_])(?:ice|es|frost)(?=$|[^\\p{L}\\p{N}_])/u)) return 'ice';
  if (has(/(^|[^\\p{L}\\p{N}_])(?:forest|hutan|emerald)(?=$|[^\\p{L}\\p{N}_])/u)) return 'forest';
  if (has(/(^|[^\\p{L}\\p{N}_])(?:void|shadow|obsidian)(?=$|[^\\p{L}\\p{N}_])/u)) return 'void';
  return null;
}

/**
 * Perceptual Color-Theory Harmony Generator:
 * Uses golden-angle dispersion (137.508 deg) + 5 harmonic relationships adapted to the active ArtStyleId.
 */
function deriveCharacterColorHarmony(
  seed: number,
  styleSpec: ArtStyleSpec | null,
  rnd: () => number,
  promptLower = ''
): HarmonizedPalette {
  const schemes: CharacterHarmonyScheme[] = ['complementary', 'split_comp', 'triadic', 'tetradic', 'analogous'];
  const scheme = schemes[Math.floor(rnd() * schemes.length)];

  // Golden-angle hue dispersion ensures consecutive clicks span the entire chromatic wheel
  let baseHue = ((seed * 137.507764) + rnd() * 54) % 360;
  const paletteTheme = getPromptPaletteTheme(promptLower);
  if (paletteTheme === 'fire') baseHue = (6 + rnd() * 26) % 360;
  else if (paletteTheme === 'ice') baseHue = 195 + rnd() * 32;
  else if (paletteTheme === 'forest') baseHue = 128 + rnd() * 36;
  else if (paletteTheme === 'void') baseHue = 264 + rnd() * 34;

  const styleId = styleSpec?.id;
  const satBoost = styleId === 'cyberpunk' ? 92 : styleId === 'watercolor' || styleId === 'clay' ? 68 : 80;
  const primaryLight = styleId === 'dark' ? 40 : styleId === 'watercolor' || styleId === 'clay' ? 58 : 49;

  const off1 =
    scheme === 'complementary'
      ? 180
      : scheme === 'split_comp'
        ? 150
        : scheme === 'triadic'
          ? 120
          : scheme === 'tetradic'
            ? 90
            : 32;
  const off2 =
    scheme === 'complementary'
      ? 200
      : scheme === 'split_comp'
        ? 210
        : scheme === 'triadic'
          ? 240
          : scheme === 'tetradic'
            ? 180
            : -32;

  const skinTones = ['#fde68a', '#fed7aa', '#fbcfe8', '#f5d0a9', '#c68642', '#e0f2fe'];
  const metalTones = ['#f8fafc', '#fde047', '#cbd5e1', '#fbbf24', '#67e8f9', '#f472b6'];

  return {
    scheme,
    p: hslToHex(baseHue, satBoost, primaryLight),
    s: hslToHex(baseHue + 16, Math.max(24, satBoost - 38), styleId === 'dark' ? 16 : 22),
    a: hslToHex(baseHue + off1, Math.min(98, satBoost + 10), 60),
    c: hslToHex(baseHue + off2, Math.max(45, satBoost - 10), styleId === 'dark' ? 36 : 46),
    hair: hslToHex(baseHue + off2 + 48, Math.min(95, satBoost), 36 + rnd() * 28),
    skin: skinTones[Math.floor(rnd() * skinTones.length)],
    metal: metalTones[Math.floor(rnd() * metalTones.length)],
  };
}

const ARCHETYPE_WEAPON_MAP: Record<GeneratedCharacterSpec['archetype'], CharacterWeaponVariant[]> = {
  Guardian: ['standard', 'katana', 'greatblade', 'halberd'],
  Knight: ['greatblade', 'war_maul', 'halberd', 'standard'],
  Mage: ['crystal_wand', 'standard', 'halberd'],
  Ranger: ['energy_bow', 'dual_daggers', 'katana'],
};

export function generateCharacter(
  seed: number,
  dimension: '2D' | '3D-Stack' = '3D-Stack',
  archetypeOverride?: GeneratedCharacterSpec['archetype'],
  traits?: Partial<PromptGenerationTraits>,
  promptHint = ''
): GeneratedCharacterSpec {
  const traitHash = traits
    ? hashPrompt(
        `${traits.modelId ?? ''}:${traits.artStyleId ?? ''}:${traits.hairStyle ?? ''}:${traits.movementStyle ?? ''}:${traits.skillStyle ?? ''}:${traits.behaviorStyle ?? ''}`
      )
    : 0;
  const promptHash = promptHint ? hashPrompt(promptHint) : 0;
  const effectiveSeed = (seed ^ traitHash ^ promptHash) >>> 0;
  const rnd = createPrng(effectiveSeed);

  const archetypes: GeneratedCharacterSpec['archetype'][] = ['Guardian', 'Ranger', 'Mage', 'Knight'];
  const hairPool: HairStyleId[] = ['spiky', 'ponytail', 'bob', 'twin_tails', 'hooded_crown', 'afro_halo', 'long_flowing'];
  const buildPool: CharacterBodyBuild[] = ['slim', 'heroic', 'armored', 'chibi', 'tall_mystic'];
  const shoulderPool: CharacterShoulderStyle[] = ['none', 'pauldron_spikes', 'layered_plates', 'mage_mantle', 'cyber_fins'];
  const cloakPool: CharacterCloakStyle[] = ['flowing_cape', 'scarf_tails', 'split_coat', 'wing_pack', 'none'];
  const headgearPool: CharacterHeadgear[] = ['none', 'knight_visor', 'mage_hat', 'kitsune_ears', 'cyber_horns', 'royal_crown', 'ninja_mask'];
  const auraPool: CharacterAuraAccessory[] = ['none', 'floating_orb', 'orbiting_runes', 'light_halo', 'ember_sparks'];
  const eyePool: CharacterEyeStyle[] = ['anime_sparkle', 'visor_bar', 'hooded_glow', 'knight_slit', 'determined'];
  const offhandPool: CharacterOffhandKind[] = ['none', 'buckler', 'arcane_tome', 'quiver', 'kunai'];
  const emblemPool: CharacterEmblemPattern[] = ['chevron', 'star', 'diamond', 'cross', 'crescent'];

  const lower = promptHint.toLowerCase();
  const promptArch: GeneratedCharacterSpec['archetype'] | undefined =
    lower.includes('mage') || lower.includes('sihir') || lower.includes('wizard')
      ? 'Mage'
      : lower.includes('knight') || lower.includes('ksatria') || lower.includes('paladin')
        ? 'Knight'
        : lower.includes('ranger') || lower.includes('archer') || lower.includes('ninja') || lower.includes('scout')
          ? 'Ranger'
          : undefined;

  const archIdx = Math.floor(rnd() * archetypes.length);
  const derivedArchetype: GeneratedCharacterSpec['archetype'] = archetypeOverride ?? promptArch ?? archetypes[archIdx];

  const weaponOptions = ARCHETYPE_WEAPON_MAP[derivedArchetype];
  let weaponVariant = weaponOptions[Math.floor(rnd() * weaponOptions.length)];
  if (!archetypeOverride && traits?.skillStyle) {
    if (traits.skillStyle === 'arcane_orb') weaponVariant = rnd() > 0.3 ? 'crystal_wand' : weaponVariant;
    else if (traits.skillStyle === 'rapid_kunai') weaponVariant = rnd() > 0.3 ? (rnd() > 0.5 ? 'dual_daggers' : 'energy_bow') : weaponVariant;
    else if (traits.skillStyle === 'meteor_slam') weaponVariant = rnd() > 0.3 ? 'war_maul' : weaponVariant;
  }

  const weaponKind: GeneratedCharacterSpec['weaponKind'] =
    weaponVariant === 'crystal_wand'
      ? 'staff'
      : weaponVariant === 'energy_bow'
        ? 'bow'
        : weaponVariant === 'war_maul'
          ? 'hammer'
          : 'blade';

  const bodyBuild = buildPool[Math.floor(rnd() * buildPool.length)];
  const shoulderStyle = shoulderPool[Math.floor(rnd() * shoulderPool.length)];
  const cloakStyle = cloakPool[Math.floor(rnd() * cloakPool.length)];
  const headgear = headgearPool[Math.floor(rnd() * headgearPool.length)];
  const auraAccessory = auraPool[Math.floor(rnd() * auraPool.length)];
  const eyeStyle =
    traits?.artStyleId === 'cyberpunk' && rnd() > 0.35
      ? 'visor_bar'
      : eyePool[Math.floor(rnd() * eyePool.length)];
  const offhandKind =
    weaponKind === 'bow'
      ? rnd() > 0.3 ? 'quiver' : 'none'
      : weaponKind === 'staff'
        ? rnd() > 0.4 ? 'arcane_tome' : 'none'
        : offhandPool[Math.floor(rnd() * offhandPool.length)];
  const emblemPattern = emblemPool[Math.floor(rnd() * emblemPool.length)];

  const hair = traits?.hairStyle ?? hairPool[Math.floor(rnd() * hairPool.length)];
  const styleSpec = traits?.artStyleId ? getStyleSpec(traits.artStyleId) : null;
  const pal = deriveCharacterColorHarmony(effectiveSeed, styleSpec, rnd, lower);

  // Build crisp 12x12 pixel character matrix reflecting build, headgear & hairStyle
  const grid: number[][] = Array.from({ length: 12 }, () => Array(12).fill(0));
  const halfSpan = bodyBuild === 'armored' ? 1 : bodyBuild === 'slim' ? 3 : 2;
  for (let r = 1; r < 11; r++) {
    for (let c = halfSpan; c < 6; c++) {
      const coreZone = r >= 2 && r <= 9 && c >= 3;
      const fill = coreZone || (r <= 4 ? rnd() > 0.28 : rnd() > 0.34);
      if (fill) {
        const val = r <= 4 ? (rnd() > 0.65 ? 3 : 2) : r === 6 && c >= 4 ? 4 : 1;
        grid[r][c] = val;
        grid[r][11 - c] = val;
      }
    }
  }
  if (headgear === 'mage_hat' || headgear === 'royal_crown') {
    grid[0][4] = 4;
    grid[0][5] = 4;
    grid[0][6] = 4;
    grid[0][7] = 4;
    grid[1][2] = 3;
    grid[1][9] = 3;
  } else if (headgear === 'kitsune_ears' || headgear === 'cyber_horns') {
    grid[0][2] = 4;
    grid[0][9] = 4;
    grid[1][2] = 3;
    grid[1][9] = 3;
  } else if (hair === 'twin_tails') {
    grid[2][1] = 3;
    grid[3][1] = 3;
    grid[4][1] = 3;
    grid[2][10] = 3;
    grid[3][10] = 3;
    grid[4][10] = 3;
  } else if (hair === 'spiky') {
    grid[0][3] = 3;
    grid[0][5] = 3;
    grid[0][6] = 3;
    grid[0][8] = 3;
  } else if (hair === 'afro_halo') {
    for (let c = 2; c <= 9; c++) grid[0][c] = 3;
    grid[1][1] = 3;
    grid[1][10] = 3;
  } else if (hair === 'long_flowing') {
    for (let r = 2; r < 8; r++) {
      grid[r][1] = 3;
      grid[r][10] = 3;
    }
  }
  // Eyes
  grid[3][4] = 5;
  grid[3][7] = 5;

  const prefixes = ['Bowo', 'Kala', 'Surya', 'Bayu', 'Raka', 'Tirta', 'Guntur', 'Nala', 'Arka', 'Kirana', 'Vega', 'Senja'];
  const suffixes = ['Prime', 'V7', 'Light', 'Shadow', 'Wind', 'Spark', 'Valkyrie', 'Astral', 'Ronin', 'Sentinel', 'Nova', 'Pulse'];
  const name = `${prefixes[Math.floor(rnd() * prefixes.length)]} ${suffixes[Math.floor(rnd() * suffixes.length)]}`;

  const headScale = Number(
    (bodyBuild === 'chibi' ? 1.12 + rnd() * 0.14 : bodyBuild === 'tall_mystic' ? 0.88 + rnd() * 0.1 : 0.92 + rnd() * 0.2).toFixed(2)
  );
  const silhouetteTag = `${derivedArchetype} · ${bodyBuild} · ${headgear !== 'none' ? headgear : hair} · ${weaponVariant}`;

  return {
    seed: effectiveSeed,
    name,
    dimension,
    archetype: derivedArchetype,
    primaryColor: pal.p,
    secondaryColor: pal.s,
    accentColor: pal.a,
    cloakColor: pal.c,
    hairColor: pal.hair,
    skinColor: pal.skin,
    metalColor: pal.metal,
    harmonyScheme: pal.scheme,
    silhouetteTag,
    weaponKind,
    weaponVariant,
    offhandKind,
    bodyBuild,
    shoulderStyle,
    cloakStyle,
    headgear,
    auraAccessory,
    eyeStyle,
    emblemPattern,
    headScale,
    spriteGrid: grid,
    modelId: traits?.modelId,
    hairStyle: hair,
    movementStyle: traits?.movementStyle,
    skillStyle: traits?.skillStyle,
    behaviorStyle: traits?.behaviorStyle,
    artStyleId: traits?.artStyleId,
  };
}

export const ATELIER_PRESETS: Record<'warm_eco' | 'mint_agile' | 'cobalt_knight', AtelierBonePose> = {
  warm_eco: {
    tint: '#ffd09e',
    roughness: 0.75,
    sx: 1.0,
    sy: 1.0,
    sz: 1.0,
    bones: {
      bone_2: [0, 0, -5],
      bone_3: [0, 0, 5],
      bone_8: [0, 0, -24],
      bone_12: [0, 0, 24],
    },
  },
  mint_agile: {
    tint: '#b3ffe0',
    roughness: 0.6,
    sx: 0.96,
    sy: 1.06,
    sz: 0.96,
    bones: {
      bone_2: [8, 0, 0],
      bone_8: [-15, 0, -35],
      bone_12: [12, 0, 35],
    },
  },
  cobalt_knight: {
    tint: '#b9c8ff',
    roughness: 0.45,
    sx: 1.08,
    sy: 1.02,
    sz: 1.08,
    bones: {
      bone_2: [-4, 6, 0],
      bone_8: [0, 18, -42],
      bone_12: [0, -18, 42],
    },
  },
};

export function generateRig3DFromPrompt(
  seed: number,
  prompt: string,
  preset: keyof typeof ATELIER_PRESETS = 'warm_eco'
): { character: GeneratedCharacterSpec; atelier: AtelierBonePose } {
  const combinedSeed = (seed ^ hashPrompt(prompt || 'guardian')) >>> 0;
  const lower = prompt.toLowerCase();
  const archetype: GeneratedCharacterSpec['archetype'] = lower.includes('mage') || lower.includes('sihir')
    ? 'Mage'
    : lower.includes('ranger') || lower.includes('panah')
      ? 'Ranger'
      : lower.includes('knight') || lower.includes('ksatria')
        ? 'Knight'
        : 'Guardian';
  const charSpec = generateCharacter(combinedSeed, '3D-Stack', archetype);
  const baseAtelier = ATELIER_PRESETS[preset];
  return {
    character: {
      ...charSpec,
      name: prompt.trim() ? prompt.trim().slice(0, 28) : charSpec.name,
      cloakColor: baseAtelier.tint,
    },
    atelier: baseAtelier,
  };
}

export function parseAtelierSetupJson(rawJson: string): {
  ok: boolean;
  character?: GeneratedCharacterSpec;
  poseCount?: number;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as {
      app?: string;
      settings?: { tint?: string; style?: string; sx?: number; sy?: number; bones?: Record<string, unknown>; poses?: unknown[] };
    };
    const settings = parsed.settings ?? (parsed as unknown as { tint?: string; style?: string; sx?: number; sy?: number; bones?: Record<string, unknown>; poses?: unknown[] });
    const tint = typeof settings.tint === 'string' && /^#[0-9a-f]{6}$/i.test(settings.tint) ? settings.tint : '#ffd09e';
    const seed = hashPrompt(JSON.stringify(settings.bones ?? {}) + tint);
    const charSpec = generateCharacter(seed, '3D-Stack', 'Guardian');
    return {
      ok: true,
      character: {
        ...charSpec,
        name: parsed.app ? `${parsed.app} Rig` : 'Atelier Rig',
        cloakColor: tint,
        accentColor: tint,
        headScale: Number(Math.max(0.85, Math.min(1.25, Number(settings.sy ?? 1))).toFixed(2)),
      },
      poseCount: Array.isArray(settings.poses) ? settings.poses.length : Object.keys(settings.bones ?? {}).length,
    };
  } catch {
    return { ok: false, error: 'Invalid Atelier JSON setup.' };
  }
}

export function generateImageSpriteFromPrompt(
  seed: number,
  prompt: string,
  styleId: ArtStyleId = 'pixel',
  traits?: Partial<PromptGenerationTraits>
): GeneratedImageSpriteSpec {
  const traitKey = `${traits?.modelId ?? ''}:${traits?.hairStyle ?? ''}:${traits?.skillStyle ?? ''}:${styleId}`;
  const combinedSeed = (seed ^ hashPrompt((prompt || 'lantern hero') + traitKey)) >>> 0;
  const rnd = createPrng(combinedSeed);
  const lower = prompt.toLowerCase();
  const styleSpec = getStyleSpec(styleId);
  const harmony = deriveCharacterColorHarmony(combinedSeed, styleSpec, rnd, lower);

  const palette: [string, string, string, string] = [harmony.p, harmony.c, harmony.a, harmony.s];
  const archetypes = ['hero_bust', 'spirit_beast', 'mecha_unit', 'arcane_relic', 'weapon_emblem', 'celestial_crest'] as const;
  const arch =
    lower.includes('mech') || lower.includes('robot')
      ? 'mecha_unit'
      : lower.includes('beast') || lower.includes('fox') || lower.includes('dragon')
        ? 'spirit_beast'
        : lower.includes('sword') || lower.includes('blade') || lower.includes('staff')
          ? 'weapon_emblem'
          : archetypes[Math.floor(rnd() * archetypes.length)];

  const grid: number[][] = Array.from({ length: 16 }, () => Array(16).fill(0));
  const setSym = (r: number, c: number, val: number) => {
    if (r >= 0 && r < 16 && c >= 0 && c < 8) {
      grid[r][c] = val;
      grid[r][15 - c] = val;
    }
  };

  if (arch === 'hero_bust') {
    for (let r = 2; r <= 7; r++) {
      for (let c = 4; c < 8; c++) setSym(r, c, r <= 3 ? 2 : 1);
    }
    for (let r = 8; r <= 13; r++) {
      const minC = r <= 10 ? 2 : 3;
      for (let c = minC; c < 8; c++) setSym(r, c, r === 9 && c >= 6 ? 3 : 1);
    }
    setSym(5, 5, 3); // Eyes
  } else if (arch === 'spirit_beast') {
    setSym(1, 3, 2);
    setSym(2, 3, 2);
    setSym(2, 4, 3);
    for (let r = 3; r <= 8; r++) {
      for (let c = 4; c < 8; c++) setSym(r, c, r === 5 && c === 5 ? 3 : 1);
    }
    for (let r = 9; r <= 13; r++) {
      for (let c = 2 + (r & 1); c < 8; c++) setSym(r, c, r === 10 && c >= 6 ? 3 : 2);
    }
  } else if (arch === 'mecha_unit') {
    setSym(1, 4, 3);
    setSym(2, 4, 3);
    for (let r = 3; r <= 7; r++) {
      for (let c = 3; c < 8; c++) setSym(r, c, r === 5 ? 3 : 2);
    }
    for (let r = 8; r <= 13; r++) {
      for (let c = 1 + Math.floor((r - 8) / 3); c < 8; c++) setSym(r, c, r >= 10 && c >= 6 ? 3 : 1);
    }
  } else if (arch === 'arcane_relic') {
    for (let r = 2; r <= 13; r++) {
      const span = Math.max(1, Math.round(5 - Math.abs(r - 7.5) * 0.72));
      for (let c = 8 - span; c < 8; c++) {
        setSym(r, c, Math.abs(r - 7.5) < 2 && c >= 6 ? 3 : r % 3 === 0 ? 2 : 1);
      }
    }
    setSym(4, 2, 2);
    setSym(5, 1, 3);
  } else if (arch === 'weapon_emblem') {
    for (let r = 1; r <= 11; r++) setSym(r, 7, r <= 3 ? 3 : 2);
    for (let c = 4; c < 8; c++) setSym(10, c, 3);
    for (let r = 11; r <= 14; r++) setSym(r, 7, 1);
    if (rnd() > 0.4) {
      setSym(5, 5, 1);
      setSym(6, 4, 2);
      setSym(7, 5, 1);
    }
  } else {
    // Celestial Crest / Shield with Cellular Automata spice
    for (let r = 2; r < 14; r++) {
      for (let c = 2; c < 8; c++) {
        const d = Math.hypot((r - 7.5) * 0.85, c - 7.5);
        if (d < 5.4 && rnd() > 0.18) {
          setSym(r, c, r < 6 ? 2 : c > 5 ? 3 : 1);
        }
      }
    }
  }

  if (traits?.hairStyle === 'twin_tails') {
    setSym(3, 1, 2);
    setSym(4, 1, 2);
    setSym(5, 1, 2);
  } else if (traits?.hairStyle === 'spiky') {
    setSym(1, 4, 2);
    setSym(1, 6, 3);
  }

  // Crisp silhouette rim pass
  for (let r = 1; r < 15; r++) {
    for (let c = 1; c < 15; c++) {
      if (grid[r][c] === 0 && (grid[r - 1][c] > 0 || grid[r + 1][c] > 0 || grid[r][c - 1] > 0 || grid[r][c + 1] > 0)) {
        if (rnd() > 0.25) grid[r][c] = 4;
      }
    }
  }

  return {
    seed: combinedSeed,
    prompt: prompt.trim() || 'Guardian Lantern Emblem',
    title: prompt.trim() ? `${prompt.trim().slice(0, 22)} (${arch.replace('_', ' ')})` : `Sprite #${combinedSeed % 1000}`,
    styleId,
    palette,
    size: 16,
    grid,
    modelId: traits?.modelId,
    hairStyle: traits?.hairStyle,
    skillStyle: traits?.skillStyle,
  };
}

const SCALES: Record<GeneratedTrackSpec['scale'], number[]> = {
  pentatonic: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  dorian: [220.0, 246.94, 261.63, 293.66, 329.63, 369.99, 392.0, 440.0],
  phrygian: [196.0, 207.65, 246.94, 293.66, 311.13, 392.0, 415.3],
};

export function generateMusicTrack(
  seed: number,
  scale: GeneratedTrackSpec['scale'] = 'pentatonic',
  bpm?: number,
  modelId?: GeneratorModelId,
  mood?: string
): GeneratedTrackSpec {
  const modelHash = modelId ? hashPrompt(modelId) : 0;
  const rnd = createPrng((seed ^ modelHash) >>> 0);
  const notes = SCALES[scale];
  const baseBpm = bpm ?? Math.round(110 + rnd() * 44);
  const targetBpm =
    modelId === 'lyria-tracker-synth'
      ? Math.min(165, baseBpm + 8)
      : modelId === 'pixel-forge-v7'
        ? Math.max(96, baseBpm - 4)
        : baseBpm;
  const leadNotes: number[] = [];
  const bassNotes: number[] = [];
  const percHits: number[] = [];

  for (let i = 0; i < 16; i++) {
    const rest = i % 4 === 3 && rnd() > 0.65;
    const note = rest ? 0 : notes[Math.floor(rnd() * notes.length)];
    leadNotes.push(Number(note.toFixed(2)));
    bassNotes.push(i % 2 === 0 ? Number((notes[Math.floor(i / 4) % 3] * 0.5).toFixed(2)) : 0);
    percHits.push(i % 4 === 0 ? 1 : i % 2 === 1 ? 2 : 0);
  }

  const labels: Record<GeneratedTrackSpec['scale'], string> = {
    pentatonic: 'Dawn Horizon',
    dorian: 'Storm Runner',
    phrygian: 'Kala Citadel',
  };

  return {
    seed: (seed ^ modelHash) >>> 0,
    title: `${labels[scale]} #${(seed ^ modelHash) % 100}`,
    scale,
    bpm: targetBpm,
    leadNotes,
    bassNotes,
    percHits,
    modelId,
    mood,
  };
}

export function generateSfxSpec(
  seed: number,
  preset: 'jump' | 'slash' | 'coin' | 'laser' | 'impact' | 'ui_chime' = 'jump'
): GeneratedSfxSpec {
  const rnd = createPrng(seed);
  const jitter = 0.9 + rnd() * 0.2;
  switch (preset) {
    case 'slash':
      return { seed, name: 'Blade Slash', wave: 'square', freqStart: Math.round(440 * jitter), freqEnd: 165, durationSec: 0.1, volume: 0.1 };
    case 'coin':
      return { seed, name: 'Gold Chime', wave: 'sine', freqStart: Math.round(720 * jitter), freqEnd: 1180, durationSec: 0.12, volume: 0.12 };
    case 'laser':
      return { seed, name: 'Arcane Bolt', wave: 'sawtooth', freqStart: Math.round(920 * jitter), freqEnd: 240, durationSec: 0.16, volume: 0.1 };
    case 'impact':
      return { seed, name: 'Heavy Impact', wave: 'sawtooth', freqStart: Math.round(160 * jitter), freqEnd: 48, durationSec: 0.22, volume: 0.15 };
    case 'ui_chime':
      return { seed, name: 'UI Confirm', wave: 'triangle', freqStart: Math.round(520 * jitter), freqEnd: 780, durationSec: 0.08, volume: 0.09 };
    case 'jump':
    default:
      return { seed, name: 'Hero Leap', wave: 'triangle', freqStart: Math.round(300 * jitter), freqEnd: 610, durationSec: 0.12, volume: 0.12 };
  }
}

export function generateCutsceneSpec(
  seed: number,
  weather: WeatherKind = 'Cerah',
  config?: Partial<EnhancedCutsceneConfig>
): GeneratedCutsceneSpec {
  const rnd = createPrng(seed);
  const titles = ['Kebangkitan Desa Fajar', 'Tantangan Jembatan Badai', 'Konfrontasi Menara Kala'];
  return {
    seed,
    title: titles[Math.floor(rnd() * titles.length)],
    durationSec: 4.8,
    weather,
    renderDimension: config?.renderDimension ?? '3D',
    artStyleId: config?.artStyleId ?? 'pixel',
    fps: config?.fps ?? 30,
    cameraMotion: config?.cameraMotion ?? 'orbit',
    repoPluginId: config?.repoPluginId ?? 'gh_wan_video',
    keyframes: [
      { timeSec: 0.0, pose: 'idle', cameraX: 0, caption: 'Bowo berdiri di gerbang Desa Fajar...', effect: 'none' },
      { timeSec: 0.9, pose: 'walk', cameraX: 55, caption: 'Langkah cepat menuju cahaya pecahan!', effect: 'none' },
      { timeSec: 1.8, pose: 'jump', cameraX: 110, caption: 'Melompati tebing badai!', effect: 'none' },
      { timeSec: 2.6, pose: 'dash', cameraX: 175, caption: 'Parry kilat menahan serangan bayangan!', effect: 'flash' },
      { timeSec: 3.4, pose: 'attack', cameraX: 215, caption: 'Tebasan Cahaya — Boss Kala terdesak!', effect: 'shake' },
      { timeSec: 4.1, pose: 'idle', cameraX: 240, caption: 'Gerbang Cahaya terbuka!', effect: 'burst' },
    ],
  };
}

const ACTION_TOKEN_MAP: Record<string, { pose: CharacterAnimState; effect: CutsceneKeyframe['effect']; caption: string }> = {
  diam: { pose: 'idle', effect: 'none', caption: 'Bowo bersiap siaga.' },
  idle: { pose: 'idle', effect: 'none', caption: 'Hero stands ready.' },
  jalan: { pose: 'walk', effect: 'none', caption: 'Melangkah menyusuri arena.' },
  walk: { pose: 'walk', effect: 'none', caption: 'Walking across the stage.' },
  lari: { pose: 'dash', effect: 'none', caption: 'Berlari cepat menembus angin!' },
  run: { pose: 'dash', effect: 'none', caption: 'Sprinting forward!' },
  lompat: { pose: 'jump', effect: 'none', caption: 'Melompat tinggi di atas jurang!' },
  jump: { pose: 'jump', effect: 'none', caption: 'Leaping over obstacles!' },
  terbang: { pose: 'jump', effect: 'flash', caption: 'Melayang dengan cahaya!' },
  fly: { pose: 'jump', effect: 'flash', caption: 'Soaring through the sky!' },
  dash: { pose: 'dash', effect: 'flash', caption: 'Dash kilat & parry!' },
  parry: { pose: 'dash', effect: 'flash', caption: 'Parry refleks sempurna!' },
  shield: { pose: 'idle', effect: 'flash', caption: 'Perisai cahaya aktif!' },
  serang: { pose: 'attack', effect: 'shake', caption: 'Tebasan Cahaya menghantam!' },
  attack: { pose: 'attack', effect: 'shake', caption: 'Light slash strike!' },
  cast: { pose: 'attack', effect: 'burst', caption: 'Merapal gelombang energi!' },
  sihir: { pose: 'attack', effect: 'burst', caption: 'Ledakan mantra cahaya!' },
  kick: { pose: 'attack', effect: 'shake', caption: 'Tendangan akrobatik!' },
  burst: { pose: 'attack', effect: 'burst', caption: 'Ledakan Cahaya penuh!' },
  orbit: { pose: 'walk', effect: 'none', caption: 'Kamera mengorbit 360 derajat.' },
  spin: { pose: 'dash', effect: 'burst', caption: 'Putaran serangan berkecepatan tinggi!' },
  win: { pose: 'idle', effect: 'burst', caption: 'Kemenangan Penjaga Cahaya!' },
  menang: { pose: 'idle', effect: 'burst', caption: 'Kemenangan Penjaga Cahaya!' },
};

export function composeMovieFromPrompt(
  prompt: string,
  seed: number,
  weather: WeatherKind = 'Cerah',
  config?: Partial<EnhancedCutsceneConfig>,
  traits?: Partial<PromptGenerationTraits>
): GeneratedCutsceneSpec {
  const words = prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const keyframes: CutsceneKeyframe[] = [];
  let cursorTime = 0;
  let camX = 0;

  for (const w of words) {
    const mapped = ACTION_TOKEN_MAP[w];
    if (!mapped) continue;
    keyframes.push({
      timeSec: Number(cursorTime.toFixed(1)),
      pose: mapped.pose,
      cameraX: camX,
      caption: mapped.caption,
      effect: mapped.effect,
    });
    cursorTime += traits?.movementStyle === 'agile_dash' || traits?.movementStyle === 'stealth_step' ? 0.7 : 0.9;
    camX += mapped.pose === 'idle' ? 15 : 58;
    if (keyframes.length >= 8) break;
  }

  const traitHash = traits
    ? hashPrompt(
        `${traits.modelId ?? ''}:${traits.hairStyle ?? ''}:${traits.movementStyle ?? ''}:${traits.skillStyle ?? ''}:${traits.cameraPerspective ?? ''}:${traits.behaviorStyle ?? ''}`
      )
    : 0;
  const combinedSeed = (seed ^ hashPrompt(prompt) ^ traitHash) >>> 0;

  if (keyframes.length === 0) {
    const base = generateCutsceneSpec(combinedSeed, weather, config);
    const movePose: CharacterAnimState =
      traits?.movementStyle === 'acrobatic_flip' || traits?.movementStyle === 'hover_glide'
        ? 'jump'
        : traits?.movementStyle === 'agile_dash' || traits?.movementStyle === 'stealth_step'
          ? 'dash'
          : 'walk';
    const effect: CutsceneKeyframe['effect'] =
      traits?.skillStyle === 'arcane_orb' || traits?.skillStyle === 'sonic_wave'
        ? 'burst'
        : traits?.skillStyle === 'meteor_slam'
          ? 'shake'
          : 'flash';
    return {
      ...base,
      modelId: traits?.modelId,
      hairStyle: traits?.hairStyle,
      movementStyle: traits?.movementStyle,
      skillStyle: traits?.skillStyle,
      behaviorStyle: traits?.behaviorStyle,
      cameraPerspective: traits?.cameraPerspective,
      keyframes: base.keyframes.map((kf, i) =>
        i === 2 ? { ...kf, pose: movePose } : i === 4 ? { ...kf, effect } : kf
      ),
    };
  }

  return {
    seed: combinedSeed,
    title: prompt.trim().slice(0, 36) || 'Movie Storyboard',
    durationSec: Math.max(1.8, Number((cursorTime + 0.6).toFixed(1))),
    weather,
    renderDimension: config?.renderDimension ?? '3D',
    artStyleId: config?.artStyleId ?? traits?.artStyleId ?? 'pixel',
    fps: config?.fps ?? 30,
    cameraMotion: config?.cameraMotion ?? 'orbit',
    repoPluginId: config?.repoPluginId ?? 'gh_wan_video',
    modelId: traits?.modelId,
    hairStyle: traits?.hairStyle,
    movementStyle: traits?.movementStyle,
    skillStyle: traits?.skillStyle,
    behaviorStyle: traits?.behaviorStyle,
    cameraPerspective: traits?.cameraPerspective,
    keyframes,
  };
}

export function generateStateMachineSpec(
  seed: number,
  kind: 'movement' | 'behavior',
  prompt = ''
): GeneratedStateMachineSpec {
  const h = (seed ^ hashPrompt(prompt || kind)) >>> 0;
  if (kind === 'movement') {
    return {
      seed: h,
      kind: 'movement',
      name: prompt.trim() || 'Hero Agile Locomotion FSM',
      initialState: 'idle',
      states: [
        { id: 'idle', speedMul: 0, durationSec: 0.4, animation: 'idle' },
        { id: 'walk', speedMul: 1.0, durationSec: 0.6, animation: 'walk' },
        { id: 'jump', speedMul: 0.95, durationSec: 0.45, animation: 'jump' },
        { id: 'dash', speedMul: 1.85, durationSec: 0.22, animation: 'dash' },
        { id: 'attack', speedMul: 0.6, durationSec: 0.24, animation: 'attack' },
      ],
      transitions: [
        { from: 'idle', event: 'MOVE_INPUT', to: 'walk' },
        { from: 'walk', event: 'JUMP_COYOTE', to: 'jump' },
        { from: 'walk', event: 'DASH_PARRY', to: 'dash' },
        { from: 'idle', event: 'ATTACK_COMBO', to: 'attack' },
        { from: 'jump', event: 'LAND_GROUND', to: 'idle' },
      ],
      bytecodeSnippet: 'SET 1\nADD 2\nSAY 1\nPLAY 1\nEND',
    };
  }

  return {
    seed: h,
    kind: 'behavior',
    name: prompt.trim() || 'Tactical Guardian Enemy AI',
    initialState: 'patrol',
    states: [
      { id: 'patrol', speedMul: 0.65, durationSec: 1.5, animation: 'walk' },
      { id: 'chase', speedMul: 1.25, durationSec: 1.0, animation: 'walk' },
      { id: 'telegraph', speedMul: 0.1, durationSec: 0.45, animation: 'idle' },
      { id: 'strike', speedMul: 1.6, durationSec: 0.3, animation: 'attack' },
      { id: 'recover', speedMul: 0.0, durationSec: 0.65, animation: 'hurt' },
    ],
    transitions: [
      { from: 'patrol', event: 'PLAYER_IN_LOS', to: 'chase' },
      { from: 'chase', event: 'TOKEN_ACQUIRED', to: 'telegraph' },
      { from: 'telegraph', event: 'WINDUP_DONE', to: 'strike' },
      { from: 'strike', event: 'PARRIED_OR_END', to: 'recover' },
      { from: 'recover', event: 'COOLDOWN_DONE', to: 'patrol' },
    ],
    bytecodeSnippet: 'SET 3\nSPAWN 2\nSAY 2\nEND',
  };
}

export function generateGameplaySceneAndRules(
  seed: number,
  prompt: string
): GeneratedGameplayBundleSpec {
  const combined = (seed ^ hashPrompt(prompt || 'action')) >>> 0;
  const rnd = createPrng(combined);
  const lower = prompt.toLowerCase();

  let genreId = 'platformer';
  let physicsMode: GeneratedGameplayBundleSpec['physicsMode'] = 'Arcade';
  let gravityMul = 1.0;
  let speedMul = 1.05;

  if (lower.includes('space') || lower.includes('shooter') || lower.includes('angkasa')) {
    genreId = 'shooter';
    physicsMode = 'Zero-G';
    gravityMul = 0;
    speedMul = 1.15;
  } else if (lower.includes('race') || lower.includes('balap') || lower.includes('turbo')) {
    genreId = 'racing';
    physicsMode = 'Realistis';
    gravityMul = 1.05;
    speedMul = 1.35;
  } else if (lower.includes('rpg') || lower.includes('dungeon') || lower.includes('topdown')) {
    genreId = 'rpg';
    gravityMul = 0;
    speedMul = 1.0;
  } else if (lower.includes('defense') || lower.includes('menara')) {
    genreId = 'tower_defense';
  }

  return {
    seed: combined,
    prompt: prompt.trim() || 'Action Platformer Temple',
    genreId,
    physicsMode,
    gravityMul,
    speedMul,
    uiTheme: {
      accent: rnd() > 0.5 ? '#22c55e' : '#38bdf8',
      radiusPx: 12,
      hudLayout: 'compact-mobile',
    },
    rules: [
      { condition: 'ON_SHARD_COLLECT', action: 'ADD_SCORE_25' },
      { condition: 'ON_LOW_HP', action: 'HEAL_15' },
      { condition: 'ON_SWITCH_ALL', action: 'OPEN_GATE' },
    ],
    sceneTitle: prompt.trim() ? `${prompt.trim().slice(0, 26)} Scene` : `Stage #${combined % 99}`,
    enemiesCount: 3 + Math.floor(rnd() * 3),
    platformsCount: 3 + Math.floor(rnd() * 3),
  };
}

export function generateDubbingSubtitleSpec(
  seed: number,
  speaker: string,
  text: string,
  lang: LanguageCode = 'id'
): GeneratedDubbingSpec {
  const cleanText = text.trim() || 'Cahaya desa harus kita jaga bersama!';
  const cleanSpeaker = speaker.trim() || 'Bowo';
  const combined = (seed ^ hashPrompt(cleanSpeaker + cleanText)) >>> 0;
  const rnd = createPrng(combined);
  const words = cleanText.split(/\s+/).filter(Boolean).length;
  const durationSec = Math.max(1.6, Number((words * 0.42 + 0.6).toFixed(1)));
  const pitchHz = Math.round(140 + rnd() * 140);
  const endTs = `00:00:0${Math.floor(durationSec)},${String(Math.round((durationSec % 1) * 1000)).padStart(3, '0')}`;

  const srtText = `1\n00:00:00,000 --> ${endTs}\n[${cleanSpeaker}] ${cleanText}\n`;
  const vttText = `WEBVTT\n\n00:00.000 --> 00:0${Math.floor(durationSec)}.${String(Math.round((durationSec % 1) * 1000)).padStart(3, '0')}\n<v ${cleanSpeaker}>${cleanText}\n`;

  return {
    seed: combined,
    speaker: cleanSpeaker,
    lang,
    text: cleanText,
    pitchHz,
    rate: 1.0,
    durationSec,
    srtText,
    vttText,
  };
}

export function generatePlatformTargetSpec(
  seed: number,
  target: GeneratedTargetConfigSpec['target'],
  appName = 'Bowo: Penjaga Cahaya'
): GeneratedTargetConfigSpec {
  const slug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bowo-game';
  if (target === 'apk') {
    const cfg = {
      appId: `id.mungil.${slug.replace(/-/g, '')}`,
      appName,
      compileSdk: 35,
      targetSdk: 35,
      minSdk: 24,
      agp: '8.7.3',
      kotlin: '2.0.21',
      abiFilters: ['armeabi-v7a', 'arm64-v8a'],
      edgeToEdge: true,
      shrinkResources: true,
      assetLoader: true,
      itelA70Profile: { targetFps: 30, resolutionScale: 0.72, ramBudgetMb: 48 },
      capacitor: { webDir: 'dist', androidScheme: 'https' },
    };
    return {
      seed,
      target,
      appName,
      packageId: cfg.appId,
      summary: 'Android APK Capacitor + AGP 8.7.3 / SDK 35 + Itel A70 Eco 30 FPS manifest',
      configJson: JSON.stringify(cfg, null, 2),
    };
  }
  if (target === 'mcp') {
    const cfg = {
      mcpVersion: '1.0',
      serverName: 'mungil-engine-v7-mcp',
      tools: [
        'mungil.create_level',
        'mungil.generate_sprite',
        'mungil.generate_fsm',
        'mungil.save_slot',
        'mungil.export_pak',
      ],
    };
    return {
      seed,
      target,
      appName,
      packageId: 'mungil-mcp',
      summary: 'Model Context Protocol tool registry for Claude / Gemini / Qwen / Grok',
      configJson: JSON.stringify(cfg, null, 2),
    };
  }
  if (target === 'ai_engine') {
    const cfg = {
      engine: 'MungilEngineV7',
      offlineDeterministic: true,
      soaCapacity: 1024,
      particlePool: 160,
      bytecodeBits: 16,
      aiBehaviors: ['patrol', 'chase', 'telegraph', 'parry-reflect', '3-phase-boss'],
    };
    return {
      seed,
      target,
      appName,
      packageId: 'mungil-ai-core',
      summary: 'Offline zero-GC SoA + Tactical AI behavior engine profile',
      configJson: JSON.stringify(cfg, null, 2),
    };
  }
  const cfg = {
    name: appName,
    short_name: 'Bowo V7',
    display: 'standalone',
    orientation: 'landscape',
    theme_color: '#0b101b',
    offlineReady: true,
  };
  return {
    seed,
    target: 'web',
    appName,
    packageId: slug,
    summary: 'Offline-first PWA Web App manifest (< 1 MB asset bundle)',
    configJson: JSON.stringify(cfg, null, 2),
  };
}

export function generateTerrainSpec(
  seed: number,
  mode: '2D' | '3D-Heightmap' = '3D-Heightmap',
  biome: GeneratedTerrainSpec['biome'] = 'meadow'
): GeneratedTerrainSpec {
  return generateProceduralTerrainZeroGc(seed, mode, biome);
}

export function generatePropAsset(
  seed: number,
  kind: GeneratedPropSpec['kind'] = 'potion'
): GeneratedPropSpec {
  const rnd = createPrng(seed);
  const colorSets: Record<GeneratedPropSpec['kind'], { p: string; g: string; name: string }> = {
    potion: { p: '#10b981', g: '#a7f3d0', name: 'Elixir Cahaya' },
    chest: { p: '#d97706', g: '#fde047', name: 'Peti Pusaka' },
    crystal: { p: '#0ea5e9', g: '#e0f2fe', name: 'Kristal Tenaga' },
    torch: { p: '#ea580c', g: '#fef08a', name: 'Obor Penjaga' },
    emblem: { p: '#8b5cf6', g: '#f472b6', name: 'Lencana Kala' },
  };
  const cfg = colorSets[kind];

  const grid: number[][] = Array.from({ length: 10 }, () => Array(10).fill(0));
  for (let r = 1; r < 9; r++) {
    for (let c = 1; c < 5; c++) {
      const active = r >= 2 && r <= 7 ? rnd() > 0.22 : rnd() > 0.65;
      if (active) {
        const shade = r <= 3 ? 2 : 1;
        grid[r][c] = shade;
        grid[r][9 - c] = shade;
      }
    }
  }

  return {
    seed,
    kind,
    name: `${cfg.name} #${seed % 99}`,
    primaryColor: cfg.p,
    glowColor: cfg.g,
    pixelGrid: grid,
  };
}

function appendBoxMesh(
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[],
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  color: string
): void {
  const base = vertices.length;
  vertices.push(
    { x: cx - hx, y: cy - hy, z: cz - hz },
    { x: cx + hx, y: cy - hy, z: cz - hz },
    { x: cx + hx, y: cy + hy, z: cz - hz },
    { x: cx - hx, y: cy + hy, z: cz - hz },
    { x: cx - hx, y: cy - hy, z: cz + hz },
    { x: cx + hx, y: cy - hy, z: cz + hz },
    { x: cx + hx, y: cy + hy, z: cz + hz },
    { x: cx - hx, y: cy + hy, z: cz + hz }
  );
  const faces: Array<[number, number, number]> = [
    // Front (+Z)
    [4, 5, 6], [4, 6, 7],
    // Back (-Z)
    [1, 0, 3], [1, 3, 2],
    // Left (-X)
    [0, 4, 7], [0, 7, 3],
    // Right (+X)
    [5, 1, 2], [5, 2, 6],
    // Top (+Y)
    [3, 7, 6], [3, 6, 2],
    // Bottom (-Y)
    [0, 1, 5], [0, 5, 4],
  ];
  for (const [a, b, c] of faces) {
    triangles.push({ a: base + a, b: base + b, c: base + c, color });
  }
}

function appendPyramidOrPrism(
  vertices: Vec3Tuple[],
  triangles: Mesh3DTriangle[],
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  height: number,
  segments: number,
  color: string,
  doubleEnded = false
): void {
  const safeSeg = Math.max(4, Math.min(10, segments));
  const baseStart = vertices.length;
  for (let i = 0; i < safeSeg; i++) {
    const ang = (i / safeSeg) * Math.PI * 2;
    vertices.push({
      x: Number((cx + Math.cos(ang) * radius).toFixed(4)),
      y: Number(cy.toFixed(4)),
      z: Number((cz + Math.sin(ang) * radius).toFixed(4)),
    });
  }
  const topIdx = vertices.length;
  vertices.push({ x: cx, y: Number((cy + height).toFixed(4)), z: cz });
  const botIdx = vertices.length;
  vertices.push({ x: cx, y: Number((cy - (doubleEnded ? height * 0.75 : 0)).toFixed(4)), z: cz });

  for (let i = 0; i < safeSeg; i++) {
    const next = (i + 1) % safeSeg;
    triangles.push({ a: baseStart + i, b: baseStart + next, c: topIdx, color });
    triangles.push({ a: baseStart + next, b: baseStart + i, c: botIdx, color });
  }
}

function buildObjText(title: string, vertices: Vec3Tuple[], triangles: Mesh3DTriangle[]): string {
  const lines: string[] = [`# Mungil Engine V7 - QolbuSpace3D Low-Poly Mesh`, `o ${title.replace(/\s+/g, '_')}`];
  for (const v of vertices) {
    lines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`);
  }
  for (const t of triangles) {
    lines.push(`f ${t.a + 1} ${t.b + 1} ${t.c + 1}`);
  }
  return lines.join('\n');
}

function buildMinimalGltfJson(title: string, vertices: Vec3Tuple[], triangles: Mesh3DTriangle[]): string {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }
  const posArr = new Float32Array(vertices.length * 3);
  for (let i = 0; i < vertices.length; i++) {
    posArr[i * 3 + 0] = vertices[i].x;
    posArr[i * 3 + 1] = vertices[i].y;
    posArr[i * 3 + 2] = vertices[i].z;
  }
  const idxArr = new Uint16Array(triangles.length * 3);
  for (let i = 0; i < triangles.length; i++) {
    idxArr[i * 3 + 0] = triangles[i].a;
    idxArr[i * 3 + 1] = triangles[i].b;
    idxArr[i * 3 + 2] = triangles[i].c;
  }
  const posBytes = new Uint8Array(posArr.buffer);
  const idxBytes = new Uint8Array(idxArr.buffer);
  const totalBytes = posBytes.byteLength + idxBytes.byteLength;
  const combined = new Uint8Array(totalBytes);
  combined.set(posBytes, 0);
  combined.set(idxBytes, posBytes.byteLength);

  let binary = '';
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }
  const base64Uri =
    typeof btoa === 'function'
      ? `data:application/octet-stream;base64,${btoa(binary)}`
      : `data:application/octet-stream;base64,${Buffer.from(combined).toString('base64')}`;

  const gltf = {
    asset: { version: '2.0', generator: 'Mungil Engine V7 · QolbuSpace3D (Itel A70)' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: title }],
    meshes: [
      {
        name: title,
        primitives: [
          {
            attributes: { POSITION: 0 },
            indices: 1,
            mode: 4,
          },
        ],
      },
    ],
    buffers: [{ uri: base64Uri, byteLength: totalBytes }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: posBytes.byteLength, byteLength: idxBytes.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertices.length,
        type: 'VEC3',
        min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
        max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: triangles.length * 3,
        type: 'SCALAR',
      },
    ],
  };
  return JSON.stringify(gltf, null, 2);
}

/**
 * Tripo3D / Meshy.ai-grade Offline + GitHub-Linked Low-Poly 3D Mesh Generator.
 * Strictly obeys Itel A70 triangle limits: <=800 tris (Character), <=200 tris (Prop), 12 tris (Box LOD2).
 */
export function generateMesh3DFromPrompt(
  seed: number,
  prompt: string,
  archetypeOverride?: GeneratedMesh3DSpec['archetype'],
  repoPluginId = 'gh_tripo_sr',
  boxOnly12Tris = false
): GeneratedMesh3DSpec {
  const cleanPrompt = prompt.trim() || 'Guardian Knight of Dawn';
  const combinedSeed = (seed ^ hashPrompt(cleanPrompt)) >>> 0;
  const rnd = createPrng(combinedSeed);
  const lower = cleanPrompt.toLowerCase();

  const archetype: GeneratedMesh3DSpec['archetype'] =
    archetypeOverride ??
    (lower.includes('tower') || lower.includes('menara') || lower.includes('citadel') || lower.includes('castle')
      ? 'citadel'
      : lower.includes('ship') || lower.includes('hover') || lower.includes('car') || lower.includes('racer')
        ? 'vehicle'
        : lower.includes('crystal') || lower.includes('shard') || lower.includes('gem')
          ? 'crystal'
          : lower.includes('chest') || lower.includes('crate') || lower.includes('prop') || lower.includes('tree')
            ? 'prop'
            : 'character');

  const pal = deriveCharacterColorHarmony(combinedSeed, null, rnd, lower);
  const vertices: Vec3Tuple[] = [];
  const triangles: Mesh3DTriangle[] = [];

  if (boxOnly12Tris) {
    appendBoxMesh(vertices, triangles, 0, 0.9, 0, 0.65, 0.9, 0.65, pal.p);
  } else if (archetype === 'character') {
    // Constructive Low-Poly Character Rig driven by full morphological DNA (<= 800 Itel A70 tris)
    const dna = generateCharacter(combinedSeed, '3D-Stack', undefined, undefined, cleanPrompt);
    const wScale = dna.bodyBuild === 'armored' ? 1.24 : dna.bodyBuild === 'slim' ? 0.84 : dna.bodyBuild === 'chibi' ? 0.96 : 1.0;
    const hScale = dna.bodyBuild === 'chibi' ? 0.78 : dna.bodyBuild === 'tall_mystic' ? 1.15 : 1.0;

    // Legs & Torso scaled by build
    appendBoxMesh(vertices, triangles, -0.21 * wScale, 0.35 * hScale, 0, 0.13 * wScale, 0.35 * hScale, 0.14, pal.s);
    appendBoxMesh(vertices, triangles, 0.21 * wScale, 0.35 * hScale, 0, 0.13 * wScale, 0.35 * hScale, 0.14, pal.s);
    appendBoxMesh(vertices, triangles, 0, 1.04 * hScale, 0, 0.35 * wScale, 0.42 * hScale, 0.22, pal.p);

    // Shoulder silhouette
    if (dna.shoulderStyle === 'pauldron_spikes') {
      appendPyramidOrPrism(vertices, triangles, -0.46 * wScale, 1.38 * hScale, 0, 0.18, 0.34, 4, pal.metal ?? pal.a, false);
      appendPyramidOrPrism(vertices, triangles, 0.46 * wScale, 1.38 * hScale, 0, 0.18, 0.34, 4, pal.metal ?? pal.a, false);
    } else if (dna.shoulderStyle !== 'none') {
      appendBoxMesh(vertices, triangles, -0.44 * wScale, 1.38 * hScale, 0, 0.17, 0.12, 0.19, pal.a);
      appendBoxMesh(vertices, triangles, 0.44 * wScale, 1.38 * hScale, 0, 0.17, 0.12, 0.19, pal.a);
    }

    // Back Cloak / Wing Pack / Scarf
    if (dna.cloakStyle === 'wing_pack') {
      appendBoxMesh(vertices, triangles, -0.46, 1.22 * hScale, -0.32, 0.32, 0.42, 0.05, pal.c);
      appendBoxMesh(vertices, triangles, 0.46, 1.22 * hScale, -0.32, 0.32, 0.42, 0.05, pal.c);
      appendBoxMesh(vertices, triangles, -0.58, 1.34 * hScale, -0.36, 0.22, 0.28, 0.04, pal.a);
      appendBoxMesh(vertices, triangles, 0.58, 1.34 * hScale, -0.36, 0.22, 0.28, 0.04, pal.a);
    } else if (dna.cloakStyle === 'split_coat') {
      appendBoxMesh(vertices, triangles, -0.18, 0.92 * hScale, -0.26, 0.14, 0.48, 0.05, pal.c);
      appendBoxMesh(vertices, triangles, 0.18, 0.92 * hScale, -0.26, 0.14, 0.48, 0.05, pal.c);
    } else if (dna.cloakStyle !== 'none') {
      appendBoxMesh(vertices, triangles, 0, 1.06 * hScale, -0.28, 0.31, 0.48, 0.06, pal.c);
    }

    // Arms
    appendBoxMesh(vertices, triangles, -0.52 * wScale, 1.06 * hScale, 0, 0.12, 0.34, 0.12, pal.p);
    appendBoxMesh(vertices, triangles, 0.52 * wScale, 1.06 * hScale, 0.08, 0.12, 0.34, 0.12, pal.p);

    // Offhand
    if (dna.offhandKind === 'buckler') {
      appendBoxMesh(vertices, triangles, -0.66 * wScale, 1.04 * hScale, 0.22, 0.06, 0.32, 0.26, pal.c);
    } else if (dna.offhandKind === 'arcane_tome') {
      appendBoxMesh(vertices, triangles, -0.66 * wScale, 1.12 * hScale, 0.24, 0.08, 0.22, 0.18, pal.a);
    } else if (dna.offhandKind === 'quiver') {
      appendBoxMesh(vertices, triangles, -0.18, 1.24 * hScale, -0.34, 0.1, 0.34, 0.1, pal.s);
    }

    // Weapon Geometry
    const wx = 0.68 * wScale;
    const wy = 1.22 * hScale;
    if (dna.weaponKind === 'staff') {
      appendBoxMesh(vertices, triangles, wx, wy, 0.28, 0.045, 0.72, 0.045, pal.s);
      appendPyramidOrPrism(vertices, triangles, wx, wy + 0.78, 0.28, 0.16, 0.24, 6, pal.a, true);
    } else if (dna.weaponKind === 'hammer') {
      appendBoxMesh(vertices, triangles, wx, wy, 0.28, 0.05, 0.68, 0.05, pal.s);
      appendBoxMesh(vertices, triangles, wx, wy + 0.64, 0.28, 0.24, 0.18, 0.32, pal.metal ?? pal.a);
    } else if (dna.weaponKind === 'bow') {
      appendBoxMesh(vertices, triangles, wx, wy + 0.26, 0.32, 0.04, 0.36, 0.08, pal.a);
      appendBoxMesh(vertices, triangles, wx, wy - 0.26, 0.32, 0.04, 0.36, 0.08, pal.a);
      appendBoxMesh(vertices, triangles, wx, wy, 0.22, 0.04, 0.16, 0.06, pal.c);
    } else {
      appendBoxMesh(vertices, triangles, wx, wy + 0.08, 0.36, 0.055, 0.64, 0.09, pal.a);
    }

    // Head + Headgear
    const headBaseY = 1.52 * hScale;
    const headRad = dna.bodyBuild === 'chibi' ? 0.34 : 0.27;
    appendPyramidOrPrism(vertices, triangles, 0, headBaseY, 0, headRad, 0.42, 6, pal.skin, false);
    if (dna.headgear === 'mage_hat') {
      appendPyramidOrPrism(vertices, triangles, 0, headBaseY + 0.34, 0, 0.46, 0.12, 8, pal.c, false);
      appendPyramidOrPrism(vertices, triangles, 0, headBaseY + 0.42, 0, 0.26, 0.56, 6, pal.c, false);
    } else if (dna.headgear === 'cyber_horns' || dna.headgear === 'kitsune_ears') {
      appendPyramidOrPrism(vertices, triangles, -0.22, headBaseY + 0.34, 0.02, 0.1, 0.36, 4, pal.a, false);
      appendPyramidOrPrism(vertices, triangles, 0.22, headBaseY + 0.34, 0.02, 0.1, 0.36, 4, pal.a, false);
    } else if (dna.headgear === 'royal_crown') {
      appendPyramidOrPrism(vertices, triangles, 0, headBaseY + 0.38, 0, 0.24, 0.26, 6, pal.metal ?? pal.a, false);
    } else {
      appendPyramidOrPrism(vertices, triangles, 0, headBaseY + 0.34, 0.02, 0.25, 0.26, 5, pal.c, false);
    }
  } else if (archetype === 'citadel') {
    appendBoxMesh(vertices, triangles, 0, 0.85, 0, 0.85, 0.85, 0.85, pal.s);
    appendBoxMesh(vertices, triangles, 0, 1.85, 0, 0.55, 0.4, 0.55, pal.p);
    appendPyramidOrPrism(vertices, triangles, 0, 2.25, 0, 0.72, 0.95, 6, pal.c, false);
    appendBoxMesh(vertices, triangles, -0.78, 1.15, 0.78, 0.22, 0.9, 0.22, pal.a);
    appendBoxMesh(vertices, triangles, 0.78, 1.15, 0.78, 0.22, 0.9, 0.22, pal.a);
    appendPyramidOrPrism(vertices, triangles, -0.78, 2.05, 0.78, 0.26, 0.42, 4, pal.c, false);
    appendPyramidOrPrism(vertices, triangles, 0.78, 2.05, 0.78, 0.26, 0.42, 4, pal.c, false);
  } else if (archetype === 'vehicle') {
    appendBoxMesh(vertices, triangles, 0, 0.48, 0, 0.56, 0.22, 1.05, pal.p);
    appendBoxMesh(vertices, triangles, 0, 0.76, -0.1, 0.34, 0.18, 0.46, pal.a);
    appendBoxMesh(vertices, triangles, -0.72, 0.44, 0.25, 0.26, 0.08, 0.45, pal.c);
    appendBoxMesh(vertices, triangles, 0.72, 0.44, 0.25, 0.26, 0.08, 0.45, pal.c);
    appendBoxMesh(vertices, triangles, -0.32, 0.46, 1.08, 0.14, 0.14, 0.2, pal.a);
    appendBoxMesh(vertices, triangles, 0.32, 0.46, 1.08, 0.14, 0.14, 0.2, pal.a);
    appendPyramidOrPrism(vertices, triangles, 0, 0.48, -1.1, 0.34, 0.55, 5, pal.a, false);
  } else if (archetype === 'crystal') {
    appendPyramidOrPrism(vertices, triangles, 0, 1.05, 0, 0.48, 1.05, 6, pal.a, true);
    appendPyramidOrPrism(vertices, triangles, -0.45, 0.65, 0.15, 0.22, 0.55, 5, pal.c, true);
    appendPyramidOrPrism(vertices, triangles, 0.42, 0.72, -0.18, 0.2, 0.48, 5, pal.p, true);
    appendPyramidOrPrism(vertices, triangles, 0, 0.48, 0.46, 0.16, 0.36, 4, pal.p, true);
  } else {
    appendBoxMesh(vertices, triangles, 0, 0.55, 0, 0.55, 0.55, 0.55, pal.p);
    appendBoxMesh(vertices, triangles, 0, 1.14, 0, 0.6, 0.08, 0.6, pal.c);
    appendPyramidOrPrism(vertices, triangles, 0, 1.25, 0, 0.22, 0.36, 4, pal.a, true);
  }

  const triBudgetLimit =
    archetype === 'character' ? SPACE3D_CONSTANTS.CHAR_TRIS_LIMIT : SPACE3D_CONSTANTS.PROP_TRIS_LIMIT;
  const clampedTriangles = triangles.slice(0, triBudgetLimit);
  const lod0 = clampedTriangles.length;
  const lod1 = Math.max(12, Math.round(lod0 * 0.45));
  const lod2 = Math.min(12, lod0);

  // Simulated 60K AI diffusion source -> automatic decimation into Itel A70 runtime budget
  const simulatedHighPolySource = boxOnly12Tris
    ? 12
    : Math.min(
        SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS,
        Math.round(18000 + rnd() * 42000)
      );
  const conversion: Mesh3DRuntimeConversion = {
    pipelineTris: simulatedHighPolySource,
    pipelineMaxTris: SPACE3D_CONSTANTS.PIPELINE_MAX_TRIS,
    itelRuntimeTris: lod0,
    itelBudgetLimit: triBudgetLimit,
    autoConvertedForA70: true,
    decimationRatio: Number((lod0 / Math.max(1, simulatedHighPolySource)).toFixed(4)),
    sourceKind: repoPluginId === 'gh_tripo_sr' || repoPluginId === 'gh_hunyuan_3d' || repoPluginId === 'gh_openlrm' ? 'github-pipeline' : 'prompt',
    shaderMode: repoPluginId === 'gh_hunyuan_3d' ? 'ToonCel_2Tone' : 'ForwardMobile_LambertFog',
  };

  return {
    seed: combinedSeed,
    prompt: cleanPrompt,
    title: cleanPrompt.slice(0, 32),
    archetype,
    shaderTag: 'ForwardMobile_LambertFog',
    atlasBudget: '1024x1024 ASTC-6x6 (1 active)',
    blobShadow: true,
    vertices,
    triangles: clampedTriangles,
    lodCounts: { lod0, lod1, lod2 },
    triBudgetLimit,
    drawCallsEst: boxOnly12Tris ? 1 : 2,
    repoPluginId,
    objText: buildObjText(cleanPrompt.slice(0, 24), vertices, clampedTriangles),
    gltfJson: buildMinimalGltfJson(cleanPrompt.slice(0, 24), vertices, clampedTriangles),
    conversion,
  };
}

/**
 * Generates a cohesive multi-layer Scene / Environment backdrop spec for Generator Image.
 */
export function generateSceneBackdropAsset(
  seed: number,
  prompt: string,
  styleId: ArtStyleId = 'anime',
  cameraPerspective: PerspectiveConnectorId = '2_5d_parallax',
  modelId: GeneratorModelId = 'mungil-zero-gc',
  weather: WeatherKind = 'Cerah'
): GeneratedSceneAssetSpec {
  const combinedSeed = (seed ^ hashPrompt(`${prompt}:${styleId}:${cameraPerspective}:${modelId}`)) >>> 0;
  const rnd = createPrng(combinedSeed);
  const spec = getStyleSpec(styleId);

  const layers = [0, 1, 2].map((idx) => {
    const base = 36 + idx * 18;
    const ridgeHeights = Array.from({ length: 12 }, (_, step) =>
      Math.round(base + Math.sin(step * 0.7 + rnd() * 2.4) * (14 - idx * 3) + rnd() * 12)
    );
    return {
      name: idx === 0 ? 'Far Skyline' : idx === 1 ? 'Mid Ruins' : 'Foreground Path',
      depth: Number((0.25 + idx * 0.35).toFixed(2)),
      ridgeHeights,
    };
  });

  return {
    seed: combinedSeed,
    prompt: prompt.trim() || 'Ancient Floating Dawn Citadel',
    title: `${(prompt.trim() || 'Dawn Scene').slice(0, 26)}`,
    styleId,
    cameraPerspective,
    modelId,
    weather,
    palette: [spec.palette[0], spec.palette[1], spec.palette[2], spec.palette[6], spec.palette[7]],
    layers,
    propsCount: Math.round(4 + rnd() * 8),
  };
}

/**
 * Generates a styled Game UI Screen & HUD layout asset for Generator Image.
 */
export function generateUiScreenAsset(
  seed: number,
  prompt: string,
  styleId: ArtStyleId = 'anime',
  modelId: GeneratorModelId = 'mungil-zero-gc'
): GeneratedUiScreenAssetSpec {
  const combinedSeed = (seed ^ hashPrompt(`ui:${prompt}:${styleId}:${modelId}`)) >>> 0;
  const spec = getStyleSpec(styleId);
  const lower = prompt.toLowerCase();
  const explicitUiConstraint =
    /\b(?:hud|ui|interface|menu|heads-up display|square|rounded|radius)\b|antarmuka|tampilan|sudut/i.test(lower);
  const hideHud =
    /\b(?:no|without)\s+(?:hud|ui|interface|heads-up display)\b|tanpa\s+(?:hud|ui|antarmuka)/i.test(lower);
  // Randomize only unpinned presentation details. Explicit UI requests keep the
  // stable baseline layout; "no HUD" is an exclusion, not a style preference.
  const variationIndex = explicitUiConstraint ? 0 : (combinedSeed >>> 0) % 4;
  const positionSets: Array<Array<[number, number]>> = [
    [[4, 6], [4, 18], [82, 78], [82, 6]],
    [[6, 6], [6, 20], [80, 76], [80, 6]],
    [[4, 8], [4, 22], [82, 74], [82, 8]],
    [[6, 8], [6, 22], [80, 74], [80, 8]],
  ];
  const positions = positionSets[variationIndex];
  const paletteIndex = (offset: number) => (offset + variationIndex) % spec.palette.length;
  const radiusDelta = [0, -2, 2, 4][variationIndex];
  const hudElements: GeneratedUiScreenAssetSpec['hudElements'] = hideHud
    ? []
    : [
        { label: 'Vitality & Energy', kind: 'bar', xPct: positions[0][0], yPct: positions[0][1] },
        { label: 'Shard Objective', kind: 'counter', xPct: positions[1][0], yPct: positions[1][1] },
        { label: 'Active Skill', kind: 'slot', xPct: positions[2][0], yPct: positions[2][1] },
        { label: 'Zone Radar', kind: 'radar', xPct: positions[3][0], yPct: positions[3][1] },
      ];
  return {
    seed: combinedSeed,
    prompt: prompt.trim() || 'Minimalist Action RPG HUD',
    title: `${(prompt.trim() || 'Game HUD').slice(0, 24)} UI`,
    styleId,
    modelId,
    themeBg: spec.palette[paletteIndex(0)],
    surfaceBg: spec.palette[paletteIndex(8)],
    accentColor: spec.palette[paletteIndex(6)],
    textColor: spec.palette[9],
    radiusPx: Math.max(2, spec.uiRadius + radiusDelta),
    hudElements,
  };
}

/**
 * InstaPlay / Claude / Grok-Grade Complete Playable Game Generator.
 * Produces an end-to-end game blueprint synchronized with all selected prompt traits + BGM.
 */
export function generateCompleteGameBlueprint(
  seed: number,
  prompt: string,
  preferredRepoId?: string,
  traitsOverride?: Partial<PromptGenerationTraits>
): GeneratedGameBlueprintSpec {
  const specV2 = parseGamePromptIntentV2(prompt, traitsOverride);
  const mergedTraits: PromptGenerationTraits = {
    ...specV2.traits,
    ...traitsOverride,
  };
  const cleanPrompt = specV2.prompt;
  const combinedSeed = (seed ^ specV2.seed) >>> 0;
  const moveCfg = getMovementConfig(mergedTraits.movementStyle);
  const behaviorCfg = getBehaviorConfig(mergedTraits.behaviorStyle);

  let matchedGenre = GENRE_TEMPLATES.find((g) => g.id === specV2.genreId) ?? GENRE_TEMPLATES[0];
  let connectorId: PerspectiveConnectorId = mergedTraits.cameraPerspective;
  let cameraPreset: Camera3DPresetId = 'follow_3_4';
  let hybridMode: HybridRender5Mode = 'hybrid_2_5d_billboard';

  if (connectorId === 'isometric' || connectorId === 'hexagonal') {
    cameraPreset = 'iso_fixed';
    hybridMode = 'isometric_painter';
    if (matchedGenre.id === 'platformer') {
      matchedGenre = GENRE_TEMPLATES.find((g) => g.id === 'rpg') ?? matchedGenre;
    }
  } else if (connectorId === 'fake_3d_raycast' || connectorId === 'first_person') {
    cameraPreset = 'fps_raycast';
    hybridMode = 'raycast_pseudo3d';
    if (matchedGenre.id === 'platformer') {
      matchedGenre = GENRE_TEMPLATES.find((g) => g.id === 'roguelike') ?? matchedGenre;
    }
  } else if (connectorId === 'third_person') {
    cameraPreset = 'follow_3_4';
    hybridMode = 'mode7_voxel';
  } else if (connectorId === 'pseudo_3d_zstack') {
    cameraPreset = 'follow_3_4';
    hybridMode = 'real_3d_lowpoly';
  } else if (connectorId === 'top_down') {
    cameraPreset = 'follow_3_4';
    hybridMode = 'hybrid_2_5d_billboard';
    if (matchedGenre.id === 'platformer') {
      matchedGenre = GENRE_TEMPLATES.find((g) => g.id === 'roguelike') ?? matchedGenre;
    }
  }

  const low = cleanPrompt.toLowerCase();
  const aiMode: AiPlayMode =
    low.includes('auto') || low.includes('bot') || low.includes('sendiri')
      ? 'autopilot'
      : low.includes('solo')
        ? 'off'
        : 'coop';

  const preferredPlugin = preferredRepoId
    ? CURATED_GITHUB_PLUGINS.find((p) => p.id === preferredRepoId)
    : undefined;
  if (preferredPlugin) {
    hybridMode = preferredPlugin.recommendedHybridMode;
    cameraPreset = preferredPlugin.recommendedCamera;
  }

  const matchingRepos = CURATED_GITHUB_PLUGINS.filter(
    (r) => r.recommendedHybridMode === hybridMode || r.supportedPerspectives.includes(connectorId)
  )
    .slice(0, 3)
    .map((r) => r.repo);
  if (preferredPlugin && !matchingRepos.includes(preferredPlugin.repo)) {
    matchingRepos.unshift(preferredPlugin.repo);
  }

  const title = specV2.title;
  const meshBudgetChar = 108;
  const propBoxTris = 12;
  const drawCallsEst = hybridMode === 'real_3d_lowpoly' ? 22 : 16;

  const scale: GeneratedTrackSpec['scale'] =
    specV2.mood === 'tense' ? 'phrygian' : specV2.mood === 'kinetic' || specV2.mood === 'mystic' ? 'dorian' : 'pentatonic';
  const bgmTrack = generateMusicTrack(combinedSeed, scale, specV2.bpm, mergedTraits.modelId, specV2.mood);
  const racingPrototype = matchedGenre.id === 'racing';
  const questProfiles: Record<string, Array<{ name: string; objective: string }>> = {
    platformer: [
      { name: 'First Leap', objective: 'Reach the first safe platform and learn the movement controls.' },
      { name: 'Obstacle Course', objective: 'Cross the obstacle route and reach the checkpoint.' },
      { name: 'Final Gate', objective: 'Navigate the final platform sequence and reach the exit.' },
    ],
    rpg: [
      { name: 'First Contract', objective: 'Reach the quest marker and complete the opening objective.' },
      { name: 'Lost Relic', objective: 'Navigate the second area and interact with the required objective.' },
      { name: 'Final Chapter', objective: 'Complete the final objective and reach the chapter exit.' },
    ],
    metroidvania: [
      { name: 'Sealed Passage', objective: 'Explore the opening route and locate the blocked passage.' },
      { name: 'New Route', objective: 'Reach the marked ability gate; persistent ability unlocks require a supported runtime.' },
      { name: 'Ancient Core', objective: 'Reach the final chamber and complete its encounter.' },
    ],
    racing: [
      { name: 'Sprint', objective: 'Complete the three-lane sprint, avoid road hazards, and cross the finish gate.' },
      { name: 'Checkpoint Run', objective: 'Pass each checkpoint while avoiding denser traffic and lane obstacles.' },
      { name: 'Final Lap', objective: 'Complete the final high-speed obstacle sequence and reach the finish gate.' },
    ],
    shooter: [
      { name: 'First Contact', objective: 'Clear the opening target wave and reach the next sector.' },
      { name: 'Crossfire', objective: 'Avoid the incoming attack pattern and clear the second wave.' },
      { name: 'Final Assault', objective: 'Survive the final wave and complete the stage objective.' },
    ],
    bullet_hell: [
      { name: 'Pattern Trial', objective: 'Read and evade the first projectile pattern.' },
      { name: 'Spiral Storm', objective: 'Navigate the denser projectile sequence without leaving the safe area.' },
      { name: 'Final Barrage', objective: 'Survive the final bounded pattern and reach the stage clear state.' },
    ],
    roguelike: [
      { name: 'First Descent', objective: 'Enter the first seeded encounter area and reach its exit.' },
      { name: 'Risk Room', objective: 'Complete the second encounter; persistent run-state features require a supported runtime.' },
      { name: 'Final Chamber', objective: 'Complete the final encounter and finish the seeded run.' },
    ],
    survival: [
      { name: 'First Night', objective: 'Reach the first safe point and avoid the opening hazards.' },
      { name: 'Supply Route', objective: 'Navigate the next area and reach the marked supply objective.' },
      { name: 'Dawn Hold', objective: 'Survive the final hazard sequence and reach the safe exit.' },
    ],
    fighter: [
      { name: 'Opening Round', objective: 'Learn the attack and defense actions and complete the first round.' },
      { name: 'Rival Clash', objective: 'Read the opponent pattern and win the second round.' },
      { name: 'Final Bout', objective: 'Complete the final round and reach the match result.' },
    ],
    puzzle: [
      { name: 'Warm-up', objective: 'Solve the opening board using its stated interaction rule.' },
      { name: 'Mechanism', objective: 'Solve the multi-step board and activate its required targets.' },
      { name: 'Final Logic', objective: 'Complete the final puzzle condition and reach the solved state.' },
    ],
    visual_novel: [
      { name: 'Opening Chapter', objective: 'Read the opening scene and reach the first choice.' },
      { name: 'Branching Choice', objective: 'Select a dialogue option and follow its story branch.' },
      { name: 'Ending Route', objective: 'Reach the final scene; persistent branching story state requires a supported runtime.' },
    ],
    tower_defense: [
      { name: 'First Wave', objective: 'Place the opening defense and stop the first enemy wave.' },
      { name: 'Pressure Wave', objective: 'Manage the next wave and protect the objective.' },
      { name: 'Final Siege', objective: 'Survive the final wave and keep the objective intact.' },
    ],
    idle: [
      { name: 'First Milestone', objective: 'Activate the first producer and reach the initial resource target.' },
      { name: 'Upgrade Loop', objective: 'Reach the next milestone using the available upgrade action.' },
      { name: 'Prestige Goal', objective: 'Complete the final milestone; offline progression requires a supported runtime.' },
    ],
    rhythm: [
      { name: 'Warm-up Track', objective: 'Complete the opening beat sequence and establish a score.' },
      { name: 'Tempo Shift', objective: 'Complete the next chart while maintaining timing accuracy.' },
      { name: 'Final Chart', objective: 'Finish the final chart and reach the results state.' },
    ],
    ai_arena: [
      { name: 'Team Trial', objective: 'Complete the first local arena encounter.' },
      { name: 'Arena Escalation', objective: 'Survive the next local wave and reach the checkpoint.' },
      { name: 'Final Wave', objective: 'Complete the final local arena challenge; online co-op is not connected.' },
    ],
  };
  const defaultQuestProfile = [
    { name: 'Opening', objective: `Use ${mergedTraits.skillStyle.replace('_', ' ')} and complete the opening objective.` },
    { name: 'Challenge', objective: 'Complete the second-stage objective and navigate its challenge.' },
    { name: 'Finale', objective: `Complete the final challenge with ${behaviorCfg.label} behavior and reach the exit.` },
  ];
  const levelQuests = (questProfiles[matchedGenre.id] ?? defaultQuestProfile).map((quest, index) => ({
    level: (index + 1) as 1 | 2 | 3,
    title: `${title}: ${quest.name}`,
    objective: quest.objective,
  }));
  const prefabs = racingPrototype
    ? [
        { name: 'Racer_Avatar', role: 'Mode-7 three-lane runner player representation', triCount: 96, collider: 'Lane AABB' },
        { name: 'Road_Hazard', role: 'Traffic / obstacle marker with bounded lane collision', triCount: 24, collider: 'Lane AABB' },
        { name: 'Track_Gate', role: 'Checkpoint and finish marker', triCount: 12, collider: 'Trigger AABB' },
      ]
    : [
        { name: `Hero_${mergedTraits.hairStyle}`, role: `${moveCfg.label} + ${mergedTraits.skillStyle}`, triCount: meshBudgetChar, collider: 'Box 28x44' },
        { name: `Enemy_${mergedTraits.behaviorStyle}`, role: '15Hz AI + Telegraph + Attack Token', triCount: 72, collider: 'Circle r=16' },
        { name: 'Environment_Box_Prop', role: 'Instanced crate/pillar + Blob shadow', triCount: propBoxTris, collider: 'Static AABB' },
      ];
  const rules = racingPrototype
    ? []
    : [
        { condition: 'ON_SHARD_COLLECT' as const, action: 'ADD_SCORE_25' as const },
        { condition: 'ON_LOW_HP' as const, action: 'HEAL_15' as const },
        { condition: 'ON_SWITCH_ALL' as const, action: 'OPEN_GATE' as const },
      ];

  return {
    seed: combinedSeed,
    prompt: cleanPrompt,
    title,
    genreId: matchedGenre.id,
    simKind: matchedGenre.simKind,
    renderMode: hybridMode === 'real_3d_lowpoly' || hybridMode === 'raycast_pseudo3d' ? '3D Ringan' : matchedGenre.renderMode,
    physicsMode: matchedGenre.physicsMode,
    connectorId,
    cameraPreset,
    hybridMode,
    aiMode,
    styleId: mergedTraits.artStyleId,
    speedMul: Number((matchedGenre.speedMul * moveCfg.speedMult).toFixed(2)),
    gravityMul: Number((matchedGenre.gravityMul * moveCfg.gravityMult).toFixed(2)),
    levelQuests,
    prefabs,
    rules,
    bytecodeScript: `SET ${combinedSeed % 50}\nADD 15\nSAY 1\nSPAWN 2\nPLAY 1\nEND`,
    repoStack: matchingRepos.length > 0 ? matchingRepos : ['axmolengine/axmol', 'mcp-game-deck/mcp-game-deck'],
    budgetReport: {
      targetFps: 30,
      drawCallsEst,
      trisEst: meshBudgetChar + 72 * 5 + propBoxTris * 8,
      ramMbEst: 24,
      // Physical-device budget status is unknown until measured on target hardware.
      passesA70: false,
    },
    traits: mergedTraits,
    sacredRules: specV2.sacredRules,
    bgmTrack,
  };
}


