import { advance, centsFromTarget, matches, type WrittenNote } from './rules';
import { isRainbow, isStableSample, nextCombo } from './presentation';

export interface BalloonRun {
  note: WrittenNote;
  styleIndex: number;
  duration: number;
  progress: number;
  correctSamples: number;
  stableSamples: number;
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
  correctSamples: 0,
  stableSamples: 0,
  started: false,
});

export const sampleRun = (
  run: BalloonRun,
  pitch: number | null,
  dt: number,
  transpose: number,
  octaves: boolean,
): SampleResult => {
  const correct = matches(pitch, run.note.midi, transpose, octaves);
  const cents = centsFromTarget(pitch, run.note.midi, transpose, octaves);
  const before = run.progress;
  run.progress = advance(run.progress, dt, correct, run.duration);
  if (run.progress > 0) run.started = true;
  if (correct) {
    run.correctSamples += 1;
    if (isStableSample(cents, true)) run.stableSamples += 1;
  }
  const completed = run.progress >= run.duration;
  const deflated = run.started && before > 0 && run.progress === 0;
  return {
    correct,
    cents,
    completed,
    deflated,
    rainbow: run.progress > 0.08 && isRainbow(run.correctSamples, run.stableSamples),
  };
};

export const applyCombo = (combo: number, result: SampleResult): number =>
  nextCombo(combo, result.completed, result.deflated);
