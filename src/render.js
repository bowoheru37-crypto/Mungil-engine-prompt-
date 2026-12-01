const glowCache = new Map();

function glowSprite(color, radius) {
  const key = `${color}:${radius}`;
  const cached = glowCache.get(key);
  if (cached) return cached;
  const size = radius * 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.42, `${color}70`);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  glowCache.set(key, canvas);
  return canvas;
}

function softGlow(ctx, color, x, y, radius) {
  const rounded = Math.max(8, Math.min(64, Math.round(radius)));
  const sprite = glowSprite(color, rounded);
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
}

export function draw(ctx, engine) {
  const bp = engine.bp;
  const palette = bp.palette;
  const w = engine.viewW;
  const h = engine.viewH;
  const zoom = engine.zoom;
  const tilt = engine.tilt;
  const cam = engine.cam;
  const shakeX = engine.shake ? Math.sin(engine.time * 91) * engine.shake : 0;
  const shakeY = engine.shake ? Math.cos(engine.time * 77) * engine.shake : 0;

  ctx.setTransform(engine.dpr, 0, 0, engine.dpr, 0, 0);

  const sx = (x) => (x - cam.x) * zoom + w / 2 + shakeX;
  const sy = (y) => (y - cam.y) * zoom * tilt + h / 2 + shakeY;

  // L0 backdrop
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  if (tilt < 1) {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
    sky.addColorStop(0, `${palette.grid}55`);
    sky.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.6);
  }

  // L3 field grid
  const step = 100;
  const halfW = w / 2 / zoom;
  const halfH = h / 2 / (zoom * tilt);
  const left = cam.x - halfW - step;
  const right = cam.x + halfW + step;
  const top = cam.y - halfH - step;
  const bottom = cam.y + halfH + step;

  ctx.strokeStyle = palette.grid;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(left / step) * step; x <= right; x += step) {
    ctx.moveTo(sx(x), 0);
    ctx.lineTo(sx(x), h);
  }
  for (let y = Math.floor(top / step) * step; y <= bottom; y += step) {
    ctx.moveTo(0, sy(y));
    ctx.lineTo(w, sy(y));
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // world bounds
  ctx.strokeStyle = `${palette.accent}44`;
  ctx.lineWidth = 2;
  const world = engine.world || 1500;
  ctx.strokeRect(sx(54), sy(54), (world - 108) * zoom, (world - 108) * zoom * tilt);

  // L4 shadows
  if (tilt < 1) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    for (let i = 0; i < engine.enemies.length; i += 1) {
      const e = engine.enemies[i];
      ctx.beginPath();
      ctx.ellipse(sx(e.x), sy(e.y) + e.r * zoom * 0.5, e.r * zoom, e.r * zoom * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // L1 pickups
  for (let i = 0; i < engine.orbs.length; i += 1) {
    const o = engine.orbs[i];
    const x = sx(o.x);
    const y = sy(o.y);
    const bob = Math.sin(o.phase) * 3;
    const color = o.kind === "heal" ? palette.player : o.kind === "shard" ? palette.accent : palette.accent;
    softGlow(ctx, color, x, y + bob, o.kind === "shard" ? 20 : 14);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (o.kind === "shard") {
      ctx.moveTo(x, y - 6 + bob);
      ctx.lineTo(x + 4.5, y + bob);
      ctx.lineTo(x, y + 6 + bob);
      ctx.lineTo(x - 4.5, y + bob);
    } else {
      ctx.arc(x, y + bob, 4, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.fill();
  }

  // L5 enemies
  const player = engine.player;
  for (let i = 0; i < engine.enemies.length; i += 1) {
    const e = engine.enemies[i];
    const x = sx(e.x);
    const y = sy(e.y);
    const r = e.r * zoom;
    const color = e.type === "hazard" ? palette.hazard : e.flash > 0 ? "#ffffff" : palette.enemy;
    softGlow(ctx, color, x, y, r * 2.2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(player.y - e.y, player.x - e.x) + Math.PI / 2);
    ctx.fillStyle = color;
    ctx.strokeStyle = `${color}dd`;
    ctx.lineWidth = 1.5;
    if (e.type === "brute") {
      ctx.beginPath();
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#00000055";
      ctx.stroke();
    } else if (e.type === "sprinter") {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.8, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.8, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.1);
      ctx.lineTo(r, r * 0.9);
      ctx.lineTo(-r, r * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (e.type === "brute" && e.maxHp > 1) {
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(x - r, y - r - 8, r * 2, 3);
      ctx.fillStyle = palette.hazard;
      ctx.fillRect(x - r, y - r - 8, r * 2 * ratio, 3);
    }
  }

  // L3 bullets
  ctx.fillStyle = palette.accent;
  for (let i = 0; i < engine.bullets.length; i += 1) {
    const b = engine.bullets[i];
    const x = sx(b.x);
    const y = sy(b.y);
    softGlow(ctx, palette.accent, x, y, 12);
    ctx.fillRect(x - 2, y - 2, 4, 4);
  }

  // L4 player
  const px = sx(player.x);
  const py = sy(player.y);
  const flicker = player.invuln > 0 && Math.sin(engine.time * 42) > 0;
  ctx.globalAlpha = flicker ? 0.42 : 1;
  softGlow(ctx, palette.player, px, py, 34);
  ctx.save();
  ctx.translate(px, py);
  const heading = Math.atan2(player.vy, player.vx);
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > 20) ctx.rotate(heading + Math.PI / 2);
  ctx.fillStyle = palette.player;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(10, 9);
  ctx.lineTo(0, 4.5);
  ctx.lineTo(-10, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;

  // L2 particles
  for (let i = 0; i < engine.particles.length; i += 1) {
    const q = engine.particles[i];
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    ctx.fillStyle = q.color;
    const size = q.size * zoom * 1.6;
    ctx.fillRect(sx(q.x) - size / 2, sy(q.y) - size / 2, size, size);
  }
  ctx.globalAlpha = 1;

  // L10 post
  if (!engine._vig) {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.78);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, "rgba(0,0,0,0.62)");
    engine._vig = gradient;
  }
  ctx.fillStyle = engine._vig;
  ctx.fillRect(0, 0, w, h);
}