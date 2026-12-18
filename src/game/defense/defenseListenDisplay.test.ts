import { describe, expect, it } from 'vitest';
import type { DefensePhraseChord, DefensePhraseChordNote } from '@/game/defense/defenseTypes';
import { resolveDefenseListenMeasure } from '@/game/defense/defenseListenDisplay';

const note = (pitchMidi: number, stepIndex?: number): DefensePhraseChordNote => ({
  orderIndex: 0, pitchMidi, pitchClass: pitchMidi % 12,
  noteName: 'C4', staff: 1, stepIndex,
});
const chord = (
  id: string, measureNumber: number, chordName: string, notes: readonly DefensePhraseChordNote[],
): DefensePhraseChord => ({ id, measureNumber, orderIndex: 0, chordName, notes });

describe('Listen score measures', () => {
  it('uses authored bar numbers and shows a missing measure as blank', () => {
    const first = chord('a', 1, 'C', [note(60)]);
    const third = chord('b', 3, 'G', [note(67)]);
    expect(resolveDefenseListenMeasure([first, third], 1)).toBe(first);
    expect(resolveDefenseListenMeasure([first, third], 2)).toBeNull();
    expect(resolveDefenseListenMeasure([first, third], 3)).toBe(third);
  });

  it('lays out multiple rows from the same bar without joining their steps or changing the Play source', () => {
    const left = chord('a', 1, 'C', [note(60, 0), note(64, 0), note(65, 1)]);
    const right = chord('b', 1, 'G', [note(67, 1), note(71, 1)]);
    const combined = resolveDefenseListenMeasure([left, right], 1);
    expect(combined?.notes.map((n) => [n.pitchMidi, n.stepIndex, n.staffChordName ?? null])).toEqual([
      [60, 0, 'C'], [64, 0, null], [65, 1, null], [67, 2, 'G'], [71, 2, null],
    ]);
    expect(right.notes.map((n) => n.stepIndex)).toEqual([1, 1]);
  });
});
