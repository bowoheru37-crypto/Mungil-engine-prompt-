# MUNGIL Engine V7 — Foundation Audit & Remediation

Date: 3 December 2026  
Repository: `bowoheru37-crypto/Mungil-engine-prompt-`  
Branch: `feature/foundation-hardening-20261203`  
Scope: correctness, security, prompt fidelity, lifecycle, mobile constraints and build verification before new feature work.

## Executive result

This pass corrects a set of high-impact mismatches and adds an executable verification path. It is not a production release and does not claim that every advertised engine subsystem is complete.

### Changes in this branch

1. **Generation seed lifecycle**
   - Replaced the timestamp + `Math.random()` seed expression in the React app with a session-scoped uint32 seed source.
   - Uses Web Crypto where available and a compatibility fallback otherwise.
   - Uses a monotonic counter passed through a uint32 permutation; zero is skipped rather than replaced with a collision-prone constant.
   - Fixed explicit seeds remain deterministic replay keys.

2. **Prompt genre extraction**
   - Reordered genre detection from broad substring checks to specific-first matching.
   - Added explicit recognition for Metroidvania, Roguelike, Survival, Puzzle, Visual Novel, Idle/Clicker, Shooter, and existing genre families.
   - Removed broad `iso` → RPG and `ai` → AI Arena collisions. An isometric puzzle prompt now remains a puzzle prompt.

3. **GDD/runtime fidelity**
   - GDD output is now genre-aware for every catalogued genre family, with explicit runtime-capability warnings for mechanics that remain planning-only.
   - Unsupported genre prompts now carry a fallback warning instead of silently presenting the platformer default as a confirmed genre match.
   - Camera perspective no longer implies a production 3D renderer.
   - Synthetic draw-call reductions, mesh decimation, RAM clamps and zero-GC verification claims were removed from the optimization report. Metrics remain estimates until measured.
   - The current racing template is described truthfully as a **2.5D three-lane Mode-7 runner prototype**. It is not represented as a car simulator.
   - Racing blueprints no longer inherit Light Shards, floor switches, boss-fight rules or fabricated vehicle-dynamics claims.

4. **Server security and bounded state**
   - GitHub OAuth state must match the browser state cookie and must be unexpired and one-time.
   - OAuth popup `postMessage` uses the exact application origin instead of `*`.
   - GitHub sessions expire after 24 hours and the in-memory session table is capped.
   - Pending OAuth state and in-memory rate-limit maps are bounded.
   - Added simple per-IP limits for AI asset blueprint requests and GitHub pushes.
   - GitHub logout and push require the exact app anti-CSRF header and an exact same-origin check; substring host matching is removed.
   - Server-side `GITHUB_TOKEN` pushes are disabled by default and require explicit `GITHUB_ALLOW_SERVER_TOKEN_PUSH=true` plus a `GITHUB_ALLOWED_REPOS` allowlist.
   - Proxy trust defaults to disabled; set `TRUST_PROXY_HOPS` only to the actual trusted proxy hop count.
   - `APP_URL` is documented as the canonical deployment origin.

5. **Binary, bytecode and simulation safety**
   - Binary primitive readers/writers now reject truncated and out-of-range buffers.
   - Bytecode compilation caps source size at 16 KiB and instruction count at 4,096; operands and jump targets are validated instead of silently wrapping.
   - The VM caps execution at 4,096 steps and output at 64 log entries; invalid jumps/opcodes halt safely.
   - Physics frame delta and movement axes reject non-finite values; SoA kinematics and particle pools use bounded finite time steps and reject invalid particle spawns.

6. **Mobile loading and reporting**
   - LandingPage, GameShell and StudioWorkspace are split into lazy-loaded chunks; forge and procedural generator modules load on demand.
   - The initial JavaScript chunk fell from 659.89 kB / 195.19 kB gzip to 479.90 kB / 155.85 kB gzip (about 27% smaller minified and 20% smaller compressed).
   - The optimization UI labels draw-call/triangle values as estimates and says performance is not measured until real device profiling exists.

7. **Verification workflow**
   - Added `npm test` to run the existing engine suite plus new seed, prompt-fidelity, binary and bytecode regression tests.
   - Added GitHub Actions validation for TypeScript, tests and production build.
   - The feature branch commits `package-lock.json`; CI uses `npm ci` for reproducible dependency installation and audits both production and development dependency trees.
   - GitHub OAuth token exchange and profile lookup now have bounded five-second abort signals.
   - Palette theme parsing uses Unicode-aware complete-word boundaries, preventing false matches such as `es` inside `heroes` and `api` inside `rapid`; regression tests cover Indonesian/English terms, punctuation and case.

## Findings retained as release blockers

### Binary and bytecode

- The binary layer contains LE integer/F32 primitives, IEEE CRC-32, FNV-1a, xorshift32, RLE and PAK1/MPAK7 containers.
- These are compact data formats and integrity checks, not cryptographic authentication. FNV-1a and CRC-32 must never be used as signatures or authorization tokens.
- The 16-bit bytecode VM has a bounded instruction-step guard; imported bytecode still needs adversarial fuzzing for invalid opcodes, jump targets, truncated streams, integer overflow and stack/register misuse.
- Keep all binary reads/writes range-checked and avoid silent clamping of malformed archive lengths. Add property-based tests and malformed corpus fixtures before changing the binary format.

### Runtime, framework and lifecycle

- Open World 3D mode (`OpenWorld3DCanvas.tsx`) renders through Three.js WebGL2 (`RoomEnvironment`, ACES Filmic tone mapping, GPU disposal helper) with automatic software-WebGL detection and Canvas 2D / 2.5D fallback (`OpenWorldViewport.tsx`).
- Other arcade/campaign genres continue to use the Canvas 2D runtime (`GameShell.tsx`) with selected Mode-7 / DDA raycast / isometric presentation.
- SoA typed arrays (`SoAWorld`) and particle pools reduce hot-path allocations; `idbVault.ts` tracks asset lifetimes and explicitly disposes decoded geometries/textures/Blob URLs.
- Fixed timestep and hidden-tab pause are verified safeguards; physical low-end Android WebView telemetry still requires on-device execution.

### Prompt-to-game completeness

- The local forge uses a deterministic procedural blueprint pipeline plus optional server-side Gemini blueprint enhancement (`/api/ai/asset-blueprint`).
- The racing template currently maps to `runner` simulation and a 3-lane Mode-7 road sprint. Full vehicle dynamics, track spline authoring, and online racing remain unimplemented and are surfaced honestly in GDD warnings.
- Seed variation applies only to unconstrained procedural fields; explicit user constraints always take precedence.

### Network, OAuth and multiplayer

- Server security logic lives in `src/engine/serverSecurity.ts` (OAuth one-time state/replay/expiry validation, exact-origin anti-CSRF, `GITHUB_ALLOWED_REPOS` allowlist, subpath traversal blocking, and bounded LRU rate limits) and is verified by unit tests.
- OAuth sessions remain process-local in single-node deployments; multi-instance production deployments should back sessions with a shared expiring store.

### Dependency and deployment reproducibility

- `package-lock.json` is generated in the workspace to match `package.json` for deterministic `npm ci` execution in `.github/workflows/ci.yml`.
- SBOM, license compliance, and external submodule `.env` secret rotation remain repository-level operational gates.

## Device-tier policy

- Keep Eco as the safe default for unknown or low-memory mobile devices (`<=2 GB RAM`).
- `resolveLocalAiModelBudget` enforces a hard `256 MB` / `q4_k_m` / `1024 ctx` cap on `<=2 GB` devices regardless of UI tier overrides, preferring the zero-GC procedural planner offline.
- Treat draw-call, polygon, memory, heat and FPS readouts as static estimates until benchmarked on physical target devices (e.g. Itel A70).

## Knowledge and source references

- Phaser 4 docs and browser examples: https://phaser.io/oss/examples and https://phaser.io/oss/docs
- Three.js WebGL2 / WebGPU / GLTFLoader / KTX2Loader: https://threejs.org/docs/pages/GLTFLoader.html
- Tiled JSON map format: https://doc.mapeditor.org/en/stable/reference/json-map-format/
- MDN WebGPU & Web Audio APIs: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- MCP specification: https://modelcontextprotocol.io/specification/2026-07-28

## Remediation Status — 5 December 2026 Audit Follow-up

### Completed & Verified in Web Studio (`/app/applet`)
1. **Unified Project Contract & Native Binary Codecs (`src/engine/unifiedContract.ts`)**: `GameProjectSpec` (`mungil.project.unified` v1.0.0) with FNV-1a integrity, v6/v7 sanitization & migration, `AssetProvenanceRecord`, plus IEEE CRC-32-verified Little-Endian `MGB3`, `MSH1`, and `S3D1` codecs wired into `universalAssetImporter.ts`.
2. **3D Physics Engine (`src/engine/physics3d.ts`)**: `SpatialHashGrid3D` broadphase, narrowphase Capsule/Sphere/AABB resolution with walkable platform step-up, `sweptSphereCcd` anti-tunneling, `raycastWorld3D`, and NaN guards integrated into `openWorldSandbox.ts`.
3. **Three.js 3D Renderer & GPU Disposal (`src/components/OpenWorld3DCanvas.tsx`)**: Real WebGL2 3D viewport with software-GL fallback, hero gait rig, Luma companion, custom GLB/sprite rendering, NPC meshes, and recursive `disposeObject3D` geometry/material/texture cleanup.
4. **RUN77 NPC World-Command Runtime (`src/engine/npcWorldAgent.ts`)**: Deterministic NPC roster (`Aria`, `Bima`, `Warden Svara`) with 16-entry bounded episodic memory, utility scoring, obstacle-avoidance steering, trade/quest execution, and HUD counters.
5. **IndexedDB Vault, Local AI Budget & Standalone HTML5 Export (`src/engine/idbVault.ts`, `src/engine/deviceProfiler.ts`, `src/engine/standaloneExporter.ts`)**: Persistent project/asset vault with Blob URL disposal, 2GB Eco AI memory cap, and offline single-file HTML5 export with strict CSP + `\u003c` inline-script XSS escaping.
6. **Server Security Module, Adversarial Fuzzing & CI Lockfile (`src/engine/serverSecurity.ts`, `src/game/*.test.ts`, `package-lock.json`)**: Extracted and unit-tested OAuth state replay/expiry, exact-origin CSRF, allowlist, traversal rejection, bounded rate-limit LRU, 250-program bytecode VM fuzzing, `MGB3`/`MSH1`/`S3D1` truncation/bit-flip fuzzing, and headless Chromium visual verification (`playwright-cli`).

### External / Separate-Repository Items (Not Accessible Inside Non-Git Web Sandbox)
- External Kotlin/Android repository (`bowoheru37-crypto/MungilEngine`: `GameDevKnowledgePack3DTest.kt` newline syntax error, 55-branch consolidation, open PRs `#55/#48/#44/#42/#34`, RUN65–RUN77 Kotlin sync) cannot be pulled or pushed from this non-git container (`fatal: not a git repository`).
- Submodule `pijatrefleksiza` tracked `.env` credential leak requires immediate key rotation and git history purge directly on GitHub.
- Physical Itel A70 hardware FPS/thermal profiling and dedicated vehicle-physics racing simulator remain future release gates.

