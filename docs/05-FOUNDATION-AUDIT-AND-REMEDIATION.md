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

- The live gameplay renderer is Canvas 2D. Mode-7, raycast, isometric projection and 3D-stack visuals are presentation techniques; they do not establish a production WebGL2/WebGPU renderer.
- SoA typed arrays and pools reduce hot-path allocations but do not prove zero garbage collection across React, asset decode, audio, or browser APIs.
- Fixed timestep and hidden-tab pause are useful safeguards; long-stall recovery, WebGL context loss, audio suspend/resume, touch cancellation and deterministic disposal still need browser-level regression coverage.
- Asset lifetime must remain explicit: validate import, enforce byte/dimension limits, record source/license, dispose decoded bitmaps/textures/audio nodes, and revoke Blob URLs.

### Prompt-to-game completeness

- The local forge is a deterministic procedural blueprint path, not a general-purpose autonomous LLM code generator.
- The Gemini endpoint currently assists asset-blueprint specification only; it does not compile arbitrary user prompts into a complete source project.
- The racing template currently maps to `runner` simulation and a 3-lane Mode-7 road sprint. Vehicle dynamics, true perspective-3D rendering, vehicle catalogue, garage, track spline authoring and online racing remain unimplemented.
- A prompt request for an unsupported mechanic must be surfaced as unsupported/partial; never substitute a superficially similar game genre without disclosure.
- Seed variation applies only to generated fields that are actually wired to the seed. Explicit user constraints must take precedence over random variation.

### Network, OAuth and multiplayer

- The OAuth session store remains process-local. Multi-instance deployments need a shared, expiring session store and key rotation.
- OAuth popup flow must be tested in the actual embedded/partitioned-cookie host. Strict state-cookie binding is intentionally fail-closed; if an embed blocks the cookie, the login flow must use a first-party popup bootstrap rather than weakening state validation.
- GitHub API writes must remain scoped to the user's OAuth token or an explicit server-token repository allowlist.
- Same-origin checks are CSRF protection, not user authentication. The application does not yet provide general user accounts or server-side project authorization.
- The WebSocket room/heartbeat limits are transport safeguards, not multiplayer authentication, authoritative simulation, anti-cheat or abuse protection. Online competitive play remains disabled until those exist.

### Dependency and deployment reproducibility

- The `main` baseline had no committed `package-lock.json`; the branch bootstrap workflow generated and committed one, and subsequent CI runs use `npm ci`.
- The dependency graph is now locked on this feature branch. Dependency audit, SBOM, license scan, secret scan and signed artifact provenance remain separate release gates.

## Device-tier policy

- Keep Eco as the safe default for unknown or low-memory mobile devices.
- Use fixed-step simulation, bounded catch-up, capped entities/effects, lazy assets and deterministic disposal.
- Treat draw-call, polygon, memory, heat and FPS values as estimates until measured in a real browser/WebView on the target device.
- Do not claim 30 FPS sustained, no ANR/OOM, low heat or itel A70 compatibility without repeatable physical-device runs and captured metrics.
- WebGPU is optional: browser support is not universal. Keep Canvas/WebGL2 fallback paths and capability-gate the renderer.

## Knowledge and source references

These are technical discovery sources, not blanket permission to copy their code or assets. Verify the exact per-file license and attribution before importing any asset.

- Phaser 4 docs and 2,061 browser-runnable examples: https://phaser.io/oss/examples and https://phaser.io/oss/docs
- Three.js WebGPU renderer with WebGL2 fallback: https://threejs.org/manual/pages/webgpurenderer
- Three.js glTF 2.0 loader and supported compression/material extensions: https://threejs.org/docs/pages/GLTFLoader.html
- Three.js KTX2/Basis Universal loader: https://threejs.org/docs/pages/KTX2Loader.html
- Tiled JSON map format, layers, tile IDs and orientation: https://doc.mapeditor.org/en/stable/reference/json-map-format/
- MDN WebGPU API availability and security context requirements: https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API
- MDN Web Audio best practices and autoplay/lifecycle guidance: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- MDN web game platform overview (graphics, audio, input, networking, storage): https://developer.mozilla.org/en-US/docs/Games/Introduction
- MCP specification and tool safety / human-in-the-loop guidance: https://modelcontextprotocol.io/specification/2026-07-28 and https://modelcontextprotocol.io/specification/2026-07-28/server/tools

## Required next gates

1. Run the new GitHub Actions workflow and fix every TypeScript, unit-test and production-build failure.
2. Generate and commit the npm lockfile; move CI to `npm ci`.
3. Add server route tests for OAuth state mismatch/expiry/replay, exact-origin CSRF, rate-limit bounds, token allowlist and oversized payloads.
4. Add bytecode/archive fuzz tests and property tests for malformed binary inputs.
5. Add genre contract tests for every supported template and explicit unsupported-feature tests.
6. Add browser tests for mobile touch cancellation, hidden-tab pause/resume, audio lifecycle, asset disposal and save/load.
7. Build a real perspective-3D renderer behind an explicit capability adapter before enabling 3D claims.
8. Implement vehicle dynamics and track data as a dedicated simulation module before claiming vehicle racing.
9. Validate actual device budgets on low-end Android/WebView; do not infer physical performance from static estimates.

## Verification status

**CI verified on the feature branch**

- Latest fully verified source commit before the current performance-report correction: `a944f2c0b03eed067ac5a167a25e4c0b02ac67d5`.
- GitHub Actions run: https://github.com/bowoheru37-crypto/Mungil-engine-prompt-/actions/runs/47014550608 — **success**.
- Locked dependency installation (`npm ci`): PASS.
- TypeScript validation (`npm run lint`): PASS.
- Engine + prompt tests: **47/47 PASS** on the verified commit above; performance-report and fallback-warning regression tests are added afterward and await the next CI run.
- Production web build: PASS. Main JavaScript bundle: 657.38 kB minified / 194.29 kB gzip.
- Not run: browser/Playwright end-to-end tests, server security penetration tests, real mobile browser/WebView profiling, thermal/battery tests and physical itel device verification.

### Library workspace boundary

The Library's latest documented editable working source remains RUN45, a reconstructed RUN43 workspace with 412/412 focused tests; RUN47/RUN48 were not surfaced as a complete editable source archive. The GitHub repository changed in this branch is a separate React/Vite prompt-generator implementation. These changes are **not** a source-level merge into the RUN45 canonical workspace and do not update the Studio/PWA/Android runtime mirrors. Do not merge the two source trees without the exact editable workspace files and a provenance/checksum comparison.


## Latest follow-up verification — 3 December 2026

- Palette theme parser regression suite was added to CI.
- Latest code verification checkpoint: `9d72991b58d45bfb6e956dd20a7d9a387934534e`.
- GitHub Actions run: https://github.com/bowoheru37-crypto/Mungil-engine-prompt-/actions/runs/47035460300 — **success**.
- `npm ci`: PASS; production dependency audit: PASS; full dependency audit (including development dependencies): PASS; TypeScript validation: PASS; engine and prompt tests: **60/60 PASS**; production web build: PASS.
- OAuth timeout hardening, palette keyword regression coverage and full dependency-tree auditing are included in that verified commit.
- Browser E2E, penetration testing, physical Android/WebView profiling and thermal/battery testing remain release gates.
