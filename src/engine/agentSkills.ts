/**
 * Multi-Platform AI Agent, MCP Connector & Complete Engine Skills Exporter (Mungil Engine V7).
 * Installable instruction sets, prompt playbooks, MCP JSON & OpenAPI specs for:
 * - Claude Code / Claude Desktop (.claude/skills/mungil-engine/SKILL.md + CLAUDE.md + mcp.json)
 * - ChatGPT Custom GPT Actions / OpenAI Codex (CHATGPT_CODEX.md + AGENTS.md + OpenAPI 3.1 JSON)
 * - Gemini CLI / AI Studio (GEMINI.md + .gemini/skills/mungil-engine/SKILL.md)
 * - Grok / xAI Projects (GROK_INSTRUCTIONS.md)
 * - Qwen-Coder / Qwen-Agent / Cline / RooCode (QWEN_AGENT.md)
 * - Cursor / Windsurf (.cursor/rules/mungil-engine.mdc)
 * - GitHub Copilot (.github/copilot-instructions.md)
 * - Universal AGENTS.md + MCP Tool JSON Manifest
 */

import type { AgentPlatformId, AgentSkillFile } from './types';

export interface PromptPlaybookEntry {
  id: string;
  domain: '3D Mesh AI' | 'Video 2D/3D AI' | 'Game Forge' | 'Image-to-Asset' | 'In-App MCP';
  title: string;
  formula: string;
  promptExample: string;
  whyEffective: string;
}

export interface ConnectorSetupGuide {
  platform: AgentPlatformId;
  label: string;
  configPath: string;
  installSteps: string[];
  verifyCommand: string;
}

export const PROMPT_PLAYBOOK_GUIDE: PromptPlaybookEntry[] = [
  {
    id: 'mesh_3d',
    domain: '3D Mesh AI',
    title: '60K -> Itel A70 Articulated 3D Mesh',
    formula: '[Archetype Keyword] + [Material/Color Cue] + [Silhouette Parts]',
    promptExample: 'Armored Dawn Guardian Knight with glowing cyan blade and flowing cape',
    whyEffective:
      'Trigger kata "knight/guardian" mengaktifkan rig artikulasi 12-komponen (<=800 tris), sedangkan kata "tower/citadel", "ship/hover", atau "crystal/gem" memilih template arsitektur/kendaraan/kristal yang terdekode otomatis.',
  },
  {
    id: 'video_2d_3d',
    domain: 'Video 2D/3D AI',
    title: 'Multi-Keyframe Action Storyboard (2D & 3D)',
    formula: '[Subjek] + [Urutan Kata Kerja Aksi] + [Tujuan/Klimaks]',
    promptExample: 'Bowo jalan lalu lompat tebing, dash parry kilat, serang burst boss hingga menang',
    whyEffective:
      'Parser memetakan token ID/EN (diam/idle, jalan/walk, lari/run, lompat/jump, terbang/fly, dash/parry, shield, serang/attack, cast/sihir, kick, burst, orbit, spin, win/menang) menjadi keyframe animasi berurutan.',
  },
  {
    id: 'game_forge',
    domain: 'Game Forge',
    title: 'InstaPlay Complete Game Blueprint',
    formula: '[Kamera/Perspektif] + [Genre] + [Mode AI]',
    promptExample: 'FPS Raycast Dungeon Roguelike with AI Autopilot',
    whyEffective:
      'Memicu konektor perspektif (fps_raycast / iso_fixed / follow_3_4), hybrid renderer (raycast_pseudo3d / mode7_voxel / isometric_painter), dan mode AI (coop / autopilot) dalam satu kali generasi.',
  },
  {
    id: 'image_asset',
    domain: 'Image-to-Asset',
    title: 'Upload Image -> 12 Art Styles + 3D + I2V',
    formula: '[Sprite/Foto Background Kontras] + [Resolusi 16/24/32] + [Style Preset]',
    promptExample: 'Hero sprite PNG dengan latar polos -> 24x24 -> Anime/Cyberpunk -> Auto BG + Outline + Convert 3D',
    whyEffective:
      '4-corner background keying membersihkan latar seragam otomatis, neighbor outline memperjelas siluet pada layar HP kecil, dan row-span greedy merging menjaga mesh hasil ekstrusi <=800 tris.',
  },
  {
    id: 'inapp_mcp',
    domain: 'In-App MCP',
    title: 'Kontrol Engine Real-Time via Chat MCP',
    formula: '[Kata Kerja Perintah MCP] + [Target Sistem/Babak/Konektor]',
    promptExample: 'Buatkan game baru Isometric Cyber Arena bersama AI Luma lalu jalankan audit Qolbu',
    whyEffective:
      'Router MCP mengeksekusi tool langsung (mcp.create_game_project, mcp.apply_connector, mcp.set_ai_mode, mcp.run_qolbu_audit) tanpa alokasi memori tambahan.',
  },
];

export const CONNECTOR_SETUP_GUIDES: ConnectorSetupGuide[] = [
  {
    platform: 'claude',
    label: 'Claude Code & Claude Desktop (Anthropic)',
    configPath: 'CLAUDE.md + ~/.claude/skills/mungil-engine/SKILL.md + mcp.json',
    installSteps: [
      'Download CLAUDE.md dan letakkan di root proyek atau ~/.claude/skills/mungil-engine/SKILL.md.',
      'Untuk Claude Desktop, gabungkan isi mcp.json ke ~/Library/Application Support/Claude/claude_desktop_config.json (macOS) atau %APPDATA%\\Claude\\claude_desktop_config.json (Windows).',
      'Jalankan server lokal (npm run dev) agar endpoint /api/ai/asset-blueprint dan /api/github/inspect aktif.',
    ],
    verifyCommand: 'mkdir -p .claude/skills/mungil-engine && cp CLAUDE.md .claude/skills/mungil-engine/SKILL.md',
  },
  {
    platform: 'chatgpt',
    label: 'ChatGPT Custom GPT & OpenAI Codex CLI',
    configPath: 'AGENTS.md / CHATGPT_CODEX.md + openapi-mungil-v7.json',
    installSteps: [
      'Untuk OpenAI Codex CLI, salin AGENTS.md dan CHATGPT_CODEX.md ke root repositori.',
      'Untuk ChatGPT Custom GPT, buka Explore GPTs -> Create -> Configure -> Actions -> Import openapi-mungil-v7.json dan arahkan servers.url ke URL aplikasi Anda.',
      'Paste ringkasan CHATGPT_CODEX.md ke kolom Instructions pada Custom GPT.',
    ],
    verifyCommand: 'cp AGENTS.md ./AGENTS.md && cp CHATGPT_CODEX.md ./CHATGPT_CODEX.md',
  },
  {
    platform: 'gemini',
    label: 'Gemini CLI & Google AI Studio',
    configPath: 'GEMINI.md + .gemini/skills/mungil-engine/SKILL.md',
    installSteps: [
      'Salin GEMINI.md ke root proyek agar Gemini CLI otomatis memuat kontrak Zero-GC & Itel A70.',
      'Opsional: pasang sebagai skill folder di .gemini/skills/mungil-engine/SKILL.md.',
      'Set GEMINI_API_KEY pada .env server untuk mengaktifkan gemini-4-hydrogen di server.ts.',
    ],
    verifyCommand: 'mkdir -p .gemini/skills/mungil-engine && cp GEMINI.md .gemini/skills/mungil-engine/SKILL.md',
  },
  {
    platform: 'grok',
    label: 'Grok Workspaces (xAI)',
    configPath: 'GROK_INSTRUCTIONS.md',
    installSteps: [
      'Buka Grok -> Workspaces / Custom Instructions.',
      'Copy seluruh isi GROK_INSTRUCTIONS.md ke System Instructions workspace game Anda.',
      'Gunakan format prompt dari Prompt Playbook (3D / Video / Game Forge) untuk output kode TypeScript yang langsung kompatibel.',
    ],
    verifyCommand: '# Paste GROK_INSTRUCTIONS.md into Grok Workspace -> Custom System Instructions',
  },
  {
    platform: 'qwen',
    label: 'Qwen-Coder / Qwen-Agent / Cline / RooCode',
    configPath: 'QWEN_AGENT.md + .clinerules/mungil-engine.md + mcp.json',
    installSteps: [
      'Salin QWEN_AGENT.md ke .qwen/skills/mungil-engine.md atau .clinerules/mungil-engine.md.',
      'Impor mcp.json ke pengaturan MCP Servers pada Cline / RooCode / Qwen-Agent.',
      'Pastikan setiap perubahan lolos tsc --noEmit dan tsx --test src/game/rules.test.ts.',
    ],
    verifyCommand: 'mkdir -p .qwen/skills .clinerules && cp QWEN_AGENT.md .qwen/skills/mungil-engine.md && cp QWEN_AGENT.md .clinerules/mungil-engine.md',
  },
  {
    platform: 'cursor',
    label: 'Cursor IDE & Windsurf',
    configPath: '.cursor/rules/mungil-engine.mdc + mcp.json',
    installSteps: [
      'Buat folder .cursor/rules/ dan simpan MUNGIL_CURSOR_RULE.mdc di dalamnya (atau sebagai .windsurfrules di root).',
      'Aktifkan MCP Server di Cursor Settings -> MCP menggunakan mcp.json.',
      'Rules dengan globs: src/** otomatis membimbing Composer & Agent Mode agar Zero-GC.',
    ],
    verifyCommand: 'mkdir -p .cursor/rules && cp MUNGIL_CURSOR_RULE.mdc .cursor/rules/mungil-engine.mdc',
  },
  {
    platform: 'github_copilot',
    label: 'GitHub Copilot & GitHub Repositories',
    configPath: '.github/copilot-instructions.md + GitHub Integration Service',
    installSteps: [
      'Simpan COPILOT_INSTRUCTIONS.md sebagai .github/copilot-instructions.md di repositori GitHub Anda.',
      'Gunakan tab AI + MCP -> GitHub Integration Service di dalam aplikasi untuk memindai repo OSS (3D/Video/Shader/Engine) dan mengadopsi shader GLSL ES 1.00 + konfigurasi kamera secara otomatis.',
      'Sertakan /LICENSE (MIT) dan THIRD_PARTY_NOTICES untuk kepatuhan cleanroom OSS.',
    ],
    verifyCommand: 'mkdir -p .github && cp COPILOT_INSTRUCTIONS.md .github/copilot-instructions.md',
  },
  {
    platform: 'universal',
    label: 'Universal AGENTS.md & MCP Standard',
    configPath: 'AGENTS.md + mcp.json',
    installSteps: [
      'Letakkan AGENTS.md, LICENSE, dan mcp.json di root repositori.',
      'Dapat dibaca oleh semua agen berbasis standar AGENTS.md (Codex, Claude, Gemini, Cline, Goose, Aider).',
    ],
    verifyCommand: 'cp AGENTS.md ./AGENTS.md',
  },
];

const CORE_ENGINE_SKILL_BODY = `# Mungil Engine V7 — Complete Mobile, Procedural & Pseudo-3D Game Development Skill

## 1. Core Architecture & Qolbu 9 Larangan Mutlak (Itel A70 / Low-Entry Android)
- Fixed-timestep simulation loop: 1/30s (Eco), 1/60s (Mid/HD), clamped dt <= 0.05s, max 3 catch-up steps.
- Zero-GC SoA ECS (\`SoAWorld\`): TypedArrays (\`Float32Array\`, \`Uint16Array\`) with O(1) free-list & dense active list (MAX_ENTITIES = 128–1024).
- Particle ring buffer (\`ParticlePool\`, 160 slots): update in-place, never allocate inside \`requestAnimationFrame\`.
- Dynamic resolution scaling via EMA frame-time tracking (0.60x–1.00x) with >24px resize hysteresis.
- Asset Manager (\`AssetManager\`): Ref-counted LRU eviction under 2 MB Eco / 4 MB Standard budget via \`assetManager.loadLevelBundle(level)\`.
- Security & Stability: \`validateMoveBounds()\` rejects NaN/Inf/speed-hacks; \`storage.ts\` signs slots with FNV-1a checksums and clamps tampered stats.

## 2. Zero-GC Procedural Pipeline & Image-to-2D/3D/I2V AI
- \`src/engine/proceduralPipeline.ts\`: Static TypedArray scratch buffers (\`HEIGHT_SCRATCH\`, \`PLATFORM_SCRATCH\`, \`UI_RECT_SCRATCH\`) for:
  - \`generateProceduralTerrainZeroGc(seed, mode, biome)\`
  - \`generateProceduralLevelZeroGc(seed, opts)\` -> playable \`LevelDefinition\` accepted by \`createLevelWorld(..., levelDefOverride)\`
  - \`generateProceduralUiLayoutZeroGc(seed, preset, styleId, w, h)\` + \`uiLayoutToTouchConfig(layout, prev)\` (>=44px touch compliant)
- \`src/engine/imageToAsset.ts\`: \`analyzeRgbaToStyledAsset()\` (corner BG removal, Bayer 2x2 dither, neighbor outline, all 12 Art Styles), \`imageAnalysisToCharacterSpec()\`, \`extrudeImageAnalysisToMesh3D()\` (row-span greedy merge, 60K pipeline -> <=800 tri Hero / <=200 tri Prop Itel A70 auto-conversion, \`.OBJ\` & \`.glTF 2.0\` export).

## 3. GitHub Integration Service, 3D AI & 2D/3D Video AI
- \`src/engine/githubConnectors.ts\`: 8 curated & live-synced categories (including \`3d_mesh_generators\`, \`video_animation_ai\`, \`shaders_materials\`, \`ai_game_generators\`). Call \`adoptGitHubRepoIntoEngine(repoOrId, aiAssist)\` to auto-configure Hybrid Render Mode, Camera Preset, Style, and GLSL ES 1.00 shader snippets.
- \`generateMesh3DFromPrompt()\`: TripoSR / Hunyuan3D / OpenLRM parity with \`conversion: Mesh3DRuntimeConversion\` (<=60,000 pipeline tris -> <=800 runtime tris).
- \`composeMovieFromPrompt(prompt, seed, weather, config)\`: Supports \`2D | 3D\`, all 12 Art Styles, \`24 | 30 FPS\`, \`static | pan | dolly | orbit\`, Indonesian/English action verbs, and I2V uploaded sprite playback.

## 4. Full-Stack Server & API Endpoints (\`server.ts\`, Port 3000)
- \`GET /api/health\`: Runtime status + server-side Gemini availability.
- \`POST /api/ai/asset-blueprint\`: Server-side \`@google/genai\` (\`gemini-4-hydrogen\`) structured JSON asset refinement with deterministic offline fallback when \`GEMINI_API_KEY\` is unset.
- \`POST /api/github/inspect\`: Live GitHub repo metadata + Gemini adaptation notes.

## 5. Procedural 2D / 2.5D / Fake-3D Rendering & Audio APIs
- \`drawBowoCharacter(ctx, x, y, size, style, opts)\`: 8 FSM poses (\`idle|walk|jump|fall|attack|dash|hurt|ko\`) across 12 Art Styles + \`3D-Stack\`.
- \`renderRaycastCorridor()\`, \`renderMode7Horizon()\`, \`renderVoxelHeightmapTerrain()\`, \`QolbuSpace3D\` (Y-Up LookAt, 35m cull, 3-level LOD, 500m Origin Rebase).
- \`soundEngine.startTracker(level)\` + \`soundEngine.playSfx(kind, panX)\` (0 KB Web Audio synth + 30% BGM ducking).
- \`MungilE\` 1-line API: \`E.create\`, \`E.move\`, \`E.on\`, \`E.playSound\`, \`E.setMode\`, \`E.setPhysics\`, \`E.cameraShake\`, \`E.save\`.

## 6. Licensing & Verification Checklist
- License: **MIT** (\`/LICENSE\`). Cleanroom rewrites only — strictly ZERO GPL/AGPL runtime dependencies.
- Run \`npx tsx --test src/game/rules.test.ts\` (0 failures), \`npm run lint\` (\`tsc --noEmit\`), and \`npm run build\`.
`;

export function buildAgentSkillPack(): AgentSkillFile[] {
  return [
    {
      filename: 'CLAUDE.md',
      platform: 'claude',
      title: 'Claude Code & Claude Desktop Skill + MCP Loader',
      summary: 'Place in project root as CLAUDE.md or ~/.claude/skills/mungil-engine/SKILL.md and pair with mcp.json.',
      content: `# CLAUDE.md — Mungil Engine V7 Agent Guide

When building, optimizing, or extending games in this workspace:
- Always preserve existing engine constructors (\`SoAWorld\`, \`AssetManager\`, \`SoundEngine\`, \`MungilEngineApi\`).
- Keep \`@google/genai\` strictly server-side inside \`server.ts\` — never leak keys to client bundles.
- Target low-entry mobile Android (Itel A70): <= 35 draw calls/frame, <= 48 MB heap, >= 44px touch hitboxes, <= 800 runtime tris (converted from <= 60K pipeline).
- Load \`src/engine/assetManager.ts\` level bundles before spawning biomes and verify with \`npx tsx --test src/game/rules.test.ts\` + \`npm run lint\` + \`npm run build\`.

---
${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'CHATGPT_CODEX.md',
      platform: 'chatgpt',
      title: 'ChatGPT Custom GPT Instructions & OpenAI Codex Guide',
      summary: 'Use with OpenAI Codex CLI (AGENTS.md) or paste into ChatGPT Custom GPT Instructions alongside OpenAPI Action JSON.',
      content: `# CHATGPT_CODEX.md — Mungil Engine V7 Instructions for ChatGPT & Codex

Role: Senior Mobile & Web Game Engine Engineer for Mungil Engine V7 (Bowo: Guardian of Light).

## Effective Prompting & Action Protocol
- When generating 3D meshes, keep runtime geometry <= 800 tris (Character) / <= 200 tris (Prop) while documenting 60K -> Itel A70 conversion metadata.
- When generating 2D/3D video storyboards, emit sequential action verbs (\`jalan\`, \`lompat\`, \`dash\`, \`parry\`, \`serang\`, \`burst\`, \`menang\`) mapped to \`composeMovieFromPrompt()\`.
- When calling REST Actions via OpenAPI (\`openapi-mungil-v7.json\`), use \`/api/health\`, \`/api/ai/asset-blueprint\`, and \`/api/github/inspect\`.

${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'GEMINI.md',
      platform: 'gemini',
      title: 'Gemini CLI & Google AI Studio Skill Definition',
      summary: 'Place in project root as GEMINI.md or .gemini/skills/mungil-engine/SKILL.md.',
      content: `---
name: mungil-engine-v7
description: Mobile-first 2D, 2.5D, Pseudo-3D, Image-to-3D/Video AI, and Zero-GC Procedural Pipeline skill for Itel A70 optimization.
---

# GEMINI.md — Mungil Engine V7 Agent Instructions

1. Inspect \`src/engine/\` modules before editing; extend cleanly without breaking existing exports.
2. Route procedural levels/terrain/UI through \`src/engine/proceduralPipeline.ts\` and image uploads through \`src/engine/imageToAsset.ts\`.
3. Route server-side Gemini calls exclusively through \`server.ts\` using \`gemini-4-hydrogen\`.
4. Ensure responsive mobile layouts (390px) and desktop layouts (1440px) have zero horizontal overflow.

${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'GROK_INSTRUCTIONS.md',
      platform: 'grok',
      title: 'Grok Custom System Instructions & Engine Rules',
      summary: 'Paste into Grok Workspaces / Custom System Instructions for Mungil Engine V7 synthesis.',
      content: `# Grok Agent Instructions — Mungil Engine V7

You are a senior mobile & Web game engine engineer specializing in ultra-lightweight 2D, 2.5D, and Fake-3D Canvas architectures for Itel A70 (2 GB RAM, 30 FPS).

## Strict Coding & Generation Directives
- Use \`src/engine/pseudo3d.ts\` & \`src/engine/qolbuSpace3d.ts\` (<35 draw calls) rather than heavy desktop WebGL libraries.
- Mutate pre-allocated TypedArrays in \`SoAWorld\`, \`ParticlePool\`, and \`proceduralPipeline.ts\`.
- Always respect MIT cleanroom rules: reject any GPL/AGPL snippets; adopt only MIT/Apache-2.0/BSD patterns via \`adoptGitHubRepoIntoEngine()\`.

${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'QWEN_AGENT.md',
      platform: 'qwen',
      title: 'Qwen-Coder / Qwen-Agent / Cline Tooling & Skill Spec',
      summary: 'Compatible with Qwen-Agent, Qwen3-Coder, Cline (.clinerules), and RooCode workspaces.',
      content: `# QWEN_AGENT.md — Mungil Engine V7 Specification

\`\`\`yaml
agent_name: mungil-v7-game-architect
license: MIT
runtime_target: android_low_entry_itel_a70
fps_budget: 30-60
memory_budget_mb: 48
pipeline_tris_cap: 60000
runtime_tris_cap: 800
skills:
  - soa_ecs_zero_gc
  - zero_gc_procedural_terrain_level_ui
  - image_to_2d_3d_video_12_styles
  - github_ai_repo_adoption
  - pseudo3d_sprite_stack_raycast
  - procedural_audio_4ch_tracker
  - android_sdk35_release_pack
\`\`\`

${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'MUNGIL_CURSOR_RULE.mdc',
      platform: 'cursor',
      title: 'Cursor (.cursor/rules) & Windsurf Engine Rule',
      summary: 'Save as .cursor/rules/mungil-engine.mdc or .windsurfrules to enforce Zero-GC & Itel A70 constraints automatically.',
      content: `---
description: Mungil Engine V7 Zero-GC, Procedural Pipeline, QolbuSpace3D & Itel A70 Engineering Rules
globs:
  - "src/**/*.ts"
  - "src/**/*.tsx"
  - "server.ts"
alwaysApply: true
---

# Cursor / Windsurf Rules — Mungil Engine V7

- Never allocate objects inside 30Hz/60Hz simulation or render ticks.
- Enforce touch hitboxes >= 44px (\`.touch-btn\`) and zero \`backdrop-filter\` over gameplay canvases.
- Keep APK templates aligned with AGP 8.7.3, Kotlin 2.0.21, compileSdk/targetSdk 35, and zero deprecated Android APIs.

${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'COPILOT_INSTRUCTIONS.md',
      platform: 'github_copilot',
      title: 'GitHub Copilot Repository Instructions (.github)',
      summary: 'Place in .github/copilot-instructions.md for GitHub Copilot Chat, Workspace & PR Reviews.',
      content: `# GitHub Copilot Instructions — Mungil Engine V7

This repository implements **Mungil Engine V7 — Bowo: Guardian of Light** (MIT License).
- Run \`npm run lint\` (\`tsc --noEmit\`), \`npm run build\`, and \`npx tsx --test src/game/rules.test.ts\` before completing PRs.
- Use \`src/engine/githubConnectors.ts\` (\`adoptGitHubRepoIntoEngine\`) when integrating new open-source 3D, Video, Shader, or Mobile Engine repositories.
- Reject GPL/AGPL dependencies; document all MIT/Apache-2.0/BSD cleanroom adaptations in \`THIRD_PARTY_NOTICES_TEXT\`.

${CORE_ENGINE_SKILL_BODY}`,
    },
    {
      filename: 'AGENTS.md',
      platform: 'universal',
      title: 'Universal AGENTS.md + MCP Tool Manifest (JSON)',
      summary: 'Standard AGENTS.md + JSON tool schema usable across Claude, ChatGPT Codex, Gemini, Grok, Qwen, Cursor, and Windsurf.',
      content: `# AGENTS.md — Universal AI Agent Contract (Mungil Engine V7)

Works across Claude Code, OpenAI Codex, Gemini CLI, Grok, Qwen-Coder, Cursor, Windsurf, and GitHub Copilot.

## Available Engine MCP & Procedural Tool Commands
\`\`\`json
{
  "tools": [
    { "name": "mcp.explain_engine", "params": { "topic": "qolbu | layer | space3d" } },
    { "name": "mcp.guide_player", "params": { "level": "1 | 2 | 3" } },
    { "name": "mcp.create_game_project", "params": { "prompt": "string", "launch": "boolean" } },
    { "name": "mcp.set_ai_mode", "params": { "mode": "off | coop | autopilot" } },
    { "name": "mcp.apply_connector", "params": { "connectorId": "PerspectiveConnectorId" } },
    { "name": "mcp.run_qolbu_audit", "params": {} },
    { "name": "proc.generate_level", "params": { "seed": "number", "biome": "meadow | storm | obsidian" } },
    { "name": "proc.extrude_image_3d", "params": { "resolution": "16 | 24 | 32", "styleId": "ArtStyleId" } },
    { "name": "github.adopt_repo", "params": { "repoId": "string", "aiAssist": "boolean" } }
  ]
}
\`\`\`

${CORE_ENGINE_SKILL_BODY}`,
    },
  ];
}

export function getInstallCommandSnippet(platform: AgentPlatformId): string {
  switch (platform) {
    case 'claude':
      return 'mkdir -p .claude/skills/mungil-engine && cp CLAUDE.md .claude/skills/mungil-engine/SKILL.md';
    case 'chatgpt':
      return 'cp AGENTS.md ./AGENTS.md && cp CHATGPT_CODEX.md ./CHATGPT_CODEX.md';
    case 'gemini':
      return 'mkdir -p .gemini/skills/mungil-engine && cp GEMINI.md .gemini/skills/mungil-engine/SKILL.md';
    case 'grok':
      return '# Copy GROK_INSTRUCTIONS.md into Grok Project / Custom System Instructions';
    case 'qwen':
      return 'mkdir -p .qwen/skills .clinerules && cp QWEN_AGENT.md .qwen/skills/mungil-engine.md && cp QWEN_AGENT.md .clinerules/mungil-engine.md';
    case 'cursor':
      return 'mkdir -p .cursor/rules && cp MUNGIL_CURSOR_RULE.mdc .cursor/rules/mungil-engine.mdc';
    case 'github_copilot':
      return 'mkdir -p .github && cp COPILOT_INSTRUCTIONS.md .github/copilot-instructions.md';
    case 'universal':
    default:
      return 'cp AGENTS.md ./AGENTS.md';
  }
}

export function exportMcpConfigJson(baseUrl = 'http://localhost:3000'): string {
  return JSON.stringify(
    {
      mcpServers: {
        'mungil-engine-v7': {
          command: 'npx',
          args: ['tsx', 'server.ts'],
          env: {
            PORT: '3000',
            GEMINI_API_KEY: '${GEMINI_API_KEY}',
          },
          restBaseUrl: baseUrl,
          endpoints: ['/api/health', '/api/ai/asset-blueprint', '/api/github/inspect'],
          tools: [
            'mcp.explain_engine',
            'mcp.guide_player',
            'mcp.create_game_project',
            'mcp.set_ai_mode',
            'mcp.apply_connector',
            'mcp.run_qolbu_audit',
          ],
        },
      },
    },
    null,
    2
  );
}

export function exportOpenApiSpecJson(baseUrl = 'http://localhost:3000'): string {
  return JSON.stringify(
    {
      openapi: '3.1.0',
      info: {
        title: 'Mungil Engine V7 Connector API',
        version: '7.1.0',
        description:
          'REST Action & GitHub Inspection API for ChatGPT Custom GPT Actions, Claude Tools, Gemini Extensions, and MCP clients.',
        license: { name: 'MIT' },
      },
      servers: [{ url: baseUrl }],
      paths: {
        '/api/health': {
          get: {
            operationId: 'getEngineHealth',
            summary: 'Check Mungil Engine V7 server and Gemini availability',
            responses: { '200': { description: 'Health payload' } },
          },
        },
        '/api/ai/asset-blueprint': {
          post: {
            operationId: 'generateAiAssetBlueprint',
            summary: 'Refine a 3D mesh, 2D/3D video, or game blueprint using server-side Gemini AI',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      kind: { type: 'string', enum: ['mesh3d', 'video', 'game'] },
                      prompt: { type: 'string' },
                      artStyleId: { type: 'string' },
                      repo: { type: 'string' },
                    },
                    required: ['prompt'],
                  },
                },
              },
            },
            responses: {
              '200': { description: 'Refined blueprint specification' },
              '503': { description: 'Offline Zero-GC fallback notice when GEMINI_API_KEY is unset' },
            },
          },
        },
        '/api/github/inspect': {
          post: {
            operationId: 'inspectGitHubRepoForEngine',
            summary: 'Inspect a GitHub owner/repo and generate Itel A70 / 60K->800 tri adaptation notes',
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      repo: { type: 'string', example: 'VAST-AI-Research/TripoSR' },
                      category: { type: 'string' },
                    },
                    required: ['repo'],
                  },
                },
              },
            },
            responses: {
              '200': { description: 'Repository metadata and adaptation notes' },
            },
          },
        },
      },
    },
    null,
    2
  );
}

export function exportFullAgentBundleJson(): string {
  const files = buildAgentSkillPack();
  return JSON.stringify(
    {
      bundle: 'Mungil-Engine-V7-AI-Agent-Skills-And-Connectors',
      version: '7.2.0',
      license: 'MIT',
      platforms: ['claude', 'chatgpt', 'gemini', 'grok', 'qwen', 'cursor', 'github_copilot', 'universal'],
      files,
      mcpConfig: JSON.parse(exportMcpConfigJson()),
      openApiSpec: JSON.parse(exportOpenApiSpecJson()),
      promptPlaybook: PROMPT_PLAYBOOK_GUIDE,
      connectorGuides: CONNECTOR_SETUP_GUIDES,
    },
    null,
    2
  );
}
