import { ArrowLeft, Film, Image, Music, Play, Sliders, Wand2, X } from 'lucide-react';
import { Component, useState, type ReactNode } from 'react';

import { soundEngine } from '../engine/audio';
import { t } from '../engine/i18n';
import type {
  AiPlayMode,
  ArtStyleId,
  AudiovisualAssetItem,
  Camera3DPresetId,
  CustomFeatureModuleResult,
  DeviceProfile,
  DeviceTierId,
  EditorGeneratorTab,
  EventSheetRule,
  FantasyVfxShaderSpec,
  GeneratedCharacterSpec,
  GeneratedCoverAssetSpec,
  GeneratedGddPlan,
  GeneratedMesh3DSpec,
  GeneratedSceneAssetSpec,
  GeneratedStateMachineSpec,
  GeneratedTrackSpec,
  GeneratedUiScreenAssetSpec,
  GenreTemplate,
  LanguageCode,
  PhysicsMode,
  PromptGenerationTraits,
  RenderMode,
  StyleOverrides,
  TouchControlConfig,
  WeatherKind,
} from '../engine/types';
import { EditorImageGenerator } from './editor/EditorImageGenerator';
import { EditorManualWizard } from './editor/EditorManualWizard';
import { EditorMusicGenerator } from './editor/EditorMusicGenerator';
import { EditorParamsDrawer } from './editor/EditorParamsDrawer';
import { EditorVideoGenerator } from './editor/EditorVideoGenerator';

class GeneratorErrorBoundary extends Component<{ children: ReactNode; tabName: string }, { hasError: boolean }> {
  constructor(props: { children: ReactNode; tabName: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          Failed to render {this.props.tabName}. Switch generator tabs to recover.
        </div>
      );
    }
    return this.props.children;
  }
}

interface StudioWorkspaceProps {
  activeGenTab: EditorGeneratorTab;
  setActiveGenTab: (tab: EditorGeneratorTab) => void;
  gameName: string;
  setGameName: (v: string) => void;
  promptText: string;
  setPromptText: (v: string) => void;
  traits: PromptGenerationTraits;
  setTraits: (next: PromptGenerationTraits) => void;
  activeLevel: 1 | 2 | 3;
  setActiveLevel: (lvl: 1 | 2 | 3) => void;
  requestedTier: DeviceTierId;
  onChangeTier: (tier: DeviceTierId) => void;
  deviceProfile: DeviceProfile;
  renderMode: RenderMode;
  setRenderMode: (m: RenderMode) => void;
  physicsMode: PhysicsMode;
  setPhysicsMode: (p: PhysicsMode) => void;
  weather: WeatherKind;
  setWeather: (w: WeatherKind) => void;
  physicsDebug: boolean;
  setPhysicsDebug: (v: boolean) => void;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  touchConfig: TouchControlConfig;
  setTouchConfig: (c: TouchControlConfig) => void;
  lang: LanguageCode;
  isOnline: boolean;
  customCharacter: GeneratedCharacterSpec | null;
  setCustomCharacter: (c: GeneratedCharacterSpec | null) => void;
  customCover?: GeneratedCoverAssetSpec | null;
  onApplyCover?: (c: GeneratedCoverAssetSpec | null) => void;
  onApplySceneAsset?: (s: GeneratedSceneAssetSpec | null) => void;
  onApplyUiAsset?: (u: GeneratedUiScreenAssetSpec | null) => void;
  onApplyMovementFsm?: (fsm: GeneratedStateMachineSpec | null) => void;
  cartridgeMgc2?: { bytes: Uint8Array; asm: string; crcHex: string } | null;
  onApplyCartridgeAsm?: (asmSource: string) => { ok: boolean; bytesLen?: number; crcHex?: string; error?: string };
  activeBgmTrack: GeneratedTrackSpec | null;
  onApplyBgmTrack: (track: GeneratedTrackSpec) => void;
  audiovisualLibrary: AudiovisualAssetItem[];
  onSaveLibraryAsset: (item: AudiovisualAssetItem) => void;
  onRemoveLibraryItem: (id: string) => void;
  cameraPreset: Camera3DPresetId;
  aiMode: AiPlayMode;
  setAiMode: (m: AiPlayMode) => void;
  activeGdd?: GeneratedGddPlan | null;
  activeGenreId: string;
  onSelectGenre: (genre: GenreTemplate) => void;
  speedMul: number;
  setSpeedMul: (v: number) => void;
  gravityMul: number;
  setGravityMul: (v: number) => void;
  onApplyPropMesh: (mesh: GeneratedMesh3DSpec | null) => void;
  activeVfxShader: FantasyVfxShaderSpec;
  onSelectVfxShader: (shader: FantasyVfxShaderSpec) => void;
  dubbingEnabled: boolean;
  setDubbingEnabled: (v: boolean) => void;
  onApplyCustomModule: (mod: CustomFeatureModuleResult, rules: EventSheetRule[]) => void;
  onPublishToPublic?: () => void;
  onBackToLanding: () => void;
  onLaunchGame: (lvl?: 1 | 2 | 3) => void;
}

export function StudioWorkspace(props: StudioWorkspaceProps) {
  const tr = t(props.lang);
  const [mobileParamsOpen, setMobileParamsOpen] = useState(false);

  const generatorTabs: Array<{ id: EditorGeneratorTab; label: string; icon: typeof Image }> = [
    { id: 'wizard', label: 'Wizard Manual', icon: Wand2 },
    { id: 'image', label: 'Generator Image', icon: Image },
    { id: 'music', label: 'Generator Music', icon: Music },
    { id: 'video', label: 'Generator Video', icon: Film },
  ];

  const drawerNode = (
    <EditorParamsDrawer
      gameName={props.gameName}
      setGameName={props.setGameName}
      promptText={props.promptText}
      setPromptText={props.setPromptText}
      traits={props.traits}
      setTraits={props.setTraits}
      activeLevel={props.activeLevel}
      setActiveLevel={props.setActiveLevel}
      renderMode={props.renderMode}
      setRenderMode={props.setRenderMode}
      physicsMode={props.physicsMode}
      setPhysicsMode={props.setPhysicsMode}
      weather={props.weather}
      setWeather={props.setWeather}
      requestedTier={props.requestedTier}
      onChangeTier={props.onChangeTier}
      deviceProfile={props.deviceProfile}
      aiMode={props.aiMode}
      setAiMode={props.setAiMode}
      physicsDebug={props.physicsDebug}
      setPhysicsDebug={props.setPhysicsDebug}
      touchConfig={props.touchConfig}
      setTouchConfig={props.setTouchConfig}
      audiovisualLibrary={props.audiovisualLibrary}
      onRemoveLibraryItem={props.onRemoveLibraryItem}
      onApplyCharacter={(char) => props.setCustomCharacter(char)}
      onApplyBgmTrack={props.onApplyBgmTrack}
      activeGdd={props.activeGdd}
      cartridgeMgc2={props.cartridgeMgc2}
      onApplyCartridgeAsm={props.onApplyCartridgeAsm}
      onPublishToPublic={props.onPublishToPublic}
    />
  );

  return (
    <div className="min-h-dvh bg-(--bg) text-(--text)">
      {/* Clean Sticky Editor Header */}
      <header className="sticky top-0 z-30 border-b border-(--border) bg-(--surface) px-3 py-2.5 sm:px-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_click');
                props.onBackToLanding();
              }}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text) hover:border-(--accent)"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Prompt</span>
            </button>

            <div>
              <h1 className="text-sm font-extrabold leading-tight sm:text-base">Mungil Editor</h1>
              <div className="text-[11px] font-medium text-(--muted)">
                {props.isOnline ? tr.onlineBadge : tr.offlineBadge} · {props.deviceProfile.activeTier.toUpperCase()} ·{' '}
                {props.gameName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileParamsOpen((o) => !o)}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text) lg:hidden"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Params &amp; Library</span>
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_click');
                props.onLaunchGame(props.activeLevel);
              }}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{tr.playGame}</span>
            </button>
          </div>
        </div>

        {/* Editor Generator & Wizard Tab Strip */}
        <nav className="mx-auto mt-2.5 flex max-w-7xl flex-wrap gap-1.5 sm:gap-2" aria-label="Editor Generators">
          {generatorTabs.map((tab) => {
            const Icon = tab.icon;
            const active = props.activeGenTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  props.setActiveGenTab(tab.id);
                }}
                className={`touch-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[11px] font-extrabold transition sm:gap-2 sm:px-4 sm:text-xs ${
                  active
                    ? 'bg-(--accent) text-(--accent-ink)'
                    : 'border border-(--border) bg-(--surface-2) text-(--text) hover:border-(--accent)'
                }`}
              >
                <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Editor Body + Parameters/Library Side Panel */}
      <main className="mx-auto grid max-w-7xl gap-5 p-3 sm:p-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <GeneratorErrorBoundary tabName={props.activeGenTab} key={props.activeGenTab}>
            {props.activeGenTab === 'wizard' && (
              <EditorManualWizard
                gameName={props.gameName}
                setGameName={props.setGameName}
                promptText={props.promptText}
                setPromptText={props.setPromptText}
                activeGenreId={props.activeGenreId}
                onSelectGenre={props.onSelectGenre}
                traits={props.traits}
                onUpdateTraits={props.setTraits}
                renderMode={props.renderMode}
                setRenderMode={props.setRenderMode}
                physicsMode={props.physicsMode}
                setPhysicsMode={props.setPhysicsMode}
                speedMul={props.speedMul}
                setSpeedMul={props.setSpeedMul}
                gravityMul={props.gravityMul}
                setGravityMul={props.setGravityMul}
                activeVfxShader={props.activeVfxShader}
                onSelectVfxShader={props.onSelectVfxShader}
                dubbingEnabled={props.dubbingEnabled}
                setDubbingEnabled={props.setDubbingEnabled}
                onApplyCustomModule={props.onApplyCustomModule}
                onSwitchTab={(tab) => props.setActiveGenTab(tab)}
                onLaunchGame={() => props.onLaunchGame(props.activeLevel)}
              />
            )}

            {props.activeGenTab === 'image' && (
              <EditorImageGenerator
                promptText={props.promptText}
                traits={props.traits}
                onUpdateTraits={props.setTraits}
                weather={props.weather}
                customPalettes={props.customPalettes}
                styleOverrides={props.styleOverrides}
                customCharacter={props.customCharacter}
                onApplyCharacter={props.setCustomCharacter}
                customCover={props.customCover}
                onApplyCover={props.onApplyCover}
                onApplySceneAsset={props.onApplySceneAsset}
                onApplyUiAsset={props.onApplyUiAsset}
                onApplyPropMesh={props.onApplyPropMesh}
                cameraPreset={props.cameraPreset}
                onSaveAsset={props.onSaveLibraryAsset}
              />
            )}

            {props.activeGenTab === 'music' && (
              <EditorMusicGenerator
                promptText={props.promptText}
                traits={props.traits}
                onUpdateTraits={props.setTraits}
                lang={props.lang}
                activeBgmTrack={props.activeBgmTrack}
                onApplyBgmTrack={props.onApplyBgmTrack}
                onSaveAsset={props.onSaveLibraryAsset}
              />
            )}

            {props.activeGenTab === 'video' && (
              <EditorVideoGenerator
                promptText={props.promptText}
                traits={props.traits}
                onUpdateTraits={props.setTraits}
                weather={props.weather}
                customPalettes={props.customPalettes}
                styleOverrides={props.styleOverrides}
                customCharacter={props.customCharacter}
                activeVfxShader={props.activeVfxShader}
                onSelectVfxShader={props.onSelectVfxShader}
                onApplyMovementFsm={(fsm) => props.onApplyMovementFsm?.(fsm)}
                onSaveAsset={props.onSaveLibraryAsset}
              />
            )}
          </GeneratorErrorBoundary>
        </div>

        {/* Desktop Side Panel */}
        <aside className="hidden lg:col-span-4 lg:block">{drawerNode}</aside>
      </main>

      {/* Mobile Collapsible Parameters & Library Drawer */}
      {mobileParamsOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/75 p-2 lg:hidden">
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-(--border) bg-(--surface) p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold text-(--text)">Game Parameters &amp; Library</span>
              <button
                type="button"
                aria-label="Close Drawer"
                onClick={() => setMobileParamsOpen(false)}
                className="touch-btn inline-flex items-center justify-center rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-(--text)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {drawerNode}
          </div>
        </div>
      )}
    </div>
  );
}
