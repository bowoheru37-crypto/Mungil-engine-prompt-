/**
 * GitHubSyncService (Mungil Engine V7).
 * Provides:
 * - GitHub OAuth popup authentication & session status via server-side /api/auth/github/*
 * - Live repository contents & raw asset/shader fetching via /api/github/contents + /api/github/file (with offline curated tree fallback)
 * - Direct integration into GitHubAdoptedBundle & AssetManager for shader, texture, and 3D mesh importing
 */

import { assetManager } from './assetManager';
import { adoptGitHubRepoIntoEngine, CURATED_GITHUB_PLUGINS, mergeGitHubRepoBundles } from './githubConnectors';
import { hashPromptSeed } from './proceduralPipeline';
import type {
  ArtStyleId,
  EngineFamilyId,
  GitHubAuthStatus,
  GitHubProjectSyncBundle,
  GitHubPushFile,
  GitHubPushResult,
  GitHubRepoContentEntry,
  GitHubRepoContentResult,
  GitHubRepoPlugin,
  GitHubSyncImportResult,
  GeneratedGddPlan,
  LevelDefinition,
} from './types';

function classifyFileAssetKind(name: string, type: string): GitHubRepoContentEntry['assetKind'] {
  if (type === 'dir') return 'dir';
  const lower = name.toLowerCase();
  if (/\.(glsl|vert|frag|wgsl|hlsl|shader)$/.test(lower)) return 'shader';
  if (/\.(obj|gltf|glb|fbx|ply)$/.test(lower)) return 'mesh3d';
  if (/\.(png|jpg|jpeg|webp|svg|bmp|tga)$/.test(lower)) return 'texture2d';
  if (/\.(json|yaml|yml|toml|cfg)$/.test(lower)) return 'config';
  return 'code';
}

function buildCuratedFallbackEntries(repo: string): GitHubRepoContentEntry[] {
  const lower = repo.toLowerCase();
  if (lower.includes('tripo') || lower.includes('hunyuan') || lower.includes('lrm') || lower.includes('gltf')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 8400, sha: 'offline-readme', assetKind: 'code' },
      { name: 'mobile_lambert_fog.frag', path: 'shaders/mobile_lambert_fog.frag', type: 'file', size: 1240, sha: 'offline-frag', assetKind: 'shader' },
      { name: 'hero_lowpoly_a70.gltf', path: 'assets/hero_lowpoly_a70.gltf', type: 'file', size: 28400, sha: 'offline-gltf', assetKind: 'mesh3d' },
      { name: 'atlas_1024_astc.png', path: 'textures/atlas_1024_astc.png', type: 'file', size: 164000, sha: 'offline-tex', assetKind: 'texture2d' },
    ];
  }
  if (lower.includes('wan') || lower.includes('framepack') || lower.includes('mochi') || lower.includes('animate')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 9200, sha: 'offline-readme', assetKind: 'code' },
      { name: 'temporal_blend.glsl', path: 'shaders/temporal_blend.glsl', type: 'file', size: 1480, sha: 'offline-shader', assetKind: 'shader' },
      { name: 'motion_keyframes.json', path: 'configs/motion_keyframes.json', type: 'file', size: 4200, sha: 'offline-cfg', assetKind: 'config' },
    ];
  }
  if (lower.includes('playcanvas')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 7800, sha: 'offline-pc-readme', assetKind: 'code' },
      { name: 'forward_mobile_standard.glsl', path: 'src/scene/shader-lib/chunks/standard/frag/forward_mobile_standard.glsl', type: 'file', size: 1820, sha: 'offline-pc-shader', assetKind: 'shader' },
      { name: 'entity_scene_preset.json', path: 'examples/assets/entity_scene_preset.json', type: 'file', size: 3200, sha: 'offline-pc-json', assetKind: 'config' },
      { name: 'hero_lowpoly_pc.glb', path: 'examples/assets/models/hero_lowpoly_pc.glb', type: 'file', size: 31200, sha: 'offline-pc-glb', assetKind: 'mesh3d' },
    ];
  }
  if (lower.includes('godot')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 8100, sha: 'offline-gd-readme', assetKind: 'code' },
      { name: 'mobile_canvas_item.glsl', path: 'drivers/gles3/shaders/mobile_canvas_item.glsl', type: 'file', size: 1640, sha: 'offline-gd-shader', assetKind: 'shader' },
      { name: 'bowo_guardian.tscn', path: 'scenes/bowo_guardian.tscn', type: 'file', size: 2800, sha: 'offline-gd-tscn', assetKind: 'config' },
      { name: 'atlas_pixel_tiles.png', path: 'assets/atlas_pixel_tiles.png', type: 'file', size: 18400, sha: 'offline-gd-tex', assetKind: 'texture2d' },
    ];
  }
  if (lower.includes('unity')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 9400, sha: 'offline-uni-readme', assetKind: 'code' },
      { name: 'URP_MobileSimpleLit.hlsl', path: 'Shaders/URP_MobileSimpleLit.hlsl', type: 'file', size: 1920, sha: 'offline-uni-shader', assetKind: 'shader' },
      { name: 'MainRealm.unity', path: 'Assets/Scenes/MainRealm.unity', type: 'file', size: 6400, sha: 'offline-uni-scene', assetKind: 'config' },
      { name: 'HeroModularLowPoly.fbx', path: 'Assets/Models/HeroModularLowPoly.fbx', type: 'file', size: 32000, sha: 'offline-uni-mesh', assetKind: 'mesh3d' },
    ];
  }
  if (lower.includes('unreal') || lower.includes('epicgames')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 11200, sha: 'offline-ue-readme', assetKind: 'code' },
      { name: 'MobileForwardBasePass.hlsl', path: 'Engine/Shaders/MobileForwardBasePass.hlsl', type: 'file', size: 2240, sha: 'offline-ue-shader', assetKind: 'shader' },
      { name: 'HeroGuardian.umap.json', path: 'Content/Maps/HeroGuardian.umap.json', type: 'file', size: 5800, sha: 'offline-ue-map', assetKind: 'config' },
      { name: 'SK_HeroLowPoly_LOD0.glb', path: 'Content/Meshes/SK_HeroLowPoly_LOD0.glb', type: 'file', size: 34800, sha: 'offline-ue-mesh', assetKind: 'mesh3d' },
    ];
  }
  if (lower.includes('ikemen') || lower.includes('mugen')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 7100, sha: 'offline-ik-readme', assetKind: 'code' },
      { name: 'stage_guardian.def', path: 'stages/stage_guardian.def', type: 'file', size: 2600, sha: 'offline-ik-stage', assetKind: 'config' },
      { name: 'fighter_palette_rim.glsl', path: 'data/shaders/fighter_palette_rim.glsl', type: 'file', size: 1380, sha: 'offline-ik-shader', assetKind: 'shader' },
      { name: 'fighter_sheet_atlas.png', path: 'chars/hero/fighter_sheet_atlas.png', type: 'file', size: 29400, sha: 'offline-ik-tex', assetKind: 'texture2d' },
    ];
  }
  if (lower.includes('rpgmaker') || lower.includes('rpg-maker')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 6800, sha: 'offline-rm-readme', assetKind: 'code' },
      { name: 'Map001.json', path: 'data/Map001.json', type: 'file', size: 4900, sha: 'offline-rm-map', assetKind: 'config' },
      { name: 'Actors.json', path: 'data/Actors.json', type: 'file', size: 2200, sha: 'offline-rm-actors', assetKind: 'config' },
      { name: 'OverworldTiles_A2.png', path: 'img/tilesets/OverworldTiles_A2.png', type: 'file', size: 22600, sha: 'offline-rm-tex', assetKind: 'texture2d' },
    ];
  }
  if (lower.includes('gdevelop') || lower.includes('4ian')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 8800, sha: 'offline-gdev-readme', assetKind: 'code' },
      { name: 'game.json', path: 'game.json', type: 'file', size: 5400, sha: 'offline-gdev-json', assetKind: 'config' },
      { name: 'batch2d_outline.frag', path: 'Extensions/Effects/batch2d_outline.frag', type: 'file', size: 1290, sha: 'offline-gdev-shader', assetKind: 'shader' },
      { name: 'platformer_sprites.png', path: 'assets/platformer_sprites.png', type: 'file', size: 19200, sha: 'offline-gdev-tex', assetKind: 'texture2d' },
    ];
  }
  if (lower.includes('cocos')) {
    return [
      { name: 'README.md', path: 'README.md', type: 'file', size: 8600, sha: 'offline-cc-readme', assetKind: 'code' },
      { name: 'mobile-forward.effect', path: 'assets/effects/mobile-forward.effect', type: 'file', size: 1710, sha: 'offline-cc-shader', assetKind: 'shader' },
      { name: 'MainScene.scene.json', path: 'assets/scenes/MainScene.scene.json', type: 'file', size: 4600, sha: 'offline-cc-scene', assetKind: 'config' },
      { name: 'HeroLowPoly.glb', path: 'assets/models/HeroLowPoly.glb', type: 'file', size: 26400, sha: 'offline-cc-mesh', assetKind: 'mesh3d' },
    ];
  }
  if (lower.includes('kenney') || lower.includes('quaternius')) {
    return [
      { name: 'License.txt', path: 'License.txt', type: 'file', size: 1200, sha: 'offline-cc0-lic', assetKind: 'code' },
      { name: 'BaseCharacter_LowPoly.gltf', path: 'Models/GLTF/BaseCharacter_LowPoly.gltf', type: 'file', size: 29800, sha: 'offline-cc0-mesh', assetKind: 'mesh3d' },
      { name: 'Colormap_512.png', path: 'Textures/Colormap_512.png', type: 'file', size: 14800, sha: 'offline-cc0-tex', assetKind: 'texture2d' },
      { name: 'manifest.json', path: 'manifest.json', type: 'file', size: 1800, sha: 'offline-cc0-cfg', assetKind: 'config' },
    ];
  }
  return [
    { name: 'README.md', path: 'README.md', type: 'file', size: 6100, sha: 'offline-readme', assetKind: 'code' },
    { name: 'forward_mobile.glsl', path: 'shaders/forward_mobile.glsl', type: 'file', size: 1120, sha: 'offline-shader', assetKind: 'shader' },
    { name: 'sprite_sheet_16x16.png', path: 'assets/sprite_sheet_16x16.png', type: 'file', size: 24600, sha: 'offline-png', assetKind: 'texture2d' },
    { name: 'engine_preset.json', path: 'engine_preset.json', type: 'file', size: 2100, sha: 'offline-cfg', assetKind: 'config' },
  ];
}

export class GitHubSyncService {
  private lastAuthStatus: GitHubAuthStatus = {
    authenticated: false,
    oauthConfigured: false,
    login: null,
    avatarUrl: null,
    name: null,
    scope: '',
    callbackPath: '/auth/callback',
    note: 'Not connected yet.',
  };

  async getAuthStatus(): Promise<GitHubAuthStatus> {
    if (typeof fetch !== 'function') return this.lastAuthStatus;
    try {
      const resp = await fetch('/api/auth/github/status', { credentials: 'include' });
      if (!resp.ok) return this.lastAuthStatus;
      const data = (await resp.json()) as Partial<GitHubAuthStatus>;
      this.lastAuthStatus = {
        authenticated: Boolean(data.authenticated),
        oauthConfigured: Boolean(data.oauthConfigured),
        login: data.login ?? null,
        avatarUrl: data.avatarUrl ?? null,
        name: data.name ?? null,
        scope: data.scope ?? '',
        callbackPath: data.callbackPath ?? '/auth/callback',
        note: data.note ?? (data.authenticated ? `Signed in as ${data.login}` : 'Public / Offline mode'),
      };
      return this.lastAuthStatus;
    } catch {
      return this.lastAuthStatus;
    }
  }

  async getOAuthAuthorizeUrl(): Promise<{
    ok: boolean;
    url?: string;
    callbackUrl?: string;
    oauthConfigured?: boolean;
    error?: string;
  }> {
    if (typeof fetch !== 'function') {
      return { ok: false, error: 'Fetch API unavailable in this runtime.' };
    }
    try {
      const resp = await fetch('/api/auth/github/url', { credentials: 'include' });
      return (await resp.json()) as {
        ok: boolean;
        url?: string;
        callbackUrl?: string;
        oauthConfigured?: boolean;
        error?: string;
      };
    } catch {
      return { ok: false, error: 'Unable to reach GitHub OAuth endpoint on server.' };
    }
  }

  /**
   * Opens GitHub's OAuth authorize URL directly in a popup (compliant with iframe constraints)
   * and resolves once /auth/callback posts GITHUB_OAUTH_SUCCESS back to the opener.
   */
  async authenticateWithPopup(timeoutMs = 90_000): Promise<GitHubAuthStatus> {
    const authInfo = await this.getOAuthAuthorizeUrl();
    if (!authInfo.ok || !authInfo.url) {
      this.lastAuthStatus = {
        ...this.lastAuthStatus,
        authenticated: false,
        oauthConfigured: Boolean(authInfo.oauthConfigured),
        note: authInfo.error ?? 'GitHub OAuth credentials (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET) are not configured on server.',
      };
      return this.lastAuthStatus;
    }

    if (typeof window === 'undefined' || typeof window.open !== 'function') {
      return this.lastAuthStatus;
    }

    const popup = window.open(authInfo.url, 'github_oauth_popup', 'width=620,height=720');
    if (!popup) {
      this.lastAuthStatus = {
        ...this.lastAuthStatus,
        note: 'Popup blocked by browser. Allow popups for GitHub OAuth sign-in.',
      };
      return this.lastAuthStatus;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        window.clearInterval(pollClosed);
        window.clearTimeout(timer);
        resolve();
      };

      const onMsg = (event: MessageEvent) => {
        const origin = event.origin || '';
        if (!origin.endsWith('.run.app') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
          return;
        }
        if ((event.data as { type?: string } | null)?.type === 'GITHUB_OAUTH_SUCCESS') {
          done();
        }
      };

      const pollClosed = window.setInterval(() => {
        if (popup.closed) done();
      }, 450);

      const timer = window.setTimeout(done, timeoutMs);
      window.addEventListener('message', onMsg);
    });

    return this.getAuthStatus();
  }

  async logout(): Promise<GitHubAuthStatus> {
    if (typeof fetch === 'function') {
      try {
        await fetch('/api/auth/github/logout', {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-Requested-With': 'MungilEngineV7' },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    this.lastAuthStatus = {
      ...this.lastAuthStatus,
      authenticated: false,
      login: null,
      avatarUrl: null,
      name: null,
      scope: '',
      note: 'Signed out from GitHub.',
    };
    return this.lastAuthStatus;
  }

  async fetchRepositoryContents(repo: string, path = '', ref = ''): Promise<GitHubRepoContentResult> {
    const cleanRepo = repo.trim();
    const cleanPath = path.trim().replace(/^\/+/, '');
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
      return {
        ok: false,
        repo: cleanRepo,
        path: cleanPath,
        source: 'curated-offline',
        authenticated: this.lastAuthStatus.authenticated,
        entries: buildCuratedFallbackEntries(cleanRepo || 'fallback/repo'),
        note: 'Invalid owner/repo format; showing offline template tree.',
      };
    }

    if (typeof fetch === 'function') {
      try {
        const resp = await fetch('/api/github/contents', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MungilEngineV7' },
          body: JSON.stringify({ repo: cleanRepo, path: cleanPath, ref }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            ok?: boolean;
            authenticated?: boolean;
            entries?: Array<{ name: string; path: string; type: GitHubRepoContentEntry['type']; size: number; sha: string }>;
          };
          if (data.ok && Array.isArray(data.entries)) {
            const mapped: GitHubRepoContentEntry[] = data.entries.map((e) => ({
              ...e,
              assetKind: classifyFileAssetKind(e.name, e.type),
            }));
            return {
              ok: true,
              repo: cleanRepo,
              path: cleanPath,
              source: 'live-github',
              authenticated: Boolean(data.authenticated),
              entries: mapped,
              note: `Fetched ${mapped.length} entries from github.com/${cleanRepo}${cleanPath ? `/${cleanPath}` : ''}.`,
            };
          }
        }
      } catch {
        // Fall through to deterministic offline curated tree
      }
    }

    const fallback = buildCuratedFallbackEntries(cleanRepo);
    return {
      ok: true,
      repo: cleanRepo,
      path: cleanPath,
      source: 'curated-offline',
      authenticated: this.lastAuthStatus.authenticated,
      entries: fallback,
      note: `Offline / rate-limit safe tree (${fallback.length} cleanroom entries) for ${cleanRepo}.`,
    };
  }

  async fetchRawAssetContent(
    repo: string,
    filePath: string
  ): Promise<{ ok: boolean; content: string; truncated: boolean; error?: string }> {
    if (typeof fetch !== 'function') {
      return { ok: false, content: '', truncated: false, error: 'Fetch API unavailable.' };
    }
    try {
      const resp = await fetch('/api/github/file', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MungilEngineV7' },
        body: JSON.stringify({ repo: repo.trim(), path: filePath.trim() }),
      });
      const json = (await resp.json()) as { ok?: boolean; content?: string; truncated?: boolean; error?: string };
      return {
        ok: Boolean(json.ok),
        content: json.content ?? '',
        truncated: Boolean(json.truncated),
        error: json.error,
      };
    } catch {
      return { ok: false, content: '', truncated: false, error: 'Failed to reach /api/github/file.' };
    }
  }

  /**
   * Authenticates context, fetches repository contents + optional shader file,
   * registers discovered assets into AssetManager (respecting Itel A70 budget),
   * and integrates directly into a GitHubAdoptedBundle.
   */
  async importRepoToAdoptedBundle(
    repoOrPlugin: string | GitHubRepoPlugin,
    opts?: { path?: string; registerAssets?: boolean; aiAssist?: boolean }
  ): Promise<GitHubSyncImportResult> {
    const matchedPlugin: GitHubRepoPlugin =
      typeof repoOrPlugin === 'string'
        ? CURATED_GITHUB_PLUGINS.find((p) => p.id === repoOrPlugin || p.repo.toLowerCase() === repoOrPlugin.toLowerCase()) ?? {
            id: `custom_${hashPromptSeed(repoOrPlugin)}`,
            repo: repoOrPlugin.includes('/') ? repoOrPlugin : 'VAST-AI-Research/TripoSR',
            url: `https://github.com/${repoOrPlugin.includes('/') ? repoOrPlugin : 'VAST-AI-Research/TripoSR'}`,
            category: '3d_mesh_generators',
            license: 'MIT',
            starsLabel: 'Synced',
            dnaPattern: 'Synced via GitHubSyncService into Mungil V7 Itel A70 pipeline',
            supportedPerspectives: ['2_5d_parallax', 'third_person'],
            recommendedHybridMode: 'real_3d_lowpoly',
            recommendedCamera: 'follow_3_4',
            maxDrawCallsBudget: 30,
            maxTrisBudget: 800,
            shaderTag: 'ForwardMobile_LambertFog',
            recommendedStyle: 'pixel',
            source: 'live-github',
          }
        : repoOrPlugin;

    const [contents, baseBundle] = await Promise.all([
      this.fetchRepositoryContents(matchedPlugin.repo, opts?.path ?? ''),
      adoptGitHubRepoIntoEngine(matchedPlugin, opts?.aiAssist ?? true),
    ]);

    const shaderEntries = contents.entries.filter((e) => e.assetKind === 'shader');
    const assetEntries = contents.entries.filter((e) => e.assetKind === 'mesh3d' || e.assetKind === 'texture2d');

    let importedShaderSnippet = baseBundle.shaderSnippet;
    const importedShaderPaths: string[] = [];

    if (shaderEntries.length > 0 && contents.source === 'live-github') {
      const raw = await this.fetchRawAssetContent(matchedPlugin.repo, shaderEntries[0].path);
      if (raw.ok && raw.content.trim()) {
        const sanitized = raw.content.slice(0, 600).trim();
        importedShaderSnippet = sanitized.includes('precision')
          ? sanitized
          : `// Adapted to Itel A70 GLSL ES 1.00 from ${matchedPlugin.repo}/${shaderEntries[0].path}\nprecision mediump float;\n${sanitized}`;
        importedShaderPaths.push(shaderEntries[0].path);
      }
    } else if (shaderEntries.length > 0) {
      importedShaderPaths.push(...shaderEntries.map((s) => s.path));
    }

    const importedAssetPaths: string[] = [];
    if (opts?.registerAssets !== false) {
      for (const entry of assetEntries.slice(0, 4)) {
        importedAssetPaths.push(entry.path);
        const safeId = `gh_${hashPromptSeed(`${matchedPlugin.repo}:${entry.path}`)}`;
        // Enforce Itel A70 compressed footprint cap per synced asset (<=180 KB)
        const cappedBytes = Math.min(180_000, Math.max(4096, entry.size || 24_000));
        assetManager.registerAsset({
          id: safeId,
          label: `${matchedPlugin.repo.split('/')[1] ?? matchedPlugin.repo}: ${entry.name}`,
          category: 'generated',
          levelScope: 1,
          estimatedBytes: cappedBytes,
          pinned: false,
        });
        assetManager.loadAsset(safeId);
      }
    }

    const bundle = {
      ...baseBundle,
      shaderSnippet: importedShaderSnippet,
      engineNotes: [
        ...baseBundle.engineNotes,
        `GitHubSyncService (${contents.source}${contents.authenticated ? ' · OAuth Authenticated' : ' · Public'}): ${contents.entries.length} entries scanned, ${importedAssetPaths.length} assets registered under Itel A70 LRU budget.`,
      ],
    };

    return {
      bundle,
      contents,
      importedAssetsCount: importedAssetPaths.length,
      importedShadersCount: importedShaderPaths.length,
      importedShaderPaths,
      importedAssetPaths,
    };
  }

  /**
   * Builds a cleanroom GitHub commit/sync bundle (multi-engine scene export, GDD/optimization JSON,
   * metadata JSON, and ready-to-run git push commands) targeting a GitHub repository.
   */
  buildProjectGitHubSyncBundle(opts: {
    targetRepo?: string;
    branch?: string;
    gameTitle: string;
    promptText: string;
    engineFamily: EngineFamilyId;
    styleId: ArtStyleId;
    levelDef: LevelDefinition;
    gdd?: GeneratedGddPlan | null;
    metadataJson?: string;
  }): GitHubProjectSyncBundle {
    const targetRepo = (opts.targetRepo ?? 'bowoheru37-crypto/MungilEngine').trim() || 'bowoheru37-crypto/MungilEngine';
    const branch = (opts.branch ?? 'main').trim() || 'main';
    const slug =
      opts.gameTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'mungil_game';
    const exportedScene = exportSceneForEngineFamily(opts.engineFamily, opts.levelDef, opts.gameTitle, opts.styleId);
    const files: GitHubPushFile[] = [
      {
        path: `exports/${exportedScene.filename}`,
        content: exportedScene.content,
      },
      {
        path: `exports/${slug}_gdd.json`,
        content: JSON.stringify(
          {
            schema: 'mungil.gdd.v1',
            title: opts.gameTitle,
            prompt: opts.promptText,
            engineFamily: opts.engineFamily,
            styleId: opts.styleId,
            gdd: opts.gdd ?? null,
          },
          null,
          2
        ),
      },
    ];
    if (opts.metadataJson) {
      files.push({
        path: `exports/${slug}_metadata.json`,
        content: opts.metadataJson,
      });
    }
    const commitMessage = `feat(mungil-v7): update ${slug} (${opts.engineFamily}/${opts.styleId})`;
    return {
      schema: 'mungil.github.sync.v1',
      targetRepo,
      branch,
      commitMessage,
      generatedAt: new Date().toISOString(),
      files,
      gitCommands: [
        `git remote add origin https://github.com/${targetRepo}.git`,
        `git checkout -B ${branch}`,
        'git add .',
        `git commit -m "${commitMessage}"`,
        `git push -u origin ${branch}`,
      ],
    };
  }

  /**
   * Pushes prepared files to GitHub via server-side /api/github/push (using the HttpOnly OAuth session
   * or server GITHUB_TOKEN), falling back cleanly with auth guidance if unauthenticated or offline.
   */
  async pushBundleToGitHub(
    repo: string,
    files: GitHubPushFile[],
    opts?: { branch?: string; message?: string }
  ): Promise<GitHubPushResult> {
    const cleanRepo = repo.trim();
    const branch = (opts?.branch ?? 'main').trim() || 'main';
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo) || files.length === 0) {
      return {
        ok: false,
        repo: cleanRepo,
        branch,
        authenticated: this.lastAuthStatus.authenticated,
        pushedCount: 0,
        results: [],
        note: 'Invalid owner/repo slug or empty file bundle.',
      };
    }

    if (typeof fetch !== 'function') {
      return {
        ok: false,
        repo: cleanRepo,
        branch,
        authenticated: false,
        requiresAuth: true,
        pushedCount: 0,
        results: [],
        note: 'Fetch unavailable; download the Git sync bundle to push via git CLI.',
      };
    }

    try {
      const resp = await fetch('/api/github/push', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MungilEngineV7',
        },
        body: JSON.stringify({
          repo: cleanRepo,
          branch,
          message: opts?.message ?? `feat(mungil-v7): sync ${files.length} files`,
          files: files.slice(0, 10),
        }),
      });
      const data = (await resp.json()) as Partial<GitHubPushResult>;
      return {
        ok: Boolean(data.ok),
        repo: data.repo ?? cleanRepo,
        branch: data.branch ?? branch,
        authenticated: Boolean(data.authenticated),
        requiresAuth: Boolean(data.requiresAuth ?? resp.status === 401),
        pushedCount: Number(data.pushedCount ?? 0),
        results: Array.isArray(data.results) ? data.results : [],
        note: data.note ?? `GitHub push HTTP ${resp.status}`,
      };
    } catch {
      return {
        ok: false,
        repo: cleanRepo,
        branch,
        authenticated: false,
        requiresAuth: true,
        pushedCount: 0,
        results: [],
        note: 'Offline or server unreachable; download the Git sync bundle to commit & push manually.',
      };
    }
  }
}

export const githubSyncService = new GitHubSyncService();
export { mergeGitHubRepoBundles };
export {
  GitHubIssueService,
  classifyIssueKind,
  githubIssueService,
  resolveActiveGitHubRepoSlug,
} from './githubIssueService';

/**
 * Cleanroom Godot 4.x .tscn Scene Tree Serializer
 * Exports any Mungil LevelDefinition into a ready-to-open Godot Node2D + CharacterBody2D + StaticBody2D scene.
 */
export function exportGodotTscnScene(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'pixel'
): string {
  const safeTitle = gameTitle.replace(/["\r\n]/g, '').slice(0, 48) || 'MungilScene';
  const lines: string[] = [
    `[gd_scene format=3 uid="uid://mungil_${levelDef.code.toLowerCase()}"]`,
    '',
    `[node name="${safeTitle}" type="Node2D"]`,
    `metadata/mungil_style = "${styleId}"`,
    `metadata/level_code = "${levelDef.code}"`,
    `metadata/itel_a70_max_draw_calls = 35`,
    '',
    '[node name="PlayerHero" type="CharacterBody2D" parent="."]',
    `position = Vector2(84, ${levelDef.groundY - 24})`,
    '',
    '[node name="GroundFloor" type="StaticBody2D" parent="."]',
    `position = Vector2(${Math.round(levelDef.width * 0.5)}, ${levelDef.groundY})`,
  ];

  levelDef.platforms.forEach((plat, idx) => {
    lines.push('');
    lines.push(`[node name="Platform_${idx + 1}" type="StaticBody2D" parent="."]`);
    lines.push(`position = Vector2(${Math.round(plat.x + plat.w * 0.5)}, ${Math.round(plat.y + plat.h * 0.5)})`);
    lines.push(`metadata/size = Vector2(${plat.w}, ${plat.h})`);
  });

  levelDef.shards.forEach((sh) => {
    lines.push('');
    lines.push(`[node name="LightShard_${sh.id}" type="Area2D" parent="."]`);
    lines.push(`position = Vector2(${sh.x}, ${sh.y})`);
  });

  levelDef.switches.forEach((sw) => {
    lines.push('');
    lines.push(`[node name="Switch_${sw.id}" type="Area2D" parent="."]`);
    lines.push(`position = Vector2(${sw.x}, ${sw.y})`);
  });

  levelDef.enemies.forEach((en) => {
    lines.push('');
    lines.push(`[node name="Enemy_${en.archetype}_${en.id}" type="Marker2D" parent="."]`);
    lines.push(`position = Vector2(${en.x}, ${en.y})`);
    lines.push(`metadata/patrol_range = Vector2(${en.patrolMinX}, ${en.patrolMaxX})`);
  });

  lines.push('');
  lines.push('[node name="ExitGate" type="Area2D" parent="."]');
  lines.push(`position = Vector2(${levelDef.gate.x}, ${levelDef.gate.y})`);
  lines.push('');
  return lines.join('\n');
}

/**
 * Cleanroom PlayCanvas Entity Hierarchy JSON Serializer
 * Maps pixel coordinates to PlayCanvas 1m = 40px metric coordinates with Itel A70 budget constraints.
 */
export function exportPlayCanvasEntityScene(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'pixel'
): string {
  const entities: Record<string, Record<string, unknown>> = {
    root: {
      name: gameTitle.slice(0, 48) || 'MungilScene',
      resource_id: 'root',
      parent: null,
      children: ['camera', 'sunLight', 'playerHero', 'exitGate'],
      position: [0, 0, 0],
      tags: ['mungil-v7', styleId, levelDef.code],
      components: {},
    },
    camera: {
      name: 'MainCamera',
      resource_id: 'camera',
      parent: 'root',
      position: [4, 3.2, 9.5],
      components: {
        camera: { clearColor: [0.05, 0.08, 0.14, 1], fov: 45, farClip: 120 },
      },
    },
    sunLight: {
      name: 'DirectionalLight',
      resource_id: 'sunLight',
      parent: 'root',
      position: [6, 10, 4],
      components: {
        light: { type: 'directional', intensity: 1.1, castShadows: false },
      },
    },
    playerHero: {
      name: 'BowoHero',
      resource_id: 'playerHero',
      parent: 'root',
      position: [Number((84 / 40).toFixed(2)), 0.6, 0],
      components: {
        render: { type: 'capsule', castShadows: false },
        collision: { type: 'capsule', radius: 0.35, height: 1.05 },
      },
    },
    exitGate: {
      name: 'GateOfLight',
      resource_id: 'exitGate',
      parent: 'root',
      position: [Number((levelDef.gate.x / 40).toFixed(2)), Number(((levelDef.groundY - levelDef.gate.y) / 40).toFixed(2)), 0],
      components: {
        render: { type: 'box', castShadows: false },
      },
    },
  };

  levelDef.platforms.forEach((plat, idx) => {
    const id = `platform_${idx + 1}`;
    (entities.root.children as string[]).push(id);
    entities[id] = {
      name: `Platform_${idx + 1}`,
      resource_id: id,
      parent: 'root',
      position: [Number(((plat.x + plat.w * 0.5) / 40).toFixed(2)), Number(((levelDef.groundY - plat.y) / 40).toFixed(2)), 0],
      scale: [Number((plat.w / 40).toFixed(2)), 0.45, 1.5],
      components: {
        render: { type: 'box' },
        collision: { type: 'box' },
      },
    };
  });

  levelDef.enemies.forEach((en) => {
    const id = `enemy_${en.id}`;
    (entities.root.children as string[]).push(id);
    entities[id] = {
      name: `Enemy_${en.archetype}_${en.id}`,
      resource_id: id,
      parent: 'root',
      position: [Number((en.x / 40).toFixed(2)), Number(((levelDef.groundY - en.y) / 40).toFixed(2)), 0],
      tags: [en.archetype],
      components: {
        render: { type: en.archetype === 'wisp' ? 'sphere' : 'box' },
      },
    };
  });

  return JSON.stringify(
    {
      schema: 'playcanvas.scene.v1',
      adapter: 'MungilEngine-V7-Cleanroom',
      itelA70Budget: { maxDrawCalls: 35, maxHeroTris: 800, atlasMaxPx: 1024 },
      entities,
    },
    null,
    2
  );
}

/**
 * Cleanroom Unity URP YAML (.unity) Scene Serializer
 * Maps Mungil LevelDefinition into GameObject / Transform / BoxCollider2D YAML documents.
 */
export function exportUnitySceneYaml(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'pixel'
): string {
  const safeTitle = gameTitle.replace(/["\r\n]/g, '').slice(0, 48) || 'MungilUnityScene';
  const lines: string[] = [
    '%YAML 1.1',
    '%TAG !u! tag:unity3d.com,2011:',
    '--- !u!1 &100000',
    'GameObject:',
    `  m_Name: ${safeTitle}`,
    '  m_TagString: MungilSceneRoot',
    `  m_MungilMeta: { style: "${styleId}", code: "${levelDef.code}", maxDrawCalls: 35, srpBatcher: true }`,
    '--- !u!1 &100100',
    'GameObject:',
    '  m_Name: PlayerHero',
    '  m_TagString: Player',
    'Transform:',
    `  m_LocalPosition: {x: ${(84 / 40).toFixed(2)}, y: ${((levelDef.groundY - 24) / 40).toFixed(2)}, z: 0}`,
    '  m_Components: [Rigidbody2D, CapsuleCollider2D, URP_SimpleLitHero]',
    '--- !u!1 &100200',
    'GameObject:',
    '  m_Name: ExitGate',
    '  m_TagString: Finish',
    'Transform:',
    `  m_LocalPosition: {x: ${(levelDef.gate.x / 40).toFixed(2)}, y: ${((levelDef.groundY - levelDef.gate.y) / 40).toFixed(2)}, z: 0}`,
  ];

  levelDef.platforms.forEach((plat, idx) => {
    const goId = 101000 + idx * 10;
    lines.push(
      `--- !u!1 &${goId}`,
      'GameObject:',
      `  m_Name: Platform_${idx + 1}`,
      'Transform:',
      `  m_LocalPosition: {x: ${((plat.x + plat.w * 0.5) / 40).toFixed(2)}, y: ${((levelDef.groundY - plat.y) / 40).toFixed(2)}, z: 0}`,
      `  m_LocalScale: {x: ${(plat.w / 40).toFixed(2)}, y: ${(plat.h / 40).toFixed(2)}, z: 1}`
    );
  });

  levelDef.enemies.forEach((en, idx) => {
    const goId = 102000 + idx * 10;
    lines.push(
      `--- !u!1 &${goId}`,
      'GameObject:',
      `  m_Name: Enemy_${en.archetype}_${en.id}`,
      '  m_TagString: Enemy',
      'Transform:',
      `  m_LocalPosition: {x: ${(en.x / 40).toFixed(2)}, y: ${((levelDef.groundY - en.y) / 40).toFixed(2)}, z: 0}`
    );
  });

  lines.push('');
  return lines.join('\n');
}

/**
 * Cleanroom Unreal Engine 5 Mobile Actor Map (.umap.json) Serializer
 */
export function exportUnrealLevelJson(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'pixel'
): string {
  const actors: Array<Record<string, unknown>> = [
    {
      name: 'BP_MungilPlayerCharacter',
      class: 'ACharacter',
      locationCm: [84 * 2.5, 0, Math.round((levelDef.groundY - 24) * 2.5)],
      tags: ['Player', styleId],
      components: ['UCapsuleComponent', 'UCharacterMovementComponent', 'USkeletalMeshComponent_LOD800'],
    },
    {
      name: 'DirectionalLight_MobileForward',
      class: 'ADirectionalLight',
      mobility: 'Static',
      castShadows: false,
      intensity: 2.4,
    },
    {
      name: 'BP_ExitPortalTrigger',
      class: 'ATriggerBox',
      locationCm: [Math.round(levelDef.gate.x * 2.5), 0, Math.round((levelDef.groundY - levelDef.gate.y) * 2.5)],
      tags: ['ExitGate'],
    },
  ];

  levelDef.platforms.forEach((p, idx) => {
    actors.push({
      name: `SM_Platform_${idx + 1}`,
      class: 'AStaticMeshActor',
      locationCm: [Math.round((p.x + p.w * 0.5) * 2.5), 0, Math.round((levelDef.groundY - p.y) * 2.5)],
      scale3D: [Number((p.w / 100).toFixed(2)), 1.0, Number((p.h / 100).toFixed(2))],
    });
  });

  levelDef.enemies.forEach((e) => {
    actors.push({
      name: `BP_Enemy_${e.archetype}_${e.id}`,
      class: 'APawn',
      aiController: 'BT_MungilPatrolAI',
      locationCm: [Math.round(e.x * 2.5), 0, Math.round((levelDef.groundY - e.y) * 2.5)],
      patrolMinCm: Math.round(e.patrolMinX * 2.5),
      patrolMaxCm: Math.round(e.patrolMaxX * 2.5),
    });
  });

  return JSON.stringify(
    {
      schema: 'unreal.mobile.level.v1',
      adapter: 'MungilEngine-V7-Cleanroom',
      mapName: gameTitle.slice(0, 48) || 'MungilRealm',
      levelCode: levelDef.code,
      mobileForwardShading: true,
      itelA70Budget: { maxDrawCalls: 35, maxHeroTris: 800 },
      actors,
    },
    null,
    2
  );
}

/**
 * Cleanroom MUGEN / Ikemen GO Stage & Fighter Encounter Definition (.def)
 */
export function exportMugenIkemenDef(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'anime'
): string {
  const safeTitle = gameTitle.replace(/[;\r\n]/g, '').slice(0, 48) || 'MungilArena';
  const lines: string[] = [
    `; Ikemen GO / MUGEN Compatible Stage Definition (Generated by Mungil Engine V7)`,
    `[Info]`,
    `name = "${safeTitle} (${levelDef.code})"`,
    `displayname = "${safeTitle}"`,
    `versiondate = 12,02,2026`,
    `ikemenversion = 0.99`,
    `author = "MungilEngine-V7"`,
    '',
    `[Camera]`,
    `startx = 0`,
    `starty = 0`,
    `boundleft = -${Math.round(levelDef.width * 0.45)}`,
    `boundright = ${Math.round(levelDef.width * 0.45)}`,
    `boundhigh = -240`,
    `boundlow = 0`,
    `verticalfollow = 0.65`,
    `tension = 60`,
    '',
    `[StageInfo]`,
    `zoffset = ${Math.round(levelDef.groundY * 0.55)}`,
    `autoturn = 1`,
    `resetBG = 1`,
    `localcoord = 640,360`,
    `; Mungil ArtStyle = ${styleId}`,
    '',
    `[Shadow]`,
    `intensity = 96`,
    `yscale = 0.35`,
    '',
    `[BGdef]`,
    `spr = stages/${levelDef.code.toLowerCase()}_atlas.sff`,
    '',
    `[BG FarSky]`,
    `type = normal`,
    `spriteno = 0,0`,
    `delta = 0.25, 0.2`,
    '',
    `[BG GroundPlatformLayer]`,
    `type = normal`,
    `spriteno = 1,0`,
    `delta = 1.0, 1.0`,
    `; Platforms=${levelDef.platforms.length}, Shards=${levelDef.shards.length}, Challengers=${levelDef.enemies.length}`,
    '',
  ];
  return lines.join('\n');
}

/**
 * Cleanroom RPG Maker MZ / MV Map JSON Serializer
 */
export function exportRpgMakerMapJson(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'clay'
): string {
  const cols = Math.max(17, Math.min(48, Math.round(levelDef.width / 48)));
  const rows = 13;
  const tileData = Array.from({ length: rows * cols }, (_, i) => {
    const row = Math.floor(i / cols);
    return row >= rows - 2 ? 2816 : 0;
  });

  const events: Array<Record<string, unknown> | null> = [
    null,
    {
      id: 1,
      name: 'ExitGateTransfer',
      x: Math.max(2, Math.min(cols - 2, Math.round(levelDef.gate.x / 48))),
      y: rows - 3,
      pages: [{ trigger: 1, list: [{ code: 201, parameters: [0, 2, 2, rows - 3, 0, 0] }] }],
    },
  ];

  levelDef.enemies.slice(0, 8).forEach((e, idx) => {
    const estHp = e.archetype === 'boss_kala' ? 120 : e.archetype === 'sentinel' ? 45 : 25;
    events.push({
      id: idx + 2,
      name: `Enemy_${e.archetype}_${e.id}`,
      x: Math.max(1, Math.min(cols - 2, Math.round(e.x / 48))),
      y: rows - 3,
      note: `<mungilArchetype:${e.archetype}><hp:${estHp}>`,
      pages: [{ moveType: 1, trigger: 2, list: [{ code: 301, parameters: [0, idx + 1, false, false] }] }],
    });
  });

  return JSON.stringify(
    {
      schema: 'rpgmaker.mz.map.v1',
      adapter: 'MungilEngine-V7-Cleanroom',
      displayName: `${gameTitle.slice(0, 40)} (${styleId})`,
      tilesetId: 1,
      width: cols,
      height: rows,
      scrollType: 2,
      bgm: { name: `Mungil_${styleId}_Theme`, pan: 0, pitch: 100, volume: 85 },
      data: tileData,
      events,
    },
    null,
    2
  );
}

/**
 * Cleanroom GDevelop 5 Event-Sheet Project JSON Serializer
 */
export function exportGDevelopProjectJson(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'pixel'
): string {
  return JSON.stringify(
    {
      schema: 'gdevelop.project.v1',
      adapter: 'MungilEngine-V7-Cleanroom',
      properties: {
        name: gameTitle.slice(0, 48) || 'MungilGDevelopGame',
        adaptGameResolutionAtRuntime: true,
        orientation: 'landscape',
        defaultResolutionWidth: 854,
        defaultResolutionHeight: 480,
        mungilStyle: styleId,
      },
      layouts: [
        {
          name: `Level_${levelDef.code}`,
          objects: [
            { name: 'PlayerHero', type: 'Sprite', behaviors: ['PlatformerObject'] },
            { name: 'PlatformTile', type: 'TiledSprite', behaviors: ['Platform'] },
            { name: 'LightShard', type: 'Sprite', behaviors: [] },
            { name: 'ExitGate', type: 'Sprite', behaviors: [] },
          ],
          instances: [
            { object: 'PlayerHero', x: 84, y: levelDef.groundY - 40 },
            { object: 'ExitGate', x: levelDef.gate.x, y: levelDef.gate.y },
            ...levelDef.platforms.map((p) => ({
              object: 'PlatformTile',
              x: p.x,
              y: p.y,
              width: p.w,
              height: p.h,
            })),
          ],
          events: [
            {
              conditions: ['PlayerHero collides with LightShard'],
              actions: ['Delete LightShard', 'Add 1 to SceneVariable ShardsCollected'],
            },
            {
              conditions: ['PlayerHero collides with ExitGate', 'ShardsCollected >= requiredShards'],
              actions: ['Trigger Level Victory'],
            },
          ],
        },
      ],
    },
    null,
    2
  );
}

/**
 * Cleanroom Cocos Creator Scene Graph JSON Serializer
 */
export function exportCocosSceneJson(
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'anime'
): string {
  return JSON.stringify(
    {
      schema: 'cocos.creator.scene.v3',
      adapter: 'MungilEngine-V7-Cleanroom',
      sceneName: gameTitle.slice(0, 48) || 'MungilCocosScene',
      styleId,
      itelA70Budget: { maxDrawCalls: 35, batching2D: true, compressedAtlas: true },
      nodes: [
        {
          __type__: 'cc.Node',
          _name: 'CanvasCamera',
          _lpos: { x: 0, y: 0, z: 10 },
          components: [{ __type__: 'cc.Camera', orthoHeight: 240 }],
        },
        {
          __type__: 'cc.Node',
          _name: 'PlayerHero',
          _lpos: { x: 84, y: levelDef.groundY - 24, z: 0 },
          components: [{ __type__: 'cc.Sprite' }, { __type__: 'cc.BoxCollider2D' }],
        },
        ...levelDef.platforms.map((p, idx) => ({
          __type__: 'cc.Node',
          _name: `Platform_${idx + 1}`,
          _lpos: { x: Math.round(p.x + p.w * 0.5), y: Math.round(p.y + p.h * 0.5), z: 0 },
          _lscale: { x: p.w, y: p.h, z: 1 },
          components: [{ __type__: 'cc.BoxCollider2D' }],
        })),
        {
          __type__: 'cc.Node',
          _name: 'ExitGate',
          _lpos: { x: levelDef.gate.x, y: levelDef.gate.y, z: 0 },
          components: [{ __type__: 'cc.BoxCollider2D', sensor: true }],
        },
      ],
    },
    null,
    2
  );
}

/**
 * Unified Multi-Engine Cleanroom Scene Exporter
 */
export function exportSceneForEngineFamily(
  engineFamily: EngineFamilyId,
  levelDef: LevelDefinition,
  gameTitle = 'Bowo: Penjaga Cahaya',
  styleId: ArtStyleId = 'pixel'
): { filename: string; mimeType: string; content: string } {
  const slug =
    gameTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'mungil_scene';

  switch (engineFamily) {
    case 'godot':
      return {
        filename: `${slug}_${levelDef.code.toLowerCase()}.tscn`,
        mimeType: 'text/plain;charset=utf-8',
        content: exportGodotTscnScene(levelDef, gameTitle, styleId),
      };
    case 'playcanvas':
      return {
        filename: `${slug}_${levelDef.code.toLowerCase()}.playcanvas.json`,
        mimeType: 'application/json;charset=utf-8',
        content: exportPlayCanvasEntityScene(levelDef, gameTitle, styleId),
      };
    case 'unity':
      return {
        filename: `${slug}_${levelDef.code.toLowerCase()}.unity`,
        mimeType: 'text/yaml;charset=utf-8',
        content: exportUnitySceneYaml(levelDef, gameTitle, styleId),
      };
    case 'unreal':
      return {
        filename: `${slug}_${levelDef.code.toLowerCase()}.umap.json`,
        mimeType: 'application/json;charset=utf-8',
        content: exportUnrealLevelJson(levelDef, gameTitle, styleId),
      };
    case 'mugen_ikemen':
      return {
        filename: `${slug}_${levelDef.code.toLowerCase()}.def`,
        mimeType: 'text/plain;charset=utf-8',
        content: exportMugenIkemenDef(levelDef, gameTitle, styleId),
      };
    case 'rpg_maker':
      return {
        filename: `${slug}_Map001.rpgm.json`,
        mimeType: 'application/json;charset=utf-8',
        content: exportRpgMakerMapJson(levelDef, gameTitle, styleId),
      };
    case 'gdevelop':
      return {
        filename: `${slug}_game.gdevelop.json`,
        mimeType: 'application/json;charset=utf-8',
        content: exportGDevelopProjectJson(levelDef, gameTitle, styleId),
      };
    case 'cocos':
    case 'mungil':
    default:
      return {
        filename: `${slug}_${levelDef.code.toLowerCase()}.cocos.scene.json`,
        mimeType: 'application/json;charset=utf-8',
        content: exportCocosSceneJson(levelDef, gameTitle, styleId),
      };
  }
}



