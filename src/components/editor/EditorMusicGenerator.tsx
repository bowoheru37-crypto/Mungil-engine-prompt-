import { Download, Mic, Music, Play, Sparkles, Square, Upload, Volume2, Waves } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { soundEngine } from '../../engine/audio';
import {
  generateDubbingSubtitleSpec,
  generateMusicTrack,
  generateSfxSpec,
} from '../../engine/generators';
import { LANGUAGE_NAMES } from '../../engine/i18n';
import { preloadAsset } from '../../engine/assetPreloader';
import {
  analyzeDecodedAudioPcm,
  inspectAudioBinaryHeader,
  synthesizeWavBytes,
} from '../../engine/mediaProcessors';
import { GENERATOR_MODEL_OPTIONS } from '../../engine/traitOptions';
import type {
  AudioAssetAnalysis,
  AudiovisualAssetItem,
  GeneratedDubbingSpec,
  GeneratedSfxSpec,
  GeneratedTrackSpec,
  LanguageCode,
  PromptGenerationTraits,
} from '../../engine/types';

type MusicSubMode = 'bgm' | 'sfx' | 'dubbing';

interface EditorMusicGeneratorProps {
  promptText: string;
  traits: PromptGenerationTraits;
  onUpdateTraits: (next: PromptGenerationTraits) => void;
  lang: LanguageCode;
  activeBgmTrack: GeneratedTrackSpec | null;
  onApplyBgmTrack: (track: GeneratedTrackSpec) => void;
  onSaveAsset: (item: AudiovisualAssetItem) => void;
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

function downloadBytes(name: string, bytes: Uint8Array, mime = 'audio/wav') {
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

export function EditorMusicGenerator({
  promptText,
  traits,
  onUpdateTraits,
  lang,
  activeBgmTrack,
  onApplyBgmTrack,
  onSaveAsset,
}: EditorMusicGeneratorProps) {
  const [subMode, setSubMode] = useState<MusicSubMode>('bgm');
  const [seed, setSeed] = useState(128);
  const [statusMsg, setStatusMsg] = useState('');

  // BGM state
  const [scale, setScale] = useState<GeneratedTrackSpec['scale']>('pentatonic');
  const [bpm, setBpm] = useState(128);
  const [mood, setMood] = useState<string>('heroic');
  const [trackSpec, setTrackSpec] = useState<GeneratedTrackSpec>(
    () => activeBgmTrack ?? generateMusicTrack(128, 'pentatonic', 128, traits.modelId, 'heroic')
  );
  const [playingBgm, setPlayingBgm] = useState(false);

  // SFX state
  const [sfxPreset, setSfxPreset] = useState<'jump' | 'slash' | 'coin' | 'laser' | 'impact' | 'ui_chime'>('slash');
  const [sfxTargetSlot, setSfxTargetSlot] = useState<'jump' | 'attack' | 'shard' | 'hurt' | 'gate'>('attack');
  const [sfxSpec, setSfxSpec] = useState<GeneratedSfxSpec>(() => generateSfxSpec(88, 'slash'));
  const sfxCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Dubbing & Subtitles state
  const [dubSpeaker, setDubSpeaker] = useState('Guardian');
  const [dubLang, setDubLang] = useState<LanguageCode>(lang);
  const [dubLine, setDubLine] = useState(
    promptText.trim()
      ? `Hold fast! ${promptText.trim().slice(0, 72)}`
      : 'Light of dawn, strike through the storm!'
  );
  const [dubSpec, setDubSpec] = useState<GeneratedDubbingSpec>(() =>
    generateDubbingSubtitleSpec(128, 'Guardian', dubLine, lang)
  );
  const [uploadedAudio, setUploadedAudio] = useState<{
    analysis: AudioAssetAnalysis;
    buffer: ArrayBuffer;
    audioBuffer: AudioBuffer | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (playingBgm) {
        soundEngine.stopTracker();
      }
    };
  }, [playingBgm]);

  // Render SFX sweep envelope
  useEffect(() => {
    if (subMode !== 'sfx') return;
    const canvas = sfxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0b111c';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      const t = x / w;
      const env = 1 - t;
      const freq = sfxSpec.freqStart + (sfxSpec.freqEnd - sfxSpec.freqStart) * t;
      const phase = t * (freq * 0.08);
      const yVal =
        sfxSpec.wave === 'square'
          ? Math.sign(Math.sin(phase))
          : sfxSpec.wave === 'sawtooth'
            ? ((phase / Math.PI) % 2) - 1
            : Math.sin(phase);
      const py = h / 2 + yVal * env * (h * 0.36);
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }, [sfxSpec, subMode]);

  const regenerateCurrent = () => {
    const nextSeed = (seed + 41) % 9999;
    setSeed(nextSeed);
    soundEngine.playSfx('ui_click');

    if (subMode === 'bgm') {
      const next = generateMusicTrack(nextSeed, scale, bpm, traits.modelId, mood);
      setTrackSpec(next);
      setStatusMsg(`Generated BGM "${next.title}" (${next.bpm} BPM · ${next.scale})`);
    } else if (subMode === 'sfx') {
      const next = generateSfxSpec(nextSeed, sfxPreset);
      setSfxSpec(next);
      soundEngine.playCustomSfx(next);
      setStatusMsg(`Generated & auditioned SFX "${next.name}"`);
    } else {
      const next = generateDubbingSubtitleSpec(nextSeed, dubSpeaker, dubLine, dubLang);
      setDubSpec(next);
      setStatusMsg(`Generated dubbing cue & SRT/VTT subtitles (${next.durationSec}s)`);
    }
  };

  const auditionDubbing = () => {
    soundEngine.playSfx('ui_click');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(dubSpec.text);
        utt.lang = dubSpec.lang === 'id' ? 'id-ID' : dubSpec.lang === 'ja' ? 'ja-JP' : dubSpec.lang === 'ko' ? 'ko-KR' : dubSpec.lang === 'es' ? 'es-ES' : 'en-US';
        utt.pitch = Math.max(0.7, Math.min(1.6, dubSpec.pitchHz / 180));
        utt.rate = dubSpec.rate;
        window.speechSynthesis.speak(utt);
        setStatusMsg(`Playing voice preview for ${dubSpec.speaker}`);
        return;
      } catch {
        // fallback below
      }
    }
    soundEngine.playCustomSfx({
      seed: dubSpec.seed,
      name: dubSpec.speaker,
      wave: 'triangle',
      freqStart: dubSpec.pitchHz,
      freqEnd: dubSpec.pitchHz * 1.25,
      durationSec: 0.25,
      volume: 0.14,
    });
    setStatusMsg('Played synth voice cadence fallback');
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const role: AudioAssetAnalysis['role'] = subMode === 'sfx' ? 'sfx' : subMode === 'dubbing' ? 'dubbing' : 'bgm';
    const reader = new FileReader();
    reader.onload = async () => {
      const buf = reader.result as ArrayBuffer;
      const bytes = new Uint8Array(buf);
      let analysis = inspectAudioBinaryHeader(bytes, file.name, role);

      let cachedNote = '';
      if (analysis.format === 'ogg' || analysis.format === 'midi') {
        const preloadRes = await preloadAsset({
          key: `upload_${file.name}_${bytes.byteLength}`,
          kind: analysis.format,
          bytes,
          mime: file.type || (analysis.format === 'midi' ? 'audio/midi' : 'audio/ogg'),
        }).catch(() => null);
        if (preloadRes?.ok && preloadRes.cached) {
          cachedNote = ` · IDB cached (${preloadRes.crc32Hex.slice(0, 6)})`;
        }
      }

      let decoded: AudioBuffer | null = null;
      if (analysis.format !== 'midi') {
        decoded = await soundEngine.decodeAudioArrayBuffer(buf.slice(0));
        if (decoded) {
          analysis = analyzeDecodedAudioPcm(
            decoded.getChannelData(0),
            decoded.sampleRate,
            file.name,
            analysis.format,
            bytes.byteLength,
            decoded.numberOfChannels,
            role
          );
        }
      } else if (analysis.parsedTrack) {
        setTrackSpec(analysis.parsedTrack);
        setScale(analysis.parsedTrack.scale);
      }

      setUploadedAudio({ analysis, buffer: buf, audioBuffer: decoded });
      if (analysis.estimatedBpm > 0 && (role === 'bgm' || analysis.format === 'midi')) {
        setBpm(Math.max(84, Math.min(176, analysis.estimatedBpm)));
      }
      soundEngine.playSfx('settings_save');
      setStatusMsg(`${analysis.note}${cachedNote}`);
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleSaveToLibrary = () => {
    soundEngine.playSfx('ui_click');
    const id = `aud_${Date.now()}_${seed}`;
    if (subMode === 'bgm') {
      onSaveAsset({
        id,
        mediaKind: 'music',
        subKind: 'bgm',
        title: trackSpec.title,
        prompt: promptText,
        seed: trackSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: trackSpec,
      });
    } else if (subMode === 'sfx') {
      onSaveAsset({
        id,
        mediaKind: 'music',
        subKind: 'sfx',
        title: sfxSpec.name,
        prompt: promptText,
        seed: sfxSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: sfxSpec,
      });
    } else {
      onSaveAsset({
        id,
        mediaKind: 'music',
        subKind: 'dubbing',
        title: `${dubSpec.speaker} (${dubSpec.lang.toUpperCase()})`,
        prompt: dubSpec.text,
        seed: dubSpec.seed,
        createdAt: new Date().toISOString(),
        traits,
        payload: dubSpec,
      });
    }
    setStatusMsg('Saved audio asset to Audiovisual Library');
  };

  const modes: Array<{ id: MusicSubMode; label: string; icon: typeof Music }> = [
    { id: 'bgm', label: 'BGM Music', icon: Music },
    { id: 'sfx', label: 'SFX Synth', icon: Waves },
    { id: 'dubbing', label: 'Voice Dubbing', icon: Mic },
  ];

  return (
    <div className="space-y-4">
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
          onClick={regenerateCurrent}
          className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-(--accent) px-4 text-xs font-extrabold text-(--accent-ink)"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Generate Audio</span>
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Visualizer & Playback Surface */}
        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-7">
          {subMode === 'bgm' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-(--text)">{trackSpec.title}</h3>
                  <div className="font-mono-num text-[11px] text-(--muted)">
                    {trackSpec.scale.toUpperCase()} · {trackSpec.bpm} BPM · {trackSpec.modelId ?? traits.modelId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (playingBgm) {
                      soundEngine.stopTracker();
                      setPlayingBgm(false);
                    } else {
                      soundEngine.playCustomTrack(trackSpec);
                      setPlayingBgm(true);
                    }
                  }}
                  className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3.5 text-xs font-bold text-(--text)"
                >
                  {playingBgm ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  <span>{playingBgm ? 'Stop' : 'Audition'}</span>
                </button>
              </div>

              {/* 16-step note bars */}
              <div className="grid h-40 grid-cols-16 items-end gap-1 rounded-xl border border-(--border) bg-slate-950 p-3">
                {trackSpec.leadNotes.map((freq, idx) => {
                  const pct = Math.max(12, Math.min(100, Math.round(((freq - 140) / 520) * 100)));
                  const perc = trackSpec.percHits[idx % trackSpec.percHits.length];
                  return (
                    <div key={`${idx}-${freq}`} className="flex h-full flex-col justify-end gap-1">
                      <div
                        className="w-full rounded-t bg-emerald-400"
                        style={{ height: `${freq > 0 ? pct : 6}%`, opacity: freq > 0 ? 0.92 : 0.18 }}
                      />
                      <div
                        className="h-1.5 w-full rounded"
                        style={{ backgroundColor: perc === 1 ? '#38bdf8' : perc === 2 ? '#facc15' : '#1e293b' }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {subMode === 'sfx' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-(--text)">{sfxSpec.name}</h3>
                  <div className="font-mono-num text-[11px] text-(--muted)">
                    {sfxSpec.wave.toUpperCase()} · {sfxSpec.freqStart} Hz -&gt; {sfxSpec.freqEnd} Hz · {sfxSpec.durationSec}s
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => soundEngine.playCustomSfx(sfxSpec)}
                  className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3.5 text-xs font-bold text-(--text)"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Play SFX</span>
                </button>
              </div>
              <canvas
                ref={sfxCanvasRef}
                width={480}
                height={180}
                className="aspect-[480/180] w-full rounded-xl border border-(--border) bg-slate-950"
              />
            </div>
          )}

          {subMode === 'dubbing' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-(--text)">{dubSpec.speaker} Voice Line</h3>
                  <div className="font-mono-num text-[11px] text-(--muted)">
                    {dubSpec.lang.toUpperCase()} · {dubSpec.pitchHz} Hz · {dubSpec.durationSec}s
                  </div>
                </div>
                <button
                  type="button"
                  onClick={auditionDubbing}
                  className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3.5 text-xs font-bold text-(--text)"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Speak Line</span>
                </button>
              </div>

              <pre className="max-h-44 overflow-auto rounded-xl border border-(--border) bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                {dubSpec.vttText}
              </pre>
            </div>
          )}

          {/* Custom OGG / MIDI / MP3 / WAV / FLAC / M4A Importer & Gameplay Binder */}
          <div className="mt-4 space-y-2.5 rounded-xl border border-(--border) bg-(--surface-2) p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-(--text)">Import Audio (.ogg, .mid/.midi, .mp3, .wav, .flac, .m4a)</div>
              <label className="touch-btn inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-3 text-[11px] font-bold text-(--accent) hover:border-(--accent)">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Audio / MIDI</span>
                <input
                  type="file"
                  accept="audio/*,.ogg,.mid,.midi,.mp3,.wav,.flac,.m4a"
                  onChange={handleAudioUpload}
                  className="hidden"
                />
              </label>
            </div>

            {uploadedAudio && (
              <div className="space-y-2">
                <div className="font-mono-num text-[11px] text-(--muted)">{uploadedAudio.analysis.note}</div>
                <div className="grid h-14 grid-cols-32 items-end gap-0.5 rounded-lg bg-slate-950 p-2">
                  {uploadedAudio.analysis.waveformBars.map((bar, idx) => (
                    <div
                      key={`${idx}-${bar}`}
                      className="w-full rounded-t bg-sky-400"
                      style={{ height: `${Math.max(8, bar)}%`, opacity: 0.88 }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {uploadedAudio.analysis.format === 'midi' && uploadedAudio.analysis.parsedTrack ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const track = uploadedAudio.analysis.parsedTrack!;
                          setTrackSpec(track);
                          if (playingBgm) {
                            soundEngine.stopTracker();
                            setPlayingBgm(false);
                            setStatusMsg(`Stopped MIDI "${uploadedAudio.analysis.filename}"`);
                          } else {
                            soundEngine.playCustomTrack(track);
                            setPlayingBgm(true);
                            setStatusMsg(`Auditioning MIDI "${uploadedAudio.analysis.filename}" (${track.bpm} BPM)`);
                          }
                        }}
                        className="touch-btn inline-flex items-center gap-1 rounded-lg border border-(--border) bg-(--surface) px-3 text-[11px] font-bold text-(--text)"
                      >
                        {playingBgm ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />}
                        <span>{playingBgm ? 'Stop MIDI' : 'Audition MIDI'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const track = uploadedAudio.analysis.parsedTrack!;
                          setTrackSpec(track);
                          onApplyBgmTrack(track);
                          setStatusMsg(`Bound MIDI "${uploadedAudio.analysis.filename}" (${track.bpm} BPM) as Gameplay BGM`);
                        }}
                        className="touch-btn rounded-lg bg-emerald-500 px-3 text-[11px] font-extrabold text-slate-950"
                      >
                        Bind MIDI as Gameplay BGM
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const audioBuf =
                            uploadedAudio.audioBuffer ??
                            (await soundEngine.decodeAudioArrayBuffer(uploadedAudio.buffer.slice(0)));
                          if (!audioBuf) {
                            setStatusMsg('Browser could not decode uploaded audio for BGM');
                            return;
                          }
                          soundEngine.setUploadedBgmBuffer(audioBuf, uploadedAudio.analysis.filename);
                          setStatusMsg(`Bound "${uploadedAudio.analysis.filename}" as live Gameplay BGM`);
                        }}
                        className="touch-btn rounded-lg bg-emerald-500 px-3 text-[11px] font-extrabold text-slate-950"
                      >
                        Bind as Gameplay BGM
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const audioBuf =
                            uploadedAudio.audioBuffer ??
                            (await soundEngine.decodeAudioArrayBuffer(uploadedAudio.buffer.slice(0)));
                          if (!audioBuf) {
                            setStatusMsg('SFX decode failed');
                            return;
                          }
                          soundEngine.setUploadedSfxBuffer('attack', audioBuf);
                          setStatusMsg(`Bound "${uploadedAudio.analysis.filename}" as Attack SFX`);
                        }}
                        className="touch-btn rounded-lg border border-(--border) bg-(--surface) px-3 text-[11px] font-bold text-(--text)"
                      >
                        Bind as Attack SFX
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const audioBuf =
                            uploadedAudio.audioBuffer ??
                            (await soundEngine.decodeAudioArrayBuffer(uploadedAudio.buffer.slice(0)));
                          if (!audioBuf) {
                            setStatusMsg('Dub decode failed');
                            return;
                          }
                          soundEngine.setUploadedDubBuffer(audioBuf);
                          soundEngine.playUploadedDubbing();
                          setStatusMsg(`Bound & played "${uploadedAudio.analysis.filename}" as Dubbing`);
                        }}
                        className="touch-btn rounded-lg border border-(--border) bg-(--surface) px-3 text-[11px] font-bold text-(--text)"
                      >
                        Bind as Dubbing
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Action Toolbar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {subMode === 'bgm' && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onApplyBgmTrack(trackSpec);
                  setStatusMsg(`Applied "${trackSpec.title}" as Gameplay BGM`);
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Apply BGM to Game
              </button>
            )}
            {subMode === 'sfx' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Target SFX Slot"
                  value={sfxTargetSlot}
                  onChange={(e) => setSfxTargetSlot(e.target.value as typeof sfxTargetSlot)}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-bold text-(--text)"
                >
                  <option value="jump">Slot: Jump</option>
                  <option value="attack">Slot: Attack</option>
                  <option value="shard">Slot: Shard</option>
                  <option value="hurt">Slot: Hurt</option>
                  <option value="gate">Slot: Gate</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.setCustomSfxSpec(sfxTargetSlot, sfxSpec);
                    soundEngine.playCustomSfx(sfxSpec);
                    setStatusMsg(`Bound "${sfxSpec.name}" to gameplay ${sfxTargetSlot.toUpperCase()} SFX`);
                  }}
                  className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
                >
                  Apply SFX to Game
                </button>
              </div>
            )}
            {subMode === 'dubbing' && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.speakDubbingCue(dubSpec);
                  setStatusMsg(`Applied & previewed ${dubSpec.speaker} dubbing cue`);
                }}
                className="touch-btn rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-slate-950"
              >
                Speak / Apply Cue
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveToLibrary}
              className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3.5 text-xs font-bold text-(--text) hover:border-(--accent)"
            >
              Save to Library
            </button>
            {subMode !== 'dubbing' && (
              <button
                type="button"
                onClick={() => {
                  const wav = synthesizeWavBytes(subMode === 'bgm' ? trackSpec : sfxSpec);
                  downloadBytes(`mungil_${subMode}_${seed}.wav`, wav, 'audio/wav');
                  setStatusMsg(`Exported PCM RIFF WAV (${(wav.length / 1024).toFixed(1)} KB)`);
                }}
                className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--accent)"
              >
                <Download className="h-3.5 w-3.5" />
                <span>WAV</span>
              </button>
            )}
            {subMode === 'dubbing' ? (
              <>
                <button
                  type="button"
                  onClick={() => downloadText(`dubbing_${dubSpec.seed}.srt`, dubSpec.srtText, 'text/plain')}
                  className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>SRT</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadText(`dubbing_${dubSpec.seed}.vtt`, dubSpec.vttText, 'text/vtt')}
                  className="touch-btn rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
                >
                  VTT
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() =>
                  downloadText(
                    `mungil_${subMode}_${seed}.json`,
                    JSON.stringify(subMode === 'bgm' ? trackSpec : sfxSpec, null, 2)
                  )
                }
                className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface-2) px-3 text-xs font-bold text-(--text)"
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON</span>
              </button>
            )}
          </div>
          {statusMsg && <div className="mt-2 text-xs font-semibold text-(--accent)">{statusMsg}</div>}
        </div>

        {/* Specific Audio Parameters */}
        <div className="space-y-3 rounded-2xl border border-(--border) bg-(--surface) p-4 lg:col-span-5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-(--muted)">Audio Parameters</div>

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

          {subMode === 'bgm' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Scale</span>
                  <select
                    value={scale}
                    onChange={(e) => setScale(e.target.value as GeneratedTrackSpec['scale'])}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                  >
                    <option value="pentatonic">Pentatonic</option>
                    <option value="dorian">Dorian</option>
                    <option value="phrygian">Phrygian</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Mood</span>
                  <select
                    value={mood}
                    onChange={(e) => setMood(e.target.value)}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                  >
                    <option value="heroic">Heroic</option>
                    <option value="kinetic">Kinetic</option>
                    <option value="mystic">Mystic</option>
                    <option value="tense">Tense Boss</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-(--muted)">
                  <span>Tempo</span>
                  <span className="font-mono-num">{bpm} BPM</span>
                </div>
                <input
                  type="range"
                  min={84}
                  max={176}
                  value={bpm}
                  onChange={(e) => setBpm(Number(e.target.value))}
                  className="w-full accent-(--accent)"
                />
              </label>
            </>
          )}

          {subMode === 'sfx' && (
            <div className="grid grid-cols-2 gap-2">
              {(['jump', 'slash', 'coin', 'laser', 'impact', 'ui_chime'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setSfxPreset(preset);
                    const next = generateSfxSpec(seed, preset);
                    setSfxSpec(next);
                    soundEngine.playCustomSfx(next);
                  }}
                  className={`touch-btn rounded-xl border text-xs font-bold capitalize ${
                    sfxPreset === preset
                      ? 'border-(--accent) bg-(--accent)/15 text-(--accent)'
                      : 'border-(--border) bg-(--surface-2) text-(--text)'
                  }`}
                >
                  {preset.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}

          {subMode === 'dubbing' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Speaker</span>
                  <input
                    type="text"
                    value={dubSpeaker}
                    onChange={(e) => setDubSpeaker(e.target.value)}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs text-(--text)"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-(--muted)">Language</span>
                  <select
                    value={dubLang}
                    onChange={(e) => setDubLang(e.target.value as LanguageCode)}
                    className="touch-btn w-full rounded-xl border border-(--border) bg-(--surface-2) px-2.5 text-xs font-semibold text-(--text)"
                  >
                    {LANGUAGE_NAMES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-(--muted)">Dialogue Text</span>
                <textarea
                  rows={3}
                  value={dubLine}
                  onChange={(e) => setDubLine(e.target.value)}
                  className="w-full rounded-xl border border-(--border) bg-(--surface-2) p-2.5 text-xs text-(--text)"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
