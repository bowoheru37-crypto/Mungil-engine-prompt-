# Mungil Engine V7 — Bowo: Penjaga Cahaya

**Mobile-First 2D / 2.5D / Pseudo-3D Game Engine & Prompt-Driven Audiovisual Studio**  
Built for entry-level Android smartphones (**Itel A70 · 2 GB RAM · 30 FPS Eco**) up to HD desktop browsers with a **Little-Endian Binary Foundation**, **Zero-GC SoA ECS**, **12 Procedural Art Styles**, **Image / Music / Video Generators**, **Shareable Metadata Export (`mungil.asset.metadata.v1`)**, **GitHub Sync & Issue Services**, and **Android SDK 35 Release Packaging**.

---

## Categorized Documentation

| Category | Document | Scope |
| :--- | :--- | :--- |
| **1. Binary & Security Foundation** | [`docs/01-BINARY-FOUNDATION.md`](docs/01-BINARY-FOUNDATION.md) | LE/F32 primitives, IEEE CRC-32 & FNV-1a hashes, `PAK1` sorted TOC binary archive, `MPAK7`/RLE zero-alloc codec, `BinaryIndexedImage`, 16-bit Bytecode VM, Quarantine JSON schema, and `mungil.asset.metadata.v1` sharing |
| **2. Architecture & Performance** | [`docs/02-ARCHITECTURE-AND-PERFORMANCE.md`](docs/02-ARCHITECTURE-AND-PERFORMANCE.md) | Zero-GC `SoAWorld` ECS, fixed-timestep loop, Qolbu 9 Larangan Mutlak, `QolbuSpace3D` Y-Up projection & origin rebasing, dynamic resolution EMA, and module map |
| **3. Generators & Studio Workflow** | [`docs/03-GENERATORS-AND-WORKFLOW.md`](docs/03-GENERATORS-AND-WORKFLOW.md) | 4-screen UX (`Prompt Generator` → `Loading` → `Gameplay` ↔ `Editor`), Image/Music/Video generators, 7 prompt traits, Library `Export Metadata`, and prompt engineering guide |
| **4. Integrations & Deployment** | [`docs/04-INTEGRATIONS-AND-DEPLOYMENT.md`](docs/04-INTEGRATIONS-AND-DEPLOYMENT.md) | Express server proxies, GitHub OAuth/Sync/Issues, Multi-LLM MCP/Plugin packs (8 platforms), PWA offline support, Android SDK 35 APK workflow, and consolidated changelog |

---

## Quick Start

```bash
npm install
npm run dev                             # Express + Vite dev server at http://localhost:3000
npm run lint                            # TypeScript strict verification (tsc --noEmit)
npm run build                           # Production Vite + PWA bundle (dist/)
npm test                               # Run engine, binary, prompt-fidelity and seed tests
```

*(Optional)* Configure `.env` (from `.env.example`) for server-side Gemini blueprint enhancement (`GEMINI_API_KEY`) or GitHub OAuth (`GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`). Without any external keys, all generators, binary codecs, and gameplay systems execute deterministically offline.

---

## Cleanroom Architecture Map

```text
server.ts                             Express + Vite middleware (Port 3000), GitHub OAuth/Sync/Issues & Gemini proxy
src/App.tsx                           4-screen state router (landing -> generating -> playing <-> studio) + OfflineToast
src/components/
  ├── OpenWorld3DCanvas.tsx           Three.js WebGL2 3D Open World viewport with GPU disposal & software-GL fallback
  ├── OpenWorldViewport.tsx           2D / 2.5D Open World Sandbox Canvas renderer & NPC markers
  ├── LandingPage.tsx                 Screen 1: Unified Prompt Generator, Matched Engine Chain & User/Public Libraries
  ├── LoadingScreen.tsx               Screen 2: Prompt-to-GDD forge, Auto-Opt metrics & PAK1 RLE warmup
  ├── GameShell.tsx                   Screen 3: Live Canvas/WebGL2 runtime, Virtual Touch HUD, 8-Engine Export & Publish
  ├── StudioWorkspace.tsx             Screen 4: Focused 3-Generator Editor workspace
  ├── editor/
  │   ├── EditorImageGenerator.tsx    Image Generator (Character, Scene, UI, 3D <=800 tris, Upload->2D/3D AI)
  │   ├── EditorMusicGenerator.tsx    Music Generator (BGM tracker, SFX envelope synth, Dubbing SRT/VTT)
  │   ├── EditorVideoGenerator.tsx    Video Generator (2D/3D keyframes, camera motion, WebM frame stream)
  │   └── EditorParamsDrawer.tsx      Parameters, Binary MGB3/S3D1, HTML5 Export, IDB Vault, Library & GitHub Push
  ├── OfflineToast.tsx                Online/Offline PWA connectivity status toast
  └── PWAInstallButton.tsx            Installable PWA prompt control
src/engine/
  ├── unifiedContract.ts              GameProjectSpec v1.0.0 schema, migration, CRC-32 verified MGB3 / MSH1 / S3D1 codecs
  ├── physics3d.ts                    SpatialHashGrid3D broadphase, Capsule/Sphere/AABB, swept-sphere CCD & raycast
  ├── npcWorldAgent.ts                RUN77 NPC world-command runtime (bounded episodic memory, utility scoring, steering)
  ├── idbVault.ts                     IndexedDB project & asset vault with Blob URL disposal lifecycle
  ├── standaloneExporter.ts           Offline single-file HTML5 exporter with CSP & escaped JSON payloads
  ├── serverSecurity.ts               Pure OAuth state, exact-origin CSRF, allowlist & bounded rate-limit guards
  ├── binaryFoundation.ts             LE/F32 I/O, CRC-32, FNV-1a, xorshift32, RLE, PAK1, IndexedImage, Quarantine & Metadata v1
  ├── bytecode.ts                     16-bit Bytecode VM (Int32Array registers), MungilE 1-line API, MPAK7 packer
  ├── ecs.ts                          Zero-GC SoAWorld (1024 slots) & ParticlePool ring buffer
  ├── engineCore.ts                   Table-driven 8-state FSM, 2-bone damped spring, validateMoveBounds
  ├── qolbuCore.ts                    9 Larangan Mutlak, DoubleBufferedTransforms, 10 Perspective Connectors, 8-stage audit
  ├── qolbuSpace3d.ts                 Y-Up LookAt/Perspective math, 35m culling, 3-level LOD, 500m Origin Rebasing
  ├── proceduralPipeline.ts           Static TypedArray Terrain, Level & Mobile UI Layout generators
  ├── gameForgePipeline.ts            Cross-engine 2D/2.5D/3D reference matcher, GDD/HUD/IO/AI compiler & Itel A70 optimizer
  ├── gameAtlas.ts                    2px-padded <=1024px sprite atlas baker & PAK1 RLE compressor
  ├── characterParts.ts               Modular cloak, hair, helm & weapon layers for zero-GC rendering
  ├── generators.ts                   Deterministic Character, BGM, SFX, Scene, UI, 3D Mesh & Movie synthesizers
  ├── imageToAsset.ts                 RGBA corner BG keying, 2x2 Bayer dithering, 12-style quantization, 3D extrusion
  ├── batchProcessor.ts               AI heuristic texture resizer & OBJ->Itel A70 low-poly converter
  ├── gameSimulation.ts               14 playable genre kernels + 3-Chapter Bowo campaign
  ├── storage.ts                      FNV-1a checksummed local saves, v6.1->v7.0.0 migration, User & Public Game Libraries
  ├── githubConnectors.ts             Curated OSS pattern catalog across 8 engine ecosystems (Unity/Unreal/MUGEN/RPGMaker/GDevelop/Cocos/Godot/PlayCanvas)
  ├── githubSyncService.ts            GitHub repo read/push sync, GitHubAdoptedBundle & 8-engine cleanroom scene exporters
  ├── githubIssueService.ts           Active issue fetcher, bug/feature classifier & triage tracker
  ├── agentSkills.ts                  Multi-LLM skill & MCP/OpenAPI exporters (8 platforms)
  ├── aiMcpAgent.ts                   15Hz Luma Co-Op / Autopilot + MCP tool router
  ├── audio.ts                        Zero-KB 3-channel Web Audio tracker + 16-ch SFX + BGM ducking
  ├── artStyles.ts                    12 Procedural Art Styles, shaded terrain/prop drawers & 25-check build validator
  ├── assetManager.ts                 LRU biome asset cache (2MB Eco / 4MB Standard)
  ├── culling.ts                      Screen-space AABB/Circle/Point culling
  ├── deviceProfiler.ts               Hardware tier detection, EMA dynamic resolution scaler & Local AI RAM budget
  ├── pseudo3d.ts                     Cleanroom DDA Raycaster, Mode-7 Horizon, Voxel Space, 3D-Stack
  ├── sceneHierarchy.ts               Parent/child Container transform propagation & Physics presets
  └── traitOptions.ts / catalogs.ts / i18n.ts / types.ts
```

---

## License

- **Mungil Engine V7 Core & Bowo: Penjaga Cahaya**: Released under the **MIT License** (`/LICENSE`).
- **Third-Party Patterns**: Architectural inspirations from permissive MIT / Apache-2.0 / BSD projects are implemented strictly as cleanroom TypeScript modules (zero GPL/AGPL code).


### Prompt-to-game capability boundary

Open World 3D Sandbox uses Three.js WebGL2 (`OpenWorld3DCanvas`) with 3D spatial-hash capsule/AABB collision, swept CCD, and raycasting (`physics3d.ts`), automatically falling back to Canvas 2D/2.5D (`OpenWorldViewport`) on constrained devices. Other genres run on Canvas 2D with Mode-7, DDA raycast, or isometric presentation; the racing template remains a 3-lane Mode-7 runner prototype rather than a vehicle dynamics simulator.

Default generation uses fresh session-scoped seeds; passing the same explicit seed remains the deterministic replay path. The parser prioritizes specific genre terms so words such as "isometric" do not override an explicit puzzle or racing request.


### Engineering audit and reference map

- [Foundation audit and remediation gates](docs/05-FOUNDATION-AUDIT-AND-REMEDIATION.md)
- [Browser-game, graphics, assets, physics and AI knowledge map](docs/06-KNOWLEDGE-BASE-MAP.md)

