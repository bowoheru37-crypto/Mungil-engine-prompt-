import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Compass,
  Grid,
  Hammer,
  Layers,
  Pickaxe,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  OpenWorld3DCanvas,
  type OpenWorldHudSnapshot,
} from './OpenWorld3DCanvas';
import {
  SANDBOX_PREFAB_META,
  harvestOrInteractNearest,
  placeSandboxProp,
  removeNearestProp,
  sampleTerrainHeight,
  stepOpenWorldSandbox,
  type OpenWorldSandboxState,
  type SandboxDimension,
  type SandboxPrefabKind,
} from '../engine/openWorldSandbox';
import { getStyleSpec } from '../engine/artStyles';
import type { PromptGenerationTraits } from '../engine/types';
import { soundEngine } from '../engine/audio';

interface ViewportProps {
  sandboxRef: React.MutableRefObject<OpenWorldSandboxState>;
  traits: PromptGenerationTraits;
  dimension: SandboxDimension;
  onChangeDimension: (dim: SandboxDimension) => void;
  paused: boolean;
}

/**
 * Isometric / Top-Down 2D & 2.5D Open World Sandbox Canvas renderer sharing exact simulation state with 3D WebGL.
 */
const OpenWorld2D25DCanvas: React.FC<{
  sandboxRef: React.MutableRefObject<OpenWorldSandboxState>;
  dimension: '2d' | '2.5d';
  mobileInputRef: React.MutableRefObject<{ moveX: number; moveZ: number; jump: boolean; sprint: boolean }>;
  commandQueueRef: React.MutableRefObject<Array<'build' | 'harvest' | 'remove'>>;
  paused: boolean;
  onHudSnapshot: (snap: OpenWorldHudSnapshot) => void;
}> = ({ sandboxRef, dimension, mobileInputRef, commandQueueRef, paused, onHudSnapshot }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dimRef = useRef(dimension);
  dimRef.current = dimension;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onHudRef = useRef(onHudSnapshot);
  onHudRef.current = onHudSnapshot;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      keys.add(k);
      if (pausedRef.current) return;
      if (k === 'e') commandQueueRef.current.push('build');
      else if (k === 'f') commandQueueRef.current.push('harvest');
      else if (k === 'q' || k === 'x') commandQueueRef.current.push('remove');
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const clearKeys = () => keys.clear();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = Math.max(320, parent.clientWidth);
      const h = Math.max(240, parent.clientHeight);
      canvas.width = w;
      canvas.height = h;
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);

    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    const spriteCache = new Map<string, HTMLImageElement>();

    const frame = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cur = sandboxRef.current;
      const mode = dimRef.current;

      if (!pausedRef.current) {
        let processedCmd = false;
        while (commandQueueRef.current.length > 0) {
          processedCmd = true;
          const cmd = commandQueueRef.current.shift()!;
          if (cmd === 'build') {
            const px = cur.player.x + Math.sin(cur.player.yaw) * 2.5;
            const pz = cur.player.z + Math.cos(cur.player.yaw) * 2.5;
            const r = placeSandboxProp(cur, px, pz);
            soundEngine.playSfx(r.ok ? 'switch' : 'ui_error');
          } else if (cmd === 'harvest') {
            const r = harvestOrInteractNearest(cur);
            soundEngine.playSfx(r.harvested ? 'shard' : 'ui_click');
          } else if (cmd === 'remove') {
            const ok = removeNearestProp(cur);
            soundEngine.playSfx(ok ? 'hit' : 'ui_click');
          }
        }
        if (processedCmd) hudTimer = 1;

        const mob = mobileInputRef.current;
        const moveX = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + mob.moveX;
        const moveZ = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0) + mob.moveZ;
        const jumpPressed = keys.has(' ') || mob.jump;
        const sprintHeld = keys.has('shift') || mob.sprint;
        stepOpenWorldSandbox(cur, { moveX, moveZ, jumpPressed, sprintHeld, actionPressed: false }, dt);
      }

      const w = canvas.width;
      const h = canvas.height;
      const styleSpec = getStyleSpec(cur.styleId);
      const [skyHex, groundHex, primaryHex, secondaryHex, skinHex, , accentHex] = styleSpec.palette;

      ctx.fillStyle = groundHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
      ctx.fillRect(0, 0, w, h);
      if (mode === '2.5d') {
        ctx.fillStyle = skyHex;
        ctx.fillRect(0, 0, w, Math.round(h * 0.14));
      }

      const scale = mode === '2.5d' ? 20 : 24;
      const cx = w * 0.5;
      const cy = h * 0.52;

      const project = (wx: number, wy: number, wz: number): [number, number] => {
        const dx = wx - cur.player.x;
        const dz = wz - cur.player.z;
        const dy = wy - cur.player.y;
        if (mode === '2.5d') {
          const sx = cx + (dx - dz) * scale * 0.85;
          const sy = cy + (dx + dz) * scale * 0.44 - dy * scale * 0.85;
          return [sx, sy];
        }
        return [cx + dx * scale, cy + dz * scale - dy * 8];
      };

      // Biome terrain patch grid around player with solid cliff skirts (zero gaps)
      const tileRadius = 15;
      const baseGx = Math.floor(cur.player.x / 2) * 2;
      const baseGz = Math.floor(cur.player.z / 2) * 2;
      for (let gx = baseGx - tileRadius * 2; gx <= baseGx + tileRadius * 2; gx += 2) {
        for (let gz = baseGz - tileRadius * 2; gz <= baseGz + tileRadius * 2; gz += 2) {
          const elev = sampleTerrainHeight(gx, gz, cur.seed, cur.biome);
          const [px, py] = project(gx, elev, gz);
          if (px < -56 || px > w + 56 || py < -56 || py > h + 56) continue;
          const shade = Math.max(-22, Math.min(28, Math.round(elev * 6)));
          if (mode === '2.5d') {
            // Earth skirt under tile for elevated relief depth
            ctx.fillStyle = '#334155';
            ctx.beginPath();
            ctx.moveTo(px - scale * 1.72, py);
            ctx.lineTo(px, py + 18);
            ctx.lineTo(px + scale * 1.72, py);
            ctx.lineTo(px + scale * 1.72, py + 12);
            ctx.lineTo(px, py + 30);
            ctx.lineTo(px - scale * 1.72, py + 12);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = groundHex;
            ctx.beginPath();
            ctx.moveTo(px, py - 18);
            ctx.lineTo(px + scale * 1.72, py);
            ctx.lineTo(px, py + 18);
            ctx.lineTo(px - scale * 1.72, py);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = shade >= 0 ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.12)';
            ctx.fill();
            ctx.strokeStyle = `${accentHex}2a`;
            ctx.stroke();
          } else {
            ctx.fillStyle = groundHex;
            ctx.fillRect(px - scale - 1, py - scale - 1, scale * 2 + 2, scale * 2 + 8);
            if (shade !== 0) {
              ctx.fillStyle = shade > 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.10)';
              ctx.fillRect(px - scale, py - scale, scale * 2, scale * 2);
            }
            if (cur.gridSnap > 0) {
              ctx.strokeStyle = `${accentHex}28`;
              ctx.strokeRect(px - scale, py - scale, scale * 2, scale * 2);
            }
          }
        }
      }

      // Depth-sort visible props + player + companion
      type Renderable = { depth: number; draw: () => void };
      const drawList: Renderable[] = [];

      for (const prop of cur.props) {
        const dist = Math.hypot(prop.x - cur.player.x, prop.z - cur.player.z);
        if (dist > 34) continue;
        const [sx, sy] = project(prop.x, prop.y, prop.z);
        const depth = mode === '2.5d' ? prop.x + prop.z : prop.z;
        drawList.push({
          depth,
          draw: () => {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.beginPath();
            ctx.ellipse(0, 4, 14 * prop.scale, 7 * prop.scale, 0, 0, Math.PI * 2);
            ctx.fill();

            if (prop.kind === 'custom_sprite' && prop.customSpriteUrl) {
              let img = spriteCache.get(prop.customSpriteUrl);
              if (!img) {
                img = new Image();
                img.src = prop.customSpriteUrl;
                spriteCache.set(prop.customSpriteUrl, img);
              }
              if (img.complete && img.naturalWidth > 0) {
                ctx.drawImage(img, -18, -40, 36, 36);
                ctx.restore();
                return;
              }
            }

            if (prop.kind === 'tower') {
              ctx.fillStyle = '#64748b';
              ctx.fillRect(-13 * prop.scale, -52 * prop.scale, 26 * prop.scale, 52 * prop.scale);
              ctx.fillStyle = accentHex;
              ctx.beginPath();
              ctx.arc(0, -58 * prop.scale, 8 * prop.scale, 0, Math.PI * 2);
              ctx.fill();
            } else if (prop.kind === 'tree') {
              ctx.fillStyle = '#784e2e';
              ctx.fillRect(-4 * prop.scale, -20 * prop.scale, 8 * prop.scale, 20 * prop.scale);
              ctx.fillStyle = secondaryHex;
              ctx.beginPath();
              ctx.arc(0, -28 * prop.scale, 15 * prop.scale, 0, Math.PI * 2);
              ctx.fill();
            } else if (prop.kind === 'crystal') {
              ctx.fillStyle = accentHex;
              ctx.beginPath();
              ctx.moveTo(0, -34 * prop.scale);
              ctx.lineTo(10 * prop.scale, -8 * prop.scale);
              ctx.lineTo(0, 0);
              ctx.lineTo(-10 * prop.scale, -8 * prop.scale);
              ctx.closePath();
              ctx.fill();
            } else if (prop.kind === 'lantern') {
              ctx.fillStyle = '#334155';
              ctx.fillRect(-3, -28, 6, 28);
              ctx.fillStyle = '#fbbf24';
              ctx.beginPath();
              ctx.arc(0, -30, 6, 0, Math.PI * 2);
              ctx.fill();
            } else if (prop.kind === 'platform') {
              ctx.fillStyle = '#784e2e';
              ctx.fillRect(-24 * prop.scale, -10 * prop.scale, 48 * prop.scale, 12 * prop.scale);
            } else {
              ctx.fillStyle = prop.colorHex || primaryHex;
              ctx.fillRect(-12 * prop.scale, -20 * prop.scale, 24 * prop.scale, 20 * prop.scale);
            }
            ctx.restore();
          },
        });
      }

      // Player entity
      const [px, py] = project(cur.player.x, cur.player.y, cur.player.z);
      drawList.push({
        depth: mode === '2.5d' ? cur.player.x + cur.player.z : cur.player.z,
        draw: () => {
          ctx.save();
          ctx.translate(px, py);
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.beginPath();
          ctx.ellipse(0, 4, 13, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = primaryHex;
          ctx.fillRect(-9, -28, 18, 24);
          ctx.fillStyle = skinHex;
          ctx.beginPath();
          ctx.arc(0, -35, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = accentHex;
          ctx.fillRect(6, -24, 5, 16);
          ctx.restore();
        },
      });

      // Companion drone
      const [compX, compY] = project(cur.companion.x, cur.companion.y, cur.companion.z);
      drawList.push({
        depth: mode === '2.5d' ? cur.companion.x + cur.companion.z : cur.companion.z,
        draw: () => {
          ctx.save();
          ctx.translate(compX, compY);
          ctx.fillStyle = accentHex;
          ctx.beginPath();
          ctx.arc(0, -18, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, -18, 11, 4, 0.3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        },
      });

      // RUN77 NPCs
      if (Array.isArray(cur.npcs)) {
        for (const npc of cur.npcs) {
          const [nx, ny] = project(npc.x, npc.y, npc.z);
          drawList.push({
            depth: mode === '2.5d' ? npc.x + npc.z : npc.z,
            draw: () => {
              ctx.save();
              ctx.translate(nx, ny);
              ctx.fillStyle = npc.role === 'merchant' ? '#eab308' : npc.role === 'guardian' ? '#10b981' : '#06b6d4';
              ctx.fillRect(-8, -26, 16, 22);
              ctx.fillStyle = '#fde68a';
              ctx.beginPath();
              ctx.arc(0, -32, 7, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.font = 'bold 9px sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(npc.role.toUpperCase(), 0, -44);
              ctx.restore();
            },
          });
        }
      }

      drawList.sort((a, b) => a.depth - b.depth);
      for (const item of drawList) item.draw();

      hudTimer += dt;
      if (hudTimer >= 0.14) {
        hudTimer = 0;
        onHudRef.current({
          x: Math.round(cur.player.x),
          y: Math.round(cur.player.y),
          z: Math.round(cur.player.z),
          biome: cur.biome,
          wood: cur.resources.wood,
          stone: cur.resources.stone,
          crystal: cur.resources.crystal,
          score: cur.resources.score,
          propCount: cur.props.length,
          npcCount: cur.npcs?.length ?? 0,
          timeOfDay: cur.timeOfDay,
          statusMessage: cur.statusMessage,
          rendererLabel: mode === '2.5d' ? '2.5D Isometric Canvas' : '2D Top-Down Canvas',
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid={dimension === '2.5d' ? 'open-world-25d-canvas' : 'open-world-2d-canvas'}
      className="h-full w-full block touch-none select-none"
    />
  );
};

export const OpenWorldViewport: React.FC<ViewportProps> = ({
  sandboxRef,
  traits,
  dimension,
  onChangeDimension,
  paused,
}) => {
  const mobileInputRef = useRef({ moveX: 0, moveZ: 0, jump: false, sprint: false });
  const commandQueueRef = useRef<Array<'build' | 'harvest' | 'remove'>>([]);
  const [selectedPrefab, setSelectedPrefab] = useState<SandboxPrefabKind>(sandboxRef.current.selectedPrefab);
  const [gridSnap, setGridSnap] = useState<number>(sandboxRef.current.gridSnap);
  const [hud, setHud] = useState<OpenWorldHudSnapshot>(() => ({
    x: Math.round(sandboxRef.current.player.x),
    y: Math.round(sandboxRef.current.player.y),
    z: Math.round(sandboxRef.current.player.z),
    biome: sandboxRef.current.biome,
    wood: sandboxRef.current.resources.wood,
    stone: sandboxRef.current.resources.stone,
    crystal: sandboxRef.current.resources.crystal,
    score: sandboxRef.current.resources.score,
    propCount: sandboxRef.current.props.length,
    npcCount: sandboxRef.current.npcs?.length ?? 0,
    timeOfDay: sandboxRef.current.timeOfDay,
    statusMessage: sandboxRef.current.statusMessage,
    rendererLabel: dimension === '3d' ? 'WebGL2 (3D PBR)' : dimension === '2.5d' ? '2.5D Isometric' : '2D Top-Down',
  }));

  const selectPrefab = (kind: SandboxPrefabKind) => {
    sandboxRef.current.selectedPrefab = kind;
    setSelectedPrefab(kind);
    soundEngine.playSfx('ui_tab');
  };

  const cycleGridSnap = () => {
    const next = gridSnap === 0 ? 1 : gridSnap === 1 ? 2 : 0;
    sandboxRef.current.gridSnap = next;
    setGridSnap(next);
    soundEngine.playSfx('ui_toggle');
  };

  const cycleTimeOfDay = () => {
    sandboxRef.current.timeOfDay = (sandboxRef.current.timeOfDay + 4) % 24;
    soundEngine.playSfx('ui_toggle');
  };

  const hasCustomGlb = sandboxRef.current.customAssets.some((a) => a.kind === 'glb');
  const hasCustomSprite = sandboxRef.current.customAssets.some((a) => a.kind === 'sprite');

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      {dimension === '3d' ? (
        <OpenWorld3DCanvas
          sandboxRef={sandboxRef}
          traits={traits}
          mobileInputRef={mobileInputRef}
          commandQueueRef={commandQueueRef}
          paused={paused}
          onHudSnapshot={setHud}
        />
      ) : (
        <OpenWorld2D25DCanvas
          sandboxRef={sandboxRef}
          dimension={dimension}
          mobileInputRef={mobileInputRef}
          commandQueueRef={commandQueueRef}
          paused={paused}
          onHudSnapshot={setHud}
        />
      )}

      {/* Non-blur compact HUD Perimeter Overlay (>=85% unobstructed center playfield) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 top-14 z-10 flex flex-col justify-between p-2.5 sm:p-3">
        {/* Top Perimeter Row */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          {/* Coordinates, Biome & Inventory */}
          <div className="pointer-events-auto flex max-w-full flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-[11px] font-bold text-slate-100 shadow-lg">
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <Compass className="h-3.5 w-3.5" />
                <span className="font-mono-num" data-testid="sandbox-coords">
                  {hud.x}, {hud.z}
                </span>
              </span>
              <span className="uppercase tracking-wider text-amber-300">{hud.biome.replace('_', ' ')}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono-num text-emerald-300">W {hud.wood}</span>
              <span className="font-mono-num text-slate-300">S {hud.stone}</span>
              <span className="font-mono-num text-sky-300">C {hud.crystal}</span>
              <span className="font-mono-num text-amber-200" data-testid="sandbox-prop-count">Props {hud.propCount}</span>
              <span className="font-mono-num text-teal-300" data-testid="sandbox-npc-count">NPC {hud.npcCount}</span>
            </div>
            <div
              data-testid="sandbox-status"
              className="hidden max-w-md truncate rounded-lg border border-slate-800 bg-slate-950/85 px-2.5 py-1 text-[10px] font-medium text-slate-300 sm:block"
            >
              {hud.statusMessage}
            </div>
          </div>

          {/* Dimension Switcher (3D / 2.5D / 2D) + CAD Snap + Sun */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-950/90 p-1 shadow-lg">
            {(['3d', '2.5d', '2d'] as const).map((dim) => (
              <button
                key={dim}
                type="button"
                onClick={() => {
                  sandboxRef.current.dimension = dim;
                  onChangeDimension(dim);
                  soundEngine.playSfx('ui_tab');
                }}
                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold uppercase transition ${
                  dimension === dim
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-200 hover:bg-slate-800'
                }`}
              >
                {dim === '3d' ? <Box className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
                <span>{dim.toUpperCase()}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={cycleGridSnap}
              title="Toggle CAD Grid Snap"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-bold text-slate-200 hover:border-amber-400"
            >
              <Grid className="h-3.5 w-3.5 text-amber-300" />
              <span>{gridSnap === 0 ? 'Free' : `CAD ${gridSnap}m`}</span>
            </button>
            <button
              type="button"
              onClick={cycleTimeOfDay}
              title="Advance Day/Night Lighting"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-[11px] font-bold text-slate-200 hover:border-amber-400"
            >
              <Sun className="h-3.5 w-3.5 text-amber-300" />
              <span className="font-mono-num">{Math.floor(hud.timeOfDay).toString().padStart(2, '0')}:00</span>
            </button>
          </div>
        </div>

        {/* Bottom Build Dock + Touch Action Cluster */}
        <div className="flex flex-wrap items-end justify-between gap-2">
          {/* Mobile / Quick Move D-Pad */}
          <div className="pointer-events-auto grid grid-cols-3 gap-1 rounded-xl border border-slate-700/90 bg-slate-950/90 p-1.5 sm:hidden">
            <div />
            <button
              type="button"
              aria-label="Move Forward"
              onPointerDown={() => (mobileInputRef.current.moveZ = -1)}
              onPointerUp={() => (mobileInputRef.current.moveZ = 0)}
              onPointerLeave={() => (mobileInputRef.current.moveZ = 0)}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-xs font-extrabold text-white active:bg-amber-400 active:text-slate-950"
            >
              W
            </button>
            <div />
            <button
              type="button"
              aria-label="Move Left"
              onPointerDown={() => (mobileInputRef.current.moveX = -1)}
              onPointerUp={() => (mobileInputRef.current.moveX = 0)}
              onPointerLeave={() => (mobileInputRef.current.moveX = 0)}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-xs font-extrabold text-white active:bg-amber-400 active:text-slate-950"
            >
              A
            </button>
            <button
              type="button"
              aria-label="Move Back"
              onPointerDown={() => (mobileInputRef.current.moveZ = 1)}
              onPointerUp={() => (mobileInputRef.current.moveZ = 0)}
              onPointerLeave={() => (mobileInputRef.current.moveZ = 0)}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-xs font-extrabold text-white active:bg-amber-400 active:text-slate-950"
            >
              S
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={() => (mobileInputRef.current.moveX = 1)}
              onPointerUp={() => (mobileInputRef.current.moveX = 0)}
              onPointerLeave={() => (mobileInputRef.current.moveX = 0)}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-800 text-xs font-extrabold text-white active:bg-amber-400 active:text-slate-950"
            >
              D
            </button>
          </div>

          {/* Unified Build Hotbar */}
          <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-slate-700/90 bg-slate-950/90 p-1.5 shadow-lg">
            {SANDBOX_PREFAB_META.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => selectPrefab(item.kind)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                  selectedPrefab === item.kind
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900 text-slate-200 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
            {hasCustomGlb && (
              <button
                type="button"
                onClick={() => selectPrefab('custom_glb')}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold ${
                  selectedPrefab === 'custom_glb'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'border border-cyan-500/50 bg-cyan-950 text-cyan-200'
                }`}
              >
                Custom GLB
              </button>
            )}
            {hasCustomSprite && (
              <button
                type="button"
                onClick={() => selectPrefab('custom_sprite')}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold ${
                  selectedPrefab === 'custom_sprite'
                    ? 'bg-emerald-400 text-slate-950'
                    : 'border border-emerald-500/50 bg-emerald-950 text-emerald-200'
                }`}
              >
                Custom Sprite
              </button>
            )}
          </div>

          {/* Primary Sandbox Actions */}
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-950/90 p-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => commandQueueRef.current.push('build')}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-extrabold text-slate-950 hover:brightness-105"
            >
              <Hammer className="h-3.5 w-3.5" />
              <span>Build [E]</span>
            </button>
            <button
              type="button"
              onClick={() => commandQueueRef.current.push('harvest')}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-950 px-3 text-xs font-bold text-sky-200 hover:bg-sky-900"
            >
              <Pickaxe className="h-3.5 w-3.5" />
              <span>Gather [F]</span>
            </button>
            <button
              type="button"
              onClick={() => commandQueueRef.current.push('remove')}
              aria-label="Remove Nearest Prop"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-rose-500/40 bg-rose-950/80 px-2.5 text-xs font-bold text-rose-200 hover:bg-rose-900"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
