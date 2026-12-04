import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialNpcRoster, interactWithNearestNpc, pushNpcMemory, selectNpcUtilityAction, stepNpcRoster } from '../engine/npcWorldAgent';
import { createDeviceProfile, resolveLocalAiModelBudget } from '../engine/deviceProfiler';
import { projectVault } from '../engine/idbVault';
import { createUnifiedGameProjectSpec } from '../engine/unifiedContract';
import { DEFAULT_PROMPT_TRAITS } from '../engine/traitOptions';
import { assembleMungilAsm, runBytecodeVm } from '../engine/bytecode';
import { createOpenWorldSandbox, harvestOrInteractNearest } from '../engine/openWorldSandbox';
import {
  checkBoundedRateLimit,
  isExactSameOrigin,
  isRepoAllowedForServerTokenPush,
  isValidRepoSlug,
  sanitizeRepoSubpath,
  validateOAuthCallbackState,
  type RateLimitBucket,
} from '../engine/serverSecurity';

test('RUN77 NPC World-Command runtime: bounded memory, utility scoring, navigation, trade & quest completion', () => {
  const npcs = createInitialNpcRoster(2026, () => 0, 'meadow');
  assert.equal(npcs.length, 3);

  // Bounded episodic memory ring cap <= 16
  for (let i = 0; i < 30; i++) {
    pushNpcMemory(npcs[0], i, 'greeted', `Memory #${i}`);
  }
  assert.equal(npcs[0].memory.length, 16);

  // Utility scoring prioritizes merchant trade when player is close
  const merchant = npcs.find((n) => n.role === 'merchant')!;
  assert.equal(selectNpcUtilityAction(merchant, 2.0, 0), 'trade_offer');

  // Step NPC steering cleanly around obstacle
  stepNpcRoster(npcs, 0, 0, 2.5, 0.016, () => 0, [{ x: 4, z: -6, radius: 1.5 }], 0);
  assert.ok(Number.isFinite(merchant.x) && Number.isFinite(merchant.z));

  // Trade command execution deducts 2 Wood -> +2 Crystal (+80 Score)
  const res = { wood: 4, stone: 2, crystal: 0, score: 0 };
  const tradeCmd = interactWithNearestNpc(npcs, merchant.x, merchant.z, res, 0, 10, 4.5);
  assert.ok(tradeCmd);
  assert.equal(tradeCmd.type, 'trade_offer');
  assert.equal(res.wood, 2);
  assert.equal(res.crystal, 2);
  assert.equal(res.score, 80);

  // Quest completion command when player builds required structures near Scout
  const scout = npcs.find((n) => n.role === 'scout')!;
  const questCmd = interactWithNearestNpc(npcs, scout.x, scout.z, res, 3, 20, 4.5);
  assert.ok(questCmd);
  assert.equal(questCmd.type, 'quest_progress');
  assert.equal(questCmd.questCompleted, true);
  assert.equal(res.crystal, 5);

  // Open World Sandbox harvestOrInteractNearest bridges NPC interactions
  const sandbox = createOpenWorldSandbox({ seed: 2026, dimension: '3d' });
  const targetNpc = sandbox.npcs[0];
  sandbox.player.x = targetNpc.x + 1.0;
  sandbox.player.z = targetNpc.z;
  const interaction = harvestOrInteractNearest(sandbox);
  assert.equal(interaction.harvested, true);
  assert.equal(interaction.kind, 'npc');
});

test('Device-aware Local AI memory budget enforces Itel A70 Eco 2GB limits & Vault disposal lifecycle', async () => {
  const ecoProfile = createDeviceProfile('eco', true);
  const ecoBudget = resolveLocalAiModelBudget(ecoProfile);
  assert.equal(ecoBudget.tier, 'eco');
  assert.ok(ecoBudget.maxModelRamMb <= 256);
  assert.equal(ecoBudget.quantization, 'q4_k_m');
  assert.equal(ecoBudget.preferProceduralOffline, true);

  const forcedHdOn2Gb = createDeviceProfile('hd', false);
  const cappedBudget = resolveLocalAiModelBudget(forcedHdOn2Gb);
  assert.equal(cappedBudget.tier, 'eco');
  assert.ok(cappedBudget.maxModelRamMb <= 256);

  const hdProfile = { ...forcedHdOn2Gb, deviceMemoryGb: 8, cpuCores: 8 };
  const hdBudget = resolveLocalAiModelBudget(hdProfile);
  assert.equal(hdBudget.tier, 'hd');
  assert.equal(hdBudget.quantization, 'q8_0');

  const spec = createUnifiedGameProjectSpec({
    title: 'Vault Test World',
    prompt: 'Sandbox test',
    seed: 888,
    genreId: 'open_world_3d',
    dimension: '3d',
    styleId: 'anime',
    traits: DEFAULT_PROMPT_TRAITS,
  });
  const saved = await projectVault.saveProject(spec);
  assert.equal(saved.ok, true);

  const assetSave = await projectVault.saveAsset({
    provenance: {
      assetId: 'asset_test_disp',
      name: 'hero.glb',
      mimeType: 'model/gltf-binary',
      sourceType: 'upload',
      sourceRef: 'local://hero.glb',
      licenseSpdx: 'MIT',
      attribution: 'Tester',
      byteSize: 4096,
      crc32: 'deadbeef',
      fnv1a: 'cafebabe',
      importedAt: new Date().toISOString(),
      disposed: false,
    },
    base64Payload: 'AAAA',
  });
  assert.equal(assetSave.ok, true);
  const disposed = await projectVault.disposeAsset('asset_test_disp');
  assert.equal(disposed.disposed, true);
});

test('Server security gates enforce OAuth state replay/expiry, exact-origin CSRF, allowlist & bounded rate limits', () => {
  // OAuth one-time state & expiry
  const states = new Map<string, number>([
    ['fresh_state', 1000],
    ['expired_state', 1000],
  ]);
  assert.equal(validateOAuthCallbackState(states, 'fresh_state', 'wrong_cookie', 2000).valid, false);
  assert.equal(validateOAuthCallbackState(states, 'fresh_state', 'fresh_state', 2000).valid, true);
  // Replay must fail now that fresh_state was consumed
  assert.equal(validateOAuthCallbackState(states, 'fresh_state', 'fresh_state', 2001).valid, false);
  // Expired after > 10 minutes
  assert.equal(validateOAuthCallbackState(states, 'expired_state', 'expired_state', 1000 + 700_000).valid, false);

  // Exact origin CSRF (rejects evil-localhost.com subdomain/substring spoofing)
  assert.equal(isExactSameOrigin('https://studio.example.com', 'https://studio.example.com/api/push'), true);
  assert.equal(isExactSameOrigin('https://studio.example.com.evil.net', 'https://studio.example.com'), false);
  assert.equal(isExactSameOrigin(undefined, 'https://studio.example.com'), false);

  // Repo allowlist & slug/subpath traversal checks
  assert.equal(isRepoAllowedForServerTokenPush('bowoheru37-crypto/MungilEngine', 'bowoheru37-crypto/MungilEngine'), true);
  assert.equal(isRepoAllowedForServerTokenPush('attacker/evil', 'bowoheru37-crypto/MungilEngine'), false);
  assert.equal(isValidRepoSlug('owner/valid-repo_1'), true);
  assert.equal(isValidRepoSlug('../evil/repo'), false);
  assert.equal(sanitizeRepoSubpath('src/engine/main.ts'), 'src/engine/main.ts');
  assert.equal(sanitizeRepoSubpath('../../etc/passwd'), null);

  // Bounded rate-limit bucket window & LRU eviction
  const buckets = new Map<string, RateLimitBucket>();
  assert.equal(checkBoundedRateLimit(buckets, 'push:1.2.3.4', 2, 60_000, 100, 4), false);
  assert.equal(checkBoundedRateLimit(buckets, 'push:1.2.3.4', 2, 60_000, 200, 4), false);
  assert.equal(checkBoundedRateLimit(buckets, 'push:1.2.3.4', 2, 60_000, 300, 4), true);
  for (let i = 0; i < 10; i++) {
    checkBoundedRateLimit(buckets, `ip_${i}`, 2, 60_000, 400, 4);
  }
  assert.ok(buckets.size <= 4);
});

test('16-Bit Bytecode VM adversarial fuzz corpus never crashes or runs infinite loops', () => {
  // 250 adversarial random/invalid instruction word programs
  let state = 0x12345678;
  for (let p = 0; p < 250; p++) {
    const words = new Int16Array(16);
    for (let j = 0; j < words.length; j++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      words[j] = state;
    }
    const res = runBytecodeVm(words, 128);
    assert.ok(res.steps <= 128);
    assert.ok(res.logs.length <= 64);
  }

  // Valid two-pass ASM loop executes cleanly and matches step budget
  const compiled = assembleMungilAsm('SET 5\nADD 7\nPLAY 2\nEND');
  assert.equal(compiled.errors.length, 0);
  const vm = runBytecodeVm(compiled.instructions, 32);
  assert.equal(vm.halted, true);
  assert.equal(vm.registers[0], 12);
});
