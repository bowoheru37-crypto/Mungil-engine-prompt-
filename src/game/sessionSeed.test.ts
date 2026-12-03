import assert from 'node:assert/strict';
import test from 'node:test';

import { createSessionSeed } from '../engine/sessionSeed.ts';
import { generateCompleteGameBlueprint, generateUiScreenAsset } from '../engine/generators.ts';

test('session seeds are non-zero uint32 values and unique across repeated identical prompts', () => {
  const seeds = Array.from({ length: 20_000 }, () => createSessionSeed());
  assert.ok(seeds.every((seed) => Number.isInteger(seed) && seed > 0 && seed <= 0xffff_ffff));
  assert.equal(new Set(seeds).size, seeds.length);
});

test('fixed seed reproduces a blueprint; fresh seeds vary the same prompt', () => {
  const prompt = 'Neon kart racing with drifting and boost gates';
  const first = generateCompleteGameBlueprint(123456, prompt);
  const replay = generateCompleteGameBlueprint(123456, prompt);
  const variation = generateCompleteGameBlueprint(123457, prompt);

  assert.deepEqual(first, replay);
  assert.notEqual(first.seed, variation.seed);
  assert.notDeepEqual(first.bgmTrack, variation.bgmTrack);
});


test('HUD and UI presentation vary by seed only when the prompt leaves UI unconstrained', () => {
  const prompt = 'pixel platformer with a forest map and jumping';
  const first = generateUiScreenAsset(777, prompt, 'pixel', 'mungil-zero-gc');
  const replay = generateUiScreenAsset(777, prompt, 'pixel', 'mungil-zero-gc');
  const varied = generateUiScreenAsset(778, prompt, 'pixel', 'mungil-zero-gc');

  assert.deepEqual(first, replay);
  assert.notDeepEqual(first.hudElements, varied.hudElements);
  assert.notEqual(first.accentColor, varied.accentColor);

  const pinnedPrompt = 'pixel platformer with a fixed HUD and square UI';
  const pinnedA = generateUiScreenAsset(777, pinnedPrompt, 'pixel', 'mungil-zero-gc');
  const pinnedB = generateUiScreenAsset(778, pinnedPrompt, 'pixel', 'mungil-zero-gc');
  assert.deepEqual(pinnedA.hudElements, pinnedB.hudElements);
  assert.equal(pinnedA.radiusPx, pinnedB.radiusPx);
  assert.equal(pinnedA.accentColor, pinnedB.accentColor);

  const noHud = generateUiScreenAsset(779, 'pixel platformer without HUD', 'pixel', 'mungil-zero-gc');
  assert.equal(noHud.hudElements.length, 0);
});
