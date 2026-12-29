/**
 * Short, causal confirmation of the PESTO candidate. At 8 kHz the last
 * 25 ms cover three cycles of C3. Keep the rolling dot products rather
 * than rescanning that window for every lag on each 5 ms observation.
 */
const DEFAULT_WINDOW = 200;
const DEFAULT_MIN_LAG = 4;
const DEFAULT_MAX_LAG = 96;
const DEFAULT_STRIDE = 6;
const MAX_LAG_CAPACITY = 96;
const MASK = 511;
const RATE = 8000;

export type PestoPeriodicityProfile = 'default' | 'high' | 'low24k';

export class PestoPeriodicity {
  private readonly samples = new Float64Array(MASK + 1);
  private readonly energies = new Float64Array(MASK + 1);
  private readonly products = new Float64Array(MAX_LAG_CAPACITY + 2);
  private readonly peaks = new Float64Array(MAX_LAG_CAPACITY + 1);
  private readonly offsets = new Float64Array(MAX_LAG_CAPACITY + 1);
  private profile: PestoPeriodicityProfile = 'default';
  private windowSize = DEFAULT_WINDOW;
  private minLag = DEFAULT_MIN_LAG;
  private maxLag = DEFAULT_MAX_LAG;
  private stride = DEFAULT_STRIDE;
  private cursor = 0;
  private previous = 0;
  private energy = 0;
  private periodSamples = 0;
  midi = 0;
  clarity = 0;

  setProfile(profile: PestoPeriodicityProfile): void {
    if (this.profile === profile) return;
    this.profile = profile;
    if (profile === 'high') {
      this.windowSize = 136;
      this.minLag = 4;
      this.maxLag = 56;
      this.stride = 6;
    } else if (profile === 'low24k') {
      // 24 kHz decimated PCM with stride=3 gives 8 kHz real pitch directly
      // (mathematically equivalent to 16 kHz rate with midi - 12 offset).
      this.windowSize = 200;
      this.minLag = 4;
      this.maxLag = 96;
      this.stride = 3;
    } else {
      this.windowSize = DEFAULT_WINDOW;
      this.minLag = DEFAULT_MIN_LAG;
      this.maxLag = DEFAULT_MAX_LAG;
      this.stride = DEFAULT_STRIDE;
    }
    this.reset();
  }

  getProfile(): PestoPeriodicityProfile {
    return this.profile;
  }

  reset(): void {
    this.samples.fill(0);
    this.energies.fill(0);
    this.products.fill(0);
    this.previous = 0;
    this.energy = 0;
    this.cursor = 0;
    this.periodSamples = 0;
    this.midi = 0;
    this.clarity = 0;
  }

  /** One 240-sample hop, or the end-aligned recovery history after a gap. */
  push(samples: Float32Array): void {
    const stride = this.stride;
    for (let i = samples.length % stride; i < samples.length; i += stride) {
      let sum = 0;
      for (let j = 0; j < stride; j += 1) {
        sum += samples[i + j];
      }
      const mean = sum / stride;
      if (!Number.isFinite(mean)) {
        this.reset();
        return;
      }
      // Pre-emphasis reduces the low-frequency thump at the start of a high note.
      const x = mean - 0.75 * this.previous;
      this.previous = mean;
      const index = this.cursor;
      const oldIndex = (index - this.windowSize) & MASK;
      const old = this.samples[oldIndex];
      this.samples[index] = x;
      this.energy += x * x - old * old;
      this.energies[index] = this.energy;
      for (let lag = this.minLag - 1; lag <= this.maxLag + 1; lag++) {
        this.products[lag] += x * this.samples[(index - lag) & MASK] - old * this.samples[(oldIndex - lag) & MASK];
      }
      this.cursor = (index + 1) & MASK;
    }
    this.measure();
  }

  private correlation(lag: number): number {
    const denominator = this.energy + this.energies[(this.cursor - 1 - lag) & MASK];
    return 2 * this.products[lag] / denominator;
  }

  private interpolatedCorrelation(lag: number): number {
    const index = Math.floor(lag);
    const left = this.correlation(index);
    return left + (this.correlation(index + 1) - left) * (lag - index);
  }

  /** Only queried on ambiguous attacks. The three correlations give opposite
   * signs for partials 1–2 and 3–5. This is a coarse timbre check, so skip it
   * when the shortest lag would fall outside the rolling products. */
  get upperHarmonicsDominate(): boolean {
    const eighth = this.periodSamples / 8;
    if (eighth < this.minLag - 1) return false;
    return this.interpolatedCorrelation(eighth) - this.interpolatedCorrelation(3 * eighth)
      < Math.SQRT2 * this.interpolatedCorrelation(2 * eighth);
  }

  private measure(): void {
    this.periodSamples = 0;
    this.midi = 0;
    this.clarity = 0;
    if (this.energy <= 1e-10) return;
    let left = 0;
    let center = 0;
    let best = 0;
    for (let lag = this.minLag - 1; lag <= this.maxLag + 1; lag++) {
      const right = this.correlation(lag);
      // Interpolate positive local maxima of the normalized square difference function.
      if (lag > this.minLag && center > left && center >= right && center > 0) {
        const offset = (right - left) / (2 * (2 * center - left - right));
        const peak = center + 0.25 * offset * (right - left);
        this.peaks[lag - 1] = peak;
        this.offsets[lag - 1] = offset;
        best = Math.max(best, peak);
      } else if (lag > this.minLag) {
        this.peaks[lag - 1] = 0;
      }
      left = center;
      center = right;
    }
    if (best < 0.5) return;
    // Prefer the shortest comparable period over its integer multiples.
    for (let lag = this.minLag; lag <= this.maxLag; lag++) {
      if (this.peaks[lag] < 0.94 * best) continue;
      this.periodSamples = lag + this.offsets[lag];
      this.midi = 69 + 12 * Math.log2(RATE / this.periodSamples / 440);
      this.clarity = Math.min(1, this.peaks[lag]);
      return;
    }
  }
}
