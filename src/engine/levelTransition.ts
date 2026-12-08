export type LevelTransitionPhase = 'idle' | 'fading_out' | 'hold_black' | 'fading_in';

export interface LevelTransitionConfig {
  fadeOutSec: number;
  holdBlackSec: number;
  fadeInSec: number;
}

export const DEFAULT_LEVEL_TRANSITION_CONFIG: Readonly<LevelTransitionConfig> = {
  fadeOutSec: 0.22,
  holdBlackSec: 0.1,
  fadeInSec: 0.24,
};

export interface LevelTransitionState {
  phase: LevelTransitionPhase;
  elapsedSec: number;
  opacity: number;
  fromLevel: 1 | 2 | 3;
  targetLevel: 1 | 2 | 3;
  preserveCarry: boolean;
  swapCommitted: boolean;
  fadeOutSec: number;
  holdBlackSec: number;
  fadeInSec: number;
}

export interface LevelTransitionStepResult {
  phase: LevelTransitionPhase;
  opacity: number;
  shouldCommitLevelSwap: boolean;
  targetLevel: 1 | 2 | 3;
  preserveCarry: boolean;
  blocksSimulation: boolean;
  justFinished: boolean;
}

function clampDuration(val: number | undefined, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0.02, Math.min(2.0, val));
}

export function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  return x * x * (3 - 2 * x);
}

export function createLevelTransitionState(config?: Partial<LevelTransitionConfig>): LevelTransitionState {
  return {
    phase: 'idle',
    elapsedSec: 0,
    opacity: 0,
    fromLevel: 1,
    targetLevel: 1,
    preserveCarry: false,
    swapCommitted: false,
    fadeOutSec: clampDuration(config?.fadeOutSec, DEFAULT_LEVEL_TRANSITION_CONFIG.fadeOutSec),
    holdBlackSec: clampDuration(config?.holdBlackSec, DEFAULT_LEVEL_TRANSITION_CONFIG.holdBlackSec),
    fadeInSec: clampDuration(config?.fadeInSec, DEFAULT_LEVEL_TRANSITION_CONFIG.fadeInSec),
  };
}

export function createLevelTransitionStepResult(): LevelTransitionStepResult {
  return {
    phase: 'idle',
    opacity: 0,
    shouldCommitLevelSwap: false,
    targetLevel: 1,
    preserveCarry: false,
    blocksSimulation: false,
    justFinished: false,
  };
}

export function beginLevelTransition(
  state: LevelTransitionState,
  fromLevel: 1 | 2 | 3,
  targetLevel: 1 | 2 | 3,
  preserveCarry = false
): boolean {
  if (state.phase !== 'idle') {
    return false;
  }
  state.phase = 'fading_out';
  state.elapsedSec = 0;
  state.opacity = 0;
  state.fromLevel = fromLevel;
  state.targetLevel = targetLevel;
  state.preserveCarry = Boolean(preserveCarry);
  state.swapCommitted = false;
  return true;
}

export function beginFadeInTransition(
  state: LevelTransitionState,
  fromLevel: 1 | 2 | 3,
  targetLevel: 1 | 2 | 3
): void {
  state.phase = 'fading_in';
  state.elapsedSec = 0;
  state.opacity = 1;
  state.fromLevel = fromLevel;
  state.targetLevel = targetLevel;
  state.preserveCarry = false;
  state.swapCommitted = true;
}

export function resetLevelTransition(state: LevelTransitionState): void {
  state.phase = 'idle';
  state.elapsedSec = 0;
  state.opacity = 0;
  state.swapCommitted = false;
}

export function stepLevelTransition(
  state: LevelTransitionState,
  dtSec: number,
  out: LevelTransitionStepResult = createLevelTransitionStepResult()
): LevelTransitionStepResult {
  const dt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 0.25) : 0;

  out.shouldCommitLevelSwap = false;
  out.justFinished = false;
  out.targetLevel = state.targetLevel;
  out.preserveCarry = state.preserveCarry;

  if (state.phase === 'idle') {
    state.opacity = 0;
    out.phase = 'idle';
    out.opacity = 0;
    out.blocksSimulation = false;
    return out;
  }

  if (state.phase === 'fading_out') {
    state.elapsedSec += dt;
    if (state.elapsedSec >= state.fadeOutSec) {
      const overflow = state.elapsedSec - state.fadeOutSec;
      state.phase = 'hold_black';
      state.elapsedSec = Math.min(state.holdBlackSec * 0.5, Math.max(0, overflow));
      state.opacity = 1;
      if (!state.swapCommitted) {
        state.swapCommitted = true;
        out.shouldCommitLevelSwap = true;
      }
    } else {
      state.opacity = smoothstep01(state.elapsedSec / state.fadeOutSec);
    }
    out.phase = state.phase;
    out.opacity = state.opacity;
    out.blocksSimulation = true;
    return out;
  }

  if (state.phase === 'hold_black') {
    if (!state.swapCommitted) {
      state.swapCommitted = true;
      out.shouldCommitLevelSwap = true;
      state.opacity = 1;
      out.phase = 'hold_black';
      out.opacity = 1;
      out.blocksSimulation = true;
      return out;
    }

    state.elapsedSec += dt;
    if (state.elapsedSec >= state.holdBlackSec) {
      const overflow = state.elapsedSec - state.holdBlackSec;
      state.phase = 'fading_in';
      state.elapsedSec = Math.min(state.fadeInSec * 0.5, Math.max(0, overflow));
      state.opacity = 1 - smoothstep01(state.elapsedSec / state.fadeInSec);
      out.blocksSimulation = false;
    } else {
      state.opacity = 1;
      out.blocksSimulation = true;
    }
    out.phase = state.phase;
    out.opacity = state.opacity;
    return out;
  }

  // state.phase === 'fading_in'
  state.elapsedSec += dt;
  if (state.elapsedSec >= state.fadeInSec) {
    resetLevelTransition(state);
    out.phase = 'idle';
    out.opacity = 0;
    out.blocksSimulation = false;
    out.justFinished = true;
    return out;
  }

  state.opacity = 1 - smoothstep01(state.elapsedSec / state.fadeInSec);
  out.phase = 'fading_in';
  out.opacity = state.opacity;
  out.blocksSimulation = false;
  return out;
}
