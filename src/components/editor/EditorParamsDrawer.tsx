import { CheckCircle2, Database, Download, FileJson, Package, Play, ShieldCheck, Sliders, Trash2, Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { soundEngine } from '../../engine/audio';
import {
  autoRepairProjectQuarantine,
  buildAssetMetadataPayload,
  buildLibraryMetadataBundle,
  encodePakArchive,
  parseGamePromptIntentV2,
  validateProjectQuarantine,
} from '../../engine/binaryFoundation';
import { compileGameToMgc2, decodeMgc2Cartridge, disassembleMgc2ToAsm } from '../../engine/cartridgeMgc2';
import { compileBlueprintToMbin2 } from '../../engine/mbin2Compiler';
import { compileGameProductionPackage } from '../../engine/productionCompiler';
import { generateCompleteGameBlueprint } from '../../engine/generators';
import {
  ART_STYLE_SHORT_OPTIONS,
  BEHAVIOR_STYLE_OPTIONS,
  CAMERA_PERSPECTIVE_OPTIONS,
  GENERATOR_MODEL_OPTIONS,
  HAIR_STYLE_OPTIONS,
  MOVEMENT_STYLE_OPTIONS,
  SKILL_STYLE_OPTIONS,
} from '../../engine/traitOptions';
import { createLevelWorld, getWorldLevelDef } from '../../engine/gameSimulation';
import { ENGINE_ECOSYSTEM_PROFILES } from '../../engine/githubConnectors';
import { exportSceneForEngineFamily, githubSyncService } from '../../engine/githubSyncService';
import type {
  AiPlayMode,
  ArtStyleId,
  AudiovisualAssetItem,
  DeviceProfile,
  DeviceTierId,
  EngineFamilyId,
  GeneratedCharacterSpec,
  GeneratedGddPlan,
  GeneratedTrackSpec,
  PhysicsMode,
  PromptGenerationTraits,
  RenderMode,
  TouchControlConfig,
  WeatherKind,
} from '../../engine/types';

type DrawerSubView = 'params' | 'library' | 'binary';

interface EditorParamsDrawerProps {
  gameName: string;
  setGameName: (v: string) => void;
  promptText: string;
  setPromptText: (v: string) => void;
  traits: PromptGenerationTraits;
  setTraits: (next: PromptGenerationTraits) => void;
  activeLevel: 1 | 2 | 3;
  setActiveLevel: (lvl: 1 | 2 | 3) => void;
  renderMode: RenderMode;
  setRenderMode: (m: RenderMode) => void;
  physicsMode: PhysicsMode;
  setPhysicsMode: (p: PhysicsMode) => void;
  weather: WeatherKind;
  setWeather: (w: WeatherKind) => void;
  requestedTier: DeviceTierId;
  onChangeTier: (tier: DeviceTierId) => void;
  deviceProfile: DeviceProfile;
  aiMode: AiPlayMode;
  setAiMode: (m: AiPlayMode) => void;
  physicsDebug: boolean;
  setPhysicsDebug: (v: boolean) => void;
  touchConfig: TouchControlConfig;
  setTouchConfig: (c: TouchControlConfig) => void;
  audiovisualLibrary: AudiovisualAssetItem[];
  onRemoveLibraryItem: (id: string) => void;
  onApplyCharacter: (char: GeneratedCharacterSpec) => void;
  onApplyBgmTrack: (track: GeneratedTrackSpec) => void;
  activeGdd?: GeneratedGddPlan | null;
  cartridgeMgc2?: { bytes: Uint8Array; asm: string; crcHex: string } | null;
  onApplyCartridgeAsm?: (asmSource: string) => { ok: boolean; bytesLen?: number; crcHex?: string; error?: string };
  onPublishToPublic?: () => void;
}

function slugifyFilename(input: string, fallback: string): string {
  return (input || fallback).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || fallback;
}

function triggerDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function downloadPak(filename: string, bytes: Uint8Array) {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  triggerDownload(filename, new Blob([safeCopy], { type: 'application/octet-stream' }));
}

function downloadJsonFile(filename: string, jsonText: string) {
  triggerDownload(filename, new Blob([jsonText], { type: 'application/json' }));
}

export function EditorParamsDrawer({
  gameName,
  setGameName,
  promptText,
  setPromptText,
  traits,
  setTraits,
  activeLevel,
  setActiveLevel,
  renderMode,
  setRenderMode,
  physicsMode,
  setPhysicsMode,
  weather,
  setWeather,
  requestedTier,
  onChangeTier,
  deviceProfile,
  aiMode,
  setAiMode,
  physicsDebug,
  setPhysicsDebug,
  touchConfig,
  setTouchConfig,
  audiovisualLibrary,
  onRemoveLibraryItem,
  onApplyCharacter,
  onApplyBgmTrack,
  activeGdd,
  cartridgeMgc2,
  onApplyCartridgeAsm,
  onPublishToPublic,
}: EditorParamsDrawerProps) {
  const [view, setView] = useState<DrawerSubView>('params');
  const [libFilter, setLibFilter] = useState<'all' | 'image' | 'music' | 'video'>('all');
  const [exportEngine, setExportEngine] = useState<EngineFamilyId>('unity');
  const [githubRepo, setGithubRepo] = useState('bowoheru37-crypto/MungilEngine');
  const [githubBranch, setGithubBranch] = useState('main');
  const [githubBusy, setGithubBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const projectSpecV2 = useMemo(() => {
    const parsed = parseGamePromptIntentV2(promptText, traits);
    return { ...parsed, title: gameName };
  }, [gameName, promptText, traits]);

  const activeCartridge = useMemo(() => {
    if (cartridgeMgc2) return cartridgeMgc2;
    const bytes = compileGameToMgc2({
      seed: projectSpecV2.seed || 7070,
      title: gameName || projectSpecV2.title,
      genreId: projectSpecV2.genreId,
      renderMode,
      physicsMode,
      speedMul: 1.0,
      gravityMul: 1.0,
      traits,
      bytecodeScript: projectSpecV2.sacredRules.length ? 'SET 1\nSPAWN 1\nPLAY 1\nEND' : 'SET 1\nEND',
    });
    const dec = decodeMgc2Cartridge(bytes);
    return { bytes, asm: disassembleMgc2ToAsm(bytes), crcHex: dec.payloadCrcHex };
  }, [cartridgeMgc2, gameName, physicsMode, projectSpecV2, renderMode, traits]);

  const [asmDraft, setAsmDraft] = useState(() => activeCartridge.asm);
  useEffect(() => {
    setAsmDraft(activeCartridge.asm);
  }, [activeCartridge.asm]);

  const productionSnapshot = useMemo(() => {
    if (view !== 'binary') return null;
    const bp = {
      ...generateCompleteGameBlueprint(projectSpecV2.seed || 1337, promptText, undefined, traits),
      title: gameName || projectSpecV2.title,
      renderMode,
      physicsMode,
    };
    const pkg = compileGameProductionPackage(promptText, {
      seed: bp.seed,
      traits,
      targetTier: requestedTier === 'auto' ? deviceProfile.activeTier : requestedTier,
    });
    const mbin = compileBlueprintToMbin2(bp);
    return { pkg, mbin };
  }, [deviceProfile.activeTier, gameName, physicsMode, projectSpecV2.seed, projectSpecV2.title, promptText, renderMode, requestedTier, traits, view]);

  const quarantine = useMemo(() => {
    return validateProjectQuarantine(JSON.stringify(projectSpecV2));
  }, [projectSpecV2]);

  const filteredAssets = useMemo(() => {
    if (libFilter === 'all') return audiovisualLibrary;
    return audiovisualLibrary.filter((item) => item.mediaKind === libFilter);
  }, [audiovisualLibrary, libFilter]);

  const handleApplyLibraryItem = (item: AudiovisualAssetItem) => {
    soundEngine.playSfx('ui_click');
    setTraits(item.traits);
    if (item.subKind === 'character' && item.payload) {
      onApplyCharacter(item.payload as GeneratedCharacterSpec);
    } else if (item.subKind === 'bgm' && item.payload) {
      onApplyBgmTrack(item.payload as GeneratedTrackSpec);
    }
    setStatusMsg(`Applied "${item.title}" to active game`);
  };

  const handleExportSingleMetadata = (item: AudiovisualAssetItem) => {
    soundEngine.playSfx('ui_click');
    const payload = buildAssetMetadataPayload(item);
    const jsonText = JSON.stringify(payload, null, 2);
    const filename = `${slugifyFilename(item.title, 'asset')}_${item.subKind}_metadata.json`;
    downloadJsonFile(filename, jsonText);
    setStatusMsg(`Exported Metadata (${payload.schema}) · CRC32 ${payload.crc32} · ${filename}`);
  };

  const handleExportLibraryMetadataBundle = () => {
    if (filteredAssets.length === 0) return;
    soundEngine.playSfx('ui_click');
    const bundle = buildLibraryMetadataBundle(filteredAssets, { gameTitle: gameName, prompt: promptText });
    const jsonText = JSON.stringify(bundle, null, 2);
    const filename = `${slugifyFilename(gameName, 'mungil')}_${libFilter}_metadata_bundle.json`;
    downloadJsonFile(filename, jsonText);
    setStatusMsg(`Exported ${bundle.count} Asset Metadata (${bundle.schema}) · CRC32 ${bundle.crc32}`);
  };

  const handleExportPakArchive = () => {
    soundEngine.playSfx('ui_click');
    const enc = new TextEncoder();
    const entries = [
      { id: 100, data: enc.encode(quarantine.repairedJson) },
      { id: 200, data: enc.encode(JSON.stringify(audiovisualLibrary.slice(0, 12))) },
    ];
    const pak = encodePakArchive(entries);
    downloadPak(`${slugifyFilename(gameName, 'mungil_game')}.pak`, pak);
    setStatusMsg(`Exported PAK1 binary archive (${pak.length} bytes, ${entries.length} TOC entries)`);
  };

  const handleAutoRepair = () => {
    const repaired = autoRepairProjectQuarantine(projectSpecV2);
    if (typeof repaired.title === 'string' && repaired.title) setGameName(repaired.title);
    if (typeof repaired.prompt === 'string' && repaired.prompt) setPromptText(repaired.prompt);
    if (repaired.traits && typeof repaired.traits === 'object') {
      setTraits({ ...traits, ...(repaired.traits as Partial<PromptGenerationTraits>) });
    }
    soundEngine.playSfx('ui_click');
    setStatusMsg('Project spec validated & sanitized cleanly');
  };

  return (
    <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-(--border) pb-3">
        <div className="flex gap-1">
          {(
            [
              { id: 'params', label: 'Parameters', icon: Sliders },
              { id: 'library', label: `Library (${audiovisualLibrary.length})`, icon: Database },
              { id: 'binary', label: 'Binary & Safe', icon: ShieldCheck },
            ] as const
          ).map((tItem) => {
            const Icon = tItem.icon;
            const active = view === tItem.id;
            return (
              <button
                key={tItem.id}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  setView(tItem.id);
                }}
                className={`touch-btn inline-flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition ${
                  active
                    ? 'bg-(--accent) text-(--accent-ink)'
                    : 'bg-(--surface-2) text-(--text) hover:border-(--accent)'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tItem.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {view === 'params' && (
        <div className="space-y-3">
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
            <span className="text-[11px] font-bold text-(--muted)">Shared Prompt</span>
            <textarea
              rows={2}
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              className="w-full resize-none rounded-xl border border-(--border) bg-(--surface-2) p-2.5 text-xs text-(--text)"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Model</span>
              <select
                value={traits.modelId}
                onChange={(e) => setTraits({ ...traits, modelId: e.target.value as PromptGenerationTraits['modelId'] })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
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
                value={traits.artStyleId}
                onChange={(e) => setTraits({ ...traits, artStyleId: e.target.value as ArtStyleId })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
              >
                {ART_STYLE_SHORT_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Camera Angle</span>
              <select
                value={traits.cameraPerspective}
                onChange={(e) =>
                  setTraits({ ...traits, cameraPerspective: e.target.value as PromptGenerationTraits['cameraPerspective'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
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
                value={traits.hairStyle}
                onChange={(e) => setTraits({ ...traits, hairStyle: e.target.value as PromptGenerationTraits['hairStyle'] })}
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
              >
                {HAIR_STYLE_OPTIONS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Movement</span>
              <select
                value={traits.movementStyle}
                onChange={(e) =>
                  setTraits({ ...traits, movementStyle: e.target.value as PromptGenerationTraits['movementStyle'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
              >
                {MOVEMENT_STYLE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-(--muted)">Skill</span>
              <select
                value={traits.skillStyle}
                onChange={(e) =>
                  setTraits({ ...traits, skillStyle: e.target.value as PromptGenerationTraits['skillStyle'] })
                }
                className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
              >
                {SKILL_STYLE_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-(--muted)">Enemy Behavior Style</span>
            <select
              value={traits.behaviorStyle}
              onChange={(e) =>
                setTraits({ ...traits, behaviorStyle: e.target.value as PromptGenerationTraits['behaviorStyle'] })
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

          {/* Runtime Engine Condition Controls */}
          <div className="border-t border-(--border) pt-3">
            <div className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-(--muted)">
              Engine &amp; Device Conditions
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Chapter</span>
                <select
                  value={activeLevel}
                  onChange={(e) => setActiveLevel(Number(e.target.value) as 1 | 2 | 3)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                >
                  <option value={1}>Level 1 · Dawn Village</option>
                  <option value={2}>Level 2 · Storm Bridge</option>
                  <option value={3}>Level 3 · Boss Kala</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Render Depth</span>
                <select
                  value={renderMode}
                  onChange={(e) => setRenderMode(e.target.value as RenderMode)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                >
                  <option value="2.5D">2.5D Parallax</option>
                  <option value="3D Ringan">3D Ringan</option>
                  <option value="2D">2D Crisp</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Physics</span>
                <select
                  value={physicsMode}
                  onChange={(e) => setPhysicsMode(e.target.value as PhysicsMode)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                >
                  <option value="Arcade">Arcade</option>
                  <option value="Realistis">Realistic</option>
                  <option value="Zero-G">Zero-G</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Weather</span>
                <select
                  value={weather}
                  onChange={(e) => setWeather(e.target.value as WeatherKind)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                >
                  <option value="Cerah">Clear</option>
                  <option value="Hujan">Rain</option>
                  <option value="Salju">Snow</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Hardware Tier</span>
                <select
                  value={requestedTier}
                  onChange={(e) => onChangeTier(e.target.value as DeviceTierId)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                >
                  <option value="auto">Auto ({deviceProfile.activeTier})</option>
                  <option value="eco">Eco (Itel A70 30FPS)</option>
                  <option value="mid">Mid (60FPS)</option>
                  <option value="hd">HD (60FPS)</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">AI Companion</span>
                <select
                  value={aiMode}
                  onChange={(e) => setAiMode(e.target.value as AiPlayMode)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                >
                  <option value="off">Solo</option>
                  <option value="coop">Luma AI Co-Op</option>
                  <option value="autopilot">AI Autopilot</option>
                </select>
              </label>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPhysicsDebug(!physicsDebug)}
                className={`touch-btn flex-1 rounded-xl border px-3 text-xs font-bold ${
                  physicsDebug ? 'border-(--accent) bg-(--accent)/15 text-(--accent)' : 'border-(--border) bg-(--surface-2)'
                }`}
              >
                Debug Hitbox: {physicsDebug ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setTouchConfig({
                    ...touchConfig,
                    joystickSide: touchConfig.joystickSide === 'left' ? 'right' : 'left',
                  })
                }
                className="touch-btn flex-1 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold"
              >
                Stick: {touchConfig.joystickSide}
              </button>
            </div>
          </div>
        </div>
      )}

      {view === 'library' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-1 gap-1.5">
              {(['all', 'image', 'music', 'video'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLibFilter(f)}
                  className={`touch-btn flex-1 rounded-xl border px-2 text-xs font-bold capitalize ${
                    libFilter === f
                      ? 'border-(--accent) bg-(--accent)/15 text-(--accent)'
                      : 'border-(--border) bg-(--surface-2) text-(--muted)'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={filteredAssets.length === 0}
              onClick={handleExportLibraryMetadataBundle}
              className="touch-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-(--accent)/50 bg-(--surface-2) px-3 text-xs font-extrabold text-(--accent) transition hover:bg-(--accent)/15 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>Export Metadata ({filteredAssets.length})</span>
            </button>
          </div>

          {filteredAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-(--border) p-5 text-center text-xs text-(--muted)">
              No saved audiovisual assets yet. Generate Image, Music, or Video and click Save to Library.
            </div>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {filteredAssets.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--surface-2) p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-extrabold text-(--text)">{item.title}</div>
                    <div className="font-mono-num text-[10px] text-(--muted)">
                      {item.mediaKind.toUpperCase()} · {item.subKind} · {item.traits.artStyleId} · #{item.seed}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleApplyLibraryItem(item)}
                      className="touch-btn rounded-lg bg-(--accent) px-2.5 text-[11px] font-extrabold text-(--accent-ink)"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      aria-label={`Export Metadata ${item.title}`}
                      title="Export Metadata (JSON)"
                      onClick={() => handleExportSingleMetadata(item)}
                      className="touch-btn inline-flex items-center justify-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2 text-[11px] font-bold text-(--text) hover:border-(--accent)"
                    >
                      <FileJson className="h-3.5 w-3.5 text-(--accent)" />
                      <span className="hidden sm:inline">Metadata</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`}
                      onClick={() => onRemoveLibraryItem(item.id)}
                      className="touch-btn inline-flex items-center justify-center rounded-lg border border-(--border) bg-(--surface) px-2 text-rose-400 hover:border-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {view === 'binary' && (
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-(--border) bg-(--surface-2) p-3">
            <div className="flex items-center justify-between font-bold text-(--text)">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Quarantine Schema v2
              </span>
              <span className="font-mono-num text-[11px] text-emerald-400">
                {quarantine.valid ? 'VALID' : 'REPAIRED'}
              </span>
            </div>
            <div className="font-mono-num mt-1.5 text-[11px] text-(--muted)">
              Size: {quarantine.byteSize} / 524288 B · Max Depth: {quarantine.maxDepth} / 5
            </div>
            {quarantine.warnings.length > 0 && (
              <div className="mt-1 text-[11px] text-amber-300">{quarantine.warnings.join(', ')}</div>
            )}
          </div>

          <button
            type="button"
            onClick={handleAutoRepair}
            className="touch-btn flex w-full items-center justify-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) text-xs font-bold text-(--text) hover:border-(--accent)"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Validate &amp; Sanitize Spec</span>
          </button>

          <button
            type="button"
            onClick={handleExportPakArchive}
            className="touch-btn flex w-full items-center justify-center gap-1.5 rounded-xl bg-(--accent) text-xs font-extrabold text-(--accent-ink)"
          >
            <Package className="h-4 w-4" />
            <span>Export PAK1 Binary Bundle (.pak)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const filename = `${slugifyFilename(gameName, 'project')}_v2.json`;
              downloadJsonFile(filename, quarantine.repairedJson);
              setStatusMsg('Exported sanitized GameSpecV2 JSON');
            }}
            className="touch-btn flex w-full items-center justify-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) text-xs font-bold text-(--text)"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Sanitized JSON</span>
          </button>

          <div className="space-y-2 rounded-xl border border-(--border) bg-(--surface-2) p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-(--text)">MGC2 Binary + MASM v2</span>
              <span className="font-mono-num text-[10px] text-emerald-400">
                {activeCartridge.bytes.byteLength} B · 0x{activeCartridge.crcHex}
              </span>
            </div>
            <textarea
              aria-label="MASM v2 Assembly"
              rows={6}
              value={asmDraft}
              onChange={(e) => setAsmDraft(e.target.value)}
              spellCheck={false}
              className="w-full rounded-lg border border-(--border) bg-slate-950 p-2 font-mono text-[10px] leading-relaxed text-sky-300 outline-none focus:border-(--accent)"
            />
            <div className="flex flex-wrap gap-1.5">
              {onApplyCartridgeAsm && (
                <button
                  type="button"
                  onClick={() => {
                    const res = onApplyCartridgeAsm(asmDraft);
                    if (res.ok) {
                      soundEngine.playSfx('settings_save');
                      setStatusMsg(`Verified & Hot-Applied MGC2 (${res.bytesLen} B · CRC 0x${res.crcHex})`);
                    } else {
                      setStatusMsg(`MASM Error: ${res.error}`);
                    }
                  }}
                  className="touch-btn inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-extrabold text-slate-950"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Assemble &amp; Apply MASM</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  downloadPak(`${slugifyFilename(gameName, 'mungil')}.mgc2`, activeCartridge.bytes);
                  setStatusMsg(`Downloaded ${activeCartridge.bytes.byteLength}B .mgc2 cartridge`);
                }}
                className="touch-btn rounded-lg border border-(--border) bg-(--surface) px-2.5 text-[11px] font-bold text-(--text)"
              >
                .mgc2
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerDownload(`${slugifyFilename(gameName, 'mungil')}.masm`, new Blob([asmDraft], { type: 'text/plain' }));
                  setStatusMsg('Downloaded MASM v2 assembly source');
                }}
                className="touch-btn rounded-lg border border-(--border) bg-(--surface) px-2.5 text-[11px] font-bold text-(--text)"
              >
                .masm
              </button>
            </div>
          </div>

          {productionSnapshot && (
            <div className="space-y-2 rounded-xl border border-(--border) bg-(--surface-2) p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-(--text)">Production Spec &amp; MBIN2 v2</span>
                <span
                  className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    productionSnapshot.pkg.validationReport.status === 'failed'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {productionSnapshot.pkg.validationReport.status}
                </span>
              </div>
              <div className="font-mono-num text-[10px] text-(--muted)">
                QA {productionSnapshot.pkg.validationReport.checksPassed}/{productionSnapshot.pkg.validationReport.checksTotal} ·{' '}
                MBIN2 {productionSnapshot.pkg.codeAndCompilation.mbin2BytesLength} B ·{' '}
                CRC 0x{productionSnapshot.pkg.codeAndCompilation.mbin2CrcHex} ·{' '}
                VM {productionSnapshot.pkg.codeAndCompilation.vmSmokeRun.steps} steps
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const filename = `${slugifyFilename(gameName, 'mungil')}_production_spec.json`;
                    downloadJsonFile(filename, JSON.stringify(productionSnapshot.pkg, null, 2));
                    soundEngine.playSfx('settings_save');
                    setStatusMsg(
                      `Exported ${filename} (status: ${productionSnapshot.pkg.validationReport.status})`
                    );
                  }}
                  className="touch-btn inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-(--accent) px-2.5 text-[11px] font-extrabold text-(--accent-ink)"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  <span>Production Spec JSON</span>
                </button>
                <button
                  type="button"
                  disabled={!productionSnapshot.mbin.ok}
                  onClick={() => {
                    downloadPak(`${slugifyFilename(gameName, 'mungil')}.mbin2`, productionSnapshot.mbin.binary);
                    soundEngine.playSfx('settings_save');
                    setStatusMsg(
                      `Downloaded verified ${productionSnapshot.mbin.binary.byteLength}B .mbin2 binary`
                    );
                  }}
                  className="touch-btn rounded-lg border border-(--border) bg-(--surface) px-2.5 text-[11px] font-bold text-(--text) disabled:opacity-45"
                >
                  .mbin2
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-(--border) bg-(--surface-2) p-3">
            <div className="font-bold text-(--text)">Multi-Engine Scene Export</div>
            <div className="flex gap-1.5">
              <select
                aria-label="Editor Target Engine Export"
                value={exportEngine}
                onChange={(e) => setExportEngine(e.target.value as EngineFamilyId)}
                className="touch-btn min-w-0 flex-1 rounded-lg border border-(--border) bg-(--surface) px-2 text-[11px] font-semibold text-(--text)"
              >
                {ENGINE_ECOSYSTEM_PROFILES.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.name} ({eng.exportExtension})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const lvlDef = getWorldLevelDef(createLevelWorld(activeLevel));
                  const res = exportSceneForEngineFamily(exportEngine, lvlDef, gameName, traits.artStyleId);
                  triggerDownload(res.filename, new Blob([res.content], { type: res.mimeType }));
                  soundEngine.playSfx('settings_save');
                  setStatusMsg(`Exported ${res.filename}`);
                }}
                className="touch-btn inline-flex whitespace-nowrap shrink-0 items-center justify-center gap-1 rounded-lg bg-(--accent) px-3 text-[11px] font-extrabold text-(--accent-ink)"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export</span>
              </button>
            </div>
            {activeGdd && (
              <div className="text-[11px] leading-relaxed text-(--muted)">
                <span className="font-bold text-(--text)">GDD Plan ({activeGdd.primaryDimension}):</span> {activeGdd.coreLoop}
              </div>
            )}
            {onPublishToPublic && (
              <button
                type="button"
                onClick={() => {
                  onPublishToPublic();
                  soundEngine.playSfx('ui_click');
                  setStatusMsg('Published current game to Pustaka Umum!');
                }}
                className="touch-btn flex w-full items-center justify-center rounded-lg border border-emerald-400/50 bg-emerald-500/15 text-xs font-bold text-emerald-400"
              >
                Publish ke Pustaka Umum
              </button>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-(--border) bg-(--surface-2) p-3">
            <div className="font-bold text-(--text)">Update ke GitHub Repo</div>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                aria-label="Target GitHub Repository"
                value={githubRepo}
                onChange={(e) => setGithubRepo(e.target.value)}
                placeholder="owner/repo"
                className="touch-btn col-span-2 min-w-0 rounded-lg border border-(--border) bg-(--surface) px-2 text-[11px] font-semibold text-(--text)"
              />
              <input
                type="text"
                aria-label="Target GitHub Branch"
                value={githubBranch}
                onChange={(e) => setGithubBranch(e.target.value)}
                placeholder="main"
                className="touch-btn min-w-0 rounded-lg border border-(--border) bg-(--surface) px-2 text-[11px] font-semibold text-(--text)"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={githubBusy}
                onClick={async () => {
                  setGithubBusy(true);
                  try {
                    const lvlDef = getWorldLevelDef(createLevelWorld(activeLevel));
                    const metadataBundle =
                      audiovisualLibrary.length > 0
                        ? JSON.stringify(
                            buildLibraryMetadataBundle(audiovisualLibrary, { gameTitle: gameName, prompt: promptText }),
                            null,
                            2
                          )
                        : undefined;
                    const syncBundle = githubSyncService.buildProjectGitHubSyncBundle({
                      targetRepo: githubRepo,
                      branch: githubBranch,
                      gameTitle: gameName,
                      promptText,
                      engineFamily: exportEngine,
                      styleId: traits.artStyleId,
                      levelDef: lvlDef,
                      gdd: activeGdd,
                      metadataJson: metadataBundle,
                    });
                    const res = await githubSyncService.pushBundleToGitHub(syncBundle.targetRepo, syncBundle.files, {
                      branch: syncBundle.branch,
                      message: syncBundle.commitMessage,
                    });
                    if (res.requiresAuth) {
                      const auth = await githubSyncService.authenticateWithPopup();
                      if (auth.authenticated) {
                        const retry = await githubSyncService.pushBundleToGitHub(syncBundle.targetRepo, syncBundle.files, {
                          branch: syncBundle.branch,
                          message: syncBundle.commitMessage,
                        });
                        setStatusMsg(retry.note);
                        return;
                      }
                      setStatusMsg(auth.note || res.note);
                      return;
                    }
                    setStatusMsg(res.note);
                  } finally {
                    setGithubBusy(false);
                  }
                }}
                className="touch-btn inline-flex flex-1 whitespace-nowrap items-center justify-center gap-1 rounded-lg bg-(--accent) px-2.5 text-[11px] font-extrabold text-(--accent-ink) disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" />
                <span>{githubBusy ? 'Pushing...' : 'Push ke GitHub'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const lvlDef = getWorldLevelDef(createLevelWorld(activeLevel));
                  const syncBundle = githubSyncService.buildProjectGitHubSyncBundle({
                    targetRepo: githubRepo,
                    branch: githubBranch,
                    gameTitle: gameName,
                    promptText,
                    engineFamily: exportEngine,
                    styleId: traits.artStyleId,
                    levelDef: lvlDef,
                    gdd: activeGdd,
                  });
                  const filename = `${slugifyFilename(gameName, 'mungil')}_github_sync.json`;
                  downloadJsonFile(filename, JSON.stringify(syncBundle, null, 2));
                  soundEngine.playSfx('settings_save');
                  setStatusMsg(`Downloaded ${filename} (${syncBundle.files.length} files ready to git push)`);
                }}
                className="touch-btn inline-flex whitespace-nowrap shrink-0 items-center justify-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 text-[11px] font-bold text-(--text) hover:border-(--accent)"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Git Bundle</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {statusMsg && <div className="mt-3 text-xs font-semibold text-(--accent)">{statusMsg}</div>}
    </div>
  );
}
