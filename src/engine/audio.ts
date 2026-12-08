/**
 * 4-Channel Web Audio Tracker + Procedural SFX Synthesizer.
 * - Zero audio file dependencies (0 KB asset footprint)
 * - Essential SFX for player movement, actions, UI interactions, & game events
 * - 3 distinct multi-channel procedural BGM compositions (Levels 1, 2, 3)
 * - +/- 8% pitch randomization to prevent ear fatigue
 * - 30% BGM ducking during SFX impact & clean suspend/resume
 */

import type {
  AudioSettingsConfig,
  GeneratedDubbingSpec,
  GeneratedSfxPackSpec,
  GeneratedSfxSpec,
  GeneratedTrackSpec,
} from './types';

export type SfxKind =
  | 'footstep'
  | 'land'
  | 'jump'
  | 'dash'
  | 'attack'
  | 'hit'
  | 'parry'
  | 'potion'
  | 'coin'
  | 'shard'
  | 'switch'
  | 'gate'
  | 'burst'
  | 'hurt'
  | 'boss_phase'
  | 'level_clear'
  | 'victory'
  | 'gameover'
  | 'ui_click'
  | 'ui_hover'
  | 'ui_tab'
  | 'ui_toggle'
  | 'ui_dialog'
  | 'settings_save'
  | 'ui_error';

export interface LevelTrackConfig {
  level: 1 | 2 | 3;
  title: string;
  bpm: number;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  lead: number[];
  bass: number[];
  perc: number[];
}

export const LEVEL_TRACKS: Record<1 | 2 | 3, LevelTrackConfig> = {
  1: {
    level: 1,
    title: 'Dawn Village Breeze',
    bpm: 118,
    leadWave: 'triangle',
    bassWave: 'sine',
    lead: [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66, 261.63, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63],
    bass: [130.81, 0, 130.81, 164.81, 196.0, 0, 146.83, 164.81, 130.81, 0, 174.61, 0, 196.0, 0, 146.83, 0],
    perc: [1, 0, 2, 0, 1, 0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 2],
  },
  2: {
    level: 2,
    title: 'Storm Bridge Pulse',
    bpm: 136,
    leadWave: 'square',
    bassWave: 'triangle',
    lead: [220.0, 261.63, 329.63, 440.0, 392.0, 349.23, 329.63, 293.66, 220.0, 293.66, 349.23, 440.0, 493.88, 440.0, 392.0, 329.63],
    bass: [110.0, 110.0, 0, 146.83, 164.81, 0, 130.81, 146.83, 110.0, 110.0, 0, 174.61, 196.0, 0, 164.81, 146.83],
    perc: [1, 2, 1, 2, 1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 1],
  },
  3: {
    level: 3,
    title: 'Menara Kala — Three Shadows',
    bpm: 150,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    lead: [196.0, 207.65, 293.66, 392.0, 369.99, 311.13, 293.66, 233.08, 196.0, 261.63, 311.13, 392.0, 466.16, 415.3, 392.0, 293.66],
    bass: [98.0, 98.0, 130.81, 98.0, 116.54, 98.0, 146.83, 130.81, 98.0, 98.0, 155.56, 130.81, 146.83, 116.54, 98.0, 87.31],
    perc: [1, 2, 1, 1, 1, 2, 1, 2, 1, 2, 1, 1, 1, 2, 1, 2],
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private muted = false;
  private bgmEnabled = true;
  private bgmVolume = 0.72;
  private sfxVolume = 0.85;
  private bgmStep = 0;
  private bgmTimer: number | null = null;
  private activeLevel: 1 | 2 | 3 = 1;
  private customTrack: LevelTrackConfig | null = null;
  private preferredCustomTrack: LevelTrackConfig | null = null;
  private uploadedBgmBuffer: AudioBuffer | null = null;
  private uploadedBgmSource: AudioBufferSourceNode | null = null;
  private uploadedBgmTitle = '';
  private uploadedSfxBuffers = new Map<SfxKind, AudioBuffer>();
  private customSfxSpecs = new Map<SfxKind, GeneratedSfxSpec>();
  private uploadedDubBuffer: AudioBuffer | null = null;
  private duckUntil = 0;
  private lastUiClickAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.setupAudioGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private setupAudioGraph(ctx: AudioContext): void {
    let dest: AudioNode = ctx.destination;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.12, ctx.currentTime);
      comp.connect(ctx.destination);
      dest = comp;
    }
    this.masterBus = dest;
    this.bgmBus = ctx.createGain();
    this.bgmBus.gain.setValueAtTime(this.bgmVolume, ctx.currentTime);
    this.bgmBus.connect(dest);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.setValueAtTime(this.sfxVolume, ctx.currentTime);
    this.sfxBus.connect(dest);
  }

  setVolumes(vols: { bgmVolume?: number; sfxVolume?: number }): void {
    if (typeof vols.bgmVolume === 'number' && Number.isFinite(vols.bgmVolume)) {
      this.bgmVolume = Math.max(0, Math.min(1, vols.bgmVolume));
      if (this.bgmBus && this.ctx) {
        this.bgmBus.gain.setValueAtTime(this.bgmVolume, this.ctx.currentTime);
      }
    }
    if (typeof vols.sfxVolume === 'number' && Number.isFinite(vols.sfxVolume)) {
      this.sfxVolume = Math.max(0, Math.min(1, vols.sfxVolume));
      if (this.sfxBus && this.ctx) {
        this.sfxBus.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
      }
    }
  }

  getAudioSettings(): AudioSettingsConfig {
    return {
      muted: this.muted,
      bgmEnabled: this.bgmEnabled,
      bgmVolume: this.bgmVolume,
      sfxVolume: this.sfxVolume,
    };
  }

  applyAudioSettings(cfg: Partial<AudioSettingsConfig>): void {
    if (typeof cfg.bgmVolume === 'number' || typeof cfg.sfxVolume === 'number') {
      this.setVolumes({ bgmVolume: cfg.bgmVolume, sfxVolume: cfg.sfxVolume });
    }
    if (typeof cfg.bgmEnabled === 'boolean') {
      this.setBgmEnabled(cfg.bgmEnabled);
    }
    if (typeof cfg.muted === 'boolean') {
      this.setMuted(cfg.muted);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopTracker();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.bgmEnabled && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (!enabled) this.stopTracker();
  }

  suspend(): void {
    this.stopTracker();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  resume(): void {
    if (this.muted) return;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  getTrackConfig(level: 1 | 2 | 3): LevelTrackConfig {
    return LEVEL_TRACKS[level] ?? LEVEL_TRACKS[1];
  }

  private toLevelTrackConfig(track: GeneratedTrackSpec): LevelTrackConfig {
    return {
      level: 1,
      title: track.title,
      bpm: track.bpm,
      leadWave: track.scale === 'phrygian' ? 'sawtooth' : track.scale === 'dorian' ? 'square' : 'triangle',
      bassWave: 'triangle',
      lead: track.leadNotes,
      bass: track.bassNotes,
      perc: track.percHits,
    };
  }

  setPreferredCustomTrack(track: GeneratedTrackSpec | null): void {
    this.preferredCustomTrack = track ? this.toLevelTrackConfig(track) : null;
    this.customTrack = this.preferredCustomTrack;
  }

  async decodeAudioArrayBuffer(arrayBuffer: ArrayBuffer): Promise<AudioBuffer | null> {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    try {
      const cloned = arrayBuffer.slice(0);
      return await ctx.decodeAudioData(cloned);
    } catch {
      return null;
    }
  }

  setUploadedBgmBuffer(buf: AudioBuffer | null, title = 'Custom Audio BGM'): void {
    this.stopUploadedBgm();
    this.uploadedBgmBuffer = buf;
    this.uploadedBgmTitle = title;
  }

  getUploadedBgmTitle(): string {
    return this.uploadedBgmBuffer ? this.uploadedBgmTitle : '';
  }

  setUploadedSfxBuffer(kind: SfxKind, buf: AudioBuffer | null): void {
    if (buf) this.uploadedSfxBuffers.set(kind, buf);
    else this.uploadedSfxBuffers.delete(kind);
  }

  setCustomSfxSpec(kind: SfxKind, spec: GeneratedSfxSpec | null): void {
    if (spec) this.customSfxSpecs.set(kind, spec);
    else this.customSfxSpecs.delete(kind);
  }

  applySfxPack(pack: GeneratedSfxPackSpec | null): void {
    this.customSfxSpecs.clear();
    if (!pack) return;
    this.customSfxSpecs.set('jump', pack.jump);
    this.customSfxSpecs.set('attack', pack.attack);
    this.customSfxSpecs.set('shard', pack.shard);
    this.customSfxSpecs.set('hurt', pack.hurt);
    this.customSfxSpecs.set('gate', pack.gate);
  }

  clearCustomSfxSpecs(): void {
    this.customSfxSpecs.clear();
  }

  setUploadedDubBuffer(buf: AudioBuffer | null): void {
    this.uploadedDubBuffer = buf;
  }

  playUploadedDubbing(): boolean {
    if (this.muted || !this.uploadedDubBuffer) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const src = ctx.createBufferSource();
    src.buffer = this.uploadedDubBuffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.85, ctx.currentTime);
    src.connect(g);
    g.connect(this.sfxBus ?? this.masterBus ?? ctx.destination);
    src.start(ctx.currentTime);
    return true;
  }

  speakDubbingCue(spec: GeneratedDubbingSpec): boolean {
    if (this.muted || !spec.text.trim()) return false;
    if (this.playUploadedDubbing()) return true;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(spec.text.slice(0, 140));
        utt.lang = spec.lang === 'id' ? 'id-ID' : spec.lang === 'ja' ? 'ja-JP' : 'en-US';
        utt.rate = Math.max(0.75, Math.min(1.4, spec.rate || 1.0));
        utt.pitch = Math.max(0.65, Math.min(1.5, (spec.pitchHz || 190) / 180));
        utt.volume = Math.max(0.15, Math.min(0.9, this.sfxVolume));
        window.speechSynthesis.speak(utt);
        return true;
      } catch {
        // fallback below
      }
    }
    this.playCustomSfx({
      seed: spec.seed,
      name: `${spec.speaker} Dub`,
      wave: 'triangle',
      freqStart: Math.max(120, Math.min(480, spec.pitchHz)),
      freqEnd: Math.max(160, Math.min(620, Math.round(spec.pitchHz * 1.25))),
      durationSec: 0.16,
      volume: 0.11,
    });
    return true;
  }

  clearUploadedAudio(): void {
    this.stopUploadedBgm();
    this.uploadedBgmBuffer = null;
    this.uploadedBgmTitle = '';
    this.uploadedSfxBuffers.clear();
    this.customSfxSpecs.clear();
    this.uploadedDubBuffer = null;
  }

  private stopUploadedBgm(): void {
    if (this.uploadedBgmSource) {
      try {
        this.uploadedBgmSource.stop();
        this.uploadedBgmSource.disconnect();
      } catch {
        // already stopped
      }
      this.uploadedBgmSource = null;
    }
  }

  startTracker(level: 1 | 2 | 3): void {
    const levelChanged = this.activeLevel !== level;
    this.activeLevel = level;
    this.customTrack = this.preferredCustomTrack;
    if (this.muted || !this.bgmEnabled || typeof window === 'undefined') return;

    // If user bound a real uploaded .ogg/.mp3/.wav BGM file, loop it cleanly
    if (this.uploadedBgmBuffer) {
      this.stopTracker();
      const ctx = this.ensureContext();
      if (ctx) {
        const src = ctx.createBufferSource();
        src.buffer = this.uploadedBgmBuffer;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.32, ctx.currentTime);
        src.connect(g);
        g.connect(this.bgmBus ?? this.masterBus ?? ctx.destination);
        src.start(ctx.currentTime);
        this.uploadedBgmSource = src;
        return;
      }
    }

    if (levelChanged && this.bgmTimer !== null) {
      this.stopTracker();
    }
    if (this.bgmTimer !== null) return;

    this.bgmStep = 0;
    const track = this.customTrack ?? (LEVEL_TRACKS[this.activeLevel] ?? LEVEL_TRACKS[1]);
    const stepMs = Math.max(115, Math.round((60_000 / track.bpm) / 2));

    this.bgmTimer = window.setInterval(() => {
      this.tickTrackerStep();
    }, stepMs);
  }

  playCustomTrack(track: GeneratedTrackSpec): void {
    this.stopTracker();
    this.uploadedBgmBuffer = null;
    this.customTrack = this.toLevelTrackConfig(track);
    if (this.muted || !this.bgmEnabled || typeof window === 'undefined') return;
    this.bgmStep = 0;
    const stepMs = Math.max(115, Math.round((60_000 / track.bpm) / 2));
    this.bgmTimer = window.setInterval(() => {
      this.tickTrackerStep();
    }, stepMs);
  }

  private tickTrackerStep(): void {
    if (this.muted || !this.bgmEnabled || document.hidden) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const track = this.customTrack ?? this.preferredCustomTrack ?? (LEVEL_TRACKS[this.activeLevel] ?? LEVEL_TRACKS[1]);
    const idx = this.bgmStep % track.lead.length;
    const now = ctx.currentTime;
    const duckScale = now < this.duckUntil ? 0.35 : 1;
    const outBus = this.bgmBus ?? ctx.destination;

    // Channel 1: Lead voice
    const leadFreq = track.lead[idx];
    if (leadFreq > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = track.leadWave;
      osc.frequency.setValueAtTime(leadFreq, now);
      gain.gain.setValueAtTime(0.028 * duckScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0007, now + 0.17);
      osc.connect(gain);
      gain.connect(outBus);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Channel 2: Bass voice
    const bassFreq = track.bass[idx % track.bass.length];
    if (bassFreq > 0) {
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      bOsc.type = track.bassWave;
      bOsc.frequency.setValueAtTime(bassFreq, now);
      bGain.gain.setValueAtTime(0.03 * duckScale, now);
      bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);
      bOsc.connect(bGain);
      bGain.connect(outBus);
      bOsc.start(now);
      bOsc.stop(now + 0.2);
    }

    // Channel 3: Lightweight synth kick / hi-hat pulse
    const percCode = track.perc[idx % track.perc.length];
    if (percCode === 1) {
      const pOsc = ctx.createOscillator();
      const pGain = ctx.createGain();
      pOsc.type = 'sine';
      pOsc.frequency.setValueAtTime(115, now);
      pOsc.frequency.exponentialRampToValueAtTime(42, now + 0.07);
      pGain.gain.setValueAtTime(0.026 * duckScale, now);
      pGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
      pOsc.connect(pGain);
      pGain.connect(outBus);
      pOsc.start(now);
      pOsc.stop(now + 0.085);
    } else if (percCode === 2) {
      const hOsc = ctx.createOscillator();
      const hGain = ctx.createGain();
      hOsc.type = 'triangle';
      hOsc.frequency.setValueAtTime(980, now);
      hOsc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
      hGain.gain.setValueAtTime(0.011 * duckScale, now);
      hGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.035);
      hOsc.connect(hGain);
      hGain.connect(outBus);
      hOsc.start(now);
      hOsc.stop(now + 0.04);
    }

    // Channel 4: Warm harmonic 5th pad accent on downbeats
    if (idx % 4 === 0 && bassFreq > 0) {
      const padOsc = ctx.createOscillator();
      const padGain = ctx.createGain();
      padOsc.type = 'sine';
      padOsc.frequency.setValueAtTime(bassFreq * 1.5, now);
      padGain.gain.setValueAtTime(0.012 * duckScale, now);
      padGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.28);
      padOsc.connect(padGain);
      padGain.connect(outBus);
      padOsc.start(now);
      padOsc.stop(now + 0.3);
    }

    this.bgmStep = (this.bgmStep + 1) % track.lead.length;
  }

  stopTracker(): void {
    this.stopUploadedBgm();
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  playCustomSfx(spec: GeneratedSfxSpec): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = spec.wave;
    osc.frequency.setValueAtTime(Math.max(40, spec.freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(35, spec.freqEnd), now + spec.durationSec);
    gain.gain.setValueAtTime(Math.min(0.25, spec.volume), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + spec.durationSec);
    const outBus = this.sfxBus ?? this.masterBus ?? ctx.destination;
    osc.connect(gain);
    gain.connect(outBus);
    osc.start(now);
    osc.stop(now + spec.durationSec + 0.02);
  }

  playSfx(kind: SfxKind, panOffsetX = 0): void {
    if (this.muted) return;
    if (kind === 'ui_hover') {
      const t = performance.now();
      if (t - this.lastUiClickAt < 70) return;
      this.lastUiClickAt = t;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const customBuf = this.uploadedSfxBuffers.get(kind);
    if (customBuf) {
      const src = ctx.createBufferSource();
      src.buffer = customBuf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.55, ctx.currentTime);
      src.connect(g);
      g.connect(this.sfxBus ?? this.masterBus ?? ctx.destination);
      src.start(ctx.currentTime);
      return;
    }

    const customSpec = this.customSfxSpecs.get(kind);
    if (customSpec) {
      this.playCustomSfx(customSpec);
      return;
    }

    const now = ctx.currentTime;
    const isUi = kind.startsWith('ui_') || kind === 'settings_save';
    if (!isUi && kind !== 'footstep') {
      this.duckUntil = now + 0.24;
    }

    const jitter = isUi ? 1 : 0.92 + Math.random() * 0.16; // +/- 8%
    const distanceAtten = isUi ? 1 : Math.max(0.35, 1 - Math.min(1, Math.abs(panOffsetX) / 480) * 0.55);
    const panVal = isUi ? 0 : Math.max(-0.85, Math.min(0.85, panOffsetX / 360));
    const outBus = this.sfxBus ?? this.masterBus ?? ctx.destination;

    const tone = (freq: number, endFreq: number, dur: number, type: OscillatorType, vol = 0.12, delay = 0) => {
      const t0 = now + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * jitter, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(38, endFreq * jitter), t0 + dur);
      gain.gain.setValueAtTime(vol * distanceAtten, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);

      if (Math.abs(panVal) > 0.04 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panVal, t0);
        gain.connect(panner);
        panner.connect(outBus);
      } else {
        gain.connect(outBus);
      }
      osc.start(t0);
      osc.stop(t0 + dur + 0.015);
    };

    switch (kind) {
      case 'footstep':
        tone(145, 82, 0.045, 'triangle', 0.045);
        break;
      case 'land':
        tone(135, 58, 0.08, 'sine', 0.085);
        break;
      case 'jump':
        tone(310, 560, 0.11, 'triangle', 0.11);
        break;
      case 'dash':
        tone(540, 210, 0.12, 'triangle', 0.1);
        break;
      case 'attack':
        tone(420, 190, 0.09, 'square', 0.08);
        break;
      case 'hit':
        tone(190, 85, 0.11, 'sawtooth', 0.13);
        break;
      case 'parry':
        tone(760, 1180, 0.16, 'triangle', 0.15);
        break;
      case 'potion':
        tone(440, 880, 0.16, 'sine', 0.12);
        tone(660, 1180, 0.14, 'triangle', 0.09, 0.06);
        break;
      case 'coin':
        tone(680, 1020, 0.1, 'sine', 0.11);
        break;
      case 'shard':
        tone(520, 1040, 0.22, 'triangle', 0.14);
        break;
      case 'switch':
        tone(380, 620, 0.14, 'square', 0.1);
        break;
      case 'gate':
        tone(280, 740, 0.28, 'triangle', 0.15);
        break;
      case 'burst':
        tone(220, 880, 0.26, 'sawtooth', 0.14);
        break;
      case 'hurt':
        tone(170, 75, 0.18, 'sawtooth', 0.14);
        break;
      case 'boss_phase':
        tone(130, 260, 0.28, 'sawtooth', 0.15);
        tone(196, 392, 0.24, 'square', 0.09, 0.08);
        break;
      case 'level_clear':
        tone(392, 523.25, 0.14, 'triangle', 0.13, 0);
        tone(523.25, 659.25, 0.16, 'triangle', 0.13, 0.11);
        tone(659.25, 783.99, 0.22, 'triangle', 0.14, 0.22);
        break;
      case 'victory':
        tone(523.25, 587.33, 0.14, 'triangle', 0.14, 0);
        tone(659.25, 783.99, 0.15, 'triangle', 0.14, 0.12);
        tone(783.99, 1046.5, 0.3, 'triangle', 0.16, 0.24);
        break;
      case 'gameover':
        tone(293.66, 220, 0.18, 'sawtooth', 0.13, 0);
        tone(220, 146.83, 0.22, 'sawtooth', 0.13, 0.16);
        tone(146.83, 88, 0.34, 'triangle', 0.12, 0.32);
        break;
      case 'ui_click':
        tone(620, 440, 0.045, 'sine', 0.065);
        break;
      case 'ui_hover':
        tone(520, 560, 0.025, 'sine', 0.028);
        break;
      case 'ui_tab':
        tone(480, 680, 0.055, 'triangle', 0.06);
        break;
      case 'ui_toggle':
        tone(420, 620, 0.05, 'sine', 0.06);
        break;
      case 'ui_dialog':
        tone(540, 760, 0.07, 'sine', 0.055);
        break;
      case 'settings_save':
        tone(523.25, 783.99, 0.09, 'triangle', 0.08);
        tone(783.99, 1046.5, 0.11, 'sine', 0.07, 0.06);
        break;
      case 'ui_error':
        tone(210, 140, 0.12, 'square', 0.08);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
