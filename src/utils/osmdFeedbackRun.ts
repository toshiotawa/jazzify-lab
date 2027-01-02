import type { ChordOsmdRhythmTarget } from './earTrainingChordOsmd';
import type { OsmdBattleFeedback, OsmdFeedbackTarget } from './osmdBattleFeedback.js';

const PULSE_SEC = 0.1;

type Output = Pick<OsmdBattleFeedback, 'pulse' | 'hit' | 'stop' | 'reset' | 'bind'>;

/** A fresh object per judgment map, even when a seamless loop reuses the same SVG. */
export class OsmdFeedbackRun {
  private readonly bindings: OsmdFeedbackTarget[] = [];
  private output: Output | null = null;
  private next = 0;
  private lastTime = Number.NaN;

  constructor(
    private readonly targets: readonly ChordOsmdRhythmTarget[],
    private readonly runtime: ReadonlyMap<string, { completed: boolean; failed: boolean }>,
    private readonly calibrate: (time: number) => number,
  ) {
    for (const { id, feedbackAttack: attack } of targets) {
      if (!attack) continue;
      this.bindings.push({
        id,
        measureNumber: attack.measureNumber,
        beatStartInMeasure: attack.beatStartInMeasure,
        partIndex: attack.partIndex ?? 0,
        staff: attack.staff ?? 1,
        count: attack.midis.length,
        voice: attack.voice,
      });
    }
  }

  attach(output: Output | null): void {
    this.output?.reset();
    this.output = output;
    if (!output) return;
    output.bind(this.bindings);
    for (const { id } of this.bindings) {
      if (this.runtime.get(id)?.completed) output.hit(id);
    }
  }

  hit(id: string): void {
    if (this.runtime.get(id)?.completed) this.output?.hit(id);
  }

  stop(): void {
    this.output?.stop();
    this.lastTime = Number.NEGATIVE_INFINITY;
  }

  private time(index: number): number {
    return this.calibrate(this.targets[index].targetTimeSec);
  }

  tick(now: number): void {
    const length = this.targets.length;
    // A seek or resume skips elapsed onsets. Never replay an already consumed pulse.
    if (now < this.lastTime || now - this.lastTime > PULSE_SEC
      || (Number.isNaN(this.lastTime) && length && now - this.time(0) > PULSE_SEC)) {
      this.output?.stop();
      let low = this.next;
      let high = length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (this.time(mid) < now) low = mid + 1;
        else high = mid;
      }
      this.next = low;
    }
    this.lastTime = now;
    while (this.next < length) {
      const at = this.time(this.next);
      if (at > now) break;
      const start = this.next++;
      while (this.next < length && this.time(this.next) <= at + 1e-9) this.next++;
      const end = this.next < length ? Math.min(now + PULSE_SEC, this.time(this.next)) : now + PULSE_SEC;
      if (end <= now || !this.output) continue;
      for (let i = start; i < this.next; i++) {
        const target = this.targets[i];
        const state = this.runtime.get(target.id);
        if (target.feedbackAttack && state && !state.completed && !state.failed) {
          this.output.pulse(target.id, (end - now) * 1000);
        }
      }
    }
  }
}
