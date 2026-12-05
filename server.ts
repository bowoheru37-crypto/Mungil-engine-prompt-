import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import {
  BoundedNonceStore,
  BoundedSessionStore,
  buildAllowedOrigins,
  isStrictOriginAllowed,
  isValidRepoSlug,
  normalizeOrigin,
  safeInlineScriptJson,
  sanitizeRepoSubpath,
  SlidingWindowRateLimiter,
} from './src/engine/serverSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = 'gemini-4-hydrogen';

interface GitHubServerSession {
  token: string;
  login: string;
  avatarUrl: string;
  name: string;
  scope: string;
  createdAt: number;
  lastAccessAt?: number;
}

const githubSessions = new BoundedSessionStore<GitHubServerSession>(256, 24 * 60 * 60 * 1000);
const pendingOAuthStates = new BoundedNonceStore(512, 10 * 60 * 1000);
const apiRateLimiter = new SlidingWindowRateLimiter(120, 60_000, 1024);
const heavyApiRateLimiter = new SlidingWindowRateLimiter(30, 60_000, 1024);

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildCookieString(name: string, value: string, maxAgeSec: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function getActiveGitHubSession(req: Request): GitHubServerSession | null {
  const cookies = parseCookies(req);
  const sid = cookies.mungil_gh_sid;
  if (!sid) return null;
  return githubSessions.get(sid);
}

function checkRequestOriginOrCsrf(req: Request): boolean {
  const reqHeader = req.headers['x-requested-with'];
  if (typeof reqHeader === 'string' && reqHeader.length > 0) return true;
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const allowed = buildAllowedOrigins({
    appUrl: process.env.APP_URL,
    forwardedProto: req.headers['x-forwarded-proto'] as string | undefined,
    forwardedHost: req.headers['x-forwarded-host'] as string | undefined,
    hostHeader: req.get('host'),
    protocol: req.protocol,
    port: PORT,
  });
  return isStrictOriginAllowed(originHeader, allowed);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'local';
    const isHeavy =
      req.path.startsWith('/ai/') ||
      req.path === '/github/push' ||
      req.path === '/github/inspect';
    const verdict = (isHeavy ? heavyApiRateLimiter : apiRateLimiter).allow(ip);
    if (!verdict.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(verdict.resetMs / 1000)));
      res.status(429).json({ ok: false, error: 'Too many API requests; please wait briefly.' });
      return;
    }
    next();
  });

  app.get('/api/health', (req: Request, res: Response) => {
    const ghSession = getActiveGitHubSession(req);
    res.json({
      ok: true,
      engine: 'Mungil Engine V7',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()),
      githubAuthenticated: Boolean(ghSession),
      timestamp: new Date().toISOString(),
    });
  });

  // GitHub OAuth 3P Flow (Iframe-safe Popup + Partitioned HttpOnly Cookie)
  app.get('/api/auth/github/status', (req: Request, res: Response) => {
    const oauthConfigured = Boolean(process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim());
    const session = getActiveGitHubSession(req);
    res.json({
      authenticated: Boolean(session),
      oauthConfigured,
      login: session?.login ?? null,
      avatarUrl: session?.avatarUrl ?? null,
      name: session?.name ?? null,
      scope: session?.scope ?? '',
      callbackPath: '/auth/callback',
      note: session
        ? `Authenticated via GitHub OAuth as @${session.login}`
        : oauthConfigured
          ? 'Ready to sign in with GitHub OAuth.'
          : 'GitHub OAuth ready for setup (set GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET); public & offline sync active.',
    });
  });

  app.get('/api/auth/github/url', (req: Request, res: Response) => {
    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
    const callbackUrl = `${getAppBaseUrl(req)}/auth/callback`;

    if (!clientId || !clientSecret) {
      res.status(503).json({
        ok: false,
        oauthConfigured: false,
        callbackUrl,
        error: `GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET not configured on server. Add callback ${callbackUrl} in GitHub OAuth App settings.`,
      });
      return;
    }

    const state = crypto.randomBytes(16).toString('hex');
    pendingOAuthStates.issue(state);

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      scope: 'read:user public_repo',
      state,
    });
    res.setHeader('Set-Cookie', buildCookieString('mungil_gh_state', state, 600));
    res.json({
      ok: true,
      oauthConfigured: true,
      callbackUrl,
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    });
  });

  const handleGitHubCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const cookies = parseCookies(req);
    const cookieState = cookies.mungil_gh_state ?? '';

    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
    const callbackUrl = `${getAppBaseUrl(req)}/auth/callback`;

    if (!code || !state || !pendingOAuthStates.consume(state) || (cookieState && cookieState !== state)) {
      res.status(400).send('<html><body><p>Invalid or expired GitHub OAuth state.</p></body></html>');
      return;
    }

    if (!clientId || !clientSecret) {
      res.status(503).send('<html><body><p>GitHub OAuth server credentials missing.</p></body></html>');
      return;
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'MungilEngine-V7',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: callbackUrl,
        }),
      });
      const tokenData = (await tokenResp.json()) as { access_token?: string; scope?: string; error_description?: string };
      if (!tokenData.access_token) {
        res.status(401).send(`<html><body><p>GitHub OAuth rejected: ${escapeHtml(tokenData.error_description ?? 'no token')}</p></body></html>`);
        return;
      }

      const userResp = await fetch('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${tokenData.access_token}`,
          'User-Agent': 'MungilEngine-V7',
        },
      });
      const userJson = (await userResp.json()) as { login?: string; avatar_url?: string; name?: string };
      const sid = crypto.randomBytes(24).toString('hex');
      const login = userJson.login || 'github-user';
      githubSessions.set(sid, {
        token: tokenData.access_token,
        login,
        avatarUrl: userJson.avatar_url || '',
        name: userJson.name || login,
        scope: tokenData.scope || 'read:user',
        createdAt: Date.now(),
      });

      res.setHeader('Set-Cookie', [
        buildCookieString('mungil_gh_sid', sid, 86400),
        buildCookieString('mungil_gh_state', '', 0),
      ]);
      const safeLogin = escapeHtml(login);
      const targetOrigin = normalizeOrigin(getAppBaseUrl(req));
      const payloadJson = safeInlineScriptJson({ type: 'GITHUB_OAUTH_SUCCESS', login });
      const originExpr = targetOrigin ? safeInlineScriptJson(targetOrigin) : 'window.location.origin';
      res.send(`<!doctype html>
<html>
  <body style="font-family:system-ui,sans-serif;background:#0b1221;color:#f3f7f4;padding:24px;text-align:center">
    <p>Connected GitHub account <strong>@${safeLogin}</strong>. Closing window...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage(${payloadJson}, ${originExpr});
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
    } catch {
      res.status(502).send('<html><body><p>Failed to complete GitHub OAuth handshake.</p></body></html>');
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], (req: Request, res: Response) => {
    void handleGitHubCallback(req, res);
  });

  app.post('/api/auth/github/logout', (req: Request, res: Response) => {
    if (!checkRequestOriginOrCsrf(req)) {
      res.status(403).json({ ok: false, error: 'Missing anti-CSRF header or valid origin.' });
      return;
    }
    const cookies = parseCookies(req);
    if (cookies.mungil_gh_sid) {
      githubSessions.delete(cookies.mungil_gh_sid);
    }
    res.setHeader('Set-Cookie', buildCookieString('mungil_gh_sid', '', 0));
    res.json({ ok: true });
  });

  app.post('/api/ai/asset-blueprint', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        fallbackAvailable: true,
        error: 'GEMINI_API_KEY is not configured on the server; using offline Zero-GC generator.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      kind?: string;
      prompt?: string;
      artStyleId?: string;
      repo?: string;
    };
    const kind = typeof body.kind === 'string' ? body.kind.slice(0, 32) : 'mesh3d';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 240) : 'Dawn Guardian Knight';
    const artStyleId = typeof body.artStyleId === 'string' ? body.artStyleId.slice(0, 24) : 'pixel';
    const repo = typeof body.repo === 'string' ? body.repo.slice(0, 80) : 'VAST-AI-Research/TripoSR';

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `You are designing a mobile-first game asset spec for Itel A70 (2 GB RAM, 30 FPS, <=800 runtime tris converted from <=60000 pipeline tris).
Kind: ${kind}
Art Style: ${artStyleId}
GitHub Pipeline: ${repo}
User Prompt: "${prompt}"
Return a concise JSON spec for title, refinedPrompt (with action verbs like jalan/lompat/dash/serang if video, or geometric silhouette details if 3d), archetype (character|citadel|vehicle|crystal|prop), shaderTag, and 2 short optimizationTips.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                refinedPrompt: { type: Type.STRING },
                archetype: { type: Type.STRING },
                shaderTag: { type: Type.STRING },
                optimizationTips: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['title', 'refinedPrompt', 'archetype', 'shaderTag', 'optimizationTips'],
            },
          },
        }),
        6500,
        'Gemini asset-blueprint'
      );

      const rawText = response.text?.trim() ?? '{}';
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json({
        ok: true,
        model: GEMINI_MODEL,
        spec: parsed,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream Gemini request failed';
      res.status(502).json({
        ok: false,
        fallbackAvailable: true,
        error: msg,
      });
    }
  });

  app.post('/api/ai/director', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        fallbackAvailable: true,
        error: 'GEMINI_API_KEY is not configured on the server; using offline Creative Director.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      prompt?: string;
      artStyleId?: string;
      genreId?: string;
      seed?: number;
    };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 320) : 'Dawn Guardian Adventure';
    const artStyleId = typeof body.artStyleId === 'string' ? body.artStyleId.slice(0, 24) : 'anime';
    const genreId = typeof body.genreId === 'string' ? body.genreId.slice(0, 32) : 'platformer';
    const seed = typeof body.seed === 'number' && Number.isFinite(body.seed) ? Math.abs(Math.round(body.seed)) : 777;

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `You are a veteran Game Director designing a brand-new, ORIGINAL playable game (seed=${seed}, style=${artStyleId}, genre=${genreId}) inspired by user prompt: "${prompt}".
Even if given the same prompt twice, invent a unique title, fresh story plot, fun gameplay twist, conditional dubbing decision (dubbingRequired=true ONLY if narrative/RPG/boss voice adds value, false for pure arcade/puzzle), and fantasy VFX/shader idea.
Also ground genre/reference inspiration using Google Search.
Respond ONLY with valid JSON (no markdown fences) matching keys: uniqueTitle, directorPersona, storyPlot, funLoopTwist, enemyBehaviorTwist, dubbingRequired (boolean), dubbingReason, dubbingIntroLine, vfxIdea, audioMood.`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        }),
        8500,
        'Gemini director'
      );

      const raw = (response.text ?? '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        parsed = { storyPlot: raw.slice(0, 280) };
      }

      const chunks =
        (response.candidates?.[0]?.groundingMetadata?.groundingChunks as
          | Array<{ web?: { title?: string; uri?: string } }>
          | undefined) ?? [];
      const groundingSources = chunks
        .filter((c) => typeof c.web?.uri === 'string' && /^https?:\/\//i.test(c.web.uri))
        .slice(0, 4)
        .map((c) => ({
          title: c.web?.title || 'Game Design Reference',
          uri: c.web?.uri as string,
        }));

      res.json({
        ok: true,
        model: GEMINI_MODEL,
        direction: parsed,
        groundingSources,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream AI Director request failed';
      res.status(502).json({
        ok: false,
        fallbackAvailable: true,
        error: msg,
      });
    }
  });

  app.post('/api/ai/custom-module', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        fallbackAvailable: true,
        error: 'GEMINI_API_KEY is not configured; using local bytecode compiler.',
      });
      return;
    }

    const body = (req.body ?? {}) as { requestText?: string; artStyleId?: string };
    const requestText = typeof body.requestText === 'string' ? body.requestText.trim().slice(0, 300) : '';
    const artStyleId = typeof body.artStyleId === 'string' ? body.artStyleId.slice(0, 24) : 'pixel';
    if (!requestText) {
      res.status(400).json({ ok: false, error: 'requestText is required.' });
      return;
    }

    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Compile this custom game developer request for Mungil Engine V7 (${artStyleId}, Itel A70 mobile 30fps) into engine parameters:
"${requestText}"
Allowed shaderId values: celestial_slash, arcane_nova, meteor_crimson, kunai_tempest, sonic_aurora.
Return speedMulDelta (-0.3 to 0.5), gravityMulDelta (-0.5 to 0.5), moduleTitle, summary, shaderId, dubbingEnabled (boolean), and 1-2 short bytecode opcodes from [SET <n>, ADD <n>, SAY <n>, SPAWN <n>, PLAY <n>, END].`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                moduleTitle: { type: Type.STRING },
                summary: { type: Type.STRING },
                speedMulDelta: { type: Type.NUMBER },
                gravityMulDelta: { type: Type.NUMBER },
                shaderId: { type: Type.STRING },
                dubbingEnabled: { type: Type.BOOLEAN },
                bytecodeLines: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['moduleTitle', 'summary', 'speedMulDelta', 'gravityMulDelta', 'shaderId', 'dubbingEnabled', 'bytecodeLines'],
            },
          },
        }),
        6000,
        'Gemini custom-module'
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
      res.json({
        ok: true,
        model: GEMINI_MODEL,
        module: parsed,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Custom module AI compile failed';
      res.status(502).json({
        ok: false,
        fallbackAvailable: true,
        error: msg,
      });
    }
  });

  app.post('/api/github/inspect', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { repo?: string; category?: string };
    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    if (!isValidRepoSlug(repo)) {
      res.status(400).json({ ok: false, error: 'Invalid owner/repo format.' });
      return;
    }

    const session = getActiveGitHubSession(req);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MungilEngine-V7',
      };
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`;
      }

      const ghResp = await fetch(`https://api.github.com/repos/${repo}`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!ghResp.ok) {
        res.status(ghResp.status).json({
          ok: false,
          fallbackAvailable: true,
          error: `GitHub returned HTTP ${ghResp.status}`,
        });
        return;
      }

      const meta = (await ghResp.json()) as {
        full_name?: string;
        description?: string | null;
        stargazers_count?: number;
        language?: string | null;
        license?: { spdx_id?: string | null } | null;
      };

      const baseNotes = [
        `Live GitHub: ${meta.full_name ?? repo} (${meta.language ?? 'Multi'} · ${meta.license?.spdx_id ?? 'OSS'} · ${meta.stargazers_count ?? 0} stars)`,
        `Description: ${(meta.description ?? 'Open-source graphics/engine pipeline').slice(0, 140)}`,
        'Auto-adapted to Mungil V7 Zero-GC SoA + <=800 tris / <35 draw calls budget.',
      ];

      const ai = createGeminiClient();
      if (ai) {
        try {
          const aiResp = await withTimeout(
            ai.models.generateContent({
              model: GEMINI_MODEL,
              contents: `Summarize in 2 ultra-concise bullet strings how to adapt GitHub repo "${meta.full_name}" (${meta.description ?? ''}) into a 2GB RAM Android WebView/GLES2 game engine with a 60K->800 tri LOD pipeline.`,
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    shaderTag: { type: Type.STRING },
                    notes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['shaderTag', 'notes'],
                },
              },
            }),
            5000,
            'Gemini github-inspect'
          );
          const aiJson = JSON.parse(aiResp.text ?? '{}') as { shaderTag?: string; notes?: string[] };
          res.json({
            ok: true,
            aiAssisted: true,
            shaderTag: aiJson.shaderTag ?? 'ForwardMobile_LambertFog',
            notes: [...baseNotes, ...(aiJson.notes ?? []).slice(0, 2)],
          });
          return;
        } catch {
          // Fall through cleanly with live GitHub metadata only
        }
      }

      res.json({
        ok: true,
        aiAssisted: false,
        notes: baseNotes,
      });
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : 'GitHub inspect failed';
      res.status(502).json({ ok: false, fallbackAvailable: true, error: msg });
    }
  });

  app.post('/api/github/contents', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { repo?: string; path?: string; ref?: string };
    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    const subpath = sanitizeRepoSubpath(typeof body.path === 'string' ? body.path : '');
    const ref = typeof body.ref === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(body.ref.trim()) ? body.ref.trim() : '';

    if (!isValidRepoSlug(repo) || subpath === null) {
      res.status(400).json({ ok: false, error: 'Invalid repository slug or subpath.' });
      return;
    }

    const session = getActiveGitHubSession(req);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MungilEngine-V7',
      };
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`;
      }
      const query = ref ? `?ref=${encodeURIComponent(ref)}` : '';
      const encodedPath = subpath ? `/${subpath.split('/').map(encodeURIComponent).join('/')}` : '';
      const ghResp = await fetch(`https://api.github.com/repos/${repo}/contents${encodedPath}${query}`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!ghResp.ok) {
        res.status(ghResp.status).json({
          ok: false,
          authenticated: Boolean(session),
          error: `GitHub Contents API HTTP ${ghResp.status}`,
        });
        return;
      }

      const rawJson = (await ghResp.json()) as unknown;
      const list = Array.isArray(rawJson) ? rawJson : [rawJson];
      const entries = list.slice(0, 40).map((item) => {
        const rec = item as { name?: string; path?: string; type?: string; size?: number; sha?: string };
        return {
          name: String(rec.name ?? 'file'),
          path: String(rec.path ?? ''),
          type: (rec.type === 'dir' ? 'dir' : 'file') as 'dir' | 'file',
          size: Number(rec.size ?? 0),
          sha: String(rec.sha ?? ''),
        };
      });

      res.json({
        ok: true,
        repo,
        path: subpath,
        authenticated: Boolean(session),
        entries,
      });
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : 'GitHub contents request failed';
      res.status(502).json({ ok: false, authenticated: Boolean(session), error: msg });
    }
  });

  app.post('/api/github/file', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { repo?: string; path?: string };
    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    const filePath = sanitizeRepoSubpath(typeof body.path === 'string' ? body.path : '');

    if (!isValidRepoSlug(repo) || !filePath) {
      res.status(400).json({ ok: false, error: 'Invalid repository slug or file path.' });
      return;
    }

    const session = getActiveGitHubSession(req);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github.raw+json',
        'User-Agent': 'MungilEngine-V7',
      };
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`;
      }
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const ghResp = await fetch(`https://api.github.com/repos/${repo}/contents/${encodedPath}`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!ghResp.ok) {
        res.status(ghResp.status).json({ ok: false, error: `GitHub Raw API HTTP ${ghResp.status}` });
        return;
      }

      const rawText = await ghResp.text();
      const maxLen = 64_000;
      res.json({
        ok: true,
        path: filePath,
        truncated: rawText.length > maxLen,
        content: rawText.slice(0, maxLen),
      });
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : 'GitHub raw file fetch failed';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/github/issues', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { repo?: string; state?: string };
    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    const state = body.state === 'closed' || body.state === 'all' ? body.state : 'open';

    if (!isValidRepoSlug(repo)) {
      res.status(400).json({ ok: false, error: 'Invalid owner/repo format.' });
      return;
    }

    const session = getActiveGitHubSession(req);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MungilEngine-V7',
      };
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`;
      }
      const ghResp = await fetch(
        `https://api.github.com/repos/${repo}/issues?state=${encodeURIComponent(state)}&per_page=25&sort=updated&direction=desc`,
        {
          headers,
          signal: controller.signal,
        }
      );
      clearTimeout(timer);

      if (!ghResp.ok) {
        res.status(ghResp.status).json({
          ok: false,
          authenticated: Boolean(session),
          error: `GitHub Issues API HTTP ${ghResp.status}`,
        });
        return;
      }

      const rawList = (await ghResp.json()) as unknown;
      const items = Array.isArray(rawList) ? rawList : [];
      const issues = items
        .filter((item) => !(item as { pull_request?: unknown }).pull_request)
        .slice(0, 20)
        .map((item) => {
          const rec = item as {
            id?: number;
            number?: number;
            title?: string;
            state?: string;
            labels?: Array<{ name?: string; color?: string }>;
            user?: { login?: string } | null;
            comments?: number;
            updated_at?: string;
            html_url?: string;
            body?: string | null;
          };
          const labels = (Array.isArray(rec.labels) ? rec.labels : []).slice(0, 6).map((l) => ({
            name: String(l.name ?? 'label').slice(0, 32),
            color: /^[0-9a-fA-F]{6}$/.test(String(l.color ?? '')) ? String(l.color) : '64748b',
          }));
          const title = String(rec.title ?? 'Untitled issue').slice(0, 180);
          const combined = `${labels.map((l) => l.name.toLowerCase()).join(' ')} ${title.toLowerCase()}`;
          const kind = /(^|\b)(bug|crash|fix|defect|error|regression|oom|npe|leak|broken)(\b|$)/.test(combined)
            ? 'bug'
            : /(^|\b)(enhancement|feature|request|proposal|roadmap|support|add)(\b|$)/.test(combined)
              ? 'feature'
              : 'other';
          const rawUrl = String(rec.html_url ?? '');
          const htmlUrl = rawUrl.startsWith('https://github.com/')
            ? rawUrl
            : `https://github.com/${repo}/issues`;

          return {
            id: Number(rec.id ?? 0),
            number: Number(rec.number ?? 0),
            title,
            state: rec.state === 'closed' ? 'closed' : 'open',
            kind,
            labels,
            author: String(rec.user?.login ?? 'contributor').slice(0, 48),
            comments: Number(rec.comments ?? 0),
            updatedAt: String(rec.updated_at ?? ''),
            htmlUrl,
            bodyPreview: String(rec.body ?? '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 220),
          };
        });

      res.json({
        ok: true,
        repo,
        authenticated: Boolean(session),
        issues,
      });
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : 'GitHub issues request failed';
      res.status(502).json({ ok: false, authenticated: Boolean(session), error: msg });
    }
  });

  app.post('/api/github/push', async (req: Request, res: Response) => {
    if (!checkRequestOriginOrCsrf(req)) {
      res.status(403).json({
        ok: false,
        repo: '',
        branch: 'main',
        authenticated: false,
        pushedCount: 0,
        results: [],
        note: 'Forbidden origin or missing anti-CSRF header on repository push request.',
      });
      return;
    }

    const session = getActiveGitHubSession(req);
    const serverToken = session?.token || process.env.GITHUB_TOKEN?.trim() || '';
    const body = (req.body ?? {}) as {
      repo?: string;
      branch?: string;
      message?: string;
      files?: Array<{ path?: string; content?: string }>;
    };

    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    const rawBranch = typeof body.branch === 'string' ? body.branch.trim() : 'main';
    const branch = /^[A-Za-z0-9_.-]{1,64}$/.test(rawBranch) && !rawBranch.includes('..') ? rawBranch : '';
    const message =
      (typeof body.message === 'string' ? body.message.replace(/[\r\n]+/g, ' ').trim().slice(0, 140) : '') ||
      'chore(mungil-v7): sync forged engine assets & metadata';
    const rawFiles = Array.isArray(body.files) ? body.files : [];

    if (!isValidRepoSlug(repo) || !branch || rawFiles.length === 0 || rawFiles.length > 10) {
      res.status(400).json({
        ok: false,
        repo,
        branch: branch || 'main',
        authenticated: Boolean(serverToken),
        pushedCount: 0,
        results: [],
        note: 'Invalid repository slug, branch name, or file batch (1–10 files required).',
      });
      return;
    }

    if (!serverToken) {
      res.status(401).json({
        ok: false,
        repo,
        branch,
        authenticated: false,
        requiresAuth: true,
        pushedCount: 0,
        results: [],
        note: 'Sign in with GitHub OAuth or configure GITHUB_TOKEN on the server to push directly to GitHub.',
      });
      return;
    }

    const validatedFiles: Array<{ path: string; content: string }> = [];
    for (const item of rawFiles) {
      const cleanPath = sanitizeRepoSubpath(typeof item?.path === 'string' ? item.path : '');
      const content = typeof item?.content === 'string' ? item.content : '';
      if (!cleanPath || content.length > 128_000) {
        res.status(400).json({
          ok: false,
          repo,
          branch,
          authenticated: true,
          pushedCount: 0,
          results: [],
          note: `Invalid or oversized file path: ${String(item?.path ?? '')}`,
        });
        return;
      }
      validatedFiles.push({ path: cleanPath, content });
    }

    const results: Array<{
      path: string;
      status: 'created' | 'updated' | 'skipped' | 'failed';
      sha?: string;
      htmlUrl?: string;
      error?: string;
    }> = [];
    let pushedCount = 0;

    for (const file of validatedFiles) {
      const encodedPath = file.path.split('/').map(encodeURIComponent).join('/');
      const apiUrl = `https://api.github.com/repos/${repo}/contents/${encodedPath}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        let existingSha: string | undefined;
        const headResp = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${serverToken}`,
            'User-Agent': 'MungilEngine-V7',
          },
          signal: controller.signal,
        });
        if (headResp.ok) {
          const existing = (await headResp.json()) as { sha?: string };
          if (typeof existing.sha === 'string') existingSha = existing.sha;
        }

        const putResp = await fetch(apiUrl, {
          method: 'PUT',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${serverToken}`,
            'Content-Type': 'application/json',
            'User-Agent': 'MungilEngine-V7',
          },
          body: JSON.stringify({
            message,
            content: Buffer.from(file.content, 'utf8').toString('base64'),
            branch,
            ...(existingSha ? { sha: existingSha } : {}),
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (!putResp.ok) {
          const errJson = (await putResp.json().catch(() => ({}))) as { message?: string };
          results.push({
            path: file.path,
            status: 'failed',
            error: errJson.message ? `${putResp.status}: ${errJson.message}` : `HTTP ${putResp.status}`,
          });
          continue;
        }

        const putData = (await putResp.json()) as { content?: { sha?: string; html_url?: string } };
        pushedCount++;
        const rawHtmlUrl = String(putData.content?.html_url ?? '');
        const safeHtmlUrl = rawHtmlUrl.startsWith('https://github.com/')
          ? rawHtmlUrl
          : `https://github.com/${repo}/blob/${encodeURIComponent(branch)}/${encodedPath}`;
        results.push({
          path: file.path,
          status: existingSha ? 'updated' : 'created',
          sha: putData.content?.sha,
          htmlUrl: safeHtmlUrl,
        });
      } catch (err) {
        clearTimeout(timer);
        results.push({
          path: file.path,
          status: 'failed',
          error: err instanceof Error ? err.message : 'GitHub Contents PUT failed',
        });
      }
    }

    res.status(pushedCount > 0 ? 200 : 502).json({
      ok: pushedCount === validatedFiles.length,
      repo,
      branch,
      authenticated: true,
      pushedCount,
      results,
      note:
        pushedCount === validatedFiles.length
          ? `Pushed ${pushedCount}/${validatedFiles.length} files to github.com/${repo} (${branch}).`
          : `Pushed ${pushedCount}/${validatedFiles.length} files to github.com/${repo}.`,
    });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      app.get('/@vite/client', async (_req: Request, res: Response, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const code = transformed.code.replace(
            /const transport = normalizeModuleRunnerTransport\([\s\S]*?(?=let willUnload = false;)/,
            'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, async send() {} });'
          );
          res.type('application/javascript').send(code);
        } catch {
          next();
        }
      });
    }
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Mungil Engine V7 server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
