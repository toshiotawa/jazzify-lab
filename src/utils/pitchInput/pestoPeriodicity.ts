/**
 * Short, causal confirmation of the PESTO candidate. At 8 kHz the last
 * 25 ms cover three cycles of C3. Keep the rolling dot products rather
 * than rescanning that window for every lag on each 5 ms observation.
 */
const WINDOW = 200;
const MIN_LAG = 4;
const MAX_LAG = 96;
const MASK = 511;
const RATE = 8000;

export class PestoPeriodicity {
  private readonly samples = new Float64Array(MASK + 1);
  private readonly energies = new Float64Array(MASK + 1);
  private readonly products = new Float64Array(MAX_LAG + 2);
  private readonly peaks = new Float64Array(MAX_LAG + 1);
  private readonly offsets = new Float64Array(MAX_LAG + 1);
  private cursor = 0;
  private previous = 0;
  private energy = 0;
  midi = 0;
  clarity = 0;

  reset(): void {
    this.samples.fill(0);
    this.energies.fill(0);
    this.products.fill(0);
    this.previous = 0;
    this.energy = 0;
    this.cursor = 0;
    this.midi = 0;
    this.clarity = 0;
  }

  /** One 240-sample hop, or the end-aligned recovery history after a gap. */
  push(samples: Float32Array): void {
    for (let i = samples.length % 6; i < samples.length; i += 6) {
      const mean = (samples[i] + samples[i + 1] + samples[i + 2] + samples[i + 3]
        + samples[i + 4] + samples[i + 5]) / 6;
      if (!Number.isFinite(mean)) {
        this.reset();
        return;
      }
      // Pre-emphasis reduces the low-frequency thump at the start of a high note.
      const x = mean - 0.75 * this.previous;
      this.previous = mean;
      const index = this.cursor;
      const oldIndex = (index - WINDOW) & MASK;
      const old = this.samples[oldIndex];
      this.samples[index] = x;
      this.energy += x * x - old * old;
      this.energies[index] = this.energy;
      for (let lag = MIN_LAG - 1; lag <= MAX_LAG + 1; lag++) {
        this.products[lag] += x * this.samples[(index - lag) & MASK] - old * this.samples[(oldIndex - lag) & MASK];
      }
      this.cursor = (index + 1) & MASK;
    }
    this.measure();
  }

  private measure(): void {
    this.midi = 0;
    this.clarity = 0;
    if (this.energy <= 1e-10) return;
    let left = 0;
    let center = 0;
    let best = 0;
    for (let lag = MIN_LAG - 1; lag <= MAX_LAG + 1; lag++) {
      const denominator = this.energy + this.energies[(this.cursor - 1 - lag) & MASK];
      const right = 2 * this.products[lag] / denominator;
      // Interpolate positive local maxima of the normalized square difference function.
      if (lag > MIN_LAG && center > left && center >= right && center > 0) {
        const offset = (right - left) / (2 * (2 * center - left - right));
        const peak = center + 0.25 * offset * (right - left);
        this.peaks[lag - 1] = peak;
        this.offsets[lag - 1] = offset;
        best = Math.max(best, peak);
      } else if (lag > MIN_LAG) {
        this.peaks[lag - 1] = 0;
      }
      left = center;
      center = right;
    }
    if (best < 0.5) return;
    // Prefer the shortest comparable period over its integer multiples.
    for (let lag = MIN_LAG; lag <= MAX_LAG; lag++) {
      if (this.peaks[lag] < 0.94 * best) continue;
      this.midi = 69 + 12 * Math.log2(RATE / (lag + this.offsets[lag]) / 440);
      this.clarity = Math.min(1, this.peaks[lag]);
      return;
    }
  }
}
