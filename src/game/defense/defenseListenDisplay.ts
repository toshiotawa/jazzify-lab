import type { DefensePhraseChord, DefensePhraseChordNote } from '@/game/defense/defenseTypes';
import { getPhraseChordSteps } from '@/utils/phraseChordSteps';

export interface DefenseListenDisplay {
  readonly cue: 'listen' | 'play';
  readonly measure: number | null;
  readonly countdown: number | null;
}

/**
 * The display follows the authored measure number, not answer-row order. Missing
 * measures are silent; independently registered rows in the same measure are
 * laid out together without merging the last beat of one with the next row.
 */
export const resolveDefenseListenMeasure = (
  chords: readonly DefensePhraseChord[],
  measure: number,
): DefensePhraseChord | null => {
  const rows = chords.filter((chord) => chord.measureNumber === measure);
  const first = rows[0];
  if (rows.length <= 1) return first ?? null;

  const notes: DefensePhraseChordNote[] = [];
  let stepIndex = 0;
  let previousLabel = '';
  for (const row of rows) {
    const steps = getPhraseChordSteps(row.notes).steps;
    const hasPerStepLabels = row.notes.some((note) => Boolean(note.staffChordName?.trim()));
    for (const [index, step] of steps.entries()) {
      const defaultLabel = !hasPerStepLabels && index === 0 ? row.chordName : undefined;
      for (const noteIndex of step.noteIndices) {
        const note = row.notes[noteIndex];
        const label = note.staffChordName || defaultLabel;
        notes.push({
          ...note,
          orderIndex: notes.length,
          stepIndex,
          staffChordName: label === previousLabel ? undefined : label,
        });
        if (label) previousLabel = label;
      }
      stepIndex += 1;
    }
  }
  return { ...first, notes };
};
