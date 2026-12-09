import { Check, Cpu, FileCode2, Layers, Play, Sparkles, Upload, Wand2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { soundEngine } from '../../engine/audio';
import { GENRE_TEMPLATES } from '../../engine/catalogs';
import { compileCustomFeaturePrompt } from '../../engine/gameForgePipeline';
import { FANTASY_VFX_SHADER_PRESETS } from '../../engine/mediaProcessors';
import { parseTop50EngineProject, searchTop50EngineReferences, TOP_50_GAME_ENGINES } from '../../engine/top50Engines';
import {
  ART_STYLE_SHORT_OPTIONS,
  CAMERA_PERSPECTIVE_OPTIONS,
  MOVEMENT_STYLE_OPTIONS,
  SKILL_STYLE_OPTIONS,
} from '../../engine/traitOptions';
import type {
  ArtStyleId,
  CustomFeatureModuleResult,
  EventSheetRule,
  FantasyVfxShaderSpec,
  GenreTemplate,
  ImportedTop50Project,
  PhysicsMode,
  PromptGenerationTraits,
  RenderMode,
} from '../../engine/types';

interface EditorManualWizardProps {
  gameName: string;
  setGameName: (v: string) => void;
  promptText: string;
  setPromptText: (v: string) => void;
  activeGenreId: string;
  onSelectGenre: (genre: GenreTemplate) => void;
  traits: PromptGenerationTraits;
  onUpdateTraits: (next: PromptGenerationTraits) => void;
  renderMode: RenderMode;
  setRenderMode: (m: RenderMode) => void;
  physicsMode: PhysicsMode;
  setPhysicsMode: (p: PhysicsMode) => void;
  speedMul: number;
  setSpeedMul: (v: number) => void;
  gravityMul: number;
  setGravityMul: (v: number) => void;
  activeVfxShader: FantasyVfxShaderSpec;
  onSelectVfxShader: (shader: FantasyVfxShaderSpec) => void;
  dubbingEnabled: boolean;
  setDubbingEnabled: (v: boolean) => void;
  onApplyCustomModule: (mod: CustomFeatureModuleResult, extraRules: EventSheetRule[]) => void;
  onSwitchTab: (tab: 'image' | 'music' | 'video') => void;
  onLaunchGame: () => void;
}

export function EditorManualWizard({
  gameName,
  setGameName,
  promptText,
  setPromptText,
  activeGenreId,
  onSelectGenre,
  traits,
  onUpdateTraits,
  renderMode,
  setRenderMode,
  physicsMode,
  setPhysicsMode,
  speedMul,
  setSpeedMul,
  gravityMul,
  setGravityMul,
  activeVfxShader,
  onSelectVfxShader,
  dubbingEnabled,
  setDubbingEnabled,
  onApplyCustomModule,
  onSwitchTab,
  onLaunchGame,
}: EditorManualWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [engineQuery, setEngineQuery] = useState('');
  const [importedProject, setImportedProject] = useState<ImportedTop50Project | null>(null);
  const [customReq, setCustomReq] = useState('');
  const [customResult, setCustomResult] = useState<CustomFeatureModuleResult | null>(null);
  const [compilingCustom, setCompilingCustom] = useState(false);

  const filteredEngines = useMemo(() => {
    const q = engineQuery.trim().toLowerCase();
    if (!q) return searchTop50EngineReferences(promptText, traits).map((x) => x.engine);
    return TOP_50_GAME_ENGINES.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.projectExtensions.some((ext) => ext.toLowerCase().includes(q))
    ).slice(0, 8);
  }, [engineQuery, promptText, traits]);

  const handleProjectUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const parsed = parseTop50EngineProject(file.name, text);
      setImportedProject(parsed);
      if (parsed.ok) {
        setGameName(parsed.projectTitle);
        setRenderMode(parsed.dimension === '3D' ? '3D Ringan' : parsed.dimension === '2D' ? '2D' : '2.5D');
        setSpeedMul(parsed.recommendedSpeedMul);
        setGravityMul(parsed.recommendedGravityMul);
        const g = GENRE_TEMPLATES.find((x) => x.id === parsed.genreId);
        if (g) onSelectGenre(g);
        onUpdateTraits({ ...traits, artStyleId: parsed.styleId });
        if (parsed.genreId === 'visual_novel' || parsed.genreId === 'rpg') {
          setDubbingEnabled(true);
        }
        soundEngine.playSfx('settings_save');
      } else {
        soundEngine.playSfx('ui_error');
      }
    };
    reader.readAsText(file);
  };

  const handleCompileCustomFeature = async () => {
    const clean = customReq.trim();
    if (!clean) return;
    soundEngine.playSfx('ui_click');
    setCompilingCustom(true);

    // Immediate offline deterministic compilation & injection so mobile UX never stalls
    let compiled = compileCustomFeaturePrompt(clean, traits);
    setCustomResult(compiled);
    onApplyCustomModule(compiled, compiled.rules);
    if (compiled.shaderId) {
      const matchedShader = FANTASY_VFX_SHADER_PRESETS.find((s) => s.id === compiled.shaderId);
      if (matchedShader) onSelectVfxShader(matchedShader);
    }

    // Optional server Gemini enhancement with 4s timeout
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const resp = await fetch('/api/ai/custom-module', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MungilEngineV7' },
        body: JSON.stringify({ requestText: clean, artStyleId: traits.artStyleId }),
        signal: controller.signal,
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          ok?: boolean;
          module?: {
            moduleTitle?: string;
            summary?: string;
            speedMulDelta?: number;
            gravityMulDelta?: number;
            shaderId?: string;
            dubbingEnabled?: boolean;
            bytecodeLines?: string[];
          };
        };
        if (json.ok && json.module) {
          const m = json.module;
          compiled = {
            ...compiled,
            moduleTitle: m.moduleTitle || compiled.moduleTitle,
            summary: m.summary || compiled.summary,
            speedMulDelta:
              typeof m.speedMulDelta === 'number' && Number.isFinite(m.speedMulDelta)
                ? Math.max(-0.35, Math.min(0.5, m.speedMulDelta))
                : compiled.speedMulDelta,
            gravityMulDelta:
              typeof m.gravityMulDelta === 'number' && Number.isFinite(m.gravityMulDelta)
                ? Math.max(-0.5, Math.min(0.5, m.gravityMulDelta))
                : compiled.gravityMulDelta,
            shaderId: m.shaderId || compiled.shaderId,
            dubbingEnabled: typeof m.dubbingEnabled === 'boolean' ? m.dubbingEnabled : compiled.dubbingEnabled,
            bytecodeScript:
              Array.isArray(m.bytecodeLines) && m.bytecodeLines.length > 0
                ? m.bytecodeLines.join('\n')
                : compiled.bytecodeScript,
            aiGenerated: true,
          };
          setCustomResult(compiled);
          onApplyCustomModule(compiled, compiled.rules);
          if (compiled.shaderId) {
            const matchedShader = FANTASY_VFX_SHADER_PRESETS.find((s) => s.id === compiled.shaderId);
            if (matchedShader) onSelectVfxShader(matchedShader);
          }
        }
      }
    } catch {
      // keep clean local deterministic module already applied above
    } finally {
      clearTimeout(timer);
      setCompilingCustom(false);
    }

    soundEngine.playSfx('settings_save');
  };

  const steps = [
    { id: 1 as const, label: '1. Core & Import' },
    { id: 2 as const, label: '2. Visual & 3D' },
    { id: 3 as const, label: '3. Audio & VFX' },
    { id: 4 as const, label: '4. AI Extender' },
  ];

  return (
    <div className="space-y-4">
      {/* Compact Wizard Stepper Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-(--border) bg-(--surface) p-3">
        <div className="flex flex-wrap gap-1.5">
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_tab');
                setStep(s.id);
              }}
              className={`touch-btn inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold transition ${
                step === s.id
                  ? 'bg-(--accent) text-(--accent-ink)'
                  : step > s.id
                    ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                    : 'border border-(--border) bg-(--surface-2) text-(--text)'
              }`}
            >
              {step > s.id && <Check className="h-3.5 w-3.5" />}
              <span>{s.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playSfx('ui_click');
            onLaunchGame();
          }}
          className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-slate-950"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Play Now</span>
        </button>
      </div>

      {/* Step 1: Core Setup & Top 50 Engine Importer */}
      {step === 1 && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-7">
            <h2 className="text-sm font-extrabold text-(--text)">Step 1 · Core Game Identity &amp; Physics</h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Game Title</span>
                <input
                  type="text"
                  value={gameName}
                  onChange={(e) => setGameName(e.target.value)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Genre Template</span>
                <select
                  value={activeGenreId}
                  onChange={(e) => {
                    const g = GENRE_TEMPLATES.find((x) => x.id === e.target.value);
                    if (g) onSelectGenre(g);
                  }}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                >
                  {GENRE_TEMPLATES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.renderMode})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Render Dimension</span>
                <select
                  value={renderMode}
                  onChange={(e) => setRenderMode(e.target.value as RenderMode)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                >
                  <option value="2D">2D Crisp Canvas</option>
                  <option value="2.5D">2.5D Parallax Stack</option>
                  <option value="3D Ringan">3D Ringan (Three.js WebGL2)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Physics Engine Mode</span>
                <select
                  value={physicsMode}
                  onChange={(e) => setPhysicsMode(e.target.value as PhysicsMode)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
                >
                  <option value="Arcade">Arcade Snappy</option>
                  <option value="Realistis">Realistis Momentum</option>
                  <option value="Zero-G">Zero-G Floating</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Design Brief / Notes</span>
              <textarea
                rows={2}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                className="w-full resize-none rounded-xl border border-(--border) bg-(--surface-2) p-2.5 text-xs text-(--text)"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="touch-btn rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)"
              >
                Next: Visual &amp; 3D →
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-(--muted)">
                Import Top 50 Engine Project
              </h3>
              <span className="font-mono-num text-[11px] font-bold text-(--accent)">50 Engines</span>
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-(--border) bg-(--surface-2) p-3 text-xs font-bold text-(--text) hover:border-(--accent)">
              <Upload className="h-4 w-4 text-(--accent)" />
              <span>Upload .godot / .unity / .uproject / .yyp / .gdevelop.json / .def / .rpy / .p8</span>
              <input
                type="file"
                accept=".godot,.tscn,.unity,.prefab,.uproject,.json,.yyp,.c3proj,.def,.cns,.rpy,.p8,.tic,.babylon,.ron,.mungil.json"
                onChange={handleProjectUpload}
                className="hidden"
              />
            </label>

            {importedProject && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px]">
                <div className="font-extrabold text-emerald-400">
                  {importedProject.engineName} · {importedProject.projectTitle}
                </div>
                <div className="mt-1 text-(--text)">
                  {importedProject.dimension} · {importedProject.genreId} · {importedProject.entitiesCount} entities
                </div>
                {importedProject.notes[0] && <div className="mt-0.5 text-(--muted)">{importedProject.notes[0]}</div>}
              </div>
            )}

            <input
              type="text"
              value={engineQuery}
              onChange={(e) => setEngineQuery(e.target.value)}
              placeholder="Search 50 engines (Godot, Unity, MUGEN, PICO-8...)"
              className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs text-(--text)"
            />

            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {filteredEngines.map((eng) => (
                <div
                  key={eng.id}
                  className="flex items-center justify-between rounded-lg border border-(--border) bg-(--surface-2) px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <span className="font-bold text-(--text)">#{eng.rank} {eng.name}</span>
                    <span className="ml-1.5 text-(--muted)">{eng.projectExtensions.slice(0, 2).join(' ')}</span>
                  </div>
                  <span className="font-mono-num text-[10px] font-bold text-(--accent)">
                    {eng.dimensions.join('/')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Visual, Art Style & 3D Asset */}
      {step === 2 && (
        <div className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-(--text)">Step 2 · Visual Style, Camera &amp; Assets</h2>
            <button
              type="button"
              onClick={() => onSwitchTab('image')}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--accent)"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Open Image &amp; 3D Studio</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Art Style (12 Modes)</span>
              <select
                value={traits.artStyleId}
                onChange={(e) => onUpdateTraits({ ...traits, artStyleId: e.target.value as ArtStyleId })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
              >
                {ART_STYLE_SHORT_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Camera Perspective</span>
              <select
                value={traits.cameraPerspective}
                onChange={(e) =>
                  onUpdateTraits({ ...traits, cameraPerspective: e.target.value as PromptGenerationTraits['cameraPerspective'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
              >
                {CAMERA_PERSPECTIVE_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Hero Movement</span>
              <select
                value={traits.movementStyle}
                onChange={(e) =>
                  onUpdateTraits({ ...traits, movementStyle: e.target.value as PromptGenerationTraits['movementStyle'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
              >
                {MOVEMENT_STYLE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Primary Skill</span>
              <select
                value={traits.skillStyle}
                onChange={(e) =>
                  onUpdateTraits({ ...traits, skillStyle: e.target.value as PromptGenerationTraits['skillStyle'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
              >
                {SKILL_STYLE_OPTIONS.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => setStep(1)} className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-4 text-xs font-bold">
              ← Back
            </button>
            <button type="button" onClick={() => setStep(3)} className="touch-btn rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)">
              Next: Audio &amp; VFX →
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Audio, Conditional Dubbing & Fantasy VFX Shaders */}
      {step === 3 && (
        <div className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-(--text)">Step 3 · Gameplay Tuning, Audio &amp; Fantasy VFX Shaders</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onSwitchTab('music')}
                className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--accent)"
              >
                Audio / OGG / MP3
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('video')}
                className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--accent)"
              >
                Video / MP4 / VFX
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] font-bold text-(--muted)">
                <span>Hero Speed Multiplier</span>
                <span className="font-mono-num text-(--text)">{speedMul.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={speedMul}
                onChange={(e) => setSpeedMul(Number(e.target.value))}
                className="w-full accent-(--accent)"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] font-bold text-(--muted)">
                <span>Gravity Multiplier</span>
                <span className="font-mono-num text-(--text)">{gravityMul.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.6}
                step={0.05}
                value={gravityMul}
                onChange={(e) => setGravityMul(Number(e.target.value))}
                className="w-full accent-(--accent)"
              />
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {FANTASY_VFX_SHADER_PRESETS.map((fx) => {
              const active = activeVfxShader.id === fx.id;
              return (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('ui_toggle');
                    onSelectVfxShader(fx);
                  }}
                  className={`rounded-xl border p-3 text-left transition ${
                    active ? 'border-(--accent) bg-(--accent)/12' : 'border-(--border) bg-(--surface-2)'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-(--text)">{fx.name}</span>
                    <span
                      className="inline-block h-3 w-3 rounded-full"
                      style={{ backgroundColor: fx.primaryColor }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-(--muted)">{fx.description}</div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--surface-2) p-3">
            <div>
              <div className="text-xs font-bold text-(--text)">Conditional Gameplay Dubbing</div>
              <div className="text-[11px] text-(--muted)">
                Enable character voice/subtitles when gameplay design includes story or boss cues.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDubbingEnabled(!dubbingEnabled)}
              className={`touch-btn rounded-xl px-4 text-xs font-extrabold ${
                dubbingEnabled ? 'bg-emerald-500 text-slate-950' : 'border border-(--border) bg-(--surface) text-(--text)'
              }`}
            >
              {dubbingEnabled ? 'Dubbing: ON' : 'Dubbing: OFF'}
            </button>
          </div>

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => setStep(2)} className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-4 text-xs font-bold">
              ← Back
            </button>
            <button type="button" onClick={() => setStep(4)} className="touch-btn rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)">
              Next: Custom AI Feature →
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Custom Feature AI Prompt Extender */}
      {step === 4 && (
        <div className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-4">
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-(--accent)" />
            <h2 className="text-sm font-extrabold text-(--text)">
              Step 4 · Butuh Fitur / Modul Khusus? (AI Prompt Feature Extender)
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-(--muted)">
            If you need any specialized gameplay rule, physics behavior, shader, or boss mechanic not covered in the standard steps, write it below — AI compiles it into Mungil Bytecode &amp; Event Rules live.
          </p>

          <textarea
            rows={3}
            value={customReq}
            onChange={(e) => setCustomReq(e.target.value)}
            placeholder="Example: Add moon low-gravity jumps, turbo dash speed burst, fire meteor shader, and low HP auto-heal pulse..."
            className="w-full rounded-xl border border-(--border) bg-(--surface-2) p-3 text-xs text-(--text) outline-none focus:border-(--accent)"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={compilingCustom || !customReq.trim()}
              onClick={() => void handleCompileCustomFeature()}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink) disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{compilingCustom ? 'Compiling Feature...' : 'Compile & Inject Feature'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStep(3)}
              className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-4 text-xs font-bold text-(--text)"
            >
              ← Back
            </button>
          </div>

          {customResult && (
            <div className="grid gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs sm:grid-cols-2">
              <div>
                <div className="flex items-center gap-1.5 font-extrabold text-emerald-400">
                  <Cpu className="h-3.5 w-3.5" />
                  <span>{customResult.moduleTitle} {customResult.aiGenerated ? '(Gemini AI)' : '(Local Compiler)'}</span>
                </div>
                <p className="mt-1 text-(--text)">{customResult.summary}</p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-bold text-(--muted)">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>Compiled Bytecode</span>
                </div>
                <pre className="mt-1 rounded-lg bg-slate-950 p-2 font-mono text-[11px] text-emerald-300">
                  {customResult.bytecodeScript}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
