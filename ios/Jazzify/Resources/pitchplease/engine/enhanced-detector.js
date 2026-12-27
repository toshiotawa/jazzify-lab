// src/utils/pitchInput/adaptiveCochlearPreprocessor.ts
var INPUT_RATE = 48e3;
var SUB_LPF_CUTOFF_HZ = 165;
var SUB_BAND_Q = 0.70710678;
var SUB_BAND_GAIN = 3.5;
var onePoleLowpassAlpha = (cutoffHz, sampleRate) => 1 - Math.exp(-2 * Math.PI * cutoffHz / sampleRate);
var onePoleHighpassCoeff = (cutoffHz, sampleRate) => Math.exp(-2 * Math.PI * cutoffHz / sampleRate);
var butterworthBiquadLpfCoeffs = (cutoffHz, sampleRate, q) => {
  const w0 = 2 * Math.PI * cutoffHz / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: -2 * cos / a0,
    a2: (1 - alpha) / a0
  };
};
var sanitizeSample = (value) => Number.isFinite(value) ? value : 0;
var clampSample = (value) => {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
};
var AdaptiveCochlearPreprocessor = class {
  subB0;
  subB1;
  subB2;
  subA1;
  subA2;
  aLpRef;
  aHpHigh;
  aLpHigh;
  aHpDc;
  aEnvFast;
  aFloorDown;
  aFloorUp;
  low1 = 0;
  low2 = 0;
  hp1InPrev = 0;
  hp1Out = 0;
  hp2InPrev = 0;
  hp2Out = 0;
  highBand = 0;
  rectPrev = 0;
  dcRemoved = 0;
  subBqZ1 = 0;
  subBqZ2 = 0;
  eLowFast = 1e-12;
  eLowFloor = 1e-12;
  eHighFast = 1e-12;
  eHighFloor = 1e-12;
  initialized = false;
  constructor(sampleRate = INPUT_RATE) {
    const sub = butterworthBiquadLpfCoeffs(SUB_LPF_CUTOFF_HZ, sampleRate, SUB_BAND_Q);
    this.subB0 = sub.b0;
    this.subB1 = sub.b1;
    this.subB2 = sub.b2;
    this.subA1 = sub.a1;
    this.subA2 = sub.a2;
    this.aLpRef = onePoleLowpassAlpha(780, sampleRate);
    this.aHpHigh = onePoleHighpassCoeff(1050, sampleRate);
    this.aLpHigh = onePoleLowpassAlpha(4200, sampleRate);
    this.aHpDc = onePoleHighpassCoeff(30, sampleRate);
    this.aEnvFast = onePoleLowpassAlpha(35, sampleRate);
    this.aFloorDown = onePoleLowpassAlpha(12, sampleRate);
    this.aFloorUp = onePoleLowpassAlpha(0.8, sampleRate);
  }
  processInPlace(samples, strength) {
    const envBlend = Math.max(0, Math.min(1, strength));
    if (envBlend <= 0) return;
    for (let i = 0; i < samples.length; i += 1) {
      const x = sanitizeSample(samples[i]);
      this.low1 += this.aLpRef * (x - this.low1);
      this.low2 += this.aLpRef * (this.low1 - this.low2);
      this.hp1Out = this.aHpHigh * (this.hp1Out + x - this.hp1InPrev);
      this.hp1InPrev = x;
      this.hp2Out = this.aHpHigh * (this.hp2Out + this.hp1Out - this.hp2InPrev);
      this.hp2InPrev = this.hp1Out;
      this.highBand += this.aLpHigh * (this.hp2Out - this.highBand);
      const powerLow = this.low2 * this.low2;
      const powerHigh = this.highBand * this.highBand;
      if (!this.initialized) {
        this.eLowFast = powerLow;
        this.eLowFloor = powerLow;
        this.eHighFast = powerHigh;
        this.eHighFloor = powerHigh;
        this.initialized = true;
      }
      this.eLowFast += this.aEnvFast * (powerLow - this.eLowFast);
      this.eHighFast += this.aEnvFast * (powerHigh - this.eHighFast);
      if (this.eLowFast < this.eLowFloor) {
        this.eLowFloor += this.aFloorDown * (this.eLowFast - this.eLowFloor);
      } else {
        this.eLowFloor += this.aFloorUp * (this.eLowFast - this.eLowFloor);
      }
      if (this.eHighFast < this.eHighFloor) {
        this.eHighFloor += this.aFloorDown * (this.eHighFast - this.eHighFloor);
      } else {
        this.eHighFloor += this.aFloorUp * (this.eHighFast - this.eHighFloor);
      }
      const activeLow = Math.max(0, this.eLowFast - 1.8 * this.eLowFloor);
      const activeHigh = Math.max(0, this.eHighFast - 1.8 * this.eHighFloor);
      const ratio = activeHigh / (activeLow + 1e-14);
      const tiltGate = activeHigh <= 2.5 * this.eHighFloor ? 0 : Math.min(1, Math.max(0, (ratio - 1.5) / 4));
      const rect = this.highBand > 0 ? this.highBand : 0;
      this.dcRemoved = this.aHpDc * (this.dcRemoved + rect - this.rectPrev);
      this.rectPrev = rect;
      const subIn = this.dcRemoved;
      const subOut = this.subB0 * subIn + this.subBqZ1;
      this.subBqZ1 = this.subB1 * subIn - this.subA1 * subOut + this.subBqZ2;
      this.subBqZ2 = this.subB2 * subIn - this.subA2 * subOut;
      const out = x + envBlend * tiltGate * SUB_BAND_GAIN * subOut;
      samples[i] = clampSample(out);
    }
  }
};

// src/utils/pitchInput/enhancedPitchPleaseDetector.ts
var SR = 22050;
var HOP = 256;
var WIN = 43844;
var N_OCT = 9;
var N_BINS = 309;
var NFFT = 512;
var NB = 257;
var NBP = 258;
var SHIFTS = [-36, 0, 36, 57, 72, 84, 93, 101];
var END_OFF = [68, 34, 17, 8, 4, 2, 1, 0, 0];
var SR_IN = 48e3;
var QUANTUM = 128;
var RESAMPLER_DELAY = 48 / SR_IN;
var RING = 256;
var L = 2;
var HOPF = 1;
var D = 0;
var R = 8;
var LOG_POWER_EPS = 1e-12;
var BIN_LIN_EPS = 1e-12;
var LINE_INPUT_RAW_PROM_DB = 28;
var LINE_INPUT_SPECTRUM_MAX_DB = -95;
var MAX_WINDOW_FRAMES = 26;
var DECAY_DB_PER_FRAME = 0.75;
var PROM_WARMUP_FRAMES = 171;
var PROM_COLD_START_BINS = 45;
var normalizePitchSensitivity = (level) => {
  if (!Number.isFinite(level)) return 3;
  return Math.max(1, Math.min(5, Math.round(level)));
};
var isWasmMemory = (value) => value instanceof WebAssembly.Memory;
var isWasmFn = (value) => typeof value === "function";
var instantiateWasm = (wasmModule) => {
  const exp = new WebAssembly.Instance(wasmModule, {}).exports;
  const memory = exp.memory;
  const init = exp.init;
  const head = exp.head;
  const cqt = exp.cqt;
  const gmul = exp.gmul;
  if (!isWasmMemory(memory) || !isWasmFn(init) || !isWasmFn(head) || !isWasmFn(cqt) || !isWasmFn(gmul)) {
    throw new Error("incport WASM \u30A8\u30AF\u30B9\u30DD\u30FC\u30C8\u304C\u4E0D\u6B63\u3067\u3059");
  }
  const ptr = (name) => {
    const fn = exp[name];
    if (!isWasmFn(fn)) {
      throw new Error(`incport WASM \u30A8\u30AF\u30B9\u30DD\u30FC\u30C8\u304C\u4E0D\u6B63\u3067\u3059: ${name}`);
    }
    return () => {
      const result = fn();
      if (typeof result !== "number") {
        throw new Error(`incport WASM \u30DD\u30A4\u30F3\u30BF\u304C\u4E0D\u6B63\u3067\u3059: ${name}`);
      }
      return result;
    };
  };
  return {
    memory,
    init: (hasS2, crB, c3B) => {
      init(hasS2, crB, c3B);
    },
    ka_ptr: ptr("ka_ptr"),
    kb_ptr: ptr("kb_ptr"),
    seg_ptr: ptr("seg_ptr"),
    raw_ptr: ptr("raw_ptr"),
    gre_ptr: ptr("gre_ptr"),
    gim_ptr: ptr("gim_ptr"),
    c1b_ptr: ptr("c1b_ptr"),
    crw_ptr: ptr("crw_ptr"),
    c2w_ptr: ptr("c2w_ptr"),
    c2b_ptr: ptr("c2b_ptr"),
    c3w_ptr: ptr("c3w_ptr"),
    s2w_ptr: ptr("s2w_ptr"),
    s2b_ptr: ptr("s2b_ptr"),
    p_ptr: ptr("p_ptr"),
    q_ptr: ptr("q_ptr"),
    ure_ptr: ptr("ure_ptr"),
    uim_ptr: ptr("uim_ptr"),
    are_ptr: ptr("are_ptr"),
    aim_ptr: ptr("aim_ptr"),
    slots_ptr: ptr("slots_ptr"),
    probs_ptr: ptr("probs_ptr"),
    cqt: () => {
      cqt();
    },
    gmul: () => {
      gmul();
    },
    head: (a, b) => {
      head(a, b);
    }
  };
};
var clamp01 = (value) => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
};
var smoothstep01 = (t) => {
  const clamped = clamp01(t);
  return clamped * clamped * (3 - 2 * clamped);
};
var cochlearStrengthForPitchSensitivity = (level) => sensitivityKernelParams(level).cochlearStrength;
var sensitivityKernelParams = (level) => {
  const lv = normalizePitchSensitivity(level);
  const legacy = lv <= 3 ? 5 + (lv - 3) * 2 : 5 + (lv - 3) * 1.5;
  const gateLowPromDb = 14.4 - (legacy - 5) * (legacy > 5 ? 0.14 : 0.45);
  const gateHighPromDb = gateLowPromDb + (legacy > 5 ? 2.2 : 2.8);
  const cochlearStrength = legacy > 5 ? 0.75 + (legacy - 5) * 0.05 : 0.75;
  return { gateLowPromDb, gateHighPromDb, cochlearStrength };
};
var makeFFT = (n) => {
  const levels = Math.log2(n) | 0;
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) {
    let r = 0;
    for (let b = 0; b < levels; b += 1) {
      r |= (i >> b & 1) << levels - 1 - b;
    }
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i += 1) {
    cos[i] = Math.cos(2 * Math.PI * i / n);
    sin[i] = Math.sin(2 * Math.PI * i / n);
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
var createEnhancedPitchPleaseDetector = (weights, opts) => {
  const pushScratch = [];
  const wasmModule = opts.wasmModule instanceof WebAssembly.Module ? opts.wasmModule : new WebAssembly.Module(opts.wasmModule);
  const X = instantiateWasm(wasmModule);
  const mem = X.memory.buffer;
  const v64 = (ptr, len) => new Float64Array(mem, ptr, len);
  const v32 = (ptr, len) => new Float32Array(mem, ptr, len);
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
  const oct = [];
  const obase = new Float64Array(N_OCT);
  const octaveEndIndices = new Int32Array(N_OCT);
  for (let o = 0; o < N_OCT; o += 1) {
    const cap = o === 0 ? 1 << 17 : Math.max(4096, 1 << 17 >> o);
    oct.push(new Float64Array(cap));
  }
  const nfin = new Float64Array(N_OCT);
  let nY = 0;
  let nextE = HOP;
  let nIn48 = 0;
  let last = null;
  const hopDb = new Float64Array(8);
  let impulseMask = 0;
  let peakBin = 0;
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
  const bandPeak = (row, bin) => Math.max(row[bin - 1], row[bin], row[bin + 1]);
  const isLocalSpectralPeak = (base, bin) => bandPeak(spectra, base + bin) > Math.max(spectra[base + bin - 3], spectra[base + bin + 3]);
  const trackSpectrum = (f, row, maxDb) => {
    const start = (f & 3) * N_BINS;
    const bin = Math.round(peakBin / 3) * 3;
    dominantMidi = 21 + bin / 3;
    fundamentalRise = 0;
    partialRise = 0;
    octaveRise = 0;
    lowerOctaveRising = false;
    if (bin > 0 && dominantMidi <= 108) {
      fundamentalRise = maxDb - bandPeak(spectra, start + bin);
      const lower = bin + SHIFTS[0];
      if (lower > 0) {
        const energy = bandPeak(row, lower);
        lowerOctaveRising = energy >= maxDb - 12 && energy - bandPeak(spectra, start + lower) >= 8;
      }
      const upper = bin + SHIFTS[2];
      const second = bandPeak(row, upper);
      if (second >= maxDb - 22) octaveRise = second - bandPeak(spectra, start + upper);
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
  const setSensitivity = (level) => {
    const params = sensitivityKernelParams(normalizePitchSensitivity(level));
    gateLowPromDb = params.gateLowPromDb;
    gateHighPromDb = params.gateHighPromDb;
    cochlearStrength = params.cochlearStrength;
  };
  setSensitivity(normalizePitchSensitivity(opts.initialSensitivity ?? 3));
  const ensure = (o, endIdx, keepFrom) => {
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
  const octaves = (F) => {
    for (let o = 0; o < N_OCT; o += 1) {
      octaveEndIndices[o] = Math.floor(F * 256 / 2 ** o) + END_OFF[o];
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
  const column = (E, f, out) => {
    for (let o = N_OCT - 1; o >= 0; o -= 1) {
      const s = oct[o];
      const sb = obase[o];
      const e = E[o];
      const c = Math.floor(f * 256 / 2 ** o);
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
  const updateProminenceForFrame = (f, lpRow, frameMaxDb) => {
    const rs = (f % RING + RING) % RING;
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
    const snrProm = count >= 5 ? (snrTop1 + snrTop2 + snrTop3 + snrTop4 + snrTop5) * 0.2 - (snrSum / count + 0.915) : 0;
    const rawProm = rawCount >= 5 ? (rawTop1 + rawTop2 + rawTop3 + rawTop4 + rawTop5) * 0.2 - rawSum / rawCount : 0;
    const lineInputBypass = frameMaxDb > LINE_INPUT_SPECTRUM_MAX_DB && rawProm > LINE_INPUT_RAW_PROM_DB ? rawProm : 0;
    const prom = Math.max(snrProm, lineInputBypass);
    lpProm[rs] = prom;
    const adaptRate = prom < 13.8 ? 0.06 : 1e-3;
    for (let i = startBin; i < N_BINS; i += 1) {
      if (binInit[i] === 0) continue;
      const mean = Math.max(binLinMean[i], BIN_LIN_EPS);
      const rate = linPow[i] < mean ? 0.08 : adaptRate;
      binLinMean[i] += rate * (linPow[i] - mean);
    }
  };
  const slotP = (t) => {
    const s = (t % RP + RP) % RP;
    if (pKey[s] !== t) {
      pKey[s] = t;
      P.fill(0, s * 2112, (s + 1) * 2112);
    }
    return s * 2112;
  };
  const slotQ = (t) => {
    const s = (t % RP + RP) % RP;
    if (qKey[s] !== t) {
      qKey[s] = t;
      Q.fill(0, s * 2112, (s + 1) * 2112);
    }
    return s * 2112;
  };
  const addRow = (f, lpRow, outputRow) => {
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
    const rs = (f % RING + RING) % RING;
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
        const nk = NFFT - k & NFFT - 1;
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
          let Ar;
          let Ai;
          let Br;
          let Bi;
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
    const ts = (f % RT + RT) % RT;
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
  const call = (F, riseDb) => {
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
      const ringSlot = (f % RING + RING) % RING;
      if (lpMin[ringSlot] < mn) mn = lpMin[ringSlot];
    }
    const windowLo = Math.max(lo, Fp - MAX_WINDOW_FRAMES);
    for (let f = windowLo; f <= Fp; f += 1) {
      const ringSlot = (f % RING + RING) % RING;
      if (lpMax[ringSlot] > localMx) localMx = lpMax[ringSlot];
    }
    const promLo = Math.max(lo, Fp - 4);
    for (let f = promLo; f <= Fp; f += 1) {
      const ringSlot = (f % RING + RING) % RING;
      if (lpProm[ringSlot] > recentProm) recentProm = lpProm[ringSlot];
    }
    envMax = Math.max(localMx, envMax - DECAY_DB_PER_FRAME);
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
        throw new Error("P/Q slot mismatch");
      }
      slots[r] = pb;
    }
    X.head(a, b);
    return { frame: tLo, probs: Float32Array.from(wProbs) };
  };
  const feed22 = (y, emitOverride) => {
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
      let power = 0;
      let peakPower = 0;
      for (let j = WIN + e - HOP - zb; j < WIN + e - zb; j += 1) {
        const samplePower = z[j] * z[j];
        power += samplePower;
        peakPower = Math.max(peakPower, samplePower);
      }
      impulseMask = (impulseMask << 1 | (peakPower * HOP > power * 36 ? 1 : 0)) & 7;
      const h = e / HOP;
      hopDb[h & 7] = 10 * Math.log10(Math.max(1e-12, power / HOP));
      const peakDb = Math.max(hopDb[h & 7], hopDb[h - 1 & 7], hopDb[h - 2 & 7]);
      const floorDb = Math.min(
        hopDb[h - 3 & 7],
        hopDb[h - 4 & 7],
        hopDb[h - 5 & 7],
        hopDb[h - 6 & 7]
      );
      const riseDb = h >= 7 ? peakDb - floorDb : 0;
      const { frame, probs } = call(F, riseDb);
      const t = (frame * HOP - WIN) / SR;
      if (t < 0) continue;
      const emit = emitOverride ?? Math.ceil(((e - 1) / SR + RESAMPLER_DELAY) * SR_IN / QUANTUM - 1e-9) * QUANTUM / SR_IN;
      const nearby = Math.min(probs.length - 2, Math.floor(peakBin / 3));
      const neighbor = probs[nearby] > probs[nearby + 1] ? nearby : nearby + 1;
      const isolated = (fundamentalRise > 0 || peakBin <= 1) && riseDb >= 10 && outputProminence >= 20 && probs[neighbor] >= 0.85 && Math.abs(probs[nearby] - probs[nearby + 1]) > 0.5 && Math.abs(peakBin - 3 * neighbor) <= 2;
      const legato = riseDb >= 2 && fundamentalRise >= 12 && dominantMidi <= 108 && probs[dominantMidi - 21] >= 0.9;
      const rising = outputProminence >= 16 && (legato || riseDb >= 3 && fundamentalRise >= 5);
      let attackMidi = rising ? dominantMidi : -1;
      if (isolated) attackMidi = 21 + neighbor;
      const octave = dominantMidi - 12;
      if (rising && lowerOctaveRising && probs[octave - 21] >= 0.75 && probs[octave - 21] >= probs[dominantMidi - 21] + 0.25) {
        attackMidi = octave;
      } else if (!isolated && rising && dominantMidi <= 108 && probs[dominantMidi - 21] < 0.4) {
        const twelfth = dominantMidi - 19;
        if (octave >= 21 && probs[octave - 21] >= 0.9) attackMidi = octave;
        else if (twelfth >= 21 && probs[twelfth - 21] >= 0.9) attackMidi = twelfth;
      }
      const renewedOctave = octaveRise >= 5 && riseDb >= 5 && fundamentalRise >= -1;
      const repeatMidi = outputProminence >= 20 && riseDb >= 3.5 && (partialRise >= 3.5 || renewedOctave) ? dominantMidi : -1;
      let clearAttackMidi = -1;
      const clearLegato = legato && riseDb >= 3 && attackMidi === dominantMidi && impulseMask === 0;
      if ((riseDb >= 6 || clearLegato) && outputProminence >= 22) {
        if (fundamentalRise >= 6 && (attackMidi === dominantMidi || attackMidi === octave && lowerOctaveRising)) clearAttackMidi = attackMidi;
        else if (fundamentalRise < 6 && repeatMidi === dominantMidi) clearAttackMidi = repeatMidi;
      }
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
        const prevBase = (frame - 1 & 3) * N_BINS;
        const oldBase = (frame - 3 & 3) * N_BINS;
        const peakLevel = spectra[curBase + peakBin];
        const probAt = (midi) => midi >= 21 && midi <= 108 ? probs[midi - 21] : 0;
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
          if (canMeasureAttack && p >= 0.36 && prevProbs[m - 21] >= 0.2 && m <= 85 && !(p12 >= 0.5 || p19 >= 0.5 || p24 >= 0.48 || p28 >= 0.4)) {
            independentCount += 1;
            if (rootMidi < 0) {
              rootMidi = m;
            } else {
              const dRoot = m - rootMidi;
              const dPrevRoot = prevRootMidi >= 0 ? m - prevRootMidi : -1;
              if (dRoot >= 2 && dRoot < 19 && dRoot !== 12 || dPrevRoot >= 2 && dPrevRoot < 19 && dPrevRoot !== 12) {
                hasIndependentInterval = true;
              }
            }
            prevRootMidi = m;
            const rise = energy - bandPeak(spectra, oldBase + k);
            if (rise >= 3 && p >= 0.7) hasStrongRise = true;
            if (bandPeak(spectra, curBase + k + 36) >= peakLevel - 20 && isLocalSpectralPeak(curBase, k + 36) && bandPeak(spectra, curBase + k + 57) >= peakLevel - 22 && isLocalSpectralPeak(curBase, k + 57) && (bandPeak(spectra, curBase + k + 72) >= peakLevel - 22 && isLocalSpectralPeak(curBase, k + 72) || bandPeak(spectra, curBase + k + 84) >= peakLevel - 24 && isLocalSpectralPeak(curBase, k + 84))) {
              harmonicStacks += 1;
              if (p >= 0.4 && rise >= 4) risingStacks += 1;
            }
          }
          if (energy < peakLevel - 17) continue;
          const stable = isLocalSpectralPeak(prevBase, k) && bandPeak(spectra, prevBase + k) >= peakLevel - 21;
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
          if (m > 85 || p < 0.49 || prevProbs[m - 21] < 0.28 || spectralRise < 4 || riseDb < 6 || outputProminence < 28) {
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
        chordAttack = chordPair && stableCount >= 2 && (harmonicStacks >= 1 || outputProminence >= 31) && (peakDb >= -60 || stableCount >= 3) && (prevChordPair1 || prevChordPair2 || stableCount >= 3 && attackMidi > 0 && bestPairProb >= 0.6 && riseDb >= 8 || bestPairProb >= 0.83 && stableCount >= 2 && riseDb >= 10);
        wideChordRaw = confidentCount >= 3 && outputProminence >= 28;
        wideChord = wideChordRaw && prevWideChord;
        if (canMeasureAttack && hasIndependentInterval && stableCount >= 2 && (independentCount >= 3 && hasStrongRise && harmonicStacks >= 2 && riseDb >= 6 || riseDb >= 8 && attackMidi > 0 && risingStacks >= 2)) {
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
        riseMaskHi
      });
    }
    return pushScratch;
  };
  const ensureScratch = (length) => {
    if (scratch48k.length < length) {
      scratch48k = new Float32Array(Math.max(length, scratch48k.length * 2));
    }
    return scratch48k;
  };
  const preprocessChunk = (x) => {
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
    }
  };
};
var frameProbsAsFloat32 = (probs) => probs instanceof Float32Array ? probs : Float32Array.from(probs);
var wrapPitchDetectorWithCochlear = (inner, inputRate, initialSensitivity) => {
  const cochlear = new AdaptiveCochlearPreprocessor(inputRate);
  let cochlearStrength = cochlearStrengthForPitchSensitivity(initialSensitivity);
  let scratch = new Float32Array(0);
  const pushScratch = [];
  const mapCochlearPushFrames = (frames) => {
    pushScratch.length = 0;
    for (const frame of frames) {
      const t = typeof frame.t === "number" && Number.isFinite(frame.t) ? frame.t : 0;
      pushScratch.push({ t, emit: frame.emit, probs: frameProbsAsFloat32(frame.probs) });
    }
    return pushScratch;
  };
  const ensureScratch = (length) => {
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
    }
  };
};

// src/utils/pitchInput/polyPitchActiveSet.ts
var MIDI_PIANO_MIN = 21;
var MIDI_PIANO_MAX = 108;
var POLY_MIDI_COUNT = 128;
var PITCH_PLEASE_PIANO_THRESHOLDS = Object.freeze({ on: 0.6, off: 0.36 });
var DEFAULT_POLY_ONSET_CONFIG = Object.freeze({
  strongLevel: 0.9,
  fastConfirmFrames: 1,
  slowConfirmFrames: 2,
  releaseFrames: 5,
  neighborYoungFrames: 2,
  expectedOnLevel: 0.45,
  retriggerMinFrames: 3
});
var clampThreshold = (value, min, max) => Math.max(min, Math.min(max, value));
var POLY_SENSITIVITY_RECOMMENDED = 3;
var POLY_SENSITIVITY_MAX = 5;
var POLY_SENSITIVITY_PERMISSIVE_ON = 0.43152;
var POLY_SENSITIVITY_PERMISSIVE_OFF = 0.24984;
var POLY_SENSITIVITY_PERMISSIVE_EXPECTED = 0.3204;
var POLY_SENSITIVITY_PERMISSIVE_STRONG = 0.69264;
var HARMONIC_GHOST_FUNDAMENTAL_MAX_MIDI = 55;
var HARMONIC_GHOST_FUNDAMENTAL_LEVEL = 0.75;
var HARMONIC_GHOST_HIGH_MIDI = 76;
var HARMONIC_GHOST_SEMITONE_SPAN = 36;
var HARMONIC_GHOST_HIGH_MAX_LEVEL = 0.78;
var smoothstep012 = (t) => {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
};
var scalePolyOnsetForSensitivity = (sensitivity, baseThresholds = PITCH_PLEASE_PIANO_THRESHOLDS, baseConfig = DEFAULT_POLY_ONSET_CONFIG) => {
  const safeSensitivity = Number.isFinite(sensitivity) ? sensitivity : POLY_SENSITIVITY_RECOMMENDED;
  const level = Math.max(1, Math.min(POLY_SENSITIVITY_MAX, Math.round(safeSensitivity)));
  let on;
  let off;
  let expectedOnLevel;
  let strongLevel;
  if (level <= POLY_SENSITIVITY_RECOMMENDED) {
    const delta = (level - POLY_SENSITIVITY_RECOMMENDED) * 2;
    on = clampThreshold(baseThresholds.on - delta * 0.05, 0.2, 0.95);
    off = clampThreshold(baseThresholds.off - delta * 0.032, 0.1, on - 0.01);
    expectedOnLevel = clampThreshold(
      baseConfig.expectedOnLevel - delta * 0.034,
      off + 0.01,
      on - 0.01
    );
    strongLevel = baseConfig.strongLevel;
  } else {
    const eased = smoothstep012(
      (level - POLY_SENSITIVITY_RECOMMENDED) / (POLY_SENSITIVITY_MAX - POLY_SENSITIVITY_RECOMMENDED)
    );
    on = clampThreshold(
      baseThresholds.on + eased * (POLY_SENSITIVITY_PERMISSIVE_ON - baseThresholds.on),
      0.28,
      0.95
    );
    off = clampThreshold(
      baseThresholds.off + eased * (POLY_SENSITIVITY_PERMISSIVE_OFF - baseThresholds.off),
      0.15,
      on - 0.01
    );
    expectedOnLevel = clampThreshold(
      baseConfig.expectedOnLevel + eased * (POLY_SENSITIVITY_PERMISSIVE_EXPECTED - baseConfig.expectedOnLevel),
      off + 0.01,
      on - 0.01
    );
    strongLevel = clampThreshold(
      baseConfig.strongLevel + eased * (POLY_SENSITIVITY_PERMISSIVE_STRONG - baseConfig.strongLevel),
      expectedOnLevel + 0.01,
      0.95
    );
  }
  return {
    thresholds: { on, off },
    config: {
      ...baseConfig,
      expectedOnLevel,
      strongLevel,
      slowConfirmFrames: baseConfig.slowConfirmFrames
    }
  };
};
var isExpectedPitchClass = (midi, expectedPitchClassMask) => {
  if (expectedPitchClassMask === 0 || midi < MIDI_PIANO_MIN || midi > MIDI_PIANO_MAX) {
    return false;
  }
  const pitchClass = (midi % 12 + 12) % 12;
  return (expectedPitchClassMask & 1 << pitchClass) !== 0;
};
var HARMONIC_GHOST_FUNDAMENTAL_ONSET_MAX_FRAMES = 2;
var harmonicGhostSuppressesOnset = (midi, level, levels, tracker, expectedPitchClassMask, onThreshold) => {
  const fundamentalLevelGate = Math.max(HARMONIC_GHOST_FUNDAMENTAL_LEVEL, onThreshold);
  if (isExpectedPitchClass(midi, expectedPitchClassMask)) {
    return false;
  }
  if (midi < HARMONIC_GHOST_HIGH_MIDI || level >= HARMONIC_GHOST_HIGH_MAX_LEVEL) {
    return false;
  }
  for (let fundamental = MIDI_PIANO_MIN; fundamental <= HARMONIC_GHOST_FUNDAMENTAL_MAX_MIDI; fundamental += 1) {
    if (levels[fundamental] < fundamentalLevelGate) continue;
    const lowOnsetFresh = tracker.emitted[fundamental] !== 1 || tracker.framesSinceOn[fundamental] <= HARMONIC_GHOST_FUNDAMENTAL_ONSET_MAX_FRAMES;
    if (!lowOnsetFresh) continue;
    if (midi - fundamental < HARMONIC_GHOST_SEMITONE_SPAN) continue;
    return true;
  }
  return false;
};
var createPolyMidiMask = () => new Uint8Array(POLY_MIDI_COUNT);
var fillLevelsFromPitchPleaseProbs = (levelOut, probs) => {
  levelOut.fill(0);
  if (!probs) return;
  const count = Math.min(probs.length, MIDI_PIANO_MAX - MIDI_PIANO_MIN + 1);
  for (let i = 0; i < count; i += 1) {
    levelOut[MIDI_PIANO_MIN + i] = probs[i];
  }
};
var createPolyOnsetTracker = () => ({
  emitted: createPolyMidiMask(),
  confirmFrames: new Int32Array(POLY_MIDI_COUNT),
  releaseFrames: new Int32Array(POLY_MIDI_COUNT),
  framesSinceOn: new Int32Array(POLY_MIDI_COUNT),
  dipped: createPolyMidiMask(),
  recentDip: createPolyMidiMask(),
  recentRise: createPolyMidiMask(),
  releaseTail: createPolyMidiMask(),
  harmonicCandidate: createPolyMidiMask(),
  chordWindow: 0,
  chordFromWide: false
});
var neighborSuppressesOnset = (midi, level, levels, thresholds, tracker, config) => {
  for (let delta = -1; delta <= 1; delta += 2) {
    const neighbor = midi + delta;
    if (neighbor < MIDI_PIANO_MIN || neighbor > MIDI_PIANO_MAX) continue;
    const neighborLevel = levels[neighbor];
    if (neighborLevel < thresholds.on) continue;
    const neighborStronger = delta < 0 ? neighborLevel >= level : neighborLevel > level;
    if (!neighborStronger) continue;
    const neighborEstablished = tracker.emitted[neighbor] === 1 && tracker.framesSinceOn[neighbor] > config.neighborYoungFrames;
    if (neighborEstablished) continue;
    return true;
  }
  return false;
};
var competingHarmonic = (midi, level, levels) => {
  const lowerGate = Math.max(0.75, level - 0.12);
  const upperGate = Math.max(0.78, level + 0.12);
  return levels[midi - 12] >= lowerGate || levels[midi - 19] >= lowerGate || levels[midi + 12] >= upperGate || levels[midi + 19] >= upperGate;
};
var isYoungStrike = (other, levels, tracker, config) => levels[other] >= 0.5 && (tracker.emitted[other] !== 1 || tracker.framesSinceOn[other] <= config.neighborYoungFrames);
var emitOnset = (onNoteOn, midi, verifiedAttackDb, clearAttack) => {
  if (verifiedAttackDb === void 0) onNoteOn(midi);
  else if (clearAttack) onNoteOn(midi, verifiedAttackDb, true);
  else onNoteOn(midi, verifiedAttackDb);
};
var hasMidiBit = (lo, hi, midi) => midi >= 32 && midi < 96 && ((midi < 64 ? lo : hi) >>> (midi & 31) & 1) !== 0;
var levelAt = (levels, midi) => midi >= MIDI_PIANO_MIN && midi <= MIDI_PIANO_MAX ? levels[midi] : 0;
var isEmitted = (tracker, midi) => midi >= MIDI_PIANO_MIN && midi <= MIDI_PIANO_MAX && tracker.emitted[midi] === 1;
var stepPolyOnsetTracker = (tracker, levels, thresholds, config, onNoteOn, onNoteOff, expectedPitchClassMask = 0, evidence) => {
  const audible = (evidence?.peakDb ?? 0) >= -76;
  const attackMidi = evidence?.attackMidi ?? -1;
  const dominant = evidence?.dominantMidi;
  const riseDb = evidence?.riseDb;
  const peakMaskLo = evidence?.peakMaskLo ?? 0;
  const peakMaskHi = evidence?.peakMaskHi ?? 0;
  const brightMaskLo = evidence?.brightMaskLo ?? 0;
  const brightMaskHi = evidence?.brightMaskHi ?? 0;
  const riseMaskLo = evidence?.riseMaskLo ?? 0;
  const riseMaskHi = evidence?.riseMaskHi ?? 0;
  const hasPerNoteRise = evidence?.riseMaskLo !== void 0 || evidence?.riseMaskHi !== void 0;
  let strongKeys = 0;
  let candidateKeys = 0;
  let held = 0;
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    if (levels[midi] >= 0.75) strongKeys += 1;
    if (levels[midi] >= thresholds.on) candidateKeys += 1;
    if (tracker.releaseTail[midi] > 0) tracker.releaseTail[midi] -= 1;
    if (tracker.recentRise[midi] > 0) tracker.recentRise[midi] -= 1;
    if (tracker.emitted[midi] === 1) {
      held += 1;
      tracker.framesSinceOn[midi] += 1;
    }
  }
  if (evidence?.chordAttack) {
    tracker.chordWindow = 86;
    tracker.chordFromWide = false;
  } else if (tracker.chordWindow > 0) {
    tracker.chordWindow -= 1;
    if (held < 2 && candidateKeys <= 1 && tracker.chordWindow < 80) {
      tracker.chordWindow = 0;
    }
    if (tracker.chordWindow === 0) {
      tracker.chordFromWide = false;
    }
  }
  if (evidence?.wideChord && held >= 2 && tracker.chordWindow === 0) {
    tracker.chordWindow = 48;
    tracker.chordFromWide = true;
  }
  const chord = tracker.chordWindow > 0;
  const fresh = tracker.chordWindow >= 70;
  const checkDominance = dominant !== void 0 && strongKeys < 3;
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    const level = audible && Number.isFinite(levels[midi]) ? levels[midi] : 0;
    const attacked = Math.abs(attackMidi - midi) <= 0.7;
    const expected = isExpectedPitchClass(midi, expectedPitchClassMask);
    const up = hasMidiBit(riseMaskLo, riseMaskHi, midi);
    const supported = hasMidiBit(peakMaskLo, peakMaskHi, midi);
    const octavePeak = midi >= 32 && midi < 84 && hasMidiBit(peakMaskLo, peakMaskHi, midi + 12);
    if (tracker.emitted[midi] !== 1) {
      if (up || attacked) tracker.recentRise[midi] = 4;
      const hasNoteRise = up || attacked || tracker.recentRise[midi] > 0;
      const lower12 = levelAt(levels, midi - 12);
      const lower19 = levelAt(levels, midi - 19);
      const lower24 = levelAt(levels, midi - 24);
      const upper12 = levelAt(levels, midi + 12);
      const upper19 = levelAt(levels, midi + 19);
      const lowRise = riseDb !== void 0 && riseDb < 4;
      const lower = isEmitted(tracker, midi - 12) || isEmitted(tracker, midi - 19) || isEmitted(tracker, midi - 24) || lower12 >= 0.5 || lower19 >= 0.55 || !octavePeak && !up && lowRise && (lower12 >= 0.4 || lower19 >= 0.45);
      const bright = hasMidiBit(brightMaskLo, brightMaskHi, midi);
      const upper = upper12 >= 0.55 || upper19 >= 0.65;
      const fifthPeak = midi >= 32 && midi < 77 && hasMidiBit(peakMaskLo, peakMaskHi, midi + 19);
      const bass = octavePeak && fifthPeak && midi <= 59;
      const shadow = (isEmitted(tracker, midi + 12) && upper12 > 0.75 || upper12 >= 0.9 && upper12 - level >= 0.15) && !attacked && level < 0.9;
      const assist = fresh && (supported || bass && level >= 0.43) && !lower && !shadow && (!upper || bright || level >= 0.86 || bass && upper12 < 0.65 && level >= 0.51) && candidateKeys >= 1 && !expected;
      const stack = fresh && supported && octavePeak && isEmitted(tracker, midi - 12) && upper12 >= 0.35 && lower12 >= 0.4;
      const onThreshold = expected ? config.expectedOnLevel : assist || stack ? Math.min(Math.max(0.4, thresholds.on - 0.2), thresholds.on) : thresholds.on;
      const marginal = attacked && level >= onThreshold - 0.1 && level >= 0.5;
      const staleChord = chord && tracker.releaseTail[midi] > 0 && !hasNoteRise && (lowRise || hasPerNoteRise);
      const quietTail = checkDominance && tracker.releaseTail[midi] > 0 && !attacked && (evidence?.peakDb ?? 0) < -60;
      if (staleChord || quietTail || level < onThreshold && !marginal) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (neighborSuppressesOnset(midi, level, levels, thresholds, tracker, config)) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (harmonicGhostSuppressesOnset(
        midi,
        level,
        levels,
        tracker,
        expectedPitchClassMask,
        thresholds.on
      )) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (level < onThreshold) {
        tracker.harmonicCandidate[midi] = 0;
        tracker.confirmFrames[midi] = 1;
        continue;
      }
      if (tracker.confirmFrames[midi] === 0) tracker.harmonicCandidate[midi] = 0;
      const leadingAttack = attacked && dominant === midi && tracker.confirmFrames[midi] > 0 && level >= 0.75 && level > lower12 && level > lower19 && level > upper12 && level > upper19;
      if (!leadingAttack && competingHarmonic(midi, level, levels)) tracker.harmonicCandidate[midi] = 1;
      tracker.confirmFrames[midi] += 1;
      let required = level >= config.strongLevel ? config.fastConfirmFrames : config.slowConfirmFrames;
      const resolvedBass = attacked && dominant === midi + 12 && level >= 0.8 && level >= upper12 + 0.25;
      if (tracker.harmonicCandidate[midi] === 1) required = Math.max(required, resolvedBass ? 2 : 4);
      if (dominant !== void 0 && !attacked && dominant !== midi) {
        const ambiguous = strongKeys >= 3 && attackMidi < 0 && (evidence?.peakDb ?? 0) < -50 && levels[dominant] < thresholds.on;
        required = Math.max(required, ambiguous ? 5 : 3);
      }
      if (checkDominance && !attacked) {
        const supportedBass = dominant - midi === 12 || dominant - midi === 19;
        if (tracker.releaseTail[midi] > 0 || dominant !== midi && !supportedBass && level < 0.9) {
          required = Math.max(required, 6);
        }
      }
      if (checkDominance && tracker.harmonicCandidate[midi] === 1 && (lower12 >= 0.75 || lower19 >= 0.75)) required = Math.max(required, 6);
      if ((evidence?.peakDb ?? 0) < -60 && attackMidi < 0) required = Math.max(required, 5);
      if (!expected && dominant !== void 0) {
        const octave = isEmitted(tracker, midi - 12);
        if (chord && !(dominant === midi && up && level >= 0.8 && riseDb !== void 0 && riseDb >= 8)) {
          if (isEmitted(tracker, midi - 19) && !attacked && !octavePeak && !up && level < 0.75 && lowRise) {
            if (tracker.framesSinceOn[midi - 19] >= 6) {
              tracker.confirmFrames[midi] = 0;
              continue;
            }
            required = Math.max(required, 6);
          }
          if (stack && tracker.confirmFrames[midi] >= 3) required = 3;
          if (((isEmitted(tracker, midi - 24) || lower24 > 0.6) && level < 0.88 || octave && (isEmitted(tracker, midi - 19) || lower19 >= 0.4) && level < 0.9) && !stack) {
            tracker.confirmFrames[midi] = 0;
            continue;
          }
          if (shadow) {
            required = Math.max(required, 5);
            if (!bright && level < 0.85) {
              tracker.confirmFrames[midi] = 0;
              continue;
            }
          }
          if (octave && !stack && (!attacked || level < 0.8) && (level < 0.85 || !octavePeak)) {
            required = Math.max(required, octavePeak ? 5 : 8);
            if (!octavePeak && level < 0.87 && tracker.framesSinceOn[midi - 12] >= 6) {
              tracker.confirmFrames[midi] = 0;
              continue;
            }
          }
          if (!fresh && !up && !attacked && riseDb !== void 0 && riseDb < 5 && held > 0 && level < 0.94 && (lower || tracker.releaseTail[midi] > 0 || !bass && (!supported || !tracker.chordFromWide || tracker.chordWindow < 35))) {
            tracker.confirmFrames[midi] = 0;
            continue;
          }
          if (!tracker.chordFromWide && octave && octavePeak && supported && level > 0.78) {
            required = Math.min(required, 4);
          }
          if (assist) {
            required = Math.min(required, level >= 0.87 && strongKeys >= 3 ? 1 : level >= 0.52 ? 2 : 3);
          }
        }
      }
      if (tracker.confirmFrames[midi] < required) continue;
      tracker.emitted[midi] = 1;
      tracker.confirmFrames[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      tracker.recentDip[midi] = 0;
      tracker.recentRise[midi] = 0;
      emitOnset(
        onNoteOn,
        midi,
        attacked && level >= 0.75 ? evidence?.peakDb : void 0,
        evidence?.clearAttackMidi === midi && level >= 0.8 && strongKeys === 1
      );
      continue;
    }
    if (expected && tracker.framesSinceOn[midi] >= config.retriggerMinFrames && level < thresholds.off) {
      tracker.dipped[midi] = 1;
    }
    if (level < 0.65) tracker.recentDip[midi] = 5;
    else if (tracker.recentDip[midi] > 0) tracker.recentDip[midi] -= 1;
    const renewedPartial = evidence?.repeatMidi === midi && strongKeys <= 1;
    const clearRepeat = evidence?.clearAttackMidi === midi && strongKeys <= 1 && tracker.recentDip[midi] > 0;
    const isolatedClearRepeat = clearRepeat && strongKeys === 0 && candidateKeys === 1 && level >= Math.max(0.7, thresholds.on) && dominant === midi && (midi + 12 > MIDI_PIANO_MAX || levels[midi + 12] < POLY_SENSITIVITY_PERMISSIVE_OFF) && (midi + 19 > MIDI_PIANO_MAX || levels[midi + 19] < POLY_SENSITIVITY_PERMISSIVE_OFF);
    const repeatAttack = (renewedPartial || attacked && tracker.recentDip[midi] > 0) && tracker.framesSinceOn[midi] >= 6 && level >= Math.max(isolatedClearRepeat ? 0.7 : clearRepeat ? 0.75 : 0.85, thresholds.on) && !competingHarmonic(midi, level, levels);
    const expectedRepeat = expected && tracker.dipped[midi] === 1 && level >= config.strongLevel && attacked && tracker.framesSinceOn[midi] >= 6;
    const chordRepeat = supported && (up || attacked) && tracker.recentDip[midi] > 0 && tracker.framesSinceOn[midi] >= 6 && level >= 0.72 && riseDb !== void 0 && (evidence?.chordAttack && riseDb >= 6 || chord && !tracker.chordFromWide && riseDb >= 9);
    const competingStrike = (repeatAttack || expectedRepeat) && (dominant !== void 0 || renewedPartial) && (isYoungStrike(midi + 12, levels, tracker, config) || isYoungStrike(midi + 19, levels, tracker, config) || isYoungStrike(midi - 1, levels, tracker, config) || isYoungStrike(midi + 1, levels, tracker, config));
    if ((repeatAttack || expectedRepeat || chordRepeat) && !competingStrike && !evidence?.repeatBlocked && (!chord || held < 2 || expected || attacked || chordRepeat || evidence?.chordAttack)) {
      tracker.recentDip[midi] = 0;
      tracker.recentRise[midi] = 0;
      tracker.emitted[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.confirmFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      onNoteOff(midi);
      tracker.emitted[midi] = 1;
      tracker.framesSinceOn[midi] = 0;
      emitOnset(
        onNoteOn,
        midi,
        attacked && level >= 0.75 || renewedPartial || isolatedClearRepeat ? evidence?.peakDb : void 0,
        isolatedClearRepeat || evidence?.clearAttackMidi === midi && strongKeys === 1 && level >= 0.75 && (level >= 0.8 || clearRepeat)
      );
      continue;
    }
    if (level >= thresholds.off) {
      tracker.releaseFrames[midi] = 0;
      continue;
    }
    tracker.releaseFrames[midi] += 1;
    if (tracker.releaseFrames[midi] < config.releaseFrames) continue;
    tracker.emitted[midi] = 0;
    tracker.releaseFrames[midi] = 0;
    tracker.confirmFrames[midi] = 0;
    tracker.framesSinceOn[midi] = 0;
    tracker.dipped[midi] = 0;
    tracker.recentRise[midi] = 0;
    tracker.releaseTail[midi] = 86;
    onNoteOff(midi);
  }
};
export {
  createEnhancedPitchPleaseDetector,
  createPolyOnsetTracker,
  fillLevelsFromPitchPleaseProbs,
  scalePolyOnsetForSensitivity,
  stepPolyOnsetTracker,
  wrapPitchDetectorWithCochlear
};
