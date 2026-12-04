import { Box, Download, ImagePlus, Layers, LayoutTemplate, Sparkles, Upload, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { drawBowoCharacter, drawGroundTile, drawTreeAsset, getStyleSpec } from '../../engine/artStyles';
import { soundEngine } from '../../engine/audio';
import { encodeIndexedImage, hexPaletteToRgba } from '../../engine/binaryFoundation';
import {
  analyzeRgbaToStyledAsset,
  ATELIER_PRESETS,
  extrudeImageAnalysisToMesh3D,
  generateCharacter,
  generateImageSpriteFromPrompt,
  generateMesh3DFromPrompt,
  generateSceneBackdropAsset,
  generateUiScreenAsset,
  imageAnalysisToCharacterSpec,
  parseAtelierSetupJson,
} from '../../engine/generators';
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
  GeneratedCharacterSpec,
  GeneratedMesh3DSpec,
  GeneratedSceneAssetSpec,
  GeneratedUiScreenAssetSpec,
  ImageUploadAnalysisSpec,
  PromptGenerationTraits,
  StyleOverrides,
  WeatherKind,
} from '../../engine/types';

import { parseUniversalAssetBytes, type UniversalParsedAsset } from '../../engine/universalAssetImporter';
import type { SandboxCustomAssetSlot } from '../../engine/openWorldSandbox';

type ImageSubMode = 'character' | 'scene' | 'ui' | 'mesh3d' | 'upload';

interface EditorImageGeneratorProps {
  promptText: string;
  traits: PromptGenerationTraits;
  onUpdateTraits: (next: PromptGenerationTraits) => void;
  weather: WeatherKind;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  customCharacter: GeneratedCharacterSpec | null;
  onApplyCharacter: (char: GeneratedCharacterSpec | null) => void;
  cameraPreset: Camera3DPresetId;
  onSaveAsset: (item: AudiovisualAssetItem) => void;
  onBindSandboxAsset?: (slot: SandboxCustomAssetSlot) => void;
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
  cameraPreset,
  onSaveAsset,
  onBindSandboxAsset,
}: EditorImageGeneratorProps) {
  const [subMode, setSubMode] = useState<ImageSubMode>('character');
  const [seed, setSeed] = useState(() => customCharacter?.seed ?? 404);
  const [statusMsg, setStatusMsg] = useState('');
  const [universalAsset, setUniversalAsset] = useState<UniversalParsedAsset | null>(null);
  const [uploadedSpriteUrl, setUploadedSpriteUrl] = useState<string | null>(null);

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

  // Upload Image -> 2D/3D AI state
  const [uploadRes, setUploadRes] = useState<16 | 24 | 32>(24);
  const [uploadAutoBg, setUploadAutoBg] = useState(true);
  const [uploadOutline, setUploadOutline] = useState(true);
  const [uploadRawRgba, setUploadRawRgba] = useState<{ data: Uint8ClampedArray; w: number; h: number; name: string } | null>(null);
  const [uploadedAnalysis, setUploadedAnalysis] = useState<ImageUploadAnalysisSpec | null>(null);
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
        prev.skillStyle === customCharacter.skillStyle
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

  // Upload Analysis render
  useEffect(() => {
    if (subMode !== 'upload' || !uploadedAnalysis) return;
    const canvas = uploadCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = style.palette[0];
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const n = uploadedAnalysis.resolution;
    const cell = Math.floor(Math.min(canvas.width, canvas.height) * 0.8 / n);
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
  }, [style.palette, subMode, uploadedAnalysis]);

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
        });
        setUploadedAnalysis(analysis);
        setStatusMsg(`Converted "${uploadRawRgba.name}" into ${traits.artStyleId} sprite`);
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

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const parsed = parseUniversalAssetBytes(file.name, bytes);
    setUniversalAsset(parsed);

    if (file.name.toLowerCase().endsWith('.json')) {
      const text = new TextDecoder().decode(bytes);
      const atelierParsed = parseAtelierSetupJson(text);
      if (atelierParsed.ok && atelierParsed.character) {
        setCharSpec(atelierParsed.character);
        onApplyCharacter(atelierParsed.character);
        setSubMode('character');
        setStatusMsg('Imported Atelier character setup JSON');
        return;
      }
    }

    if (parsed.category === 'image' && parsed.imageInfo) {
      const blob =
        parsed.imageInfo.format === 'svg' && parsed.imageInfo.sanitizedSvg
          ? new Blob([parsed.imageInfo.sanitizedSvg], { type: 'image/svg+xml' })
          : new Blob([bytes], {
              type: parsed.imageInfo.format === 'webp' ? 'image/webp' : 'image/png',
            });
      const blobUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = uploadRes;
          c.height = uploadRes;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, uploadRes, uploadRes);
            const raw = ctx.getImageData(0, 0, uploadRes, uploadRes);
            setUploadRawRgba({ data: raw.data, w: uploadRes, h: uploadRes, name: file.name });
            const analysis = analyzeRgbaToStyledAsset(raw.data, uploadRes, uploadRes, {
              resolution: uploadRes,
              styleId: traits.artStyleId,
              autoRemoveBg: uploadAutoBg,
              addOutline: uploadOutline,
              dither: true,
              title: file.name,
            });
            setUploadedAnalysis(analysis);
            setUploadedSpriteUrl(c.toDataURL('image/png'));
            setStatusMsg(`Imported ${parsed.summary}`);
          }
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(blobUrl);
        setStatusMsg(`Parsed ${parsed.summary}`);
      };
      img.src = blobUrl;
      return;
    }

    setUploadedSpriteUrl(null);
    setStatusMsg(parsed.summary);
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
    } else if (subMode === 'upload' && uploadedAnalysis) {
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
    } else if (universalAsset) {
      onSaveAsset({
        id,
        mediaKind: 'image',
        subKind: universalAsset.category === 'model3d' ? 'upload_glb' : 'upload_container',
        title: universalAsset.fileName,
        prompt: promptText,
        seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: universalAsset,
      });
    } else {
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
    }
    setStatusMsg('Saved asset to Audiovisual Library');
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

        <button
          type="button"
          onClick={() => regenerateCurrent()}
          className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Generate Image</span>
        </button>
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
              ) : universalAsset ? (
                <div className="flex min-h-[210px] w-full flex-col justify-between rounded-xl border border-(--border) bg-slate-950 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-white">{universalAsset.fileName}</span>
                    <span className="rounded-md border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                      {universalAsset.category}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{universalAsset.summary}</p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 p-2 font-mono-num text-[10px] text-slate-300">
                    <div>Size: {(universalAsset.sizeBytes / 1024).toFixed(1)} KB</div>
                    <div>CRC32: {universalAsset.crc32}</div>
                    {universalAsset.glbInfo && (
                      <>
                        <div>Vertices: {universalAsset.glbInfo.totalVertices}</div>
                        <div>Triangles: {universalAsset.glbInfo.totalTriangles}</div>
                      </>
                    )}
                    {universalAsset.archiveInfo && (
                      <>
                        <div>Entries: {universalAsset.archiveInfo.entryCount}</div>
                        <div>Blocked Paths: {universalAsset.archiveInfo.rejectedUnsafePaths}</div>
                      </>
                    )}
                    {universalAsset.engineInfo && (
                      <>
                        <div>Engine: {universalAsset.engineInfo.engineFamily}</div>
                        <div>Entities: {universalAsset.engineInfo.entityCount}</div>
                      </>
                    )}
                    {universalAsset.retroInfo && (
                      <>
                        <div>System: {universalAsset.retroInfo.systemName}</div>
                        <div>Title: {universalAsset.retroInfo.title}</div>
                      </>
                    )}
                    {universalAsset.batInfo && (
                      <>
                        <div>Lines: {universalAsset.batInfo.lineCount}</div>
                        <div>Risk: {universalAsset.batInfo.overallRisk} (Read-only)</div>
                      </>
                    )}
                  </div>
                  {universalAsset.warnings.length > 0 && (
                    <div className="mt-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
                      {universalAsset.warnings.join(' · ')}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex aspect-[480/260] w-full flex-col items-center justify-center rounded-xl border border-dashed border-(--border) bg-(--surface-2) p-4 text-center">
                  <ImagePlus className="h-8 w-8 text-(--muted)" />
                  <div className="mt-2 text-xs font-bold text-(--text)">
                    Universal Import: PNG / WEBP / SVG / GLB / Project / APK / ZIP / BAT / ISO ROM
                  </div>
                  <div className="mt-1 text-[11px] text-(--muted)">
                    Upload file aset atau container untuk ekstraksi statis aman &amp; binding ke Open World Sandbox
                  </div>
                </div>
              )}
              <input
                type="file"
                accept=".png,.webp,.svg,.glb,.json,.tscn,.unity,.umap,.apk,.zip,.bat,.cmd,.iso,.nes,.sfc,.smc,.gba,.gb,.gbc,.gen,.md,image/png,image/webp,image/svg+xml,image/jpeg"
                onChange={handleFileUpload}
                className="block w-full text-xs text-(--muted) file:mr-3 file:rounded-xl file:border-0 file:bg-(--surface-2) file:px-3 file:py-2 file:text-xs file:font-bold file:text-(--text)"
              />
            </div>
          )}

          {/* Action Toolbar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {subMode === 'character' && (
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
            )}
            {subMode === 'upload' && uploadedAnalysis && (
              <button
                type="button"
                onClick={() => {
                  const char = imageAnalysisToCharacterSpec(uploadedAnalysis, charDim);
                  onApplyCharacter({ ...char, hairStyle: traits.hairStyle, skillStyle: traits.skillStyle });
                  setStatusMsg('Converted upload & applied to Game Hero');
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Equip as Hero
              </button>
            )}
            {subMode === 'upload' && universalAsset?.glbInfo?.primaryMesh && onBindSandboxAsset && (
              <button
                type="button"
                onClick={() => {
                  const mesh = universalAsset.glbInfo?.primaryMesh;
                  if (!mesh) return;
                  onBindSandboxAsset({
                    id: universalAsset.id,
                    name: universalAsset.fileName,
                    kind: 'glb',
                    mesh,
                  });
                  setStatusMsg(`Bound 3D GLB "${mesh.name}" ke Open World Sandbox`);
                }}
                className="touch-btn rounded-xl bg-cyan-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Bind GLB to Sandbox
              </button>
            )}
            {subMode === 'upload' && uploadedSpriteUrl && onBindSandboxAsset && (
              <button
                type="button"
                onClick={() => {
                  onBindSandboxAsset({
                    id: universalAsset?.id ?? `sprite_${seed}`,
                    name: universalAsset?.fileName ?? uploadedAnalysis?.title ?? 'custom_sprite.png',
                    kind: 'sprite',
                    dataUrl: uploadedSpriteUrl,
                  });
                  setStatusMsg('Bound custom sprite ke Open World Sandbox');
                }}
                className="touch-btn rounded-xl bg-cyan-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Bind Sprite to Sandbox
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
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Quantized Resolution</span>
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
    </div>
  );
}
