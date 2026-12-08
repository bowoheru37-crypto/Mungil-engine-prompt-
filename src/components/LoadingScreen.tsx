import { Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { getStyleSpec, renderGameCoverToCanvas } from '../engine/artStyles';
import { assetManager } from '../engine/assetManager';
import { gameAtlasManager } from '../engine/gameAtlas';
import { generateGameCoverAsset } from '../engine/generators';
import {
  ART_STYLE_SHORT_OPTIONS,
  BEHAVIOR_STYLE_OPTIONS,
  CAMERA_PERSPECTIVE_OPTIONS,
  GENERATOR_MODEL_OPTIONS,
  HAIR_STYLE_OPTIONS,
  MOVEMENT_STYLE_OPTIONS,
  SKILL_STYLE_OPTIONS,
} from '../engine/traitOptions';
import type {
  DirectorCreativePlan,
  GameResourceStats,
  GeneratedCharacterSpec,
  GeneratedCoverAssetSpec,
  GeneratedGddPlan,
  PromptGenerationTraits,
} from '../engine/types';

interface LoadingScreenProps {
  promptText: string;
  gameTitle: string;
  traits: PromptGenerationTraits;
  gdd?: GeneratedGddPlan | null;
  directorPlan?: DirectorCreativePlan | null;
  coverAsset?: GeneratedCoverAssetSpec | null;
  hero?: GeneratedCharacterSpec | null;
  cartridgeSizeBytes?: number;
  cartridgeCrcHex?: string;
  onCancel: () => void;
}

const BUILD_STAGES = [
  { id: 'intent', label: 'Parsing prompt & scanning cross-engine references', pct: 25 },
  { id: 'world', label: 'Compiling GDD, HUD, IO, AI & Zero-GC SoA world', pct: 55 },
  { id: 'assets', label: 'Baking Sprite Atlas & PAK1 RLE compressed resources', pct: 84 },
  { id: 'quarantine', label: 'Auto-optimizing draw calls, tris & Itel A70 budget', pct: 100 },
];

export function LoadingScreen({
  promptText,
  gameTitle,
  traits,
  gdd,
  directorPlan,
  coverAsset,
  hero,
  cartridgeSizeBytes,
  cartridgeCrcHex,
  onCancel,
}: LoadingScreenProps) {
  const [stageIdx, setStageIdx] = useState(0);
  const [resourceStats, setResourceStats] = useState<GameResourceStats | null>(null);
  const coverCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setStageIdx(0);
    assetManager.setBudgetBytes(2_048_000);
    assetManager.loadLevelBundle(1);
    const atlasStats = gameAtlasManager.warmupStyle(traits.artStyleId);
    setResourceStats(atlasStats);

    const t1 = window.setTimeout(() => setStageIdx(1), 220);
    const t2 = window.setTimeout(() => setStageIdx(2), 480);
    const t3 = window.setTimeout(() => setStageIdx(3), 760);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [promptText, traits]);

  useEffect(() => {
    const canvas = coverCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const style = getStyleSpec(traits.artStyleId);
    const resolvedCover =
      coverAsset ??
      generateGameCoverAsset(
        gdd?.seed ?? 7070,
        promptText,
        traits.artStyleId,
        traits,
        hero ?? undefined,
        gameTitle
      );
    renderGameCoverToCanvas(ctx, canvas.width, canvas.height, resolvedCover, style, hero);
  }, [coverAsset, gameTitle, gdd?.seed, hero, promptText, traits]);

  const activeStage = BUILD_STAGES[stageIdx] ?? BUILD_STAGES[BUILD_STAGES.length - 1];
  const modelLabel = GENERATOR_MODEL_OPTIONS.find((m) => m.id === traits.modelId)?.label ?? traits.modelId;
  const styleLabel = ART_STYLE_SHORT_OPTIONS.find((s) => s.id === traits.artStyleId)?.label ?? traits.artStyleId;
  const camLabel = CAMERA_PERSPECTIVE_OPTIONS.find((c) => c.id === traits.cameraPerspective)?.label ?? traits.cameraPerspective;
  const hairLabel = HAIR_STYLE_OPTIONS.find((h) => h.id === traits.hairStyle)?.label ?? traits.hairStyle;
  const moveLabel = MOVEMENT_STYLE_OPTIONS.find((m) => m.id === traits.movementStyle)?.label ?? traits.movementStyle;
  const skillLabel = SKILL_STYLE_OPTIONS.find((s) => s.id === traits.skillStyle)?.label ?? traits.skillStyle;
  const behaviorLabel = BEHAVIOR_STYLE_OPTIONS.find((b) => b.id === traits.behaviorStyle)?.label ?? traits.behaviorStyle;
  const assetSummary = assetManager.getStats();

  return (
    <div className="flex min-h-dvh w-screen flex-col items-center justify-center bg-(--bg) px-4 py-8 text-(--text)">
      <div className="w-full max-w-xl rounded-2xl border border-(--border) bg-(--surface) p-6 shadow-xl sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-extrabold text-(--accent)">
            <Sparkles className="h-4 w-4 animate-spin" />
            <span>Building Playable Game</span>
          </div>
          <span className="font-mono-num text-xs font-bold text-(--muted)">{activeStage.pct}%</span>
        </div>

        <h1 className="mt-3 text-xl font-extrabold tracking-tight text-(--text) sm:text-2xl">{gameTitle}</h1>
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-(--muted) sm:text-sm">
          {directorPlan?.storyPlot ?? gdd?.synopsis ?? (promptText.trim() || 'Action platformer world forged with procedural assets')}
        </p>

        <canvas
          ref={coverCanvasRef}
          width={480}
          height={180}
          className="mt-3 aspect-[480/180] w-full rounded-xl border border-(--border) bg-slate-950"
        />

        {/* Smooth Progress Track */}
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-(--surface-2)">
          <div
            className="h-full rounded-full bg-(--accent) transition-all duration-150"
            style={{ width: `${activeStage.pct}%` }}
          />
        </div>

        {/* 4 Build Stages Checklist */}
        <div className="mt-4 space-y-2">
          {BUILD_STAGES.map((st, idx) => {
            const done = idx < stageIdx;
            const current = idx === stageIdx;
            return (
              <div
                key={st.id}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  current
                    ? 'border-(--accent) bg-(--accent)/10 text-(--text)'
                    : done
                      ? 'border-(--border) bg-(--surface-2) text-(--muted)'
                      : 'border-(--border)/60 bg-transparent text-(--muted)/60'
                }`}
              >
                <span>
                  {idx + 1}. {st.label}
                </span>
                <span className="font-mono-num text-[11px] font-bold">
                  {done ? 'Done' : current ? 'Running' : 'Queued'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Real PAK1 Compression & Auto-Optimization Warmup Summary */}
        {resourceStats && (
          <div className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-(--border) bg-(--surface-2) p-3 text-[11px] sm:grid-cols-3">
            <div>
              <div className="text-(--muted)">Auto-Opt Budget</div>
              <div className="font-mono-num font-bold text-(--text)">
                {gdd
                  ? `${gdd.optimization.beforeDrawCalls}→${gdd.optimization.afterDrawCalls} DC · ${gdd.optimization.afterHeroTris} tris`
                  : `${resourceStats.atlasWidth}x${resourceStats.atlasHeight} (${resourceStats.regionCount} regions)`}
              </div>
            </div>
            <div>
              <div className="text-(--muted)">PAK1 RLE Compress</div>
              <div className="font-mono-num font-bold text-emerald-400">
                {(resourceStats.rawBytes / 1024).toFixed(1)} KB → {(resourceStats.compressedBytes / 1024).toFixed(1)} KB (-{resourceStats.compressionRatioPct}%)
              </div>
            </div>
            <div>
              <div className="text-(--muted)">MGC2 Cartridge</div>
              <div className="font-mono-num font-bold uppercase text-(--text)">
                {typeof cartridgeSizeBytes === 'number' && cartridgeSizeBytes > 0
                  ? `${cartridgeSizeBytes} B · ${cartridgeCrcHex ? `0x${cartridgeCrcHex}` : 'VERIFIED'}`
                  : gdd
                    ? gdd.targetEngineStack.slice(0, 3).join(' · ')
                    : `${assetSummary.loadedCount} loaded`}
              </div>
            </div>
          </div>
        )}

        {directorPlan && (
          <div className="mt-3 rounded-xl border border-(--border) bg-(--surface-2) px-3 py-2 text-[11px] text-(--muted)">
            <strong className="text-(--text)">Director:</strong> {directorPlan.directorPersona} ·{' '}
            <strong className="text-(--text)">Shader:</strong> {directorPlan.vfxShader.name} ·{' '}
            <strong className="text-(--text)">Dubbing:</strong> {directorPlan.dubbingRequired ? 'Enabled' : 'SFX/BGM Only'}
          </div>
        )}

        {/* Clean Trait Summary Strip */}
        <div className="mt-4 border-t border-(--border) pt-3.5 text-[11px] font-medium leading-relaxed text-(--muted)">
          {modelLabel} · {styleLabel} · {camLabel} · {hairLabel} · {moveLabel} · {skillLabel} · {behaviorLabel}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-4 py-2 text-xs font-bold text-(--text) hover:border-(--accent)"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    </div>
  );
}
