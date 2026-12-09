/**
 * Unified Multi-Provider AI Orchestration & LM Studio TypeScript Client (Mungil Engine V7).
 *
 * Connects:
 * 1. OpenRouter (https://openrouter.ai/api/v1/chat/completions) with HTTP-Referer, X-Title, and json_schema
 * 2. Meta Model API (https://api.meta.ai/v1/chat/completions) for dev.meta.ai (Muse Spark / Wonder)
 * 3. LM Studio TypeScript Adapter (following https://lmstudio.ai/docs/typescript LMStudioClient.llm.model().respond)
 * 4. Gemini (@google/genai) + Offline Zero-GC Deterministic Director fallback
 *
 * Security & Reliability Guarantees:
 * - Zero hardcoded API keys; credentials stay strictly in server process.env
 * - Strict pinned base URLs for cloud providers; SSRF-hardened validation for LMSTUDIO_BASE_URL
 * - Untrusted model output sanitization (HTML strip, bounded lengths, strict JSON schema normalization)
 * - Bounded timeouts, bounded payloads, and deterministic offline fallback when keys are absent
 */

import type { AiProviderId, ProviderReadinessItem, ProviderStatusResponse } from './types.ts';

export const OPENROUTER_API_BASE = 'https://openrouter.ai/api/v1';
export const META_AI_API_BASE = 'https://api.meta.ai/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-4o-mini';
export const DEFAULT_META_AI_MODEL = 'muse-spark-1.3';
export const DEFAULT_LMSTUDIO_MODEL = 'qwen/qwen3-4b';
export const MAX_PROVIDER_RESPONSE_CHARS = 32_768;

export interface AiDirectorStructuredOutput {
  uniqueTitle: string;
  directorPersona: string;
  storyPlot: string;
  funLoopTwist: string;
  enemyBehaviorTwist: string;
  dubbingRequired: boolean;
  dubbingReason: string;
  dubbingIntroLine: string;
  vfxIdea: string;
  audioMood: string;
}

export interface JsonSchemaSpec {
  type: 'object';
  properties: Record<string, unknown>;
  required: string[];
  additionalProperties?: boolean;
}

export const AI_DIRECTOR_JSON_SCHEMA: JsonSchemaSpec = {
  type: 'object',
  properties: {
    uniqueTitle: { type: 'string', description: 'Original game title inspired by the prompt' },
    directorPersona: { type: 'string', description: 'Short game director persona label' },
    storyPlot: { type: 'string', description: 'Concise 1-2 sentence playable premise' },
    funLoopTwist: { type: 'string', description: 'Core gameplay twist preserving user creative intent' },
    enemyBehaviorTwist: { type: 'string', description: 'Enemy or hazard counterplay twist' },
    dubbingRequired: { type: 'boolean', description: 'True only if narrative/dialogue benefits from voice lines' },
    dubbingReason: { type: 'string', description: 'Short justification for dubbingRequired' },
    dubbingIntroLine: { type: 'string', description: 'Optional concise opening battle or narrative line' },
    vfxIdea: { type: 'string', description: 'Lightweight shader/particle feedback compatible with 30FPS mobile' },
    audioMood: { type: 'string', description: 'BGM & SFX mood description' },
  },
  required: [
    'uniqueTitle',
    'directorPersona',
    'storyPlot',
    'funLoopTwist',
    'enemyBehaviorTwist',
    'dubbingRequired',
    'dubbingReason',
    'dubbingIntroLine',
    'vfxIdea',
    'audioMood',
  ],
  additionalProperties: false,
};

export interface ProviderEnvConfig {
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  META_AI_API_KEY?: string;
  MODEL_API_KEY?: string;
  META_AI_TEAM_ID?: string;
  META_AI_PROJECT_ID?: string;
  META_AI_MODEL?: string;
  LMSTUDIO_BASE_URL?: string;
  LMSTUDIO_API_TOKEN?: string;
  LMSTUDIO_MODEL?: string;
  APP_URL?: string;
}

function cleanShortText(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val
    .replace(/<[^>]*>/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

/**
 * Strips untrusted markup, enforces strict lengths & defaults on any LLM JSON output.
 */
export function sanitizeAiDirectorOutput(
  raw: unknown,
  fallbackPrompt: string
): AiDirectorStructuredOutput {
  const rec = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const shortPrompt = cleanShortText(fallbackPrompt, 48, 'Dawn Guardian');
  const dubbingRequired = Boolean(rec.dubbingRequired);
  return {
    uniqueTitle: cleanShortText(rec.uniqueTitle, 72, `${shortPrompt} — Vertical Slice`),
    directorPersona: cleanShortText(rec.directorPersona, 48, 'Mungil Technical Director'),
    storyPlot: cleanShortText(
      rec.storyPlot,
      240,
      `Guide the hero through escalating encounters inspired by "${shortPrompt}" while preserving bounded mobile frame pacing.`
    ),
    funLoopTwist: cleanShortText(
      rec.funLoopTwist,
      140,
      'Timed parry & dash chain converts hazards into score & energy shards.'
    ),
    enemyBehaviorTwist: cleanShortText(
      rec.enemyBehaviorTwist,
      140,
      'Clear attack windup telegraphs reward spacing, parry timing, and jump counters.'
    ),
    dubbingRequired,
    dubbingReason: cleanShortText(
      rec.dubbingReason,
      120,
      dubbingRequired ? 'Narrative cues enrich encounter clarity.' : 'Pure arcade action stays crisp with SFX.'
    ),
    dubbingIntroLine: dubbingRequired
      ? cleanShortText(rec.dubbingIntroLine, 120, 'Stay sharp—the gate ahead awakens!')
      : '',
    vfxIdea: cleanShortText(
      rec.vfxIdea,
      120,
      'Pooled additive slash arc + brief hitstop tint within 35 draw calls.'
    ),
    audioMood: cleanShortText(rec.audioMood, 90, 'Driving heroic synth pulse with crisp SFX feedback'),
  };
}

export function extractJsonFromModelText(rawText: string): Record<string, unknown> {
  const bounded = rawText.slice(0, MAX_PROVIDER_RESPONSE_CHARS).trim();
  if (!bounded) return {};
  const unfenced = bounded
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(unfenced) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const sliced = JSON.parse(unfenced.slice(start, end + 1)) as unknown;
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        // Fall through cleanly
      }
    }
  }
  return {};
}

/**
 * Validates LMSTUDIO_BASE_URL from server environment (never from client body).
 * Normalizes ws:// -> http:// and wss:// -> https://, blocks embedded credentials
 * and link-local cloud metadata endpoints (169.254.0.0/16 / metadata.google.internal).
 */
export function validateLmStudioServerBaseUrl(rawUrl: string | undefined): {
  valid: boolean;
  normalizedBaseUrl: string | null;
  reason?: string;
} {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) {
    return { valid: false, normalizedBaseUrl: null, reason: 'LMSTUDIO_BASE_URL is not configured.' };
  }
  if (trimmed.length > 256) {
    return { valid: false, normalizedBaseUrl: null, reason: 'LMSTUDIO_BASE_URL exceeds 256 chars.' };
  }
  const httpCandidate = trimmed.replace(/^ws:\/\//i, 'http://').replace(/^wss:\/\//i, 'https://');
  let parsed: URL;
  try {
    parsed = new URL(httpCandidate);
  } catch {
    return { valid: false, normalizedBaseUrl: null, reason: 'Malformed LMSTUDIO_BASE_URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, normalizedBaseUrl: null, reason: 'LMSTUDIO_BASE_URL must use http, https, ws, or wss.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, normalizedBaseUrl: null, reason: 'Embedded credentials are not allowed in LMSTUDIO_BASE_URL.' };
  }
  const host = parsed.hostname.toLowerCase();
  const bareHost = host.replace(/^\[|\]$/g, '');
  if (
    bareHost === '169.254.169.254' ||
    bareHost.startsWith('169.254.') ||
    bareHost === 'metadata.google.internal' ||
    bareHost === 'metadata' ||
    bareHost === '0.0.0.0' ||
    bareHost === '::' ||
    bareHost.startsWith('fe80:') ||
    bareHost.startsWith('::ffff:169.254.') ||
    bareHost.startsWith('::ffff:a9fe:') ||
    bareHost === '::ffff:0:0' ||
    bareHost === 'fd00:ec2::254'
  ) {
    return { valid: false, normalizedBaseUrl: null, reason: 'Blocked metadata/wildcard host in LMSTUDIO_BASE_URL.' };
  }
  const normalized = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`.replace(/\/v1$/, '');
  return { valid: true, normalizedBaseUrl: normalized };
}

export function buildOpenRouterRequestSpec(opts: {
  apiKey: string;
  model?: string;
  prompt: string;
  systemPrompt: string;
  schemaName?: string;
  schema?: JsonSchemaSpec;
  appUrl?: string;
  appTitle?: string;
}): {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
} {
  const model = cleanShortText(opts.model, 96, DEFAULT_OPENROUTER_MODEL);
  const schema = opts.schema ?? AI_DIRECTOR_JSON_SCHEMA;
  return {
    url: `${OPENROUTER_API_BASE}/chat/completions`,
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': opts.appUrl || 'http://localhost:3000',
      'X-OpenRouter-Title': opts.appTitle || 'Mungil Engine V7',
      'X-Title': opts.appTitle || 'Mungil Engine V7',
    },
    body: {
      model,
      temperature: 0.4,
      max_tokens: 700,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        { role: 'user', content: opts.prompt },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: opts.schemaName || 'mungil_director_spec',
          strict: true,
          schema,
        },
      },
    },
  };
}

export function buildMetaAiRequestSpec(opts: {
  apiKey: string;
  model?: string;
  teamId?: string;
  projectId?: string;
  prompt: string;
  systemPrompt: string;
}): {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
} {
  const model = cleanShortText(opts.model, 96, DEFAULT_META_AI_MODEL);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.apiKey}`,
    'Content-Type': 'application/json',
  };
  if (opts.teamId && /^\d{1,32}$/.test(opts.teamId.trim())) {
    headers['X-Meta-Team-Id'] = opts.teamId.trim();
  }
  if (opts.projectId && /^\d{1,32}$/.test(opts.projectId.trim())) {
    headers['X-Meta-Project-Id'] = opts.projectId.trim();
  }
  return {
    url: `${META_AI_API_BASE}/chat/completions`,
    headers,
    body: {
      model,
      temperature: 0.4,
      max_tokens: 700,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        { role: 'user', content: opts.prompt },
      ],
      response_format: { type: 'json_object' },
    },
  };
}

/**
 * Lightweight, zero-dependency TypeScript client mirroring @lmstudio/sdk's
 * `new LMStudioClient({ baseUrl, apiToken }).llm.model(id).respond(prompt, { structured }, { maxTokens })`
 * API from https://lmstudio.ai/docs/typescript over LM Studio's OpenAI-compatible HTTP endpoints.
 */
export interface LmStudioRespondOptions {
  structured?: {
    type: 'json';
    jsonSchema: JsonSchemaSpec;
  };
}

export interface LmStudioPredictionConfig {
  maxTokens?: number;
  temperature?: number;
  systemPrompt?: string;
}

export interface LmStudioRespondResult<T = Record<string, unknown>> {
  content: string;
  parsed: T;
  modelKey: string;
}

export class LMStudioClient {
  private readonly baseUrl: string;
  private readonly apiToken: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: {
    baseUrl: string;
    apiToken?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }) {
    const check = validateLmStudioServerBaseUrl(opts.baseUrl);
    if (!check.valid || !check.normalizedBaseUrl) {
      throw new Error(check.reason || 'Invalid LM Studio base URL.');
    }
    this.baseUrl = check.normalizedBaseUrl;
    this.apiToken = (opts.apiToken ?? '').trim();
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.timeoutMs = Math.max(1000, Math.min(15000, opts.timeoutMs ?? 7000));
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiToken) {
      headers.Authorization = `Bearer ${this.apiToken}`;
    }
    return headers;
  }

  readonly llm = {
    listLoaded: async (): Promise<string[]> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const resp = await this.fetchImpl(`${this.baseUrl}/v1/models`, {
          headers: this.buildHeaders(),
          signal: controller.signal,
        });
        if (!resp.ok) return [];
        const data = (await resp.json()) as { data?: Array<{ id?: string }> };
        return (Array.isArray(data.data) ? data.data : [])
          .map((m) => (typeof m.id === 'string' ? m.id : ''))
          .filter(Boolean)
          .slice(0, 32);
      } finally {
        clearTimeout(timer);
      }
    },

    model: async (modelKey?: string) => {
      let resolvedKey = (modelKey ?? '').trim();
      if (!resolvedKey) {
        try {
          const loaded = await this.llm.listLoaded();
          resolvedKey = loaded[0] || DEFAULT_LMSTUDIO_MODEL;
        } catch {
          resolvedKey = DEFAULT_LMSTUDIO_MODEL;
        }
      }

      return {
        identifier: resolvedKey,
        respond: async <T = Record<string, unknown>>(
          prompt: string,
          respondOpts?: LmStudioRespondOptions,
          predictionOpts?: LmStudioPredictionConfig
        ): Promise<LmStudioRespondResult<T>> => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), this.timeoutMs);
          try {
            const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
            if (predictionOpts?.systemPrompt) {
              messages.push({ role: 'system', content: predictionOpts.systemPrompt });
            }
            messages.push({ role: 'user', content: prompt.slice(0, 2000) });

            const payload: Record<string, unknown> = {
              model: resolvedKey,
              messages,
              max_tokens: Math.max(64, Math.min(1200, predictionOpts?.maxTokens ?? 700)),
              temperature: predictionOpts?.temperature ?? 0.35,
            };
            if (respondOpts?.structured?.type === 'json') {
              payload.response_format = {
                type: 'json_schema',
                json_schema: {
                  name: 'lmstudio_structured_output',
                  strict: true,
                  schema: respondOpts.structured.jsonSchema,
                },
              };
            }

            const resp = await this.fetchImpl(`${this.baseUrl}/v1/chat/completions`, {
              method: 'POST',
              headers: this.buildHeaders(),
              body: JSON.stringify(payload),
              signal: controller.signal,
            });
            if (!resp.ok) {
              throw new Error(`LM Studio HTTP ${resp.status}`);
            }
            const json = (await resp.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const content = String(json.choices?.[0]?.message?.content ?? '').slice(0, MAX_PROVIDER_RESPONSE_CHARS);
            const parsed = extractJsonFromModelText(content) as T;
            return { content, parsed, modelKey: resolvedKey };
          } finally {
            clearTimeout(timer);
          }
        },
      };
    },
  };
}

export function getProviderStatusFromEnv(env: ProviderEnvConfig): ProviderStatusResponse {
  const geminiReady = Boolean(env.GEMINI_API_KEY?.trim());
  const openrouterReady = Boolean(env.OPENROUTER_API_KEY?.trim());
  const metaAiReady = Boolean((env.META_AI_API_KEY || env.MODEL_API_KEY)?.trim());
  const lmCheck = validateLmStudioServerBaseUrl(env.LMSTUDIO_BASE_URL);
  const lmstudioReady = lmCheck.valid;

  const providers: ProviderReadinessItem[] = [
    {
      id: 'offline',
      label: 'Offline Zero-GC',
      configured: true,
      defaultModel: 'mungil-zero-gc-v7',
      transport: 'local-deterministic',
      note: 'Always ready (deterministic local GDD + MBIN2/MGC2 compiler).',
    },
    {
      id: 'gemini',
      label: 'Google Gemini',
      configured: geminiReady,
      defaultModel: 'gemini-4-hydrogen',
      transport: 'google-genai',
      note: geminiReady ? 'GEMINI_API_KEY active on server.' : 'Set GEMINI_API_KEY on server to enable.',
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      configured: openrouterReady,
      defaultModel: env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL,
      transport: 'openrouter-http',
      note: openrouterReady
        ? 'OPENROUTER_API_KEY active on server.'
        : 'Set OPENROUTER_API_KEY on server to route OpenRouter models.',
    },
    {
      id: 'meta-ai',
      label: 'Meta AI (Muse)',
      configured: metaAiReady,
      defaultModel: env.META_AI_MODEL?.trim() || DEFAULT_META_AI_MODEL,
      transport: 'meta-ai-http',
      note: metaAiReady
        ? `Meta Model API active (Project ${env.META_AI_PROJECT_ID?.trim() || 'configured'}).`
        : 'Set META_AI_API_KEY on server (dev.meta.ai) to enable Muse models.',
    },
    {
      id: 'lmstudio',
      label: 'LM Studio (TS)',
      configured: lmstudioReady,
      defaultModel: env.LMSTUDIO_MODEL?.trim() || DEFAULT_LMSTUDIO_MODEL,
      transport: 'lmstudio-ts',
      note: lmstudioReady
        ? 'LMSTUDIO_BASE_URL validated on server.'
        : 'Set LMSTUDIO_BASE_URL on server (lmstudio.ai/docs/typescript) to connect.',
    },
  ];

  const recommendedProvider: AiProviderId = geminiReady
    ? 'gemini'
    : openrouterReady
      ? 'openrouter'
      : metaAiReady
        ? 'meta-ai'
        : lmstudioReady
          ? 'lmstudio'
          : 'offline';

  return {
    ok: true,
    recommendedProvider,
    providers,
  };
}

export function resolveProviderOrder(requested: AiProviderId | undefined, env: ProviderEnvConfig): Array<Exclude<AiProviderId, 'auto'>> {
  const status = getProviderStatusFromEnv(env);
  const configuredSet = new Set(status.providers.filter((p) => p.configured).map((p) => p.id));

  if (requested && requested !== 'auto') {
    if (requested === 'offline') return ['offline'];
    return configuredSet.has(requested) ? [requested, 'offline'] : ['offline'];
  }

  const order: Array<Exclude<AiProviderId, 'auto'>> = [];
  for (const cand of ['gemini', 'openrouter', 'meta-ai', 'lmstudio'] as const) {
    if (configuredSet.has(cand)) order.push(cand);
  }
  order.push('offline');
  return order;
}

export function buildOfflineDirectorFallback(opts: {
  prompt: string;
  artStyleId: string;
  genreId: string;
}): AiDirectorStructuredOutput {
  const prompt = cleanShortText(opts.prompt, 120, 'Dawn Guardian');
  const narrativeCue = /\b(story|rpg|boss|dialogue|talk|narrative|quest|dialog|cerita)\b/i.test(prompt);
  return {
    uniqueTitle: `${prompt.split(/[,.;!?]/)[0]?.trim().slice(0, 40) || 'Dawn Guardian'} — Slice`,
    directorPersona: 'Mungil Offline Technical Director',
    storyPlot: `Playable ${opts.genreId} slice styled in ${opts.artStyleId} inspired by "${prompt}".`,
    funLoopTwist: 'Responsive move/jump/dash + timed parry bursts award bonus Light Shards.',
    enemyBehaviorTwist: 'Telegraphed enemy windups allow spacing, dodge rolls, and counter strikes.',
    dubbingRequired: narrativeCue,
    dubbingReason: narrativeCue
      ? 'Narrative/RPG cue detected; short captioned intro cue scheduled.'
      : 'Pure action pacing relies on low-latency SFX without heavy voice files.',
    dubbingIntroLine: narrativeCue ? 'Hold the light—the ancient seal breaks!' : '',
    vfxIdea: 'Pooled additive slash arc + 40ms hitstop within <=35 draw calls.',
    audioMood: 'Driving 16-step tracker pulse matched to player tempo',
  };
}
