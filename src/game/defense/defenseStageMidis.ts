import type { DefensePhrase, DefenseStage } from '@/game/defense/defenseTypes';
import {
  collectDefenseVoicingKeyboardMidis,
  isDefenseChordVoicingStage,
} from '@/game/defense/defenseVoicingKeys';

/** Collect all pitch MIDI values from a defense stage's phrases (stable keyboard-fit input). */
export const computeDefenseStageMidis = (phrases: readonly DefensePhrase[]): number[] => {
  const midis: number[] = [];
  for (let p = 0; p < phrases.length; p += 1) {
    const phrase = phrases[p];
    const chords = phrase.chords;
    for (let c = 0; c < chords.length; c += 1) {
      const notes = chords[c].notes;
      for (let n = 0; n < notes.length; n += 1) {
        midis.push(notes[n].pitchMidi);
      }
    }
  }
  return midis;
};

/** Keyboard-fit MIDI: chord-voicing stages use all 12 keys so range stays stable. */
export const computeDefenseKeyboardMidis = (
  stage: DefenseStage,
  phrases: readonly DefensePhrase[],
): number[] => {
  if (stage.questionDrill?.mode === 'tension') {
    // Fixed two-octave chromatic range; neither the candidate subset nor the active answer changes it.
    return [48, 71];
  }
  if (stage.questionDrill?.mode === 'authored') {
    return computeDefenseStageMidis(stage.phrases.slice(0, 1));
  }
  if (isDefenseChordVoicingStage(stage)) {
    return collectDefenseVoicingKeyboardMidis(stage);
  }
  return computeDefenseStageMidis(phrases);
};
