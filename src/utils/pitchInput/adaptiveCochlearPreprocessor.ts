/** 48 kHz 入力向け: 低域欠落した弦生音だけ包絡線ビートから基音成分を復元する。 */

const INPUT_RATE = 48_000;
const SUB_LPF_CUTOFF_HZ = 165;
const SUB_BAND_Q = 0.70710678;
const SUB_BAND_GAIN = 3.5;

const onePoleLowpassAlpha = (cutoffHz: number, sampleRate: number): number => (
  1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate)
);

const onePoleHighpassCoeff = (cutoffHz: number, sampleRate: number): number => (
  Math.exp((-2 * Math.PI * cutoffHz) / sampleRate)
);

const butterworthBiquadLpfCoeffs = (
  cutoffHz: number,
  sampleRate: number,
  q: number,
): { b0: number; b1: number; b2: number; a1: number; a2: number } => {
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  return {
    b0: ((1 - cos) / 2) / a0,
    b1: (1 - cos) / a0,
    b2: ((1 - cos) / 2) / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  };
};

const sanitizeSample = (value: number): number => (
  Number.isFinite(value) ? value : 0
);

const clampSample = (value: number): number => {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
};

export class AdaptiveCochlearPreprocessor {
  private readonly subB0: number;

  private readonly subB1: number;

  private readonly subB2: number;

  private readonly subA1: number;

  private readonly subA2: number;

  private readonly aLpRef: number;

  private readonly aHpHigh: number;

  private readonly aLpHigh: number;

  private readonly aHpDc: number;

  private readonly aEnvFast: number;

  private readonly aFloorDown: number;

  private readonly aFloorUp: number;

  private low1 = 0;

  private low2 = 0;

  private hp1InPrev = 0;

  private hp1Out = 0;

  private hp2InPrev = 0;

  private hp2Out = 0;

  private highBand = 0;

  private rectPrev = 0;

  private dcRemoved = 0;

  private subBqZ1 = 0;

  private subBqZ2 = 0;

  private eLowFast = 1e-12;

  private eLowFloor = 1e-12;

  private eHighFast = 1e-12;

  private eHighFloor = 1e-12;

  private initialized = false;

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

  processInPlace(samples: Float32Array, strength: number): void {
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
      const tiltGate = activeHigh <= 2.5 * this.eHighFloor
        ? 0
        : Math.min(1, Math.max(0, (ratio - 1.5) / 4));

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
}