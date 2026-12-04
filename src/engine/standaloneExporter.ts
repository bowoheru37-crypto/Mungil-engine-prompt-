import { getStyleSpec } from './artStyles';
import type { GameProjectSpec } from './unifiedContract';

function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes JSON payload for safe inline <script> injection, preventing `</script>` or HTML comment breakouts.
 */
function safeInlineJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Builds a self-contained single-file HTML5 playable micro-game bundle from a Unified GameProjectSpec.
 * Works offline without network fetches or third-party scripts.
 */
export function buildStandaloneGameHtml(spec: GameProjectSpec): {
  filename: string;
  html: string;
  byteSize: number;
} {
  const style = getStyleSpec(spec.styleId);
  const safeTitle = escapeHtmlAttr(spec.title);
  const safePrompt = escapeHtmlAttr(spec.prompt.slice(0, 200));

  const runtimeData = {
    title: spec.title,
    seed: spec.seed,
    biome: spec.biome,
    dimension: spec.dimension,
    palette: style.palette,
    entities: spec.entities.slice(0, 64),
    npcs: spec.npcs.slice(0, 12),
  };

  const slug =
    spec.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'mungil_game';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';" />
<title>${safeTitle} — Mungil Standalone Build</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0b1221;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;height:100vh;display:flex;flex-direction:column;overflow:hidden}
  header{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:#0f172a;border-bottom:1px solid #1e293b;font-size:12px}
  main{flex:1;position:relative;display:flex;align-items:center;justify-content:center}
  canvas{width:100%;height:100%;display:block}
  .hud{position:absolute;top:10px;left:10px;background:rgba(15,23,42,.86);border:1px solid #334155;border-radius:10px;padding:8px 12px;font-size:12px}
  .hint{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,.86);border:1px solid #334155;border-radius:10px;padding:6px 12px;font-size:11px;color:#cbd5e1}
</style>
</head>
<body>
<header>
  <strong>${safeTitle}</strong>
  <span>${escapeHtmlAttr(spec.dimension.toUpperCase())} · ${escapeHtmlAttr(spec.biome)} · Seed #${spec.seed}</span>
</header>
<main>
  <canvas id="stage"></canvas>
  <div class="hud" id="hud">Score: 0 · Pos: (0, 0)</div>
  <div class="hint">${safePrompt} | Move: WASD / Arrows · Gather: F</div>
</main>
<script>
const GAME_DATA = ${safeInlineJson(runtimeData)};
(function(){
  const canvas = document.getElementById('stage');
  const hud = document.getElementById('hud');
  const ctx = canvas.getContext('2d');
  const player = { x: 0, z: 0, score: 0 };
  const keys = Object.create(null);
  const props = GAME_DATA.entities.filter(e => e.kind !== 'player').map(e => ({
    x: e.position[0] || 0, z: e.position[2] || 0, kind: e.kind, active: true
  }));
  const npcs = GAME_DATA.npcs.map(n => ({ x: n.position[0] || 2, z: n.position[2] || -4, name: n.name }));
  function resize(){ canvas.width = canvas.clientWidth || 640; canvas.height = canvas.clientHeight || 360; }
  window.addEventListener('resize', resize);
  resize();
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === 'f') {
      for (const p of props) {
        if (p.active && Math.hypot(p.x - player.x, p.z - player.z) < 4) {
          p.active = false;
          player.score += 50;
          break;
        }
      }
    }
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  let last = performance.now();
  function loop(now){
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const mx = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
    const mz = (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0);
    player.x += mx * 8 * dt;
    player.z += mz * 8 * dt;
    const pal = GAME_DATA.palette;
    ctx.fillStyle = pal[1] || '#1e293b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width * 0.5, cy = canvas.height * 0.5, sc = 22;
    for (const p of props) {
      if (!p.active) continue;
      const sx = cx + (p.x - player.x) * sc, sy = cy + (p.z - player.z) * sc;
      ctx.fillStyle = p.kind === 'crystal' ? (pal[6] || '#38bdf8') : (pal[3] || '#22c55e');
      ctx.fillRect(sx - 8, sy - 8, 16, 16);
    }
    for (const n of npcs) {
      const sx = cx + (n.x - player.x) * sc, sy = cy + (n.z - player.z) * sc;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(sx, sy, 9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = pal[2] || '#38bdf8';
    ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
    hud.textContent = 'Score: ' + player.score + ' · Pos: (' + Math.round(player.x) + ', ' + Math.round(player.z) + ') · NPCs: ' + npcs.length;
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
</script>
</body>
</html>`;

  return {
    filename: `${slug}_standalone.html`,
    html,
    byteSize: new TextEncoder().encode(html).length,
  };
}
