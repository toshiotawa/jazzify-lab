import {
  SCALES,
  fingeringMask,
  maskHas,
  type FluteKey,
  type KeyId,
  type Scale,
  type ScaleNote,
} from './rules';

export type Direction = 'up' | 'down';

export interface RainbowRun {
  keys: readonly KeyId[];
  keyIndex: number;
  direction: Direction;
  noteIndex: number;
  score: number;
}

export interface JudgeResult {
  matched: boolean;
  colors: number;
  sparkle: boolean;
  rainbowDone: boolean;
  fromRight: boolean;
}

export const createRun = (keys: readonly KeyId[]): RainbowRun => ({
  keys,
  keyIndex: 0,
  direction: 'up',
  noteIndex: 0,
  score: 0,
});

export const currentScale = (run: RainbowRun): Scale => {
  const id = run.keys[run.keyIndex] ?? 'C';
  return SCALES[id];
};

export const phraseNotes = (run: RainbowRun): readonly ScaleNote[] => {
  const notes = currentScale(run).notes;
  if (run.direction === 'up') return notes;
  return [notes[6], notes[5], notes[4], notes[3], notes[2], notes[1], notes[0]].filter(
    (note): note is ScaleNote => note !== undefined,
  );
};

export const currentNote = (run: RainbowRun): ScaleNote => {
  const note = phraseNotes(run)[run.noteIndex];
  if (!note) throw new Error('note');
  return note;
};

export const colorsFor = (run: RainbowRun): number => {
  if (run.direction === 'up') return Math.min(7, run.noteIndex);
  return Math.min(7, run.noteIndex);
};

const advancePhrase = (run: RainbowRun): { sparkle: boolean; rainbowDone: boolean } => {
  if (run.direction === 'up') {
    if (run.noteIndex < 7) {
      run.noteIndex += 1;
      return { sparkle: false, rainbowDone: false };
    }
    run.score += 1;
    run.direction = 'down';
    run.noteIndex = 0;
    return { sparkle: true, rainbowDone: true };
  }
  if (run.noteIndex < 6) {
    run.noteIndex += 1;
    return { sparkle: false, rainbowDone: false };
  }
  run.score += 1;
  run.direction = 'up';
  run.noteIndex = 0;
  run.keyIndex = (run.keyIndex + 1) % run.keys.length;
  return { sparkle: true, rainbowDone: true };
};

export const judge = (run: RainbowRun, mask: number): JudgeResult => {
  const fromRight = run.direction === 'down';
  const target = fingeringMask(currentNote(run).keys);
  if (mask !== target) {
    return { matched: false, colors: colorsFor(run), sparkle: false, rainbowDone: false, fromRight };
  }
  const colors = Math.min(7, run.noteIndex + 1);
  const outcome = advancePhrase(run);
  return {
    matched: true,
    colors: outcome.rainbowDone ? 7 : colors,
    sparkle: outcome.sparkle,
    rainbowDone: outcome.rainbowDone,
    fromRight,
  };
};

export const resetRun = (run: RainbowRun): void => {
  run.keyIndex = 0;
  run.direction = 'up';
  run.noteIndex = 0;
  run.score = 0;
};

export type GuideTone = 'idle' | 'guide' | 'held' | 'release' | 'matched';

export const guideTone = (target: number, mask: number, key: FluteKey, matched: boolean): GuideTone => {
  const need = maskHas(target, key);
  const pressed = maskHas(mask, key);
  if (matched && need) return 'matched';
  if (need && pressed) return 'held';
  if (need) return 'guide';
  if (pressed) return 'release';
  return 'idle';
};

export const guideTarget = (run: RainbowRun): number => fingeringMask(currentNote(run).keys);
