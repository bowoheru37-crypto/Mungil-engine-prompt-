import { lazy, Suspense, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

const LandingPage = lazy(() => import('./components/LandingPage').then((module) => ({ default: module.LandingPage })));
import { LoadingScreen } from './components/LoadingScreen';
import { OfflineToast } from './components/OfflineToast';
const StudioWorkspace = lazy(() => import('./components/StudioWorkspace').then((module) => ({ default: module.StudioWorkspace })));
const LazyGameShell = lazy(() => import('./components/GameShell').then((module) => ({ default: module.GameShell })));
import { DEFAULT_STYLE_OVERRIDES } from './engine/artStyles';
import { soundEngine } from './engine/audio';
import { MungilEngineApi } from './engine/bytecode';
import { GENRE_TEMPLATES } from './engine/catalogs';
import { createDeviceProfile } from './engine/deviceProfiler';
import { createSessionSeed } from './engine/sessionSeed';
import {
  attachCustomAssetToSandbox,
  createOpenWorldSandbox,
  resolveDimensionFromGenre,
  type OpenWorldSandboxState,
  type SandboxCustomAssetSlot,
  type SandboxDimension,
} from './engine/openWorldSandbox';
import {
  createLevelWorld,
  extractWorldSaveProgress,
  restoreWorldFromSave,
  toHudSnapshot,
  type GameWorld,
} from './engine/gameSimulation';
import {
  buildSavePayload,
  deleteSlotLocal,
  deleteUserLibraryGame,
  getLatestSaveSlot,
  incrementPublishedGamePlays,
  loadAnalytics,
  loadAudioConfig,
  loadBestScore,
  loadPublicGameLibrary,
  loadSlotLocal,
  loadTouchConfig,
  loadUserGameLibrary,
  publishGameToPublicLibrary,
  saveAnalytics,
  saveAudioConfig,
  saveBestScore,
  saveGameToUserLibrary,
  saveSlotLocal,
  saveTouchConfig,
} from './engine/storage';
import { DEFAULT_PROMPT_TRAITS } from './engine/traitOptions';
import type {
  AiPlayMode,
  AnalyticsSummary,
  ArtStyleId,
  AudioSettingsConfig,
  AudiovisualAssetItem,
  Camera3DPresetId,
  DeviceTierId,
  EditorGeneratorTab,
  GameShellState,
  GeneratedCharacterSpec,
  GeneratedGameBlueprintSpec,
  GeneratedGddPlan,
  GeneratedTrackSpec,
  GenreTemplate,
  HudSnapshot,
  HybridRender5Mode,
  LanguageCode,
  PerspectiveConnectorId,
  PhysicsMode,
  PromptGenerationTraits,
  PublishedGameEntry,
  RenderMode,
  SaveSlotId,
  StyleOverrides,
  TouchControlConfig,
  VisualQualityPresetId,
  WeatherKind,
} from './engine/types';
import { usePWAInstall } from './hooks/usePWAInstall';

export default function App() {
  const { isOnline } = usePWAInstall();

  const [shellState, setShellState] = useState<GameShellState>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'playing';
    }
    return 'landing';
  });

  // Unified Prompt & 7-Trait State shared seamlessly across Prompt Generator, Loading, Gameplay, & Editor
  const [promptText, setPromptText] = useState(
    'Anime guardian heroine dashing across floating dawn ruins with arcane blade combos and bright heroic synth music'
  );
  const [traits, setTraits] = useState<PromptGenerationTraits>(DEFAULT_PROMPT_TRAITS);
  const [activeEditorGen, setActiveEditorGen] = useState<EditorGeneratorTab>('image');

  const [customCharacter, setCustomCharacter] = useState<GeneratedCharacterSpec | null>(null);
  const [customBgmTrack, setCustomBgmTrack] = useState<GeneratedTrackSpec | null>(null);
  const [audiovisualLibrary, setAudiovisualLibrary] = useState<AudiovisualAssetItem[]>([]);
  const [activeGdd, setActiveGdd] = useState<GeneratedGddPlan | null>(null);
  const [activeBlueprint, setActiveBlueprint] = useState<GeneratedGameBlueprintSpec | null>(null);
  const [activePublishedId, setActivePublishedId] = useState<string | null>(null);
  const [userGameLibrary, setUserGameLibrary] = useState<PublishedGameEntry[]>(() => loadUserGameLibrary());
  const [publicGameLibrary, setPublicGameLibrary] = useState<PublishedGameEntry[]>(() => loadPublicGameLibrary());

  const [gameName, setGameName] = useState('Bowo: Penjaga Cahaya');
  const [activeLevel, setActiveLevel] = useState<1 | 2 | 3>(1);

  const [requestedTier, setRequestedTier] = useState<DeviceTierId>('auto');
  const [powerSaveAuto] = useState(true);
  const deviceProfile = useMemo(
    () => createDeviceProfile(requestedTier, powerSaveAuto),
    [requestedTier, powerSaveAuto]
  );

  const [customPalettes] = useState<Partial<Record<ArtStyleId, string[]>>>({});
  const [styleOverrides] = useState<StyleOverrides>(DEFAULT_STYLE_OVERRIDES);
  const [renderMode, setRenderMode] = useState<RenderMode>('2.5D');
  const [physicsMode, setPhysicsMode] = useState<PhysicsMode>('Arcade');
  const [weather, setWeather] = useState<WeatherKind>('Cerah');
  const [practiceMode] = useState(false);
  const [physicsDebug, setPhysicsDebug] = useState(false);
  const [activeGenreId, setActiveGenreId] = useState<string>('platformer');
  const [sandboxDimension, setSandboxDimension] = useState<SandboxDimension>('3d');
  const sandboxRef = useRef<OpenWorldSandboxState>(
    createOpenWorldSandbox({ seed: 2026, dimension: '3d', styleId: DEFAULT_PROMPT_TRAITS.artStyleId, weather: 'Cerah' })
  );
  const [aiMode, setAiMode] = useState<AiPlayMode>('off');
  const [cameraPreset, setCameraPreset] = useState<Camera3DPresetId>('follow_3_4');
  const [hybridMode, setHybridMode] = useState<HybridRender5Mode>('hybrid_2_5d_billboard');
  const [visualQuality] = useState<VisualQualityPresetId>('mobile_eco');
  const [speedMul, setSpeedMul] = useState(1);
  const [gravityMul, setGravityMul] = useState(1);

  const [touchConfig, setTouchConfigState] = useState<TouchControlConfig>(() => loadTouchConfig());
  const setTouchConfig = useCallback((next: TouchControlConfig) => {
    setTouchConfigState(next);
    saveTouchConfig(next);
  }, []);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [lang, setLang] = useState<LanguageCode>('id');
  const [audioConfig, setAudioConfigState] = useState<AudioSettingsConfig>(() => {
    const cfg = loadAudioConfig();
    soundEngine.applyAudioSettings(cfg);
    return cfg;
  });
  const muted = audioConfig.muted;
  const setMuted = useCallback((nextMuted: boolean) => {
    setAudioConfigState((prev) => {
      const next = { ...prev, muted: nextMuted };
      soundEngine.applyAudioSettings(next);
      saveAudioConfig(next);
      return next;
    });
  }, []);
  const handleUpdateAudioConfig = useCallback((next: AudioSettingsConfig) => {
    soundEngine.applyAudioSettings(next);
    saveAudioConfig(next);
    setAudioConfigState(next);
  }, []);

  const [bestScore, setBestScoreState] = useState<number>(() => loadBestScore());
  const updateBestScore = useCallback((score: number) => {
    const updated = saveBestScore(score);
    setBestScoreState(updated);
  }, []);

  const [analyticsEnabled] = useState(true);
  const [analytics, setAnalytics] = useState<AnalyticsSummary>(() => loadAnalytics());
  const [saveRevision, setSaveRevision] = useState(0);
  const genTimerRef = useRef<number | null>(null);

  const worldRef = useRef<GameWorld | null>(null);
  if (!worldRef.current) {
    worldRef.current = createLevelWorld(1);
  }

  const latestSave = useMemo(() => {
    void saveRevision;
    void shellState;
    return getLatestSaveSlot();
  }, [saveRevision, shellState]);

  const [hud, setHud] = useState<HudSnapshot>(() =>
    toHudSnapshot(worldRef.current!, {
      fps: deviceProfile.targetFps,
      resolutionScale: deviceProfile.dynamicScale,
      drawCalls: 10,
      powerSaveActive: deviceProfile.powerSaveActive,
    })
  );

  // Sync document.body.dataset.state & .dark class
  useEffect(() => {
    document.body.dataset.state = shellState;
    if (shellState === 'landing' || shellState === 'studio') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [shellState]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    return () => {
      if (genTimerRef.current !== null) {
        window.clearTimeout(genTimerRef.current);
      }
    };
  }, []);

  // Expose global Engine API (`window.MungilE`)
  useEffect(() => {
    const api = new MungilEngineApi({
      onSound: (name) => soundEngine.playSfx(name as Parameters<typeof soundEngine.playSfx>[0]),
      onLang: (l) => setLang(l),
      onTheme: (t) => setTheme(t),
      onMode: (m) => setRenderMode(m),
      onPhysics: (p) => setPhysicsMode(p),
      onShake: (amp) => {
        if (worldRef.current) worldRef.current.shakeTrauma = Math.min(1, amp);
      },
    });
    (window as Window & { MungilE?: MungilEngineApi }).MungilE = api;
  }, []);

  const recordAnalytics = useCallback(
    (evt: { killsDelta: number; parriesDelta: number; clearedDelta: number; fps: number }) => {
      if (!analyticsEnabled) return;
      setAnalytics((prev) => {
        const next: AnalyticsSummary = {
          ...prev,
          enemiesDefeated: prev.enemiesDefeated + evt.killsDelta,
          parriesLanded: prev.parriesLanded + evt.parriesDelta,
          levelsCleared: prev.levelsCleared + evt.clearedDelta,
          avgFps: Math.round((prev.avgFps * 4 + evt.fps) / 5),
          lastEvent: evt.clearedDelta > 0 ? 'Level cleared' : evt.parriesDelta > 0 ? 'Parry landed' : prev.lastEvent,
        };
        saveAnalytics(next);
        return next;
      });
    },
    [analyticsEnabled]
  );

  const applyTraitsChange = useCallback(
    (next: PromptGenerationTraits) => {
      setTraits(next);
      const cp = next.cameraPerspective;
      if (cp === 'isometric' || cp === 'hexagonal') {
        setCameraPreset('iso_fixed');
        setHybridMode('isometric_painter');
        setRenderMode('2.5D');
      } else if (cp === 'fake_3d_raycast' || cp === 'first_person') {
        setCameraPreset('fps_raycast');
        setHybridMode('raycast_pseudo3d');
        setRenderMode('3D Ringan');
      } else if (cp === 'pseudo_3d_zstack') {
        setCameraPreset('follow_3_4');
        setHybridMode('real_3d_lowpoly');
        setRenderMode('3D Ringan');
      } else {
        setCameraPreset('follow_3_4');
        setHybridMode('hybrid_2_5d_billboard');
        setRenderMode('2.5D');
      }
    },
    []
  );

  const launchGame = useCallback(
    (levelOverride?: 1 | 2 | 3, genre?: GenreTemplate, aiModeOverride?: AiPlayMode) => {
      const targetLevel = levelOverride ?? activeLevel;
      const targetGenreId = genre ? genre.id : activeGenreId;
      const nextAiMode: AiPlayMode =
        aiModeOverride ?? (genre?.id === 'ai_arena' && aiMode === 'off' ? 'coop' : aiMode);
      if (nextAiMode !== aiMode) {
        setAiMode(nextAiMode);
      }
      if (genre) {
        setActiveGenreId(genre.id);
        setRenderMode(genre.renderMode);
        setPhysicsMode(genre.physicsMode);
        setTraits((prev) => ({ ...prev, artStyleId: genre.defaultStyle }));
        setSpeedMul(genre.speedMul);
        setGravityMul(genre.gravityMul);
        if (genre.id.startsWith('open_world_')) {
          const nextDim = resolveDimensionFromGenre(genre.id);
          setSandboxDimension(nextDim);
          const prevCustom = sandboxRef.current.customAssets;
          const prevActiveCustom = sandboxRef.current.activeCustomAssetId;
          const fresh = createOpenWorldSandbox({
            seed: createSessionSeed(),
            prompt: promptText,
            dimension: nextDim,
            styleId: genre.defaultStyle,
            weather,
          });
          fresh.customAssets = prevCustom;
          fresh.activeCustomAssetId = prevActiveCustom;
          sandboxRef.current = fresh;
        }
      }
      setActiveLevel(targetLevel);
      const nextWorld = createLevelWorld(targetLevel, undefined, targetGenreId);
      if (genre) {
        nextWorld.dialogue = `${genre.name}: ${genre.quest}`;
      }
      worldRef.current = nextWorld;
      setHud(
        toHudSnapshot(nextWorld, {
          fps: deviceProfile.targetFps,
          resolutionScale: deviceProfile.dynamicScale,
          drawCalls: 12,
          powerSaveActive: deviceProfile.powerSaveActive,
          aiMode: nextAiMode,
        })
      );
      setShellState('playing');
      soundEngine.setMuted(muted);
      soundEngine.startTracker(targetLevel);
    },
    [activeGenreId, activeLevel, aiMode, deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted, promptText, weather]
  );

  const launchOpenWorldSandbox = useCallback(
    (dim: SandboxDimension) => {
      const genreId = dim === '2d' ? 'open_world_2d' : dim === '2.5d' ? 'open_world_2_5d' : 'open_world_3d';
      const found = GENRE_TEMPLATES.find((g) => g.id === genreId);
      if (found) {
        launchGame(1, found);
      }
    },
    [launchGame]
  );

  const handleBindSandboxAsset = useCallback((slot: SandboxCustomAssetSlot) => {
    attachCustomAssetToSandbox(sandboxRef.current, slot);
  }, []);

  /**
   * Executes the Prompt -> Reference Search -> GDD -> Auto-Optimization -> Loading Screen ('generating') -> Gameplay ('playing') flow,
   * forging cohesive Image, Music, Video, and World blueprint artifacts in one unified pass and saving into Pustaka User.
   */
  const startPromptGeneration = useCallback(async () => {
    if (genTimerRef.current !== null) {
      window.clearTimeout(genTimerRef.current);
      genTimerRef.current = null;
    }

    setShellState('generating');
    const [{ forgeCompleteGamePackage }, { generateCharacter, generateMusicTrack }] = await Promise.all([
      import('./engine/gameForgePipeline'),
      import('./engine/generators'),
    ]);
    const seed = createSessionSeed();
    const forged = forgeCompleteGamePackage(seed, promptText, traits);
    const bp = forged.blueprint;

    setActiveBlueprint(bp);
    setActiveGdd(forged.gdd);
    setGameName(bp.title);
    setActiveGenreId(bp.genreId);
    setRenderMode(bp.renderMode);
    setPhysicsMode(bp.physicsMode);
    setCameraPreset(bp.cameraPreset);
    setHybridMode(bp.hybridMode);
    setAiMode(bp.aiMode);
    setSpeedMul(bp.speedMul);
    setGravityMul(bp.gravityMul);
    setWeather(forged.specV2.weather);
    setActiveLevel(1);
    if (bp.genreId.startsWith('open_world_')) {
      const nextDim = resolveDimensionFromGenre(bp.genreId);
      setSandboxDimension(nextDim);
      const prevCustom = sandboxRef.current.customAssets;
      const prevActiveCustom = sandboxRef.current.activeCustomAssetId;
      const freshSandbox = createOpenWorldSandbox({
        seed: bp.seed,
        prompt: promptText,
        dimension: nextDim,
        styleId: bp.styleId,
        weather: forged.specV2.weather,
      });
      freshSandbox.customAssets = prevCustom;
      freshSandbox.activeCustomAssetId = prevActiveCustom;
      sandboxRef.current = freshSandbox;
    }

    const hero = generateCharacter(
      bp.seed,
      bp.connectorId === 'pseudo_3d_zstack' || bp.renderMode === '3D Ringan' ? '3D-Stack' : '2D',
      undefined,
      traits,
      promptText
    );
    setCustomCharacter(hero);

    const track: GeneratedTrackSpec =
      forged.bgmTrack ?? generateMusicTrack(bp.seed, 'pentatonic', 128, traits.modelId, 'heroic');
    setCustomBgmTrack(track);
    soundEngine.setPreferredCustomTrack(track);

    const nowIso = new Date().toISOString();
    setAudiovisualLibrary((prev) => [
      {
        id: `gen_hero_${bp.seed}`,
        mediaKind: 'image',
        subKind: 'character',
        title: `${hero.name} (${traits.hairStyle})`,
        prompt: promptText,
        seed: bp.seed,
        createdAt: nowIso,
        traits,
        payload: hero,
      },
      {
        id: `gen_scene_${bp.seed}`,
        mediaKind: 'image',
        subKind: 'scene',
        title: forged.sceneAsset.title,
        prompt: promptText,
        seed: forged.sceneAsset.seed,
        createdAt: nowIso,
        traits,
        payload: forged.sceneAsset,
      },
      {
        id: `gen_ui_${bp.seed}`,
        mediaKind: 'image',
        subKind: 'ui',
        title: forged.uiAsset.title,
        prompt: promptText,
        seed: forged.uiAsset.seed,
        createdAt: nowIso,
        traits,
        payload: forged.uiAsset,
      },
      {
        id: `gen_bgm_${bp.seed}`,
        mediaKind: 'music',
        subKind: 'bgm',
        title: track.title,
        prompt: promptText,
        seed: track.seed,
        createdAt: nowIso,
        traits,
        payload: track,
      },
      {
        id: `gen_vid_${bp.seed}`,
        mediaKind: 'video',
        subKind: 'cutscene',
        title: forged.cutscene.title,
        prompt: promptText,
        seed: forged.cutscene.seed,
        createdAt: nowIso,
        traits,
        payload: forged.cutscene,
      },
      ...prev.slice(0, 12),
    ]);

    // Auto-save forged game to User Library (Pustaka User)
    const entryId = `game_${bp.seed}`;
    const newEntry: PublishedGameEntry = {
      id: entryId,
      title: bp.title,
      prompt: promptText.trim() || bp.prompt,
      visibility: 'user',
      genreId: bp.genreId,
      styleId: bp.styleId,
      primaryEngine: forged.gdd.targetEngineStack[0] ?? 'godot',
      seed: bp.seed,
      plays: 1,
      createdAt: nowIso,
      traits,
      blueprint: bp,
      gdd: forged.gdd,
    };
    setActivePublishedId(entryId);
    setUserGameLibrary(saveGameToUserLibrary(newEntry));

    const nextWorld = createLevelWorld(1, undefined, bp.genreId);
    nextWorld.dialogue = `${bp.title}: ${bp.levelQuests[0]?.objective ?? 'Collect Shards!'}`;
    worldRef.current = nextWorld;
    setHud(
      toHudSnapshot(nextWorld, {
        fps: deviceProfile.targetFps,
        resolutionScale: deviceProfile.dynamicScale,
        drawCalls: bp.budgetReport.drawCallsEst,
        powerSaveActive: deviceProfile.powerSaveActive,
        aiMode: bp.aiMode,
      })
    );

    // Transition to Loading Screen ('generating') then auto-enter Gameplay ('playing')
    setShellState('generating');
    genTimerRef.current = window.setTimeout(() => {
      genTimerRef.current = null;
      setShellState('playing');
      soundEngine.setMuted(muted);
      soundEngine.startTracker(1);
    }, 980);
  }, [deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted, promptText, traits]);

  const handleLaunchPublishedGame = useCallback(
    async (entry: PublishedGameEntry) => {
      const { generateCharacter, generateMusicTrack } = await import('./engine/generators');
      const bp = entry.blueprint;
      setActivePublishedId(entry.id);
      setActiveBlueprint(bp);
      setActiveGdd(entry.gdd);
      setPromptText(entry.prompt);
      setTraits(entry.traits);
      setGameName(entry.title);
      setActiveGenreId(bp.genreId);
      setRenderMode(bp.renderMode);
      setPhysicsMode(bp.physicsMode);
      setCameraPreset(bp.cameraPreset);
      setHybridMode(bp.hybridMode);
      setAiMode(bp.aiMode);
      setSpeedMul(bp.speedMul);
      setGravityMul(bp.gravityMul);
      setActiveLevel(1);

      const hero = generateCharacter(
        bp.seed,
        bp.connectorId === 'pseudo_3d_zstack' || bp.renderMode === '3D Ringan' ? '3D-Stack' : '2D',
        undefined,
        entry.traits,
        entry.prompt
      );
      setCustomCharacter(hero);

      const track =
        bp.bgmTrack ?? generateMusicTrack(bp.seed, 'pentatonic', 128, entry.traits.modelId, 'heroic');
      setCustomBgmTrack(track);
      soundEngine.setPreferredCustomTrack(track);

      const updatedLibs = incrementPublishedGamePlays(entry.id);
      setUserGameLibrary(updatedLibs.userLibrary);
      setPublicGameLibrary(updatedLibs.publicLibrary);

      const nextWorld = createLevelWorld(1, undefined, bp.genreId);
      nextWorld.dialogue = `${entry.title}: ${bp.levelQuests[0]?.objective ?? 'Collect Shards!'}`;
      worldRef.current = nextWorld;
      setHud(
        toHudSnapshot(nextWorld, {
          fps: deviceProfile.targetFps,
          resolutionScale: deviceProfile.dynamicScale,
          drawCalls: bp.budgetReport.drawCallsEst,
          powerSaveActive: deviceProfile.powerSaveActive,
          aiMode: bp.aiMode,
        })
      );
      setShellState('playing');
      soundEngine.setMuted(muted);
      soundEngine.startTracker(1);
    },
    [deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted]
  );

  const handlePublishToPublic = useCallback(
    async (entryOverride?: PublishedGameEntry) => {
      let target = entryOverride;
      if (!target) {
        if (activePublishedId) {
          target = userGameLibrary.find((g) => g.id === activePublishedId);
        }
        if (!target) {
          const { forgeCompleteGamePackage } = await import('./engine/gameForgePipeline');
          const forged = forgeCompleteGamePackage(activeBlueprint?.seed ?? 7070, promptText, traits);
          target = {
            id: activePublishedId ?? `game_${forged.blueprint.seed}`,
            title: gameName || forged.blueprint.title,
            prompt: promptText,
            visibility: 'public',
            genreId: forged.blueprint.genreId,
            styleId: traits.artStyleId,
            primaryEngine: forged.gdd.targetEngineStack[0] ?? 'godot',
            seed: forged.blueprint.seed,
            plays: 1,
            createdAt: new Date().toISOString(),
            traits,
            blueprint: activeBlueprint ?? forged.blueprint,
            gdd: activeGdd ?? forged.gdd,
          };
        }
      }
      const res = publishGameToPublicLibrary(target);
      setUserGameLibrary(res.userLibrary);
      setPublicGameLibrary(res.publicLibrary);
    },
    [activeBlueprint, activeGdd, activePublishedId, gameName, promptText, traits, userGameLibrary]
  );

  const handleDeleteUserGame = useCallback((id: string) => {
    setUserGameLibrary(deleteUserLibraryGame(id));
  }, []);

  const handleSaveProgress = useCallback(
    (slotId: SaveSlotId): { ok: boolean; bytes: number; level: 1 | 2 | 3 } => {
      const w = worldRef.current ?? createLevelWorld(activeLevel, undefined, activeGenreId);
      const worldState = extractWorldSaveProgress(w);
      const numericSlot: 1 | 2 | 3 = slotId === 'auto' ? 1 : slotId;
      const payload = buildSavePayload(numericSlot, {
        gameTitle: gameName,
        level: w.level,
        hp: Math.max(1, w.player.hp),
        energy: w.player.energy,
        coins: w.coinsTotal,
        shards: w.shardsTotal,
        score: w.score,
        kills: w.kills,
        potions: w.potions,
        styleId: traits.artStyleId,
        worldState,
      });
      const res = saveSlotLocal(payload, slotId);
      setSaveRevision((r) => r + 1);
      return { ok: res.ok, bytes: res.bytes, level: w.level };
    },
    [activeGenreId, activeLevel, gameName, traits.artStyleId]
  );

  const handleLoadProgress = useCallback(
    (slotId: SaveSlotId, launchImmediately = true) => {
      const loaded = loadSlotLocal(slotId);
      if (!loaded) return { ok: false };
      const restored = restoreWorldFromSave(loaded.data);
      const matchedGenre = GENRE_TEMPLATES.find((g) => g.id === restored.genreId);
      setActiveLevel(restored.level);
      setActiveGenreId(restored.genreId);
      setTraits((prev) => ({ ...prev, artStyleId: loaded.data.styleId }));
      if (matchedGenre) {
        setRenderMode(matchedGenre.renderMode);
        setPhysicsMode(matchedGenre.physicsMode);
        setSpeedMul(matchedGenre.speedMul);
        setGravityMul(matchedGenre.gravityMul);
      }
      worldRef.current = restored;
      setHud(
        toHudSnapshot(restored, {
          fps: deviceProfile.targetFps,
          resolutionScale: deviceProfile.dynamicScale,
          drawCalls: 12,
          powerSaveActive: deviceProfile.powerSaveActive,
        })
      );
      if (launchImmediately) {
        setShellState('playing');
        soundEngine.setMuted(muted);
        soundEngine.startTracker(restored.level);
      }
      return {
        ok: true,
        level: restored.level,
        score: restored.score,
      };
    },
    [deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted]
  );

  const handleSaveLibraryAsset = useCallback((item: AudiovisualAssetItem) => {
    setAudiovisualLibrary((prev) => [item, ...prev.slice(0, 29)]);
  }, []);

  const handleRemoveLibraryItem = useCallback((id: string) => {
    setAudiovisualLibrary((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const handleApplyBgmTrack = useCallback((track: GeneratedTrackSpec) => {
    setCustomBgmTrack(track);
    soundEngine.setPreferredCustomTrack(track);
  }, []);

  void analytics;
  void deleteSlotLocal;

  let screenNode: ReactNode;

  // Screen 1: Prompt Generator ('landing')
  if (shellState === 'landing') {
    screenNode = (
      <LandingPage
        promptText={promptText}
        setPromptText={setPromptText}
        traits={traits}
        setTraits={applyTraitsChange}
        customPalettes={customPalettes}
        styleOverrides={styleOverrides}
        customCharacter={customCharacter}
        deviceProfile={deviceProfile}
        lang={lang}
        setLang={setLang}
        theme={theme}
        setTheme={setTheme}
        muted={muted}
        setMuted={setMuted}
        isOnline={isOnline}
        latestSave={latestSave}
        onContinueSaved={() => {
          if (latestSave) handleLoadProgress(latestSave.id, true);
        }}
        onGenerateGame={startPromptGeneration}
        onStartPlay={() => launchGame(activeLevel)}
        onLaunchOpenWorld={launchOpenWorldSandbox}
        onOpenEditor={(tab) => {
          setActiveEditorGen(tab ?? 'image');
          setShellState('studio');
        }}
        userLibrary={userGameLibrary}
        publicLibrary={publicGameLibrary}
        onLaunchPublishedGame={handleLaunchPublishedGame}
        onPublishToPublic={handlePublishToPublic}
        onDeleteUserGame={handleDeleteUserGame}
      />
    );
  } else if (shellState === 'generating') {
    // Screen 2: Loading Screen ('generating')
    screenNode = (
      <LoadingScreen
        promptText={promptText}
        gameTitle={gameName}
        traits={traits}
        gdd={activeGdd}
        onCancel={() => {
          if (genTimerRef.current !== null) {
            window.clearTimeout(genTimerRef.current);
            genTimerRef.current = null;
          }
          setShellState('landing');
        }}
      />
    );
  } else if (shellState === 'studio') {
    // Screen 4: 3-Generator Editor ('studio')
    screenNode = (
      <StudioWorkspace
        activeGenTab={activeEditorGen}
        setActiveGenTab={setActiveEditorGen}
        gameName={gameName}
        setGameName={setGameName}
        promptText={promptText}
        setPromptText={setPromptText}
        traits={traits}
        setTraits={applyTraitsChange}
        activeLevel={activeLevel}
        setActiveLevel={setActiveLevel}
        requestedTier={requestedTier}
        onChangeTier={setRequestedTier}
        deviceProfile={deviceProfile}
        renderMode={renderMode}
        setRenderMode={setRenderMode}
        physicsMode={physicsMode}
        setPhysicsMode={setPhysicsMode}
        weather={weather}
        setWeather={setWeather}
        physicsDebug={physicsDebug}
        setPhysicsDebug={setPhysicsDebug}
        customPalettes={customPalettes}
        styleOverrides={styleOverrides}
        touchConfig={touchConfig}
        setTouchConfig={setTouchConfig}
        lang={lang}
        isOnline={isOnline}
        customCharacter={customCharacter}
        setCustomCharacter={setCustomCharacter}
        activeBgmTrack={customBgmTrack}
        onApplyBgmTrack={handleApplyBgmTrack}
        audiovisualLibrary={audiovisualLibrary}
        onSaveLibraryAsset={handleSaveLibraryAsset}
        onRemoveLibraryItem={handleRemoveLibraryItem}
        cameraPreset={cameraPreset}
        aiMode={aiMode}
        setAiMode={setAiMode}
        activeGdd={activeGdd}
        onPublishToPublic={() => handlePublishToPublic()}
        sandboxRef={sandboxRef}
        onBindSandboxAsset={handleBindSandboxAsset}
        onBackToLanding={() => {
          soundEngine.stopTracker();
          setShellState('landing');
        }}
        onLaunchGame={(lvl) => launchGame(lvl)}
      />
    );
  } else {
    // Screen 3: Playable Gameplay Viewport ('playing' / 'paused' / 'victory' / 'gameover' / 'title')
    screenNode = (
      <LazyGameShell
        shellState={shellState}
        setShellState={setShellState}
        activeLevel={activeLevel}
        setActiveLevel={setActiveLevel}
        styleId={traits.artStyleId}
        customPalettes={customPalettes}
        styleOverrides={styleOverrides}
        physicsMode={physicsMode}
        setPhysicsMode={setPhysicsMode}
        renderMode={renderMode}
        setRenderMode={setRenderMode}
        weather={weather}
        setWeather={setWeather}
        practiceMode={practiceMode}
        physicsDebug={physicsDebug}
        setPhysicsDebug={setPhysicsDebug}
        activeGenreId={activeGenreId}
        sandboxRef={sandboxRef}
        sandboxDimension={sandboxDimension}
        onChangeSandboxDimension={(dim) => {
          setSandboxDimension(dim);
          setActiveGenreId(dim === '2d' ? 'open_world_2d' : dim === '2.5d' ? 'open_world_2_5d' : 'open_world_3d');
        }}
        aiMode={aiMode}
        setAiMode={setAiMode}
        perspectiveConnector={traits.cameraPerspective as PerspectiveConnectorId}
        cameraPreset={cameraPreset}
        hybridMode={hybridMode}
        visualQuality={visualQuality}
        hairStyle={traits.hairStyle}
        movementStyle={traits.movementStyle}
        skillStyle={traits.skillStyle}
        behaviorStyle={traits.behaviorStyle}
        gameTitle={gameName}
        speedMul={speedMul}
        gravityMul={gravityMul}
        deviceProfile={deviceProfile}
        touchConfig={touchConfig}
        setTouchConfig={setTouchConfig}
        lang={lang}
        setLang={setLang}
        theme={theme}
        setTheme={setTheme}
        muted={muted}
        setMuted={setMuted}
        audioConfig={audioConfig}
        onChangeAudioConfig={handleUpdateAudioConfig}
        bestScore={bestScore}
        onUpdateBestScore={updateBestScore}
        reduceShake={false}
        isOnline={isOnline}
        hud={hud}
        onHudChange={setHud}
        onOpenControls={() => {
          soundEngine.stopTracker();
          setActiveEditorGen('image');
          setShellState('studio');
        }}
        onOpenStudio={() => {
          soundEngine.stopTracker();
          setShellState('studio');
        }}
        onBackToLanding={() => {
          soundEngine.stopTracker();
          setShellState('landing');
        }}
        onNewPrompt={() => {
          soundEngine.stopTracker();
          setShellState('landing');
        }}
        customCharacter={customCharacter}
        activeGdd={activeGdd}
        onPublishToPublic={() => handlePublishToPublic()}
        onRecordAnalytics={recordAnalytics}
        worldRefExternal={worldRef}
        latestSave={latestSave}
        saveRevision={saveRevision}
        onSaveProgress={handleSaveProgress}
        onLoadProgress={handleLoadProgress}
        onAutoSaveWorld={() => handleSaveProgress('auto')}
      />
    );
  }

  return (
    <>
      <Suspense fallback={<div role="status" className="flex min-h-screen items-center justify-center bg-[#0B1221] px-4 text-sm text-slate-300">Loading game workspace…</div>}>
        {screenNode}
      </Suspense>
      <OfflineToast isOnline={isOnline} lang={lang} shellState={shellState} />
    </>
  );
}
