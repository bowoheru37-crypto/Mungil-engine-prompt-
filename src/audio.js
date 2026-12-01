// Procedural audio: no assets, no network, a few oscillators. Everything is
// synthesised on first user gesture so mobile browsers allow playback.

export class Synth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.timer = null;
    this.step = 0;
  }

  ensure() {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.24;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  tone({ freq, dur = 0.12, type = "sine", gain = 0.5, slide = 0, delay = 0 }) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise({ dur = 0.14, gain = 0.4, cutoff = 900 }) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const frames = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start();
  }

  shoot() {
    this.tone({ freq: 720, dur: 0.07, type: "square", gain: 0.09, slide: -320 });
  }

  pop() {
    this.tone({ freq: 420, dur: 0.09, type: "triangle", gain: 0.14, slide: 260 });
  }

  hit() {
    this.noise({ dur: 0.18, gain: 0.34, cutoff: 620 });
    this.tone({ freq: 150, dur: 0.16, type: "sawtooth", gain: 0.16, slide: -70 });
  }

  dash() {
    this.tone({ freq: 240, dur: 0.16, type: "sine", gain: 0.16, slide: 520 });
  }

  pickup() {
    this.tone({ freq: 880, dur: 0.08, type: "sine", gain: 0.13, slide: 340 });
  }

  wave() {
    this.tone({ freq: 320, dur: 0.16, type: "triangle", gain: 0.12 });
    this.tone({ freq: 480, dur: 0.2, type: "triangle", gain: 0.1, delay: 0.12 });
  }

  win() {
    [0, 0.11, 0.22, 0.36].forEach((delay, index) => {
      this.tone({ freq: [392, 523, 659, 784][index], dur: 0.32, type: "triangle", gain: 0.14, delay });
    });
  }

  lose() {
    [0, 0.14, 0.3].forEach((delay, index) => {
      this.tone({ freq: [330, 247, 165][index], dur: 0.4, type: "sine", gain: 0.16, delay });
    });
  }

  startMusic(blueprint) {
    this.ensure();
    if (!this.ctx || this.timer) return;
    const bpm = blueprint?.audio?.bpm || 100;
    const root = blueprint?.audio?.root || 196;
    const beat = (60 / bpm) * 1000 * 0.5;
    const scale = [1, 1.2, 1.335, 1.5, 1.78, 2];
    this.timer = setInterval(() => {
      if (this.muted) return;
      const note = scale[this.step % scale.length] * (this.step % 8 < 4 ? root : root * 1.5);
      this.tone({ freq: note, dur: 0.34, type: "sine", gain: 0.05 });
      if (this.step % 4 === 0) this.tone({ freq: root / 2, dur: 0.5, type: "triangle", gain: 0.06 });
      this.step += 1;
    }, beat);
  }

  stopMusic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.24;
  }

  destroy() {
    this.stopMusic();
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}