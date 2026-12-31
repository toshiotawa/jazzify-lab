import {
  CHORD_OSMD_HAMMER_IMPACT_OFFSET_SEC,
  chordOsmdApproachLeadSec,
  chordOsmdHammerLeadSec,
  type ChordOsmdRhythmTarget,
} from '@/utils/earTrainingChordOsmd';

interface LickDemoCursor {
  hammerIndex: number;
  approachIndex: number;
  parryIndex: number;
}

export const createLickDemoCursor = (): LickDemoCursor => ({
  hammerIndex: 0,
  approachIndex: 0,
  parryIndex: 0,
});

export const lickDemoPhraseTimeSec = (elapsedSec: number, loopDurationSec: number): number => {
  if (!(loopDurationSec > 0) || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return 0;
  }
  return elapsedSec % loopDurationSec;
};

export const lickDemoLoopIndex = (elapsedSec: number, loopDurationSec: number): number => {
  if (!(loopDurationSec > 0) || !Number.isFinite(elapsedSec) || elapsedSec < 0) {
    return 0;
  }
  return Math.floor(elapsedSec / loopDurationSec);
};

const lickDemoHammerThrowTimeSec = (
  targetTimeSec: number,
  bpm: number,
  beatsPerMeasure: number,
): number => targetTimeSec - chordOsmdHammerLeadSec(bpm, beatsPerMeasure, 1);

export const lickDemoHammerTravelSec = (
  targetTimeSec: number,
  phraseTimeSec: number,
): number => Math.max(0.12, targetTimeSec + CHORD_OSMD_HAMMER_IMPACT_OFFSET_SEC - phraseTimeSec);

const lickDemoApproachSpawnTimeSec = (targetTimeSec: number, bpm: number): number => (
  targetTimeSec - chordOsmdApproachLeadSec(bpm)
);

/** phraseTimeSec までに新しく投げるハンマーの index を返す。cursor は進める。 */
export const takeDueLickDemoHammers = (
  targets: readonly Pick<ChordOsmdRhythmTarget, 'targetTimeSec'>[],
  phraseTimeSec: number,
  cursor: LickDemoCursor,
  bpm: number,
  beatsPerMeasure: number,
): number[] => {
  const due: number[] = [];
  while (cursor.hammerIndex < targets.length) {
    const target = targets[cursor.hammerIndex];
    if (!target || phraseTimeSec + 1e-9 < lickDemoHammerThrowTimeSec(target.targetTimeSec, bpm, beatsPerMeasure)) {
      break;
    }
    due.push(cursor.hammerIndex);
    cursor.hammerIndex += 1;
  }
  return due;
};

export const takeDueLickDemoApproaches = (
  targets: readonly Pick<ChordOsmdRhythmTarget, 'targetTimeSec'>[],
  phraseTimeSec: number,
  cursor: LickDemoCursor,
  bpm: number,
): number[] => {
  const due: number[] = [];
  while (cursor.approachIndex < targets.length) {
    const target = targets[cursor.approachIndex];
    if (!target || phraseTimeSec + 1e-9 < lickDemoApproachSpawnTimeSec(target.targetTimeSec, bpm)) {
      break;
    }
    due.push(cursor.approachIndex);
    cursor.approachIndex += 1;
  }
  return due;
};

export const takeDueLickDemoParries = (
  targets: readonly Pick<ChordOsmdRhythmTarget, 'targetTimeSec'>[],
  phraseTimeSec: number,
  cursor: LickDemoCursor,
): number[] => {
  const due: number[] = [];
  while (cursor.parryIndex < targets.length) {
    const target = targets[cursor.parryIndex];
    if (!target || phraseTimeSec + 1e-9 < target.targetTimeSec) {
      break;
    }
    due.push(cursor.parryIndex);
    cursor.parryIndex += 1;
  }
  return due;
};
