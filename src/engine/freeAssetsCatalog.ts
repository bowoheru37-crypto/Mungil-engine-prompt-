/**
 * Curated Self-Contained CC0 / Permissive Free Game Assets Catalog (Mungil Engine V7).
 * Modeled after Kenney CC0, Quaternius Universal Base Characters CC0, KayKit CC0,
 * OpenGameArt CC0, and Mixamo Biped Rig naming standards.
 *
 * 100% deterministic & offline-safe (0 external HTTP 404 fetches).
 * Every entry synthesizes ready-to-use Pixel Sprites, crisp 2D Vector SVG portraits,
 * or Anatomical 3D Humanoid / Prop .GLB binary models on demand.
 */

import { generateCharacter, generateImageSpriteFromPrompt, generateMesh3DFromPrompt } from './generators.ts';
import { buildGlbBinary } from './mediaProcessors.ts';
import type {
  FreeAssetCategory,
  FreeAssetEntry,
  GeneratedCharacterSpec,
  GeneratedImageSpriteSpec,
  GeneratedMesh3DSpec,
  PromptGenerationTraits,
} from './types.ts';

export const FREE_ASSET_CATALOG: FreeAssetEntry[] = [
  {
    id: 'quaternius_glb_knight',
    title: 'Dawn Paladin Human (3D GLB)',
    sourcePack: 'Quaternius CC0',
    license: 'CC0-1.0',
    category: '3d_glb',
    dimension: '3D',
    archetype: 'character',
    triEstimate: 540,
    tags: ['human', 'knight', 'paladin', '3d', 'glb', 'mixamo', 'armor', 'sword'],
    palette: ['#2563eb', '#1e293b', '#facc15', '#cbd5e1'],
    summary: 'Anatomical 7.5-head A-pose knight humanoid rigged for Mixamo/Three.js under 800 tris.',
    rigStandard: 'Mixamo Biped (Hips->Spine->Chest->Head + Limbs)',
  },
  {
    id: 'quaternius_glb_cyber_runner',
    title: 'Neon Cyber Runner Human (3D GLB)',
    sourcePack: 'Mixamo Biped',
    license: 'CC0-1.0',
    category: '3d_glb',
    dimension: '3D',
    archetype: 'character',
    triEstimate: 510,
    tags: ['human', 'cyberpunk', 'runner', '3d', 'glb', 'sci-fi', 'katana', 'dash'],
    palette: ['#0ea5e9', '#0f172a', '#22d3ee', '#f43f5e'],
    summary: 'Sleek futuristic human runner with visor eyes, katana blade, and articulated legs.',
    rigStandard: 'Mixamo Biped (Hips->Spine->Chest->Head + Limbs)',
  },
  {
    id: 'quaternius_glb_arcane_mage',
    title: 'Arcane Starlight Mage (3D GLB)',
    sourcePack: 'Quaternius CC0',
    license: 'CC0-1.0',
    category: '3d_glb',
    dimension: '3D',
    archetype: 'character',
    triEstimate: 560,
    tags: ['human', 'mage', 'wizard', 'staff', 'magic', '3d', 'glb', 'fantasy'],
    palette: ['#7c3aed', '#1e1b4b', '#38bdf8', '#fde047'],
    summary: 'Robed human spellcaster with pointed wizard hat, flowing cape, and crystal staff.',
    rigStandard: 'Mixamo Biped (Hips->Spine->Chest->Head + Limbs)',
  },
  {
    id: 'quaternius_glb_forest_ranger',
    title: 'Emerald Woodland Scout (3D GLB)',
    sourcePack: 'Quaternius CC0',
    license: 'CC0-1.0',
    category: '3d_glb',
    dimension: '3D',
    archetype: 'character',
    triEstimate: 500,
    tags: ['human', 'ranger', 'archer', 'forest', '3d', 'glb', 'ponytail'],
    palette: ['#10b981', '#14532d', '#fde047', '#92400e'],
    summary: 'Agile human ranger with ponytail silhouette, cloak, and lightweight field gear.',
    rigStandard: 'Mixamo Biped (Hips->Spine->Chest->Head + Limbs)',
  },
  {
    id: 'kaykit_glb_dungeon_crystal',
    title: 'Sanctum Relic Crystal (3D GLB)',
    sourcePack: 'KayKit CC0',
    license: 'CC0-1.0',
    category: '3d_glb',
    dimension: '3D',
    archetype: 'crystal',
    triEstimate: 96,
    tags: ['crystal', 'gem', 'relic', 'prop', '3d', 'glb', 'dungeon'],
    palette: ['#38bdf8', '#0284c7', '#e0f2fe', '#0f172a'],
    summary: 'Low-poly faceted mana crystal cluster ready for Itel A70 prop instancing.',
  },
  {
    id: 'kenney_glb_citadel_tower',
    title: 'Stone Watchtower Bastion (3D GLB)',
    sourcePack: 'KayKit CC0',
    license: 'CC0-1.0',
    category: '3d_glb',
    dimension: '3D',
    archetype: 'citadel',
    triEstimate: 144,
    tags: ['tower', 'castle', 'citadel', 'prop', '3d', 'glb', 'medieval'],
    palette: ['#64748b', '#334155', '#f59e0b', '#e2e8f0'],
    summary: 'Modular stone turret & spire prop built under 200 triangles.',
  },
  {
    id: 'kenney_svg_vanguard',
    title: 'Vanguard Knight Portrait (2D SVG)',
    sourcePack: 'Kenney CC0',
    license: 'CC0-1.0',
    category: '2d_art',
    dimension: '2D',
    archetype: 'character',
    triEstimate: 0,
    tags: ['2d', 'svg', 'knight', 'hero', 'vector', 'portrait', 'shield'],
    palette: ['#38bdf8', '#1e293b', '#facc15', '#f8fafc'],
    summary: 'Resolution-independent crisp 2D vector knight sprite preserved losslessly in 2D/3D.',
  },
  {
    id: 'oga_svg_valkyrie',
    title: 'Solar Valkyrie Heroine (2D SVG)',
    sourcePack: 'OpenGameArt CC0',
    license: 'CC0-1.0',
    category: '2d_art',
    dimension: '2D',
    archetype: 'character',
    triEstimate: 0,
    tags: ['2d', 'svg', 'anime', 'heroine', 'valkyrie', 'wing', 'vector'],
    palette: ['#f43f5e', '#311042', '#fde047', '#fff1f2'],
    summary: 'Crisp transparent SVG heroine illustration ready for direct 2D & 3D hero equipping.',
  },
  {
    id: 'kenney_pixel_paladin',
    title: 'Tiny Dawn Knight (16x16 Pixel)',
    sourcePack: 'Kenney CC0',
    license: 'CC0-1.0',
    category: 'pixel',
    dimension: '2D',
    archetype: 'character',
    triEstimate: 0,
    tags: ['pixel', 'retro', 'knight', 'platformer', '16x16', 'sprite'],
    palette: ['#3b82f6', '#1e293b', '#facc15', '#f8fafc'],
    summary: 'Classic 16x16 pixel-crisp knight sprite & matching hero armor palette.',
  },
  {
    id: 'oga_pixel_ninja',
    title: 'Shadow Shinobi Sprite (16x16 Pixel)',
    sourcePack: 'OpenGameArt CC0',
    license: 'CC0-1.0',
    category: 'pixel',
    dimension: '2D',
    archetype: 'character',
    triEstimate: 0,
    tags: ['pixel', 'ninja', 'assassin', 'dark', 'retro', 'platformer'],
    palette: ['#6366f1', '#0f172a', '#22d3ee', '#e2e8f0'],
    summary: 'High-contrast retro pixel shinobi with scarf tails and cyber-cyan blade.',
  },
];

function buildSvgDataUrlForEntry(entry: FreeAssetEntry): string {
  const [p, s, a, c] = entry.palette;
  const isValkyrie = entry.id === 'oga_svg_valkyrie';
  const svg = isValkyrie
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
        <path d="M22 66 L6 38 L42 52 Z" fill="${a}" opacity="0.9"/>
        <path d="M106 66 L122 38 L86 52 Z" fill="${a}" opacity="0.9"/>
        <path d="M40 116 L46 66 L82 66 L88 116 Z" fill="${s}"/>
        <path d="M44 64 L84 64 L76 96 L52 96 Z" fill="${p}"/>
        <circle cx="64" cy="40" r="20" fill="#fde2c8"/>
        <path d="M43 38 C43 18 85 18 85 38 L88 54 L76 42 L52 42 L40 54 Z" fill="${p}"/>
        <rect x="54" y="36" width="6" height="7" rx="2" fill="#0f172a"/>
        <rect x="68" y="36" width="6" height="7" rx="2" fill="#0f172a"/>
        <path d="M90 88 L112 28 L116 32 L96 92 Z" fill="${c}" stroke="${a}" stroke-width="2"/>
      </svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
        <rect x="44" y="92" width="14" height="28" rx="4" fill="${s}"/>
        <rect x="70" y="92" width="14" height="28" rx="4" fill="${s}"/>
        <rect x="38" y="56" width="52" height="42" rx="10" fill="${p}"/>
        <rect x="42" y="76" width="44" height="8" fill="${a}"/>
        <circle cx="64" cy="36" r="19" fill="#f3d1b0"/>
        <path d="M44 33 C44 14 84 14 84 33 L84 38 L44 38 Z" fill="${c}"/>
        <rect x="48" y="30" width="32" height="7" rx="3" fill="${a}"/>
        <path d="M22 62 L38 56 L38 92 L22 86 Z" fill="${s}" stroke="${a}" stroke-width="3"/>
        <rect x="94" y="30" width="7" height="58" rx="2" fill="${c}" stroke="${a}" stroke-width="1.5"/>
      </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function filterFreeAssets(category?: FreeAssetCategory | 'all', query = ''): FreeAssetEntry[] {
  const q = query.trim().toLowerCase();
  return FREE_ASSET_CATALOG.filter((item) => {
    if (category && category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    const hay = `${item.title} ${item.sourcePack} ${item.tags.join(' ')} ${item.summary}`.toLowerCase();
    return hay.includes(q);
  });
}

export function matchFreeAssetsForPrompt(
  prompt: string,
  traits: PromptGenerationTraits
): FreeAssetEntry[] {
  const tokens = `${prompt} ${traits.artStyleId} ${traits.cameraPerspective} ${traits.skillStyle}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  return [...FREE_ASSET_CATALOG]
    .map((entry) => {
      let score = 10;
      for (const t of tokens) {
        if (entry.tags.includes(t)) score += 18;
        if (entry.title.toLowerCase().includes(t)) score += 12;
      }
      if (traits.artStyleId === 'pixel' && entry.category === 'pixel') score += 20;
      if ((traits.cameraPerspective === 'third_person' || traits.cameraPerspective === 'pseudo_3d_zstack') && entry.category === '3d_glb') {
        score += 22;
      }
      if (traits.artStyleId === 'vector' && entry.category === '2d_art') score += 18;
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((x) => x.entry);
}

export interface MaterializedFreeAsset {
  entry: FreeAssetEntry;
  character?: GeneratedCharacterSpec;
  sprite?: GeneratedImageSpriteSpec;
  mesh3d?: GeneratedMesh3DSpec;
  glbBytes?: Uint8Array;
  svgDataUrl?: string;
}

/**
 * Generates actual usable game assets (Character spec, Pixel sprite, SVG vector DataURL, or binary .glb)
 * from any FREE_ASSET_CATALOG entry without external network calls.
 */
export function materializeFreeAsset(
  id: string,
  traits?: Partial<PromptGenerationTraits>
): MaterializedFreeAsset {
  const entry = FREE_ASSET_CATALOG.find((e) => e.id === id) ?? FREE_ASSET_CATALOG[0];
  let seed = 404;
  for (let i = 0; i < entry.id.length; i++) {
    seed = ((seed * 31) ^ entry.id.charCodeAt(i)) >>> 0;
  }

  if (entry.category === '3d_glb') {
    if (entry.archetype === 'character') {
      const arch: GeneratedCharacterSpec['archetype'] = entry.id.includes('mage')
        ? 'Mage'
        : entry.id.includes('ranger')
          ? 'Ranger'
          : entry.id.includes('knight')
            ? 'Knight'
            : 'Guardian';
      const baseChar = generateCharacter(seed, '3D-Stack', arch, traits, entry.title);
      const charSpec: GeneratedCharacterSpec = {
        ...baseChar,
        name: entry.title.replace(/\s*\(3D GLB\)/i, ''),
        primaryColor: entry.palette[0],
        secondaryColor: entry.palette[1],
        accentColor: entry.palette[2],
        cloakColor: entry.palette[3],
        hairStyle: entry.id.includes('ranger') ? 'ponytail' : entry.id.includes('mage') ? 'long_flowing' : 'spiky',
        headgear: entry.id.includes('mage') ? 'mage_hat' : entry.id.includes('knight') ? 'knight_visor' : 'none',
        silhouetteTag: `${entry.sourcePack} · ${arch} · 7.5-Head Rig`,
      };
      const mesh3d = generateMesh3DFromPrompt(seed, entry.title, 'character', 'gh_tripo_sr', false);
      const glbBytes = buildGlbBinary(mesh3d);
      return { entry, character: charSpec, mesh3d, glbBytes };
    }
    const mesh3d = generateMesh3DFromPrompt(seed, entry.title, entry.archetype, 'gh_tripo_sr', false);
    const glbBytes = buildGlbBinary(mesh3d);
    return { entry, mesh3d, glbBytes };
  }

  if (entry.category === '2d_art') {
    const svgDataUrl = buildSvgDataUrlForEntry(entry);
    const baseChar = generateCharacter(
      seed,
      '2D',
      entry.id.includes('valkyrie') ? 'Guardian' : 'Knight',
      traits,
      entry.title
    );
    const charSpec: GeneratedCharacterSpec = {
      ...baseChar,
      name: entry.title.replace(/\s*\(2D SVG\)/i, ''),
      primaryColor: entry.palette[0],
      secondaryColor: entry.palette[1],
      accentColor: entry.palette[2],
      cloakColor: entry.palette[3],
      customUploadAvatar: true,
      preserveOriginalGraphics: true,
      originalImageDataUrl: svgDataUrl,
      originalWidth: 128,
      originalHeight: 128,
      silhouetteTag: `${entry.sourcePack} · Lossless Vector 2D`,
    };
    return { entry, character: charSpec, svgDataUrl };
  }

  // Pixel Sprite category
  const sprite = generateImageSpriteFromPrompt(seed, entry.title, 'pixel', traits);
  const arch: GeneratedCharacterSpec['archetype'] = entry.id.includes('ninja') ? 'Ranger' : 'Knight';
  const baseChar = generateCharacter(seed, '2D', arch, traits, entry.title);
  const charSpec: GeneratedCharacterSpec = {
    ...baseChar,
    name: entry.title.replace(/\s*\(16x16 Pixel\)/i, ''),
    primaryColor: entry.palette[0],
    secondaryColor: entry.palette[1],
    accentColor: entry.palette[2],
    cloakColor: entry.palette[3],
    artStyleId: 'pixel',
    cloakStyle: entry.id.includes('ninja') ? 'scarf_tails' : 'flowing_cape',
    headgear: entry.id.includes('ninja') ? 'ninja_mask' : 'knight_visor',
    silhouetteTag: `${entry.sourcePack} · 16x16 Pixel`,
  };
  return { entry, character: charSpec, sprite };
}
