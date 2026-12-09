import { BookOpen, Globe, Play, Search, Sparkles, Trash2, Upload, Volume2, VolumeX, Wand2, Wrench } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { drawBowoCharacter, drawEnemyEntity, drawGateAsset, drawGroundTile, drawTreeAsset, getStyleSpec, renderGameCoverToCanvas } from '../engine/artStyles';
import { soundEngine } from '../engine/audio';
import { parseGamePromptIntentV2 } from '../engine/binaryFoundation';
import { evaluateConditionalDubbing, searchEngineAndAssetReferences } from '../engine/gameForgePipeline';
import { generateCharacter, generateGameCoverAsset } from '../engine/generators';
import { LANGUAGE_NAMES, t } from '../engine/i18n';
import { renderMode7Horizon, renderRaycastCorridor } from '../engine/pseudo3d';
import { searchTop50EngineReferences } from '../engine/top50Engines';
import {
  ART_STYLE_SHORT_OPTIONS,
  BEHAVIOR_STYLE_OPTIONS,
  CAMERA_PERSPECTIVE_OPTIONS,
  GENERATOR_MODEL_OPTIONS,
  HAIR_STYLE_OPTIONS,
  MOVEMENT_STYLE_OPTIONS,
  PROMPT_SCENARIO_PRESETS,
  SKILL_STYLE_OPTIONS,
} from '../engine/traitOptions';
import type {
  AiProviderId,
  ArtStyleId,
  CharacterAnimState,
  DeviceProfile,
  EditorGeneratorTab,
  GeneratedCharacterSpec,
  LanguageCode,
  PromptGenerationTraits,
  ProviderStatusResponse,
  PublishedGameEntry,
  SaveSlotSummary,
  StyleOverrides,
} from '../engine/types';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPageProps {
  promptText: string;
  setPromptText: (v: string) => void;
  traits: PromptGenerationTraits;
  setTraits: (next: PromptGenerationTraits) => void;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  customCharacter?: GeneratedCharacterSpec | null;
  deviceProfile: DeviceProfile;
  lang: LanguageCode;
  setLang: (l: LanguageCode) => void;
  theme: 'dark' | 'light';
  setTheme: (th: 'dark' | 'light') => void;
  muted: boolean;
  setMuted: (m: boolean) => void;
  isOnline: boolean;
  latestSave?: SaveSlotSummary | null;
  onContinueSaved?: () => void;
  onGenerateGame: () => void;
  autoDiversify?: boolean;
  setAutoDiversify?: (v: boolean) => void;
  onStartPlay: () => void;
  onOpenEditor: (tab?: EditorGeneratorTab) => void;
  userLibrary: PublishedGameEntry[];
  publicLibrary: PublishedGameEntry[];
  onLaunchPublishedGame: (entry: PublishedGameEntry) => void;
  onPublishToPublic: (entry: PublishedGameEntry) => void;
  onDeleteUserGame: (id: string) => void;
}

const DEMO_POSES: CharacterAnimState[] = ['idle', 'walk', 'jump', 'attack', 'dash'];

function GameCoverThumb({
  entry,
  customPalettes,
  styleOverrides,
}: {
  entry: PublishedGameEntry;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
}) {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const style = getStyleSpec(entry.styleId, customPalettes);
    const cover =
      entry.coverAsset ??
      generateGameCoverAsset(
        entry.seed,
        entry.prompt,
        entry.styleId,
        entry.traits,
        undefined,
        entry.title,
        entry.genreId
      );
    renderGameCoverToCanvas(ctx, canvas.width, canvas.height, cover, style, null, styleOverrides);
  }, [customPalettes, entry, styleOverrides]);

  return (
    <canvas
      ref={thumbRef}
      width={320}
      height={180}
      className="mb-2.5 aspect-video w-full rounded-lg border border-(--border) bg-slate-950"
    />
  );
}

export function LandingPage({
  promptText,
  setPromptText,
  traits,
  setTraits,
  customPalettes,
  styleOverrides,
  customCharacter,
  lang,
  setLang,
  theme,
  setTheme,
  muted,
  setMuted,
  latestSave,
  onContinueSaved,
  onGenerateGame,
  autoDiversify = true,
  setAutoDiversify,
  onStartPlay,
  onOpenEditor,
  userLibrary,
  publicLibrary,
  onLaunchPublishedGame,
  onPublishToPublic,
  onDeleteUserGame,
}: LandingPageProps) {
  const tr = t(lang);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [preview3D, setPreview3D] = useState(true);
  const [poseIdx, setPoseIdx] = useState(0);
  const [libraryTab, setLibraryTab] = useState<'public' | 'user'>('public');
  const [expandedGddId, setExpandedGddId] = useState<string | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>('auto');
  const [providerStatus, setProviderStatus] = useState<ProviderStatusResponse | null>(null);
  const [directorBusy, setDirectorBusy] = useState(false);
  const [directorBrief, setDirectorBrief] = useState<{
    text: string;
    meta?: string;
    sources: Array<{ title: string; uri: string }>;
  } | null>(null);
  const [directorNote, setDirectorNote] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/providers/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProviderStatusResponse | null) => {
        if (active && data?.ok) setProviderStatus(data);
      })
      .catch(() => {
        // Offline-first fallback requires no server connection
      });
    return () => {
      active = false;
    };
  }, []);

  const parsedIntent = useMemo(() => parseGamePromptIntentV2(promptText, traits), [promptText, traits]);
  const liveRefMatch = useMemo(() => searchEngineAndAssetReferences(promptText, traits), [promptText, traits]);
  const top50Match = useMemo(() => searchTop50EngineReferences(promptText, traits), [promptText, traits]);
  const dubbingCheck = useMemo(
    () => evaluateConditionalDubbing(promptText, parsedIntent.genreId),
    [parsedIntent.genreId, promptText]
  );
  const livePreviewChar = useMemo(() => {
    if (customCharacter) return customCharacter;
    return generateCharacter(404, preview3D ? '3D-Stack' : '2D', undefined, traits, promptText);
  }, [customCharacter, preview3D, promptText, traits]);

  const effectiveProviderForModel = (modelId: PromptGenerationTraits['modelId']): AiProviderId => {
    if (selectedProvider !== 'auto') return selectedProvider;
    if (modelId === 'openrouter-hybrid') return 'openrouter';
    if (modelId === 'meta-muse-studio') return 'meta-ai';
    if (modelId === 'lmstudio-local-ts') return 'lmstudio';
    if (modelId === 'gemini-hybrid') return 'gemini';
    return 'auto';
  };

  const handleDirectorResearch = async () => {
    setDirectorBusy(true);
    setDirectorNote('');
    soundEngine.playSfx('ui_click');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    const activeProvider = effectiveProviderForModel(traits.modelId);
    try {
      const resp = await fetch('/api/providers/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MungilEngineV7',
        },
        body: JSON.stringify({
          provider: activeProvider,
          prompt: promptText,
          artStyleId: traits.artStyleId,
          genreId: parsedIntent.genreId,
        }),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        usedProvider?: string;
        model?: string;
        fallbackUsed?: boolean;
        direction?: {
          uniqueTitle?: string;
          directorPersona?: string;
          storyPlot?: string;
          funLoopTwist?: string;
          vfxIdea?: string;
          audioMood?: string;
          dubbingRequired?: boolean;
        };
        groundingSources?: Array<{ title: string; uri: string }>;
      };
      const dirSummary = json.direction
        ? [
            json.direction.uniqueTitle ? `${json.direction.uniqueTitle}` : null,
            json.direction.directorPersona ? `(${json.direction.directorPersona})` : null,
            json.direction.storyPlot,
            json.direction.funLoopTwist ? `Loop: ${json.direction.funLoopTwist}` : null,
            json.direction.vfxIdea ? `VFX: ${json.direction.vfxIdea}` : null,
            json.direction.audioMood ? `Audio: ${json.direction.audioMood}` : null,
          ]
            .filter(Boolean)
            .join(' — ')
        : '';
      if (!resp.ok || !json.ok || !dirSummary) {
        setDirectorNote(
          json.error || `Offline AI Director active · Conditional Dubbing: ${dubbingCheck.required ? 'ON' : 'SKIP'} (${dubbingCheck.reason})`
        );
        return;
      }
      const metaLabel = [
        json.usedProvider ? json.usedProvider.toUpperCase() : 'AI',
        json.model || undefined,
        json.fallbackUsed ? 'Offline Fallback' : 'Live Provider',
      ]
        .filter(Boolean)
        .join(' · ');
      setDirectorBrief({
        text: dirSummary,
        meta: metaLabel,
        sources: Array.isArray(json.groundingSources) ? json.groundingSources : [],
      });
    } catch {
      setDirectorNote(
        `Offline AI Director ready · Top match: ${top50Match[0]?.engine.name ?? 'Godot 4'} · Dubbing: ${dubbingCheck.required ? 'ON' : 'OFF'}`
      );
    } finally {
      clearTimeout(timer);
      setDirectorBusy(false);
    }
  };

  // Enter outside inputs launches gameplay/generation cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        soundEngine.playSfx('ui_click');
        onGenerateGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onGenerateGame]);

  // Lightweight throttled Hero & Biome Preview (~13 FPS for battery & Itel A70 comfort)
  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;
    const style = getStyleSpec(traits.artStyleId, customPalettes);

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (now - lastDraw < 75) return;
      lastDraw = now;

      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const tSec = now * 0.001;
      const p = style.palette;

      const persp = traits.cameraPerspective;
      if (persp === 'fake_3d_raycast' || persp === 'first_person' || traits.artStyleId === 'raycast') {
        renderRaycastCorridor(ctx, w, h, tSec * 36, style);
        if (persp === 'first_person') {
          ctx.strokeStyle = p[6];
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.48, 12, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (persp === 'top_down' || persp === 'isometric' || persp === 'hexagonal') {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, p[0]);
        bg.addColorStop(1, p[1]);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        if (persp === 'isometric') {
          for (let gx = -120; gx < w + 120; gx += 48) {
            ctx.beginPath();
            ctx.moveTo(gx, 36);
            ctx.lineTo(gx + 160, h - 24);
            ctx.moveTo(gx + 160, 36);
            ctx.lineTo(gx, h - 24);
            ctx.stroke();
          }
        } else if (persp === 'hexagonal') {
          const r = 24;
          for (let row = 1; row < 7; row++) {
            for (let col = 1; col < 10; col++) {
              const hx = col * 48 + (row % 2) * 24;
              const hy = row * 38;
              ctx.beginPath();
              for (let k = 0; k < 6; k++) {
                const a = (k * Math.PI) / 3;
                const px = hx + Math.cos(a) * r;
                const py = hy + Math.sin(a) * r * 0.72;
                if (k === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.stroke();
            }
          }
        } else {
          for (let x = 0; x < w; x += 44) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }
          for (let y = 0; y < h; y += 44) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
        }
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, p[0]);
        sky.addColorStop(1, p[1]);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        if (persp === '2d_side_v') {
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          for (let i = 0; i < 4; i++) {
            const cy = ((i * 75 + tSec * 28) % (h - 50));
            ctx.fillRect(48 + i * 95, cy, 74, 12);
          }
        } else if (persp !== '2d_side_h') {
          renderMode7Horizon(ctx, w, h - 78, h - 42, tSec * 48, style, 1);
        }
      }

      if (persp !== 'top_down' && persp !== 'isometric' && persp !== 'hexagonal') {
        drawGroundTile(ctx, 0, h - 44, w, 44, style, 1);
      }
      drawTreeAsset(ctx, 76, h - 44, 0.85, style);
      drawGateAsset(ctx, w - 84, h - 114, 42, 70, true, style, tSec);

      drawBowoCharacter(ctx, w * 0.36, persp === 'top_down' || persp === 'isometric' || persp === 'hexagonal' ? h * 0.56 : h - 68, 32, style, {
        pose: DEMO_POSES[poseIdx % DEMO_POSES.length],
        facing: 1,
        time: tSec,
        perspective: persp,
        rig3d: preview3D || persp === 'pseudo_3d_zstack',
        yaw: preview3D ? Math.sin(tSec * 1.35) * 0.5 : 0.25,
        overrides: styleOverrides,
        customChar: livePreviewChar,
        hairStyle: livePreviewChar.hairStyle ?? traits.hairStyle,
        skillStyle: livePreviewChar.skillStyle ?? traits.skillStyle,
      });

      drawEnemyEntity(
        ctx,
        traits.behaviorStyle === 'chaotic_swarm' ? 'wisp' : traits.behaviorStyle === 'aggressive' ? 'sentinel' : 'slime',
        w * 0.66,
        h - 58,
        16,
        style,
        {
          time: tSec,
          flash: 0,
          telegraphRatio: Math.sin(tSec * 2.2) > 0.45 ? 0.5 : 0,
          koProgress: 0,
        }
      );
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [customPalettes, livePreviewChar, poseIdx, preview3D, styleOverrides, traits]);

  const updateTrait = <K extends keyof PromptGenerationTraits>(key: K, value: PromptGenerationTraits[K]) => {
    soundEngine.playSfx('ui_toggle');
    setTraits({ ...traits, [key]: value });
  };

  return (
    <div className="min-h-dvh bg-(--bg) text-(--text)">
      {/* Clean 3-Zone Top Bar */}
      <header className="border-b border-(--border) bg-(--surface)">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="whitespace-nowrap shrink-0 text-base font-extrabold tracking-tight text-(--text) sm:text-lg">
              Mungil Engine
            </span>
          </div>

          <nav className="hidden items-center gap-5 text-xs font-semibold text-(--muted) md:flex">
            <button
              type="button"
              onClick={() => onOpenEditor('wizard')}
              className="whitespace-nowrap shrink-0 text-(--accent) hover:underline"
            >
              Wizard Manual
            </button>
            <button
              type="button"
              onClick={() => onOpenEditor('image')}
              className="whitespace-nowrap shrink-0 hover:text-(--text)"
            >
              Generator Image
            </button>
            <button
              type="button"
              onClick={() => onOpenEditor('music')}
              className="whitespace-nowrap shrink-0 hover:text-(--text)"
            >
              Generator Music
            </button>
            <button
              type="button"
              onClick={() => onOpenEditor('video')}
              className="whitespace-nowrap shrink-0 hover:text-(--text)"
            >
              Generator Video
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => {
                soundEngine.playSfx('ui_toggle');
                setLang(e.target.value as LanguageCode);
              }}
              className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
            >
              {LANGUAGE_NAMES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_toggle');
                setTheme(theme === 'dark' ? 'light' : 'dark');
              }}
              className="touch-btn hidden rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text) sm:inline-flex sm:items-center"
            >
              {theme === 'dark' ? 'Dark' : 'Light'}
            </button>
            <button
              type="button"
              aria-label="Toggle Sound"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                soundEngine.setMuted(next);
              }}
              className="touch-btn inline-flex items-center justify-center rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-(--text)"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <PWAInstallButton label={tr.installApp} compact />
          </div>
        </div>
      </header>

      {/* Focused Prompt Generator Workspace */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Left: Prompt Input, Quick Scenarios & 7-Trait Selector Matrix */}
          <section className="space-y-5 lg:col-span-7">
            <div>
              <h1
                className="font-extrabold tracking-tight text-(--text)"
                style={{ fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)', lineHeight: 1.1, textWrap: 'balance' }}
              >
                Prompt-to-Game Generator
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-(--muted) sm:text-sm">
                Describe the hero, world style, movement, combat skill, camera angle, and music — generate directly into playable gameplay or refine in Editor.
              </p>
            </div>

            {/* Prompt Textarea */}
            <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="game-prompt-input" className="text-xs font-bold text-(--text)">
                  Game Prompt
                </label>
                <span className="font-mono-num text-[11px] font-medium text-(--muted)">
                  {parsedIntent.title} · {parsedIntent.genreId} · {parsedIntent.mood} · {parsedIntent.bpm} BPM
                </span>
              </div>
              <textarea
                id="game-prompt-input"
                rows={3}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Example: Anime guardian heroine with twin tails dashing across floating dawn ruins with arcane blade combos and bright synth music..."
                className="w-full resize-none rounded-xl border border-(--border) bg-(--surface-2) p-3 text-sm text-(--text) outline-none focus:border-(--accent)"
              />

              {/* Scenario Quick Fillers + AI Director Grounding */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {PROMPT_SCENARIO_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playSfx('ui_click');
                        setPromptText(preset.prompt);
                        setTraits({ ...traits, ...preset.traits });
                      }}
                      className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 py-1.5 text-xs font-semibold text-(--text) transition hover:border-(--accent)"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="AI Provider"
                    value={selectedProvider}
                    onChange={(e) => {
                      soundEngine.playSfx('ui_toggle');
                      setSelectedProvider(e.target.value as AiProviderId);
                    }}
                    className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                  >
                    <option value="auto">
                      Auto ({providerStatus?.recommendedProvider ?? 'offline'})
                    </option>
                    <option value="openrouter">
                      OpenRouter{providerStatus?.providers.find((p) => p.id === 'openrouter')?.configured ? ' (Live)' : ''}
                    </option>
                    <option value="meta-ai">
                      Meta AI Muse{providerStatus?.providers.find((p) => p.id === 'meta-ai')?.configured ? ' (Live)' : ''}
                    </option>
                    <option value="lmstudio">
                      LM Studio TS{providerStatus?.providers.find((p) => p.id === 'lmstudio')?.configured ? ' (Live)' : ''}
                    </option>
                    <option value="gemini">
                      Gemini{providerStatus?.providers.find((p) => p.id === 'gemini')?.configured ? ' (Live)' : ''}
                    </option>
                    <option value="offline">Offline Zero-GC</option>
                  </select>
                  <button
                    type="button"
                    disabled={directorBusy}
                    onClick={() => void handleDirectorResearch()}
                    className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 py-1.5 text-xs font-bold text-(--accent) hover:border-(--accent) disabled:opacity-50"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>{directorBusy ? 'Researching...' : 'AI Director Grounding'}</span>
                  </button>
                </div>
              </div>

              {(directorBrief || directorNote) && (
                <div className="mt-3 rounded-xl border border-(--border) bg-(--surface-2) p-3 text-xs leading-relaxed">
                  {directorBrief ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-(--text)">AI Director Reference Brief</span>
                        {directorBrief.meta && (
                          <span className="font-mono-num text-[10px] font-semibold text-(--accent)">
                            {directorBrief.meta}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-line text-(--muted)">{directorBrief.text}</p>
                      {directorBrief.sources.length > 0 && (
                        <div className="mt-1.5 text-[11px] text-(--accent)">
                          Sources: {directorBrief.sources.slice(0, 3).map((s) => s.title).join(' · ')}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-(--muted)">{directorNote}</div>
                  )}
                </div>
              )}
            </div>

            {/* 7-Trait Parameter Matrix */}
            <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-(--muted)">
                  Generation Traits
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {setAutoDiversify && (
                    <button
                      type="button"
                      aria-pressed={autoDiversify}
                      onClick={() => {
                        soundEngine.playSfx('ui_toggle');
                        setAutoDiversify(!autoDiversify);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        autoDiversify
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                          : 'border-(--border) bg-(--surface-2) text-(--muted)'
                      }`}
                    >
                      {autoDiversify ? 'Auto-Vary Style & Camera: ON' : 'Lock Traits: MANUAL'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenEditor('image')}
                    className="text-xs font-bold text-(--accent) hover:underline"
                  >
                    Customize in Editor
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Generator Model</span>
                  <select
                    aria-label="Generator Model"
                    value={traits.modelId}
                    onChange={(e) => updateTrait('modelId', e.target.value as PromptGenerationTraits['modelId'])}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {GENERATOR_MODEL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Art Style</span>
                  <select
                    aria-label="Art Style"
                    value={traits.artStyleId}
                    onChange={(e) => updateTrait('artStyleId', e.target.value as ArtStyleId)}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {ART_STYLE_SHORT_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Camera Perspective</span>
                  <select
                    aria-label="Camera Perspective"
                    value={traits.cameraPerspective}
                    onChange={(e) =>
                      updateTrait('cameraPerspective', e.target.value as PromptGenerationTraits['cameraPerspective'])
                    }
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {CAMERA_PERSPECTIVE_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Hair Style</span>
                  <select
                    aria-label="Hair Style"
                    value={traits.hairStyle}
                    onChange={(e) => updateTrait('hairStyle', e.target.value as PromptGenerationTraits['hairStyle'])}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {HAIR_STYLE_OPTIONS.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Movement Style</span>
                  <select
                    aria-label="Movement Style"
                    value={traits.movementStyle}
                    onChange={(e) =>
                      updateTrait('movementStyle', e.target.value as PromptGenerationTraits['movementStyle'])
                    }
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {MOVEMENT_STYLE_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Skill Style</span>
                  <select
                    aria-label="Skill Style"
                    value={traits.skillStyle}
                    onChange={(e) => updateTrait('skillStyle', e.target.value as PromptGenerationTraits['skillStyle'])}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {SKILL_STYLE_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1 sm:col-span-2 lg:col-span-3">
                  <span className="text-[11px] font-bold text-(--muted)">Behavior Style</span>
                  <select
                    aria-label="Behavior Style"
                    value={traits.behaviorStyle}
                    onChange={(e) =>
                      updateTrait('behaviorStyle', e.target.value as PromptGenerationTraits['behaviorStyle'])
                    }
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                  >
                    {BEHAVIOR_STYLE_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label} — {b.cue}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Primary Action Controls */}
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onGenerateGame();
                }}
                className="touch-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-(--accent) px-5 py-3 text-sm font-extrabold text-(--accent-ink) shadow transition hover:opacity-90"
              >
                <Sparkles className="h-4 w-4" />
                <span>Generate Game</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenEditor('wizard');
                }}
                className="touch-btn inline-flex items-center justify-center gap-2 rounded-xl border border-(--border) bg-(--surface) px-4 py-3 text-xs font-bold text-(--text) hover:border-(--accent)"
              >
                <Wand2 className="h-4 w-4 text-(--accent)" />
                <span>Manual Wizard</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenEditor('image');
                }}
                className="touch-btn inline-flex items-center justify-center gap-2 rounded-xl border border-(--border) bg-(--surface) px-4 py-3 text-xs font-bold text-(--text) hover:border-(--accent)"
              >
                <Wrench className="h-4 w-4 text-(--accent-2)" />
                <span>Open Editor</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onStartPlay();
                }}
                className="touch-btn inline-flex items-center justify-center gap-2 rounded-xl border border-(--border) bg-(--surface) px-4 py-3 text-xs font-bold text-(--text) hover:border-(--accent)"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Current</span>
              </button>
            </div>

            {latestSave?.exists && onContinueSaved && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onContinueSaved();
                }}
                className="touch-btn flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-4 py-2.5 text-left text-xs font-bold text-emerald-400 transition hover:bg-emerald-500/20"
              >
                <span>
                  {tr.continueSaved} ({latestSave.id === 'auto' ? tr.autoSaveLabel : `${tr.slotLabel} ${latestSave.id}`})
                </span>
                <span className="font-mono-num text-[11px] text-(--text)">
                  {tr.levelLabel} {latestSave.level} · {latestSave.score} pts
                </span>
              </button>
            )}
          </section>

          {/* Right: Live Miniature Preview Canvas */}
          <aside className="rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-extrabold text-(--text)">Live Trait Preview</span>
              <span className="font-mono-num text-[11px] text-(--muted)">
                {preview3D ? '3D-Stack' : '2D'} · {traits.artStyleId} · {traits.cameraPerspective}
              </span>
            </div>

            <canvas
              ref={previewCanvasRef}
              width={480}
              height={300}
              className="aspect-[480/300] w-full rounded-xl border border-(--border) bg-slate-950"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('ui_toggle');
                    setPreview3D((v) => !v);
                  }}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
                >
                  {preview3D ? 'Rig: 3D-Stack' : 'Rig: 2D Sprite'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('ui_click');
                    setPoseIdx((i) => (i + 1) % DEMO_POSES.length);
                  }}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
                >
                  Pose: {DEMO_POSES[poseIdx % DEMO_POSES.length]}
                </button>
              </div>
              <span className="font-mono-num text-[11px] font-semibold text-(--muted)">
                Zero-GC · Itel A70 Ready
              </span>
            </div>

            <div className="mt-4 border-t border-(--border) pt-3 text-xs leading-relaxed text-(--muted)">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-(--text)">
                <span>{livePreviewChar.name} ({livePreviewChar.archetype})</span>
                <span className="font-mono-num text-[11px] font-medium text-(--muted)">
                  {livePreviewChar.silhouetteTag ?? livePreviewChar.weaponKind}
                </span>
              </div>
              <div className="mt-1">
                Hero Hair: {HAIR_STYLE_OPTIONS.find((h) => h.id === traits.hairStyle)?.label} · Movement:{' '}
                {MOVEMENT_STYLE_OPTIONS.find((m) => m.id === traits.movementStyle)?.label} · Skill:{' '}
                {SKILL_STYLE_OPTIONS.find((s) => s.id === traits.skillStyle)?.label}
              </div>

              {/* Matched Industry Engine Chain & 2D/2.5D/3D Asset References */}
              <div className="mt-3 rounded-xl border border-(--border) bg-(--surface-2) p-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold uppercase tracking-wider text-(--text)">
                  <span>Matched Engine &amp; Asset Chain</span>
                  <span className="font-mono-num text-(--accent)">{liveRefMatch.primaryDimension}</span>
                </div>
                <div className="mt-1.5 text-[11px] text-(--text)">
                  {liveRefMatch.projects
                    .slice(0, 3)
                    .map((p) => `${p.engineFamily.replace('_', '/').toUpperCase()} (${p.matchedScore}%)`)
                    .join(' · ')}
                </div>
                <div className="mt-1 text-[11px] text-(--muted)">
                  Top 50 Refs: {top50Match.slice(0, 3).map((m) => m.engine.name).join(' · ')}
                </div>
                <div className="mt-1 text-[11px] text-(--muted)">
                  Assets ({liveRefMatch.assets.length}):{' '}
                  {liveRefMatch.assets
                    .slice(0, 3)
                    .map((a) => `${a.dimension.toUpperCase()} ${a.engineFamily.toUpperCase()}`)
                    .join(' · ')}{' '}
                  · Dubbing: {dubbingCheck.required ? 'Conditional ON' : 'SFX/BGM Only'}
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Pustaka User & Pustaka Umum Showcase */}
        <section className="mt-8 rounded-2xl border border-(--border) bg-(--surface) p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border) pb-3">
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-(--text) sm:text-base">
                Pustaka Game (User &amp; Publik)
              </h2>
              <p className="text-xs text-(--muted)">
                Multi-engine forged projects with compiled GDD, HUD, AI, IO &amp; Itel A70 auto-optimization
              </p>
            </div>
            <div className="flex items-center gap-2" role="tablist" aria-label="Game Library Scope">
              <button
                type="button"
                role="tab"
                aria-selected={libraryTab === 'user'}
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  setLibraryTab('user');
                }}
                className={`touch-btn whitespace-nowrap shrink-0 rounded-xl border px-3 text-xs font-bold transition ${
                  libraryTab === 'user'
                    ? 'border-(--accent) bg-(--accent) text-(--accent-ink)'
                    : 'border-(--border) bg-(--surface-2) text-(--text)'
                }`}
              >
                Pustaka User ({userLibrary.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={libraryTab === 'public'}
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  setLibraryTab('public');
                }}
                className={`touch-btn inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                  libraryTab === 'public'
                    ? 'border-(--accent) bg-(--accent) text-(--accent-ink)'
                    : 'border-(--border) bg-(--surface-2) text-(--text)'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Pustaka Umum ({publicLibrary.length})</span>
              </button>
            </div>
          </div>

          {(() => {
            const activeList = libraryTab === 'user' ? userLibrary : publicLibrary;
            if (activeList.length === 0) {
              return (
                <div className="mt-4 rounded-xl border border-dashed border-(--border) p-6 text-center text-xs text-(--muted)">
                  Belum ada game di Pustaka User. Klik Generate Game di atas untuk menyusun GDD, optimasi otomatis, dan menyimpan game Anda.
                </div>
              );
            }
            return (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {activeList.map((entry) => {
                  const isExpanded = expandedGddId === entry.id;
                  return (
                    <article
                      key={entry.id}
                      className="flex flex-col justify-between rounded-xl border border-(--border) bg-(--surface-2) p-3.5"
                    >
                      <div>
                        <GameCoverThumb entry={entry} customPalettes={customPalettes} styleOverrides={styleOverrides} />
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-extrabold leading-snug text-(--text)">{entry.title}</h3>
                          <span className="font-mono-num shrink-0 text-[11px] font-bold text-emerald-400">
                            Opt {entry.gdd.optimization.optimizationScore}%
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] font-semibold uppercase text-(--accent)">
                          {entry.primaryEngine.replace('_', '/')} · {entry.gdd.primaryDimension} · {entry.genreId} · {entry.styleId}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-(--muted)">
                          {entry.prompt}
                        </p>
                      </div>

                      {isExpanded && (
                        <div className="mt-3 space-y-1.5 rounded-lg border border-(--border) bg-(--surface) p-2.5 text-[11px] text-(--muted)">
                          <div className="font-bold text-(--text)">GDD Core Loop</div>
                          <div>{entry.gdd.coreLoop}</div>
                          {entry.directorPlan && (
                            <>
                              <div>
                                <strong className="text-(--text)">Director:</strong> {entry.directorPlan.directorPersona}
                              </div>
                              <div>
                                <strong className="text-(--text)">Story &amp; Twist:</strong> {entry.directorPlan.storyPlot}
                              </div>
                              <div>
                                <strong className="text-(--text)">VFX &amp; Dubbing:</strong> {entry.directorPlan.vfxShader.name} ·{' '}
                                {entry.directorPlan.dubbingRequired ? 'Dubbing Enabled' : 'No Dubbing Needed'}
                              </div>
                            </>
                          )}
                          <div>
                            <strong className="text-(--text)">HUD &amp; AI:</strong> {entry.gdd.hudSpec.layoutPreset} ·{' '}
                            {entry.gdd.aiSpec.companionAi}
                          </div>
                          <div>
                            <strong className="text-(--text)">Budget:</strong> {entry.gdd.optimization.afterDrawCalls} DC ·{' '}
                            {entry.gdd.optimization.afterHeroTris} tris · PAK1 -{entry.gdd.optimization.pakCompressionPct}%
                          </div>
                          {typeof entry.cartridgeSizeBytes === 'number' && (
                            <div className="font-mono-num text-sky-300">
                              <strong className="text-(--text)">Cartridge:</strong> MGC2 ({entry.cartridgeSizeBytes} B) + MASM
                            </div>
                          )}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-1.5 pt-2 border-t border-(--border)">
                        <button
                          type="button"
                          aria-label={`Play ${entry.title}`}
                          onClick={() => {
                            soundEngine.playSfx('ui_click');
                            onLaunchPublishedGame(entry);
                          }}
                          className="touch-btn inline-flex flex-1 whitespace-nowrap shrink-0 items-center justify-center gap-1.5 rounded-lg bg-(--accent) px-3 text-xs font-extrabold text-(--accent-ink)"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Play</span>
                        </button>
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          aria-label={`Inspect GDD ${entry.title}`}
                          onClick={() => setExpandedGddId(isExpanded ? null : entry.id)}
                          className="touch-btn inline-flex whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 text-xs font-bold text-(--text)"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>GDD</span>
                        </button>
                        {libraryTab === 'user' && entry.visibility !== 'public' && (
                          <button
                            type="button"
                            aria-label={`Publish ${entry.title}`}
                            onClick={() => {
                              soundEngine.playSfx('ui_click');
                              onPublishToPublic(entry);
                            }}
                            className="touch-btn inline-flex whitespace-nowrap shrink-0 items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 text-xs font-bold text-emerald-400"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Publish</span>
                          </button>
                        )}
                        {libraryTab === 'user' && (
                          <button
                            type="button"
                            aria-label={`Delete ${entry.title}`}
                            onClick={() => onDeleteUserGame(entry.id)}
                            className="touch-btn inline-flex whitespace-nowrap shrink-0 items-center justify-center rounded-lg border border-(--border) bg-(--surface) px-2.5 text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            );
          })()}
        </section>
      </main>
    </div>
  );
}

