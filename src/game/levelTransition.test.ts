import assert from 'node:assert/strict';
import test from 'node:test';

import {
  beginFadeInTransition,
  beginLevelTransition,
  createLevelTransitionState,
  createLevelTransitionStepResult,
  resetLevelTransition,
  stepLevelTransition,
} from '../engine/levelTransition.ts';

test('level transition completes fade-out -> hold_black (single swap at opacity 1) -> fade-in -> idle', () => {
  const state = createLevelTransitionState({
    fadeOutSec: 0.2,
    holdBlackSec: 0.1,
    fadeInSec: 0.2,
  });
  const out = createLevelTransitionStepResult();

  assert.equal(state.phase, 'idle');
  assert.equal(state.opacity, 0);

  const started = beginLevelTransition(state, 1, 2, true);
  assert.equal(started, true);
  assert.equal(state.phase, 'fading_out');

  // Re-triggering mid-transition is ignored cleanly (prevents double level_clear)
  assert.equal(beginLevelTransition(state, 1, 3, true), false);

  let swapCommits = 0;
  let swapOpacity = -1;
  let sawFadingOut = false;
  let sawHoldBlack = false;
  let sawFadingIn = false;
  let finishedCount = 0;
  let maxOpacity = 0;

  for (let i = 0; i < 60; i++) {
    stepLevelTransition(state, 0.016, out);
    maxOpacity = Math.max(maxOpacity, out.opacity);
    assert.ok(out.opacity >= 0 && out.opacity <= 1, 'opacity remains clamped in [0, 1]');

    if (out.phase === 'fading_out') {
      sawFadingOut = true;
      assert.equal(out.blocksSimulation, true);
    } else if (out.phase === 'hold_black') {
      sawHoldBlack = true;
      assert.equal(out.opacity, 1);
      assert.equal(out.blocksSimulation, true);
    } else if (out.phase === 'fading_in') {
      sawFadingIn = true;
      assert.equal(out.blocksSimulation, false);
    }

    if (out.shouldCommitLevelSwap) {
      swapCommits += 1;
      swapOpacity = out.opacity;
      assert.equal(out.targetLevel, 2);
      assert.equal(out.preserveCarry, true);
    }
    if (out.justFinished) {
      finishedCount += 1;
    }
    if (out.phase === 'idle' && sawFadingIn) break;
  }

  assert.equal(sawFadingOut, true);
  assert.equal(sawHoldBlack, true);
  assert.equal(sawFadingIn, true);
  assert.equal(swapCommits, 1, 'level swap commits exactly once');
  assert.equal(swapOpacity, 1, 'level swap occurs strictly at full black opacity = 1');
  assert.equal(maxOpacity, 1);
  assert.equal(finishedCount, 1);
  assert.equal(state.phase, 'idle');
  assert.equal(state.opacity, 0);
});

test('beginFadeInTransition reveals smoothly from black without re-swapping level', () => {
  const state = createLevelTransitionState({ fadeInSec: 0.24 });
  const out = createLevelTransitionStepResult();

  beginFadeInTransition(state, 1, 3);
  assert.equal(state.phase, 'fading_in');
  assert.equal(state.opacity, 1);

  stepLevelTransition(state, 0.05, out);
  assert.equal(out.shouldCommitLevelSwap, false);
  assert.equal(out.blocksSimulation, false);
  assert.ok(out.opacity > 0.5 && out.opacity < 1);

  for (let i = 0; i < 20; i++) {
    stepLevelTransition(state, 0.02, out);
  }
  assert.equal(state.phase, 'idle');
  assert.equal(out.opacity, 0);
});

test('stepLevelTransition handles invalid dt and resetLevelTransition cancels cleanly', () => {
  const state = createLevelTransitionState();
  const out = createLevelTransitionStepResult();

  beginLevelTransition(state, 2, 3, false);
  stepLevelTransition(state, Number.NaN, out);
  assert.equal(out.phase, 'fading_out');
  assert.equal(out.opacity, 0);

  stepLevelTransition(state, -1, out);
  assert.equal(out.phase, 'fading_out');
  assert.equal(out.opacity, 0);

  resetLevelTransition(state);
  stepLevelTransition(state, 0.016, out);
  assert.equal(out.phase, 'idle');
  assert.equal(out.opacity, 0);
  assert.equal(out.blocksSimulation, false);
  assert.equal(out.shouldCommitLevelSwap, false);
});
