import { advance, centsFromTarget, matches, type WrittenNote } from './rules';
import { isStableSample, nextCombo, nextRainbow } from './presentation';

export interface BalloonRun {
  note: WrittenNote;
  styleIndex: number;
  duration: number;
  progress: number;
  rainbow: boolean;
  rainbowOff: number;
  started: boolean;
}

interface SampleResult {
  correct: boolean;
  cents: number | null;
  completed: boolean;
  deflated: boolean;
  rainbow: boolean;
}

export const createRun = (note: WrittenNote, styleIndex: number, duration: number): BalloonRun => ({
  note,
  styleIndex,
  duration,
  progress: 0,
  rainbow: false,
  rainbowOff: 0,
  started: false,
});

export const sampleRun = (
  run: BalloonRun,
  pitch: number | null,
  dt: number,
  transpose: number,
  octaves: boolean,
  hold = false,
): SampleResult => {
  if (hold) {
    return {
      correct: false,
      cents: null,
      completed: false,
      deflated: false,
      rainbow: run.rainbow,
    };
  }
  const correct = matches(pitch, run.note.midi, transpose, octaves);
  const cents = centsFromTarget(pitch, run.note.midi, transpose, octaves);
  const before = run.progress;
  run.progress = advance(run.progress, dt, correct, run.duration);
  if (run.progress > 0) run.started = true;
  const rainbow = nextRainbow(run.rainbow, run.rainbowOff, isStableSample(cents, correct), dt);
  run.rainbow = rainbow.rainbow;
  run.rainbowOff = rainbow.offFor;
  const completed = run.progress >= run.duration;
  const deflated = run.started && before > 0 && run.progress === 0;
  return {
    correct,
    cents,
    completed,
    deflated,
    rainbow: run.rainbow,
  };
};

export const applyCombo = (combo: number, result: SampleResult): number =>
  nextCombo(combo, result.completed, result.deflated);
