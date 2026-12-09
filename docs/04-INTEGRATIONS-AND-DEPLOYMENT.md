# 04 · Integrations, MCP Connectors & Mobile Deployment

---

## 1. Server API & Environment Configuration (`server.ts`)

Running `npm run dev` or `npm start` launches Express on port `3000` with Vite middleware (dev) or `dist/` static serving (production).

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Reports server readiness and whether `GEMINI_API_KEY` / GitHub OAuth are configured |
| `/api/providers/status` | `GET` | Reports active LLM provider readiness (`Gemini`, `OpenRouter`, `Meta AI`, `LM Studio`) |
| `/api/providers/complete` | `POST` | Multi-LLM Game Director completion with structured JSON schema validation |
| `/api/ai/asset-blueprint` | `POST` | Optional Gemini-assisted spec enhancement with offline deterministic fallback |
| `/api/ai/director` | `POST` | Grounded AI Game Director reference synthesis endpoint |
| `/api/ai/custom-module` | `POST` | Bounded typed Mungil `.mg` module synthesis & verification endpoint |
| `/api/production/compile` | `POST` | Server-side `compileGameProductionPackage` & `MBIN2` bytecode compilation endpoint |
| `/api/auth/github/status` | `GET` | Checks GitHub OAuth session cookie state (`/auth/callback` flow) |
| `/api/auth/github/url` | `GET` | Generates GitHub OAuth popup authorization URL (`read:user public_repo`) |
| `/api/auth/github/logout` | `POST` | Clears partitioned HttpOnly GitHub session cookie (anti-CSRF protected) |
| `/api/github/inspect` | `POST` | Inspects curated or live GitHub repository metadata for pattern/shader adoption |
| `/api/github/contents` | `POST` | Fetches repository file trees (`GitHubSyncService`) |
| `/api/github/file` | `POST` | Fetches bounded raw shader/config files for adaptation |
| `/api/github/issues` | `POST` | Fetches active issues for bug/feature triage (`GitHubIssueService`) |
| `/api/github/push` | `POST` | Commits exported scenes, GDD, and metadata to a target GitHub repo via OAuth session or `GITHUB_TOKEN` |

**Security (`serverSecurity.ts` & `llmProviders.ts`):** Secrets (`GEMINI_API_KEY`, `GITHUB_CLIENT_SECRET`, `GITHUB_TOKEN`, OpenRouter/Meta keys) stay strictly in server-side `process.env`. Mutating `POST /api/*` routes enforce `Origin`/`Referer` + `X-Requested-With: MungilEngineV7` anti-CSRF checks, sliding-window rate limits, SVG XSS sanitization (`sanitizeSvgMarkup`), repository slug/path traversal guards, bounded OAuth session/nonce stores, strict `try/finally` request timeout cleanup, and IPv4/IPv6 hex SSRF filtering (`::ffff:169.254.*` / `::ffff:a9fe:*` / loopback/private CIDRs) on LM Studio base URLs.

---

## 2. GitHub Integration Services & 8-Engine Cleanroom Exporters

- **`githubConnectors.ts`:** Curated OSS & cleanroom ecosystem catalog covering 8 repository categories plus `ENGINE_ECOSYSTEM_PROFILES` for **Godot**, **PlayCanvas**, **Unity URP**, **Unreal Mobile**, **Ikemen GO (MUGEN)**, **RPG Maker MZ**, **GDevelop**, and **Cocos Engine**.
- **`githubSyncService.ts`:** `GitHubSyncService` fetches repo contents, adopts shaders/assets into `GitHubAdoptedBundle`, serializes cleanroom scenes for all 8 engine families (`exportSceneForEngineFamily`), prepares Git sync bundles (`buildProjectGitHubSyncBundle`), and pushes commits via `/api/github/push` (`pushBundleToGitHub`).
- **`githubIssueService.ts`:** `GitHubIssueService` resolves the active repo slug, fetches & classifies open issues (`bug` / `feature` / `other`), sanitizes external URLs, and tracks triage status (`open` -> `in_progress` -> `resolved`).

---

## 3. Multi-LLM Plugins & MCP Server Setup (`agentSkills.ts` & `mcp.json`)

Exportable agent connectors are built-in for 8 AI coding platforms:

| Platform | Generated File | Install Location |
| :--- | :--- | :--- |
| **Claude Code / Desktop** | `CLAUDE.md` + `mcp.json` | `./CLAUDE.md` + `claude_desktop_config.json` |
| **ChatGPT / Codex** | `AGENTS.md` + OpenAPI 3.1 JSON | `./AGENTS.md` or Custom GPT Actions |
| **Gemini CLI / AI Studio** | `GEMINI.md` | `./GEMINI.md` or `.gemini/skills/mungil-engine/SKILL.md` |
| **Grok (xAI)** | `GROK_INSTRUCTIONS.md` | Grok Project custom instructions |
| **Qwen / Cline / RooCode** | `QWEN_AGENT.md` + `mcp.json` | `.qwen/skills/` or `.clinerules/` |
| **Cursor / Windsurf** | `MUNGIL_CURSOR_RULE.mdc` | `.cursor/rules/mungil-engine.mdc` |
| **GitHub Copilot** | `COPILOT_INSTRUCTIONS.md` | `.github/copilot-instructions.md` |

---

## 4. Progressive Web App & Android SDK 35 Release Build

- **Offline PWA (`vite.config.ts`, `OfflineToast.tsx`, `PWAInstallButton.tsx`):** Caches core shell assets offline cleanly and displays live connectivity state toasts.
- **Android APK Release (Capacitor + AGP 8.7.3 + Kotlin 2.0.21 + compileSdk/targetSdk 35):**
  `generatePlatformTargetSpec(..., 'apk', ...)` emits clean Kotlin/Gradle configs free of deprecated APIs for low-end `armeabi-v7a`/`arm64-v8a` devices:
  ```bash
  npm run build
  npx cap sync android
  cd android && ./gradlew assembleRelease
  ```

---

## 5. Consolidated Development Milestones (v6 -> v7.0.0)

- **v6.x -> v7.0.0:** Introduced Zero-GC `SoAWorld` ECS, 12 Procedural Art Styles, 14 Game Genres, automatic v6.1 -> v7.0.0 save migration with tamper bounds clamping.
- **Qolbu & 3D Pass:** Added 9 Larangan Mutlak audit + 2000-event fuzz suite, `QolbuSpace3D` (Y-up projection, 35m culling, LOD0-LOD2, 500m Origin Rebasing), and `batchProcessor.ts` AI heuristic texture/mesh decimation (`60K -> <=800 tris`).
- **GitHub Services Pass:** Integrated `GitHubSyncService` (read + push sync), `GitHubIssueService`, and `GitHubAdoptedBundle`.
- **Stage-1 Binary Foundation & Unified 4-Screen UI:** Consolidated frontend into `Prompt -> Loading -> Gameplay <-> 3-Generator Editor`, unified LE/F32 I/O, IEEE CRC-32, FNV-1a, zero-alloc RLE/`PAK1`/`MPAK7`, XSS/prototype-pollution Quarantine, and shareable `mungil.asset.metadata.v1` exports.
- **Multi-Engine Forge & Libraries Pass:** Added `gameForgePipeline.ts` (cross-engine 2D/2.5D/3D reference matching, GDD/HUD/IO/AI/Audio compiler, automatic Itel A70 optimizer), 8 cleanroom scene exporters, shaded natural procedural assets (`gameAtlas.ts` + `artStyles.ts`), and `Pustaka User` / `Pustaka Umum` persistent game libraries.
- **Cross-Dimension Engine, Animation Rig, IR Optimizer & Security Hardening Pass:** Unified all 6 dimension classes and 10 camera perspectives in `dimensionEngine.ts`, added lossless PNG/SVG/WebP 8-state movement rig synthesis (`synthesizeImageMovementRig`), added Typed Mungil IR optimization (`optimizeTypedIr`), MBIN2 disassembly (`disassembleMbin2ToAsm`), and `JMP` self-loop verification, and hardened all backend `POST` endpoints, SVG sanitizer, GLB bounds, and IPv6 SSRF filters.
