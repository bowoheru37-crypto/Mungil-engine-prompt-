# 03 · Generators, 4-Screen UX & Prompt Engineering Guide

Mungil Engine V7 organizes creation around a streamlined **4-Screen Flow** where a single natural-language prompt and 7 customizable trait axes stay synchronized from initial generation to live gameplay and studio refinement.

---

## 1. 4-Screen Application Flow

1. **Prompt Generator (`LandingPage.tsx`):** Enter a game concept prompt, inspect live **Matched Engine & Asset Chain** scores across 8 industry engines (`Unity`, `Unreal`, `MUGEN/Ikemen GO`, `RPG Maker`, `GDevelop`, `Cocos`, `Godot`, `PlayCanvas`), launch/inspect forged games in **Pustaka User** or **Pustaka Umum**, or click **Generate Game**.
2. **Loading Screen (`LoadingScreen.tsx`):** Runs `forgeCompleteGamePackage()` (`gameForgePipeline.ts`) to match 2D/2.5D/3D references, compile a full **GDD** (gameplay loop, HUD, AI, IO, audio), auto-optimize draws/tris/atlas for Itel A70 (`<= 35 draw calls`, `<= 800 hero tris`, `<= 1024px` atlas), compress `PAK1` RLE assets, and auto-save to **Pustaka User**.
3. **Playable Gameplay (`GameShell.tsx`):** Immediate interactive play across 14 genres (`platformer`, `rpg`, `bullet_hell`, `racing`, `rhythm`, `tower_defense`, `fighter`, `ai_arena`, `visual_novel`, `metroidvania`, etc.) with virtual touch controls (`>= 44px`), keyboard controls (`WASD`/Arrows, `Space`, `J`/`K`/`L`, `P`, `Esc`), 3 local save slots + Auto-save, Luma AI Co-Op / Autopilot, **8-Engine Scene Export**, and **Publish ke Pustaka Umum**.
4. **3-Generator Editor (`StudioWorkspace.tsx`):** Accessible anytime from Landing or Gameplay pause/header to customize audiovisual assets and runtime conditions.

---

## 2. The 3 Studio Generators & Parameters/Library Drawer

### A. Generator Image (`EditorImageGenerator.tsx` & `imageToAsset.ts`)
Produces and animates all **static & dynamic visual graphics** across 6 modes and all **10 Camera Perspectives**:
- **Character & 8-Pose Animation:** 2D or 3D-Stack hero sprite (`idle`, `walk`, `jump`, `fall`, `attack`, `dash`, `hurt`, `ko`) with cloak, hair, weapon, and live camera-angle projection.
- **Game Cover, Game Scene & Game UI:** 3-layer parallax horizon backdrops across 12 Art Styles, promo covers, and complete HUD layouts (`bar`, `counter`, `slot`, `radar`).
- **3D Low-Poly:** Articulated `.OBJ`, `.STL`, `.PLY`, and binary `.glTF 2.0 / .GLB` models enforcing `<= 60,000` pipeline triangles auto-decimated to Itel A70 limits (`<= 800` Hero / `<= 200` Prop / `12` Box LOD2).
- **Upload AI (PNG / WebP / SVG Animation Rig):**
  - Preserves uploaded `.PNG`, `.WebP`, and `.SVG` graphics at 100% original visual quality (`preserveOriginalGraphics` + `originalImageDataUrl`), or optionally quantizes with auto corner BG keying, neighbor edge outlines, and 2x2 Bayer dithering.
  - Synthesizes deterministic **8-state movement rigs** (`synthesizeImageMovementRig`, evaluated zero-GC via `evaluateImagePoseFrame`) across **6 model types** (`biped_hero`, `chibi_mascot`, `mecha_walker`, `floating_spirit`, `boss_colossus`, `prop_relic`), **6 animation patterns** (`squash_bounce`, `skeletal_swing`, `afterimage_dash`, `hover_float`, `pixel_step`, `sheet_cycle`), and **5 sprite-sheet layouts** (`single_rig`, `strip_h`, `strip_v`, `grid_2x2`, `grid_4x2`), with direct Hero equipping and Anim Rig JSON export.

### B. Generator Music (`EditorMusicGenerator.tsx`)
Produces all **game audio assets**:
- **BGM Tracker:** Deterministic 16-step `pentatonic`, `dorian`, or `phrygian` compositions with live Web Audio preview and one-click BGM replacement.
- **SFX Synth:** Configurable `sine`, `triangle`, `square`, or `sawtooth` envelopes for jumps, slashes, dashes, shards, and boss hits.
- **Dubbing & Subtitles:** Pitch/rate speech synthesis + downloadable `.SRT` and `.VTT` subtitle files in `id`, `en`, `ja`, `ko`, and `es`.

### C. Generator Video (`EditorVideoGenerator.tsx`)
Produces **dynamic motion graphics**:
- Parses Indonesian & English action tokens (`diam/idle`, `jalan/walk`, `lompat/jump`, `dash/parry`, `serang/attack`, `cast/sihir`, `burst`, `menang/win`) into keyframe storyboards (`2D` or `3D`, `24`/`30 FPS`, `static`/`pan`/`dolly`/`orbit` camera motion) with live canvas playback and `.webm` recording/export.

### D. Parameters, Library & Binary Drawer (`EditorParamsDrawer.tsx`)
- **Parameters:** Shared Prompt, 7 trait axes (`Model`, `Art Style`, `Camera Angle`, `Hair Style`, `Movement`, `Skill`, `Behavior Style`), Chapter (`1–3`), Render Depth, Physics, Weather, Hardware Tier (`auto`/`eco`/`mid`/`hd`), AI Companion, Debug Hitbox, and Stick side.
- **Library (`Save to Library` -> `Apply` / `Export Metadata` / `Delete`):** Filter saved `Image`, `Music`, and `Video` assets, apply Character/BGM specs directly into the live game, or click **Export Metadata** (per asset or full bundle) to download verified `mungil.asset.metadata.v1` JSON files with CRC-32 & FNV-1a checksums for sharing with other MungilEngine developers.
- **Binary & Safe:** Live Quarantine Schema v2 validation (`<= 512 KB`, depth `<= 5`, XSS sanitization), one-click **Export PAK1 Binary Bundle (.pak)**, **Multi-Engine Scene Export (8 engines)**, **Publish ke Pustaka Umum**, and **Update ke GitHub Repo** (`Push ke GitHub` + downloadable `Git Bundle`).

---

## 3. Effective Prompt Engineering Guide

Combine `[Visual Style / Perspective] + [Hero Traits] + [Action / Skill Verbs] + [Audio Mood]`:

| Goal | Example Prompt | Extracted Traits |
| :--- | :--- | :--- |
| **Cyberpunk 2.5D Action** | `"Cyberpunk isometric heroine with twin tails and rapid kunai firing against aggressive drones"` | `cyberpunk`, `isometric`, `twin_tails`, `rapid_kunai`, `aggressive` |
| **First-Person Corridor** | `"FPS raycast dark obsidian dungeon with stealth step and meteor slam"` | `dark`, `fake_3d_raycast`, `stealth_step`, `meteor_slam` |
| **2D/3D Cutscene Video** | `"Bowo jalan lalu lompat ke tebing, dash parry serangan, serang burst boss hingga menang"` | 6 synced keyframes with camera motion & hit FX |
| **3D Citadel / Vehicle** | `"Obsidian Citadel Tower with dual corner turrets"` / `"Neon hover racer ship with dual thrusters"` | Low-poly `.OBJ` + `.glTF 2.0` under `<= 800` tris |
