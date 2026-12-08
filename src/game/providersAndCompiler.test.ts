import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AI_DIRECTOR_JSON_SCHEMA,
  buildMetaAiRequestSpec,
  buildOfflineDirectorFallback,
  buildOpenRouterRequestSpec,
  extractJsonFromModelText,
  getProviderStatusFromEnv,
  LMStudioClient,
  OPENROUTER_API_BASE,
  META_AI_API_BASE,
  resolveProviderOrder,
  sanitizeAiDirectorOutput,
  validateLmStudioServerBaseUrl,
} from '../engine/llmProviders.ts';

test('OpenRouter request spec uses official headers and json_schema structured output', () => {
  const spec = buildOpenRouterRequestSpec({
    apiKey: 'or-test-key',
    model: 'openai/gpt-4o-mini',
    systemPrompt: 'System prompt',
    prompt: 'Build a pixel knight game',
    appUrl: 'https://mungil.example',
    appTitle: 'Mungil Engine V7',
  });

  assert.equal(spec.url, `${OPENROUTER_API_BASE}/chat/completions`);
  assert.equal(spec.headers.Authorization, 'Bearer or-test-key');
  assert.equal(spec.headers['HTTP-Referer'], 'https://mungil.example');
  assert.equal(spec.headers['X-OpenRouter-Title'], 'Mungil Engine V7');
  assert.equal(spec.headers['X-Title'], 'Mungil Engine V7');
  const rf = spec.body.response_format as { type: string; json_schema: { strict: boolean } };
  assert.equal(rf.type, 'json_schema');
  assert.equal(rf.json_schema.strict, true);
});

test('Meta AI request spec targets api.meta.ai/v1 with team and project headers', () => {
  const spec = buildMetaAiRequestSpec({
    apiKey: 'LLM_test_secret',
    teamId: '2851886335213524',
    projectId: '1477438257787036',
    systemPrompt: 'Director system',
    prompt: 'Create a 3D action quest',
  });

  assert.equal(spec.url, `${META_AI_API_BASE}/chat/completions`);
  assert.equal(spec.headers.Authorization, 'Bearer LLM_test_secret');
  assert.equal(spec.headers['X-Meta-Team-Id'], '2851886335213524');
  assert.equal(spec.headers['X-Meta-Project-Id'], '1477438257787036');
  assert.equal(spec.body.model, 'muse-spark-1.3');
});

test('LM Studio URL validator normalizes ws/http and blocks metadata & credential URLs', () => {
  const okHttp = validateLmStudioServerBaseUrl('http://127.0.0.1:1234/v1');
  assert.equal(okHttp.valid, true);
  assert.equal(okHttp.normalizedBaseUrl, 'http://127.0.0.1:1234');

  const okWs = validateLmStudioServerBaseUrl('ws://localhost:1234');
  assert.equal(okWs.valid, true);
  assert.equal(okWs.normalizedBaseUrl, 'http://localhost:1234');

  assert.equal(validateLmStudioServerBaseUrl('http://169.254.169.254/latest').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('http://metadata.google.internal').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('http://user:pass@localhost:1234').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('ftp://localhost:1234').valid, false);
  assert.equal(validateLmStudioServerBaseUrl('http://0.0.0.0:1234').valid, false);
});

test('LMStudioClient follows @lmstudio/sdk llm.model().respond structured JSON contract', async () => {
  const calls: Array<{ url: string; method?: string; auth?: string; body?: string }> = [];
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = String(url);
    calls.push({
      url: urlStr,
      method: init?.method,
      auth: (init?.headers as Record<string, string> | undefined)?.Authorization,
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    if (urlStr.endsWith('/v1/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'qwen/qwen3-4b-2507' }] }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                uniqueTitle: 'Sky Citadel Blade',
                directorPersona: 'LM Studio Director',
                storyPlot: 'Ascend floating ruins in 30FPS eco mode.',
                funLoopTwist: 'Air parry resets dash.',
                enemyBehaviorTwist: 'Shielded sentinels telegraph 450ms.',
                dubbingRequired: false,
                dubbingReason: 'Fast arcade flow.',
                dubbingIntroLine: '',
                vfxIdea: 'Slash arc bloom',
                audioMood: 'Crisp chiptune',
              }),
            },
          },
        ],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  const client = new LMStudioClient({
    baseUrl: 'http://127.0.0.1:1234',
    apiToken: 'lms-token-123',
    fetchImpl: mockFetch,
  });

  const model = await client.llm.model();
  assert.equal(model.identifier, 'qwen/qwen3-4b-2507');

  const res = await model.respond(
    'Sky knight platformer',
    { structured: { type: 'json', jsonSchema: AI_DIRECTOR_JSON_SCHEMA } },
    { maxTokens: 512, systemPrompt: 'Output JSON' }
  );

  assert.equal(res.modelKey, 'qwen/qwen3-4b-2507');
  assert.equal(res.parsed.uniqueTitle, 'Sky Citadel Blade');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].auth, 'Bearer lms-token-123');
});

test('Model output sanitization strips HTML/script tags and preserves offline fallback invariants', () => {
  const raw = extractJsonFromModelText(
    '```json\n{"uniqueTitle":"<script>alert(1)</script>Dawn Blade","dubbingRequired":true,"dubbingIntroLine":"<b>Rise!</b>"}\n```'
  );
  const clean = sanitizeAiDirectorOutput(raw, 'Dawn Blade RPG');
  assert.equal(clean.uniqueTitle.includes('<script>'), false);
  assert.equal(clean.uniqueTitle, 'alert(1)Dawn Blade');
  assert.equal(clean.dubbingRequired, true);
  assert.equal(clean.dubbingIntroLine, 'Rise!');

  const offline = buildOfflineDirectorFallback({
    prompt: 'Boss story RPG adventure',
    artStyleId: 'anime',
    genreId: 'rpg',
  });
  assert.equal(offline.dubbingRequired, true);
  assert.ok(offline.storyPlot.length > 10);
});

test('Provider readiness status omits secrets and resolves deterministic fallback order', () => {
  const status = getProviderStatusFromEnv({
    OPENROUTER_API_KEY: 'sk-or-secret',
    META_AI_API_KEY: 'LLM_secret',
    META_AI_PROJECT_ID: '1477438257787036',
    LMSTUDIO_BASE_URL: 'http://127.0.0.1:1234',
  });
  const serialized = JSON.stringify(status);
  assert.equal(serialized.includes('sk-or-secret'), false);
  assert.equal(serialized.includes('LLM_secret'), false);
  assert.equal(status.recommendedProvider, 'openrouter');

  const order = resolveProviderOrder('auto', {
    OPENROUTER_API_KEY: 'sk-or-secret',
    META_AI_API_KEY: 'LLM_secret',
    LMSTUDIO_BASE_URL: 'http://127.0.0.1:1234',
  });
  assert.deepEqual(order, ['openrouter', 'meta-ai', 'lmstudio', 'offline']);

  const unconfiguredOrder = resolveProviderOrder('openrouter', {});
  assert.deepEqual(unconfiguredOrder, ['offline']);
});
