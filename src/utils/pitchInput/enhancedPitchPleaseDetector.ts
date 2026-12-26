/**
 * PitchPlease WASM カーネルのオーケストレーション層（知覚モデル化: 正規化・突出度ゲート・前処理）。
 */

import { AdaptiveCochlearPreprocessor } from './adaptiveCochlearPreprocessor';

const SR = 22_050;
const HOP = 256;
const WIN = 43_844;
const N_OCT = 9;
const N_BINS = 309;
const NFFT = 512;
const NB = 257;
const NBP = 258;
const SHIFTS = [-36, 0, 36, 57, 72, 84, 93, 101] as const;
const END_OFF = [68, 34, 17, 8, 4, 2, 1, 0, 0] as const;
const SR_IN = 48_000;
const QUANTUM = 128;
const RESAMPLER_DELAY = 48 / SR_IN;
const RING = 256;
const L = 2;
const HOPF = 1;
const D = 0;
const R = 8;
const LOG_POWER_EPS = 1e-12;
const BIN_LIN_EPS = 1e-12;
const LINE_INPUT_RAW_PROM_DB = 28;
const LINE_INPUT_SPECTRUM_MAX_DB = -95;
const MAX_WINDOW_FRAMES = 26;
const DECAY_DB_PER_FRAME = 0.75;
const PROM_WARMUP_FRAMES = 171;
const PROM_COLD_START_BINS = 45;

interface EnhancedPitchPleaseFrame {
  readonly t: number;
  readonly emit?: number;
  readonly attackMidi?: number;
  readonly repeatMidi?: number;
  readonly clearAttackMidi?: number;
  readonly repeatBlocked?: boolean;
  readonly dominantMidi?: number;
  readonly peakDb?: number;
  readonly riseDb?: number;
  readonly chordAttack?: boolean;
  readonly wideChord?: boolean;
  readonly peakMaskLo?: number;
  readonly peakMaskHi?: number;
  readonly brightMaskLo?: number;
  readonly brightMaskHi?: number;
  readonly riseMaskLo?: number;
  readonly riseMaskHi?: number;
  readonly probs: Float32Array;
}

export interface EnhancedPitchPleaseDetector {
  push(samples: Float32Array): EnhancedPitchPleaseFrame[];
  setSensitivity(level: number): void;
}

type ResamplerFactory = () => {
  push(x: Float32Array): Float32Array;
};

interface PitchPleaseParsedWeights {
  readonly tensors: Record<string, Float32Array>;
  readonly const?: { readonly row_macs?: number };
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

const isFloat32ArrayRecord = (value: unknown): value is Record<string, Float32Array> => {
  if (!isRecord(value)) return false;
  for (const key of Object.keys(value)) {
    if (!(value[key] instanceof Float32Array)) return false;
  }
  return Object.keys(value).length > 0;
};

export const isPitchPleaseParsedWeights = (value: unknown): value is PitchPleaseParsedWeights => {
  if (!isRecord(value) || !('tensors' in value)) return false;
  return isFloat32ArrayRecord(value.tensors);
};

export const normalizePitchSensitivity = (level: number): number => {
  if (!Number.isFinite(level)) return 3;
  return Math.max(1, Math.min(5, Math.round(level)));
};

interface CochlearWrappablePitchFrame {
  readonly t?: number;
  readonly emit?: number;
  readonly probs: Float32Array | readonly number[];
}

interface CochlearWrappablePitchDetector {
  push(samples: Float32Array): CochlearWrappablePitchFrame[];
  setSensitivity?(level: number): void;
}

interface IncportWasmExports {
  memory: WebAssembly.Memory;
  init: (hasS2: number, crB: number, c3B: number) => void;
  ka_ptr: () => number;
  kb_ptr: () => number;
  seg_ptr: () => number;
  raw_ptr: () => number;
  gre_ptr: () => number;
  gim_ptr: () => number;
  c1b_ptr: () => number;
  crw_ptr: () => number;
  c2w_ptr: () => number;
  c2b_ptr: () => number;
  c3w_ptr: () => number;
  s2w_ptr: () => number;
  s2b_ptr: () => number;
  p_ptr: () => number;
  q_ptr: () => number;
  ure_ptr: () => number;
  uim_ptr: () => number;
  are_ptr: () => number;
  aim_ptr: () => number;
  slots_ptr: () => number;
  probs_ptr: () => number;
  cqt: () => void;
  gmul: () => void;
  head: (a: number, b: number) => void;
}

const isWasmMemory = (value: WebAssembly.ExportValue): value is WebAssembly.Memory => (
  value instanceof WebAssembly.Memory
);

const isWasmFn = (value: WebAssembly.ExportValue): value is (...args: number[]) => unknown => (
  typeof value === 'function'
);

const instantiateWasm = (wasmModule: WebAssembly.Module): IncportWasmExports => {
  const exp = new WebAssembly.Instance(wasmModule, {}).exports;
  const memory = exp.memory;
  const init = exp.init;
  const head = exp.head;
  const cqt = exp.cqt;
  const gmul = exp.gmul;
  if (
    !isWasmMemory(memory)
    || !isWasmFn(init)
    || !isWasmFn(head)
    || !isWasmFn(cqt)
    || !isWasmFn(gmul)
  ) {
    throw new Error('incport WASM エクスポートが不正です');
  }
  const ptr = (name: string): (() => number) => {
    const fn = exp[name];
    if (!isWasmFn(fn)) {
      throw new Error(`incport WASM エクスポートが不正です: ${name}`);
    }
    return () => {
      const result = fn();
      if (typeof result !== 'number') {
        throw new Error(`incport WASM ポインタが不正です: ${name}`);
      }
      return result;
    };
  };
  return {
    memory,
    init: (hasS2, crB, c3B) => { init(hasS2, crB, c3B); },
    ka_ptr: ptr('ka_ptr'),
    kb_ptr: ptr('kb_ptr'),
    seg_ptr: ptr('seg_ptr'),
    raw_ptr: ptr('raw_ptr'),
    gre_ptr: ptr('gre_ptr'),
    gim_ptr: ptr('gim_ptr'),
    c1b_ptr: ptr('c1b_ptr'),
    crw_ptr: ptr('crw_ptr'),
    c2w_ptr: ptr('c2w_ptr'),
    c2b_ptr: ptr('c2b_ptr'),
    c3w_ptr: ptr('c3w_ptr'),
    s2w_ptr: ptr('s2w_ptr'),
    s2b_ptr: ptr('s2b_ptr'),
    p_ptr: ptr('p_ptr'),
    q_ptr: ptr('q_ptr'),
    ure_ptr: ptr('ure_ptr'),
    uim_ptr: ptr('uim_ptr'),
    are_ptr: ptr('are_ptr'),
    aim_ptr: ptr('aim_ptr'),
    slots_ptr: ptr('slots_ptr'),
    probs_ptr: ptr('probs_ptr'),
    cqt: () => { cqt(); },
    gmul: () => { gmul(); },
    head: (a, b) => { head(a, b); },
  };
};

const clamp01 = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
};

const smoothstep01 = (t: number): number => {
  const clamped = clamp01(t);
  return clamped * clamped * (3 - 2 * clamped);
};

const cochlearStrengthForPitchSensitivity = (level: number): number => (
  sensitivityKernelParams(level).cochlearStrength
);

const sensitivityKernelParams = (level: number): {
  gateLowPromDb: number;
  gateHighPromDb: number;
  cochlearStrength: number;
} => {
  const lv = normalizePitchSensitivity(level);
  const legacy = lv <= 3 ? 5 + (lv - 3) * 2 : 5 + (lv - 3) * 1.5;
  const gateLowPromDb = 14.4 - (legacy - 5) * (legacy > 5 ? 0.14 : 0.45);
  const gateHighPromDb = gateLowPromDb + (legacy > 5 ? 2.2 : 2.8);
  const cochlearStrength = legacy > 5 ? 0.75 + (legacy - 5) * 0.05 : 0.75;
  return { gateLowPromDb, gateHighPromDb, cochlearStrength };
};

const makeFFT = (n: number): ((re: Float64Array, im: Float64Array, sign: number) => void) => {
  const levels = Math.log2(n) | 0;
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) {
    let r = 0;
    for (let b = 0; b < levels; b += 1) {
      r |= ((i >> b) & 1) << (levels - 1 - b);
    }
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i += 1) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
  }
  return (re, im, sign) => {
    for (let i = 0; i < n; i += 1) {
      const j = rev[i];
      if (j > i) {
        const tr = re[i];
        re[i] = re[j];
        re[j] = tr;
        const ti = im[i];
        im[i] = im[j];
        im[j] = ti;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let j = 0, k = 0; j < half; j += 1, k += step) {
          const wr = cos[k];
          const wi = sign * sin[k];
          const a = s + j;
          const b = a + half;
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
  };
};

interface CreateEnhancedPitchPleaseDetectorOptions {
  readonly inputRate?: number;
  readonly wasmModule: WebAssembly.Module | ArrayBuffer;
  readonly createResampler: ResamplerFactory;
  readonly initialSensitivity?: number;
}

/** incport-wasm と同 API。内部で正規化・突出度ゲート・蝸牛前処理を適用する。 */
export const createEnhancedPitchPleaseDetector = (
  weights: PitchPleaseParsedWeights,
  opts: CreateEnhancedPitchPleaseDetectorOptions,
): EnhancedPitchPleaseDetector => {
  const pushScratch: EnhancedPitchPleaseFrame[] = [];
  const wasmModule = opts.wasmModule instanceof WebAssembly.Module
    ? opts.wasmModule
    : new WebAssembly.Module(opts.wasmModule);
  const X = instantiateWasm(wasmModule);
  const mem = X.memory.buffer;
  const v64 = (ptr: number, len: number): Float64Array => new Float64Array(mem, ptr, len);
  const v32 = (ptr: number, len: number): Float32Array => new Float32Array(mem, ptr, len);

  const inputRate = opts.inputRate ?? SR_IN;
  const W = weights.tensors;
  const bnMul = W.bn_mul[0];
  const bnAdd = W.bn_add[0];

  v64(X.ka_ptr(), 36 * 256).set(W.cqt_a);
  v64(X.kb_ptr(), 36 * 256).set(W.cqt_b);
  const wSeg = v64(X.seg_ptr(), 9 * 256);
  const raw = v64(X.raw_ptr(), N_OCT * 72);
  const lowpass = Float64Array.from(W.lowpass);
  const scale = Float64Array.from(W.cqt_scale);
  {
    const gr = v64(X.gre_ptr(), 192 * NBP);
    const gi = v64(X.gim_ptr(), 192 * NBP);
    for (let r = 0; r < 192; r += 1) {
      for (let k = 0; k < NB; k += 1) {
        gr[r * NBP + k] = W.G_re[r * NB + k];
        gi[r * NBP + k] = W.G_im[r * NB + k];
      }
    }
  }
  const Qk = Float64Array.from(W.Qk);
  v64(X.c1b_ptr(), 8).set(W.c1_b);
  v32(X.crw_ptr(), 200).set(W.cr_w);
  v32(X.c2w_ptr(), 32 * 49).set(W.c2_w);
  v32(X.c2b_ptr(), 32).set(W.c2_b);
  v32(X.c3w_ptr(), 32 * 21).set(W.c3_w);
  const s2W = W.s2_w ?? null;
  if (s2W) {
    v32(X.s2w_ptr(), 32 * 8 * 49).set(s2W);
    v32(X.s2b_ptr(), 32).set(W.s2_b);
  }
  X.init(s2W ? 1 : 0, W.cr_b[0], W.c3_b[0]);

  const slots = new Int32Array(mem, X.slots_ptr(), 16);
  const wProbs = v64(X.probs_ptr(), 88);
  const fft = makeFFT(NFFT);
  const resampler = inputRate === SR ? null : opts.createResampler();
  const cochlear = new AdaptiveCochlearPreprocessor(inputRate);
  let scratch48k = new Float32Array(4096);

  const oct: Float64Array[] = [];
  const obase = new Float64Array(N_OCT);
  const octaveEndIndices = new Int32Array(N_OCT);
  for (let o = 0; o < N_OCT; o += 1) {
    const cap = o === 0 ? 1 << 17 : Math.max(4096, (1 << 17) >> o);
    oct.push(new Float64Array(cap));
  }
  const nfin = new Float64Array(N_OCT);
  let nY = 0;
  let nextE = HOP;
  let nIn48 = 0;
  let last: number | null = null;
  // Track the short RMS envelope at the model hop, independent of capture packet size.
  const hopDb = new Float64Array(8);
  let impulseMask = 0;
  let peakBin = 0;
  // Compare the same CQT output row across hops, not the reflected right
  // edge of the window. Four hops (~46 ms) fit inside a 160 BPM sixteenth.
  const spectra = new Float64Array(4 * N_BINS);
  let dominantMidi = -1;
  let fundamentalRise = 0;
  let partialRise = 0;
  let octaveRise = 0;
  let lowerOctaveRising = false;
  let outputProminence = 0;
  let outputFrameCount = 0;
  let prevChordPair1 = false;
  let prevChordPair2 = false;
  let prevWideChord = false;
  const prevProbs = new Float32Array(88);

  const bandPeak = (row: Float64Array, bin: number): number => (
    Math.max(row[bin - 1], row[bin], row[bin + 1])
  );

  const isLocalSpectralPeak = (base: number, bin: number): boolean => (
    bandPeak(spectra, base + bin) > Math.max(spectra[base + bin - 3], spectra[base + bin + 3])
  );

  const trackSpectrum = (f: number, row: Float64Array, maxDb: number): void => {
    const start = (f & 3) * N_BINS;
    const bin = Math.round(peakBin / 3) * 3;
    dominantMidi = 21 + bin / 3;
    fundamentalRise = 0;
    partialRise = 0;
    octaveRise = 0;
    lowerOctaveRising = false;
    if (bin > 0 && dominantMidi <= 108) {
      fundamentalRise = maxDb - bandPeak(spectra, start + bin);
      // A quiet bass key and its stronger second harmonic should rise together.
      const lower = bin + SHIFTS[0];
      if (lower > 0) {
        const energy = bandPeak(row, lower);
        lowerOctaveRising = energy >= maxDb - 12 && energy - bandPeak(spectra, start + lower) >= 8;
      }
      const upper = bin + SHIFTS[2];
      const second = bandPeak(row, upper);
      if (second >= maxDb - 22) octaveRise = second - bandPeak(spectra, start + upper);
      // A repeated strike can leave the fundamental ringing continuously.
      // Look for a renewed upper partial above the local noise instead.
      for (let h = 3; h <= 5; h += 1) {
        const partial = bin + SHIFTS[h];
        if (partial + 1 >= N_BINS) break;
        const energy = bandPeak(row, partial);
        if (energy >= maxDb - 25) {
          partialRise = Math.max(partialRise, energy - bandPeak(spectra, start + partial));
        }
      }
    }
    spectra.set(row, start);
  };

  const lpMin = new Float64Array(RING);
  const lpMax = new Float64Array(RING);
  const lpProm = new Float64Array(RING);
  const promSeen = new Int32Array(RING).fill(-1);
  const RP = 128;
  const P = v64(X.p_ptr(), RP * 8 * 264);
  const Q = v64(X.q_ptr(), RP * 8 * 264);
  const pKey = new Float64Array(RP).fill(-1e9);
  const qKey = new Float64Array(RP).fill(-1e9);
  const RT = 16;
  const taps = new Float64Array(RT * 3 * 8 * 264);
  const tKey = new Float64Array(RT).fill(-1e9);
  const lp = new Float64Array(N_BINS);
  const linPow = new Float64Array(N_BINS);
  const binLinMean = new Float64Array(N_BINS).fill(BIN_LIN_EPS);
  const binInit = new Uint8Array(N_BINS);
  const u = new Float64Array(8 * 264);
  const Ure = v64(X.ure_ptr(), 8 * NBP);
  const Uim = v64(X.uim_ptr(), 8 * NBP);
  const Are = v64(X.are_ptr(), 24 * NBP);
  const Aim = v64(X.aim_ptr(), 24 * NBP);
  const fr = new Float64Array(NFFT);
  const fi = new Float64Array(NFFT);
  const newTaps = new Float64Array(3 * 8 * 264);

  let envMax = -140;
  let gateLowPromDb = 14.4;
  let gateHighPromDb = 17.2;
  let cochlearStrength = 0.75;

  const setSensitivity = (level: number): void => {
    const params = sensitivityKernelParams(normalizePitchSensitivity(level));
    gateLowPromDb = params.gateLowPromDb;
    gateHighPromDb = params.gateHighPromDb;
    cochlearStrength = params.cochlearStrength;
  };
  setSensitivity(normalizePitchSensitivity(opts.initialSensitivity ?? 3));

  const ensure = (o: number, endIdx: number, keepFrom: number): void => {
    const a = oct[o];
    if (endIdx - obase[o] <= a.length) return;
    const drop = Math.max(0, Math.floor(keepFrom - obase[o]));
    if (drop > 0) {
      a.copyWithin(0, drop);
      obase[o] += drop;
    }
    if (endIdx - obase[o] > a.length) {
      const grown = new Float64Array(2 * (endIdx - obase[o]));
      grown.set(a);
      oct[o] = grown;
    }
  };

  const octaves = (F: number): Int32Array => {
    for (let o = 0; o < N_OCT; o += 1) {
      octaveEndIndices[o] = Math.floor((F * 256) / 2 ** o) + END_OFF[o];
    }
    let finLen = octaveEndIndices[0];
    for (let o = 0; o < N_OCT - 1; o += 1) {
      const j0 = nfin[o + 1];
      const jEnd = octaveEndIndices[o + 1];
      const srcLen = octaveEndIndices[o];
      const src = oct[o];
      const sb = obase[o];
      if (jEnd > j0) {
        ensure(o + 1, jEnd, jEnd - 8192);
        const dst = oct[o + 1];
        const db = obase[o + 1];
        for (let j = j0; j < jEnd; j += 1) {
          let acc = 0;
          const s0 = 2 * j - 127;
          const kLo = Math.max(0, -s0);
          const kHi = Math.min(256, srcLen - s0);
          for (let k = kLo; k < kHi; k += 1) {
            acc += src[s0 + k - sb] * lowpass[k];
          }
          dst[j - db] = acc;
        }
      }
      nfin[o + 1] = Math.max(j0, Math.min(jEnd, Math.floor((finLen - 129) / 2) + 1));
      finLen = nfin[o + 1];
    }
    return octaveEndIndices;
  };

  const column = (E: Int32Array, f: number, out: Float64Array): void => {
    for (let o = N_OCT - 1; o >= 0; o -= 1) {
      const s = oct[o];
      const sb = obase[o];
      const e = E[o];
      const c = Math.floor((f * 256) / 2 ** o);
      const so = o * 256;
      for (let k = 0; k < 256; k += 1) {
        let idx = c + k - 128;
        if (idx >= e) idx = 2 * (e - 1) - idx;
        wSeg[so + k] = idx >= 0 ? s[idx - sb] : 0;
      }
    }
    X.cqt();
    const skip = N_OCT * 36 - N_BINS;
    for (let i = 0; i < N_BINS; i += 1) {
      const re = raw[2 * (i + skip)] * scale[i];
      const im = raw[2 * (i + skip) + 1] * scale[i];
      const p = re * re + im * im + LOG_POWER_EPS;
      linPow[i] = p;
      out[i] = 10 * Math.log10(p);
    }
  };

  const updateProminenceForFrame = (f: number, lpRow: Float64Array, frameMaxDb: number): void => {
    const rs = ((f % RING) + RING) % RING;
    if (f < PROM_WARMUP_FRAMES || promSeen[rs] === f) return;
    promSeen[rs] = f;
    const relativeFrame = f - PROM_WARMUP_FRAMES;
    const startBin = relativeFrame < PROM_COLD_START_BINS ? 36 : 0;
    let snrTop1 = -1e9;
    let snrTop2 = -1e9;
    let snrTop3 = -1e9;
    let snrTop4 = -1e9;
    let snrTop5 = -1e9;
    let rawTop1 = -1e9;
    let rawTop2 = -1e9;
    let rawTop3 = -1e9;
    let rawTop4 = -1e9;
    let rawTop5 = -1e9;
    let snrSum = 0;
    let rawSum = 0;
    let count = 0;
    const rawCount = N_BINS - startBin;
    for (let i = startBin; i < N_BINS; i += 1) {
      const p = linPow[i];
      const lpVal = lpRow[i];
      rawSum += lpVal;
      if (lpVal > rawTop1) {
        rawTop5 = rawTop4;
        rawTop4 = rawTop3;
        rawTop3 = rawTop2;
        rawTop2 = rawTop1;
        rawTop1 = lpVal;
      } else if (lpVal > rawTop2) {
        rawTop5 = rawTop4;
        rawTop4 = rawTop3;
        rawTop3 = rawTop2;
        rawTop2 = lpVal;
      } else if (lpVal > rawTop3) {
        rawTop5 = rawTop4;
        rawTop4 = rawTop3;
        rawTop3 = lpVal;
      } else if (lpVal > rawTop4) {
        rawTop5 = rawTop4;
        rawTop4 = lpVal;
      } else if (lpVal > rawTop5) {
        rawTop5 = lpVal;
      }

      if (binInit[i] === 0) {
        binLinMean[i] = Math.max(p, BIN_LIN_EPS);
        binInit[i] = 1;
        continue;
      }
      const mean = Math.max(binLinMean[i], BIN_LIN_EPS);
      const snr = 10 * Math.log10(p / mean);
      snrSum += snr;
      count += 1;
      if (snr > snrTop1) {
        snrTop5 = snrTop4;
        snrTop4 = snrTop3;
        snrTop3 = snrTop2;
        snrTop2 = snrTop1;
        snrTop1 = snr;
      } else if (snr > snrTop2) {
        snrTop5 = snrTop4;
        snrTop4 = snrTop3;
        snrTop3 = snrTop2;
        snrTop2 = snr;
      } else if (snr > snrTop3) {
        snrTop5 = snrTop4;
        snrTop4 = snrTop3;
        snrTop3 = snr;
      } else if (snr > snrTop4) {
        snrTop5 = snrTop4;
        snrTop4 = snr;
      } else if (snr > snrTop5) {
        snrTop5 = snr;
      }
    }
    const snrProm = count >= 5
      ? ((snrTop1 + snrTop2 + snrTop3 + snrTop4 + snrTop5) * 0.2) - (snrSum / count + 0.915)
      : 0;
    const rawProm = rawCount >= 5
      ? ((rawTop1 + rawTop2 + rawTop3 + rawTop4 + rawTop5) * 0.2) - (rawSum / rawCount)
      : 0;
    const lineInputBypass = frameMaxDb > LINE_INPUT_SPECTRUM_MAX_DB && rawProm > LINE_INPUT_RAW_PROM_DB
      ? rawProm
      : 0;
    const prom = Math.max(snrProm, lineInputBypass);
    lpProm[rs] = prom;
    const adaptRate = prom < 13.8 ? 0.06 : 0.001;
    for (let i = startBin; i < N_BINS; i += 1) {
      if (binInit[i] === 0) continue;
      const mean = Math.max(binLinMean[i], BIN_LIN_EPS);
      const rate = linPow[i] < mean ? 0.08 : adaptRate;
      binLinMean[i] += rate * (linPow[i] - mean);
    }
  };

  const slotP = (t: number): number => {
    const s = ((t % RP) + RP) % RP;
    if (pKey[s] !== t) {
      pKey[s] = t;
      P.fill(0, s * 2112, (s + 1) * 2112);
    }
    return s * 2112;
  };
  const slotQ = (t: number): number => {
    const s = ((t % RP) + RP) % RP;
    if (qKey[s] !== t) {
      qKey[s] = t;
      Q.fill(0, s * 2112, (s + 1) * 2112);
    }
    return s * 2112;
  };

  const addRow = (f: number, lpRow: Float64Array, outputRow: boolean): void => {
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < N_BINS; i += 1) {
      const v = lpRow[i];
      if (v < mn) mn = v;
      if (v > mx) {
        mx = v;
        if (outputRow) peakBin = i;
      }
    }
    const rs = ((f % RING) + RING) % RING;
    if (outputRow) trackSpectrum(f, lpRow, mx);
    lpMin[rs] = mn;
    lpMax[rs] = mx;
    updateProminenceForFrame(f, lpRow, mx);

    for (let c = 0; c < 8; c += 1) {
      const shift = SHIFTS[c];
      for (let j = 0; j < 264; j += 1) {
        const k = j + shift;
        u[c * 264 + j] = k >= 0 && k < N_BINS ? lpRow[k] : 0;
      }
    }
    for (let p = 0; p < 4; p += 1) {
      fr.fill(0);
      fi.fill(0);
      for (let j = 0; j < 264; j += 1) {
        fr[j] = u[2 * p * 264 + j];
        fi[j] = u[(2 * p + 1) * 264 + j];
      }
      fft(fr, fi, -1);
      for (let k = 0; k < NB; k += 1) {
        const nk = (NFFT - k) & (NFFT - 1);
        const zr = fr[k];
        const zi = fi[k];
        const cr = fr[nk];
        const ci = -fi[nk];
        const dr = zr - cr;
        const di = zi - ci;
        Ure[2 * p * NBP + k] = 0.5 * (zr + cr);
        Uim[2 * p * NBP + k] = 0.5 * (zi + ci);
        Ure[(2 * p + 1) * NBP + k] = 0.5 * di;
        Uim[(2 * p + 1) * NBP + k] = -0.5 * dr;
      }
    }
    X.gmul();
    for (let kt = 0; kt < 3; kt += 1) {
      for (let op = 0; op < 4; op += 1) {
        const a0 = (kt * 8 + 2 * op) * NBP;
        const b0 = a0 + NBP;
        for (let k = 0; k < NFFT; k += 1) {
          let Ar: number;
          let Ai: number;
          let Br: number;
          let Bi: number;
          if (k < NB) {
            Ar = Are[a0 + k];
            Ai = Aim[a0 + k];
            Br = Are[b0 + k];
            Bi = Aim[b0 + k];
          } else {
            const m = NFFT - k;
            Ar = Are[a0 + m];
            Ai = -Aim[a0 + m];
            Br = Are[b0 + m];
            Bi = -Aim[b0 + m];
          }
          fr[k] = Ar - Bi;
          fi[k] = Ai + Br;
        }
        fft(fr, fi, 1);
        const base0 = (kt * 8 + 2 * op) * 264;
        const base1 = base0 + 264;
        for (let j = 0; j < 264; j += 1) {
          newTaps[base0 + j] = fr[j] / NFFT;
          newTaps[base1 + j] = fi[j] / NFFT;
        }
      }
    }
    const ts = ((f % RT) + RT) % RT;
    const hasOld = tKey[ts] === f;
    const ob = ts * 6336;
    for (let kt = 0; kt < 3; kt += 1) {
      const t = f - kt + 1;
      const pb = slotP(t);
      const nb = kt * 2112;
      if (!hasOld) {
        const qb = slotQ(t);
        for (let i = 0; i < 2112; i += 1) {
          P[pb + i] += newTaps[nb + i];
          Q[qb + i] += Qk[nb + i];
        }
      } else {
        for (let i = 0; i < 2112; i += 1) {
          P[pb + i] += newTaps[nb + i] - taps[ob + nb + i];
        }
      }
    }
    tKey[ts] = f;
    taps.set(newTaps, ob);
  };

  const call = (F: number, riseDb: number): { frame: number; probs: Float32Array } => {
    const Fp = F - D;
    const E = octaves(F);
    const lo = Fp - 171;
    const start = last === null ? lo : Math.max(lo, Math.min(last + 1, Fp - R + 1));
    if (Fp >= start) {
      for (let f = start; f <= Fp; f += 1) {
        column(E, f, lp);
        addRow(f, lp, f === Fp - L);
      }
      last = Fp;
    }
    for (let s = 0; s < RT; s += 1) {
      if (tKey[s] <= Fp - R) tKey[s] = -1e9;
    }

    let mn = Infinity;
    let localMx = -Infinity;
    let recentProm = 0;
    for (let f = lo; f <= Fp; f += 1) {
      const ringSlot = ((f % RING) + RING) % RING;
      if (lpMin[ringSlot] < mn) mn = lpMin[ringSlot];
    }
    const windowLo = Math.max(lo, Fp - MAX_WINDOW_FRAMES);
    for (let f = windowLo; f <= Fp; f += 1) {
      const ringSlot = ((f % RING) + RING) % RING;
      if (lpMax[ringSlot] > localMx) localMx = lpMax[ringSlot];
    }
    const promLo = Math.max(lo, Fp - 4);
    for (let f = promLo; f <= Fp; f += 1) {
      const ringSlot = ((f % RING) + RING) % RING;
      if (lpProm[ringSlot] > recentProm) recentProm = lpProm[ringSlot];
    }
    envMax = Math.max(localMx, envMax - DECAY_DB_PER_FRAME);

    // A short, narrow attack may end before the normal prominence gate
    // opens fully. Only restore the model input for a coincident power rise.
    const boost = riseDb >= 4 && fundamentalRise >= 12 && dominantMidi <= 108 ? 2 : 0;
    outputProminence = recentProm + boost;
    const tGate = clamp01((outputProminence - gateLowPromDb) / (gateHighPromDb - gateLowPromDb));
    const g = smoothstep01(tGate);
    const aRaw = envMax > mn ? bnMul / (envMax - mn) : 0;
    const a = g * aRaw;
    const b = bnAdd - mn * a;

    const tLo = F - L - HOPF + 1;
    const rLo = tLo - 8;
    for (let r = 0; r < 11; r += 1) {
      const pb = slotP(rLo + r);
      const qb = slotQ(rLo + r);
      if (pb !== qb) {
        throw new Error('P/Q slot mismatch');
      }
      slots[r] = pb;
    }
    X.head(a, b);
    return { frame: tLo, probs: Float32Array.from(wProbs) };
  };

  const feed22 = (y: Float32Array, emitOverride?: number): EnhancedPitchPleaseFrame[] => {
    pushScratch.length = 0;
    ensure(0, WIN + nY + y.length, WIN + nY - 8192);
    const z = oct[0];
    const zb = obase[0];
    for (let i = 0; i < y.length; i += 1) {
      z[WIN + nY + i - zb] = y[i];
    }
    nY += y.length;
    while (nextE <= nY) {
      const e = nextE;
      nextE += HOP * HOPF;
      const F = Math.floor(e / HOP) + 171;
      // Compare three hops around the model output with the preceding trough.
      // Use only PCM already available to the two-hop lookahead.
      let power = 0;
      let peakPower = 0;
      for (let j = WIN + e - HOP - zb; j < WIN + e - zb; j += 1) {
        const samplePower = z[j] * z[j];
        power += samplePower;
        peakPower = Math.max(peakPower, samplePower);
      }
      // A peak above 36 times mean power blocks repeats for the three-hop attack window.
      impulseMask = ((impulseMask << 1) | (peakPower * HOP > power * 36 ? 1 : 0)) & 7;
      const h = e / HOP;
      hopDb[h & 7] = 10 * Math.log10(Math.max(1e-12, power / HOP));
      const peakDb = Math.max(hopDb[h & 7], hopDb[(h - 1) & 7], hopDb[(h - 2) & 7]);
      const floorDb = Math.min(hopDb[(h - 3) & 7], hopDb[(h - 4) & 7],
        hopDb[(h - 5) & 7], hopDb[(h - 6) & 7]);
      const riseDb = h >= 7 ? peakDb - floorDb : 0;
      const { frame, probs } = call(F, riseDb);
      const t = (frame * HOP - WIN) / SR;
      if (t < 0) continue;
      const emit = emitOverride ?? (
        Math.ceil((((e - 1) / SR + RESAMPLER_DELAY) * SR_IN) / QUANTUM - 1e-9) * QUANTUM
      ) / SR_IN;
      // CQT has three bins per semitone starting at A0. This is supporting
      // evidence only: a spectral peak by itself must never produce a key.
      // A strong isolated strike can drift by two CQT bins. Only resolve
      // that ambiguity when the model clearly favors one of the two keys.
      const nearby = Math.min(probs.length - 2, Math.floor(peakBin / 3));
      const neighbor = probs[nearby] > probs[nearby + 1] ? nearby : nearby + 1;
      const isolated = (fundamentalRise > 0 || peakBin <= 1) && riseDb >= 10 && outputProminence >= 20 && probs[neighbor] >= 0.85
        && Math.abs(probs[nearby] - probs[nearby + 1]) > 0.5
        && Math.abs(peakBin - 3 * neighbor) <= 2;
      // In a legato line the new key can replace the old one with little
      // change in total RMS. Require a clearly rising, confident new peak.
      const legato = riseDb >= 2 && fundamentalRise >= 12 && dominantMidi <= 108
        && probs[dominantMidi - 21] >= 0.9;
      const rising = outputProminence >= 16 && (legato || (riseDb >= 3 && fundamentalRise >= 5));
      let attackMidi = rising ? dominantMidi : -1;
      if (isolated) attackMidi = 21 + neighbor;
      // A distant bass note may have a stronger 2nd or 3rd harmonic.
      // Only verify its octave when the model unambiguously resolves it.
      const octave = dominantMidi - 12;
      if (rising && lowerOctaveRising && probs[octave - 21] >= 0.75
        && probs[octave - 21] >= probs[dominantMidi - 21] + 0.25) {
        attackMidi = octave;
      } else if (!isolated && rising && dominantMidi <= 108 && probs[dominantMidi - 21] < 0.4) {
        const twelfth = dominantMidi - 19;
        if (octave >= 21 && probs[octave - 21] >= 0.9) attackMidi = octave;
        else if (twelfth >= 21 && probs[twelfth - 21] >= 0.9) attackMidi = twelfth;
      }
      // The second partial often survives when the microphone rolls off higher ones.
      const renewedOctave = octaveRise >= 5 && riseDb >= 5 && fundamentalRise >= -1;
      const repeatMidi = outputProminence >= 20 && riseDb >= 3.5 && (partialRise >= 3.5 || renewedOctave)
        ? dominantMidi : -1;
      // Require a local energy jump AND a distinct spectral attack. This is
      // stricter than the ordinary attack used to confirm model candidates.
      let clearAttackMidi = -1;
      const clearLegato = legato && riseDb >= 3 && attackMidi === dominantMidi && impulseMask === 0;
      if ((riseDb >= 6 || clearLegato) && outputProminence >= 22) {
        if (fundamentalRise >= 6 && (attackMidi === dominantMidi
          || (attackMidi === octave && lowerOctaveRising))) clearAttackMidi = attackMidi;
        else if (fundamentalRise < 6 && repeatMidi === dominantMidi) clearAttackMidi = repeatMidi;
      }

      // Compute polyphonic CQT evidence from the existing 4-hop spectrum ring buffer
      // without extra FFTs or heap allocations.
      let chordAttack = false;
      let wideChord = false;
      let wideChordRaw = false;
      let chordPair = false;
      let peakMaskLo = 0;
      let peakMaskHi = 0;
      let brightMaskLo = 0;
      let brightMaskHi = 0;
      let riseMaskLo = 0;
      let riseMaskHi = 0;
      if (outputFrameCount >= 3 && outputProminence >= 18 && peakDb >= -72) {
        const curBase = (frame & 3) * N_BINS;
        const prevBase = ((frame - 1) & 3) * N_BINS;
        const oldBase = ((frame - 3) & 3) * N_BINS;
        const peakLevel = spectra[curBase + peakBin];
        const probAt = (midi: number): number => (
          midi >= 21 && midi <= 108 ? probs[midi - 21] : 0
        );
        let anchor = -1;
        let anchorProb = 0;
        let prevMidi = -1;
        let prevMidiProb = 0;
        let stableCount = 0;
        let confidentCount = 0;
        let bestPairProb = 0;
        let rootMidi = -1;
        let prevRootMidi = -1;
        let hasIndependentInterval = false;
        let harmonicStacks = 0;
        let risingStacks = 0;
        let independentCount = 0;
        let hasStrongRise = false;
        const canMeasureAttack = riseDb >= 6 && outputProminence >= 28 && peakDb >= -60;
        for (let m = 32; m < 96; m += 1) {
          const p = probs[m - 21];
          const p12 = probAt(m - 12);
          const p19 = probAt(m - 19);
          if (p < 0.31 && p12 < 0.31 && p19 < 0.31) continue;
          const k = 3 * (m - 21);
          const energy = bandPeak(spectra, curBase + k);
          if (energy < peakLevel - 19 || !isLocalSpectralPeak(curBase, k)) continue;
          const p24 = probAt(m - 24);
          const p28 = probAt(m - 28);
          if (
            canMeasureAttack
            && p >= 0.36
            && prevProbs[m - 21] >= 0.2
            && m <= 85
            && !(p12 >= 0.5 || p19 >= 0.5 || p24 >= 0.48 || p28 >= 0.4)
          ) {
            independentCount += 1;
            if (rootMidi < 0) {
              rootMidi = m;
            } else {
              const dRoot = m - rootMidi;
              const dPrevRoot = prevRootMidi >= 0 ? m - prevRootMidi : -1;
              if (
                (dRoot >= 2 && dRoot < 19 && dRoot !== 12)
                || (dPrevRoot >= 2 && dPrevRoot < 19 && dPrevRoot !== 12)
              ) {
                hasIndependentInterval = true;
              }
            }
            prevRootMidi = m;
            const rise = energy - bandPeak(spectra, oldBase + k);
            if (rise >= 3 && p >= 0.7) hasStrongRise = true;
            if (
              bandPeak(spectra, curBase + k + 36) >= peakLevel - 20
              && isLocalSpectralPeak(curBase, k + 36)
              && bandPeak(spectra, curBase + k + 57) >= peakLevel - 22
              && isLocalSpectralPeak(curBase, k + 57)
              && (
                (bandPeak(spectra, curBase + k + 72) >= peakLevel - 22
                  && isLocalSpectralPeak(curBase, k + 72))
                || (bandPeak(spectra, curBase + k + 84) >= peakLevel - 24
                  && isLocalSpectralPeak(curBase, k + 84))
              )
            ) {
              harmonicStacks += 1;
              if (p >= 0.4 && rise >= 4) risingStacks += 1;
            }
          }
          if (energy < peakLevel - 17) continue;
          const stable = isLocalSpectralPeak(prevBase, k)
            && bandPeak(spectra, prevBase + k) >= peakLevel - 21;
          if (stable && p >= 0.5) stableCount += 1;
          if (stable && p >= 0.7) confidentCount += 1;
          const bit = 1 << (m & 31);
          const spectralRise = energy - bandPeak(spectra, oldBase + k);
          if (spectralRise >= 5) {
            if (m < 64) riseMaskLo |= bit;
            else riseMaskHi |= bit;
          }
          if (energy >= peakLevel - 10) {
            if (m < 64) brightMaskLo |= bit;
            else brightMaskHi |= bit;
          }
          if (m < 64) peakMaskLo |= bit;
          else peakMaskHi |= bit;
          if (
            m > 85
            || p < 0.49
            || prevProbs[m - 21] < 0.28
            || spectralRise < 4
            || riseDb < 6
            || outputProminence < 28
          ) {
            continue;
          }
          if (p12 >= 0.65 || p19 >= 0.6 || p24 >= 0.6 || p28 >= 0.6) continue;
          if (anchor < 0) {
            anchor = m;
            anchorProb = p;
            prevMidi = m;
            prevMidiProb = p;
            continue;
          }
          const d1 = m - anchor;
          const d2 = m - prevMidi;
          if (d1 >= 2 && d1 < 19 && d1 !== 12 && Math.max(p, anchorProb) >= 0.77) {
            chordPair = true;
            bestPairProb = Math.max(bestPairProb, Math.min(p, anchorProb));
          } else if (d2 >= 2 && d2 < 19 && d2 !== 12 && Math.max(p, prevMidiProb) >= 0.77) {
            chordPair = true;
            bestPairProb = Math.max(bestPairProb, Math.min(p, prevMidiProb));
          }
          prevMidi = m;
          prevMidiProb = p;
        }
        chordAttack = chordPair
          && stableCount >= 2
          && (harmonicStacks >= 1 || outputProminence >= 31)
          && (peakDb >= -60 || stableCount >= 3)
          && (
            prevChordPair1
            || prevChordPair2
            || (stableCount >= 3 && attackMidi > 0 && bestPairProb >= 0.6 && riseDb >= 8)
            || (bestPairProb >= 0.83 && stableCount >= 2 && riseDb >= 10)
          );
        wideChordRaw = confidentCount >= 3 && outputProminence >= 28;
        wideChord = wideChordRaw && prevWideChord;
        if (
          canMeasureAttack
          && hasIndependentInterval
          && stableCount >= 2
          && (
            (independentCount >= 3 && hasStrongRise && harmonicStacks >= 2 && riseDb >= 6)
            || (riseDb >= 8 && attackMidi > 0 && risingStacks >= 2)
          )
        ) {
          chordAttack = true;
        }
      }
      prevChordPair2 = prevChordPair1;
      prevChordPair1 = chordPair;
      prevWideChord = wideChordRaw;
      prevProbs.set(probs);
      outputFrameCount += 1;

      pushScratch.push({
        t,
        emit,
        probs,
        peakDb,
        riseDb,
        attackMidi,
        repeatMidi,
        dominantMidi,
        clearAttackMidi,
        repeatBlocked: impulseMask !== 0,
        chordAttack,
        wideChord,
        peakMaskLo,
        peakMaskHi,
        brightMaskLo,
        brightMaskHi,
        riseMaskLo,
        riseMaskHi,
      });
    }
    return pushScratch;
  };

  const ensureScratch = (length: number): Float32Array => {
    if (scratch48k.length < length) {
      scratch48k = new Float32Array(Math.max(length, scratch48k.length * 2));
    }
    return scratch48k;
  };

  const preprocessChunk = (x: Float32Array): Float32Array => {
    if (cochlearStrength <= 0) return x;
    const scratch = ensureScratch(x.length);
    scratch.set(x);
    cochlear.processInPlace(scratch.subarray(0, x.length), cochlearStrength);
    return scratch.subarray(0, x.length);
  };

  return {
    setSensitivity,
    push(x) {
      const processed = preprocessChunk(x);
      if (!resampler) {
        return feed22(processed);
      }
      nIn48 += x.length;
      return feed22(resampler.push(processed), nIn48 / SR_IN);
    },
  };
};

const frameProbsAsFloat32 = (probs: Float32Array | readonly number[]): Float32Array => (
  probs instanceof Float32Array ? probs : Float32Array.from(probs)
);

export const wrapPitchDetectorWithCochlear = (
  inner: CochlearWrappablePitchDetector,
  inputRate: number,
  initialSensitivity: number,
): EnhancedPitchPleaseDetector => {
  const cochlear = new AdaptiveCochlearPreprocessor(inputRate);
  let cochlearStrength = cochlearStrengthForPitchSensitivity(initialSensitivity);
  let scratch: Float32Array = new Float32Array(0);
  const pushScratch: EnhancedPitchPleaseFrame[] = [];

  const mapCochlearPushFrames = (frames: CochlearWrappablePitchFrame[]): EnhancedPitchPleaseFrame[] => {
    pushScratch.length = 0;
    for (const frame of frames) {
      const t = typeof frame.t === 'number' && Number.isFinite(frame.t) ? frame.t : 0;
      pushScratch.push({ t, emit: frame.emit, probs: frameProbsAsFloat32(frame.probs) });
    }
    return pushScratch;
  };

  const ensureScratch = (length: number): Float32Array => {
    if (scratch.length < length) {
      scratch = new Float32Array(Math.max(length, scratch.length * 2 || 480));
    }
    return scratch;
  };

  return {
    push(samples) {
      if (cochlearStrength <= 0) {
        return mapCochlearPushFrames(inner.push(samples));
      }
      const buf = ensureScratch(samples.length);
      buf.set(samples);
      cochlear.processInPlace(buf.subarray(0, samples.length), cochlearStrength);
      return mapCochlearPushFrames(inner.push(buf.subarray(0, samples.length)));
    },
    setSensitivity(level) {
      const normalized = normalizePitchSensitivity(level);
      cochlearStrength = cochlearStrengthForPitchSensitivity(normalized);
      inner.setSensitivity?.(normalized);
    },
  };
};