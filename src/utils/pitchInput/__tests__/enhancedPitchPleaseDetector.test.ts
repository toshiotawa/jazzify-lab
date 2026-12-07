import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AdaptiveCochlearPreprocessor } from '../adaptiveCochlearPreprocessor';
import { createEnhancedPitchPleaseDetector } from '../enhancedPitchPleaseDetector';

const root = join(import.meta.dirname, '../../../..');
const wasmPath = join(root, 'ios/Jazzify/Resources/pitchplease/engine/incport.wasm');
const pianoBinPath = join(root, 'node_modules/@markusstrasser/pitchplease/models/piano.bin');
const iosBundlePath = join(root, 'ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js');

const canRun = existsSync(wasmPath) && existsSync(pianoBinPath);
const CHUNK = 480;

let cachedVendorPromise: ReturnType<typeof loadVendorUncached> | null = null;

const loadVendorUncached = async () => {
  const modelsUrl = new URL(
    'file://' + join(root, 'ios/Jazzify/Resources/pitchplease/engine/models.js'),
  ).href;
  const kernelUrl = new URL(
    'file://' + join(root, 'ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js'),
  ).href;
  const modelsModule = await import(/* @vite-ignore */ modelsUrl);
  const kernelModule = await import(/* @vite-ignore */ kernelUrl);
  const buf = readFileSync(pianoBinPath);
  const { manifest, weights } = modelsModule.unpackModel(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    'piano',
  );
  const parsed = kernelModule.parseWeights(manifest, weights);
  const wasmModule = new WebAssembly.Module(readFileSync(wasmPath));
  return { parsed, wasmModule, createResampler: kernelModule.createResampler };
};

const loadVendor = () => {
  cachedVendorPromise ??= loadVendorUncached();
  return cachedVendorPromise;
};

const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

const maxProb = (frames: { probs: Float32Array | readonly number[] }[]): number => {
  let max = 0;
  for (const frame of frames) {
    for (let i = 0; i < frame.probs.length; i += 1) {
      if (frame.probs[i] > max) max = frame.probs[i];
    }
  }
  return max;
};

const maxProbForMidi = (
  frames: { probs: Float32Array | readonly number[] }[],
  midi: number,
): number => {
  const index = midi - 21;
  let max = 0;
  for (const frame of frames) {
    if (index >= 0 && index < frame.probs.length) {
      max = Math.max(max, frame.probs[index]);
    }
  }
  return max;
};

const maxProbForMidiBelow = (
  frames: { probs: Float32Array | readonly number[] }[],
  maxMidi: number,
): number => {
  let max = 0;
  for (const frame of frames) {
    for (let midi = 21; midi <= maxMidi; midi += 1) {
      const index = midi - 21;
      if (index >= 0 && index < frame.probs.length) {
        max = Math.max(max, frame.probs[index]);
      }
    }
  }
  return max;
};

const pushStreaming = (
  det: { push(x: Float32Array): { probs: Float32Array; t: number }[] },
  sig: Float32Array,
): ReturnType<typeof det.push> => {
  const frames: ReturnType<typeof det.push> = [];
  for (let i = 0; i < sig.length; i += CHUNK) {
    frames.push(...det.push(sig.subarray(i, Math.min(i + CHUNK, sig.length))));
  }
  return frames;
};

const makeRoomNoiseWithFanHum = (sr: number, seconds: number): Float32Array => {
  const sig = new Float32Array(sr * seconds);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let rng = 12345;
  const rand = (): number => {
    rng = (rng * 16807) % 2147483647;
    return (rng / 1073741823.5) - 1;
  };
  const noiseAmp = 0.002;
  for (let i = 0; i < sig.length; i += 1) {
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.0990460;
    b1 = 0.96300 * b1 + w * 0.2965164;
    b2 = 0.57000 * b2 + w * 1.0526913;
    sig[i] = noiseAmp * ((b0 + b1 + b2 + w * 0.1848) * 0.22)
      + noiseAmp * (0.25 * Math.sin(2 * Math.PI * 120 * i / sr) + 0.15 * Math.sin(2 * Math.PI * 240 * i / sr));
  }
  return sig;
};

const appendHarmonicBassTone = (
  sig: Float32Array,
  sr: number,
  midi: number,
  startSec: number,
  endSec: number,
  amp: number,
): void => {
  const f0 = midiToHz(midi);
  const i0 = Math.floor(startSec * sr);
  const i1 = Math.floor(endSec * sr);
  for (let i = i0; i < i1 && i < sig.length; i += 1) {
    const t = (i - i0) / sr;
    let s = 0;
    for (let h = 1; h <= 60; h += 1) {
      const fh = f0 * h;
      if (fh > 4500) break;
      s += (1 / h ** 0.55) * (1 / (1 + (850 / fh) ** 4)) * Math.exp(-t * (3.5 + h * 0.08))
        * Math.sin(2 * Math.PI * fh * t);
    }
    sig[i] += amp * s;
  }
};

const appendPureTone = (
  sig: Float32Array,
  sr: number,
  midi: number,
  startSec: number,
  endSec: number,
  amp: number,
): void => {
  const f0 = midiToHz(midi);
  const i0 = Math.floor(startSec * sr);
  const i1 = Math.floor(endSec * sr);
  for (let i = i0; i < i1 && i < sig.length; i += 1) {
    const t = (i - i0) / sr;
    const env = Math.min(1, t * 80) * Math.exp(-t * 2.5);
    sig[i] += amp * env * Math.sin(2 * Math.PI * f0 * t);
  }
};

const appendRealPianoNote = (
  sig: Float32Array,
  sr: number,
  midi: number,
  startSec: number,
  endSec: number,
  amp: number,
): void => {
  const f0 = midiToHz(midi);
  const i0 = Math.floor(startSec * sr);
  const i1 = Math.floor(endSec * sr);
  for (let i = i0; i < i1 && i < sig.length; i += 1) {
    const t = (i - i0) / sr;
    const attack = Math.min(1, t * 200);
    let s = 0;
    for (let h = 1; h <= 12; h += 1) {
      const fh = f0 * h;
      if (fh > 16_000) break;
      s += (1 / h ** 1.1)
        * Math.exp(-t * (1.8 + h * 0.35))
        * Math.sin(2 * Math.PI * fh * t);
    }
    sig[i] += amp * attack * s;
  }
};

const appendPianoChord = (
  sig: Float32Array,
  sr: number,
  midis: readonly number[],
  startSec: number,
  endSec: number,
  amp: number,
): void => {
  const perNote = amp / midis.length;
  for (const midi of midis) {
    appendRealPianoNote(sig, sr, midi, startSec, endSec, perNote);
  }
};

describe.runIf(canRun)('createEnhancedPitchPleaseDetector', () => {
  it('部屋ノイズ＋ファンハムでは最大感度5でも誤発火しない', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const sig = makeRoomNoiseWithFanHum(sr, 3);
    const det = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 5,
    });
    const frames = pushStreaming(det, sig).slice(55);
    expect(maxProb(frames)).toBeLessThan(0.05);
  });

  it('部屋ノイズ中の低域欠落生音ベース E1 / A1 / E2 を検出する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const cases: readonly number[] = [28, 33, 40];
    for (const midi of cases) {
      const sig = makeRoomNoiseWithFanHum(sr, 2.4);
      appendHarmonicBassTone(sig, sr, midi, 1.2, 1.85, 0.008);
      const det = createEnhancedPitchPleaseDetector(parsed, {
        inputRate: sr,
        wasmModule,
        createResampler,
        initialSensitivity: 3,
      });
      const frames = pushStreaming(det, sig).filter((f) => f.t >= 1.18 && f.t <= 1.88);
      const minProb = midi === 28 ? 0.8 : 0.85;
      expect(maxProbForMidi(frames, midi)).toBeGreaterThan(minProb);
    }
  }, 20_000);

  it('強音直後の微弱生音ベース A1 を検出する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const sig = new Float32Array(sr * 3);
    appendPureTone(sig, sr, 81, 0.4, 1.0, 0.35);
    appendHarmonicBassTone(sig, sr, 33, 1.35, 1.95, 0.006);
    const det = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    const frames = pushStreaming(det, sig).filter((f) => f.t >= 1.3 && f.t <= 1.98);
    expect(maxProbForMidi(frames, 33)).toBeGreaterThan(0.9);
  });

  it('クリーンピアノ Cmaj7 の主要鍵を検出する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const sig = new Float32Array(sr * 2.5);
    appendPianoChord(sig, sr, [60, 64, 67, 71], 0.8, 1.8, 0.04);
    const det = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    const frames = pushStreaming(det, sig).filter((f) => f.t >= 0.75 && f.t <= 1.85);
    for (const midi of [60, 64, 67, 71]) {
      expect(maxProbForMidi(frames, midi)).toBeGreaterThan(0.55);
    }
  });

  it('高音和音で偽低音差音ゴーストを出さない', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const chords: readonly { midis: readonly number[]; maxLowMidi: number }[] = [
      { midis: [84, 88, 91], maxLowMidi: 80 },
      { midis: [86, 90, 93], maxLowMidi: 82 },
      { midis: [81, 85, 88], maxLowMidi: 77 },
    ];
    const sensitivity3OnThreshold = 0.6;
    for (const { midis, maxLowMidi } of chords) {
      const sig = new Float32Array(sr * 2.5);
      appendPianoChord(sig, sr, midis, 0.55, 1.75, 0.05);
      const det = createEnhancedPitchPleaseDetector(parsed, {
        inputRate: sr,
        wasmModule,
        createResampler,
        initialSensitivity: 3,
      });
      const frames = pushStreaming(det, sig).filter((f) => f.t >= 0.5 && f.t <= 1.8);
      expect(maxProbForMidiBelow(frames, maxLowMidi)).toBeLessThan(sensitivity3OnThreshold);
    }
  }, 20_000);

  it('デジタル無音＋強音 A4 の後の純音 C4 を検出する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const sig = new Float32Array(sr * 3);
    appendPureTone(sig, sr, 81, 0.5, 1.0, 0.4);
    appendPureTone(sig, sr, 60, 1.35, 2.1, 0.12);
    const det = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    const frames = pushStreaming(det, sig).filter((f) => f.t >= 1.3 && f.t <= 2.05);
    expect(maxProbForMidi(frames, 60)).toBeGreaterThan(0.9);
  });

  it('iOS バンドル版と TS 版の probs が一致する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const bundleUrl = new URL('file://' + iosBundlePath).href;
    const bundleModule = await import(/* @vite-ignore */ bundleUrl);
    const sr = 48_000;
    const sig = new Float32Array(sr);
    appendPureTone(sig, sr, 60, 0.2, 0.9, 0.1);
    const tsDet = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    const iosDet = bundleModule.createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    const tsFrames = pushStreaming(tsDet, sig);
    const iosFrames = pushStreaming(iosDet, sig);
    expect(iosFrames.length).toBe(tsFrames.length);
    const last = tsFrames.length - 1;
    expect(last).toBeGreaterThan(10);
    for (let i = 0; i < tsFrames[last].probs.length; i += 1) {
      expect(iosFrames[last].probs[i]).toBeCloseTo(tsFrames[last].probs[i], 5);
    }
  });

  it('setSensitivity(NaN) 後も有限出力で検出を継続する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const sig = new Float32Array(sr * 2);
    appendPureTone(sig, sr, 67, 0.6, 1.4, 0.12);
    const det = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    det.setSensitivity(Number.NaN);
    const frames = pushStreaming(det, sig).filter((f) => f.t >= 0.55 && f.t <= 1.45);
    expect(maxProb(frames)).toBeGreaterThan(0);
    expect(Number.isFinite(maxProbForMidi(frames, 67))).toBe(true);
    expect(maxProbForMidi(frames, 67)).toBeGreaterThan(0.85);
  });

  it('NaN 混入後も検出を継続する', async () => {
    const { parsed, wasmModule, createResampler } = await loadVendor();
    const sr = 48_000;
    const sig = new Float32Array(sr * 2);
    sig[1000] = Number.NaN;
    sig[1001] = Number.POSITIVE_INFINITY;
    appendPureTone(sig, sr, 64, 0.6, 1.4, 0.12);
    const det = createEnhancedPitchPleaseDetector(parsed, {
      inputRate: sr,
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    });
    const frames = pushStreaming(det, sig).filter((f) => f.t >= 0.55 && f.t <= 1.45);
    expect(maxProbForMidi(frames, 64)).toBeGreaterThan(0.85);
  });
});

describe('AdaptiveCochlearPreprocessor', () => {
  it('非有限入力をサニタイズしてクランプする', () => {
    const pre = new AdaptiveCochlearPreprocessor(48_000);
    const sig = new Float32Array([Number.NaN, 2, -3, Number.POSITIVE_INFINITY]);
    pre.processInPlace(sig, 1);
    for (let i = 0; i < sig.length; i += 1) {
      expect(Number.isFinite(sig[i])).toBe(true);
      expect(sig[i]).toBeGreaterThanOrEqual(-1);
      expect(sig[i]).toBeLessThanOrEqual(1);
    }
  });
});

describe('createEnhancedPitchPleaseDetector export', () => {
  it('iOS バンドル版が createEnhancedPitchPleaseDetector を export する', () => {
    const text = readFileSync(iosBundlePath, 'utf8');
    expect(text).toContain('createEnhancedPitchPleaseDetector');
    expect(text).toContain('wrapPitchDetectorWithCochlear');
  });
});