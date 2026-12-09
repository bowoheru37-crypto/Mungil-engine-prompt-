import type {
  ArtStyleId,
  BehaviorStyleId,
  GeneratorModelId,
  HairStyleId,
  MovementStyleId,
  PerspectiveConnectorId,
  PromptGenerationTraits,
  SkillStyleId,
} from './types.ts';

export const GENERATOR_MODEL_OPTIONS: Array<{
  id: GeneratorModelId;
  label: string;
  specialty: string;
  paletteShift: number;
}> = [
  { id: 'mungil-zero-gc', label: 'Mungil Zero-GC V7', specialty: 'Balanced Itel A70 mobile runtime & sharp silhouettes', paletteShift: 0 },
  { id: 'pixel-forge-v7', label: 'Pixel Forge V7', specialty: 'Crisp quantized grids, retro dithering & chiptune tracks', paletteShift: 1 },
  { id: 'tripo-lowpoly', label: 'Tripo Low-Poly 3D', specialty: 'Faceted 3D-Stack topology & <=800 tris decimation', paletteShift: 2 },
  { id: 'wan-motion-2d3d', label: 'Wan Motion 2D/3D', specialty: 'Dynamic camera keyframes, kinetic trails & VFX loops', paletteShift: 3 },
  { id: 'lyria-tracker-synth', label: 'Lyria Tracker Synth', specialty: 'Harmonic scales, BPM-locked audio & expressive voice curves', paletteShift: 4 },
  { id: 'gemini-hybrid', label: 'Gemini Hybrid Studio', specialty: 'Cohesive cross-modal Image + Music + Video synchronization', paletteShift: 5 },
  { id: 'openrouter-hybrid', label: 'OpenRouter Multi-LLM', specialty: 'Cross-provider structured GDD & prompt routing via OpenRouter', paletteShift: 6 },
  { id: 'meta-muse-studio', label: 'Meta AI Muse Studio', specialty: 'Agentic gameplay choreography & world narrative via Meta AI', paletteShift: 7 },
  { id: 'lmstudio-local-ts', label: 'LM Studio Local (TS)', specialty: 'Private local structured-JSON model inference via LM Studio TS', paletteShift: 8 },
];

export const HAIR_STYLE_OPTIONS: Array<{ id: HairStyleId; label: string; cue: string }> = [
  { id: 'spiky', label: 'Spiky Crest', cue: 'Sharp anime spikes & bold silhouette' },
  { id: 'ponytail', label: 'High Ponytail', cue: 'Dynamic flowing rear tail in motion' },
  { id: 'bob', label: 'Classic Bob', cue: 'Clean rounded frame with side locks' },
  { id: 'twin_tails', label: 'Twin Tails', cue: 'Dual symmetrical energy tails' },
  { id: 'hooded_crown', label: 'Hooded Crown', cue: 'Shadowed cowl with glowing crest trim' },
  { id: 'afro_halo', label: 'Voluminous Crown', cue: 'Bold rounded silhouette with luminous rim' },
  { id: 'long_flowing', label: 'Long Flowing', cue: 'Sweeping multi-strand trailing mane' },
];

export const MOVEMENT_STYLE_OPTIONS: Array<{
  id: MovementStyleId;
  label: string;
  speedMult: number;
  jumpMult: number;
  gravityMult: number;
  dashCooldownMult: number;
  cue: string;
}> = [
  { id: 'agile_dash', label: 'Agile Dash', speedMult: 1.18, jumpMult: 1.04, gravityMult: 0.96, dashCooldownMult: 0.72, cue: 'Fast sprint + rapid dash recovery' },
  { id: 'heavy_march', label: 'Heavy March', speedMult: 0.86, jumpMult: 0.92, gravityMult: 1.16, dashCooldownMult: 1.15, cue: 'Grounded tank weight + firm knockback poise' },
  { id: 'acrobatic_flip', label: 'Acrobatic Leap', speedMult: 1.08, jumpMult: 1.2, gravityMult: 0.88, dashCooldownMult: 0.88, cue: 'High arc jump + air agility' },
  { id: 'hover_glide', label: 'Hover Glide', speedMult: 1.04, jumpMult: 1.06, gravityMult: 0.68, dashCooldownMult: 0.85, cue: 'Low-gravity floaty descent' },
  { id: 'stealth_step', label: 'Stealth Step', speedMult: 1.24, jumpMult: 1.0, gravityMult: 1.0, dashCooldownMult: 0.65, cue: 'Silent swift stride + frequent evasive blink' },
];

export const SKILL_STYLE_OPTIONS: Array<{
  id: SkillStyleId;
  label: string;
  damageMult: number;
  firesProjectile: boolean;
  projectileSpeed: number;
  projectileCount: number;
  projectileRadius: number;
  cue: string;
}> = [
  { id: 'light_slash', label: 'Light Blade Slash', damageMult: 1.15, firesProjectile: false, projectileSpeed: 0, projectileCount: 0, projectileRadius: 0, cue: 'Wide melee arc + crisp 3-hit combo' },
  { id: 'arcane_orb', label: 'Arcane Energy Orb', damageMult: 1.05, firesProjectile: true, projectileSpeed: 330, projectileCount: 1, projectileRadius: 8, cue: 'Launches piercing glowing energy sphere' },
  { id: 'rapid_kunai', label: 'Rapid Fan Kunai', damageMult: 0.72, firesProjectile: true, projectileSpeed: 460, projectileCount: 3, projectileRadius: 4, cue: 'Triple high-velocity fan spread' },
  { id: 'meteor_slam', label: 'Meteor Shockwave', damageMult: 1.38, firesProjectile: true, projectileSpeed: 240, projectileCount: 2, projectileRadius: 7, cue: 'Heavy slam + twin ground shockwaves' },
  { id: 'sonic_wave', label: 'Sonic Resonance', damageMult: 1.0, firesProjectile: true, projectileSpeed: 390, projectileCount: 1, projectileRadius: 10, cue: 'Wide soundwave pulse synced to beat' },
];

export const BEHAVIOR_STYLE_OPTIONS: Array<{
  id: BehaviorStyleId;
  label: string;
  enemyAggroMult: number;
  enemySpeedMult: number;
  parryWindowBonusSec: number;
  cue: string;
}> = [
  { id: 'balanced', label: 'Balanced Duel', enemyAggroMult: 1.0, enemySpeedMult: 1.0, parryWindowBonusSec: 0, cue: 'Fair pacing, readable enemy telegraphs' },
  { id: 'aggressive', label: 'Aggressive Rush', enemyAggroMult: 1.32, enemySpeedMult: 1.2, parryWindowBonusSec: 0, cue: 'Relentless pursuit & faster enemy cooldowns' },
  { id: 'tactical_parry', label: 'Tactical Counter', enemyAggroMult: 1.05, enemySpeedMult: 0.96, parryWindowBonusSec: 0.14, cue: 'Extended parry timing + deliberate enemy strikes' },
  { id: 'defensive_guardian', label: 'Guardian Hold', enemyAggroMult: 0.85, enemySpeedMult: 0.86, parryWindowBonusSec: 0.08, cue: 'Disciplined zone defense + sturdy guard' },
  { id: 'chaotic_swarm', label: 'Chaotic Swarm', enemyAggroMult: 1.24, enemySpeedMult: 1.26, parryWindowBonusSec: 0.04, cue: 'Unpredictable flanks & brisk tempo' },
];

export const CAMERA_PERSPECTIVE_OPTIONS: Array<{
  id: PerspectiveConnectorId;
  label: string;
  cue: string;
}> = [
  { id: '2_5d_parallax', label: '2.5D Parallax Side', cue: 'Layered foreground/midground depth scroll' },
  { id: 'isometric', label: 'Isometric 2.5D', cue: 'Diagonal diamond projection & elevation sorting' },
  { id: 'hexagonal', label: 'Hexagonal Tactical 2.5D', cue: 'Hex-grid spatial depth projection' },
  { id: 'top_down', label: 'Top-Down 8-Way', cue: 'Free overhead arena navigation' },
  { id: 'pseudo_3d_zstack', label: '3D-Stack Character', cue: 'Multi-slice volumetric hero + depth camera' },
  { id: 'fake_3d_raycast', label: 'Fake 3D Raycast', cue: 'DDA corridor column raycast depth projection' },
  { id: 'first_person', label: 'First-Person 3D View', cue: 'Cockpit/FPS depth reticle perspective' },
  { id: 'third_person', label: 'Mode-7 / Chase 3/4', cue: 'Tilted chase horizon perspective' },
  { id: '2d_side_h', label: 'Classic 2D Side', cue: 'Clean horizontal pixel platformer framing' },
  { id: '2d_side_v', label: 'Vertical 2D Spire', cue: 'Vertical climb & aerial arcade ascent framing' },
];

export const ART_STYLE_SHORT_OPTIONS: Array<{ id: ArtStyleId; label: string }> = [
  { id: 'pixel', label: 'Pixel Art' },
  { id: 'anime', label: 'Anime Cel' },
  { id: 'cyberpunk', label: 'Cyberpunk' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'watercolor', label: 'Watercolor' },
  { id: 'dark', label: 'Dark Fantasy' },
  { id: 'retro', label: 'Retro CRT' },
  { id: 'clay', label: 'Clay Low-Poly' },
  { id: 'vector', label: 'Clean Vector' },
  { id: 'flat', label: 'Modern Flat' },
  { id: 'realistis', label: 'Painted 2.5D' },
  { id: 'raycast', label: 'Corridor 3D' },
];

export const DEFAULT_PROMPT_TRAITS: PromptGenerationTraits = {
  modelId: 'mungil-zero-gc',
  artStyleId: 'anime',
  cameraPerspective: '2_5d_parallax',
  hairStyle: 'spiky',
  movementStyle: 'agile_dash',
  skillStyle: 'light_slash',
  behaviorStyle: 'balanced',
};

export const PROMPT_SCENARIO_PRESETS: Array<{
  id: string;
  label: string;
  prompt: string;
  traits: Partial<PromptGenerationTraits>;
}> = [
  {
    id: 'sky_blade',
    label: 'Anime Sky Blade',
    prompt: 'Anime guardian heroine with twin tails dashing across floating dawn ruins with arcane blade combos and bright heroic synth music',
    traits: {
      modelId: 'gemini-hybrid',
      artStyleId: 'anime',
      cameraPerspective: '2_5d_parallax',
      hairStyle: 'twin_tails',
      movementStyle: 'agile_dash',
      skillStyle: 'light_slash',
      behaviorStyle: 'tactical_parry',
    },
  },
  {
    id: 'cyber_courier',
    label: 'Cyber Isometric Run',
    prompt: 'Cyberpunk neon courier in an isometric rain city firing rapid fan kunai against aggressive drone swarms',
    traits: {
      modelId: 'tripo-lowpoly',
      artStyleId: 'cyberpunk',
      cameraPerspective: 'isometric',
      hairStyle: 'ponytail',
      movementStyle: 'stealth_step',
      skillStyle: 'rapid_kunai',
      behaviorStyle: 'aggressive',
    },
  },
  {
    id: 'obsidian_mage',
    label: 'Dark Citadel Mage',
    prompt: 'Dark fantasy hooded mage gliding through cursed obsidian towers casting luminous arcane orbs with tense phrygian soundtrack',
    traits: {
      modelId: 'wan-motion-2d3d',
      artStyleId: 'dark',
      cameraPerspective: 'pseudo_3d_zstack',
      hairStyle: 'hooded_crown',
      movementStyle: 'hover_glide',
      skillStyle: 'arcane_orb',
      behaviorStyle: 'defensive_guardian',
    },
  },
  {
    id: 'pixel_paladin',
    label: 'Retro Pixel Knight',
    prompt: 'Retro 16-bit armored knight with heavy march smashing storm monoliths using meteor shockwaves and chiptune drums',
    traits: {
      modelId: 'pixel-forge-v7',
      artStyleId: 'pixel',
      cameraPerspective: '2d_side_h',
      hairStyle: 'spiky',
      movementStyle: 'heavy_march',
      skillStyle: 'meteor_slam',
      behaviorStyle: 'balanced',
    },
  },
];

export function getMovementConfig(id?: MovementStyleId) {
  return MOVEMENT_STYLE_OPTIONS.find((m) => m.id === id) ?? MOVEMENT_STYLE_OPTIONS[0];
}

export function getSkillConfig(id?: SkillStyleId) {
  return SKILL_STYLE_OPTIONS.find((s) => s.id === id) ?? SKILL_STYLE_OPTIONS[0];
}

export function getBehaviorConfig(id?: BehaviorStyleId) {
  return BEHAVIOR_STYLE_OPTIONS.find((b) => b.id === id) ?? BEHAVIOR_STYLE_OPTIONS[2];
}
