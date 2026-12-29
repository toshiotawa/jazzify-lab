/** 48kHz 直近窓の Goertzel 包絡。同音連打の再発音検出用。 */
export const PITCH_ATTACK_ENVELOPE_WINDOW_SAMPLES = 1024;
export const PITCH_ATTACK_SAMPLE_RATE = 48_000;
const HP_HOP_SAMPLES = 240; // 5 ms at 48 kHz
const HP_FLOOR_HOPS = 5; // 25 ms background floor

const MIN_ENERGY = 1e-12;

const midiToHz = (midi: number): number => (
  440 * Math.pow(2, (midi - 69) / 12)
);

const energyToDb = (energy: number): number => (
  10 * Math.log10(Math.max(energy, MIN_ENERGY))
);

const buildHannWindow = (size: number): Float32Array => {
  const window = new Float32Array(size);
  if (size <= 1) {
    window[0] = 1;
    return window;
  }
  for (let index = 0; index < size; index += 1) {
    window[index] = 0.5 * (1 - Math.cos((2 * Math.PI * index) / (size - 1)));
  }
  return window;
};

const goertzelEnergy = (
  samples: Float32Array,
  window: Float32Array,
  sampleCount: number,
  targetHz: number,
): number => {
  const normalizedHz = targetHz * sampleCount / PITCH_ATTACK_SAMPLE_RATE;
  const k = Math.round(normalizedHz);
  const w = (2 * Math.PI * k) / sampleCount;
  const coeff = 2 * Math.cos(w);
  let sPrev = 0;
  let sPrev2 = 0;
  for (let index = 0; index < sampleCount; index += 1) {
    const sample = samples[index] * window[index];
    const s = sample + coeff * sPrev - sPrev2;
    sPrev2 = sPrev;
    sPrev = s;
  }
  const real = sPrev - sPrev2 * Math.cos(w);
  const imag = sPrev2 * Math.sin(w);
  return (real * real + imag * imag) / sampleCount;
};

const computeWindowRmsEnergy = (
  samples: Float32Array,
  window: Float32Array,
  sampleCount: number,
): number => {
  let sumSq = 0;
  for (let index = 0; index < sampleCount; index += 1) {
    const sample = samples[index] * window[index];
    sumSq += sample * sample;
  }
  return sumSq / Math.max(1, sampleCount);
};

// Stefani & Turchet (DAFx 2021) の短窓 MKL を参考にした因果的な独自検出器。
// aubio の peak picker とは尺度が異なるため threshold 1.18 は流用しない。
const FFT_SIZE = 256;
const FFT_HOP = 64;
const FFT_HALF = FFT_SIZE / 2;
const MKL_SILENCE_POWER = 10 ** (-51.7 / 10);
const MKL_MIN_INTERVAL = 0.035 * PITCH_ATTACK_SAMPLE_RATE;
const fftWindow = buildHannWindow(FFT_SIZE);
const reverseIndex = new Uint8Array(FFT_SIZE);
const cosTable = new Float64Array(FFT_HALF);
const sinTable = new Float64Array(FFT_HALF);
for (let i = 0; i < FFT_SIZE; i += 1) {
  reverseIndex[i] = (reverseIndex[i >> 1] >> 1) | ((i & 1) * FFT_HALF);
  if (i < FFT_HALF) {
    const angle = -2 * Math.PI * i / FFT_SIZE;
    cosTable[i] = Math.cos(angle);
    sinTable[i] = Math.sin(angle);
  }
}

class MklDetector {
  private readonly pcm = new Float32Array(FFT_SIZE);
  private readonly real = new Float64Array(FFT_SIZE);
  private readonly imag = new Float64Array(FFT_SIZE);
  private readonly previous = new Float64Array(FFT_HALF + 1);
  private count = 0;
  private onset = -Infinity;
  private lastTrigger = -Infinity;
  private mean = 0;
  private previousPower = 0;
  private prevHigh = 0;
  private prev2High = 0;
  private quietUntil = FFT_SIZE;
  private pending = -Infinity;

  reset(): void {
    this.pcm.fill(0);
    this.previous.fill(0);
    this.count = 0;
    this.onset = -Infinity;
    this.pending = -Infinity;
    this.lastTrigger = -Infinity;
    this.mean = 0;
    this.previousPower = 0;
    this.prevHigh = 0;
    this.prev2High = 0;
    this.quietUntil = FFT_SIZE;
  }

  clear(): void {
    // 履歴のスペクトル・不応期を残し、復元済みの発音だけを隠す。
    this.onset = -Infinity;
    this.pending = -Infinity;
  }

  prime(): void {
    // 再開直前の持続音を基準スペクトルにし、その立ち上がりは発音にしない。
    this.onset = -Infinity;
    this.pending = -Infinity;
    this.lastTrigger = -Infinity;
  }

  ageMs(): number {
    return (this.count - this.onset) * 1000 / PITCH_ATTACK_SAMPLE_RATE;
  }

  push(samples: Float32Array): void {
    for (let i = 0; i < samples.length; i += 1) {
      this.pcm[this.count % FFT_SIZE] = samples[i];
      this.count += 1;
      if (this.count % FFT_HOP === 0) this.analyze();
    }
  }

  private analyze(): void {
    const { real, imag, previous } = this;
    let power = 0;
    let windowPower = 0;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const sample = this.pcm[(this.count + i) % FFT_SIZE];
      const value = sample * fftWindow[i];
      power += sample * sample;
      windowPower += value * value;
      real[reverseIndex[i]] = value;
    }
    imag.fill(0);
    // 基数 2 の in-place FFT。並べ替えは窓掛けと同時に行う。
    for (let half = 1; half < FFT_SIZE; half *= 2) {
      const stride = FFT_HALF / half;
      for (let start = 0; start < FFT_SIZE; start += half * 2) {
        for (let j = 0; j < half; j += 1) {
          const a = start + j;
          const b = a + half;
          const c = cosTable[j * stride];
          const s = sinTable[j * stride];
          const re = c * real[b] - s * imag[b];
          const im = s * real[b] + c * imag[b];
          real[b] = real[a] - re;
          imag[b] = imag[a] - im;
          real[a] += re;
          imag[a] += im;
        }
      }
    }
    let score = 0;
    let highScore = 0;
    for (let k = 1; k <= FFT_HALF; k += 1) {
      const magnitude = Math.sqrt(real[k] ** 2 + imag[k] ** 2) * 4 / FFT_SIZE;
      const prior = previous[k];
      // MKL の等振幅時の log(2) を引き、増加分だけを集計。微小成分には固定床。
      if (magnitude > prior) {
        const rise = Math.log1p((magnitude - prior) / (2 * (prior + 0.0001)));
        score += rise;
        if (k >= 8) highScore += rise;
      }
      previous[k] = magnitude;
    }
    const audible = power >= FFT_SIZE * MKL_SILENCE_POWER;
    if (!audible) this.quietUntil = this.count + FFT_SIZE;
    // 離鍵時の短いエッジを除くため、候補後の独立した 1 窓で音の継続を確認。
    if (this.count - this.pending === FFT_SIZE) {
      if (audible) {
        this.lastTrigger = this.pending;
        this.onset = Math.max(0, this.pending - FFT_HALF);
      }
      this.pending = -Infinity;
    }
    // 初窓は復帰時の持続音を基準とし、以後は無音明けか高域の立ち上がりを要求。
    const powerAttack = windowPower > 1.05 * this.previousPower
      && score > Math.max(2, 2.5 * this.mean)
      && (highScore > 3 || this.count <= this.quietUntil);
    // 高速連打で残響と新音が打ち消し合う場合、直近 3 hop 中 2 回の高域上昇で補う。
    // 長い減衰音や低レベル雑音を拾わないよう、直前の発音から 150 ms 内、-40 dBFS 超に限定。
    const highAttack = this.count - this.lastTrigger <= 0.150 * PITCH_ATTACK_SAMPLE_RATE
      && power > FFT_SIZE * 1e-4
      && highScore > Math.max(4, 1.8 * this.mean)
      && Math.max(this.prevHigh, this.prev2High) > Math.max(3, 1.25 * this.mean);
    if (this.count > FFT_SIZE && audible && this.pending === -Infinity
      && (powerAttack || highAttack)
      && this.count - this.lastTrigger >= MKL_MIN_INTERVAL) {
      this.pending = this.count;
    }
    this.mean += (score - this.mean) / 16;
    this.prev2High = this.prevHigh;
    this.prevHigh = highScore;
    this.previousPower = windowPower;
  }
}

export class PitchAttackEnvelope {
  private readonly mkl = new MklDetector();
  private mklActive = false;
  private readonly ring: Float32Array;
  private readonly hannWindow: Float32Array;
  private readonly orderedScratch: Float32Array;
  private readonly hpFloorRing = new Float32Array(HP_FLOOR_HOPS);
  private writeIndex = 0;
  private filled = 0;
  private ordered = false;
  private broadbandDb: number | undefined;
  private prevSample = 0;
  private hpEnergyAccum = 0;
  private hpSampleCount = 0;
  private lastHpHopDb = -120;
  private hpFloorIndex = 0;
  private hpFloorFilled = 0;

  constructor(
    windowSamples = PITCH_ATTACK_ENVELOPE_WINDOW_SAMPLES,
  ) {
    this.ring = new Float32Array(windowSamples);
    this.hannWindow = buildHannWindow(windowSamples);
    this.orderedScratch = new Float32Array(windowSamples);
    this.hpFloorRing.fill(-120);
  }

  reset(): void {
    this.mkl.reset();
    this.mklActive = false;
    this.ring.fill(0);
    this.writeIndex = 0;
    this.filled = 0;
    this.ordered = false;
    this.broadbandDb = undefined;
    this.prevSample = 0;
    this.hpEnergyAccum = 0;
    this.hpSampleCount = 0;
    this.lastHpHopDb = -120;
    this.hpFloorRing.fill(-120);
    this.hpFloorIndex = 0;
    this.hpFloorFilled = 0;
  }

  pushSamples(samples: Float32Array, mklEnabled = true): void {
    if (mklEnabled) {
      if (!this.mklActive && this.filled > 0) {
        this.mkl.reset();
        const history = this.orderedWindow(this.filled);
        const seedStart = Math.max(0, this.filled - FFT_SIZE);
        this.mkl.push(history.subarray(seedStart));
        this.mkl.prime();
      }
      this.mkl.push(samples);
    } else if (this.mklActive) {
      this.mkl.reset();
    }
    this.mklActive = mklEnabled;
    this.ordered = false;
    this.broadbandDb = undefined;
    // 復元履歴が窓より長い場合、最終窓に残らない先頭部分は処理しない。
    const start = Math.max(0, samples.length - this.ring.length);
    for (let index = start; index < samples.length; index += 1) {
      const sample = samples[index];
      this.ring[this.writeIndex] = sample;
      this.writeIndex = (this.writeIndex + 1) % this.ring.length;
      this.filled = Math.min(this.ring.length, this.filled + 1);
      const hp = sample - this.prevSample;
      this.prevSample = sample;
      this.hpEnergyAccum += hp * hp;
      this.hpSampleCount += 1;
      if (this.hpSampleCount >= HP_HOP_SAMPLES) {
        const hopDb = energyToDb(this.hpEnergyAccum / this.hpSampleCount);
        if (this.hpFloorFilled > 0 || this.lastHpHopDb > -120) {
          this.hpFloorRing[this.hpFloorIndex] = this.lastHpHopDb;
          this.hpFloorIndex = (this.hpFloorIndex + 1) % HP_FLOOR_HOPS;
          this.hpFloorFilled = Math.min(HP_FLOOR_HOPS, this.hpFloorFilled + 1);
        }
        this.lastHpHopDb = hopDb;
        this.hpEnergyAccum = 0;
        this.hpSampleCount = 0;
      }
    }
  }

  /** 推定発音位置から最新 PCM 末尾まで。未検出時は Infinity。 */
  computeMklOnsetAgeMs(): number {
    return this.mkl.ageMs();
  }

  clearMklOnset(): void {
    this.mkl.clear();
  }

  /** 直近 25ms 背景フロアに対する 5ms 1次ハイパス RMS の立ち上がり量 (dB)。 */
  computeTransientRiseDb(): number {
    if (this.hpFloorFilled === 0) {
      return 0;
    }
    const currentDb = this.hpSampleCount > 0
      ? energyToDb(this.hpEnergyAccum / this.hpSampleCount)
      : this.lastHpHopDb;
    let floorDb = this.hpFloorRing[0];
    for (let i = 1; i < this.hpFloorFilled; i += 1) {
      if (this.hpFloorRing[i] < floorDb) floorDb = this.hpFloorRing[i];
    }
    return Math.max(0, currentDb - floorDb);
  }

  computeBroadbandDb(): number {
    const sampleCount = this.filled;
    if (sampleCount <= 0) {
      return -120;
    }
    if (this.broadbandDb === undefined) {
      const ordered = this.orderedWindow(sampleCount);
      this.broadbandDb = energyToDb(computeWindowRmsEnergy(ordered, this.hannWindow, sampleCount));
    }
    return this.broadbandDb;
  }

  computeAttackDb(referenceMidi: number): number {
    const sampleCount = this.filled;
    if (sampleCount <= 0) {
      return -120;
    }

    if (referenceMidi < 0 || !Number.isFinite(referenceMidi)) {
      return this.computeBroadbandDb();
    }
    const ordered = this.orderedWindow(sampleCount);
    const fundamentalHz = midiToHz(Math.round(referenceMidi));
    const energy = goertzelEnergy(ordered, this.hannWindow, sampleCount, fundamentalHz)
      + goertzelEnergy(ordered, this.hannWindow, sampleCount, fundamentalHz * 2) * 0.5;
    return energyToDb(energy);
  }

  private orderedWindow(sampleCount: number): Float32Array {
    // Goertzel と広帯域 RMS で同じ窓を参照する。
    if (this.ordered) return this.orderedScratch;
    const start = this.filled < this.ring.length
      ? 0
      : this.writeIndex;
    for (let index = 0; index < sampleCount; index += 1) {
      this.orderedScratch[index] = this.ring[(start + index) % this.ring.length];
    }
    this.ordered = true;
    return this.orderedScratch;
  }

}
