import { fnv1a32, validateProjectQuarantine } from './binaryFoundation';
import {
  inspectAudioBinaryHeader,
  inspectImageBinaryHeader,
  inspectVideoBinaryHeader,
  parseFbxToMesh,
  parseGlbBinary,
  parseGltfJsonToMesh,
  parseMidiBinary,
  parsePlyAsciiToMesh,
  parseStlToMesh,
  svgTextToSpriteAnalysis,
} from './mediaProcessors';
import { parseTop50EngineProject } from './top50Engines';
import type {
  AudioAssetAnalysis,
  GeneratedMesh3DSpec,
  ImageBinaryHeaderInfo,
  ImageUploadAnalysisSpec,
  ImportedTop50Project,
  Mesh3DTriangle,
  Vec3Tuple,
  VideoBinaryHeaderInfo,
} from './types';

export interface ImportedAssetSummary {
  ok: boolean;
  kind:
    | 'obj'
    | 'gltf'
    | 'glb'
    | 'fbx'
    | 'stl'
    | 'ply'
    | 'svg'
    | 'image'
    | 'audio'
    | 'midi'
    | 'video'
    | 'json_project'
    | 'top50_project'
    | 'unknown';
  title: string;
  originalTris: number;
  runtimeTris: number;
  decimatedForA70: boolean;
  withinBudget: boolean;
  mesh?: GeneratedMesh3DSpec;
  imageHeader?: ImageBinaryHeaderInfo;
  spriteAnalysis?: ImageUploadAnalysisSpec;
  audioInfo?: AudioAssetAnalysis;
  videoInfo?: VideoBinaryHeaderInfo;
  top50Project?: ImportedTop50Project;
  errors: string[];
}

const ITEL_A70_TRI_BUDGET = 800;
const PIPELINE_MAX_TRIS = 60_000;

/**
 * Parses ASCII Wavefront .obj safely and enforces Itel A70 <= 800 triangle runtime budget.
 */
export function importWavefrontObj(
  objText: string,
  title = 'Imported OBJ Mesh',
  repoPluginId = 'gh_tripo_sr'
): ImportedAssetSummary {
  if (!objText || objText.length > 2_500_000) {
    return {
      ok: false,
      kind: 'obj',
      title,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: false,
      errors: ['OBJ payload empty or exceeds 2.5MB limit.'],
    };
  }

  const vertices: Vec3Tuple[] = [];
  const allTris: Mesh3DTriangle[] = [];
  const lines = objText.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const parts = line.slice(2).trim().split(/\s+/);
      const x = Number.parseFloat(parts[0] ?? '0');
      const y = Number.parseFloat(parts[1] ?? '0');
      const z = Number.parseFloat(parts[2] ?? '0');
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        vertices.push({ x, y, z });
      }
      if (vertices.length >= 25_000) break;
    } else if (line.startsWith('f ')) {
      const tokens = line.slice(2).trim().split(/\s+/);
      const faceIdx: number[] = [];
      for (const tok of tokens) {
        const idxStr = tok.split('/')[0];
        let idx = Number.parseInt(idxStr ?? '0', 10);
        if (!Number.isFinite(idx) || idx === 0) continue;
        if (idx < 0) idx = vertices.length + idx;
        else idx = idx - 1;
        if (idx >= 0 && idx < vertices.length) faceIdx.push(idx);
      }
      for (let i = 1; i + 1 < faceIdx.length; i++) {
        allTris.push({
          a: faceIdx[0],
          b: faceIdx[i],
          c: faceIdx[i + 1],
          color: '#38bdf8',
        });
        if (allTris.length >= PIPELINE_MAX_TRIS) break;
      }
    }
    if (allTris.length >= PIPELINE_MAX_TRIS) break;
  }

  if (vertices.length < 3 || allTris.length === 0) {
    return {
      ok: false,
      kind: 'obj',
      title,
      originalTris: allTris.length,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: false,
      errors: ['OBJ has fewer than 3 valid vertices or 0 triangles.'],
    };
  }

  const originalTris = allTris.length;
  const decimatedForA70 = originalTris > ITEL_A70_TRI_BUDGET;
  const runtimeTriangles: Mesh3DTriangle[] = [];
  if (decimatedForA70) {
    const step = originalTris / ITEL_A70_TRI_BUDGET;
    for (let i = 0; i < ITEL_A70_TRI_BUDGET; i++) {
      runtimeTriangles.push(allTris[Math.min(originalTris - 1, Math.floor(i * step))]);
    }
  } else {
    runtimeTriangles.push(...allTris);
  }

  const seed = fnv1a32(title + originalTris);
  const mesh: GeneratedMesh3DSpec = {
    seed,
    prompt: title,
    title,
    archetype: 'prop',
    shaderTag: 'ForwardMobile_LambertFog',
    atlasBudget: '1024x1024 ASTC-6x6 (1 active)',
    blobShadow: true,
    vertices,
    triangles: runtimeTriangles,
    lodCounts: {
      lod0: runtimeTriangles.length,
      lod1: Math.max(12, Math.round(runtimeTriangles.length * 0.6)),
      lod2: Math.max(8, Math.round(runtimeTriangles.length * 0.3)),
    },
    triBudgetLimit: ITEL_A70_TRI_BUDGET,
    drawCallsEst: 1,
    repoPluginId,
    objText: objText.slice(0, 64_000),
    gltfJson: JSON.stringify({ asset: { version: '2.0', generator: 'Mungil Engine V7' }, meshes: [{ name: title }] }),
    conversion: {
      pipelineTris: originalTris,
      pipelineMaxTris: PIPELINE_MAX_TRIS,
      itelRuntimeTris: runtimeTriangles.length,
      itelBudgetLimit: ITEL_A70_TRI_BUDGET,
      autoConvertedForA70: decimatedForA70,
      decimationRatio: Math.round((runtimeTriangles.length / originalTris) * 1000) / 1000,
      sourceKind: 'github-pipeline',
      shaderMode: 'ForwardMobile_LambertFog',
    },
  };

  return {
    ok: true,
    kind: 'obj',
    title,
    originalTris,
    runtimeTris: runtimeTriangles.length,
    decimatedForA70,
    withinBudget: runtimeTriangles.length <= ITEL_A70_TRI_BUDGET,
    mesh,
    errors: [],
  };
}

export function importUniversalAssetText(filename: string, rawText: string): ImportedAssetSummary {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.obj')) {
    return importWavefrontObj(rawText, filename.replace(/\.obj$/i, ''));
  }
  if (lower.endsWith('.stl')) {
    const res = parseStlToMesh(rawText, filename.replace(/\.stl$/i, ''));
    return {
      ok: res.ok,
      kind: 'stl',
      title: res.mesh?.title ?? filename,
      originalTris: res.originalTris,
      runtimeTris: res.mesh?.triangles.length ?? 0,
      decimatedForA70: (res.originalTris ?? 0) > ITEL_A70_TRI_BUDGET,
      withinBudget: (res.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
      mesh: res.mesh,
      errors: res.errors,
    };
  }
  if (lower.endsWith('.ply')) {
    const res = parsePlyAsciiToMesh(rawText, filename.replace(/\.ply$/i, ''));
    return {
      ok: res.ok,
      kind: 'ply',
      title: res.mesh?.title ?? filename,
      originalTris: res.originalTris,
      runtimeTris: res.mesh?.triangles.length ?? 0,
      decimatedForA70: (res.originalTris ?? 0) > ITEL_A70_TRI_BUDGET,
      withinBudget: (res.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
      mesh: res.mesh,
      errors: res.errors,
    };
  }
  if (lower.endsWith('.fbx')) {
    const res = parseFbxToMesh(rawText, filename.replace(/\.fbx$/i, ''));
    return {
      ok: res.ok,
      kind: 'fbx',
      title: res.mesh?.title ?? filename,
      originalTris: res.originalTris,
      runtimeTris: res.mesh?.triangles.length ?? 0,
      decimatedForA70: (res.originalTris ?? 0) > ITEL_A70_TRI_BUDGET,
      withinBudget: (res.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
      mesh: res.mesh,
      errors: res.errors,
    };
  }
  if (lower.endsWith('.svg') || rawText.trim().startsWith('<svg')) {
    const svg = svgTextToSpriteAnalysis(rawText, filename.replace(/\.svg$/i, ''));
    return {
      ok: svg.ok,
      kind: 'svg',
      title: svg.analysis.title,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: true,
      spriteAnalysis: svg.analysis,
      errors: svg.ok ? [] : ['Rejected unsafe SVG payload.'],
    };
  }
  if (lower.endsWith('.gltf') || lower.endsWith('.json')) {
    const q = validateProjectQuarantine(rawText, { maxDepth: 12 });
    if (!q.valid) {
      return {
        ok: false,
        kind: lower.endsWith('.gltf') ? 'gltf' : 'json_project',
        title: filename,
        originalTris: 0,
        runtimeTris: 0,
        decimatedForA70: false,
        withinBudget: false,
        errors: q.errors,
      };
    }
    try {
      const parsed = JSON.parse(q.repairedJson) as { asset?: { version?: string }; meshes?: Array<{ name?: string }> };
      const isGltf = lower.endsWith('.gltf') || (typeof parsed.asset?.version === 'string' && Array.isArray(parsed.meshes));
      if (!isGltf) {
        const top50 = parseTop50EngineProject(filename, q.repairedJson);
        return {
          ok: top50.ok,
          kind: top50.engineId === 'unknown' ? 'json_project' : 'top50_project',
          title: top50.projectTitle,
          originalTris: 0,
          runtimeTris: 0,
          decimatedForA70: false,
          withinBudget: true,
          top50Project: top50,
          errors: top50.errors,
        };
      }
      const gltfRes = parseGltfJsonToMesh(q.repairedJson, filename.replace(/\.gltf$/i, ''));
      return {
        ok: gltfRes.ok,
        kind: 'gltf',
        title: gltfRes.mesh?.title ?? parsed.meshes?.[0]?.name ?? filename,
        originalTris: gltfRes.originalTris,
        runtimeTris: gltfRes.mesh?.triangles.length ?? 0,
        decimatedForA70: gltfRes.originalTris > ITEL_A70_TRI_BUDGET,
        withinBudget: (gltfRes.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
        mesh: gltfRes.mesh,
        errors: gltfRes.errors,
      };
    } catch {
      return {
        ok: false,
        kind: 'unknown',
        title: filename,
        originalTris: 0,
        runtimeTris: 0,
        decimatedForA70: false,
        withinBudget: false,
        errors: ['Invalid JSON/glTF structure.'],
      };
    }
  }

  // Try Top 50 engine project text formats (.godot, .tscn, .unity, .uproject, .def, .rpy, .p8, .yyp, etc.)
  const top50 = parseTop50EngineProject(filename, rawText);
  if (top50.ok) {
    return {
      ok: true,
      kind: 'top50_project',
      title: top50.projectTitle,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: true,
      top50Project: top50,
      errors: [],
    };
  }

  return {
    ok: false,
    kind: 'unknown',
    title: filename,
    originalTris: 0,
    runtimeTris: 0,
    decimatedForA70: false,
    withinBudget: false,
    errors: top50.errors.length > 0 ? top50.errors : [`Unsupported asset extension for "${filename}".`],
  };
}

/**
 * Binary-aware universal importer supporting .glb, binary .stl, .png/.webp/.svg/.jpg,
 * .ogg/.mp3/.wav/.flac, .mp4/.avi/.webm, and text/JSON Top-50 engine files.
 */
export function importUniversalAssetBytes(filename: string, bytes: Uint8Array): ImportedAssetSummary {
  const lower = filename.toLowerCase();

  // Binary 3D: .glb
  if (lower.endsWith('.glb') || (bytes.length >= 4 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46)) {
    const res = parseGlbBinary(bytes, filename.replace(/\.glb$/i, ''));
    return {
      ok: res.ok,
      kind: 'glb',
      title: res.mesh?.title ?? filename,
      originalTris: res.originalTris,
      runtimeTris: res.mesh?.triangles.length ?? 0,
      decimatedForA70: res.originalTris > ITEL_A70_TRI_BUDGET,
      withinBudget: (res.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
      mesh: res.mesh,
      errors: res.errors,
    };
  }

  // Binary or ASCII .fbx
  if (lower.endsWith('.fbx') || (bytes.length >= 18 && String.fromCharCode(...bytes.subarray(0, 18)) === 'Kaydara FBX Binary')) {
    const res = parseFbxToMesh(bytes, filename.replace(/\.fbx$/i, ''));
    return {
      ok: res.ok,
      kind: 'fbx',
      title: res.mesh?.title ?? filename,
      originalTris: res.originalTris,
      runtimeTris: res.mesh?.triangles.length ?? 0,
      decimatedForA70: res.originalTris > ITEL_A70_TRI_BUDGET,
      withinBudget: (res.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
      mesh: res.mesh,
      errors: res.errors,
    };
  }

  // Binary or ASCII .stl
  if (lower.endsWith('.stl')) {
    const res = parseStlToMesh(bytes, filename.replace(/\.stl$/i, ''));
    return {
      ok: res.ok,
      kind: 'stl',
      title: res.mesh?.title ?? filename,
      originalTris: res.originalTris,
      runtimeTris: res.mesh?.triangles.length ?? 0,
      decimatedForA70: res.originalTris > ITEL_A70_TRI_BUDGET,
      withinBudget: (res.mesh?.triangles.length ?? 0) <= ITEL_A70_TRI_BUDGET,
      mesh: res.mesh,
      errors: res.errors,
    };
  }

  // Images (.png, .webp, .svg, .jpg, .bmp)
  if (/\.(png|webp|svg|jpe?g|bmp|avif)$/i.test(lower)) {
    const header = inspectImageBinaryHeader(bytes, filename);
    const svgRes =
      header.format === 'svg' ? svgTextToSpriteAnalysis(new TextDecoder().decode(bytes), filename.replace(/\.svg$/i, '')) : null;
    return {
      ok: header.ok,
      kind: header.format === 'svg' ? 'svg' : 'image',
      title: filename,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: true,
      imageHeader: header,
      spriteAnalysis: svgRes?.analysis,
      errors: header.ok ? [] : [header.note],
    };
  }

  // Standard MIDI (.mid, .midi)
  if (/\.(mid|midi)$/i.test(lower) || (bytes.length >= 4 && bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64)) {
    const midiInfo = parseMidiBinary(bytes, filename, 'bgm');
    return {
      ok: midiInfo.ok,
      kind: 'midi',
      title: filename,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: true,
      audioInfo: midiInfo,
      errors: midiInfo.ok ? [] : [midiInfo.note],
    };
  }

  // Audio (.ogg, .mp3, .wav, .flac, .m4a)
  if (/\.(ogg|mp3|wav|flac|m4a)$/i.test(lower)) {
    const audioInfo = inspectAudioBinaryHeader(bytes, filename, 'bgm');
    return {
      ok: audioInfo.ok,
      kind: 'audio',
      title: filename,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: true,
      audioInfo,
      errors: audioInfo.ok ? [] : [audioInfo.note],
    };
  }

  // Video (.mp4, .avi, .webm, .mov, .mkv)
  if (/\.(mp4|avi|webm|mov|mkv)$/i.test(lower)) {
    const videoInfo = inspectVideoBinaryHeader(bytes, filename);
    return {
      ok: videoInfo.ok,
      kind: 'video',
      title: filename,
      originalTris: 0,
      runtimeTris: 0,
      decimatedForA70: false,
      withinBudget: true,
      videoInfo,
      errors: videoInfo.ok ? [] : [videoInfo.note],
    };
  }

  // Fallback to text parser
  const text = new TextDecoder().decode(bytes);
  return importUniversalAssetText(filename, text);
}
