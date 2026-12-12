import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AdaptiveCochlearPreprocessor } from '../adaptiveCochlearPreprocessor';
import { createEnhancedPitchPleaseDetector } from '../enhancedPitchPleaseDetector';
import {
  createPolyOnsetTracker,
  fillLevelsFromPitchPleaseProbs,
  scalePolyOnsetForSensitivity,
  stepPolyOnsetTracker,
} from '../polyPitchActiveSet';

const web = { createEnhancedPitchPleaseDetector, createPolyOnsetTracker,
  fillLevelsFromPitchPleaseProbs, stepPolyOnsetTracker };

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

// Use the bundled mono Felt Piano recordings. Shape the decay, reduce high
// frequencies and add seeded noise. This is not a device microphone recording.
const renderQuietSixteenths = (
  notes: readonly number[],
  signalDb: number,
  lowPass: number,
): Float32Array => {
  const bank = readFileSync(join(root, 'ios/Jazzify/Resources/FuchsMoehrFeltPianoLite.sf2'));
  const data = bank.indexOf('smpl') + 8;
  const headers = bank.lastIndexOf('shdr') + 8;
  const step = 4500; // 48000 * 60 / (160 * 4)
  const signal = new Float32Array(48000 + step * notes.length);
  const sample = new Float32Array(8500);
  for (const [k, midi] of notes.entries()) {
    const key = Math.round(midi / 3) * 3;
    const header = headers + 46 * ((key - 21) / 3);
    expect(bank.toString('ascii', header, header + 4)).toBe(`f${key}L`);
    expect(bank.readUInt32LE(header + 36)).toBe(48000);
    const start = data + bank.readUInt32LE(header + 20) * 2;
    const ratio = 2 ** ((midi - key) / 12);
    let filtered = 0;
    let energy = 0;
    for (let i = 0; i < sample.length; i += 1) {
      const pos = i * ratio;
      const index = Math.floor(pos);
      const f = pos - index;
      const a = bank.readInt16LE(start + index * 2);
      const b = bank.readInt16LE(start + index * 2 + 2);
      filtered += lowPass * (a + f * (b - a) - filtered);
      sample[i] = filtered * Math.exp(-Math.max(0, i - 3200) / 850);
      energy += sample[i] ** 2;
    }
    const gain = 10 ** (signalDb / 20) / Math.sqrt(energy / step);
    for (let i = 0; i < sample.length; i += 1) signal[24000 + k * step + i] += gain * sample[i];
  }
  const noiseGain = 10 ** ((signalDb - 10) / 20);
  let seed = 12345;
  for (let i = 0; i < signal.length; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 1073741823.5 - 1) * 1.6 + 0.3 * Math.sin(2 * Math.PI * 120 * i / 48000);
    signal[i] += noiseGain * noise;
  }
  return signal;
};

describe.runIf(canRun)('createEnhancedPitchPleaseDetector', () => {
  it('160 BPM 弱音の16分音符を実モデルで追い、余分な打鍵・離鍵を出さない', async () => {
    const vendor = await loadVendor();
    const bundle = await import(/* @vite-ignore */ new URL('file://' + iosBundlePath).href);
    const { config, thresholds } = scalePolyOnsetForSensitivity(3);
    for (const { notes, signalDb, lowPass } of [
      { notes: [60, 60, 60, 60, 62, 62, 62, 62, 67, 67, 67, 67, 69, 69, 69, 69], signalDb: -55, lowPass: 0.1 },
      { notes: [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60, 59], signalDb: -55, lowPass: 0.1 },
      // Quieter, more strongly muffled treble run with short subharmonic peaks.
      { notes: [72, 76, 79, 83, 84, 83, 79, 76, 74, 77, 81, 84, 86, 84, 81, 77], signalDb: -62, lowPass: 0.06 },
      // The second partial overtakes the bass fundamental, including on the return run.
      { notes: [48, 50, 52, 53, 55, 57, 59, 60, 59, 57, 55, 53, 52, 50, 48, 47], signalDb: -62, lowPass: 0.06 },
      // Jump an octave after repeated C4s. The first C5 must not retrigger C4.
      { notes: [67, 67, 67, 67, 64, 64, 64, 64, 60, 60, 60, 60, 72, 72, 72, 72], signalDb: -62, lowPass: 0.06 },
      { notes: [60, 62, 60, 62, 64, 65, 64, 65, 67, 69, 67, 69, 71, 72, 71, 72], signalDb: -55, lowPass: 0.1 },
    ]) {
      const signal = renderQuietSixteenths(notes, signalDb, lowPass);
      for (const chunk of [480, 240]) {
        const api: typeof web = chunk === 480 ? web : bundle;
        const det = api.createEnhancedPitchPleaseDetector(vendor.parsed, vendor);
        const tracker = api.createPolyOnsetTracker();
        const levels = new Float32Array(128);
        const ons: number[] = [];
        const active = new Set<number>();
        let verified = 0;
        let clearAttacks = 0;
        for (let i = 0; i < signal.length; i += chunk) {
          for (const frame of det.push(signal.subarray(i, i + chunk))) {
            api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
            const offsThisFrame = new Set<number>();
            api.stepPolyOnsetTracker(tracker, levels, thresholds, config,
              (midi: number, db?: number, clear?: boolean) => {
                expect(active.has(midi)).toBe(false);
                const delta = frame.t - 0.5 - ons.length * 0.09375;
                expect(delta).toBeGreaterThan(-0.026);
                expect(delta).toBeLessThan(0.089);
                if (clear) {
                  expect(frame.clearAttackMidi).toBe(midi);
                  expect(db).toBe(frame.peakDb);
                  if (levels[midi] < 0.75) {
                    expect(offsThisFrame.has(midi)).toBe(true);
                    expect(levels[midi]).toBeGreaterThanOrEqual(0.7);
                    expect(frame.dominantMidi).toBe(midi);
                    expect(frame.repeatBlocked).not.toBe(true);
                    expect(Array.from(levels).filter((level) => level >= thresholds.on)).toHaveLength(1);
                    expect(Array.from(levels).filter((level) => level >= 0.75)).toHaveLength(0);
                  } else {
                    expect(levels[midi]).toBeGreaterThanOrEqual(0.75);
                  }
                  clearAttacks += 1;
                }
                active.add(midi);
                ons.push(midi);
                if (db !== undefined && db >= signalDb - 1) verified += 1;
              },
              (midi: number) => {
                expect(active.delete(midi)).toBe(true);
                offsThisFrame.add(midi);
              },
              0, frame);
          }
        }
        expect(ons).toEqual(notes);
        expect(active.size).toBe(0);
        expect(verified).toBeGreaterThanOrEqual(10);
        expect(clearAttacks).toBeGreaterThanOrEqual(8);
      }
    }
  }, 30000);

  it('保持中の単発クリックで再打鍵を出さない', async () => {
    const vendor = await loadVendor();
    const bank = readFileSync(join(root, 'ios/Jazzify/Resources/FuchsMoehrFeltPianoLite.sf2'));
    const header = bank.lastIndexOf('shdr') + 8 + 46 * ((60 - 21) / 3);
    const start = bank.indexOf('smpl') + 8 + bank.readUInt32LE(header + 20) * 2;
    let filtered = 0;
    let energy = 0;
    for (let i = 0; i < 8500; i += 1) {
      filtered += 0.06 * (bank.readInt16LE(start + i * 2) - filtered);
      energy += (filtered * Math.exp(-Math.max(0, i - 3200) / 850)) ** 2;
    }
    const gain = 10 ** (-58 / 20) / Math.sqrt(energy / 4500);
    const signal = new Float32Array(48000);
    for (let i = 0; i < signal.length; i += 1) signal[i] = bank.readInt16LE(start + i * 2) * gain;
    signal[33600] += 0.026;
    const det = createEnhancedPitchPleaseDetector(vendor.parsed, vendor);
    const tracker = createPolyOnsetTracker();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const levels = new Float32Array(128);
    const ons: number[] = [];
    for (let i = 0; i < signal.length; i += CHUNK) {
      for (const frame of det.push(signal.subarray(i, i + CHUNK))) {
        fillLevelsFromPitchPleaseProbs(levels, frame.probs);
        stepPolyOnsetTracker(tracker, levels, thresholds, config,
          (midi) => { ons.push(midi); }, () => {}, 0, frame);
      }
    }
    expect(ons).toEqual([60]);
  }, 30000);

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