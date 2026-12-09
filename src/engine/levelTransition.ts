export type LevelTransitionPhase = 'idle' | 'fading_out' | 'loading' | 'hold_black' | 'fading_in';

export interface LevelTransitionConfig {
  fadeOutSec: number;
  holdBlackSec: number;
  fadeInSec: number;
  minLoadingSec: number;
  maxLoadingSec: number;
}

export const DEFAULT_LEVEL_TRANSITION_CONFIG: Readonly<LevelTransitionConfig> = {
  fadeOutSec: 0.22,
  holdBlackSec: 0.08,
  fadeInSec: 0.24,
  minLoadingSec: 0.22,
  maxLoadingSec: 2.5,
};

export interface LevelTransitionState {
  phase: LevelTransitionPhase;
  elapsedSec: number;
  opacity: number;
  fromLevel: 1 | 2 | 3;
  targetLevel: 1 | 2 | 3;
  preserveCarry: boolean;
  swapCommitted: boolean;
  requireLoading: boolean;
  preloadStarted: boolean;
  loadingReady: boolean;
  loadProgress: number;
  loadLabel: string;
  fadeOutSec: number;
  holdBlackSec: number;
  fadeInSec: number;
  minLoadingSec: number;
  maxLoadingSec: number;
}

export interface LevelTransitionStepResult {
  phase: LevelTransitionPhase;
  opacity: number;
  loadProgress: number;
  loadLabel: string;
  shouldStartPreload: boolean;
  shouldCommitLevelSwap: boolean;
  targetLevel: 1 | 2 | 3;
  preserveCarry: boolean;
  blocksSimulation: boolean;
  justFinished: boolean;
}

function clampDuration(val: number | undefined, fallback: number, max = 5.0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0.02, Math.min(max, val));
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
    requireLoading: false,
    preloadStarted: false,
    loadingReady: false,
    loadProgress: 0,
    loadLabel: '',
    fadeOutSec: clampDuration(config?.fadeOutSec, DEFAULT_LEVEL_TRANSITION_CONFIG.fadeOutSec),
    holdBlackSec: clampDuration(config?.holdBlackSec, DEFAULT_LEVEL_TRANSITION_CONFIG.holdBlackSec),
    fadeInSec: clampDuration(config?.fadeInSec, DEFAULT_LEVEL_TRANSITION_CONFIG.fadeInSec),
    minLoadingSec: clampDuration(config?.minLoadingSec, DEFAULT_LEVEL_TRANSITION_CONFIG.minLoadingSec, 2.0),
    maxLoadingSec: clampDuration(config?.maxLoadingSec, DEFAULT_LEVEL_TRANSITION_CONFIG.maxLoadingSec, 10.0),
  };
}

export function createLevelTransitionStepResult(): LevelTransitionStepResult {
  return {
    phase: 'idle',
    opacity: 0,
    loadProgress: 0,
    loadLabel: '',
    shouldStartPreload: false,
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
  preserveCarry = false,
  requireLoading = false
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
  state.requireLoading = Boolean(requireLoading);
  state.preloadStarted = false;
  state.loadingReady = !requireLoading;
  state.loadProgress = 0;
  state.loadLabel = requireLoading ? `Initializing Level ${targetLevel}...` : '';
  return true;
}

export function setLevelTransitionLoadProgress(
  state: LevelTransitionState,
  progress01: number,
  label?: string
): void {
  if (state.phase !== 'loading' && state.phase !== 'fading_out') return;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  if (clamped > state.loadProgress) {
    state.loadProgress = clamped;
  }
  if (label) {
    state.loadLabel = label;
  }
}

export function completeLevelTransitionLoading(state: LevelTransitionState, label?: string): void {
  state.loadingReady = true;
  state.loadProgress = 1;
  if (label) {
    state.loadLabel = label;
  }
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
  state.requireLoading = false;
  state.preloadStarted = true;
  state.loadingReady = true;
  state.loadProgress = 1;
}

export function resetLevelTransition(state: LevelTransitionState): void {
  state.phase = 'idle';
  state.elapsedSec = 0;
  state.opacity = 0;
  state.swapCommitted = false;
  state.requireLoading = false;
  state.preloadStarted = false;
  state.loadingReady = false;
  state.loadProgress = 0;
  state.loadLabel = '';
}

export function stepLevelTransition(
  state: LevelTransitionState,
  dtSec: number,
  out: LevelTransitionStepResult = createLevelTransitionStepResult()
): LevelTransitionStepResult {
  const dt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 0.25) : 0;

  out.shouldStartPreload = false;
  out.shouldCommitLevelSwap = false;
  out.justFinished = false;
  out.targetLevel = state.targetLevel;
  out.preserveCarry = state.preserveCarry;

  if (state.phase === 'idle') {
    state.opacity = 0;
    out.phase = 'idle';
    out.opacity = 0;
    out.loadProgress = 0;
    out.loadLabel = '';
    out.blocksSimulation = false;
    return out;
  }

  if (state.phase === 'fading_out') {
    state.elapsedSec += dt;
    if (state.elapsedSec >= state.fadeOutSec) {
      const overflow = state.elapsedSec - state.fadeOutSec;
      state.opacity = 1;
      if (state.requireLoading) {
        state.phase = 'loading';
        state.elapsedSec = Math.max(0, overflow);
        if (!state.preloadStarted) {
          state.preloadStarted = true;
          out.shouldStartPreload = true;
        }
      } else {
        state.phase = 'hold_black';
        state.elapsedSec = Math.min(state.holdBlackSec * 0.5, Math.max(0, overflow));
        if (!state.swapCommitted) {
          state.swapCommitted = true;
          out.shouldCommitLevelSwap = true;
        }
      }
    } else {
      state.opacity = smoothstep01(state.elapsedSec / state.fadeOutSec);
    }
    out.phase = state.phase;
    out.opacity = state.opacity;
    out.loadProgress = state.loadProgress;
    out.loadLabel = state.loadLabel;
    out.blocksSimulation = true;
    return out;
  }

  if (state.phase === 'loading') {
    state.opacity = 1;
    state.elapsedSec += dt;
    if (!state.preloadStarted) {
      state.preloadStarted = true;
      out.shouldStartPreload = true;
    }

    // Smooth visual progress floor during minLoadingSec so bar never looks frozen while IDB finishes
    const timePct = Math.min(0.92, state.elapsedSec / Math.max(0.05, state.minLoadingSec));
    const visualProgress = state.loadingReady ? 1 : Math.max(state.loadProgress, timePct);

    const minElapsed = state.elapsedSec >= state.minLoadingSec;
    const watchdogTimedOut = state.elapsedSec >= state.maxLoadingSec;
    if ((state.loadingReady && minElapsed) || watchdogTimedOut) {
      state.loadingReady = true;
      state.loadProgress = 1;
      state.phase = 'hold_black';
      state.elapsedSec = 0;
      if (!state.swapCommitted) {
        state.swapCommitted = true;
        out.shouldCommitLevelSwap = true;
      }
    }

    out.phase = state.phase;
    out.opacity = 1;
    out.loadProgress = visualProgress;
    out.loadLabel = state.loadLabel || `Initializing Level ${state.targetLevel}...`;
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
      out.loadProgress = 1;
      out.loadLabel = state.loadLabel;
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
    out.loadProgress = 1;
    out.loadLabel = state.loadLabel;
    return out;
  }

  // state.phase === 'fading_in'
  state.elapsedSec += dt;
  if (state.elapsedSec >= state.fadeInSec) {
    resetLevelTransition(state);
    out.phase = 'idle';
    out.opacity = 0;
    out.loadProgress = 0;
    out.loadLabel = '';
    out.blocksSimulation = false;
    out.justFinished = true;
    return out;
  }

  state.opacity = 1 - smoothstep01(state.elapsedSec / state.fadeInSec);
  out.phase = 'fading_in';
  out.opacity = state.opacity;
  out.loadProgress = 1;
  out.loadLabel = state.loadLabel;
  out.blocksSimulation = false;
  return out;
}
