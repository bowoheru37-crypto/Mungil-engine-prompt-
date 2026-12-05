import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildNpcDialogueLine, createNpcAgent, stepNpcPerception } from '../engine/npcWorldAgent';
import {
  BoundedNonceStore,
  BoundedSessionStore,
  buildAllowedOrigins,
  isStrictOriginAllowed,
  isValidRepoSlug,
  safeInlineScriptJson,
  sanitizeRepoSubpath,
  SlidingWindowRateLimiter,
} from '../engine/serverSecurity';

describe('NPC perception & Server Security gates', () => {
  it('updates NPC sight/hearing/memory state and contextual dialogue', () => {
    const npc = createNpcAgent('n1', 'Pak Adi', 0, 0, 0);
    stepNpcPerception(npc, { x: 6, y: 0, z: 0 }, 0.25, 0.35);
    const seen = stepNpcPerception(npc, { x: 6, y: 0, z: 0 }, 0.25, 0.35);
    assert.equal(seen.sawTarget, true);
    assert.equal(seen.state, 'alerted');
    assert.ok(buildNpcDialogueLine(npc, false).includes('Waspada'));

    // Decay memory when target hides
    for (let i = 0; i < 30; i++) {
      stepNpcPerception(npc, { x: 99, y: 0, z: 99 }, 0.25, 0.6);
    }
    assert.equal(npc.alertLevel, 0);
    assert.equal(npc.lastSeenTarget, null);
  });

  it('enforces strict origin matching without loose substring bypasses', () => {
    const allowed = buildAllowedOrigins({
      appUrl: 'https://mungil.example.com',
      port: 3000,
    });
    assert.equal(isStrictOriginAllowed('https://mungil.example.com', allowed), true);
    assert.equal(isStrictOriginAllowed('https://evil.com/?q=mungil.example.com', allowed), false);
    assert.equal(isStrictOriginAllowed('https://mungil.example.com.attacker.io', allowed), false);
  });

  it('caps BoundedSessionStore, BoundedNonceStore, and SlidingWindowRateLimiter cleanly', () => {
    const sessions = new BoundedSessionStore<{ token: string; createdAt: number }>(8, 1000);
    for (let i = 0; i < 12; i++) {
      sessions.set(`s${i}`, { token: `t${i}`, createdAt: 100 }, 100);
    }
    assert.equal(sessions.size, 8);
    assert.equal(sessions.get('s0', 200), null);
    assert.ok(sessions.get('s11', 200));
    assert.equal(sessions.get('s11', 5000), null); // TTL expired

    const nonces = new BoundedNonceStore(16, 1000);
    nonces.issue('n1', 100);
    assert.equal(nonces.consume('n1', 200), true);
    assert.equal(nonces.consume('n1', 200), false); // replay blocked

    const limiter = new SlidingWindowRateLimiter(3, 10_000, 32);
    assert.equal(limiter.allow('1.2.3.4', 1000).allowed, true);
    assert.equal(limiter.allow('1.2.3.4', 1001).allowed, true);
    assert.equal(limiter.allow('1.2.3.4', 1002).allowed, true);
    assert.equal(limiter.allow('1.2.3.4', 1003).allowed, false);

    assert.equal(isValidRepoSlug('bowoheru37-crypto/MungilEngine'), true);
    assert.equal(isValidRepoSlug('bad/../repo'), false);
    assert.equal(sanitizeRepoSubpath('src/engine/core.ts'), 'src/engine/core.ts');
    assert.equal(sanitizeRepoSubpath('../etc/passwd'), null);
    assert.equal(safeInlineScriptJson('</script>').includes('</script>'), false);
  });
});
