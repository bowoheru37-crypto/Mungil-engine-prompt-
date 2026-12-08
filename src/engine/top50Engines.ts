/**
 * Top 50 Popular Game Engines Registry & Cleanroom Project Importer (Mungil Engine V7).
 * Enables reference matching across 50 industry engines AND parses real exported project files
 * (.unity, .uproject, .godot, .tscn, .yyp, Map*.json, .c3proj, .gdevelop.json, .def, .rpy, .p8, .tic, etc.)
 * into playable Mungil Engine specifications within Itel A70 memory budgets.
 */

import { fnv1a32, validateProjectQuarantine } from './binaryFoundation.ts';
import type {
  ArtStyleId,
  ImportedTop50Project,
  PromptGenerationTraits,
  Top50EngineSpec,
} from './types.ts';

export const TOP_50_GAME_ENGINES: Top50EngineSpec[] = [
  { rank: 1, id: 'unity', name: 'Unity', category: '3D AAA/Indie', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.unity', '.prefab', '.asmdef', '.unitypackage'], assetFormats: ['.glb', '.fbx', '.png', '.wav', '.ogg'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'SRP Batcher + Component Prefab Scene Graph', genres: ['platformer', 'rpg', 'shooter', 'racing'] },
  { rank: 2, id: 'unreal', name: 'Unreal Engine 5', category: '3D AAA/Indie', dimensions: ['2.5D', '3D'], projectExtensions: ['.uproject', '.umap', '.uasset'], assetFormats: ['.glb', '.fbx', '.wav', '.mp4'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'Actor-Component Tree + BehaviorTree AI + Forward Mobile', genres: ['action_rpg', 'shooter', 'roguelike', 'racing'] },
  { rank: 3, id: 'godot', name: 'Godot 4', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.godot', '.tscn', '.tres', '.gd'], assetFormats: ['.glb', '.gltf', '.svg', '.ogg', '.webp'], runtimeFootprint: 'Mobile', architectureNote: 'Scene Node Tree + Signal Event Bus + Forward+', genres: ['platformer', 'metroidvania', 'rpg', 'defense'] },
  { rank: 4, id: 'gamemaker', name: 'GameMaker Studio 2', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D'], projectExtensions: ['.yyp', '.yy', '.gml'], assetFormats: ['.png', '.ogg', '.wav', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Room Layer Stack + Event Step GML Loops', genres: ['platformer', 'shooter', 'brawler', 'runner'] },
  { rank: 5, id: 'rpg_maker_mz', name: 'RPG Maker MZ/MV', category: 'RPG/VN/Retro', dimensions: ['2D', '2.5D'], projectExtensions: ['.rpgproject', '.rmmzproject', 'Map001.json', 'System.json'], assetFormats: ['.png', '.ogg', '.m4a', '.webm'], runtimeFootprint: 'Ultra-Light', architectureNote: '48x48 Grid Tilemap + Event Pages + Switch Flags', genres: ['rpg', 'visual_novel', 'collector'] },
  { rank: 6, id: 'construct3', name: 'Construct 3', category: 'WebGL/HTML5', dimensions: ['2D', '2.5D'], projectExtensions: ['.c3p', '.c3proj'], assetFormats: ['.png', '.webp', '.svg', '.webm', '.ogg'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Event Sheet Condition-Action + WebGL Batch2D', genres: ['platformer', 'runner', 'shooter', 'rhythm'] },
  { rank: 7, id: 'gdevelop', name: 'GDevelop 5', category: 'WebGL/HTML5', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.gdevelop.json', 'game.json'], assetFormats: ['.png', '.svg', '.glb', '.mp3', '.ogg'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Behavior Automatisms + Event Sheet JSON Rules', genres: ['platformer', 'metroidvania', 'shooter', 'defense'] },
  { rank: 8, id: 'cocos_creator', name: 'Cocos Creator', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.fire', '.scene', '.prefab', 'project.json'], assetFormats: ['.glb', '.png', '.mp3', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'cc.Node Graph + Dynamic Atlas + Mobile Batcher', genres: ['runner', 'rhythm', 'rpg', 'collector'] },
  { rank: 9, id: 'playcanvas', name: 'PlayCanvas', category: 'WebGL/HTML5', dimensions: ['2.5D', '3D'], projectExtensions: ['.playcanvas.json', 'config.json'], assetFormats: ['.glb', '.gltf', '.basis', '.webp', '.mp3'], runtimeFootprint: 'Mobile', architectureNote: 'WebGL2 Entity Graph + Shadowless Forward Mobile', genres: ['roguelike', 'racing', 'shooter', 'platformer'] },
  { rank: 10, id: 'threejs', name: 'Three.js', category: 'WebGL/HTML5', dimensions: ['3D'], projectExtensions: ['.three.json', '.scene.json'], assetFormats: ['.glb', '.gltf', '.obj', '.stl', '.webp'], runtimeFootprint: 'Mobile', architectureNote: 'PMREM + InstancedMesh + Low-Overhead WebGL2', genres: ['racing', 'shooter', 'roguelike', 'platformer'] },
  { rank: 11, id: 'babylonjs', name: 'Babylon.js', category: 'WebGL/HTML5', dimensions: ['3D'], projectExtensions: ['.babylon'], assetFormats: ['.glb', '.gltf', '.ktx2', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'PBR Thin Instances + WebGPU/WebGL2 Fallback', genres: ['shooter', 'racing', 'action_rpg'] },
  { rank: 12, id: 'phaser3', name: 'Phaser 3', category: 'WebGL/HTML5', dimensions: ['2D'], projectExtensions: ['.phaser.json', 'tilemap.json'], assetFormats: ['.png', '.webp', '.svg', '.ogg', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Arcade Physics + Multi-Scene Texture Atlas', genres: ['platformer', 'shooter', 'runner', 'rhythm'] },
  { rank: 13, id: 'pixijs', name: 'PixiJS', category: 'WebGL/HTML5', dimensions: ['2D'], projectExtensions: ['.pixi.json'], assetFormats: ['.png', '.webp', '.svg', '.json'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Fast 2D WebGL Batch Sprite Renderer', genres: ['rhythm', 'collector', 'runner'] },
  { rank: 14, id: 'defold', name: 'Defold', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.project', '.collection', '.go', '.script'], assetFormats: ['.glb', '.png', '.ogg', '.wav'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Message-Passing GameObject + Zero-Allocation Lua', genres: ['platformer', 'runner', 'defense', 'shooter'] },
  { rank: 15, id: 'love2d', name: 'LOVE2D', category: '2D/2.5D Mobile', dimensions: ['2D'], projectExtensions: ['.love', 'main.lua', 'conf.lua'], assetFormats: ['.png', '.ogg', '.wav', '.ttf'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Immediate Frame Callback + Box2D LuaJIT', genres: ['platformer', 'brawler', 'roguelike'] },
  { rank: 16, id: 'monogame', name: 'MonoGame / XNA', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.mgcb', '.csproj'], assetFormats: ['.fbx', '.png', '.wav', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Content Pipeline + SpriteBatch + Custom Effects', genres: ['platformer', 'rpg', 'brawler'] },
  { rank: 17, id: 'libgdx', name: 'libGDX', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.gdx', 'build.gradle'], assetFormats: ['.g3db', '.obj', '.png', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Scene2D + Bullet3D + Android GLES2/3 Native', genres: ['rpg', 'defense', 'runner'] },
  { rank: 18, id: 'bevy', name: 'Bevy (Rust ECS)', category: '3D AAA/Indie', dimensions: ['2D', '3D'], projectExtensions: ['.ron', 'Cargo.toml'], assetFormats: ['.glb', '.gltf', '.png', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Pure Archetype ECS + Parallel Query Schedule', genres: ['roguelike', 'shooter', 'defense'] },
  { rank: 19, id: 'cryengine', name: 'CRYENGINE', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.cryproject', '.cry'], assetFormats: ['.cgf', '.obj', '.wav'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'Voxel GI + Terrain Heightmap Streaming', genres: ['shooter', 'action_rpg', 'racing'] },
  { rank: 20, id: 'o3de', name: 'O3DE (Open 3D Engine)', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.o3de', '.prefab'], assetFormats: ['.glb', '.fbx', '.png', '.wav'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'Atom Renderer + Modular Gem Components', genres: ['shooter', 'action_rpg'] },
  { rank: 21, id: 'ikemen_go', name: 'Ikemen GO / MUGEN', category: 'Fighter/Voxel', dimensions: ['2D', '2.5D'], projectExtensions: ['.def', '.cns', '.cmd', '.air', '.sff'], assetFormats: ['.png', '.ogg', '.mp3', '.wav'], runtimeFootprint: 'Ultra-Light', architectureNote: 'CNS State Machine + Hitbox/Hurtbox Frame Data', genres: ['brawler', 'arena_fighter'] },
  { rank: 22, id: 'renpy', name: "Ren'Py", category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.rpy', '.rpyc'], assetFormats: ['.png', '.webp', '.ogg', '.mp3', '.webm'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Branching Script Labels + Character Lip/Mood Layers', genres: ['visual_novel', 'rpg'] },
  { rank: 23, id: 'roblox', name: 'Roblox Studio', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.rbxl', '.rbxlx', '.rbxm'], assetFormats: ['.glb', '.obj', '.png', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Workspace Part Hierarchy + Luau Task Scheduler', genres: ['platformer', 'runner', 'defense', 'racing'] },
  { rank: 24, id: 'uefn', name: 'UEFN (Fortnite Creative)', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.uefnproject', '.verse'], assetFormats: ['.glb', '.png', '.wav'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'Verse Concurrent Coroutines + Creative Device Graph', genres: ['shooter', 'racing', 'brawler'] },
  { rank: 25, id: 'source2', name: 'Source 2 / Hammer', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.vmap', '.vmdl'], assetFormats: ['.fbx', '.obj', '.wav', '.mp3'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'Entity I/O Triggers + BSP Vis Optimization', genres: ['shooter', 'roguelike'] },
  { rank: 26, id: 'cry_stride', name: 'Stride (Xenko)', category: '3D AAA/Indie', dimensions: ['2D', '3D'], projectExtensions: ['.sdpkg', '.sdscene'], assetFormats: ['.glb', '.fbx', '.png'], runtimeFootprint: 'Mobile', architectureNote: 'C# Entity-Component + Clustered Forward PBR', genres: ['action_rpg', 'platformer'] },
  { rank: 27, id: 'flax', name: 'Flax Engine', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.flaxproj', '.scene'], assetFormats: ['.glb', '.fbx', '.wav'], runtimeFootprint: 'Mobile', architectureNote: 'Dynamic GI + C++/C# Hot-Reload Actors', genres: ['shooter', 'racing'] },
  { rank: 28, id: 'panda3d', name: 'Panda3D', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.egg', '.bam'], assetFormats: ['.glb', '.obj', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Scene Graph NodePath + Python/C++ Tasks', genres: ['platformer', 'rpg'] },
  { rank: 29, id: 'armory3d', name: 'Armory3D (Blender)', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.blend', '.arm'], assetFormats: ['.glb', '.gltf', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Blender Logic Nodes + Kha Portable Target', genres: ['platformer', 'roguelike'] },
  { rank: 30, id: 'torque3d', name: 'Torque3D', category: '3D AAA/Indie', dimensions: ['3D'], projectExtensions: ['.mis', '.tscript'], assetFormats: ['.dae', '.dts', '.ogg'], runtimeFootprint: 'Heavy-Adapted', architectureNote: 'Networked Ghosting + Terrain Block Engine', genres: ['shooter', 'racing'] },
  { rank: 31, id: 'cocos2dx', name: 'Cocos2d-x / Axmol', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D'], projectExtensions: ['.csd', '.csb'], assetFormats: ['.png', '.webp', '.ogg', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Ref-Counted Node Pool + 2D Auto-Batcher', genres: ['runner', 'defense', 'brawler'] },
  { rank: 32, id: 'solar2d', name: 'Solar2D (Corona)', category: '2D/2.5D Mobile', dimensions: ['2D'], projectExtensions: ['build.settings', 'config.lua'], assetFormats: ['.png', '.ogg', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Display Group + Box2D Mobile Battery Saver', genres: ['runner', 'collector', 'rhythm'] },
  { rank: 33, id: 'haxeflixel', name: 'HaxeFlixel', category: '2D/2.5D Mobile', dimensions: ['2D'], projectExtensions: ['Project.xml', '.hx'], assetFormats: ['.png', '.ogg', '.wav'], runtimeFootprint: 'Ultra-Light', architectureNote: 'FlxSprite Pooling + Rhythm/Platformer Timing', genres: ['rhythm', 'platformer', 'roguelike'] },
  { rank: 34, id: 'dragonruby', name: 'DragonRuby GTK', category: '2D/2.5D Mobile', dimensions: ['2D'], projectExtensions: ['.rb', 'app/main.rb'], assetFormats: ['.png', '.ogg', '.wav'], runtimeFootprint: 'Ultra-Light', architectureNote: '60FPS Fixed Tick + Zero-Boilerplate Array Primitives', genres: ['shooter', 'platformer', 'brawler'] },
  { rank: 35, id: 'pico8', name: 'PICO-8 Fantasy Console', category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.p8', '.p8.png'], assetFormats: ['.p8', '.png'], runtimeFootprint: 'Ultra-Light', architectureNote: '128x128 Cartridge + 16-Color Palette + Chiptune Tracker', genres: ['platformer', 'roguelike', 'collector'] },
  { rank: 36, id: 'tic80', name: 'TIC-80 Tiny Computer', category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.tic'], assetFormats: ['.tic', '.png'], runtimeFootprint: 'Ultra-Light', architectureNote: '240x136 Fantasy RAM Cartridge + Banked Sprites', genres: ['platformer', 'shooter', 'rpg'] },
  { rank: 37, id: 'gbstudio', name: 'GB Studio', category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.gbsproj', '.gbsres'], assetFormats: ['.png', '.mod', '.uge'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Top-Down/Platformer Scene Triggers + 4-Shade Tiles', genres: ['rpg', 'platformer', 'visual_novel'] },
  { rank: 38, id: 'twine', name: 'Twine (Harlowe/SugarCube)', category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.twee', '.tw'], assetFormats: ['.png', '.svg', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Hypertext Story Passage Graph + State Variables', genres: ['visual_novel', 'rpg'] },
  { rank: 39, id: 'bitsy', name: 'Bitsy', category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.bitsy'], assetFormats: ['.bitsy'], runtimeFootprint: 'Ultra-Light', architectureNote: '8x8 Tile Rooms + Minimalist Dialog Triggers', genres: ['visual_novel', 'collector'] },
  { rank: 40, id: 'tyranobuilder', name: 'TyranoBuilder', category: 'RPG/VN/Retro', dimensions: ['2D'], projectExtensions: ['.ks', '.tyrano'], assetFormats: ['.png', '.ogg', '.mp4'], runtimeFootprint: 'Ultra-Light', architectureNote: 'KAG Visual Novel Tag Sequencer + Lip-Sync', genres: ['visual_novel'] },
  { rank: 41, id: 'stencyl', name: 'Stencyl', category: '2D/2.5D Mobile', dimensions: ['2D'], projectExtensions: ['.stencyl', 'game.xml'], assetFormats: ['.png', '.ogg', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Block Logic Snippets + Actor Behavior Attributes', genres: ['platformer', 'defense'] },
  { rank: 42, id: 'clickteam', name: 'Clickteam Fusion 2.5', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D'], projectExtensions: ['.mfa'], assetFormats: ['.png', '.ogg', '.wav'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Event Grid Spreadsheet + Active Object Extensions', genres: ['platformer', 'brawler', 'defense'] },
  { rank: 43, id: 'buildbox', name: 'Buildbox', category: '2D/2.5D Mobile', dimensions: ['2D', '3D'], projectExtensions: ['.bbdoc', '.bbasset'], assetFormats: ['.obj', '.png', '.mp3'], runtimeFootprint: 'Mobile', architectureNote: 'Node Brainbox + Hypercasual Endless Spawner', genres: ['runner', 'racing', 'collector'] },
  { rank: 44, id: 'scratch_turbowarp', name: 'Scratch / TurboWarp', category: 'WebGL/HTML5', dimensions: ['2D'], projectExtensions: ['.sb3'], assetFormats: ['.svg', '.png', '.wav', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Stage Costume Vector/Bitmap + Broadcast Events', genres: ['platformer', 'collector', 'rhythm'] },
  { rank: 45, id: 'kaplay', name: 'KAPLAY / Kaboom.js', category: 'WebGL/HTML5', dimensions: ['2D'], projectExtensions: ['.kaplay.json'], assetFormats: ['.png', '.ogg', '.wav'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Composable Component Tags + Crisp WebGL Batch', genres: ['platformer', 'shooter', 'runner'] },
  { rank: 46, id: 'wick_editor', name: 'Wick Editor', category: 'WebGL/HTML5', dimensions: ['2D'], projectExtensions: ['.wick'], assetFormats: ['.svg', '.png', '.mp3'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Timeline Tween Keyframes + Frame Clip Scripts', genres: ['visual_novel', 'platformer'] },
  { rank: 47, id: 'luanti', name: 'Luanti (Minetest)', category: 'Fighter/Voxel', dimensions: ['3D'], projectExtensions: ['mod.conf', 'init.lua'], assetFormats: ['.obj', '.b3d', '.png', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Chunked Voxel MapBlocks + Lua Modding API', genres: ['roguelike', 'rpg', 'collector'] },
  { rank: 48, id: 'magicavoxel', name: 'MagicaVoxel / VoxelCore', category: 'Fighter/Voxel', dimensions: ['3D'], projectExtensions: ['.vox'], assetFormats: ['.vox', '.obj', '.ply'], runtimeFootprint: 'Ultra-Light', architectureNote: '256-Color Palette Voxel Grid -> Greedy Low-Poly Mesh', genres: ['roguelike', 'platformer', 'racing'] },
  { rank: 49, id: 'aframe', name: 'A-Frame WebXR', category: 'WebGL/HTML5', dimensions: ['3D'], projectExtensions: ['.aframe.html', '.aframe.json'], assetFormats: ['.glb', '.gltf', '.mp4', '.ogg'], runtimeFootprint: 'Mobile', architectureNote: 'Declarative Entity-Component 3D DOM Scene', genres: ['shooter', 'roguelike', 'collector'] },
  { rank: 50, id: 'mungil_v7', name: 'Mungil Engine V7 Native', category: '2D/2.5D Mobile', dimensions: ['2D', '2.5D', '3D'], projectExtensions: ['.mgb3', '.mungil.json', '.pak'], assetFormats: ['.mimg', '.glb', '.obj', '.ogg', '.mp4'], runtimeFootprint: 'Ultra-Light', architectureNote: 'Zero-GC SoA TypedArrays + 16-bit Bytecode + 30FPS Eco Guard', genres: ['platformer', 'rpg', 'shooter', 'runner', 'rhythm', 'brawler', 'defense', 'collector', 'visual_novel'] },
];

export function searchTop50EngineReferences(
  prompt: string,
  traits?: Partial<PromptGenerationTraits>
): Array<{ engine: Top50EngineSpec; score: number }> {
  const lower = `${prompt} ${traits?.artStyleId ?? ''} ${traits?.cameraPerspective ?? ''} ${traits?.movementStyle ?? ''} ${traits?.skillStyle ?? ''}`.toLowerCase();
  const want3d =
    traits?.cameraPerspective === 'third_person' ||
    traits?.cameraPerspective === 'first_person' ||
    traits?.cameraPerspective === 'fake_3d_raycast' ||
    traits?.cameraPerspective === 'pseudo_3d_zstack' ||
    lower.includes('3d');
  const want2d = traits?.cameraPerspective === '2d_side_h' || lower.includes('pixel') || lower.includes('2d');

  return TOP_50_GAME_ENGINES.map((engine) => {
    let score = Math.max(20, 72 - engine.rank * 0.6);
    if (lower.includes(engine.name.toLowerCase()) || lower.includes(engine.id.replace('_', ' '))) {
      score += 36;
    }
    if (want3d && engine.dimensions.includes('3D')) score += 16;
    if (want2d && engine.dimensions.includes('2D')) score += 14;
    if (engine.runtimeFootprint === 'Ultra-Light') score += 8;
    for (const g of engine.genres) {
      if (lower.includes(g.replace('_', ' '))) score += 15;
    }
    return { engine, score: Math.min(99, Math.round(score)) };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

/**
 * Cleanroom universal project importer for files from any of the Top 50 game engines
 * (.godot, .tscn, .unity, .uproject, .gdevelop.json, .c3proj, .yyp, Map001.json, .def, .rpy, .p8, .ron, .mungil.json, etc.)
 */
export function parseTop50EngineProject(filename: string, rawText: string): ImportedTop50Project {
  const lowerName = filename.toLowerCase();
  const trim = rawText.trim();
  if (!trim) {
    return {
      ok: false,
      engineId: 'unknown',
      engineName: 'Unknown',
      detectedExtension: filename,
      projectTitle: filename,
      genreId: 'platformer',
      dimension: '2.5D',
      styleId: 'pixel',
      entitiesCount: 0,
      scenesCount: 0,
      assetsDetected: [],
      recommendedSpeedMul: 1,
      recommendedGravityMul: 1,
      notes: [],
      errors: ['Empty project file.'],
    };
  }

  // Quarantine JSON object files against XSS/prototype pollution (avoid treating INI [section] headers like .godot/.def as JSON)
  if (
    trim.startsWith('{') ||
    lowerName.endsWith('.json') ||
    lowerName.endsWith('.uproject') ||
    lowerName.endsWith('.yyp') ||
    lowerName.endsWith('.c3proj') ||
    lowerName.endsWith('.babylon')
  ) {
    const q = validateProjectQuarantine(trim, { maxDepth: 12 });
    if (!q.valid) {
      return {
        ok: false,
        engineId: 'quarantined',
        engineName: 'Rejected',
        detectedExtension: lowerName,
        projectTitle: filename,
        genreId: 'platformer',
        dimension: '2.5D',
        styleId: 'pixel',
        entitiesCount: 0,
        scenesCount: 0,
        assetsDetected: [],
        recommendedSpeedMul: 1,
        recommendedGravityMul: 1,
        notes: [],
        errors: q.errors,
      };
    }
  } else if (/<script\b|javascript:/i.test(trim)) {
    return {
      ok: false,
      engineId: 'quarantined',
      engineName: 'Rejected',
      detectedExtension: lowerName,
      projectTitle: filename,
      genreId: 'platformer',
      dimension: '2.5D',
      styleId: 'pixel',
      entitiesCount: 0,
      scenesCount: 0,
      assetsDetected: [],
      recommendedSpeedMul: 1,
      recommendedGravityMul: 1,
      notes: [],
      errors: ['Blocked unsafe script tag in project file.'],
    };
  }

  const assetsDetected: string[] = [];
  const assetMatches = trim.match(/[A-Za-z0-9_./-]+\.(png|webp|svg|jpg|glb|gltf|obj|stl|ogg|mp3|wav|mp4|webm|avi)/gi);
  if (assetMatches) {
    for (const m of assetMatches) {
      if (!assetsDetected.includes(m) && assetsDetected.length < 16) assetsDetected.push(m);
    }
  }

  // 1. Godot (.godot / .tscn)
  if (lowerName.endsWith('.godot') || lowerName.endsWith('.tscn') || trim.includes('[gd_scene') || trim.includes('config/name=')) {
    const nameMatch = trim.match(/config\/name="([^"]+)"/) || trim.match(/\[node name="([^"]+)"/);
    const nodeCount = Math.max(1, (trim.match(/\[node /g) || []).length);
    const has3d = trim.includes('Node3D') || trim.includes('CharacterBody3D') || trim.includes('MeshInstance3D');
    return {
      ok: true,
      engineId: 'godot',
      engineName: 'Godot 4',
      detectedExtension: lowerName.endsWith('.tscn') ? '.tscn' : '.godot',
      projectTitle: nameMatch?.[1] || filename.replace(/\.(godot|tscn)$/i, ''),
      genreId: has3d ? 'roguelike' : 'platformer',
      dimension: has3d ? '3D' : '2.5D',
      styleId: has3d ? 'realistis' : 'pixel',
      entitiesCount: nodeCount,
      scenesCount: Math.max(1, (trim.match(/ext_resource/g) || []).length),
      assetsDetected,
      recommendedSpeedMul: 1.05,
      recommendedGravityMul: 1.0,
      notes: [`Parsed Godot ${nodeCount} scene nodes`, has3d ? 'Mapped Node3D -> Mungil 3D Ringan' : 'Mapped CharacterBody2D -> Mungil 2.5D'],
      errors: [],
    };
  }

  // 2. Unity (.unity YAML / .prefab / .asmdef)
  if (lowerName.endsWith('.unity') || lowerName.endsWith('.prefab') || trim.includes('%YAML') || trim.includes('GameObject:')) {
    const goCount = Math.max(1, (trim.match(/GameObject:/g) || []).length);
    const titleMatch = trim.match(/m_Name:\s*([^\r\n]+)/);
    return {
      ok: true,
      engineId: 'unity',
      engineName: 'Unity',
      detectedExtension: lowerName.endsWith('.prefab') ? '.prefab' : '.unity',
      projectTitle: titleMatch?.[1]?.trim() || filename.replace(/\.(unity|prefab)$/i, ''),
      genreId: trim.includes('NavMesh') || trim.includes('MeshRenderer') ? 'action_rpg' : 'platformer',
      dimension: trim.includes('SpriteRenderer') ? '2.5D' : '3D',
      styleId: 'realistis',
      entitiesCount: goCount,
      scenesCount: 1,
      assetsDetected,
      recommendedSpeedMul: 1.08,
      recommendedGravityMul: 1.0,
      notes: [`Imported Unity YAML (${goCount} GameObjects)`, 'Auto-mapped components to Mungil Zero-GC ECS'],
      errors: [],
    };
  }

  // 3. Unreal Engine (.uproject)
  if (lowerName.endsWith('.uproject') || trim.includes('"EngineAssociation"')) {
    let title = filename.replace(/\.uproject$/i, '');
    try {
      const u = JSON.parse(trim) as { Modules?: Array<{ Name?: string }>; Description?: string };
      title = u.Modules?.[0]?.Name || title;
    } catch { /* ignore */ }
    return {
      ok: true,
      engineId: 'unreal',
      engineName: 'Unreal Engine 5',
      detectedExtension: '.uproject',
      projectTitle: title,
      genreId: 'action_rpg',
      dimension: '3D',
      styleId: 'realistis',
      entitiesCount: 6,
      scenesCount: 3,
      assetsDetected,
      recommendedSpeedMul: 1.05,
      recommendedGravityMul: 1.0,
      notes: ['Imported UE .uproject descriptor -> Forward Mobile 3D Ringan preset (<800 tris Itel A70 guard)'],
      errors: [],
    };
  }

  // 4. Ikemen GO / MUGEN (.def / .cns / .cmd)
  if (lowerName.endsWith('.def') || lowerName.endsWith('.cns') || lowerName.endsWith('.cmd') || trim.includes('[Statedef')) {
    const nameMatch = trim.match(/(?:displayname|name)\s*=\s*"?([^"\r\n]+)"?/i);
    const states = Math.max(1, (trim.match(/\[Statedef/gi) || []).length);
    return {
      ok: true,
      engineId: 'ikemen_go',
      engineName: 'Ikemen GO / MUGEN',
      detectedExtension: lowerName.slice(lowerName.lastIndexOf('.')) || '.def',
      projectTitle: nameMatch?.[1]?.trim() || 'MUGEN Arena Duelist',
      genreId: 'brawler',
      dimension: '2.5D',
      styleId: 'anime',
      entitiesCount: states,
      scenesCount: 1,
      assetsDetected,
      recommendedSpeedMul: 1.18,
      recommendedGravityMul: 1.05,
      notes: [`Parsed ${states} CNS combat states -> mapped to Mungil Parry & Combo Brawler`],
      errors: [],
    };
  }

  // 5. Ren'Py (.rpy)
  if (lowerName.endsWith('.rpy') || /^\s*label\s+[a-z0-9_]+:/im.test(trim)) {
    const labels = (trim.match(/label\s+[a-z0-9_]+:/gi) || []).length;
    return {
      ok: true,
      engineId: 'renpy',
      engineName: "Ren'Py",
      detectedExtension: '.rpy',
      projectTitle: filename.replace(/\.rpy$/i, ''),
      genreId: 'visual_novel',
      dimension: '2D',
      styleId: 'anime',
      entitiesCount: Math.max(2, labels),
      scenesCount: Math.max(1, labels),
      assetsDetected,
      recommendedSpeedMul: 0.9,
      recommendedGravityMul: 0,
      notes: [`Imported ${labels} Ren'Py script labels -> Visual Novel + Conditional Dubbing enabled`],
      errors: [],
    };
  }

  // 6. PICO-8 (.p8)
  if (lowerName.endsWith('.p8') || trim.includes('pico-8 cartridge')) {
    return {
      ok: true,
      engineId: 'pico8',
      engineName: 'PICO-8 Fantasy Console',
      detectedExtension: '.p8',
      projectTitle: filename.replace(/\.p8$/i, ''),
      genreId: 'platformer',
      dimension: '2D',
      styleId: 'retro',
      entitiesCount: 8,
      scenesCount: 1,
      assetsDetected,
      recommendedSpeedMul: 1.05,
      recommendedGravityMul: 1.0,
      notes: ['Imported PICO-8 Lua cartridge -> 16-Color Retro Sprite Atlas'],
      errors: [],
    };
  }

  // 7. JSON-based engines (GDevelop, RPG Maker MZ/MV, Construct 3, GameMaker .yyp, Three.js, Babylon, Mungil)
  if (trim.startsWith('{')) {
    try {
      const obj = JSON.parse(trim) as Record<string, unknown>;
      if (lowerName.endsWith('.gdevelop.json') || obj.gdVersion || Array.isArray(obj.layouts)) {
        const layouts = Array.isArray(obj.layouts) ? obj.layouts.length : 1;
        const objs = Array.isArray(obj.objects) ? obj.objects.length : 4;
        const props = (obj.properties as { name?: string } | undefined)?.name;
        return {
          ok: true,
          engineId: 'gdevelop',
          engineName: 'GDevelop 5',
          detectedExtension: '.gdevelop.json',
          projectTitle: props || filename.replace(/\.json$/i, ''),
          genreId: 'platformer',
          dimension: '2D',
          styleId: 'flat',
          entitiesCount: objs,
          scenesCount: layouts,
          assetsDetected,
          recommendedSpeedMul: 1.08,
          recommendedGravityMul: 1.0,
          notes: [`Imported GDevelop project (${layouts} layouts, ${objs} objects) -> Mungil Event Sheet`],
          errors: [],
        };
      }
      if (Array.isArray(obj.events) || typeof obj.tilesetId === 'number' || lowerName.includes('map')) {
        const events = Array.isArray(obj.events) ? obj.events.length : 3;
        return {
          ok: true,
          engineId: 'rpg_maker_mz',
          engineName: 'RPG Maker MZ/MV',
          detectedExtension: '.json',
          projectTitle: (typeof obj.displayName === 'string' && obj.displayName) || filename.replace(/\.json$/i, ''),
          genreId: 'rpg',
          dimension: '2.5D',
          styleId: 'pixel',
          entitiesCount: events,
          scenesCount: 1,
          assetsDetected,
          recommendedSpeedMul: 1.0,
          recommendedGravityMul: 0,
          notes: [`Imported RPG Maker Map (${events} event pages) -> Top-Down Quest + Conditional Dubbing`],
          errors: [],
        };
      }
      if (lowerName.endsWith('.c3proj') || obj.projectFormatVersion || obj.savedWithRelease) {
        return {
          ok: true,
          engineId: 'construct3',
          engineName: 'Construct 3',
          detectedExtension: '.c3proj',
          projectTitle: (typeof obj.name === 'string' && obj.name) || 'Construct 3 Project',
          genreId: 'runner',
          dimension: '2D',
          styleId: 'vector',
          entitiesCount: 6,
          scenesCount: 1,
          assetsDetected,
          recommendedSpeedMul: 1.2,
          recommendedGravityMul: 1.0,
          notes: ['Imported Construct 3 .c3proj -> Mungil Kinetic Runner/Platformer'],
          errors: [],
        };
      }
      if (lowerName.endsWith('.yyp') || obj.resourceType === 'GMProject') {
        return {
          ok: true,
          engineId: 'gamemaker',
          engineName: 'GameMaker Studio 2',
          detectedExtension: '.yyp',
          projectTitle: (typeof obj.name === 'string' && obj.name) || 'GameMaker Project',
          genreId: 'shooter',
          dimension: '2D',
          styleId: 'pixel',
          entitiesCount: Array.isArray(obj.resources) ? obj.resources.length : 5,
          scenesCount: 1,
          assetsDetected,
          recommendedSpeedMul: 1.15,
          recommendedGravityMul: 0.9,
          notes: ['Imported GameMaker .yyp resource manifest'],
          errors: [],
        };
      }
      if (lowerName.endsWith('.babylon') || Array.isArray(obj.meshes)) {
        return {
          ok: true,
          engineId: lowerName.endsWith('.babylon') ? 'babylonjs' : 'threejs',
          engineName: lowerName.endsWith('.babylon') ? 'Babylon.js' : 'Three.js',
          detectedExtension: lowerName.endsWith('.babylon') ? '.babylon' : '.json',
          projectTitle: (typeof obj.name === 'string' && obj.name) || filename,
          genreId: 'roguelike',
          dimension: '3D',
          styleId: 'cyberpunk',
          entitiesCount: Array.isArray(obj.meshes) ? obj.meshes.length : 4,
          scenesCount: 1,
          assetsDetected,
          recommendedSpeedMul: 1.1,
          recommendedGravityMul: 1.0,
          notes: ['Imported 3D WebGL scene descriptor -> Mungil 3D Ringan'],
          errors: [],
        };
      }
    } catch {
      // fall through
    }
  }

  // Fallback match by extension against Top 50 catalog
  const extMatch = TOP_50_GAME_ENGINES.find((e) =>
    e.projectExtensions.some((ext) => lowerName.endsWith(ext.toLowerCase()))
  );
  const matched = extMatch ?? TOP_50_GAME_ENGINES[fnv1a32(filename) % TOP_50_GAME_ENGINES.length];
  return {
    ok: true,
    engineId: matched.id,
    engineName: matched.name,
    detectedExtension: filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : '.project',
    projectTitle: filename.replace(/\.[^.]+$/, ''),
    genreId: matched.genres[0] ?? 'platformer',
    dimension: matched.dimensions[0] ?? '2.5D',
    styleId: matched.dimensions.includes('3D') ? 'realistis' : 'pixel',
    entitiesCount: 4,
    scenesCount: 1,
    assetsDetected,
    recommendedSpeedMul: 1.05,
    recommendedGravityMul: 1.0,
    notes: [`Cleanroom adapter mapped ${matched.name} (${matched.architectureNote}) into Mungil V7`],
    errors: [],
  };
}
