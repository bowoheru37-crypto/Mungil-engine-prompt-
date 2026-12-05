import { getStyleSpec } from './artStyles';
import { encodeMgb3Contract, type GameProjectContractSpec } from './unifiedContract';

function escapeHtmlSafe(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') return btoa(bin);
  return Buffer.from(bytes).toString('base64');
}

/**
 * Generates a self-contained single-file HTML5 playable cartridge embedding the MGB3 binary packet.
 * Zero external CDNs, zero inline secrets, safe HTML escaping.
 */
export function buildStandaloneHtmlCartridge(spec: GameProjectContractSpec): {
  filename: string;
  html: string;
  mgb3SizeBytes: number;
} {
  const mgb3 = encodeMgb3Contract(spec);
  const mgb3B64 = bytesToBase64(mgb3);
  const style = getStyleSpec(spec.styleId);
  const safeTitle = escapeHtmlSafe(spec.title);
  const slug = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'mungil_game';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>${safeTitle} — Mungil V7 Cartridge</title>
  <style>
    html,body{margin:0;height:100%;background:${style.palette[0]};color:#f8fafc;font-family:system-ui,sans-serif;overflow:hidden}
    #hud{position:fixed;top:12px;left:12px;background:rgba(2,6,23,.82);padding:8px 12px;border-radius:10px;font-size:13px;font-weight:700}
    canvas{display:block;width:100vw;height:100vh}
  </style>
</head>
<body>
  <div id="hud">${safeTitle} · <span id="score">0</span> pts · WASD/Arrows + Space</div>
  <canvas id="c"></canvas>
  <script>
    const MGB3_B64 = ${JSON.stringify(mgb3B64)};
    const c = document.getElementById('c');
    const ctx = c.getContext('2d');
    const scoreEl = document.getElementById('score');
    let px = 120, py = 0, vx = 0, vy = 0, score = 0;
    const keys = {};
    const coins = Array.from({length:8}, (_,i)=>({x:180+i*140, y: (i%2)*60+40, got:false}));
    window.addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
    window.addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
    function loop() {
      if (c.width !== window.innerWidth || c.height !== window.innerHeight) { c.width = window.innerWidth; c.height = window.innerHeight; }
      const ground = c.height * 0.72;
      if (py === 0) py = ground;
      const mx = (keys['d']||keys['arrowright']?1:0) - (keys['a']||keys['arrowleft']?1:0);
      vx = mx * 5.2;
      if ((keys[' ']||keys['w']||keys['arrowup']) && py >= ground - 1) vy = -11;
      vy += 0.55; px = Math.max(20, Math.min(c.width - 20, px + vx)); py = Math.min(ground, py + vy);
      if (py >= ground) vy = 0;
      ctx.fillStyle = ${JSON.stringify(style.palette[0])}; ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle = ${JSON.stringify(style.palette[1])}; ctx.fillRect(0,ground,c.width,c.height-ground);
      for (const co of coins) {
        if (co.got) continue;
        const cy = ground - co.y;
        if (Math.hypot(px - co.x, (py - 16) - cy) < 26) { co.got = true; score += 25; scoreEl.textContent = String(score); }
        ctx.fillStyle = ${JSON.stringify(style.palette[6])}; ctx.beginPath(); ctx.arc(co.x, cy, 9, 0, Math.PI*2); ctx.fill();
      }
      ctx.fillStyle = ${JSON.stringify(style.palette[2])}; ctx.fillRect(px-12, py-32, 24, 32);
      requestAnimationFrame(loop);
    }
    loop();
  </script>
</body>
</html>`;

  return {
    filename: `${slug}_cartridge.html`,
    html,
    mgb3SizeBytes: mgb3.byteLength,
  };
}
