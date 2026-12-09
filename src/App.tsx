import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { GameShell } from './components/GameShell';
import { LandingPage } from './components/LandingPage';
import { LoadingScreen } from './components/LoadingScreen';
import { OfflineToast } from './components/OfflineToast';
import { StudioWorkspace } from './components/StudioWorkspace';
import { DEFAULT_STYLE_OVERRIDES } from './engine/artStyles';
import { soundEngine } from './engine/audio';
import { compileBytecode, MungilEngineApi, runBytecodeVm } from './engine/bytecode';
import { assembleAsmToMgc2, decodeMgc2Cartridge, executeMgc2Cartridge } from './engine/cartridgeMgc2';
import { GENRE_TEMPLATES } from './engine/catalogs';
import { createDeviceProfile } from './engine/deviceProfiler';
import { forgeCompleteGamePackage } from './engine/gameForgePipeline';
import {
  createLevelWorld,
  extractWorldSaveProgress,
  pushGameDialog,
  restoreWorldFromSave,
  toHudSnapshot,
  type GameWorld,
} from './engine/gameSimulation';
import { generateCharacter, generateMusicTrack } from './engine/generators';
import { FANTASY_VFX_SHADER_PRESETS } from './engine/mediaProcessors';
import {
  buildSavePayload,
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
  CustomFeatureModuleResult,
  DeviceTierId,
  DirectorCreativePlan,
  EditorGeneratorTab,
  EventSheetRule,
  FantasyVfxShaderSpec,
  GameShellState,
  GeneratedCharacterSpec,
  GeneratedCoverAssetSpec,
  GeneratedGameBlueprintSpec,
  GeneratedGddPlan,
  GeneratedMesh3DSpec,
  GeneratedSceneAssetSpec,
  GeneratedStateMachineSpec,
  GeneratedTrackSpec,
  GeneratedUiScreenAssetSpec,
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
  const [autoDiversify, setAutoDiversify] = useState<boolean>(true);
  const [activeEditorGen, setActiveEditorGen] = useState<EditorGeneratorTab>('image');

  const [customCharacter, setCustomCharacter] = useState<GeneratedCharacterSpec | null>(null);
  const [customCover, setCustomCover] = useState<GeneratedCoverAssetSpec | null>(null);
  const [customPropMesh, setCustomPropMesh] = useState<GeneratedMesh3DSpec | null>(null);
  const [customBgmTrack, setCustomBgmTrack] = useState<GeneratedTrackSpec | null>(null);
  const [activeSceneAsset, setActiveSceneAsset] = useState<GeneratedSceneAssetSpec | null>(null);
  const [activeUiAsset, setActiveUiAsset] = useState<GeneratedUiScreenAssetSpec | null>(null);
  const [activeMovementFsm, setActiveMovementFsm] = useState<GeneratedStateMachineSpec | null>(null);
  const [cartridgeMgc2, setCartridgeMgc2] = useState<{ bytes: Uint8Array; asm: string; crcHex: string } | null>(null);
  const [activeVfxShader, setActiveVfxShader] = useState<FantasyVfxShaderSpec>(() => FANTASY_VFX_SHADER_PRESETS[0]);
  const [dubbingEnabled, setDubbingEnabled] = useState(false);
  const [activeDirectorPlan, setActiveDirectorPlan] = useState<DirectorCreativePlan | null>(null);
  const [extraRules, setExtraRules] = useState<EventSheetRule[]>([]);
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

  const analyticsRef = useRef<AnalyticsSummary>(loadAnalytics());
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
      const prev = analyticsRef.current;
      const next: AnalyticsSummary = {
        ...prev,
        enemiesDefeated: prev.enemiesDefeated + evt.killsDelta,
        parriesLanded: prev.parriesLanded + evt.parriesDelta,
        levelsCleared: prev.levelsCleared + evt.clearedDelta,
        avgFps: Math.round((prev.avgFps * 4 + evt.fps) / 5),
        lastEvent: evt.clearedDelta > 0 ? 'Level cleared' : evt.parriesDelta > 0 ? 'Parry landed' : prev.lastEvent,
      };
      analyticsRef.current = next;
      saveAnalytics(next);
    },
    []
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
    [activeGenreId, activeLevel, aiMode, deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted]
  );

  /**
   * Executes the Prompt -> Reference Search -> GDD -> Auto-Optimization -> Loading Screen ('generating') -> Gameplay ('playing') flow,
   * forging cohesive Image, Music, Video, and World blueprint artifacts in one unified pass and saving into Pustaka User.
   */
  const startPromptGeneration = useCallback(() => {
    if (genTimerRef.current !== null) {
      window.clearTimeout(genTimerRef.current);
      genTimerRef.current = null;
    }

    const seed =
      Math.abs(((Date.now() * 2654435761) ^ Math.floor(Math.random() * 0xffffffff)) % 99999) + 101;
    const forged = forgeCompleteGamePackage(seed, promptText, traits, { diversifyTraits: autoDiversify });
    const nextTraits = forged.effectiveTraits;
    const bp = forged.blueprint;
    const boot = executeMgc2Cartridge(forged.cartridgeBytes);

    if (autoDiversify) {
      applyTraitsChange(nextTraits);
    }

    setActiveBlueprint(bp);
    setActiveGdd(forged.gdd);
    setActiveDirectorPlan(forged.directorPlan);
    setActiveVfxShader(forged.directorPlan.vfxShader);
    setDubbingEnabled(forged.directorPlan.dubbingRequired);
    setGameName(bp.title);
    setActiveGenreId(bp.genreId);
    setRenderMode(boot.simOverrides.renderMode);
    setPhysicsMode(boot.simOverrides.physicsMode);
    setCameraPreset(bp.cameraPreset);
    setHybridMode(bp.hybridMode);
    setAiMode(bp.aiMode);
    setSpeedMul(boot.simOverrides.speedMul);
    setGravityMul(boot.simOverrides.gravityMul);
    setWeather(forged.specV2.weather);
    setActiveLevel(1);

    // Keep exact user-uploaded character lossless if equipped; otherwise equip the forged hero
    const activeHero =
      customCharacter?.customUploadAvatar && customCharacter?.preserveOriginalGraphics
        ? { ...customCharacter, hairStyle: nextTraits.hairStyle, skillStyle: nextTraits.skillStyle }
        : forged.hero;
    setCustomCharacter(activeHero);
    setCustomCover(forged.coverAsset);
    setCustomPropMesh(forged.propMesh);
    setActiveSceneAsset(forged.sceneAsset);
    setActiveUiAsset(forged.uiAsset);
    setActiveMovementFsm(forged.movementFsm);
    setCartridgeMgc2({
      bytes: forged.cartridgeBytes,
      asm: forged.cartridgeAsm,
      crcHex: forged.cartridgeCrcHex,
    });

    const track: GeneratedTrackSpec =
      forged.bgmTrack ?? generateMusicTrack(bp.seed, 'pentatonic', 128, nextTraits.modelId, 'heroic');
    setCustomBgmTrack(track);
    soundEngine.setPreferredCustomTrack(track);
    soundEngine.applySfxPack(forged.sfxPack);

    const nowIso = new Date().toISOString();
    setAudiovisualLibrary((prev) => [
      {
        id: `gen_cover_${bp.seed}`,
        mediaKind: 'image',
        subKind: 'cover',
        title: forged.coverAsset.title,
        prompt: promptText,
        seed: forged.coverAsset.seed,
        createdAt: nowIso,
        traits: nextTraits,
        payload: forged.coverAsset,
      },
      {
        id: `gen_hero_${bp.seed}`,
        mediaKind: 'image',
        subKind: 'character',
        title: `${activeHero.name} (${nextTraits.hairStyle})`,
        prompt: promptText,
        seed: bp.seed,
        createdAt: nowIso,
        traits: nextTraits,
        payload: activeHero,
      },
      {
        id: `gen_scene_${bp.seed}`,
        mediaKind: 'image',
        subKind: 'scene',
        title: forged.sceneAsset.title,
        prompt: promptText,
        seed: forged.sceneAsset.seed,
        createdAt: nowIso,
        traits: nextTraits,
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
        traits: nextTraits,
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
        traits: nextTraits,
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
        traits: nextTraits,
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
      traits: nextTraits,
      blueprint: bp,
      gdd: forged.gdd,
      directorPlan: forged.directorPlan,
      coverAsset: forged.coverAsset,
      propMesh: forged.propMesh,
      sfxPack: forged.sfxPack,
      sceneAsset: forged.sceneAsset,
      uiAsset: forged.uiAsset,
      movementFsm: forged.movementFsm,
      cartridgeAsm: forged.cartridgeAsm,
      cartridgeSizeBytes: forged.cartridgeBytes.byteLength,
    };
    setActivePublishedId(entryId);
    setUserGameLibrary(saveGameToUserLibrary(newEntry));

    const nextWorld = createLevelWorld(1, undefined, bp.genreId);
    if (forged.directorPlan.dubbingRequired && forged.directorPlan.dubbingLines.length > 0) {
      nextWorld.dialogue = `${forged.directorPlan.dubbingLines[0].speaker}: ${forged.directorPlan.dubbingLines[0].text}`;
      forged.directorPlan.dubbingLines.forEach((line, idx) => {
        pushGameDialog(nextWorld, {
          id: `dub_forge_${bp.seed}_${idx}`,
          speaker: line.speaker,
          mood: idx === 0 ? 'heroic' : 'boss',
          text: line.text,
          durationSec: Math.max(3.2, line.durationSec),
        });
      });
    } else {
      nextWorld.dialogue = `${bp.title}: ${bp.levelQuests[0]?.objective ?? 'Collect Shards!'}`;
    }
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
      if (forged.directorPlan.dubbingRequired && forged.directorPlan.dubbingLines[0]) {
        soundEngine.speakDubbingCue(forged.directorPlan.dubbingLines[0]);
      }
    }, 980);
  }, [applyTraitsChange, autoDiversify, customCharacter, deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted, promptText, traits]);

  const handleLaunchPublishedGame = useCallback(
    (entry: PublishedGameEntry) => {
      const bp = entry.blueprint;
      setActivePublishedId(entry.id);
      setActiveBlueprint(bp);
      setActiveGdd(entry.gdd);
      setActiveDirectorPlan(entry.directorPlan ?? null);
      if (entry.directorPlan?.vfxShader) setActiveVfxShader(entry.directorPlan.vfxShader);
      setDubbingEnabled(Boolean(entry.directorPlan?.dubbingRequired));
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
      setCustomCover(entry.coverAsset ?? null);
      setCustomPropMesh(entry.propMesh ?? null);
      setActiveSceneAsset(entry.sceneAsset ?? null);
      setActiveUiAsset(entry.uiAsset ?? null);
      setActiveMovementFsm(entry.movementFsm ?? null);

      const track =
        bp.bgmTrack ?? generateMusicTrack(bp.seed, 'pentatonic', 128, entry.traits.modelId, 'heroic');
      setCustomBgmTrack(track);
      soundEngine.setPreferredCustomTrack(track);
      soundEngine.applySfxPack(entry.sfxPack ?? null);

      if (entry.cartridgeAsm) {
        try {
          const bytes = assembleAsmToMgc2(entry.cartridgeAsm);
          const dec = decodeMgc2Cartridge(bytes);
          setCartridgeMgc2({ bytes, asm: entry.cartridgeAsm, crcHex: dec.payloadCrcHex });
        } catch {
          setCartridgeMgc2(null);
        }
      }

      const updatedLibs = incrementPublishedGamePlays(entry.id);
      setUserGameLibrary(updatedLibs.userLibrary);
      setPublicGameLibrary(updatedLibs.publicLibrary);

      const nextWorld = createLevelWorld(1, undefined, bp.genreId);
      if (entry.directorPlan?.dubbingRequired && entry.directorPlan.dubbingLines[0]) {
        nextWorld.dialogue = `${entry.directorPlan.dubbingLines[0].speaker}: ${entry.directorPlan.dubbingLines[0].text}`;
        pushGameDialog(nextWorld, {
          id: `dub_pub_${bp.seed}`,
          speaker: entry.directorPlan.dubbingLines[0].speaker,
          mood: 'heroic',
          text: entry.directorPlan.dubbingLines[0].text,
          durationSec: 4.0,
        });
      } else {
        nextWorld.dialogue = `${entry.title}: ${bp.levelQuests[0]?.objective ?? 'Collect Shards!'}`;
      }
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
      if (entry.directorPlan?.dubbingRequired && entry.directorPlan.dubbingLines[0]) {
        soundEngine.speakDubbingCue(entry.directorPlan.dubbingLines[0]);
      }
    },
    [deviceProfile.dynamicScale, deviceProfile.powerSaveActive, deviceProfile.targetFps, muted]
  );

  const handlePublishToPublic = useCallback(
    (entryOverride?: PublishedGameEntry) => {
      let target = entryOverride;
      if (!target) {
        if (activePublishedId) {
          target = userGameLibrary.find((g) => g.id === activePublishedId);
        }
        if (!target) {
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
            directorPlan: activeDirectorPlan ?? forged.directorPlan,
            coverAsset: customCover ?? forged.coverAsset,
            propMesh: customPropMesh ?? forged.propMesh,
            sceneAsset: activeSceneAsset ?? forged.sceneAsset,
            uiAsset: activeUiAsset ?? forged.uiAsset,
            movementFsm: activeMovementFsm ?? forged.movementFsm,
            cartridgeAsm: cartridgeMgc2?.asm ?? forged.cartridgeAsm,
            cartridgeSizeBytes: cartridgeMgc2?.bytes.byteLength ?? forged.cartridgeBytes.byteLength,
          };
        }
      }
      const res = publishGameToPublicLibrary(target);
      setUserGameLibrary(res.userLibrary);
      setPublicGameLibrary(res.publicLibrary);
    },
    [
      activeBlueprint,
      activeDirectorPlan,
      activeGdd,
      activeMovementFsm,
      activePublishedId,
      activeSceneAsset,
      activeUiAsset,
      cartridgeMgc2,
      customCover,
      customPropMesh,
      gameName,
      promptText,
      traits,
      userGameLibrary,
    ]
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

  const handleSelectGenre = useCallback((genre: GenreTemplate) => {
    setActiveGenreId(genre.id);
    setRenderMode(genre.renderMode);
    setPhysicsMode(genre.physicsMode);
    setSpeedMul(genre.speedMul);
    setGravityMul(genre.gravityMul);
    setTraits((prev) => ({ ...prev, artStyleId: genre.defaultStyle }));
  }, []);

  const handleApplyCustomModule = useCallback(
    (mod: CustomFeatureModuleResult, rules: EventSheetRule[]) => {
      setSpeedMul((s) => Number(Math.max(0.5, Math.min(2.0, s + mod.speedMulDelta)).toFixed(2)));
      setGravityMul((g) => Number(Math.max(0.0, Math.min(1.8, g + mod.gravityMulDelta)).toFixed(2)));
      if (mod.dubbingEnabled) setDubbingEnabled(true);
      setExtraRules((prev) => [...rules, ...prev].slice(0, 16));
      if (mod.bytecodeScript) {
        const compiled = compileBytecode(mod.bytecodeScript);
        if (compiled.errors.length === 0) {
          runBytecodeVm(compiled.instructions);
        }
      }
    },
    []
  );

  const handleApplyCartridgeAsm = useCallback((asmSource: string): { ok: boolean; bytesLen?: number; crcHex?: string; error?: string } => {
    try {
      const bytes = assembleAsmToMgc2(asmSource);
      const boot = executeMgc2Cartridge(bytes);
      setCartridgeMgc2({ bytes, asm: asmSource, crcHex: boot.cartridge.payloadCrcHex });
      setGameName(boot.cartridge.title);
      setActiveGenreId(boot.cartridge.genreId);
      setRenderMode(boot.simOverrides.renderMode);
      setPhysicsMode(boot.simOverrides.physicsMode);
      setSpeedMul(boot.simOverrides.speedMul);
      setGravityMul(boot.simOverrides.gravityMul);
      setTraits((prev) => ({ ...prev, ...boot.cartridge.traits }));
      return { ok: true, bytesLen: bytes.byteLength, crcHex: boot.cartridge.payloadCrcHex };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Invalid MASM source' };
    }
  }, []);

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
        autoDiversify={autoDiversify}
        setAutoDiversify={setAutoDiversify}
        onStartPlay={() => launchGame(activeLevel)}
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
        directorPlan={activeDirectorPlan}
        coverAsset={customCover}
        hero={customCharacter}
        cartridgeSizeBytes={cartridgeMgc2?.bytes.byteLength}
        cartridgeCrcHex={cartridgeMgc2?.crcHex}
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
    // Screen 4: Manual Wizard + 3-Generator Editor ('studio')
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
        customCover={customCover}
        onApplyCover={setCustomCover}
        onApplySceneAsset={setActiveSceneAsset}
        onApplyUiAsset={setActiveUiAsset}
        onApplyMovementFsm={setActiveMovementFsm}
        cartridgeMgc2={cartridgeMgc2}
        onApplyCartridgeAsm={handleApplyCartridgeAsm}
        activeBgmTrack={customBgmTrack}
        onApplyBgmTrack={handleApplyBgmTrack}
        audiovisualLibrary={audiovisualLibrary}
        onSaveLibraryAsset={handleSaveLibraryAsset}
        onRemoveLibraryItem={handleRemoveLibraryItem}
        cameraPreset={cameraPreset}
        aiMode={aiMode}
        setAiMode={setAiMode}
        activeGdd={activeGdd}
        activeGenreId={activeGenreId}
        onSelectGenre={handleSelectGenre}
        speedMul={speedMul}
        setSpeedMul={setSpeedMul}
        gravityMul={gravityMul}
        setGravityMul={setGravityMul}
        onApplyPropMesh={setCustomPropMesh}
        activeVfxShader={activeVfxShader}
        onSelectVfxShader={setActiveVfxShader}
        dubbingEnabled={dubbingEnabled}
        setDubbingEnabled={setDubbingEnabled}
        onApplyCustomModule={handleApplyCustomModule}
        onPublishToPublic={() => handlePublishToPublic()}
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
      <GameShell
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
        customPropMesh={customPropMesh}
        sceneAsset={activeSceneAsset}
        uiAsset={activeUiAsset}
        movementFsm={activeMovementFsm}
        activeVfxShader={activeVfxShader}
        activeGdd={activeGdd}
        eventRules={extraRules}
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
      {screenNode}
      <OfflineToast isOnline={isOnline} lang={lang} shellState={shellState} />
    </>
  );
}
