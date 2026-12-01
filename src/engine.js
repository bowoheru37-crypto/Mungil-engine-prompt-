import { mulberry32, dimensionTilt } from "./blueprint.js";
import { draw } from "./render.js";

const FIXED = 1 / 60;
const EDGE = 54;

const ENEMY_STATS = {
  chaser: { hp: 1, r: 15, speed: 80, score: 10 },
  sprinter: { hp: 1, r: 11, speed: 138, score: 14 },
  brute: { hp: 3, r: 26, speed: 56, score: 26 },
};

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export class MungilEngine {
  constructor({ canvas, blueprint, audio, onState, onEvent }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.bp = blueprint;
    this.audio = audio;
    this.onState = onState || (() => {});
    this.onEvent = onEvent || (() => {});
    this.tilt = dimensionTilt(blueprint.dimension);
    this.input = { x: 0, y: 0, dash: false };
    this.running = false;
    this.fps = 60;
    this.dpr = 1;
    this.viewW = 320;
    this.viewH = 480;
    this.reset();
    this.resize();
  }

  reset() {
    const bp = this.bp;
    this.world = clamp(Math.round(bp.world ?? 1500), 1100, 1900);
    this.rng = mulberry32(bp.seed || 1);
    this.player = {
      x: this.world / 2,
      y: this.world / 2,
      vx: 0,
      vy: 0,
      hp: bp.playerHp,
      maxHp: bp.playerHp,
      dashCd: 0,
      dashT: 0,
      invuln: 0.6,
      fireCd: 0.4,
    };
    this.cam = { x: this.world / 2, y: this.world / 2 };
    this.enemies = [];
    this.bullets = [];
    this.orbs = [];
    this.particles = [];
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.shards = 0;
    this.time = 0;
    this.timeLeft = bp.timeLimit;
    this.intermission = 0;
    this.shake = 0;
    this.phase = "ready";
    this.acc = 0;
    this.last = 0;
    this.lastEmit = 0;
    if (bp.genre === "harvest") this.populateHarvest();
    else this.spawnWave();
  }

  populateHarvest() {
    const p = this.player;
    // Constraints, not raw noise: nothing spawns on top of the player.
    const spot = (minDist) => {
      for (let tries = 0; tries < 24; tries += 1) {
        const x = EDGE + this.rng() * (this.world - EDGE * 2);
        const y = EDGE + this.rng() * (this.world - EDGE * 2);
        if (Math.hypot(x - p.x, y - p.y) >= minDist) return { x, y };
      }
      return { x: EDGE + this.rng() * (this.world - EDGE * 2), y: EDGE + this.rng() * (this.world - EDGE * 2) };
    };

    for (let i = 0; i < this.bp.shardTarget; i += 1) {
      const at = spot(120);
      this.orbs.push({ kind: "shard", x: at.x, y: at.y, vx: 0, vy: 0, life: 999, phase: this.rng() * 6.28 });
    }

    const hazards = Math.max(2, Math.round(this.bp.hazardCount ?? 3 + this.bp.difficulty));
    for (let i = 0; i < hazards; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = 86 + this.rng() * 62 + this.bp.difficulty * 8;
      const at = spot(300);
      this.enemies.push({
        type: "hazard",
        x: at.x,
        y: at.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        hp: 99,
        maxHp: 99,
        r: 22,
        speed,
        phase: this.rng() * 6.28,
        flash: 0,
      });
    }
  }

  spawnWave() {
    // Threat density from the blueprint actually sizes the wave now.
    const rate = this.bp.enemyRate ?? 1;
    const count = Math.min(30, Math.max(2, Math.round((3 + this.wave * 2) * rate)));
    const mix = this.bp.enemyMix || { chaser: 0.55, sprinter: 0.28, brute: 0.17 };
    for (let i = 0; i < count; i += 1) {
      const roll = this.rng();
      let type = "chaser";
      if (this.wave >= 2 && roll < mix.sprinter) type = "sprinter";
      else if (this.wave >= 3 && roll < mix.sprinter + mix.brute) type = "brute";
      this.spawnEnemy(type);
    }
  }

  spawnEnemy(type) {
    const stats = ENEMY_STATS[type];
    const angle = this.rng() * Math.PI * 2;
    const dist = 500 + this.rng() * 240;
    const waveBoost = 1 + (this.wave - 1) * 0.06;
    this.enemies.push({
      type,
      x: clamp(this.player.x + Math.cos(angle) * dist, EDGE, this.world - EDGE),
      y: clamp(this.player.y + Math.sin(angle) * dist, EDGE, this.world - EDGE),
      vx: 0,
      vy: 0,
      hp: Math.round(stats.hp * (1 + (this.wave - 1) * 0.18)),
      maxHp: Math.round(stats.hp * (1 + (this.wave - 1) * 0.18)),
      r: stats.r,
      speed: stats.speed * waveBoost * (0.9 + this.bp.difficulty * 0.04),
      score: stats.score,
      phase: this.rng() * 6.28,
      flash: 0,
    });
  }

  setInput(next) {
    if (!next) return;
    // A dash press must not wipe the stick direction, so axes update only when sent.
    if (typeof next.x === "number") this.input.x = clamp(next.x, -1, 1);
    if (typeof next.y === "number") this.input.y = clamp(next.y, -1, 1);
    if (next.dash) this.input.dash = true;
  }

  burst(x, y, color, count = 8, power = 150) {
    if (this.particles.length > 170) return;
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * Math.PI * 2;
      const speed = power * (0.35 + this.rng() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.42 + this.rng() * 0.34,
        max: 0.76,
        color,
        size: 1.6 + this.rng() * 2.4,
      });
    }
  }

  start() {
    if (this.running) return;
    this.phase = "running";
    this.running = true;
    this.last = 0;
    this.raf = requestAnimationFrame(this.loop);
    this.emitState(0, true);
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    this.last = 0;
  }

  destroy() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.viewW = Math.max(200, Math.round(rect.width));
    this.viewH = Math.max(200, Math.round(rect.height));
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.zoom = clamp(Math.min(this.viewW, this.viewH) / 760, 0.4, 1.05);
    this._vig = null;
  }

  loop = (now) => {
    if (!this.running) return;
    if (!this.last) this.last = now;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.2) dt = 0.2;
    if (!this.paused) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED && steps < 5) {
        this.step(FIXED);
        this.acc -= FIXED;
        steps += 1;
      }
      if (steps === 5) this.acc = 0;
      this.fps = this.fps * 0.92 + (1 / Math.max(dt, 0.001)) * 0.08;
    }
    draw(this.ctx, this);
    this.emitState(now);
    this.raf = requestAnimationFrame(this.loop);
  };

  emitState(now, force = false) {
    if (!force && now - this.lastEmit < 120) return;
    this.lastEmit = now;
    this.onState({
      phase: this.phase,
      score: Math.round(this.score),
      wave: this.wave,
      waves: this.bp.waves,
      hp: Math.max(0, this.player.hp),
      maxHp: this.player.maxHp,
      shards: this.shards,
      shardTarget: this.bp.shardTarget,
      timeLeft: Math.max(0, Math.ceil(this.timeLeft)),
      kills: this.kills,
      fps: Math.round(this.fps),
      dashReady: this.player.dashCd <= 0,
    });
  }

  step(dt) {
    if (this.phase !== "running") return;
    const bp = this.bp;
    const p = this.player;
    this.time += dt;
    if (bp.genre === "harvest") this.timeLeft -= dt;
    if (this.timeLeft <= 0 && bp.genre === "harvest") return this.end(false);

    p.dashCd = Math.max(0, p.dashCd - dt);
    p.dashT = Math.max(0, p.dashT - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);
    this.shake = Math.max(0, this.shake - dt * 34);
    if (this.intermission > 0) this.intermission = Math.max(0, this.intermission - dt);

    const mag = Math.min(1, Math.hypot(this.input.x, this.input.y));
    const nx = mag > 0.02 ? this.input.x / Math.hypot(this.input.x, this.input.y) : 0;
    const ny = mag > 0.02 ? this.input.y / Math.hypot(this.input.x, this.input.y) : 0;
    let speed = 292 * bp.playerSpeed;
    if (p.dashT > 0) speed *= 2.9;
    const accel = Math.min(1, dt * (p.dashT > 0 ? 26 : 13));
    p.vx += (nx * speed * mag - p.vx) * accel;
    p.vy += (ny * speed * mag - p.vy) * accel;
    p.x = clamp(p.x + p.vx * dt, EDGE, this.world - EDGE);
    p.y = clamp(p.y + p.vy * dt, EDGE, this.world - EDGE);

    if (this.input.dash) {
      this.input.dash = false;
      if (p.dashCd <= 0) {
        p.dashT = 0.18;
        p.dashCd = bp.dashCooldown ?? 1.5;
        p.invuln = Math.max(p.invuln, 0.24);
        this.audio?.dash();
        this.burst(p.x, p.y, bp.palette.accent, 7, 120);
      }
    }

    if (bp.mechanics.shoot && p.fireCd <= 0) {
      const target = this.nearestEnemy(bp.fireRange ?? 560);
      if (target) {
        const angle = Math.atan2(target.y - p.y, target.x - p.x);
        this.bullets.push({ x: p.x, y: p.y, vx: Math.cos(angle) * 720, vy: Math.sin(angle) * 720, life: 1.3 });
        p.fireCd = bp.fireInterval;
        this.audio?.shoot();
      }
    }

    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateOrbs(dt);
    this.updateParticles(dt);
    this.checkWave();

    this.cam.x += (p.x - this.cam.x) * Math.min(1, dt * 7);
    this.cam.y += (p.y - this.cam.y) * Math.min(1, dt * 7);
  }

  nearestEnemy(range) {
    let best = null;
    let bestDist = range * range;
    for (let i = 0; i < this.enemies.length; i += 1) {
      const e = this.enemies[i];
      if (e.type === "hazard") continue;
      const dx = e.x - this.player.x;
      const dy = e.y - this.player.y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  updateEnemies(dt) {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i -= 1) {
      const e = this.enemies[i];
      e.flash = Math.max(0, e.flash - dt * 6);
      e.phase += dt * 2.4;

      if (e.type === "hazard") {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.x < EDGE || e.x > this.world - EDGE) {
          e.vx *= -1;
          e.x = clamp(e.x, EDGE, this.world - EDGE);
        }
        if (e.y < EDGE || e.y > this.world - EDGE) {
          e.vy *= -1;
          e.y = clamp(e.y, EDGE, this.world - EDGE);
        }
      } else {
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy) || 1;
        const wobble = Math.sin(e.phase) * (e.type === "sprinter" ? 0.5 : 0.24);
        const tx = (dx / dist) * e.speed + -dy * wobble;
        const ty = (dy / dist) * e.speed + dx * wobble;
        e.vx += (tx - e.vx) * Math.min(1, dt * 4.2);
        e.vy += (ty - e.vy) * Math.min(1, dt * 4.2);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      }

      const dx = e.x - p.x;
      const dy = e.y - p.y;
      if (Math.abs(dx) < e.r + 15 && Math.abs(dy) < e.r + 15 && Math.hypot(dx, dy) < e.r + 15) {
        this.hurt(e);
      }
    }

    // light separation so packs stay readable
    for (let i = 0; i < this.enemies.length; i += 1) {
      for (let j = i + 1; j < this.enemies.length; j += 1) {
        const a = this.enemies[i];
        const b = this.enemies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const push = ((min - d) / d) * 0.5;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }
  }

  hurt(enemy) {
    const p = this.player;
    if (p.invuln > 0) return;
    p.hp -= 1;
    p.invuln = 1.1;
    this.shake = 7;
    this.audio?.hit();
    this.burst(p.x, p.y, this.bp.palette.hazard, 10, 190);
    if (enemy && enemy.type === "sprinter") {
      const index = this.enemies.indexOf(enemy);
      if (index >= 0) this.enemies.splice(index, 1);
    } else if (enemy && enemy.type === "hazard") {
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const d = Math.hypot(dx, dy) || 1;
      enemy.vx = (dx / d) * enemy.speed;
      enemy.vy = (dy / d) * enemy.speed;
    }
    if (p.hp <= 0) this.end(false);
  }

  updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i -= 1) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }
      for (let j = this.enemies.length - 1; j >= 0; j -= 1) {
        const e = this.enemies[j];
        if (e.type === "hazard") continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        if (dx * dx + dy * dy < (e.r + 5) * (e.r + 5)) {
          e.hp -= 1;
          e.flash = 1;
          this.bullets.splice(i, 1);
          this.burst(b.x, b.y, this.bp.palette.accent, 4, 90);
          if (e.hp <= 0) this.killEnemy(j);
          break;
        }
      }
    }
  }

  killEnemy(index) {
    const e = this.enemies[index];
    this.enemies.splice(index, 1);
    this.kills += 1;
    this.score += e.score * (1 + this.wave * 0.1);
    this.burst(e.x, e.y, this.bp.palette.enemy, e.type === "brute" ? 14 : 8, e.type === "brute" ? 220 : 150);
    this.audio?.pop();
    if (this.rng() < 0.14) {
      this.orbs.push({
        kind: this.player.hp < this.player.maxHp && this.rng() < 0.45 ? "heal" : "score",
        x: e.x,
        y: e.y,
        vx: 0,
        vy: 0,
        life: 14,
        phase: 0,
      });
    }
  }

  updateOrbs(dt) {
    const p = this.player;
    for (let i = this.orbs.length - 1; i >= 0; i -= 1) {
      const o = this.orbs[i];
      o.life -= dt;
      o.phase += dt * 3;
      if (o.life <= 0) {
        this.orbs.splice(i, 1);
        continue;
      }
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 30) {
        const pull = Math.min(200, 60 + (30 - d) * 9) * dt;
        o.x += (dx / d) * pull;
        o.y += (dy / d) * pull;
      }
      if (d < 24) {
        if (o.kind === "heal") {
          p.hp = Math.min(p.maxHp, p.hp + 1);
          this.burst(o.x, o.y, this.bp.palette.player, 6, 90);
        } else if (o.kind === "shard") {
          this.shards += 1;
          this.score += 20;
          this.burst(o.x, o.y, this.bp.palette.accent, 7, 130);
        } else {
          this.score += 5;
          this.burst(o.x, o.y, this.bp.palette.accent, 4, 70);
        }
        this.audio?.pickup();
        this.orbs.splice(i, 1);
      }
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const q = this.particles[i];
      q.life -= dt;
      if (q.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= 1 - dt * 2.4;
      q.vy *= 1 - dt * 2.4;
    }
  }

  checkWave() {
    if (this.bp.genre === "harvest") {
      if (this.shards >= this.bp.shardTarget) this.end(true);
      return;
    }
    if (this.enemies.length > 0 || this.intermission > 0) return;
    if (this.wave >= this.bp.waves) {
      this.end(true);
      return;
    }
    this.wave += 1;
    this.intermission = 1.3;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
    this.spawnWave();
    this.onEvent({ type: "wave", wave: this.wave });
    this.audio?.wave();
  }

  end(won) {
    if (this.phase === "won" || this.phase === "lost") return;
    this.phase = won ? "won" : "lost";
    if (won && this.bp.genre === "harvest") this.score += Math.round(this.timeLeft * 6);
    if (won) this.score += this.player.hp * 25;
    this.audio?.[won ? "win" : "lose"]();
    this.emitState(0, true);
    this.onEvent({ type: won ? "won" : "lost", score: Math.round(this.score) });
  }
}