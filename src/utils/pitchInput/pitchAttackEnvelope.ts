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

export class PitchAttackEnvelope {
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

  pushSamples(samples: Float32Array): void {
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
