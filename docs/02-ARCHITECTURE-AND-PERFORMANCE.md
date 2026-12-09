# 02 · Engine Architecture, Zero-GC ECS & Qolbu Performance

Mungil Engine V7 enforces deterministic mobile-first execution so entry-level Android devices (**Itel A70 · 2 GB RAM · Unisoc T603**) maintain smooth frame pacing alongside high-refresh desktop browsers.

---

## 1. Qolbu 9 Larangan Mutlak

| Rule | Guarantee | Implementation |
| :--- | :--- | :--- |
| `NO_GC` | Zero heap allocation inside hot simulation/render loops | `SoAWorld` TypedArrays, `ParticlePool` ring buffer, static scratch arrays |
| `NO_FC` | Safe boundaries prevent crashes | Bounds checks on array indices, JSON quarantine, try/catch storage guards |
| `NO_ANR` | Main thread frame budget `<= 16ms` simulation | Fixed-step accumulator (`max 3` catch-ups), adaptive render throttling |
| `NO_NPE` | Finite numbers & null-safe lookups | `validateMoveBounds()`, `isValidMove()`, `clampFinite()` |
| `NO_LEAK` | Bounded object lifetimes | LRU eviction (`AssetManager`), `URL.revokeObjectURL`, timer cleanup |
| `NO_OOM` | Hard memory ceilings (`<= 48 MB` target heap, `2 MB` Eco cache) | Biome unloading on level transition, `1024x1024` atlas discipline |
| `NO_LAG` | `<= 35` draw calls/frame | Screen-space culling (`culling.ts`), batched strokes, 15Hz AI decimation |
| `NO_HEAT` | Thermal stability under load | EMA dynamic resolution (`0.60x–1.00x`), `960px` backbuffer cap, Web Audio auto-suspend |
| `NO_TYPO` | Strict typing & integrity verification | TypeScript `tsc --noEmit`, FNV-1a saves, CRC-32 metadata |

---

## 2. Memory Layout & Fixed Timestep

### Zero-GC SoA ECS (`src/engine/ecs.ts`)
- **`SoAWorld`:** Pre-allocates `MAX_ENTITIES = 1024` slots in contiguous `Float32Array` (`x`, `y`, `vx`, `vy`, `hp`) and `Uint16Array` (`flags`, `activeDense`, `entityToDense`, `freeList`) buffers with `O(1)` slot allocation and recycling.
- **`ParticlePool`:** 160-slot ring buffer overwriting oldest slots without creating JS particle objects.
- **`DoubleBufferedTransforms` (`qolbuCore.ts`):** Separates back-buffer physics writes from front-buffer reads via pointer swap.

### Fixed Timestep & Frame Pacing (`deviceProfiler.ts`, `binaryFoundation.ts`)
- **Eco Profile (Itel A70):** Fixed `1/30s` step (`33.3ms` budget), clamped `dt <= 0.05s`, 15Hz tactical AI perception decimation (halving AI CPU cost).
- **Mid / HD Profile:** Fixed `1/60s` step (`16.6ms` budget).
- **`FramePacingProbe`:** Fixed `Float64Array` ring buffer ignoring tab-pause spikes `> 250ms` and tracking average FPS and p95 frame duration.

---

## 3. Unified Cross-Dimension Engine (`dimensionEngine.ts`), `QolbuSpace3D` & Hybrid Rendering

- **Shared Cross-Dimension Core (`src/engine/dimensionEngine.ts`):** Unified layer powering all 6 dimension classes (`2D`, `2.5D`, `Fake 3D`, `Pseudo 3D`, `Lightweight 3D`, `3D`) across all 10 `PerspectiveConnectorId`s (`2d_side_h`, `2d_side_v`, `2_5d_parallax`, `isometric`, `hexagonal`, `top_down`, `stack_3d`, `fake_3d_raycast`, `first_person`, `mode7_chase`):
  - `resolveDimensionProfile(perspective)`: Single source of truth for projection mode, Y-compression ratio, ground marker shape (`none`, `diamond`, `hex`, `ring`, `thruster`), occlusion sort axis, and Itel A70 triangle/draw-call budgets (`<= 800` hero tris, `<= 200` prop tris, `<= 35` draw calls).
  - `projectPoseForCameraPerspective()` & `computeThreeCameraPose()`: Shared Zero-GC in-place pose transforms consumed identically by 2D Canvas (`artStyles.ts`), `drawCharacter3DStack` (`pseudo3d.ts`), and `OpenWorldViewport` Three.js WebGL (`GameShell.tsx`).
- **Coordinate System (`qolbuSpace3d.ts`):** Y-Up Right-Handed LookAt + Perspective projection, `35m` distance frustum culling (`evaluateCullAndLod`), 3-level LOD (`LOD0..LOD2`), and `> 500m` Floating Origin Rebasing (`evaluateOriginRebase`).
- **Pseudo-3D Backends (`pseudo3d.ts`):** Cleanroom DDA column raycaster, Mode-7 affine ground horizon, VoxelSpace terrain, and 5-slice volumetric 3D-Stack avatars.

---

## 4. Character Animation FSM & 16-Channel Audio

- **Table-Driven FSM (`engineCore.ts`):** `CHARACTER_FSM_TABLE` resolves `ko -> hurt -> dash -> attack -> fall -> jump -> walk -> idle` without nested branching, coupled with a 2-bone damped spring (`stepBonePoseSpring`) for flowing cloaks/hair.
- **Zero-KB Web Audio (`audio.ts`):** 3-channel chiptune tracker + 16-channel SFX synthesizer with stereo pan and automatic 30% BGM ducking during impacts/voice playback.
