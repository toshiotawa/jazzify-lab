import type { EarTrainingPhrase, EarTrainingPhraseChord, EarTrainingRank, EarTrainingStage } from '@/types';
import { transposeChordLabel } from '@/utils/earTrainingPracticeTranspose';
import { ensureMusicXmlDeclaration } from '@/utils/musicXmlMapper';
import {
  buildExpectedPitchCandidates,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import { minIntervalMsForWrittenSpacing } from '@/utils/pitchInput/samePitchRepeatGate';
import { detectMaxStaffLayersFromMusicXml } from '@/utils/earTrainingOsmdMusicXmlStaff';
import {
  musicXmlAccidentalTextToAlter,
  parseVoicingNoteName,
} from '@/utils/voicingMusicXml';

/** chord_osmd ステージ／チュートリアル content.stage の既定値（MusicXML 譜面から判定ターゲットを生成） */
export const EAR_TRAINING_OSMD_SCORE_TARGET_DEFAULTS = {
  show_keyboard_hints_in_battle: true,
  osmd_targets_from_score: true,
} as const;

type EarTrainingOsmdScoreTargetStage = Pick<EarTrainingStage, 'mode' | 'osmd_targets_from_score'>;

/** chord_osmd では MusicXML 譜面ベース判定を既定とする（明示的 false のみ従来の chords タイミング） */
export const earTrainingOsmdUsesScoreTargets = (
  stage: EarTrainingOsmdScoreTargetStage,
): boolean => (
  stage.osmd_targets_from_score === true
  || (stage.mode === 'chord_osmd' && stage.osmd_targets_from_score !== false)
);

/** OSMD ステージ保存用: chord_osmd なら未指定時 true、明示 false は維持 */
export const resolveEarTrainingOsmdTargetsFromScore = (
  stage: EarTrainingOsmdScoreTargetStage,
): boolean | undefined => {
  if (stage.mode !== 'chord_osmd') {
    return stage.osmd_targets_from_score;
  }
  if (stage.osmd_targets_from_score === false) {
    return false;
  }
  return true;
};

/** OSMD リズム耳コピ：ターゲットより早い入力の受付幅（精密モードと同じ 250ms）。 */
export const CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC = 0.25;
/** OSMD リズム耳コピ：ターゲットより遅い入力の受付幅・遅れミス確定（精密モードと同じ 250ms）。 */
export const CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC = 0.25;
/** 音声入力時：推論遅延でイベント到着が遅れてもミス確定 tick まで猶予する秒数。 */
export const VOICE_JUDGMENT_ARRIVAL_GRACE_SEC = 0.25;
/** @deprecated `CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC` を使用 */
export const CHORD_OSMD_JUDGMENT_WINDOW_SEC = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC;
import { OSMD_TIMING_ADJUSTMENT_MS_DEFAULT } from '@/utils/earTrainingOsmdTimingAdjustment';

/** @deprecated ユーザー timingAdjustment のデフォルト (+40ms) と同等。新規コードは timingAdjustment を使用 */
export const CHORD_OSMD_JUDGMENT_OFFSET_SEC = OSMD_TIMING_ADJUSTMENT_MS_DEFAULT / 1000;
/** ターゲット拍の何小節前にハンマー投擲を開始するか（既定 1 小節 = beats_per_measure 拍） */
export const CHORD_OSMD_HAMMER_LEAD_MEASURES_DEFAULT = 1;
/** @deprecated {@link CHORD_OSMD_HAMMER_LEAD_MEASURES_DEFAULT} と beats_per_measure を使用 */
export const CHORD_OSMD_HAMMER_LEAD_BEATS = 4;
/** ターゲット拍の何拍前に OSU! アプローチ円を表示開始するか */
export const CHORD_OSMD_APPROACH_LEAD_BEATS = 1;

export const chordOsmdHammerLeadBeats = (
  beatsPerMeasure: number,
  leadMeasures: number = CHORD_OSMD_HAMMER_LEAD_MEASURES_DEFAULT,
): number => Math.max(1, leadMeasures) * Math.max(1, beatsPerMeasure);

/** BPM・拍子・小節数からハンマー投擲リード秒数を算出 */
export const chordOsmdHammerLeadSec = (
  bpm: number,
  beatsPerMeasure: number = 4,
  leadMeasures: number = CHORD_OSMD_HAMMER_LEAD_MEASURES_DEFAULT,
): number => (60 / Math.max(1, bpm)) * chordOsmdHammerLeadBeats(beatsPerMeasure, leadMeasures);
/** BPM から OSU! アプローチ円リード秒数を算出（1拍前） */
export const chordOsmdApproachLeadSec = (bpm: number): number =>
  (60 / Math.max(1, bpm)) * CHORD_OSMD_APPROACH_LEAD_BEATS;
/** ターゲット時刻からこの秒数後にハンマー着弾・被ダメ演出 */
export const CHORD_OSMD_HAMMER_IMPACT_OFFSET_SEC = 0.3;
/** Finale Layer 4 → MusicXML `<voice>4</voice>` ガイド音符（判定対象外・薄い色表示） */
export const CHORD_OSMD_GUIDE_VOICE = 4;
/** 暗い背景 OSMD バトル用ガイド音符色（灰色・半透明） */
export const CHORD_OSMD_GUIDE_NOTE_COLOR = '#90909066';

export const isPhraseTimeInChordOsmdJudgmentWindow = (
  phraseTimeSec: number,
  judgedTargetTimeSec: number,
  earlySec: number = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
  matchLateGraceSec = 0,
): boolean => {
  const delta = phraseTimeSec - judgedTargetTimeSec;
  return delta >= -earlySec && delta <= lateSec + matchLateGraceSec;
};

/**
 * 鍵盤ヒントをジャスト到達から光らせておく長さ（100ms）。
 * 判定窓とは独立で、手前では光らせない。
 */
export const CHORD_OSMD_VOICING_HINT_DURATION_SEC = 0.1;

/** 鍵盤ヒント点灯範囲：ジャスト（delta 0）から {@link CHORD_OSMD_VOICING_HINT_DURATION_SEC} 後まで。 */
export const isPhraseTimeInChordOsmdVoicingHintWindow = (
  phraseTimeSec: number,
  judgedTargetTimeSec: number,
  durationSec: number = CHORD_OSMD_VOICING_HINT_DURATION_SEC,
): boolean => {
  const delta = phraseTimeSec - judgedTargetTimeSec;
  return delta >= 0 && delta <= durationSec;
};

export const hasChordOsmdJudgmentWindowExpired = (
  phraseTimeSec: number,
  judgedTargetTimeSec: number,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
  arrivalGraceSec = 0,
): boolean => phraseTimeSec > judgedTargetTimeSec + lateSec + arrivalGraceSec;

export interface ChordOsmdExpectedPitchRuntime {
  completed: boolean;
  failed: boolean;
  remainingCounts: ReadonlyMap<number, number>;
}

const pitchClassFromMidi = (midi: number): number => ((Math.round(midi) % 12) + 12) % 12;

interface ChordOsmdSamePitchRepeatContext {
  pendingIndex: number;
  pendingMidi: number;
}

const resolveChordOsmdSamePitchRepeatContext = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  resolveRuntime: (index: number) => ChordOsmdExpectedPitchRuntime | null,
  resolveTargetMidis: (index: number) => readonly number[],
  lateSec: number,
): ChordOsmdSamePitchRepeatContext | null => {
  for (let index = 0; index < targetCount; index += 1) {
    const runtime = resolveRuntime(index);
    if (!runtime || runtime.completed || runtime.failed) {
      continue;
    }
    const judged = resolveJudgedTargetTimeSec(index);
    const delta = phraseTimeSec - judged;
    if (delta > lateSec) {
      continue;
    }
    const targetMidis = resolveTargetMidis(index);
    if (targetMidis.length !== 1) {
      return null;
    }
    if (index === 0) {
      return null;
    }
    const previousRuntime = resolveRuntime(index - 1);
    if (!previousRuntime?.completed) {
      return null;
    }
    const previousMidis = resolveTargetMidis(index - 1);
    if (previousMidis.length !== 1) {
      return null;
    }
    const previousPc = pitchClassFromMidi(previousMidis[0] ?? 0);
    const pendingMidi = targetMidis[0] ?? 0;
    const pendingPc = pitchClassFromMidi(pendingMidi);
    if (previousPc !== pendingPc) {
      return null;
    }
    return { pendingIndex: index, pendingMidi };
  }
  return null;
};

/** 同音 repeat マスク用: 判定窓 [now - late, now + early] の単音だけ。 */
const isSingleNoteTargetInRepeatMaskWindow = (
  index: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  resolveTargetMidis: (index: number) => readonly number[],
  earlySec: number,
  lateSec: number,
): boolean => {
  const judged = resolveJudgedTargetTimeSec(index);
  const delta = phraseTimeSec - judged;
  if (delta < -earlySec || delta > lateSec) {
    return false;
  }
  return resolveTargetMidis(index).length === 1;
};

/** 譜面ベース: 判定窓内の単音ターゲットで前後が同 PC なら repeat マスクを立てる。 */
const resolveChordOsmdRepeatPitchClassMask = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  resolveTargetMidis: (index: number) => readonly number[],
  earlySec: number,
  lateSec: number,
  resolveRuntime?: (index: number) => ChordOsmdExpectedPitchRuntime | null,
): number => {
  let mask = 0;
  for (let index = 0; index < targetCount; index += 1) {
    if (!isSingleNoteTargetInRepeatMaskWindow(
      index,
      phraseTimeSec,
      resolveJudgedTargetTimeSec,
      resolveTargetMidis,
      earlySec,
      lateSec,
    )) {
      continue;
    }
    const pendingMidi = resolveTargetMidis(index)[0] ?? 0;
    const pendingPc = pitchClassFromMidi(pendingMidi);
    const previousSamePc = index > 0
      && resolveTargetMidis(index - 1).length === 1
      && pitchClassFromMidi(resolveTargetMidis(index - 1)[0] ?? 0) === pendingPc;
    const nextSamePc = index + 1 < targetCount
      && resolveTargetMidis(index + 1).length === 1
      && pitchClassFromMidi(resolveTargetMidis(index + 1)[0] ?? 0) === pendingPc;
    if (previousSamePc || nextSamePc) {
      mask |= 1 << pendingPc;
    }
  }
  if (resolveRuntime && resolveTargetMidis) {
    const context = resolveChordOsmdSamePitchRepeatContext(
      targetCount,
      phraseTimeSec,
      resolveJudgedTargetTimeSec,
      resolveRuntime,
      resolveTargetMidis,
      lateSec,
    );
    if (context) {
      const pendingPc = pitchClassFromMidi(context.pendingMidi);
      mask |= 1 << pendingPc;
    }
  }
  return mask;
};

export const isChordOsmdWaitingForSamePitchRepeat = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  resolveRuntime: (index: number) => ChordOsmdExpectedPitchRuntime | null,
  resolveTargetMidis: (index: number) => readonly number[],
  earlySec: number = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
): boolean => (
  resolveChordOsmdRepeatPitchClassMask(
    targetCount,
    phraseTimeSec,
    resolveJudgedTargetTimeSec,
    resolveTargetMidis,
    earlySec,
    lateSec,
    resolveRuntime,
  ) !== 0
);

export const resolveChordOsmdSamePitchRepeatMinIntervalMs = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  resolveRuntime: (index: number) => ChordOsmdExpectedPitchRuntime | null,
  resolveTargetMidis: (index: number) => readonly number[],
  _earlySec: number = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
): number | null => {
  const context = resolveChordOsmdSamePitchRepeatContext(
    targetCount,
    phraseTimeSec,
    resolveJudgedTargetTimeSec,
    resolveRuntime,
    resolveTargetMidis,
    lateSec,
  );
  if (!context) {
    return null;
  }
  const prevSec = resolveJudgedTargetTimeSec(context.pendingIndex - 1);
  const nextSec = resolveJudgedTargetTimeSec(context.pendingIndex);
  return minIntervalMsForWrittenSpacing(prevSec, nextSec);
};

export const collectChordOsmdExpectedPitchCandidates = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  resolveRuntime: (index: number) => ChordOsmdExpectedPitchRuntime | null,
  earlySec: number = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
  resolveTargetMidis?: (index: number) => readonly number[],
): ExpectedPitchCandidates => {
  const midis: number[] = [];
  for (let index = 0; index < targetCount; index += 1) {
    const runtime = resolveRuntime(index);
    if (!runtime || runtime.completed || runtime.failed) {
      continue;
    }
    const judged = resolveJudgedTargetTimeSec(index);
    const delta = phraseTimeSec - judged;
    if (delta < -earlySec) {
      break;
    }
    if (delta > lateSec) {
      continue;
    }
    for (const [midi, count] of runtime.remainingCounts) {
      if (count > 0 && !midis.includes(midi)) {
        midis.push(midi);
      }
    }
  }
  const repeatContext = resolveTargetMidis
    ? resolveChordOsmdSamePitchRepeatContext(
      targetCount,
      phraseTimeSec,
      resolveJudgedTargetTimeSec,
      resolveRuntime,
      resolveTargetMidis,
      lateSec,
    )
    : null;
  if (repeatContext && !midis.includes(repeatContext.pendingMidi)) {
    midis.push(repeatContext.pendingMidi);
  }
  const repeatPitchClassMask = resolveTargetMidis
    ? resolveChordOsmdRepeatPitchClassMask(
      targetCount,
      phraseTimeSec,
      resolveJudgedTargetTimeSec,
      resolveTargetMidis,
      earlySec,
      lateSec,
      resolveRuntime,
    )
    : 0;
  return buildExpectedPitchCandidates(midis, repeatPitchClassMask);
};

export const pickNearestChordOsmdTargetIndex = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  canMatchTarget: (index: number) => boolean,
  earlySec: number = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
  matchLateGraceSec = 0,
): number | null => {
  let bestIndex: number | null = null;
  let bestAbsDelta = Number.POSITIVE_INFINITY;
  for (let index = 0; index < targetCount; index += 1) {
    if (!canMatchTarget(index)) {
      continue;
    }
    const judged = resolveJudgedTargetTimeSec(index);
    const delta = phraseTimeSec - judged;
    if (delta < -earlySec || delta > lateSec + matchLateGraceSec) {
      continue;
    }
    const absDelta = Math.abs(delta);
    if (absDelta < bestAbsDelta) {
      bestAbsDelta = absDelta;
      bestIndex = index;
    }
  }
  return bestIndex;
};

/** 音声入力用: 窓内で消費できる最も古い未判定ターゲット（リズムゲームの earliest 方式）。 */
export const pickEarliestChordOsmdTargetIndex = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  canMatchTarget: (index: number) => boolean,
  earlySec: number = CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  lateSec: number = CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
): number | null => {
  for (let index = 0; index < targetCount; index += 1) {
    if (!canMatchTarget(index)) {
      continue;
    }
    const judged = resolveJudgedTargetTimeSec(index);
    const delta = phraseTimeSec - judged;
    if (delta < -earlySec || delta > lateSec) {
      continue;
    }
    return index;
  }
  return null;
};

export const findNearestPendingChordOsmdTarget = (
  targetCount: number,
  phraseTimeSec: number,
  resolveJudgedTargetTimeSec: (index: number) => number,
  canMatchTarget: (index: number) => boolean,
): { index: number; judgedTargetSec: number; deltaSec: number } | null => {
  let bestIndex: number | null = null;
  let bestJudged = 0;
  let bestAbsDelta = Number.POSITIVE_INFINITY;
  for (let index = 0; index < targetCount; index += 1) {
    if (!canMatchTarget(index)) {
      continue;
    }
    const judged = resolveJudgedTargetTimeSec(index);
    const absDelta = Math.abs(phraseTimeSec - judged);
    if (absDelta < bestAbsDelta) {
      bestAbsDelta = absDelta;
      bestIndex = index;
      bestJudged = judged;
    }
  }
  if (bestIndex === null) {
    return null;
  }
  return {
    index: bestIndex,
    judgedTargetSec: bestJudged,
    deltaSec: phraseTimeSec - bestJudged,
  };
};

const SAME_TARGET_EPSILON_SEC = 0.0005;
const SAME_TARGET_BEAT_EPSILON = 0.0005;
const XML_TIMING_EPSILON = 0.0005;
/** DB の beat_offset と MusicXML 由来 beatStartInMeasure を対応付ける許容（拍、1-indexed） */
const XML_ATTACK_BEAT_MATCH_EPS = 0.01;

const MUSIC_XML_STEP_TO_SEMITONE: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export interface ChordOsmdMusicXmlAttack {
  voice?: number;
  measureNumber: number;
  /** 小節内の拍位置（先頭拍を 1）。四分音符グリッド。 */
  beatStartInMeasure: number;
  midis: readonly number[];
  /** MusicXML `<step>`+`<alter>`/`<accidental>` 由来の音名（オクターブなし）。`midis` と同順。 */
  spellings?: readonly string[];
  partIndex?: number;
  staff?: 1 | 2;
}

/** MusicXML `<harmony>` の出現位置とコード名。 */
export interface ChordOsmdHarmonyEvent {
  measureNumber: number;
  /** 小節内の拍位置（先頭拍を 1）。四分音符グリッド。 */
  beatStartInMeasure: number;
  name: string;
}

/** MusicXML アタック収集オプション。未指定時は voice 4 ガイドのみ除外（従来どおり）。 */
export interface CollectChordOsmdAttacksOptions {
  /** 指定時、この voice のクラスタのみターゲット化 */
  readonly targetVoice?: number;
  /** 指定時、`<harmony>` 出現ごとにコールバック（音符クラスタとは独立） */
  readonly onHarmony?: (event: ChordOsmdHarmonyEvent) => void;
}

/** MusicXML 1 番（verse 1）歌詞の表示タイミング（フレーズ冒頭 0 秒基準・Audio と同じ BPM 換算） */
export interface ChordOsmdLyricEvent {
  targetTimeSec: number;
  measureNumber: number;
  text: string;
}

/** 精密モード譜面歌詞レイヤー用：全 verse + 拍位置付き lyric イベント。 */
export interface ChordOsmdScoreLyricEvent {
  targetTimeSec: number;
  measureNumber: number;
  beatStartInMeasure: number;
  verseNumber: number;
  text: string;
}

export interface ChordOsmdSwingScope {
  partIndex: number;
  staff: 1 | 2;
}

export interface ChordOsmdNoteClusterContext {
  measureNumber: number;
  beatStartInMeasure: number;
  clusterNotes: readonly Element[];
  timing: MusicXmlScoreTimingState;
  /** クラスタ先頭音符の `<duration>`（divisions 単位） */
  durationDivisions: number;
  /** 0-indexed `<part>`。複数パート譜でスイング抑制をパート内に閉じる */
  partIndex: number;
  /** MusicXML `<staff>`。未指定は 1 */
  staff: 1 | 2;
}

interface MusicXmlScoreTimingState {
  divisions: number;
  beats: number;
  beatType: number;
  keyFifths: number;
}

interface ChordOsmdMidiCount {
  midi: number;
  count: number;
}

export interface ChordOsmdRhythmTarget {
  feedbackAttack?: ChordOsmdMusicXmlAttack;
  id: string;
  label: string;
  orderIndex: number;
  targetTimeSec: number;
  measureNumber: number;
  midiCounts: readonly ChordOsmdMidiCount[];
  /** MusicXML 由来の音名（低い MIDI 順・重複なし）。無いときは MIDI→シャープ固定で表示。 */
  noteSpellings?: readonly string[];
}

export type ChordOsmdTargetVisualState = 'idle' | 'active' | 'completed' | 'failed';

interface MusicXmlTimingState {
  divisions: number;
  beats: number;
  beatType: number;
}

interface TimedMusicXmlMarker {
  time: number;
  node: Node;
}

interface TimedStaffNote {
  start: number;
  duration: number;
  staff: 1 | 2;
  note: Element;
}

const isElementNode = (node: Node): node is Element => node.nodeType === 1;

const getDirectChild = (parent: Element, localName: string): Element | null => {
  for (let child = parent.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName === localName) {
      return child;
    }
  }
  return null;
};

const getDirectChildText = (parent: Element, localName: string): string | null => {
  const child = getDirectChild(parent, localName);
  const text = child?.textContent?.trim();
  return text ? text : null;
};

const parsePositiveNumber = (value: string | null): number | null => {
  if (value === null) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const parseStaffNumber = (value: string | null): 1 | 2 | null => {
  if (value === '1') {
    return 1;
  }
  if (value === '2') {
    return 2;
  }
  return null;
};

const staffFromNoteElement = (noteEl: Element): 1 | 2 => (
  parseStaffNumber(getDirectChildText(noteEl, 'staff')) ?? 1
);

const parseNoteVoiceNumber = (noteEl: Element): number | null => {
  const voiceText = getDirectChildText(noteEl, 'voice');
  if (voiceText === null) {
    return null;
  }
  const parsed = Number.parseInt(voiceText, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

/** voice 4 ガイド音符はハンマー・鍵盤ヒント・判定対象外 */
export const isChordOsmdNonTargetVoice = (voice: number | null): boolean => voice === CHORD_OSMD_GUIDE_VOICE;

const measureHasNonStaffNormalizationVoice = (measure: Element): boolean => {
  for (const child of Array.from(measure.childNodes)) {
    if (!isElementNode(child) || child.localName !== 'note') {
      continue;
    }
    const voice = parseNoteVoiceNumber(child);
    if (voice !== null && voice !== 1 && voice !== 2) {
      return true;
    }
  }
  return false;
};

/**
 * 表示用 MusicXML:
 * - voice 4 の pitch に薄い色
 * - 同じ小節に voice 4 pitch（cue）があるとき、voice 1 の rest を `print-object=no`
 *   （尺は残し、コール＆レスポンス聞き小節の全休符と cue の重なりを避ける）
 * 演奏小節の voice 1 pitch は隠さない。precision（voice 4 なし）にも影響しない。
 */
export const applyChordOsmdGuideNoteColors = (xmlText: string): string => {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return xmlText;
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return xmlText;
  }

  let changed = false;
  for (const measure of Array.from(doc.getElementsByTagName('measure'))) {
    const notes: Element[] = [];
    let hasGuidePitch = false;
    for (const child of Array.from(measure.childNodes)) {
      if (!isElementNode(child) || child.localName !== 'note') {
        continue;
      }
      notes.push(child);
      if (parseNoteVoiceNumber(child) === CHORD_OSMD_GUIDE_VOICE && getDirectChild(child, 'pitch')) {
        hasGuidePitch = true;
      }
    }
    for (const note of notes) {
      if (parseNoteVoiceNumber(note) === CHORD_OSMD_GUIDE_VOICE && getDirectChild(note, 'pitch')) {
        if (note.getAttribute('color') !== CHORD_OSMD_GUIDE_NOTE_COLOR) {
          note.setAttribute('color', CHORD_OSMD_GUIDE_NOTE_COLOR);
          changed = true;
        }
      }
      if (
        hasGuidePitch
        && parseNoteVoiceNumber(note) === 1
        && getDirectChild(note, 'rest')
        && note.getAttribute('print-object') !== 'no'
      ) {
        note.setAttribute('print-object', 'no');
        changed = true;
      }
    }
  }

  if (!changed) {
    return ensureMusicXmlDeclaration(xmlText);
  }
  return ensureMusicXmlDeclaration(new XMLSerializer().serializeToString(doc));
};

const setDirectChildText = (doc: Document, parent: Element, localName: string, text: string): void => {
  const existing = getDirectChild(parent, localName);
  if (existing) {
    existing.textContent = text;
    return;
  }
  const child = doc.createElement(localName);
  child.textContent = text;
  parent.appendChild(child);
};

const durationToMusicXmlType = (duration: number, divisions: number): string | null => {
  const ratio = duration / Math.max(1, divisions);
  if (Math.abs(ratio - 4) <= XML_TIMING_EPSILON) {
    return 'whole';
  }
  if (Math.abs(ratio - 2) <= XML_TIMING_EPSILON) {
    return 'half';
  }
  if (Math.abs(ratio - 1) <= XML_TIMING_EPSILON) {
    return 'quarter';
  }
  if (Math.abs(ratio - 0.5) <= XML_TIMING_EPSILON) {
    return 'eighth';
  }
  if (Math.abs(ratio - 0.25) <= XML_TIMING_EPSILON) {
    return '16th';
  }
  return null;
};

const createDurationElement = (doc: Document, duration: number): Element => {
  const durationElement = doc.createElement('duration');
  durationElement.textContent = String(Math.round(duration));
  return durationElement;
};

const createRestNote = (
  doc: Document,
  duration: number,
  voice: 1 | 2,
  staff: 1 | 2,
  divisions: number,
): Element => {
  const note = doc.createElement('note');
  note.appendChild(doc.createElement('rest'));
  note.appendChild(createDurationElement(doc, duration));
  const voiceElement = doc.createElement('voice');
  voiceElement.textContent = String(voice);
  note.appendChild(voiceElement);
  const noteType = durationToMusicXmlType(duration, divisions);
  if (noteType) {
    const typeElement = doc.createElement('type');
    typeElement.textContent = noteType;
    note.appendChild(typeElement);
  }
  const staffElement = doc.createElement('staff');
  staffElement.textContent = String(staff);
  note.appendChild(staffElement);
  return note;
};

const createBackup = (doc: Document, duration: number): Element => {
  const backup = doc.createElement('backup');
  backup.appendChild(createDurationElement(doc, duration));
  return backup;
};

const cloneTimedNote = (doc: Document, source: Element, voice: 1 | 2, staff: 1 | 2): Element => {
  const note = source.cloneNode(true);
  if (!isElementNode(note)) {
    return source;
  }
  setDirectChildText(doc, note, 'voice', String(voice));
  setDirectChildText(doc, note, 'staff', String(staff));
  return note;
};

const readMeasureTiming = (
  measure: Element,
  previous: MusicXmlTimingState,
): MusicXmlTimingState => {
  const attributes = getDirectChild(measure, 'attributes');
  if (!attributes) {
    return previous;
  }
  const divisions = parsePositiveNumber(getDirectChildText(attributes, 'divisions')) ?? previous.divisions;
  const time = getDirectChild(attributes, 'time');
  const beats = time ? parsePositiveNumber(getDirectChildText(time, 'beats')) ?? previous.beats : previous.beats;
  const beatType = time
    ? parsePositiveNumber(getDirectChildText(time, 'beat-type')) ?? previous.beatType
    : previous.beatType;
  return { divisions, beats, beatType };
};

const normalizeMeasureToExplicitTwoStaffVoices = (
  doc: Document,
  measure: Element,
  timing: MusicXmlTimingState,
): boolean => {
  if (measureHasNonStaffNormalizationVoice(measure)) {
    return false;
  }

  if (measure.getElementsByTagName('backup').length > 0 || measure.getElementsByTagName('forward').length > 0) {
    return false;
  }

  const timedNotes: TimedStaffNote[] = [];
  const markers: TimedMusicXmlMarker[] = [];
  let time = 0;
  let hasUnsupportedNote = false;

  for (const child of Array.from(measure.childNodes)) {
    if (!isElementNode(child)) {
      continue;
    }

    if (child.localName !== 'note') {
      markers.push({ time, node: child.cloneNode(true) });
      continue;
    }

    if (getDirectChild(child, 'chord') || getDirectChild(child, 'grace')) {
      hasUnsupportedNote = true;
      break;
    }

    const duration = parsePositiveNumber(getDirectChildText(child, 'duration'));
    const staff = parseStaffNumber(getDirectChildText(child, 'staff'));
    if (duration === null || staff === null) {
      hasUnsupportedNote = true;
      break;
    }

    timedNotes.push({
      start: time,
      duration,
      staff,
      note: child,
    });
    time += duration;
  }

  if (hasUnsupportedNote || timedNotes.length === 0) {
    return false;
  }

  const hasTreble = timedNotes.some(note => note.staff === 1);
  const hasBass = timedNotes.some(note => note.staff === 2);
  if (!hasTreble || !hasBass) {
    return false;
  }

  const hasStaffSwitch = timedNotes.some((note, index) => index > 0 && note.staff !== timedNotes[index - 1].staff);
  if (!hasStaffSwitch) {
    return false;
  }

  const expectedMeasureDuration = timing.divisions * timing.beats * (4 / timing.beatType);
  const measureDuration = Math.max(time, expectedMeasureDuration);
  if (!Number.isFinite(measureDuration) || measureDuration <= 0) {
    return false;
  }

  while (measure.firstChild) {
    measure.removeChild(measure.firstChild);
  }

  const inlineMarkers = markers.filter(marker => marker.time < measureDuration - XML_TIMING_EPSILON);
  const endMarkers = markers.filter(marker => marker.time >= measureDuration - XML_TIMING_EPSILON);
  let markerIndex = 0;

  const appendInlineMarkersUpTo = (targetTime: number): void => {
    while (
      markerIndex < inlineMarkers.length
      && inlineMarkers[markerIndex].time <= targetTime + XML_TIMING_EPSILON
    ) {
      measure.appendChild(inlineMarkers[markerIndex].node);
      markerIndex += 1;
    }
  };

  const appendRest = (duration: number, voice: 1 | 2, staff: 1 | 2): void => {
    if (duration <= XML_TIMING_EPSILON) {
      return;
    }
    measure.appendChild(createRestNote(doc, duration, voice, staff, timing.divisions));
  };

  const appendStaffVoice = (staff: 1 | 2, withMarkers: boolean): void => {
    const staffNotes = timedNotes.filter(note => note.staff === staff);
    let cursor = 0;
    for (const note of staffNotes) {
      if (withMarkers) {
        while (
          markerIndex < inlineMarkers.length
          && inlineMarkers[markerIndex].time < note.start - XML_TIMING_EPSILON
        ) {
          const marker = inlineMarkers[markerIndex];
          appendRest(marker.time - cursor, staff, staff);
          cursor = marker.time;
          measure.appendChild(marker.node);
          markerIndex += 1;
        }
        appendInlineMarkersUpTo(note.start);
      }
      appendRest(note.start - cursor, staff, staff);
      measure.appendChild(cloneTimedNote(doc, note.note, staff, staff));
      cursor = note.start + note.duration;
    }
    if (withMarkers) {
      while (markerIndex < inlineMarkers.length) {
        const marker = inlineMarkers[markerIndex];
        appendRest(marker.time - cursor, staff, staff);
        cursor = marker.time;
        measure.appendChild(marker.node);
        markerIndex += 1;
      }
    }
    appendRest(measureDuration - cursor, staff, staff);
  };

  appendStaffVoice(1, true);
  measure.appendChild(createBackup(doc, measureDuration));
  appendStaffVoice(2, false);
  for (const marker of endMarkers) {
    measure.appendChild(marker.node);
  }
  return true;
};

const MUSIC_XML_TENTHS_PER_STAFF_LINE = 40;

/**
 * `<staff-layout><staff-distance>`（段間）を OSMD `BetweenStaffDistance`（staff 高さ単位）へ換算。
 * 2 段目 layout（number="2"）を優先し、無ければ最初の staff-distance を使う。
 */
export const readBetweenStaffDistanceStaffHeightsFromMusicXml = (
  musicXmlText: string,
): number | null => {
  const twoStaffMatch = musicXmlText.match(
    /<staff-layout\b[^>]*\bnumber="2"[^>]*>[\s\S]*?<staff-distance>(\d+(?:\.\d+)?)<\/staff-distance>/,
  );
  const fallbackMatch = twoStaffMatch ?? musicXmlText.match(
    /<staff-layout>[\s\S]*?<staff-distance>(\d+(?:\.\d+)?)<\/staff-distance>/,
  );
  if (!fallbackMatch) {
    return null;
  }
  const tenths = Number.parseFloat(fallbackMatch[1]);
  if (!Number.isFinite(tenths) || tenths <= 0) {
    return null;
  }
  return tenths / MUSIC_XML_TENTHS_PER_STAFF_LINE;
};

/** `<harmony>` の並べ替えは MusicXML の時間位置を壊すため行わない。交互 staff の単一 voice のみ正規化する。 */
export const normalizeChordOsmdMusicXml = (xmlText: string): string => {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return xmlText;
  }

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return xmlText;
  }

  let changed = false;
  let timing: MusicXmlTimingState = { divisions: 1, beats: 4, beatType: 4 };
  for (const measure of Array.from(doc.getElementsByTagName('measure'))) {
    timing = readMeasureTiming(measure, timing);
    changed = normalizeMeasureToExplicitTwoStaffVoices(doc, measure, timing) || changed;
  }

  if (!changed) {
    return ensureMusicXmlDeclaration(xmlText);
  }
  return ensureMusicXmlDeclaration(new XMLSerializer().serializeToString(doc));
};

/** 抜粋譜の通し番号をフレーズ内の連番に直し、表示と判定の基準を揃える。 */
export const osmdBattlePhraseXml = (text: string): string => {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const parts = Array.from(doc.getElementsByTagName('part'));
  let changed = false;
  for (const part of parts.length ? parts : [doc]) {
    const measures = Array.from(part.getElementsByTagName('measure'));
    measures.forEach((measure, index) => {
      const number = String(index + 1);
      if (measure.getAttribute('number') === number) return;
      measure.setAttribute('number', number);
      changed = true;
    });
  }
  return ensureMusicXmlDeclaration(changed ? new XMLSerializer().serializeToString(doc) : text);
};

const parseMusicXmlMeasureNumber = (measure: Element, ordinalOneBased: number): number => {
  const raw = measure.getAttribute('number')?.trim();
  if (raw) {
    const match = /^(\d+)/.exec(raw);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return ordinalOneBased;
};

const readScoreTimingFromAttributes = (
  attributes: Element,
  previous: MusicXmlScoreTimingState,
): MusicXmlScoreTimingState => {
  let { divisions, beats, beatType, keyFifths } = previous;
  const divText = getDirectChildText(attributes, 'divisions');
  if (divText) {
    const d = parsePositiveNumber(divText);
    if (d !== null) {
      divisions = d;
    }
  }
  const timeEl = getDirectChild(attributes, 'time');
  if (timeEl) {
    const bt = parsePositiveNumber(getDirectChildText(timeEl, 'beats'));
    const bty = parsePositiveNumber(getDirectChildText(timeEl, 'beat-type'));
    if (bt !== null) {
      beats = bt;
    }
    if (bty !== null) {
      beatType = bty;
    }
  }
  const keyEl = getDirectChild(attributes, 'key');
  if (keyEl) {
    const fifthsText = getDirectChildText(keyEl, 'fifths');
    if (fifthsText !== null && fifthsText !== '') {
      const k = Number.parseInt(fifthsText, 10);
      if (Number.isFinite(k)) {
        keyFifths = k;
      }
    }
  }
  return { divisions, beats, beatType, keyFifths };
};

/** `<tie type="stop"/>` または `<notations>` 直下の `<tied type="stop"/>`。誤検出回避のため直接子のみ走査。 */
const noteHasTieStop = (noteEl: Element): boolean => {
  for (let child = noteEl.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName === 'tie' && child.getAttribute('type') === 'stop') {
      return true;
    }
    if (child.localName === 'notations') {
      for (let ne = child.firstElementChild; ne; ne = ne.nextElementSibling) {
        if (ne.localName === 'tied' && ne.getAttribute('type') === 'stop') {
          return true;
        }
      }
    }
  }
  return false;
};

const resolveMusicXmlPitchAlter = (pitch: Element, noteEl: Element): number => {
  const alterText = getDirectChildText(pitch, 'alter');
  if (alterText !== null && alterText !== '') {
    const parsedAlter = Number.parseInt(alterText, 10);
    if (Number.isFinite(parsedAlter)) {
      return parsedAlter;
    }
  }
  const accidentalText = getDirectChildText(noteEl, 'accidental');
  if (accidentalText !== null && accidentalText !== '') {
    const fromAccidental = musicXmlAccidentalTextToAlter(accidentalText);
    if (fromAccidental !== null) {
      return fromAccidental;
    }
  }
  return 0;
};

/** MusicXML の step + alter をオクターブなし音名にする（例: B + -1 → Bb）。 */
const formatMusicXmlPitchClassSpelling = (step: string, alter: number): string => {
  const normalized = step.trim().toUpperCase();
  if (normalized.length !== 1) {
    return normalized;
  }
  if (!Number.isFinite(alter) || alter === 0) {
    return normalized;
  }
  if (alter > 0) {
    return `${normalized}${'#'.repeat(Math.min(2, Math.trunc(alter)))}`;
  }
  return `${normalized}${'b'.repeat(Math.min(2, Math.trunc(-alter)))}`;
};

const noteElementToPitchClassSpelling = (noteEl: Element): string | null => {
  const pitch = getDirectChild(noteEl, 'pitch');
  if (!pitch) {
    return null;
  }
  const stepRaw = getDirectChildText(pitch, 'step');
  const step = stepRaw?.trim().toUpperCase();
  if (!step || step.length !== 1) {
    return null;
  }
  if (MUSIC_XML_STEP_TO_SEMITONE[step] === undefined) {
    return null;
  }
  const alter = resolveMusicXmlPitchAlter(pitch, noteEl);
  return formatMusicXmlPitchClassSpelling(step, alter);
};

const noteElementToMidi = (noteEl: Element, _keyFifths: number): number | null => {
  const pitch = getDirectChild(noteEl, 'pitch');
  if (!pitch) {
    return null;
  }
  const stepRaw = getDirectChildText(pitch, 'step');
  const step = stepRaw?.trim();
  if (!step || step.length !== 1) {
    return null;
  }
  const semitoneBase = MUSIC_XML_STEP_TO_SEMITONE[step];
  if (semitoneBase === undefined) {
    return null;
  }
  const octaveText = getDirectChildText(pitch, 'octave');
  if (!octaveText) {
    return null;
  }
  const octave = Number.parseInt(octaveText, 10);
  if (!Number.isFinite(octave)) {
    return null;
  }
  const alter = resolveMusicXmlPitchAlter(pitch, noteEl);
  return (octave + 1) * 12 + semitoneBase + alter;
};

/** アタック内 midis/spellings から、低い MIDI 順の重複なし音名を作る。 */
const uniqueChordOsmdAttackSpellings = (
  midis: readonly number[],
  spellings?: readonly string[] | null,
): string[] => {
  if (!spellings || spellings.length === 0) {
    return [];
  }
  const byMidi = new Map<number, string>();
  const n = Math.min(midis.length, spellings.length);
  for (let i = 0; i < n; i += 1) {
    const midi = Math.round(midis[i]);
    const spelling = spellings[i]?.trim();
    if (!Number.isFinite(midi) || !spelling || byMidi.has(midi)) {
      continue;
    }
    byMidi.set(midi, spelling);
  }
  return Array.from(byMidi.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, spelling]) => spelling);
};

const selectMusicXmlMeasures = (doc: Document): Element[] => {
  const fromParts = Array.from(doc.querySelectorAll('part > measure'));
  if (fromParts.length > 0) {
    return fromParts;
  }
  return Array.from(doc.getElementsByTagName('measure'));
};

const selectDirectChildMeasures = (parent: Element): Element[] => {
  const measures: Element[] = [];
  for (const child of Array.from(parent.childNodes)) {
    if (isElementNode(child) && child.localName === 'measure') {
      measures.push(child);
    }
  }
  return measures;
};

/** `number` 未指定・空・1 の lyric のみ 1 番として扱う（MusicXML 既定）。 */
const lyricElementIsVerseOne = (lyricEl: Element): boolean => {
  const raw = lyricEl.getAttribute('number')?.trim();
  return raw === undefined || raw === '' || raw === '1';
};

/** lyric の `number` 属性を verse 番号に（未指定・空は 1）。 */
const parseVerseNumberFromLyricElement = (lyricEl: Element): number => {
  const raw = lyricEl.getAttribute('number')?.trim();
  if (raw === undefined || raw === '') {
    return 1;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

/** lyric 直接子の `<text>` / `<el/>` から表示用歌詞文字列を組み立てる（改行を保持）。 */
const mergeLyricTextFromLyricElement = (lyricEl: Element): string => {
  let buffer = '';
  for (let lc = lyricEl.firstElementChild; lc; lc = lc.nextElementSibling) {
    if (lc.localName === 'text') {
      buffer += lc.textContent ?? '';
    } else if (lc.localName === 'el') {
      buffer += '\n';
    }
  }
  return buffer.replace(/\r\n/g, '\n').trim();
};

/** 後方互換エイリアス */
const mergeVerseOneLyricTextFromLyricElement = mergeLyricTextFromLyricElement;

/** ノート直下の全 `<lyric>` を verse 番号付きで収集。 */
const allVersesLyricTextsFromNote = (
  noteEl: Element,
): Array<{ verseNumber: number; text: string }> => {
  const results: Array<{ verseNumber: number; text: string }> = [];
  for (let child = noteEl.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName !== 'lyric') {
      continue;
    }
    const merged = mergeLyricTextFromLyricElement(child);
    if (merged.length > 0) {
      results.push({
        verseNumber: parseVerseNumberFromLyricElement(child),
        text: merged,
      });
    }
  }
  return results;
};

/** 空の `<lyric/>`（extend stop 等）も含めてクラスタ内の全 verse を列挙。 */
const allLyricVersesFromNote = (
  noteEl: Element,
): Array<{ verseNumber: number; text: string }> => {
  const results: Array<{ verseNumber: number; text: string }> = [];
  for (let child = noteEl.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName !== 'lyric') {
      continue;
    }
    results.push({
      verseNumber: parseVerseNumberFromLyricElement(child),
      text: mergeLyricTextFromLyricElement(child),
    });
  }
  return results;
};

const allVersesLyricTextsFromCluster = (
  clusterNotes: readonly Element[],
): Array<{ verseNumber: number; text: string }> => {
  const byVerse = new Map<number, string>();
  for (const noteEl of clusterNotes) {
    for (const entry of allVersesLyricTextsFromNote(noteEl)) {
      if (!byVerse.has(entry.verseNumber)) {
        byVerse.set(entry.verseNumber, entry.text);
      }
    }
  }
  return Array.from(byVerse.entries()).map(([verseNumber, text]) => ({ verseNumber, text }));
};

const allLyricVersesFromCluster = (
  clusterNotes: readonly Element[],
): Array<{ verseNumber: number; text: string }> => {
  const byVerse = new Map<number, string>();
  for (const noteEl of clusterNotes) {
    for (const entry of allLyricVersesFromNote(noteEl)) {
      if (!byVerse.has(entry.verseNumber)) {
        byVerse.set(entry.verseNumber, entry.text);
      }
    }
  }
  return Array.from(byVerse.entries()).map(([verseNumber, text]) => ({ verseNumber, text }));
};

const noteHasLyricElements = (noteEl: Element): boolean => {
  for (let child = noteEl.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName === 'lyric') {
      return true;
    }
  }
  return false;
};

/**
 * MusicXML の 1 番歌詞のみ、音符クラスタ先頭から次の変化まで同じ文面としてイベント化。
 */
export const collectChordOsmdMusicXmlLyrics = (
  musicXmlText: string,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): ChordOsmdLyricEvent[] => {
  const lyrics: ChordOsmdLyricEvent[] = [];
  let lastText: string | null = null;
  for (const event of collectChordOsmdScoreLyricEvents(musicXmlText, bpm, beatsPerMeasure, isSwing)) {
    if (event.verseNumber !== 1 || event.text === lastText) {
      continue;
    }
    lastText = event.text;
    lyrics.push({
      targetTimeSec: event.targetTimeSec,
      measureNumber: event.measureNumber,
      text: event.text,
    });
  }
  return lyrics;
};

/** スウィング8分: 表拍 = 2/3, 裏拍 = 1/3 */
export const CHORD_OSMD_SWING_LONG_EIGHTH_RATIO = 2 / 3;

const STRAIGHT_BEAT_FRACTION_EPS = 1e-6;

const straightBeatGlobalKey = (measureNumber: number, beatWhole: number): string => (
  `${measureNumber}:${beatWhole}`
);

const straightBeatPartStaffKey = (
  partIndex: number,
  staff: 1 | 2,
  measureNumber: number,
  beatWhole: number,
): string => `${partIndex}:${staff}:${measureNumber}:${beatWhole}`;

/** 16分など 0/0.5 以外のオンセットを含む拍はスイングしない（`${measureNumber}:${beatWhole}` とパート/譜表キー） */
export const collectChordOsmdStraightBeatKeys = (
  musicXmlText: string,
): ReadonlySet<string> => {
  const straightKeys = new Set<string>();
  forEachChordOsmdNoteCluster(musicXmlText, ({ measureNumber, beatStartInMeasure, partIndex, staff }) => {
    const rawBeatIndex = Math.max(0, beatStartInMeasure - 1);
    const beatWhole = Math.floor(rawBeatIndex + STRAIGHT_BEAT_FRACTION_EPS);
    const fraction = rawBeatIndex - beatWhole;
    const onStraightGrid =
      Math.abs(fraction) <= STRAIGHT_BEAT_FRACTION_EPS
      || Math.abs(fraction - 0.5) <= STRAIGHT_BEAT_FRACTION_EPS;
    if (!onStraightGrid) {
      straightKeys.add(straightBeatGlobalKey(measureNumber, beatWhole));
      straightKeys.add(straightBeatPartStaffKey(partIndex, staff, measureNumber, beatWhole));
    }
  });
  return straightKeys;
};

const isStraightBeatKey = (
  straightBeatKeys: ReadonlySet<string> | undefined,
  measureNumber: number,
  rawBeatIndex: number,
  swingScope?: ChordOsmdSwingScope,
): boolean => {
  if (!straightBeatKeys || straightBeatKeys.size === 0) {
    return false;
  }
  const beatWhole = Math.floor(rawBeatIndex + STRAIGHT_BEAT_FRACTION_EPS);
  if (swingScope) {
    return straightBeatKeys.has(
      straightBeatPartStaffKey(swingScope.partIndex, swingScope.staff, measureNumber, beatWhole),
    );
  }
  return straightBeatKeys.has(straightBeatGlobalKey(measureNumber, beatWhole));
};

const applyChordOsmdSwingToBeatIndex = (beatIndex: number): number => {
  const beatWhole = Math.floor(beatIndex + STRAIGHT_BEAT_FRACTION_EPS);
  const fraction = beatIndex - beatWhole;
  if (Math.abs(fraction - 0.5) < STRAIGHT_BEAT_FRACTION_EPS) {
    return beatWhole + CHORD_OSMD_SWING_LONG_EIGHTH_RATIO;
  }
  return beatIndex;
};

const chordOsmdLyricTargetTimeSec = (
  measureNumber: number,
  beatStartInMeasure: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
  straightBeatKeys?: ReadonlySet<string>,
  swingScope?: ChordOsmdSwingScope,
): number => {
  const beatDurationSec = 60 / Math.max(1, bpm);
  const bpmSafe = Math.max(1, beatsPerMeasure);
  const measureIndex = Math.max(0, Math.trunc(measureNumber) - 1);
  const rawBeatIndex = Math.max(0, beatStartInMeasure - 1);
  const beatIndex = isSwing && !isStraightBeatKey(straightBeatKeys, measureNumber, rawBeatIndex, swingScope)
    ? applyChordOsmdSwingToBeatIndex(rawBeatIndex)
    : rawBeatIndex;
  return (measureIndex * bpmSafe + beatIndex) * beatDurationSec;
};

/** 小節・拍（1-indexed）から phrase タイムライン秒へ（even / swing 共通） */
export const chordOsmdTargetTimeSecFromMeasureBeat = chordOsmdLyricTargetTimeSec;

/** MusicXML 音符要素 → MIDI（タイ stop 判定は呼び出し側で行う） */
export const parseMusicXmlNoteElementToMidi = noteElementToMidi;

/** `<tie type="stop"/>` / `<tied type="stop"/>` */
export const musicXmlNoteHasTieStop = noteHasTieStop;

export const chordOsmdBeatToTargetTimeSec = chordOsmdLyricTargetTimeSec;

const stepAlterToHarmonyName = (step: string, alter: number): string => {
  if (alter > 0) {
    return `${step}${'#'.repeat(alter)}`;
  }
  if (alter < 0) {
    return `${step}${'b'.repeat(Math.abs(alter))}`;
  }
  return step;
};

const getHarmonyNameFromElement = (harmony: Element): string => {
  const rootEl = getDirectChild(harmony, 'root');
  const rootStep = rootEl ? getDirectChildText(rootEl, 'root-step') ?? 'C' : 'C';
  const rootAlterRaw = rootEl ? getDirectChildText(rootEl, 'root-alter') ?? '0' : '0';
  const rootAlter = Number(rootAlterRaw);
  const kindEl = getDirectChild(harmony, 'kind');
  const kindText = kindEl?.getAttribute('text')?.trim()
    || kindEl?.textContent?.trim()
    || '';
  const bassEl = getDirectChild(harmony, 'bass');
  const bassStep = bassEl ? getDirectChildText(bassEl, 'bass-step') : null;
  const bassAlterRaw = bassEl ? getDirectChildText(bassEl, 'bass-alter') ?? '0' : '0';
  const bassAlter = Number(bassAlterRaw);
  const rootName = stepAlterToHarmonyName(rootStep, Number.isFinite(rootAlter) ? rootAlter : 0);

  if (!bassStep) {
    return `${rootName}${kindText}`.trim();
  }

  const bassName = stepAlterToHarmonyName(bassStep, Number.isFinite(bassAlter) ? bassAlter : 0);
  return `${rootName}${kindText}/${bassName}`.trim();
};

/**
 * ピッチを持つ音符クラスタ（先頭＋`<chord/>`）ごとにコールバック。`collectChordOsmdMusicXmlAttacks` と同一走査。
 */
export const forEachChordOsmdNoteCluster = (
  musicXmlText: string,
  onCluster: (ctx: ChordOsmdNoteClusterContext) => void,
  options?: CollectChordOsmdAttacksOptions,
): void => {
  const targetVoice = options?.targetVoice;
  const onHarmony = options?.onHarmony;
  if (typeof DOMParser === 'undefined') {
    return;
  }
  const doc = new DOMParser().parseFromString(musicXmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return;
  }

  const walkMeasures = (measures: readonly Element[], partIndex: number): void => {
    let timing: MusicXmlScoreTimingState = {
      divisions: 1,
      beats: 4,
      beatType: 4,
      keyFifths: 0,
    };

    for (let measureIndex = 0; measureIndex < measures.length; measureIndex += 1) {
    const measure = measures[measureIndex];
    const measureNumber = parseMusicXmlMeasureNumber(measure, measureIndex + 1);
    let currentTime = 0;
    const children = Array.from(measure.children);
    let ci = 0;
    while (ci < children.length) {
      const child = children[ci];
      if (!isElementNode(child)) {
        ci += 1;
        continue;
      }
      if (child.localName === 'attributes') {
        timing = readScoreTimingFromAttributes(child, timing);
        ci += 1;
        continue;
      }
      if (child.localName === 'backup') {
        const dur = parsePositiveNumber(getDirectChildText(child, 'duration'));
        if (dur !== null) {
          currentTime -= dur;
        }
        ci += 1;
        continue;
      }
      if (child.localName === 'forward') {
        const dur = parsePositiveNumber(getDirectChildText(child, 'duration'));
        if (dur !== null) {
          currentTime += dur;
        }
        ci += 1;
        continue;
      }
      if (child.localName === 'harmony') {
        if (onHarmony) {
          const divisions = Math.max(1, timing.divisions);
          const quartersFromMeasureStart = currentTime / divisions;
          const beatStartInMeasure = quartersFromMeasureStart + 1;
          onHarmony({
            measureNumber,
            beatStartInMeasure,
            name: getHarmonyNameFromElement(child),
          });
        }
        ci += 1;
        continue;
      }
      if (child.localName !== 'note') {
        ci += 1;
        continue;
      }

      const noteEl = child;
      if (getDirectChild(noteEl, 'grace')) {
        ci += 1;
        continue;
      }

      const duration = parsePositiveNumber(getDirectChildText(noteEl, 'duration'));
      if (duration === null) {
        ci += 1;
        continue;
      }

      if (getDirectChild(noteEl, 'rest')) {
        if (noteHasLyricElements(noteEl)) {
          const divisions = Math.max(1, timing.divisions);
          const quartersFromMeasureStart = currentTime / divisions;
          const beatStartInMeasure = quartersFromMeasureStart + 1;
          onCluster({
            measureNumber,
            beatStartInMeasure,
            clusterNotes: [noteEl],
            timing,
            durationDivisions: duration,
            partIndex,
            staff: staffFromNoteElement(noteEl),
          });
        }
        currentTime += duration;
        ci += 1;
        continue;
      }

      const pitch = getDirectChild(noteEl, 'pitch');
      if (!pitch) {
        ci += 1;
        continue;
      }

      if (getDirectChild(noteEl, 'chord')) {
        ci += 1;
        continue;
      }

      const headStopTied = noteHasTieStop(noteEl);
      const clusterNotes: Element[] = [noteEl];
      const clusterDur = duration;
      let ni = ci + 1;
      while (ni < children.length) {
        const next = children[ni];
        if (!isElementNode(next) || next.localName !== 'note') {
          break;
        }
        if (getDirectChild(next, 'grace')) {
          break;
        }
        if (!getDirectChild(next, 'chord')) {
          break;
        }
        if (getDirectChild(next, 'rest')) {
          break;
        }
        const nextPitch = getDirectChild(next, 'pitch');
        if (!nextPitch) {
          break;
        }
        clusterNotes.push(next);
        ni += 1;
      }

      const noteVoice = parseNoteVoiceNumber(noteEl);
      if (targetVoice !== undefined) {
        if (noteVoice !== targetVoice) {
          currentTime += clusterDur;
          ci = ni;
          continue;
        }
      } else if (isChordOsmdNonTargetVoice(noteVoice)) {
        currentTime += clusterDur;
        ci = ni;
        continue;
      }

      const divisions = Math.max(1, timing.divisions);
      const quartersFromMeasureStart = currentTime / divisions;
      const beatStartInMeasure = quartersFromMeasureStart + 1;

      onCluster({
        measureNumber,
        beatStartInMeasure,
        clusterNotes,
        timing,
        durationDivisions: clusterDur,
        partIndex,
        staff: staffFromNoteElement(noteEl),
      });

      currentTime += clusterDur;
      ci = ni;
    }
    }
  };

  const parts = Array.from(doc.getElementsByTagName('part'));
  if (parts.length === 0) {
    walkMeasures(selectMusicXmlMeasures(doc), 0);
    return;
  }
  for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
    const part = parts[partIndex];
    if (!part) {
      continue;
    }
    walkMeasures(selectDirectChildMeasures(part), partIndex);
  }
};

/** `<part>` の数。`<score-part>` は数えない。読めないときは null。 */
export const countMusicXmlParts = (musicXmlText: string): number | null => {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(musicXmlText, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return null;
  return doc.getElementsByTagName('part').length;
};

/** 単譜表（part 1 かつ段数 1）のときだけオクターブを無視する。大譜表・多パート・読めない譜面は一致を要求。 */
export const musicXmlIgnoresOctave = (musicXmlText: string): boolean => {
  const partCount = countMusicXmlParts(musicXmlText);
  if (partCount === null || partCount >= 2) return false;
  return detectMaxStaffLayersFromMusicXml(musicXmlText) === 1;
};

/** MusicXML から「同時発音のクラスタ」単位で MIDI を収集（`<chord/>`・`<backup>`・タイ続き `tie/tied type="stop"` を考慮）。OSMD 判定の正とする。 */
export const collectChordOsmdMusicXmlAttacks = (
  musicXmlText: string,
  options?: CollectChordOsmdAttacksOptions,
): ChordOsmdMusicXmlAttack[] => {
  const attacks: ChordOsmdMusicXmlAttack[] = [];
  forEachChordOsmdNoteCluster(musicXmlText, ({
    measureNumber,
    beatStartInMeasure,
    clusterNotes,
    timing,
    partIndex,
    staff,
  }) => {
    const clusterMidis: number[] = [];
    const clusterSpellings: string[] = [];
    const pushNote = (noteEl: Element): void => {
      if (!getDirectChild(noteEl, 'pitch') || noteHasTieStop(noteEl)) {
        return;
      }
      const midi = noteElementToMidi(noteEl, timing.keyFifths);
      if (midi === null) {
        return;
      }
      clusterMidis.push(midi);
      clusterSpellings.push(noteElementToPitchClassSpelling(noteEl) ?? '');
    };
    const head = clusterNotes[0];
    if (head) {
      pushNote(head);
    }
    for (let i = 1; i < clusterNotes.length; i += 1) {
      pushNote(clusterNotes[i]);
    }
    if (clusterMidis.length > 0) {
      attacks.push({
        measureNumber,
        beatStartInMeasure,
        voice: head ? parseNoteVoiceNumber(head) ?? 1 : 1,
        midis: clusterMidis,
        spellings: clusterSpellings,
        partIndex,
        staff,
      });
    }
  }, options);
  return attacks;
};

/** MusicXML から `<harmony>` 出現を measure + beat + コード名で収集。 */
export const collectChordOsmdHarmonyEvents = (
  musicXmlText: string,
): ChordOsmdHarmonyEvent[] => {
  const events: ChordOsmdHarmonyEvent[] = [];
  forEachChordOsmdNoteCluster(
    musicXmlText,
    () => undefined,
    {
      onHarmony: (event) => {
        events.push(event);
      },
    },
  );
  return events;
};

const verseOneLyricTextFromNote = (noteEl: Element): string | null => {
  for (let child = noteEl.firstElementChild; child; child = child.nextElementSibling) {
    if (child.localName !== 'lyric' || !lyricElementIsVerseOne(child)) {
      continue;
    }
    const merged = mergeVerseOneLyricTextFromLyricElement(child);
    if (merged.length > 0) {
      return merged;
    }
  }
  return null;
};

const verseOneLyricTextFromCluster = (clusterNotes: readonly Element[]): string | null => {
  for (const noteEl of clusterNotes) {
    const t = verseOneLyricTextFromNote(noteEl);
    if (t !== null) {
      return t;
    }
  }
  return null;
};

/**
 * MusicXML の全 verse 歌詞を音符クラスタ単位でイベント化（精密モード譜面レイヤー用）。
 */
export const collectChordOsmdScoreLyricEvents = (
  musicXmlText: string,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): ChordOsmdScoreLyricEvent[] => {
  const straightBeatKeys = isSwing ? collectChordOsmdStraightBeatKeys(musicXmlText) : undefined;
  const events: ChordOsmdScoreLyricEvent[] = [];
  const lastTextByVerse = new Map<number, string>();
  forEachChordOsmdNoteCluster(musicXmlText, ({
    measureNumber,
    beatStartInMeasure,
    clusterNotes,
    partIndex,
    staff,
  }) => {
    const allVersesInCluster = allLyricVersesFromCluster(clusterNotes);
    if (allVersesInCluster.length === 0) {
      return;
    }
    const versesPresent = new Set(allVersesInCluster.map((entry) => entry.verseNumber));
    const maxPresentVerse = allVersesInCluster.reduce(
      (max, entry) => Math.max(max, entry.verseNumber),
      0,
    );
    let hasChange = false;
    for (const { verseNumber, text } of allVersesInCluster) {
      const lastText = lastTextByVerse.get(verseNumber) ?? null;
      if (text.length > 0) {
        if (text !== lastText) {
          hasChange = true;
        }
      } else if (lastText !== null) {
        hasChange = true;
      }
    }
    for (const [verseNumber, text] of lastTextByVerse) {
      if (text.length > 0 && verseNumber > maxPresentVerse && !versesPresent.has(verseNumber)) {
        hasChange = true;
      }
    }
    if (!hasChange) {
      return;
    }
    const nextState = new Map(lastTextByVerse);
    for (const { verseNumber, text } of allVersesInCluster) {
      if (text.length > 0) {
        nextState.set(verseNumber, text);
      } else {
        nextState.delete(verseNumber);
      }
    }
    for (const verseNumber of nextState.keys()) {
      if (verseNumber > maxPresentVerse && !versesPresent.has(verseNumber)) {
        nextState.delete(verseNumber);
      }
    }
    const targetTimeSec = chordOsmdLyricTargetTimeSec(
      measureNumber,
      beatStartInMeasure,
      bpm,
      beatsPerMeasure,
      isSwing,
      straightBeatKeys,
      { partIndex, staff },
    );
    for (const [verseNumber, text] of nextState) {
      if (text.length > 0) {
        events.push({
          targetTimeSec,
          measureNumber,
          beatStartInMeasure,
          verseNumber,
          text,
        });
      }
    }
    lastTextByVerse.clear();
    for (const [verseNumber, text] of nextState) {
      lastTextByVerse.set(verseNumber, text);
    }
  });
  events.sort((a, b) => {
    if (a.targetTimeSec !== b.targetTimeSec) {
      return a.targetTimeSec - b.targetTimeSec;
    }
    if (a.measureNumber !== b.measureNumber) {
      return a.measureNumber - b.measureNumber;
    }
    if (a.beatStartInMeasure !== b.beatStartInMeasure) {
      return a.beatStartInMeasure - b.beatStartInMeasure;
    }
    return a.verseNumber - b.verseNumber;
  });
  return events;
};
export const joinScoreLyricVerseTexts = (
  events: readonly Pick<ChordOsmdScoreLyricEvent, 'verseNumber' | 'text'>[],
): string => (
  events
    .slice()
    .sort((a, b) => a.verseNumber - b.verseNumber)
    .map((event) => event.text.trim())
    .filter((text) => text.length > 0)
    .join('\n')
);

export const resolveActiveScoreLyricTextAtTime = (
  events: readonly ChordOsmdScoreLyricEvent[],
  phraseTimeSec: number,
  calibrateTargetTimeSec: (targetTimeSec: number) => number,
): string => {
  let bestTime = Number.NEGATIVE_INFINITY;
  for (const lyric of events) {
    const time = calibrateTargetTimeSec(lyric.targetTimeSec);
    if (time > phraseTimeSec + 1e-9) {
      break;
    }
    if (time > bestTime + 1e-9) {
      bestTime = time;
    }
  }
  if (!Number.isFinite(bestTime)) {
    return '';
  }
  const batch = events.filter(
    (lyric) => Math.abs(calibrateTargetTimeSec(lyric.targetTimeSec) - bestTime) < 1e-9,
  );
  return joinScoreLyricVerseTexts(batch);
};

const mergeMidisFromXmlAttacks = (
  attacks: readonly ChordOsmdMusicXmlAttack[],
  measureNumber: number,
  beatOffset: number,
): Map<number, number> | null => {
  const merged = new Map<number, number>();
  let matched = false;
  for (const attack of attacks) {
    if (attack.measureNumber !== measureNumber) {
      continue;
    }
    if (Math.abs(attack.beatStartInMeasure - beatOffset) >= XML_ATTACK_BEAT_MATCH_EPS) {
      continue;
    }
    matched = true;
    for (const midi of attack.midis) {
      merged.set(midi, (merged.get(midi) ?? 0) + 1);
    }
  }
  if (!matched || merged.size === 0) {
    return null;
  }
  return merged;
};

const mergeSpellingsFromXmlAttacks = (
  attacks: readonly ChordOsmdMusicXmlAttack[],
  measureNumber: number,
  beatOffset: number,
): Map<number, string> | null => {
  const byMidi = new Map<number, string>();
  let matched = false;
  for (const attack of attacks) {
    if (attack.measureNumber !== measureNumber) {
      continue;
    }
    if (Math.abs(attack.beatStartInMeasure - beatOffset) >= XML_ATTACK_BEAT_MATCH_EPS) {
      continue;
    }
    matched = true;
    const spellings = attack.spellings;
    if (!spellings || spellings.length === 0) {
      continue;
    }
    const n = Math.min(attack.midis.length, spellings.length);
    for (let i = 0; i < n; i += 1) {
      const midi = Math.round(attack.midis[i]);
      const spelling = spellings[i]?.trim();
      if (!Number.isFinite(midi) || !spelling || byMidi.has(midi)) {
        continue;
      }
      byMidi.set(midi, spelling);
    }
  }
  if (!matched || byMidi.size === 0) {
    return null;
  }
  return byMidi;
};

const chordStartTimeSec = (
  chord: EarTrainingPhraseChord,
  beatDurationSec: number,
  beatsPerMeasure: number,
): number => {
  if (typeof chord.start_time_sec === 'number' && Number.isFinite(chord.start_time_sec)) {
    return Math.max(0, chord.start_time_sec);
  }

  if (
    typeof chord.measure_number === 'number'
    && Number.isFinite(chord.measure_number)
    && typeof chord.beat_offset === 'number'
    && Number.isFinite(chord.beat_offset)
  ) {
    const measureIndex = Math.max(0, Math.trunc(chord.measure_number) - 1);
    const beatIndex = Math.max(0, chord.beat_offset - 1);
    return (measureIndex * Math.max(1, beatsPerMeasure) + beatIndex) * beatDurationSec;
  }

  return Math.max(0, chord.order_index) * beatDurationSec;
};

const chordMeasureNumber = (
  chord: EarTrainingPhraseChord,
  targetTimeSec: number,
  beatDurationSec: number,
  beatsPerMeasure: number,
): number => {
  if (typeof chord.measure_number === 'number' && Number.isFinite(chord.measure_number)) {
    return Math.max(1, Math.trunc(chord.measure_number));
  }
  const measureDurationSec = beatDurationSec * Math.max(1, beatsPerMeasure);
  return measureDurationSec > 0
    ? Math.floor(targetTimeSec / measureDurationSec) + 1
    : 1;
};

const chordBeatOffset = (chord: EarTrainingPhraseChord): number | null => {
  if (typeof chord.beat_offset !== 'number' || !Number.isFinite(chord.beat_offset)) {
    return null;
  }
  return chord.beat_offset;
};

const chordItemsAreSameTiming = (
  a: { targetTimeSec: number; measureNumber: number; beatOffset: number | null },
  b: { targetTimeSec: number; measureNumber: number; beatOffset: number | null },
): boolean => {
  if (a.measureNumber !== b.measureNumber) {
    return false;
  }
  if (Math.abs(a.targetTimeSec - b.targetTimeSec) <= SAME_TARGET_EPSILON_SEC) {
    return true;
  }
  return a.beatOffset !== null
    && b.beatOffset !== null
    && Math.abs(a.beatOffset - b.beatOffset) <= SAME_TARGET_BEAT_EPSILON;
};

const noteNameToMidi = (noteName: string): number | null => {
  const trimmed = noteName.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return parseVoicingNoteName(trimmed).midi;
  } catch {
    return null;
  }
};

const addMidiCounts = (
  counts: Map<number, number>,
  voicing: readonly string[] | null | undefined,
): void => {
  for (const noteName of voicing ?? []) {
    const midi = noteNameToMidi(noteName);
    if (midi !== null) {
      counts.set(midi, (counts.get(midi) ?? 0) + 1);
    }
  }
};

export const midiCountArray = (counts: ReadonlyMap<number, number>): ChordOsmdMidiCount[] => (
  Array.from(counts, ([midi, count]) => ({ midi, count }))
    .filter(item => item.count > 0)
    .sort((a, b) => a.midi - b.midi)
);

export const buildPlayableMeasureLabels = (
  chords: readonly EarTrainingPhraseChord[],
  transposeOffset = 0,
): Map<number, string> => {
  const labels = new Map<number, string>();
  for (const chord of chords) {
    if (chord.input_disabled === true) {
      continue;
    }
    if (typeof chord.measure_number !== 'number' || !Number.isFinite(chord.measure_number)) {
      continue;
    }
    const measureNumber = Math.max(1, Math.trunc(chord.measure_number));
    if (!labels.has(measureNumber)) {
      labels.set(measureNumber, transposeChordLabel(chord.chord_name, transposeOffset));
    }
  }
  return labels;
};

export const buildPlayableMeasures = (chords: readonly EarTrainingPhraseChord[]): Set<number> => {
  const measures = new Set<number>();
  for (const chord of chords) {
    if (chord.input_disabled === true) {
      continue;
    }
    if (typeof chord.measure_number !== 'number' || !Number.isFinite(chord.measure_number)) {
      continue;
    }
    measures.add(Math.max(1, Math.trunc(chord.measure_number)));
  }
  return measures;
};

export const buildDisabledMeasures = (chords: readonly EarTrainingPhraseChord[]): Set<number> => {
  const measures = new Set<number>();
  for (const chord of chords) {
    if (chord.input_disabled !== true) {
      continue;
    }
    if (typeof chord.measure_number !== 'number' || !Number.isFinite(chord.measure_number)) {
      continue;
    }
    measures.add(Math.max(1, Math.trunc(chord.measure_number)));
  }
  return measures;
};

const attackMidiCounts = (midis: readonly number[]): Map<number, number> => {
  const counts = new Map<number, number>();
  for (const midi of midis) {
    counts.set(midi, (counts.get(midi) ?? 0) + 1);
  }
  return counts;
};

const scoreTargetId = (measureNumber: number, beatStartInMeasure: number): string => (
  `score:${measureNumber}:${beatStartInMeasure.toFixed(4)}`
);

/** MIDI / 絶対時刻から小節番号を推定（譜面スクロール用） */
export const chordOsmdMeasureNumberFromTimeSec = (
  startSec: number,
  bpm: number,
  beatsPerMeasure: number,
): number => {
  const beatDurationSec = 60 / Math.max(1, bpm);
  const measureDurationSec = beatDurationSec * Math.max(1, beatsPerMeasure);
  if (!(measureDurationSec > 0) || !Number.isFinite(startSec)) {
    return 1;
  }
  return Math.max(1, Math.floor(Math.max(0, startSec) / measureDurationSec + SAME_TARGET_EPSILON_SEC) + 1);
};

export interface ChordOsmdMidiNoteLike {
  midi: number;
  startSec: number;
}

/**
 * MIDI 由来ノーツを同一 startSec クラスタにまとめ、OSMD リズムターゲットにする。
 * fromScore でない／attacks が空のときのフォールバック。正本統一時は {@link buildCanonicalPhraseNotes} を優先。
 */
export const buildChordOsmdRhythmTargetsFromMidiNotes = (
  notes: readonly ChordOsmdMidiNoteLike[],
  bpm: number,
  beatsPerMeasure: number,
  measureLabels?: ReadonlyMap<number, string>,
): ChordOsmdRhythmTarget[] => {
  if (notes.length === 0) {
    return [];
  }

  const sorted = notes
    .filter(note => Number.isFinite(note.midi) && Number.isFinite(note.startSec))
    .slice()
    .sort((a, b) => {
      if (Math.abs(a.startSec - b.startSec) > SAME_TARGET_EPSILON_SEC) {
        return a.startSec - b.startSec;
      }
      return a.midi - b.midi;
    });

  if (sorted.length === 0) {
    return [];
  }

  const clusters: Array<{ startSec: number; counts: Map<number, number> }> = [];
  for (const note of sorted) {
    const midi = Math.round(note.midi);
    const last = clusters[clusters.length - 1];
    if (last && Math.abs(last.startSec - note.startSec) <= SAME_TARGET_EPSILON_SEC) {
      last.counts.set(midi, (last.counts.get(midi) ?? 0) + 1);
      continue;
    }
    clusters.push({
      startSec: note.startSec,
      counts: new Map([[midi, 1]]),
    });
  }

  return clusters.map((cluster, orderIndex) => {
    const measureNumber = chordOsmdMeasureNumberFromTimeSec(
      cluster.startSec,
      bpm,
      beatsPerMeasure,
    );
    return {
      id: `midi:${cluster.startSec.toFixed(4)}`,
      label: measureLabels?.get(measureNumber) ?? '—',
      orderIndex,
      targetTimeSec: cluster.startSec,
      measureNumber,
      midiCounts: midiCountArray(cluster.counts),
    };
  });
};

const buildChordOsmdRhythmTargetsFromScore = (
  phrase: EarTrainingPhrase,
  bpm: number,
  beatsPerMeasure: number,
  attacks: readonly ChordOsmdMusicXmlAttack[],
  transposeOffset = 0,
  isSwing = false,
  straightBeatKeys?: ReadonlySet<string>,
): ChordOsmdRhythmTarget[] => {
  const chords = phrase.chords ?? [];
  const playableMeasures = buildPlayableMeasures(chords);
  const disabledMeasures = buildDisabledMeasures(chords);
  const measureLabels = buildPlayableMeasureLabels(chords, transposeOffset);
  if (attacks.length === 0) {
    return [];
  }
  const useAllScoreMeasures = playableMeasures.size === 0 && disabledMeasures.size === 0;

  const attackSwingScope = (attack: ChordOsmdMusicXmlAttack): ChordOsmdSwingScope | undefined => (
    attack.partIndex === undefined
      ? undefined
      : { partIndex: attack.partIndex, staff: attack.staff ?? 1 }
  );

  const sortedAttacks = attacks
    .filter(attack => {
      if (useAllScoreMeasures) {
        return true;
      }
      if (playableMeasures.size === 0) {
        return false;
      }
      return playableMeasures.has(attack.measureNumber);
    })
    .sort((a, b) => {
      const timeA = chordOsmdLyricTargetTimeSec(
        a.measureNumber,
        a.beatStartInMeasure,
        bpm,
        beatsPerMeasure,
        isSwing,
        straightBeatKeys,
        attackSwingScope(a),
      );
      const timeB = chordOsmdLyricTargetTimeSec(
        b.measureNumber,
        b.beatStartInMeasure,
        bpm,
        beatsPerMeasure,
        isSwing,
        straightBeatKeys,
        attackSwingScope(b),
      );
      if (Math.abs(timeA - timeB) > SAME_TARGET_EPSILON_SEC) {
        return timeA - timeB;
      }
      if (a.measureNumber !== b.measureNumber) {
        return a.measureNumber - b.measureNumber;
      }
      return a.beatStartInMeasure - b.beatStartInMeasure;
    });

  return sortedAttacks.map((attack, orderIndex) => {
    const targetTimeSec = chordOsmdLyricTargetTimeSec(
      attack.measureNumber,
      attack.beatStartInMeasure,
      bpm,
      beatsPerMeasure,
      isSwing,
      straightBeatKeys,
      attackSwingScope(attack),
    );
    const noteSpellings = uniqueChordOsmdAttackSpellings(attack.midis, attack.spellings);
    return {
      feedbackAttack: attack,
      id: `${scoreTargetId(attack.measureNumber, attack.beatStartInMeasure)}:${orderIndex}`,
      label: measureLabels.get(attack.measureNumber) ?? '—',
      orderIndex,
      targetTimeSec,
      measureNumber: attack.measureNumber,
      midiCounts: midiCountArray(attackMidiCounts(attack.midis)),
      ...(noteSpellings.length > 0 ? { noteSpellings } : {}),
    };
  });
};

export const buildChordOsmdRhythmTargets = (
  phrase: EarTrainingPhrase | undefined,
  bpm: number,
  beatsPerMeasure: number,
  attacks?: readonly ChordOsmdMusicXmlAttack[] | null,
  fromScore = false,
  transposeOffset = 0,
  midiNotes?: readonly ChordOsmdMidiNoteLike[] | null,
  isSwing = false,
  musicXmlText?: string,
): ChordOsmdRhythmTarget[] => {
  if (!phrase) {
    return [];
  }

  const straightBeatKeys = isSwing && musicXmlText
    ? collectChordOsmdStraightBeatKeys(musicXmlText)
    : undefined;

  if (fromScore && attacks && attacks.length > 0) {
    return buildChordOsmdRhythmTargetsFromScore(
      phrase,
      bpm,
      beatsPerMeasure,
      attacks,
      transposeOffset,
      isSwing,
      straightBeatKeys,
    );
  }

  // Keep only a unique XML cluster with identical pitches. Never derive a
  // score position from the MIDI clock or pick an arbitrary staff.
  const byMeasure = new Map<number, ChordOsmdMusicXmlAttack[]>();
  for (const attack of attacks ?? []) {
    const group = byMeasure.get(attack.measureNumber);
    if (group) group.push(attack);
    else byMeasure.set(attack.measureNumber, [attack]);
  }
  const disabled = buildDisabledMeasures(phrase.chords ?? []);
  const attachAttack = (target: ChordOsmdRhythmTarget, beat?: number | null): void => {
    if (beat === null || disabled.has(target.measureNumber)) return;
    let match: ChordOsmdMusicXmlAttack | undefined;
    for (const attack of byMeasure.get(target.measureNumber) ?? []) {
      if (beat !== undefined) {
        if (Math.abs(attack.beatStartInMeasure - beat) >= XML_ATTACK_BEAT_MATCH_EPS) continue;
      } else {
        const time = chordOsmdBeatToTargetTimeSec(
          attack.measureNumber, attack.beatStartInMeasure, bpm, beatsPerMeasure,
          isSwing, straightBeatKeys, { partIndex: attack.partIndex ?? 0, staff: attack.staff ?? 1 },
        );
        if (Math.abs(time - target.targetTimeSec) > SAME_TARGET_EPSILON_SEC) continue;
      }
      const counts = attackMidiCounts(attack.midis);
      if (counts.size !== target.midiCounts.length
        || !target.midiCounts.every(item => counts.get(item.midi) === item.count)) continue;
      if (match) return;
      match = attack;
    }
    if (match) target.feedbackAttack = match;
  };

  if (midiNotes && midiNotes.length > 0) {
    const measureLabels = buildPlayableMeasureLabels(phrase.chords ?? [], transposeOffset);
    const fromMidi = buildChordOsmdRhythmTargetsFromMidiNotes(
      midiNotes,
      bpm,
      beatsPerMeasure,
      measureLabels,
    );
    if (fromMidi.length > 0) {
      for (const target of fromMidi) attachAttack(target);
      return fromMidi;
    }
  }

  const chords = phrase.chords ?? [];
  if (chords.length === 0) {
    return [];
  }

  const beatDurationSec = 60 / Math.max(1, bpm);
  const sorted = chords
    .map(chord => {
      const targetTimeSec = chordStartTimeSec(chord, beatDurationSec, beatsPerMeasure);
      const measureNumber = chordMeasureNumber(chord, targetTimeSec, beatDurationSec, beatsPerMeasure);
      const beatOffset = chordBeatOffset(chord);
      return { chord, targetTimeSec, measureNumber, beatOffset };
    })
    .sort((a, b) => {
      if (Math.abs(a.targetTimeSec - b.targetTimeSec) > SAME_TARGET_EPSILON_SEC) {
        return a.targetTimeSec - b.targetTimeSec;
      }
      return a.chord.order_index - b.chord.order_index;
    });

  const targets: Array<ChordOsmdRhythmTarget & {
    beatOffset: number | null;
    mutableCounts: Map<number, number>;
    mutableSpellings: Map<number, string>;
  }> = [];
  for (const item of sorted) {
    const counts = new Map<number, number>();
    const spellingsByMidi = new Map<number, string>();
    addMidiCounts(counts, item.chord.voicing);
    if (attacks && attacks.length > 0 && item.beatOffset !== null) {
      const xmlCounts = mergeMidisFromXmlAttacks(attacks, item.measureNumber, item.beatOffset);
      if (xmlCounts) {
        counts.clear();
        xmlCounts.forEach((count, midi) => {
          counts.set(midi, count);
        });
        const xmlSpellings = mergeSpellingsFromXmlAttacks(attacks, item.measureNumber, item.beatOffset);
        if (xmlSpellings) {
          xmlSpellings.forEach((spelling, midi) => {
            spellingsByMidi.set(midi, spelling);
          });
        }
      }
    }
    if (counts.size === 0) {
      continue;
    }

    const last = targets[targets.length - 1];
    const transposedChordName = transposeChordLabel(item.chord.chord_name, transposeOffset);
    if (
      last
      && chordItemsAreSameTiming(last, item)
    ) {
      if (!last.label.split(' / ').includes(transposedChordName)) {
        last.label = `${last.label} / ${transposedChordName}`;
      }
      counts.forEach((count, midi) => {
        last.mutableCounts.set(midi, (last.mutableCounts.get(midi) ?? 0) + count);
      });
      spellingsByMidi.forEach((spelling, midi) => {
        if (!last.mutableSpellings.has(midi)) {
          last.mutableSpellings.set(midi, spelling);
        }
      });
      last.midiCounts = midiCountArray(last.mutableCounts);
      const mergedSpellings = Array.from(last.mutableSpellings.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, spelling]) => spelling);
      last.noteSpellings = mergedSpellings.length > 0 ? mergedSpellings : undefined;
      continue;
    }

    const noteSpellings = Array.from(spellingsByMidi.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, spelling]) => spelling);
    targets.push({
      id: item.chord.id,
      label: transposedChordName,
      orderIndex: item.chord.order_index,
      targetTimeSec: item.targetTimeSec,
      measureNumber: item.measureNumber,
      beatOffset: item.beatOffset,
      midiCounts: midiCountArray(counts),
      ...(noteSpellings.length > 0 ? { noteSpellings } : {}),
      mutableCounts: counts,
      mutableSpellings: spellingsByMidi,
    });
  }

  for (const target of targets) attachAttack(target, target.beatOffset);
  return targets.map(({
    beatOffset: _beatOffset,
    mutableCounts: _mutableCounts,
    mutableSpellings: _mutableSpellings,
    ...target
  }) => target);
};

export const createChordOsmdRemainingCounts = (
  target: ChordOsmdRhythmTarget,
): Map<number, number> => (
  new Map(target.midiCounts.map(item => [item.midi, item.count]))
);

export const findConsumableMidiInRemainingCounts = (
  remainingCounts: ReadonlyMap<number, number>,
  midi: number,
  allowPitchClass = false,
): number | null => {
  const rounded = Math.round(midi);
  if ((remainingCounts.get(rounded) ?? 0) > 0) {
    return rounded;
  }
  if (!allowPitchClass) {
    return null;
  }
  const inputPc = ((rounded % 12) + 12) % 12;
  for (const [targetMidi, count] of remainingCounts) {
    if (count > 0 && ((targetMidi % 12) + 12) % 12 === inputPc) {
      return targetMidi;
    }
  }
  return null;
};

export const chordOsmdTargetCanConsumeInput = (
  remainingCounts: ReadonlyMap<number, number>,
  midi: number,
  allowPitchClass = false,
): boolean => findConsumableMidiInRemainingCounts(remainingCounts, midi, allowPitchClass) !== null;

export const consumeChordOsmdMidi = (
  remainingCounts: ReadonlyMap<number, number>,
  midi: number,
  allowPitchClass = false,
): Map<number, number> | null => {
  const consumable = findConsumableMidiInRemainingCounts(remainingCounts, midi, allowPitchClass);
  if (consumable === null) {
    return null;
  }
  const current = remainingCounts.get(consumable) ?? 0;
  if (current <= 0) {
    return null;
  }
  const next = new Map(remainingCounts);
  next.set(consumable, current - 1);
  return next;
};

export const chordOsmdTargetIsComplete = (
  remainingCounts: ReadonlyMap<number, number>,
): boolean => {
  for (const count of remainingCounts.values()) {
    if (count > 0) {
      return false;
    }
  }
  return true;
};

export const chordOsmdRankForAccuracy = (accuracy: number): EarTrainingRank => {
  if (accuracy >= 0.98) {
    return 'Perfect';
  }
  if (accuracy >= 0.8) {
    return 'Great';
  }
  if (accuracy >= 0.4) {
    return 'Good';
  }
  return 'Fail';
};

export const getChordOsmdTargetNoteCount = (target: ChordOsmdRhythmTarget): number => (
  target.midiCounts.reduce((sum, item) => sum + item.count, 0)
);

export const getChordOsmdTotalNoteCount = (
  targets: readonly ChordOsmdRhythmTarget[],
): number => (
  targets.reduce((sum, target) => sum + getChordOsmdTargetNoteCount(target), 0)
);

export interface ChordOsmdRuntimeRemainingCounts {
  readonly remainingCounts: ReadonlyMap<number, number>;
}

export const chordOsmdNoteHitRatio = (
  targets: readonly ChordOsmdRhythmTarget[],
  runtimeByTargetId: ReadonlyMap<string, ChordOsmdRuntimeRemainingCounts>,
): number => {
  let expected = 0;
  let remaining = 0;
  for (const target of targets) {
    const targetExpected = getChordOsmdTargetNoteCount(target);
    expected += targetExpected;
    const state = runtimeByTargetId.get(target.id);
    if (state) {
      for (const count of state.remainingCounts.values()) {
        remaining += count;
      }
    } else {
      remaining += targetExpected;
    }
  }
  if (expected <= 0) {
    return 1;
  }
  return (expected - remaining) / expected;
};

export const findFirstIncompleteChordOsmdTarget = (
  targets: readonly ChordOsmdRhythmTarget[],
  isIncomplete: (targetId: string) => boolean,
): ChordOsmdRhythmTarget | null => {
  for (const target of targets) {
    if (isIncomplete(target.id)) {
      return target;
    }
  }
  return null;
};

export const areAllChordOsmdTargetsCompleted = (
  targets: readonly ChordOsmdRhythmTarget[],
  isCompleted: (targetId: string) => boolean,
): boolean => (
  targets.length > 0 && targets.every(target => isCompleted(target.id))
);

/** 同一小節内で最後に判定されるターゲットか（小節最終音符のフィニッシュモーション用）。 */
export const isLastChordOsmdTargetInMeasure = (
  targets: readonly ChordOsmdRhythmTarget[],
  target: ChordOsmdRhythmTarget,
): boolean => {
  let latestTimeSec = target.targetTimeSec;
  let latestOrderIndex = target.orderIndex;
  for (const candidate of targets) {
    if (candidate.measureNumber !== target.measureNumber) {
      continue;
    }
    if (candidate.targetTimeSec > latestTimeSec + 1e-9) {
      latestTimeSec = candidate.targetTimeSec;
      latestOrderIndex = candidate.orderIndex;
      continue;
    }
    if (
      Math.abs(candidate.targetTimeSec - latestTimeSec) <= 1e-9
      && candidate.orderIndex > latestOrderIndex
    ) {
      latestOrderIndex = candidate.orderIndex;
    }
  }
  return (
    Math.abs(target.targetTimeSec - latestTimeSec) <= 1e-9
    && target.orderIndex === latestOrderIndex
  );
};

export const resolveChordOsmdParrySpanFinishMeasure = (
  anchorMeasureNumber: number,
  spanMeasures: number,
): number => anchorMeasureNumber + Math.max(1, spanMeasures);

export interface ChordOsmdParrySpanAnchor {
  id: string;
  measureNumber: number;
  targetTimeSec: number;
  orderIndex: number;
}

export const toChordOsmdParrySpanAnchor = (
  target: ChordOsmdRhythmTarget,
): ChordOsmdParrySpanAnchor => ({
  id: target.id,
  measureNumber: target.measureNumber,
  targetTimeSec: target.targetTimeSec,
  orderIndex: target.orderIndex,
});

const chordOsmdBeatEndSec = (
  measureNumber: number,
  beatStartInMeasure: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): number => (
  beatStartInMeasure < beatsPerMeasure
    ? chordOsmdLyricTargetTimeSec(
      measureNumber,
      beatStartInMeasure + 1,
      bpm,
      beatsPerMeasure,
      isSwing,
    )
    : chordOsmdLyricTargetTimeSec(
      measureNumber + 1,
      1,
      bpm,
      beatsPerMeasure,
      isSwing,
    )
);

/** targetTimeSec が属する拍（1-indexed） */
export const resolveChordOsmdBeatInMeasure = (
  measureNumber: number,
  targetTimeSec: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): number => {
  for (let beat = beatsPerMeasure; beat >= 1; beat -= 1) {
    const beatStartSec = chordOsmdLyricTargetTimeSec(
      measureNumber,
      beat,
      bpm,
      beatsPerMeasure,
      isSwing,
    );
    if (targetTimeSec + 1e-9 >= beatStartSec) {
      return beat;
    }
  }
  return 1;
};

/** ヒット拍 K → finish 拍 max(1, K-1) */
export const resolveChordOsmdParrySpanFinishBeatInMeasure = (
  anchorBeatInMeasure: number,
): number => (anchorBeatInMeasure > 1 ? anchorBeatInMeasure - 1 : 1);

/** パリィ区間の終端（排他的秒）。アンカー小節+n の finish 拍末尾まで */
export const resolveChordOsmdParrySpanEndSec = (
  anchor: ChordOsmdParrySpanAnchor,
  spanMeasures: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): number => {
  const anchorBeat = resolveChordOsmdBeatInMeasure(
    anchor.measureNumber,
    anchor.targetTimeSec,
    bpm,
    beatsPerMeasure,
    isSwing,
  );
  const finishMeasure = resolveChordOsmdParrySpanFinishMeasure(anchor.measureNumber, spanMeasures);
  const finishBeat = resolveChordOsmdParrySpanFinishBeatInMeasure(anchorBeat);
  return chordOsmdBeatEndSec(
    finishMeasure,
    finishBeat,
    bpm,
    beatsPerMeasure,
    isSwing,
  );
};

const isLaterChordOsmdRhythmTarget = (
  candidate: ChordOsmdRhythmTarget,
  last: ChordOsmdRhythmTarget,
): boolean => (
  candidate.targetTimeSec > last.targetTimeSec + 1e-9
  || (
    Math.abs(candidate.targetTimeSec - last.targetTimeSec) <= 1e-9
    && candidate.orderIndex > last.orderIndex
  )
);

/** 指定小節・拍（1-indexed）上の最終ターゲット */
export const findLastChordOsmdTargetOnBeatInMeasure = (
  targets: readonly ChordOsmdRhythmTarget[],
  measureNumber: number,
  beatStartInMeasure: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): ChordOsmdRhythmTarget | null => {
  const beatStartSec = chordOsmdLyricTargetTimeSec(
    measureNumber,
    beatStartInMeasure,
    bpm,
    beatsPerMeasure,
    isSwing,
  );
  const beatEndSec = chordOsmdBeatEndSec(
    measureNumber,
    beatStartInMeasure,
    bpm,
    beatsPerMeasure,
    isSwing,
  );

  let last: ChordOsmdRhythmTarget | null = null;
  for (const candidate of targets) {
    if (candidate.measureNumber !== measureNumber) {
      continue;
    }
    if (candidate.targetTimeSec + 1e-9 < beatStartSec) {
      continue;
    }
    if (candidate.targetTimeSec >= beatEndSec - 1e-9) {
      continue;
    }
    if (!last || isLaterChordOsmdRhythmTarget(candidate, last)) {
      last = candidate;
    }
  }
  return last;
};

/** パリィ区間 [アンカー, 区間終端) 内の最終ターゲット */
export const findLastChordOsmdTargetInParrySpan = (
  targets: readonly ChordOsmdRhythmTarget[],
  anchor: ChordOsmdParrySpanAnchor,
  spanMeasures: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): ChordOsmdRhythmTarget | null => {
  const spanEndSec = resolveChordOsmdParrySpanEndSec(
    anchor,
    spanMeasures,
    bpm,
    beatsPerMeasure,
    isSwing,
  );
  let last: ChordOsmdRhythmTarget | null = null;
  for (const candidate of targets) {
    if (candidate.targetTimeSec + 1e-9 < anchor.targetTimeSec) {
      continue;
    }
    if (candidate.targetTimeSec >= spanEndSec - 1e-9) {
      continue;
    }
    if (!last || isLaterChordOsmdRhythmTarget(candidate, last)) {
      last = candidate;
    }
  }
  return last;
};

export const resolveChordOsmdParrySpanFinishTarget = (
  targets: readonly ChordOsmdRhythmTarget[],
  anchor: ChordOsmdParrySpanAnchor,
  spanMeasures: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing = false,
): ChordOsmdRhythmTarget | null => (
  findLastChordOsmdTargetInParrySpan(
    targets,
    anchor,
    spanMeasures,
    bpm,
    beatsPerMeasure,
    isSwing,
  )
);

export const isChordOsmdTargetInParrySpan = (
  target: ChordOsmdRhythmTarget,
  anchor: ChordOsmdParrySpanAnchor,
  spanEndSec: number,
): boolean => (
  target.targetTimeSec >= anchor.targetTimeSec - 1e-9
  && target.targetTimeSec < spanEndSec - 1e-9
);

export interface ChordOsmdParrySpanState {
  anchor: ChordOsmdParrySpanAnchor;
  finishTarget: ChordOsmdRhythmTarget | null;
  isFinish: boolean;
  extendVisualSlow: boolean;
}

/** ヒットノーツを軸に n 小節後の (ヒット拍-1) 拍目末尾までを区間とし、区間内最後の音を finish */
export const resolveChordOsmdParrySpanState = (
  targets: readonly ChordOsmdRhythmTarget[],
  target: ChordOsmdRhythmTarget,
  chainAnchor: ChordOsmdParrySpanAnchor | null,
  spanMeasures: number,
  bpm: number,
  beatsPerMeasure: number,
  isSwing: boolean,
): ChordOsmdParrySpanState => {
  let activeAnchor = chainAnchor;
  if (activeAnchor !== null) {
    const previousSpanEndSec = resolveChordOsmdParrySpanEndSec(
      activeAnchor,
      spanMeasures,
      bpm,
      beatsPerMeasure,
      isSwing,
    );
    if (target.targetTimeSec >= previousSpanEndSec - 1e-9) {
      activeAnchor = null;
    }
  }

  const hadChain = activeAnchor !== null;
  if (activeAnchor === null) {
    activeAnchor = toChordOsmdParrySpanAnchor(target);
  }

  const spanEndSec = resolveChordOsmdParrySpanEndSec(
    activeAnchor,
    spanMeasures,
    bpm,
    beatsPerMeasure,
    isSwing,
  );
  const finishTarget = findLastChordOsmdTargetInParrySpan(
    targets,
    activeAnchor,
    spanMeasures,
    bpm,
    beatsPerMeasure,
    isSwing,
  );
  const isFinish = finishTarget !== null && finishTarget.id === target.id;
  const extendVisualSlow = hadChain
    && !isFinish
    && finishTarget !== null
    && isChordOsmdTargetInParrySpan(target, activeAnchor, spanEndSec)
    && target.id !== activeAnchor.id;

  return {
    anchor: activeAnchor,
    finishTarget,
    isFinish,
    extendVisualSlow,
  };
};
