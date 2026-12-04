import { Download, Film, Pause, Play, Sparkles, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  drawBowoCharacter,
  drawEnemyEntity,
  drawGateAsset,
  drawGroundTile,
  drawTreeAsset,
  getStyleSpec,
} from '../../engine/artStyles';
import { soundEngine } from '../../engine/audio';
import { composeMovieFromPrompt } from '../../engine/generators';
import { renderMode7Horizon, renderRaycastCorridor } from '../../engine/pseudo3d';
import { parseUniversalAssetBytes, type UniversalParsedAsset } from '../../engine/universalAssetImporter';
import {
  ART_STYLE_SHORT_OPTIONS,
  BEHAVIOR_STYLE_OPTIONS,
  GENERATOR_MODEL_OPTIONS,
  HAIR_STYLE_OPTIONS,
  MOVEMENT_STYLE_OPTIONS,
  SKILL_STYLE_OPTIONS,
} from '../../engine/traitOptions';
import type {
  ArtStyleId,
  AudiovisualAssetItem,
  EnhancedCutsceneConfig,
  GeneratedCharacterSpec,
  GeneratedCutsceneSpec,
  PromptGenerationTraits,
  StyleOverrides,
  WeatherKind,
} from '../../engine/types';

interface EditorVideoGeneratorProps {
  promptText: string;
  traits: PromptGenerationTraits;
  onUpdateTraits: (next: PromptGenerationTraits) => void;
  weather: WeatherKind;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  customCharacter: GeneratedCharacterSpec | null;
  onSaveAsset: (item: AudiovisualAssetItem) => void;
}

function downloadJson(name: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function EditorVideoGenerator({
  promptText,
  traits,
  onUpdateTraits,
  weather,
  customPalettes,
  styleOverrides,
  customCharacter,
  onSaveAsset,
}: EditorVideoGeneratorProps) {
  const [seed, setSeed] = useState(777);
  const [dimension, setDimension] = useState<'2D' | '3D'>('3D');
  const [cameraMotion, setCameraMotion] = useState<EnhancedCutsceneConfig['cameraMotion']>('orbit');
  const [fps, setFps] = useState<24 | 30>(30);
  const [playing, setPlaying] = useState(true);
  const [timelineTime, setTimelineTime] = useState(0);
  const [recording, setRecording] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [importedVideo, setImportedVideo] = useState<{ meta: UniversalParsedAsset; url: string } | null>(null);

  useEffect(() => {
    return () => {
      if (importedVideo?.url) URL.revokeObjectURL(importedVideo.url);
    };
  }, [importedVideo]);

  const handleImportWebm = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const parsed = parseUniversalAssetBytes(file.name, bytes);
    if (importedVideo?.url) URL.revokeObjectURL(importedVideo.url);
    const url = URL.createObjectURL(new Blob([bytes], { type: parsed.mediaInfo?.mimeType || 'video/webm' }));
    setImportedVideo({ meta: parsed, url });
    setStatusMsg(`Imported video clip: ${parsed.summary}`);
    onSaveAsset({
      id: `vid_imp_${Date.now()}`,
      mediaKind: 'video',
      subKind: 'upload_video',
      title: parsed.fileName,
      prompt: promptText,
      seed,
      createdAt: new Date().toISOString(),
      traits,
      payload: parsed,
    });
  };

  const [cutsceneSpec, setCutsceneSpec] = useState<GeneratedCutsceneSpec>(() =>
    composeMovieFromPrompt(
      promptText || 'run jump dash attack burst',
      777,
      weather,
      {
        renderDimension: '3D',
        artStyleId: traits.artStyleId,
        fps: 30,
        cameraMotion: 'orbit',
        repoPluginId: 'gh_wan_video',
      },
      traits
    )
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playTimeRef = useRef(0);

  // Live animated video sequence loop
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const frameInterval = 1000 / fps;
    let accum = 0;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const dtMs = Math.min(80, now - last);
      last = now;
      accum += dtMs;
      if (accum < frameInterval) return;
      const stepSec = accum / 1000;
      accum = 0;

      if (playing) {
        playTimeRef.current = (playTimeRef.current + stepSec) % Math.max(1.2, cutsceneSpec.durationSec);
        setTimelineTime(playTimeRef.current);
      } else {
        playTimeRef.current = timelineTime;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const t = playTimeRef.current;
      const style = getStyleSpec(cutsceneSpec.artStyleId ?? traits.artStyleId, customPalettes);
      const p = style.palette;

      const kfs = cutsceneSpec.keyframes;
      let activeKf = kfs[0];
      for (let i = 0; i < kfs.length; i++) {
        if (t >= kfs[i].timeSec) activeKf = kfs[i];
      }

      const camShift =
        cameraMotion === 'pan'
          ? t * 54
          : cameraMotion === 'orbit'
            ? Math.sin(t * 1.4) * 38
            : cameraMotion === 'dolly'
              ? t * 24
              : 0;
      const zoomScale = cameraMotion === 'dolly' ? 1 + Math.sin(t * 1.2) * 0.08 : 1;

      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(zoomScale, zoomScale);
      ctx.translate(-w * 0.5, -h * 0.5);

      if (traits.cameraPerspective === 'fake_3d_raycast' || style.id === 'raycast') {
        renderRaycastCorridor(ctx, w, h, camShift + (activeKf?.cameraX ?? 0), style);
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, p[0]);
        sky.addColorStop(1, p[1]);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        renderMode7Horizon(ctx, w, h - 84, h - 44, camShift + (activeKf?.cameraX ?? 0), style, 1);
      }

      if (activeKf?.effect === 'shake') {
        ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 5);
      }

      drawGroundTile(ctx, 0, h - 46, w, 46, style, 1);
      drawTreeAsset(ctx, 64 - (camShift % 60), h - 46, 0.82, style);
      drawGateAsset(ctx, w - 82, h - 116, 40, 70, true, style, t);

      const moveOffset =
        traits.movementStyle === 'hover_glide'
          ? Math.sin(t * 3.5) * 10
          : traits.movementStyle === 'acrobatic_flip'
            ? -Math.abs(Math.sin(t * 4)) * 18
            : 0;
      const heroX = w * 0.34 + Math.sin(t * 1.2) * 26;
      const heroY = h - 70 + moveOffset;

      drawBowoCharacter(ctx, heroX, heroY, 32, style, {
        pose: activeKf?.pose ?? 'idle',
        facing: 1,
        time: t,
        rig3d: dimension === '3D',
        yaw: cameraMotion === 'orbit' ? Math.sin(t * 2.1) * 0.85 : 0.25,
        customChar: customCharacter ?? undefined,
        overrides: styleOverrides,
        hairStyle: traits.hairStyle,
        skillStyle: traits.skillStyle,
      });

      // Dynamic skill VFX overlay
      if (activeKf?.pose === 'attack' || activeKf?.effect === 'burst' || activeKf?.effect === 'flash') {
        ctx.strokeStyle = p[6];
        ctx.lineWidth = 2.5;
        if (traits.skillStyle === 'arcane_orb') {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(heroX + 46 + ((t * 110) % 90), heroY - 6, 8, 0, Math.PI * 2);
          ctx.fill();
        } else if (traits.skillStyle === 'rapid_kunai') {
          ctx.fillStyle = '#fde047';
          for (let k = -1; k <= 1; k++) {
            const kx = heroX + 42 + ((t * 150) % 100);
            const ky = heroY - 6 + k * 12;
            ctx.fillRect(kx, ky - 2, 12, 4);
          }
        } else if (traits.skillStyle === 'sonic_wave') {
          ctx.beginPath();
          ctx.arc(heroX + 34, heroY - 4, 18 + ((t * 48) % 28), -0.8, 0.8);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(heroX + 28, heroY - 4, 24, -1.1, 1.1);
          ctx.stroke();
        }
      }

      // Enemy responding to behaviorStyle
      const enemyArchetype =
        traits.behaviorStyle === 'aggressive'
          ? 'sentinel'
          : traits.behaviorStyle === 'chaotic_swarm'
            ? 'wisp'
            : 'slime';
      drawEnemyEntity(ctx, enemyArchetype, w * 0.72 + Math.cos(t * 2) * 14, h - 62, 17, style, {
        time: t,
        flash: activeKf?.effect === 'flash' ? 0.5 : 0,
        telegraphRatio: traits.behaviorStyle === 'tactical_parry' ? 0.7 : 0.3,
        koProgress: 0,
      });

      ctx.restore();

      // Cinematic subtitle bar inside canvas
      if (activeKf?.caption) {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
        ctx.fillRect(16, h - 34, w - 32, 24);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(activeKf.caption, w * 0.5, h - 18);
        ctx.textAlign = 'left';
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraMotion, customCharacter, customPalettes, cutsceneSpec, dimension, fps, playing, styleOverrides, timelineTime, traits]);

  const handleGenerateVideo = () => {
    const nextSeed = (seed + 53) % 9999;
    setSeed(nextSeed);
    soundEngine.playSfx('ui_click');
    const next = composeMovieFromPrompt(
      promptText || 'run jump dash attack burst',
      nextSeed,
      weather,
      {
        renderDimension: dimension,
        artStyleId: traits.artStyleId,
        fps,
        cameraMotion,
        repoPluginId: 'gh_wan_video',
      },
      traits
    );
    setCutsceneSpec(next);
    playTimeRef.current = 0;
    setTimelineTime(0);
    setPlaying(true);
    setStatusMsg(`Generated ${dimension} dynamic cutscene (${next.keyframes.length} keyframes · ${fps} FPS)`);
  };

  const handleRecordWebM = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setStatusMsg('WebM MediaRecorder unavailable here — use Storyboard JSON export');
      return;
    }
    try {
      const stream = canvas.captureStream(fps);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mungil_video_${seed}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 500);
        setRecording(false);
        setStatusMsg('Exported WebM video clip');
      };
      setRecording(true);
      setStatusMsg('Recording 2.2s WebM clip...');
      recorder.start();
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, 2200);
    } catch {
      setRecording(false);
      setStatusMsg('Browser WebM codec restricted — export Storyboard JSON instead');
    }
  };

  const handleSaveToLibrary = () => {
    soundEngine.playSfx('ui_click');
    onSaveAsset({
      id: `vid_${Date.now()}_${seed}`,
      mediaKind: 'video',
      subKind: 'cutscene',
      title: cutsceneSpec.title,
      prompt: promptText,
      seed: cutsceneSpec.seed,
      createdAt: new Date().toISOString(),
      traits,
      payload: cutsceneSpec,
    });
    setStatusMsg('Saved animated video sequence to Audiovisual Library');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-(--border) bg-(--surface) p-3">
        <div className="flex items-center gap-2 text-xs font-bold text-(--text)">
          <Film className="h-4 w-4 text-(--accent)" />
          <span>Dynamic Cutscene &amp; VFX Motion Sequencer ({dimension} · {fps} FPS)</span>
        </div>
        <button
          type="button"
          onClick={handleGenerateVideo}
          className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Generate Video</span>
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Video Viewport + Timeline Scrubber */}
        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-7">
          <canvas
            ref={canvasRef}
            width={512}
            height={300}
            className="aspect-[512/300] w-full rounded-xl border border-(--border) bg-slate-950"
          />

          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>

            <input
              type="range"
              aria-label="Timeline Scrub"
              min={0}
              max={Math.max(1.2, cutsceneSpec.durationSec)}
              step={0.05}
              value={timelineTime}
              onChange={(e) => {
                setPlaying(false);
                const val = Number(e.target.value);
                playTimeRef.current = val;
                setTimelineTime(val);
              }}
              className="flex-1 accent-(--accent)"
            />

            <span className="font-mono-num text-[11px] font-bold text-(--muted)">
              {timelineTime.toFixed(1)}s / {cutsceneSpec.durationSec.toFixed(1)}s
            </span>
          </div>

          {/* Action Toolbar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveToLibrary}
              className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
            >
              Save to Library
            </button>
            <button
              type="button"
              disabled={recording}
              onClick={handleRecordWebM}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3.5 text-xs font-bold text-(--text) disabled:opacity-50"
            >
              <Video className="h-3.5 w-3.5" />
              <span>{recording ? 'Recording...' : 'Record WebM'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadJson(`mungil_video_${cutsceneSpec.seed}.json`, cutsceneSpec)}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Storyboard JSON</span>
            </button>
          </div>
          {statusMsg && <div className="mt-2 text-xs font-semibold text-(--accent)">{statusMsg}</div>}

          <div className="mt-3 rounded-xl border border-(--border) bg-(--surface-2) p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-(--text)">Upload Video Clip (.WEBM)</span>
              {importedVideo && (
                <span className="font-mono-num text-[10px] text-cyan-300">{importedVideo.meta.summary}</span>
              )}
            </div>
            <input
              type="file"
              aria-label="Import WebM Video File"
              accept=".webm,video/webm"
              onChange={handleImportWebm}
              className="block w-full text-xs text-(--muted) file:mr-3 file:rounded-lg file:border-0 file:bg-(--surface) file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-(--text)"
            />
            {importedVideo && (
              <video controls src={importedVideo.url} className="max-h-44 w-full rounded-lg bg-slate-950" />
            )}
          </div>
        </div>

        {/* Dynamic Video & Trait Parameters */}
        <div className="space-y-3 rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-(--muted)">Video Parameters</div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-(--muted)">Video Model</span>
            <select
              value={traits.modelId}
              onChange={(e) => onUpdateTraits({ ...traits, modelId: e.target.value as PromptGenerationTraits['modelId'] })}
              className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
            >
              {GENERATOR_MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Dimension</span>
              <select
                value={dimension}
                onChange={(e) => setDimension(e.target.value as '2D' | '3D')}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                <option value="3D">3D-Stack Scene</option>
                <option value="2D">2D Animation</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Camera Motion</span>
              <select
                value={cameraMotion}
                onChange={(e) => setCameraMotion(e.target.value as EnhancedCutsceneConfig['cameraMotion'])}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                <option value="orbit">Orbit</option>
                <option value="pan">Parallax Pan</option>
                <option value="dolly">Dolly Zoom</option>
                <option value="static">Static</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Art Style</span>
              <select
                value={traits.artStyleId}
                onChange={(e) => onUpdateTraits({ ...traits, artStyleId: e.target.value as ArtStyleId })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                {ART_STYLE_SHORT_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Frame Rate</span>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value) as 24 | 30)}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                <option value={30}>30 FPS (Itel A70)</option>
                <option value={24}>24 FPS Cinema</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Hero Hair</span>
              <select
                value={traits.hairStyle}
                onChange={(e) => onUpdateTraits({ ...traits, hairStyle: e.target.value as PromptGenerationTraits['hairStyle'] })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                {HAIR_STYLE_OPTIONS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Movement Gait</span>
              <select
                value={traits.movementStyle}
                onChange={(e) =>
                  onUpdateTraits({ ...traits, movementStyle: e.target.value as PromptGenerationTraits['movementStyle'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                {MOVEMENT_STYLE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Skill VFX</span>
              <select
                value={traits.skillStyle}
                onChange={(e) => onUpdateTraits({ ...traits, skillStyle: e.target.value as PromptGenerationTraits['skillStyle'] })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                {SKILL_STYLE_OPTIONS.map((sk) => (
                  <option key={sk.id} value={sk.id}>
                    {sk.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Enemy Behavior</span>
              <select
                value={traits.behaviorStyle}
                onChange={(e) =>
                  onUpdateTraits({ ...traits, behaviorStyle: e.target.value as PromptGenerationTraits['behaviorStyle'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
              >
                {BEHAVIOR_STYLE_OPTIONS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
