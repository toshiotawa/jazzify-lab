/**
 * Defense mode staff group builder: current chord only (single measure).
 */
import type { ChordVoicingStaffGroup } from '@/components/earTraining/ChordVoicingStaff';
import type { DefenseAnswerLayout, DefensePhraseChord } from '@/game/defense/defenseTypes';
import { getPhraseChordSteps } from '@/utils/phraseChordSteps';

export interface DefenseStaffGroupsResult {
  readonly groups: readonly ChordVoicingStaffGroup[];
  readonly correctPitchClassesByGroupId: ReadonlyMap<string, readonly number[]>;
  readonly activeGroupId: string | null;
}

export function buildDefenseStaffGroups(
  chord: DefensePhraseChord | null,
  correctNoteIndices: ReadonlySet<number>,
  revealedNoteIndices: ReadonlySet<number>,
  targetStepIndex: number,
  showTargetHints: boolean,
  answerLayout?: DefenseAnswerLayout,
): DefenseStaffGroupsResult {
  if (!chord || chord.notes.length === 0) {
    return {
      groups: [],
      correctPitchClassesByGroupId: new Map(),
      activeGroupId: null,
    };
  }

  const { steps } = getPhraseChordSteps(chord.notes);
  const groups: ChordVoicingStaffGroup[] = [];
  const correctPitchClassesByGroupId = new Map<string, readonly number[]>();

  const hasStaffChordNames = chord.notes.some(
    (note) => (note.staffChordName ?? '').trim().length > 0,
  );

  let previousStaffLabel = '';
  let activeGroupId: string | null = null;

  steps.forEach((step, stepPosition) => {
    const groupId = `m0-s${stepPosition}`;
    const stepCorrectPitchClasses: number[] = [];
    let allRevealed = true;
    let stepStaffLabel = '';

    for (const noteIndex of step.noteIndices) {
      const note = chord.notes[noteIndex];
      if (!note) continue;
      const noteStaffLabel = (note.staffChordName ?? '').trim();
      if (noteStaffLabel.length > 0) {
        stepStaffLabel = noteStaffLabel;
      }
      if (correctNoteIndices.has(noteIndex)) {
        stepCorrectPitchClasses.push(note.pitchClass);
      }
      if (!revealedNoteIndices.has(noteIndex)) {
        allRevealed = false;
      }
    }

    let chordLabel = '';
    if (hasStaffChordNames) {
      if (stepStaffLabel.length > 0 && stepStaffLabel !== previousStaffLabel) {
        chordLabel = stepStaffLabel;
        previousStaffLabel = stepStaffLabel;
      }
    } else if (stepPosition === 0) {
      chordLabel = chord.chordName;
    }

    const isTarget = stepPosition === targetStepIndex && showTargetHints;

    if (answerLayout) {
      const orderedIndices = [...step.noteIndices].sort((a, b) => (
        (chord.notes[a]?.pitchMidi ?? 0) - (chord.notes[b]?.pitchMidi ?? 0)
      ));
      const firstPending = orderedIndices.find((noteIndex) => !correctNoteIndices.has(noteIndex));
      orderedIndices.forEach((noteIndex, slot) => {
        const note = chord.notes[noteIndex];
        if (!note) return;
        const id = groupId + '-n' + slot;
        const correct = correctNoteIndices.has(noteIndex);
        const isActive = isTarget && !correct && answerLayout === 'horizontal_ordered' && noteIndex === firstPending;
        if (isActive && activeGroupId == null) activeGroupId = id;
        if (correct) correctPitchClassesByGroupId.set(id, [note.pitchClass]);
        groups.push({
          id,
          chordName: slot === 0 ? chordLabel : '',
          voicing: [note.noteName],
          voicingStaves: [note.staff],
          correctPitchClasses: correct ? [note.pitchClass] : [],
          measureOffset: 0,
          isActive,
          exemptFromFade: revealedNoteIndices.has(noteIndex),
        });
      });
      return;
    }
    if (isTarget) activeGroupId = groupId;

    groups.push({
      id: groupId,
      chordName: chordLabel,
      voicing: step.noteIndices.map((index) => chord.notes[index]?.noteName ?? ''),
      voicingStaves: step.noteIndices.map((index) => chord.notes[index]?.staff ?? 1),
      correctPitchClasses: stepCorrectPitchClasses,
      measureOffset: 0,
      isActive: isTarget,
      exemptFromFade: allRevealed,
    });

    if (stepCorrectPitchClasses.length > 0) {
      correctPitchClassesByGroupId.set(groupId, stepCorrectPitchClasses);
    }
  });

  return {
    groups,
    correctPitchClassesByGroupId,
    activeGroupId,
  };
}
