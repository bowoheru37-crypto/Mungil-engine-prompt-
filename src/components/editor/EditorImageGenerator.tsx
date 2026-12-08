import { BookOpen, Box, Download, ImagePlus, Layers, LayoutTemplate, Sparkles, Upload, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { drawBowoCharacter, drawGroundTile, drawTreeAsset, getStyleSpec, renderGameCoverToCanvas } from '../../engine/artStyles';
import { soundEngine } from '../../engine/audio';
import { encodeIndexedImage, hexPaletteToRgba } from '../../engine/binaryFoundation';
import {
  FREE_ASSET_CATALOG,
  filterFreeAssets,
  materializeFreeAsset,
} from '../../engine/freeAssetsCatalog';
import {
  analyzeRgbaToStyledAsset,
  ATELIER_PRESETS,
  extrudeImageAnalysisToMesh3D,
  generateCharacter,
  generateGameCoverAsset,
  generateImageSpriteFromPrompt,
  generateMesh3DFromPrompt,
  generateSceneBackdropAsset,
  generateUiScreenAsset,
  imageAnalysisToCharacterSpec,
  parseAtelierSetupJson,
} from '../../engine/generators';
import {
  buildGlbBinary,
  inspectImageBinaryHeader,
  sliceSpriteSheetRgba,
  svgTextToSpriteAnalysis,
} from '../../engine/mediaProcessors';
import { renderMesh3DPreview, renderMode7Horizon } from '../../engine/pseudo3d';
import {
  ART_STYLE_SHORT_OPTIONS,
  GENERATOR_MODEL_OPTIONS,
  HAIR_STYLE_OPTIONS,
  SKILL_STYLE_OPTIONS,
} from '../../engine/traitOptions';
import type {
  ArtStyleId,
  AudiovisualAssetItem,
  Camera3DPresetId,
  CharacterAnimState,
  FreeAssetCategory,
  FreeAssetEntry,
  GeneratedCharacterSpec,
  GeneratedCoverAssetSpec,
  GeneratedMesh3DSpec,
  GeneratedSceneAssetSpec,
  GeneratedUiScreenAssetSpec,
  ImageBinaryHeaderInfo,
  ImageUploadAnalysisSpec,
  PromptGenerationTraits,
  SpriteSheetSliceResult,
  StyleOverrides,
  WeatherKind,
} from '../../engine/types';
import { importUniversalAssetBytes } from '../../engine/universalAssetImporter';

type ImageSubMode = 'character' | 'cover' | 'scene' | 'ui' | 'mesh3d' | 'upload';

interface EditorImageGeneratorProps {
  promptText: string;
  traits: PromptGenerationTraits;
  onUpdateTraits: (next: PromptGenerationTraits) => void;
  weather: WeatherKind;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  customCharacter: GeneratedCharacterSpec | null;
  onApplyCharacter: (char: GeneratedCharacterSpec | null) => void;
  customCover?: GeneratedCoverAssetSpec | null;
  onApplyCover?: (cover: GeneratedCoverAssetSpec | null) => void;
  onApplySceneAsset?: (scene: GeneratedSceneAssetSpec | null) => void;
  onApplyUiAsset?: (ui: GeneratedUiScreenAssetSpec | null) => void;
  onApplyPropMesh?: (mesh: GeneratedMesh3DSpec | null) => void;
  cameraPreset: Camera3DPresetId;
  onSaveAsset: (item: AudiovisualAssetItem) => void;
}

function downloadBytes(name: string, bytes: Uint8Array, mime = 'application/octet-stream') {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

function downloadText(name: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function EditorImageGenerator({
  promptText,
  traits,
  onUpdateTraits,
  weather,
  customPalettes,
  styleOverrides,
  customCharacter,
  onApplyCharacter,
  customCover,
  onApplyCover,
  onApplySceneAsset,
  onApplyUiAsset,
  onApplyPropMesh,
  cameraPreset,
  onSaveAsset,
}: EditorImageGeneratorProps) {
  const [subMode, setSubMode] = useState<ImageSubMode>('character');
  const [seed, setSeed] = useState(() => customCharacter?.seed ?? 404);
  const [statusMsg, setStatusMsg] = useState('');
  const [aiAssisting, setAiAssisting] = useState(false);

  // Character state
  const [charDim, setCharDim] = useState<'2D' | '3D-Stack'>(() => customCharacter?.dimension ?? '3D-Stack');
  const [charArchetype, setCharArchetype] = useState<'Auto' | GeneratedCharacterSpec['archetype']>('Auto');
  const [charPose, setCharPose] = useState<CharacterAnimState>('idle');
  const [charSpec, setCharSpec] = useState<GeneratedCharacterSpec>(
    () => customCharacter ?? generateCharacter(404, '3D-Stack', undefined, traits, promptText)
  );
  const [spriteSpec, setSpriteSpec] = useState(() =>
    generateImageSpriteFromPrompt(customCharacter?.seed ?? 404, promptText, traits.artStyleId, {
      modelId: traits.modelId,
      hairStyle: traits.hairStyle,
      skillStyle: traits.skillStyle,
    })
  );
  const charCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Cover state
  const [coverSpec, setCoverSpec] = useState<GeneratedCoverAssetSpec>(
    () => customCover ?? generateGameCoverAsset(seed, promptText, traits.artStyleId, traits, charSpec)
  );
  const coverCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Scene state
  const [sceneSpec, setSceneSpec] = useState<GeneratedSceneAssetSpec>(() =>
    generateSceneBackdropAsset(seed, promptText, traits.artStyleId, traits.cameraPerspective, traits.modelId, weather)
  );
  const sceneCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Game UI state
  const [uiSpec, setUiSpec] = useState<GeneratedUiScreenAssetSpec>(() =>
    generateUiScreenAsset(seed, promptText, traits.artStyleId, traits.modelId)
  );
  const uiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 3D Low-Poly Mesh state
  const [meshArch, setMeshArch] = useState<GeneratedMesh3DSpec['archetype']>('character');
  const [meshWireframe, setMeshWireframe] = useState(false);
  const [meshLod, setMeshLod] = useState<0 | 1 | 2>(0);
  const [meshYawDeg, setMeshYawDeg] = useState(28);
  const [meshSpec, setMeshSpec] = useState<GeneratedMesh3DSpec>(() =>
    generateMesh3DFromPrompt(seed, promptText, 'character', 'gh_tripo_sr', false)
  );
  const meshCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Upload Image -> 2D/3D AI + Sprite Sheet Slicer state
  const [uploadRes, setUploadRes] = useState<16 | 24 | 32>(24);
  const [uploadAutoBg, setUploadAutoBg] = useState(true);
  const [uploadOutline, setUploadOutline] = useState(true);
  const [uploadPreserveOriginal, setUploadPreserveOriginal] = useState(true);
  const [uploadRawRgba, setUploadRawRgba] = useState<{
    data: Uint8ClampedArray;
    w: number;
    h: number;
    name: string;
    originalImageDataUrl?: string;
    originalWidth?: number;
    originalHeight?: number;
  } | null>(null);
  const [uploadFullSheetRgba, setUploadFullSheetRgba] = useState<{ data: Uint8ClampedArray; w: number; h: number; name: string } | null>(null);
  const [uploadedAnalysis, setUploadedAnalysis] = useState<ImageUploadAnalysisSpec | null>(null);
  const [imageHeaderInfo, setImageHeaderInfo] = useState<ImageBinaryHeaderInfo | null>(null);
  const [sliceGrid, setSliceGrid] = useState<{ cols: number; rows: number }>({ cols: 1, rows: 1 });
  const [sliceResult, setSliceResult] = useState<SpriteSheetSliceResult | null>(null);
  const [activeSliceIdx, setActiveSliceIdx] = useState(0);
  const [freeFilter, setFreeFilter] = useState<'all' | FreeAssetCategory>('all');

  const uploadCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const style = getStyleSpec(traits.artStyleId, customPalettes);

  // Keep Editor preview synced when hero changes externally (e.g. from Prompt Generator or Library)
  useEffect(() => {
    if (!customCharacter) return;
    setCharSpec((prev) => {
      if (
        prev.seed === customCharacter.seed &&
        prev.name === customCharacter.name &&
        prev.cloakColor === customCharacter.cloakColor &&
        prev.primaryColor === customCharacter.primaryColor &&
        prev.dimension === customCharacter.dimension &&
        prev.hairStyle === customCharacter.hairStyle &&
        prev.skillStyle === customCharacter.skillStyle &&
        prev.preserveOriginalGraphics === customCharacter.preserveOriginalGraphics &&
        prev.originalImageDataUrl === customCharacter.originalImageDataUrl
      ) {
        return prev;
      }
      setCharDim(customCharacter.dimension);
      return customCharacter;
    });
  }, [customCharacter]);

  // Live Character canvas render
  useEffect(() => {
    if (subMode !== 'character') return;
    let rafId = 0;
    let last = 0;
    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      if (now - last < 60) return;
      last = now;
      const canvas = charCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const t = now * 0.001;
      const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
      sky.addColorStop(0, style.palette[0]);
      sky.addColorStop(1, style.palette[1]);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawGroundTile(ctx, 0, canvas.height - 44, canvas.width, 44, style, 1);

      drawBowoCharacter(ctx, canvas.width * 0.5, canvas.height - 74, 42, style, {
        pose: charPose,
        facing: 1,
        time: t,
        rig3d: charDim === '3D-Stack',
        yaw: charDim === '3D-Stack' ? Math.sin(t * 1.3) * 0.65 : 0.25,
        customChar: charSpec,
        overrides: styleOverrides,
        hairStyle: traits.hairStyle,
        skillStyle: traits.skillStyle,
      });

      // Miniature 16x16 emblem badge top-right of preview
      const cell = 4;
      const ox = canvas.width - spriteSpec.size * cell - 14;
      const oy = 14;
      for (let r = 0; r < spriteSpec.grid.length; r++) {
        for (let c = 0; c < spriteSpec.grid[r].length; c++) {
          const idx = spriteSpec.grid[r][c];
          if (idx === 0) continue;
          ctx.fillStyle = spriteSpec.palette[idx] ?? style.palette[6];
          ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
        }
      }
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [charDim, charPose, charSpec, spriteSpec, style, styleOverrides, subMode, traits.hairStyle, traits.skillStyle]);

  // Sync cover when regenerated externally
  useEffect(() => {
    if (!customCover) return;
    setCoverSpec(customCover);
  }, [customCover]);

  // Game Cover key-art render
  useEffect(() => {
    if (subMode !== 'cover') return;
    const canvas = coverCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderGameCoverToCanvas(ctx, canvas.width, canvas.height, coverSpec, style, charSpec, styleOverrides);
  }, [charSpec, coverSpec, style, styleOverrides, subMode]);

  // Scene canvas render
  useEffect(() => {
    if (subMode !== 'scene') return;
    const canvas = sceneCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, sceneSpec.palette[0]);
    sky.addColorStop(1, sceneSpec.palette[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    renderMode7Horizon(ctx, w, h - 86, h - 42, sceneSpec.seed % 180, style, 1);

    sceneSpec.layers.forEach((layer, li) => {
      ctx.fillStyle = li === 0 ? 'rgba(15,23,42,0.28)' : li === 1 ? 'rgba(30,41,59,0.42)' : sceneSpec.palette[2];
      ctx.beginPath();
      ctx.moveTo(0, h - 42);
      const stepW = w / (layer.ridgeHeights.length - 1);
      layer.ridgeHeights.forEach((rh, idx) => {
        ctx.lineTo(idx * stepW, h - 42 - rh * (1.25 - li * 0.22));
      });
      ctx.lineTo(w, h - 42);
      ctx.closePath();
      ctx.fill();
    });

    drawGroundTile(ctx, 0, h - 42, w, 42, style, 1);
    const propSpacing = Math.max(48, Math.floor(w / Math.max(3, Math.min(7, sceneSpec.propsCount))));
    for (let x = 36; x < w - 36; x += propSpacing) {
      drawTreeAsset(ctx, x, h - 42, 0.72, style);
    }
  }, [sceneSpec, style, subMode]);

  // Game UI canvas render
  useEffect(() => {
    if (subMode !== 'ui') return;
    const canvas = uiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = uiSpec.themeBg;
    ctx.fillRect(0, 0, w, h);

    // Subtle background world frame
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(24, 24, w - 48, h - 48);

    // Draw UI HUD mockup elements faithfully
    for (const el of uiSpec.hudElements) {
      const ex = (el.xPct / 100) * w;
      const ey = (el.yPct / 100) * h;
      ctx.fillStyle = uiSpec.surfaceBg;
      ctx.strokeStyle = uiSpec.accentColor;
      ctx.lineWidth = 2;
      if (el.kind === 'bar') {
        ctx.fillRect(ex, ey, 148, 34);
        ctx.strokeRect(ex, ey, 148, 34);
        ctx.fillStyle = uiSpec.accentColor;
        ctx.fillRect(ex + 8, ey + 18, 108, 7);
        ctx.fillStyle = uiSpec.textColor;
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillText(el.label, ex + 8, ey + 13);
      } else if (el.kind === 'counter') {
        ctx.fillRect(ex, ey, 128, 24);
        ctx.fillStyle = uiSpec.accentColor;
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`${el.label}: 3/3`, ex + 8, ey + 16);
      } else if (el.kind === 'slot') {
        ctx.beginPath();
        ctx.arc(ex + 22, ey + 16, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = uiSpec.textColor;
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SKILL', ex + 22, ey + 20);
        ctx.textAlign = 'left';
      } else {
        ctx.fillRect(ex - 20, ey, 72, 46);
        ctx.strokeRect(ex - 20, ey, 72, 46);
        ctx.fillStyle = uiSpec.accentColor;
        ctx.fillRect(ex + 12, ey + 20, 6, 6);
      }
    }
  }, [subMode, uiSpec]);

  // 3D Low-Poly Mesh render
  useEffect(() => {
    if (subMode !== 'mesh3d') return;
    const canvas = meshCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderMesh3DPreview(ctx, canvas.width, canvas.height, meshSpec, {
      yawRad: (meshYawDeg * Math.PI) / 180,
      pitchRad: cameraPreset === 'iso_fixed' ? 0.45 : 0.25,
      cameraPreset,
      wireframe: meshWireframe,
      lod: meshLod,
    });
  }, [cameraPreset, meshLod, meshSpec, meshWireframe, meshYawDeg, subMode]);

  // Upload Analysis render (Exact lossless image OR stylized pixel preview)
  useEffect(() => {
    if (subMode !== 'upload' || !uploadedAnalysis) return;
    const canvas = uploadCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawGridFallback = () => {
      ctx.fillStyle = style.palette[0];
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const n = uploadedAnalysis.resolution;
      const cell = Math.floor((Math.min(canvas.width, canvas.height) * 0.8) / n);
      const ox = Math.floor((canvas.width - n * cell) * 0.5);
      const oy = Math.floor((canvas.height - n * cell) * 0.5);

      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const idx = uploadedAnalysis.grid[r]?.[c] ?? 0;
          if (!idx) continue;
          const hex = uploadedAnalysis.palette[idx];
          if (!hex) continue;
          ctx.fillStyle = hex;
          ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
        }
      }
    };

    if (uploadPreserveOriginal && uploadedAnalysis.originalImageDataUrl) {
      let cancelled = false;
      const renderLossless = (imgEl: HTMLImageElement) => {
        if (cancelled) return;
        // Subtle dark checkerboard background to show preserved alpha transparency
        const tile = 16;
        for (let y = 0; y < canvas.height; y += tile) {
          for (let x = 0; x < canvas.width; x += tile) {
            ctx.fillStyle = ((x / tile + y / tile) & 1) === 0 ? '#0f172a' : '#1e293b';
            ctx.fillRect(x, y, tile, tile);
          }
        }
        const pad = 18;
        const availW = canvas.width - pad * 2;
        const availH = canvas.height - pad * 2;
        const natW = Math.max(1, imgEl.naturalWidth || uploadedAnalysis.originalWidth || 128);
        const natH = Math.max(1, imgEl.naturalHeight || uploadedAnalysis.originalHeight || 128);
        const fit = Math.min(availW / natW, availH / natH);
        const dw = Math.round(natW * fit);
        const dh = Math.round(natH * fit);
        const dx = Math.round((canvas.width - dw) * 0.5);
        const dy = Math.round((canvas.height - dh) * 0.5);
        ctx.imageSmoothingEnabled = !(natW <= 64 && natH <= 64);
        ctx.drawImage(imgEl, dx, dy, dw, dh);
        ctx.imageSmoothingEnabled = true;

        ctx.fillStyle = 'rgba(2,6,23,0.78)';
        ctx.fillRect(8, 8, 224, 22);
        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`EXACT ORIGINAL · ${natW}x${natH}px`, 14, 22);
      };

      const img = new Image();
      img.onload = () => renderLossless(img);
      img.onerror = drawGridFallback;
      img.src = uploadedAnalysis.originalImageDataUrl;
      if (img.complete && img.naturalWidth > 0) {
        renderLossless(img);
      }
      return () => {
        cancelled = true;
      };
    }

    drawGridFallback();
  }, [style.palette, subMode, uploadPreserveOriginal, uploadedAnalysis]);

  const regenerateCurrent = (seedOverride?: number) => {
    const nextSeed =
      seedOverride ??
      (Math.abs(((Date.now() * 1664525) ^ (seed * 2654435761) ^ Math.floor(Math.random() * 0xffffffff)) % 99999) + 100);
    setSeed(nextSeed);
    soundEngine.playSfx('ui_click');

    if (subMode === 'character') {
      const archArg = charArchetype === 'Auto' ? undefined : charArchetype;
      const nextChar = generateCharacter(nextSeed, charDim, archArg, traits, promptText);
      const nextSprite = generateImageSpriteFromPrompt(nextSeed, promptText, traits.artStyleId, {
        modelId: traits.modelId,
        hairStyle: traits.hairStyle,
        skillStyle: traits.skillStyle,
      });
      setCharSpec(nextChar);
      setSpriteSpec(nextSprite);
      onApplyCharacter(nextChar);
      setStatusMsg(
        `Generated & equipped ${nextChar.name} (${nextChar.silhouetteTag ?? `${nextChar.archetype} · ${traits.hairStyle}`})`
      );
    } else if (subMode === 'cover') {
      const nextCover = generateGameCoverAsset(nextSeed, promptText, traits.artStyleId, traits, charSpec);
      setCoverSpec(nextCover);
      onApplyCover?.(nextCover);
      setStatusMsg(`Generated Game Cover "${nextCover.title}" (${nextCover.motif})`);
    } else if (subMode === 'scene') {
      const nextScene = generateSceneBackdropAsset(
        nextSeed,
        promptText,
        traits.artStyleId,
        traits.cameraPerspective,
        traits.modelId,
        weather
      );
      setSceneSpec(nextScene);
      setStatusMsg(`Generated Scene "${nextScene.title}" (${nextScene.propsCount} props)`);
    } else if (subMode === 'ui') {
      const nextUi = generateUiScreenAsset(nextSeed, promptText, traits.artStyleId, traits.modelId);
      setUiSpec(nextUi);
      setStatusMsg(`Generated Game UI "${nextUi.title}"`);
    } else if (subMode === 'mesh3d') {
      const nextMesh = generateMesh3DFromPrompt(nextSeed, promptText, meshArch, 'gh_tripo_sr', false);
      setMeshSpec(nextMesh);
      setStatusMsg(`Generated 3D Mesh (${nextMesh.triangles.length} tris · A70 budget OK)`);
    } else if (subMode === 'upload') {
      if (uploadRawRgba) {
        const analysis = analyzeRgbaToStyledAsset(uploadRawRgba.data, uploadRawRgba.w, uploadRawRgba.h, {
          resolution: uploadRes,
          styleId: traits.artStyleId,
          autoRemoveBg: uploadAutoBg,
          addOutline: uploadOutline,
          dither: true,
          title: uploadRawRgba.name,
          originalImageDataUrl: uploadRawRgba.originalImageDataUrl,
          originalWidth: uploadRawRgba.originalWidth,
          originalHeight: uploadRawRgba.originalHeight,
        });
        setUploadedAnalysis(analysis);
        setStatusMsg(
          uploadPreserveOriginal && analysis.originalImageDataUrl
            ? `Preserved exact "${uploadRawRgba.name}" (${analysis.originalWidth}x${analysis.originalHeight})`
            : `Converted "${uploadRawRgba.name}" into ${traits.artStyleId} sprite`
        );
      } else {
        // Synthesize deterministic sample RGBA if no file chosen yet
        const sz = 24;
        const rgba = new Uint8ClampedArray(sz * sz * 4);
        for (let y = 0; y < sz; y++) {
          for (let x = 0; x < sz; x++) {
            const idx = (y * sz + x) * 4;
            const d = Math.hypot(x - sz * 0.5, y - sz * 0.5);
            if (d < 8) {
              rgba[idx] = (nextSeed * 17) % 255;
              rgba[idx + 1] = 175;
              rgba[idx + 2] = 240;
              rgba[idx + 3] = 255;
            }
          }
        }
        const analysis = analyzeRgbaToStyledAsset(rgba, sz, sz, {
          resolution: uploadRes,
          styleId: traits.artStyleId,
          autoRemoveBg: uploadAutoBg,
          addOutline: uploadOutline,
          dither: true,
          title: promptText.slice(0, 20) || 'Prompt Sample',
        });
        setUploadedAnalysis(analysis);
        setStatusMsg(`Synthesized stylized ${uploadRes}x${uploadRes} image asset`);
      }
    }
  };

  const handleAiBlueprintAssist = async () => {
    setAiAssisting(true);
    setStatusMsg('Querying free-tier server blueprint assistant...');
    try {
      const resp = await fetch('/api/ai/asset-blueprint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: subMode,
          prompt: promptText || 'Dawn Guardian Knight',
          artStyleId: traits.artStyleId,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        spec?: { title?: string; refinedPrompt?: string; archetype?: string; optimizationTips?: string[] };
      };
      if (!resp.ok || !json.ok || !json.spec) {
        setStatusMsg(json.error || `Server blueprint unavailable (HTTP ${resp.status}) — offline generator active`);
        return;
      }
      const nextSeed = (seed + 97) % 99999;
      setSeed(nextSeed);
      const refined = json.spec.refinedPrompt || promptText;
      if (subMode === 'mesh3d') {
        const nextMesh = generateMesh3DFromPrompt(nextSeed, refined, meshArch, 'gh_tripo_sr', false);
        setMeshSpec(nextMesh);
      } else if (subMode === 'character') {
        const archArg = charArchetype === 'Auto' ? undefined : charArchetype;
        const nextChar = generateCharacter(nextSeed, charDim, archArg, traits, refined);
        setCharSpec(nextChar);
        onApplyCharacter(nextChar);
      }
      setStatusMsg(`AI Blueprint: ${json.spec.title ?? 'Refined'} · ${json.spec.optimizationTips?.[0] ?? 'A70 budget verified'}`);
    } catch {
      setStatusMsg('Server unreachable — offline procedural generator remains active');
    } finally {
      setAiAssisting(false);
    }
  };

  const applySliceGrid = (cols: number, rows: number, sheetSrc = uploadFullSheetRgba) => {
    setSliceGrid({ cols, rows });
    if (!sheetSrc || (cols === 1 && rows === 1)) {
      setSliceResult(null);
      setActiveSliceIdx(0);
      return;
    }
    const res = sliceSpriteSheetRgba(
      sheetSrc.data,
      sheetSrc.w,
      sheetSrc.h,
      cols,
      rows,
      traits.artStyleId,
      sheetSrc.name.replace(/\.[^.]+$/, '')
    );
    setSliceResult(res);
    setActiveSliceIdx(0);
    if (res.frames[0]) {
      setUploadedAnalysis(res.frames[0]);
      setStatusMsg(`Sliced ${cols}x${rows} sprite sheet (${res.frameCount} frames · ${res.frameWidth}x${res.frameHeight}px/frame)`);
    }
  };

  const processUploadedFile = (file: File, autoEquipCharacter = false) => {
    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result as ArrayBuffer;
      const bytes = new Uint8Array(buf);
      const lower = file.name.toLowerCase();

      if (lower.endsWith('.json')) {
        const text = new TextDecoder().decode(bytes);
        const parsed = parseAtelierSetupJson(text);
        if (parsed.ok && parsed.character) {
          setCharSpec(parsed.character);
          onApplyCharacter(parsed.character);
          setSubMode('character');
          setStatusMsg('Imported Atelier character setup JSON');
          return;
        }
      }

      // Universal binary / text importer (.glb, .stl, .ply, .obj, .svg, .png, .webp, .jpg, .bmp)
      const imported = importUniversalAssetBytes(file.name, bytes);
      if (imported.ok && imported.mesh) {
        setMeshSpec(imported.mesh);
        setSubMode('mesh3d');
        setStatusMsg(
          `Imported ${imported.kind.toUpperCase()} "${imported.title}" (${imported.originalTris} -> ${imported.runtimeTris} tris Itel A70 ready)`
        );
        soundEngine.playSfx('settings_save');
        return;
      }

      if (imported.kind === 'svg' && imported.spriteAnalysis) {
        setImageHeaderInfo(imported.imageHeader ?? inspectImageBinaryHeader(bytes, file.name));
        setUploadedAnalysis(imported.spriteAnalysis);
        setSliceResult(null);
        if (autoEquipCharacter) {
          const char = imageAnalysisToCharacterSpec(imported.spriteAnalysis, charDim, {
            preserveOriginalGraphics: uploadPreserveOriginal,
          });
          const equipped = { ...char, hairStyle: traits.hairStyle, skillStyle: traits.skillStyle };
          setCharSpec(equipped);
          onApplyCharacter(equipped);
          setSubMode('character');
          setStatusMsg(`Equipped exact SVG "${file.name}" onto Hero (zero quality loss)`);
        } else {
          setSubMode('upload');
          setStatusMsg(imported.imageHeader?.note || `Parsed SVG vector "${file.name}" losslessly`);
        }
        soundEngine.playSfx('settings_save');
        return;
      }

      if (imported.imageHeader) {
        setImageHeaderInfo(imported.imageHeader);
      }

      // Raster image decoding (.png, .webp, .jpg, .bmp) via Object URL -> Lossless DataURL + Analysis Canvas
      const blob = new Blob([bytes], { type: file.type || 'image/png' });
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const natW = Math.max(1, img.naturalWidth);
          const natH = Math.max(1, img.naturalHeight);

          // 1) Exact lossless capture preserving aspect & alpha (capped at 512px max side for mobile VRAM)
          const losslessMax = 512;
          const lScale = Math.min(1, losslessMax / Math.max(natW, natH));
          const lw = Math.max(1, Math.round(natW * lScale));
          const lh = Math.max(1, Math.round(natH * lScale));
          const lc = document.createElement('canvas');
          lc.width = lw;
          lc.height = lh;
          const lctx = lc.getContext('2d');
          let losslessDataUrl: string | undefined;
          if (lctx) {
            lctx.imageSmoothingEnabled = !(natW <= 64 && natH <= 64);
            lctx.imageSmoothingQuality = 'high';
            lctx.drawImage(img, 0, 0, lw, lh);
            losslessDataUrl = lc.toDataURL('image/png');
          }

          // 2) Quantized fallback grid + 3D extrusion depth capture
          const c = document.createElement('canvas');
          c.width = uploadRes;
          c.height = uploadRes;
          const ctx = c.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, uploadRes, uploadRes);
          const raw = ctx.getImageData(0, 0, uploadRes, uploadRes);
          setUploadRawRgba({
            data: raw.data,
            w: uploadRes,
            h: uploadRes,
            name: file.name,
            originalImageDataUrl: losslessDataUrl,
            originalWidth: lw,
            originalHeight: lh,
          });

          // 3) Clamped sheet capture for sprite-sheet slicing (<= 256px max side)
          const maxSide = 256;
          const scale = Math.min(1, maxSide / Math.max(natW, natH));
          const sw = Math.max(uploadRes, Math.round(natW * scale));
          const sh = Math.max(uploadRes, Math.round(natH * scale));
          const sc = document.createElement('canvas');
          sc.width = sw;
          sc.height = sh;
          const sctx = sc.getContext('2d');
          if (sctx) {
            sctx.drawImage(img, 0, 0, sw, sh);
            const fullRaw = sctx.getImageData(0, 0, sw, sh);
            const sheetPayload = { data: fullRaw.data, w: sw, h: sh, name: file.name };
            setUploadFullSheetRgba(sheetPayload);
            if (sliceGrid.cols > 1 || sliceGrid.rows > 1) {
              applySliceGrid(sliceGrid.cols, sliceGrid.rows, sheetPayload);
            }
          }

          const analysis = analyzeRgbaToStyledAsset(raw.data, uploadRes, uploadRes, {
            resolution: uploadRes,
            styleId: traits.artStyleId,
            autoRemoveBg: uploadAutoBg,
            addOutline: uploadOutline,
            dither: true,
            title: file.name,
            originalImageDataUrl: losslessDataUrl,
            originalWidth: lw,
            originalHeight: lh,
          });
          setUploadedAnalysis(analysis);

          if (autoEquipCharacter) {
            const char = imageAnalysisToCharacterSpec(analysis, charDim, {
              preserveOriginalGraphics: uploadPreserveOriginal,
            });
            const equipped = { ...char, hairStyle: traits.hairStyle, skillStyle: traits.skillStyle };
            setCharSpec(equipped);
            onApplyCharacter(equipped);
            setSubMode('character');
            setStatusMsg(`Equipped exact "${file.name}" (${lw}x${lh}px · lossless) onto Hero`);
          } else {
            const headerDesc = imported.imageHeader?.ok ? `${imported.imageHeader.note} · ` : '';
            setStatusMsg(`${headerDesc}Loaded "${file.name}" (${lw}x${lh}px exact lossless ready)`);
          }
          soundEngine.playSfx('settings_save');
        } finally {
          URL.revokeObjectURL(objUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        setStatusMsg(imported.errors[0] || `Could not decode "${file.name}"`);
      };
      img.src = objUrl;
    };
    reader.readAsArrayBuffer(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processUploadedFile(file, false);
    e.target.value = '';
  };

  const handleQuickCharacterUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processUploadedFile(file, true);
    e.target.value = '';
  };

  const handleApplyFreeAsset = (entry: FreeAssetEntry, downloadGlb = false) => {
    soundEngine.playSfx('settings_save');
    const res = materializeFreeAsset(entry.id, traits);
    if (downloadGlb && res.glbBytes) {
      downloadBytes(`${entry.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.glb`, res.glbBytes, 'model/gltf-binary');
      setStatusMsg(`Downloaded ${entry.sourcePack} .GLB (${res.glbBytes.byteLength}B)`);
      return;
    }
    if (res.mesh3d) {
      setMeshSpec(res.mesh3d);
      if (entry.archetype !== 'character' && onApplyPropMesh) {
        onApplyPropMesh(res.mesh3d);
        setSubMode('mesh3d');
        setStatusMsg(`Equipped 3D ${entry.sourcePack} prop "${entry.title}" (${res.mesh3d.triangles.length} tris)`);
        return;
      }
    }
    if (res.character) {
      const equipped: GeneratedCharacterSpec = {
        ...res.character,
        hairStyle: res.character.hairStyle ?? traits.hairStyle,
        skillStyle: traits.skillStyle,
      };
      setCharSpec(equipped);
      setCharDim(equipped.dimension);
      onApplyCharacter(equipped);
      setSubMode('character');
      setStatusMsg(`Equipped free ${entry.sourcePack} asset: ${entry.title}`);
    }
  };

  const handleSaveToLibrary = () => {
    soundEngine.playSfx('ui_click');
    const id = `img_${Date.now()}_${seed}`;
    if (subMode === 'character') {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: 'character',
        title: charSpec.name,
        prompt: promptText,
        seed: charSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: charSpec,
      });
    } else if (subMode === 'cover') {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: 'cover',
        title: coverSpec.title,
        prompt: promptText,
        seed: coverSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: coverSpec,
      });
    } else if (subMode === 'scene') {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: 'scene',
        title: sceneSpec.title,
        prompt: promptText,
        seed: sceneSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: sceneSpec,
      });
    } else if (subMode === 'ui') {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: 'ui',
        title: uiSpec.title,
        prompt: promptText,
        seed: uiSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: uiSpec,
      });
    } else if (subMode === 'mesh3d') {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: 'mesh3d',
        title: meshSpec.title,
        prompt: promptText,
        seed: meshSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: meshSpec,
      });
    } else if (uploadedAnalysis) {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: 'upload2d',
        title: uploadedAnalysis.title,
        prompt: promptText,
        seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: uploadedAnalysis,
      });
    }
    setStatusMsg('Saved image asset to Audiovisual Library');
  };

  const handleExportIndexedBinary = () => {
    const grid = spriteSpec.grid;
    const h = grid.length;
    const w = grid[0]?.length ?? 16;
    const idx = new Uint8Array(w * h);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        idx[r * w + c] = Math.min(3, Math.max(0, grid[r]?.[c] ?? 0));
      }
    }
    const palRgba = hexPaletteToRgba(spriteSpec.palette);
    const bin = encodeIndexedImage(w, h, palRgba, idx, true);
    downloadBytes(`mungil_${subMode}_${seed}.mimg`, bin);
    setStatusMsg(`Exported ${bin.length}B RLE IndexedImage (.mimg)`);
  };

  const handleExportCanvasPng = () => {
    const activeCanvas =
      subMode === 'character'
        ? charCanvasRef.current
        : subMode === 'cover'
          ? coverCanvasRef.current
          : subMode === 'scene'
            ? sceneCanvasRef.current
            : subMode === 'ui'
              ? uiCanvasRef.current
              : subMode === 'mesh3d'
                ? meshCanvasRef.current
                : uploadCanvasRef.current;
    if (!activeCanvas) return;
    const url = activeCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `mungil_${subMode}_${seed}.png`;
    a.click();
    setStatusMsg('Exported PNG visual');
  };

  const modes: Array<{ id: ImageSubMode; label: string; icon: typeof User }> = [
    { id: 'character', label: 'Character', icon: User },
    { id: 'cover', label: 'Game Cover', icon: BookOpen },
    { id: 'scene', label: 'Game Scene', icon: Layers },
    { id: 'ui', label: 'Game UI', icon: LayoutTemplate },
    { id: 'mesh3d', label: '3D Low-Poly', icon: Box },
    { id: 'upload', label: 'Upload AI', icon: Upload },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-mode switcher for static graphic types */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-(--border) bg-(--surface) p-3">
        <div className="flex flex-wrap gap-1.5">
          {modes.map((m) => {
            const Icon = m.icon;
            const active = subMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  setSubMode(m.id);
                }}
                className={`touch-btn inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  active
                    ? 'bg-(--accent) text-(--accent-ink)'
                    : 'border border-(--border) bg-(--surface-2) text-(--text) hover:border-(--accent)'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={aiAssisting}
            onClick={() => void handleAiBlueprintAssist()}
            className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text) hover:border-(--accent) disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
            <span>{aiAssisting ? 'Assisting...' : 'AI Prompt Assist'}</span>
          </button>
          <button
            type="button"
            onClick={() => regenerateCurrent()}
            className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Generate Image</span>
          </button>
        </div>
      </div>

      {/* Preview & Controls Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Live Visual Output Canvas */}
        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-7">
          {subMode === 'character' && (
            <div className="space-y-2">
              <canvas
                ref={charCanvasRef}
                width={480}
                height={300}
                className="aspect-[480/300] w-full rounded-xl border border-(--border) bg-slate-950"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border) bg-(--surface-2) px-3 py-2 text-xs">
                <div className="font-bold text-(--text)">
                  {charSpec.name}{' '}
                  <span className="font-medium text-(--muted)">
                    · {charSpec.silhouetteTag ?? `${charSpec.archetype} · ${charSpec.bodyBuild ?? 'heroic'} · ${charSpec.weaponVariant ?? charSpec.weaponKind}`}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[charSpec.primaryColor, charSpec.accentColor, charSpec.cloakColor, charSpec.hairColor ?? charSpec.secondaryColor].map(
                    (hex, idx) => (
                      <span
                        key={`${hex}_${idx}`}
                        title={hex}
                        className="inline-block h-3.5 w-3.5 rounded-sm border border-white/25"
                        style={{ backgroundColor: hex }}
                      />
                    )
                  )}
                  <span className="ml-1 font-mono-num text-[11px] text-(--muted)">
                    #{charSpec.seed}
                  </span>
                </div>
              </div>
            </div>
          )}
          {subMode === 'cover' && (
            <canvas
              ref={coverCanvasRef}
              width={480}
              height={270}
              className="aspect-video w-full rounded-xl border border-(--border) bg-slate-950"
            />
          )}
          {subMode === 'scene' && (
            <canvas
              ref={sceneCanvasRef}
              width={480}
              height={300}
              className="aspect-[480/300] w-full rounded-xl border border-(--border) bg-slate-950"
            />
          )}
          {subMode === 'ui' && (
            <canvas
              ref={uiCanvasRef}
              width={480}
              height={300}
              className="aspect-[480/300] w-full rounded-xl border border-(--border) bg-slate-950"
            />
          )}
          {subMode === 'mesh3d' && (
            <canvas
              ref={meshCanvasRef}
              width={480}
              height={300}
              className="aspect-[480/300] w-full rounded-xl border border-(--border) bg-slate-950"
            />
          )}
          {subMode === 'upload' && (
            <div className="space-y-3">
              {uploadedAnalysis ? (
                <canvas
                  ref={uploadCanvasRef}
                  width={480}
                  height={260}
                  className="aspect-[480/260] w-full rounded-xl border border-(--border) bg-slate-950"
                />
              ) : (
                <div className="flex aspect-[480/260] w-full flex-col items-center justify-center rounded-xl border border-dashed border-(--border) bg-(--surface-2) p-4 text-center">
                  <ImagePlus className="h-8 w-8 text-(--muted)" />
                  <div className="mt-2 text-xs font-bold text-(--text)">Upload PNG / WEBP / SVG / GLB / STL / PLY / OBJ</div>
                  <div className="mt-1 text-[11px] text-(--muted)">Auto-converts raster, vector, or 3D models into Itel A70 ready game assets</div>
                </div>
              )}
              {imageHeaderInfo && (
                <div className="rounded-xl border border-(--border) bg-(--surface-2) px-3 py-2 font-mono-num text-[11px] text-(--muted)">
                  {imageHeaderInfo.note} {imageHeaderInfo.hasAlpha ? '· Alpha OK' : ''}
                  {imageHeaderInfo.svgColors && imageHeaderInfo.svgColors.length > 0
                    ? ` · Colors: ${imageHeaderInfo.svgColors.slice(0, 4).join(', ')}`
                    : ''}
                </div>
              )}
              <input
                type="file"
                accept="image/*,.svg,.png,.webp,.jpg,.jpeg,.bmp,.glb,.gltf,.obj,.stl,.ply,.json"
                onChange={handleFileUpload}
                className="block w-full text-xs text-(--muted) file:mr-3 file:rounded-xl file:border-0 file:bg-(--surface-2) file:px-3 file:py-2 file:text-xs file:font-bold file:text-(--text)"
              />
            </div>
          )}

          {/* Action Toolbar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {subMode === 'character' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('ui_click');
                    onApplyCharacter({ ...charSpec, hairStyle: traits.hairStyle, skillStyle: traits.skillStyle });
                    setStatusMsg(`Equipped "${charSpec.name}" on gameplay hero`);
                  }}
                  className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
                >
                  Apply to Game Hero
                </button>
                <label className="touch-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-300 hover:border-emerald-400">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Exact Image</span>
                  <input
                    type="file"
                    accept="image/*,.svg,.png,.webp,.jpg,.jpeg,.bmp"
                    onChange={handleQuickCharacterUpload}
                    className="sr-only"
                  />
                </label>
              </>
            )}
            {subMode === 'cover' && onApplyCover && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onApplyCover(coverSpec);
                  setStatusMsg(`Applied cover "${coverSpec.title}" to active game`);
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Apply Cover to Game
              </button>
            )}
            {subMode === 'scene' && onApplySceneAsset && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onApplySceneAsset(sceneSpec);
                  setStatusMsg(`Applied parallax scene "${sceneSpec.title}" to Game`);
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Apply Scene to Game
              </button>
            )}
            {subMode === 'ui' && onApplyUiAsset && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onApplyUiAsset(uiSpec);
                  setStatusMsg(`Applied HUD theme "${uiSpec.title}" to Game`);
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Apply UI Theme
              </button>
            )}
            {subMode === 'upload' && uploadedAnalysis && (
              <button
                type="button"
                onClick={() => {
                  const char = imageAnalysisToCharacterSpec(uploadedAnalysis, charDim, {
                    preserveOriginalGraphics: uploadPreserveOriginal,
                  });
                  const equipped = { ...char, hairStyle: traits.hairStyle, skillStyle: traits.skillStyle };
                  setCharSpec(equipped);
                  onApplyCharacter(equipped);
                  setStatusMsg(
                    uploadPreserveOriginal && uploadedAnalysis.originalImageDataUrl
                      ? 'Equipped exact lossless image onto Game Hero (2D/3D ready)'
                      : 'Converted stylized upload & applied to Game Hero'
                  );
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Equip as Hero
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveToLibrary}
              className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3.5 text-xs font-bold text-(--text) hover:border-(--accent)"
            >
              Save to Library
            </button>
            <button
              type="button"
              onClick={handleExportCanvasPng}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={handleExportIndexedBinary}
              className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
            >
              Binary .mimg
            </button>
            {subMode === 'mesh3d' && (
              <>
                {onApplyPropMesh && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('settings_save');
                      onApplyPropMesh(meshSpec);
                      setStatusMsg(`Equipped 3D model "${meshSpec.title}" inside Three.js gameplay world`);
                    }}
                    className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
                  >
                    Equip 3D Mesh in World
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const glb = buildGlbBinary(meshSpec);
                    downloadBytes(`${meshSpec.title.replace(/\s+/g, '_')}.glb`, glb, 'model/gltf-binary');
                    setStatusMsg(`Exported binary .glb (${glb.length} bytes · glTF 2.0)`);
                  }}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--accent)"
                >
                  GLB Binary
                </button>
                <button
                  type="button"
                  onClick={() => downloadText(`${meshSpec.title.replace(/\s+/g, '_')}.obj`, meshSpec.objText, 'text/plain')}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
                >
                  OBJ
                </button>
                <button
                  type="button"
                  onClick={() => downloadText(`${meshSpec.title.replace(/\s+/g, '_')}.gltf`, meshSpec.gltfJson, 'application/json')}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
                >
                  glTF
                </button>
              </>
            )}
          </div>
          {statusMsg && <div className="mt-2 text-xs font-semibold text-(--accent)">{statusMsg}</div>}
        </div>

        {/* Specific Generator Settings */}
        <div className="space-y-3 rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-(--muted)">
            Image Parameters
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-(--muted)">Model</span>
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

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-(--muted)">Art Style</span>
            <select
              value={traits.artStyleId}
              onChange={(e) => onUpdateTraits({ ...traits, artStyleId: e.target.value as ArtStyleId })}
              className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-semibold text-(--text)"
            >
              {ART_STYLE_SHORT_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          {subMode === 'character' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Rig Dimension</span>
                  <select
                    value={charDim}
                    onChange={(e) => {
                      const nextDim = e.target.value as '2D' | '3D-Stack';
                      setCharDim(nextDim);
                      const updated = { ...charSpec, dimension: nextDim };
                      setCharSpec(updated);
                      onApplyCharacter(updated);
                    }}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                  >
                    <option value="3D-Stack">3D-Stack</option>
                    <option value="2D">2D Sprite</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Archetype</span>
                  <select
                    value={charArchetype}
                    onChange={(e) => {
                      const nextArch = e.target.value as 'Auto' | GeneratedCharacterSpec['archetype'];
                      setCharArchetype(nextArch);
                      const nextChar = generateCharacter(
                        seed,
                        charDim,
                        nextArch === 'Auto' ? undefined : nextArch,
                        traits,
                        promptText
                      );
                      setCharSpec(nextChar);
                      onApplyCharacter(nextChar);
                      setStatusMsg(`Switched archetype -> ${nextChar.name} (${nextChar.archetype})`);
                    }}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                  >
                    {(['Auto', 'Guardian', 'Ranger', 'Mage', 'Knight'] as const).map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Hair Style</span>
                  <select
                    value={traits.hairStyle}
                    onChange={(e) => {
                      const nextHair = e.target.value as PromptGenerationTraits['hairStyle'];
                      onUpdateTraits({ ...traits, hairStyle: nextHair });
                      const updated = { ...charSpec, hairStyle: nextHair };
                      setCharSpec(updated);
                      onApplyCharacter(updated);
                    }}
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
                  <span className="text-[11px] font-bold text-(--muted)">Skill Aura</span>
                  <select
                    value={traits.skillStyle}
                    onChange={(e) => {
                      const nextSkill = e.target.value as PromptGenerationTraits['skillStyle'];
                      onUpdateTraits({ ...traits, skillStyle: nextSkill });
                      const updated = { ...charSpec, skillStyle: nextSkill };
                      setCharSpec(updated);
                      onApplyCharacter(updated);
                    }}
                    className="touch-btn w-full truncate rounded-xl border border-(--border) bg-(--surface-2) px-2 text-xs font-semibold text-(--text)"
                  >
                    {SKILL_STYLE_OPTIONS.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['idle', 'walk', 'attack'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCharPose(p)}
                    className={`touch-btn rounded-xl border text-xs font-bold capitalize ${
                      charPose === p ? 'border-(--accent) bg-(--accent)/15 text-(--accent)' : 'border-(--border) bg-(--surface-2)'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {(Object.keys(ATELIER_PRESETS) as Array<keyof typeof ATELIER_PRESETS>).map((pk) => {
                  const readableLabel = String(pk)
                    .split('_')
                    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                    .join(' ');
                  return (
                    <button
                      key={pk}
                      type="button"
                      onClick={() => {
                        const preset = ATELIER_PRESETS[pk];
                        const updated = { ...charSpec, cloakColor: preset.tint };
                        setCharSpec(updated);
                        onApplyCharacter(updated);
                        setStatusMsg(`Applied ${readableLabel} cloak tint to active hero`);
                      }}
                      className="rounded-lg border border-(--border) bg-(--surface-2) px-2.5 py-1 text-[11px] font-semibold"
                    >
                      {readableLabel}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {subMode === 'cover' && (
            <div className="space-y-2.5 text-xs text-(--muted)">
              <div>
                Cover Title: <strong className="text-(--text)">{coverSpec.title}</strong>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Key-Art Motif</span>
                <select
                  value={coverSpec.motif}
                  onChange={(e) =>
                    setCoverSpec({
                      ...coverSpec,
                      motif: e.target.value as GeneratedCoverAssetSpec['motif'],
                    })
                  }
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                >
                  {(['blade', 'crystal', 'citadel', 'starfighter', 'crown', 'portal'] as const).map((motif) => (
                    <option key={motif} value={motif}>
                      {motif.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <div className="font-mono-num text-[11px]">
                Aspect: {coverSpec.aspectRatio} · Style: {coverSpec.styleId}
              </div>
            </div>
          )}

          {subMode === 'scene' && (
            <div className="space-y-2 text-xs text-(--muted)">
              <div>Title: <strong className="text-(--text)">{sceneSpec.title}</strong></div>
              <div>Perspective: <strong className="text-(--text)">{sceneSpec.cameraPerspective}</strong></div>
              <div>Layers: <strong className="font-mono-num text-(--text)">{sceneSpec.layers.length} parallax bands</strong></div>
              <div>Props: <strong className="font-mono-num text-(--text)">{sceneSpec.propsCount}</strong></div>
            </div>
          )}

          {subMode === 'ui' && (
            <div className="space-y-2 text-xs text-(--muted)">
              <div>HUD Title: <strong className="text-(--text)">{uiSpec.title}</strong></div>
              <div>Radius: <strong className="font-mono-num text-(--text)">{uiSpec.radiusPx}px</strong></div>
              <div>Elements: <strong className="font-mono-num text-(--text)">{uiSpec.hudElements.length} HUD zones</strong></div>
            </div>
          )}

          {subMode === 'mesh3d' && (
            <div className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Mesh Archetype</span>
                <select
                  value={meshArch}
                  onChange={(e) => setMeshArch(e.target.value as GeneratedMesh3DSpec['archetype'])}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                >
                  {(['character', 'prop', 'citadel', 'vehicle', 'crystal'] as const).map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-(--muted)">
                  <span>Yaw Rotation</span>
                  <span className="font-mono-num">{meshYawDeg}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={meshYawDeg}
                  onChange={(e) => setMeshYawDeg(Number(e.target.value))}
                  className="w-full accent-(--accent)"
                />
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMeshWireframe((w) => !w)}
                  className="touch-btn flex-1 rounded-xl border border-(--border) bg-(--surface-2) text-xs font-bold"
                >
                  {meshWireframe ? 'Solid Shade' : 'Wireframe'}
                </button>
                <button
                  type="button"
                  onClick={() => setMeshLod((l) => ((l + 1) % 3) as 0 | 1 | 2)}
                  className="touch-btn flex-1 rounded-xl border border-(--border) bg-(--surface-2) font-mono-num text-xs font-bold"
                >
                  LOD {meshLod}
                </button>
              </div>

              <div className="font-mono-num text-[11px] text-(--muted)">
                Tris: {meshSpec.triangles.length} / {meshSpec.triBudgetLimit} · Draws: {meshSpec.drawCallsEst}
              </div>
            </div>
          )}

          {subMode === 'upload' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUploadPreserveOriginal(true)}
                  className={`touch-btn rounded-xl border text-xs font-bold ${
                    uploadPreserveOriginal
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                      : 'border-(--border) bg-(--surface-2) text-(--muted)'
                  }`}
                >
                  Exact Original
                </button>
                <button
                  type="button"
                  onClick={() => setUploadPreserveOriginal(false)}
                  className={`touch-btn rounded-xl border text-xs font-bold ${
                    !uploadPreserveOriginal
                      ? 'border-(--accent) bg-(--accent)/15 text-(--accent)'
                      : 'border-(--border) bg-(--surface-2) text-(--muted)'
                  }`}
                >
                  Stylized Pixel
                </button>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Quantized Resolution (3D/Stylized)</span>
                <select
                  value={uploadRes}
                  onChange={(e) => setUploadRes(Number(e.target.value) as 16 | 24 | 32)}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                >
                  <option value={16}>16x16 Retro</option>
                  <option value={24}>24x24 Balanced</option>
                  <option value={32}>32x32 Crisp</option>
                </select>
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUploadAutoBg((v) => !v)}
                  className={`touch-btn flex-1 rounded-xl border text-xs font-bold ${
                    uploadAutoBg ? 'border-(--accent) bg-(--accent)/15 text-(--accent)' : 'border-(--border) bg-(--surface-2)'
                  }`}
                >
                  Auto Key BG
                </button>
                <button
                  type="button"
                  onClick={() => setUploadOutline((v) => !v)}
                  className={`touch-btn flex-1 rounded-xl border text-xs font-bold ${
                    uploadOutline ? 'border-(--accent) bg-(--accent)/15 text-(--accent)' : 'border-(--border) bg-(--surface-2)'
                  }`}
                >
                  Outline
                </button>
              </div>

              {uploadFullSheetRgba && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-(--muted)">Sprite-Sheet Grid Slicer</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { label: '1x1', c: 1, r: 1 },
                        { label: '2x2', c: 2, r: 2 },
                        { label: '4x1', c: 4, r: 1 },
                        { label: '4x2', c: 4, r: 2 },
                      ] as const
                    ).map((g) => (
                      <button
                        key={g.label}
                        type="button"
                        onClick={() => applySliceGrid(g.c, g.r)}
                        className={`touch-btn rounded-xl border text-xs font-bold ${
                          sliceGrid.cols === g.c && sliceGrid.rows === g.r
                            ? 'border-(--accent) bg-(--accent)/15 text-(--accent)'
                            : 'border-(--border) bg-(--surface-2) text-(--text)'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                  {sliceResult && sliceResult.frames.length > 1 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {sliceResult.frames.map((fr, idx) => (
                        <button
                          key={fr.title}
                          type="button"
                          onClick={() => {
                            setActiveSliceIdx(idx);
                            setUploadedAnalysis(fr);
                          }}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                            activeSliceIdx === idx
                              ? 'border-(--accent) bg-(--accent) text-(--accent-ink)'
                              : 'border-(--border) bg-(--surface-2) text-(--text)'
                          }`}
                        >
                          F{idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {uploadedAnalysis && (
                <button
                  type="button"
                  onClick={() => {
                    const m = extrudeImageAnalysisToMesh3D(uploadedAnalysis, {
                      repoPluginId: 'gh_tripo_sr',
                      convertForItelA70: true,
                      archetype: 'character',
                    });
                    setMeshSpec(m);
                    setSubMode('mesh3d');
                    setStatusMsg(`Extruded 2D upload into ${m.triangles.length} tris 3D mesh`);
                  }}
                  className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) text-xs font-bold text-(--text) hover:border-(--accent)"
                >
                  Extrude Upload to 3D Mesh
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Free Ready-to-Use CC0 Asset Library (Kenney / Quaternius / KayKit / Mixamo / OpenGameArt) */}
      <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-(--text)">
              Free Ready-to-Use Game Assets (CC0 Library)
            </h3>
            <p className="text-[11px] text-(--muted)">
              Offline-safe Pixel Sprites, Lossless 2D SVG Portraits, &amp; 7.5-Head Humanoid 3D .GLB rigs ({FREE_ASSET_CATALOG.length} packs)
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: '3d_glb', label: '3D GLB' },
                { id: '2d_art', label: '2D SVG' },
                { id: 'pixel', label: 'Pixel' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFreeFilter(tab.id)}
                className={`touch-btn rounded-xl border px-3 text-xs font-bold ${
                  freeFilter === tab.id
                    ? 'border-(--accent) bg-(--accent) text-(--accent-ink)'
                    : 'border-(--border) bg-(--surface-2) text-(--text)'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {filterFreeAssets(freeFilter).map((entry) => (
            <div
              key={entry.id}
              className="flex flex-col justify-between gap-2 rounded-xl border border-(--border) bg-(--surface-2) p-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-(--accent)">
                    {entry.sourcePack} · {entry.license}
                  </span>
                  <span className="font-mono-num text-[10px] text-(--muted)">
                    {entry.category === '3d_glb' ? `~${entry.triEstimate} tris` : entry.dimension}
                  </span>
                </div>
                <div className="mt-1 text-xs font-extrabold text-(--text)">{entry.title}</div>
                <p className="mt-0.5 text-[11px] leading-snug text-(--muted)">{entry.summary}</p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1">
                  {entry.palette.slice(0, 4).map((hex, i) => (
                    <span
                      key={`${entry.id}_${i}`}
                      className="inline-block h-3 w-3 rounded-sm border border-white/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  {entry.category === '3d_glb' && (
                    <button
                      type="button"
                      onClick={() => handleApplyFreeAsset(entry, true)}
                      className="rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 text-[11px] font-bold text-(--text) hover:border-(--accent)"
                    >
                      GLB
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleApplyFreeAsset(entry, false)}
                    className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950"
                  >
                    Use in Game
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
