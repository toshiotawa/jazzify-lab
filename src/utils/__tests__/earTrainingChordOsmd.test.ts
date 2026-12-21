import { readFileSync } from 'node:fs';
import { Note } from 'tonal';
import { describe, expect, it } from 'vitest';
import type { EarTrainingPhrase, EarTrainingPhraseChord } from '@/types';
import { ensureMusicXmlDeclaration, stripLyricsFromMusicXml, stripMusicXmlDoctype } from '@/utils/musicXmlMapper';
import { buildChordOsmdRhythmTargetsWithMeta } from '@/utils/earTrainingCanonicalPhraseNotes';
import {
  applyChordOsmdGuideNoteColors,
  areAllChordOsmdTargetsCompleted,
  buildChordOsmdRhythmTargets,
  CHORD_OSMD_GUIDE_NOTE_COLOR,
  CHORD_OSMD_SWING_LONG_EIGHTH_RATIO,
  chordOsmdBeatToTargetTimeSec,
  chordOsmdNoteHitRatio,
  chordOsmdRankForAccuracy,
  chordOsmdTargetIsComplete,
  collectChordOsmdExpectedPitchCandidates,
  isChordOsmdWaitingForSamePitchRepeat,
  resolveChordOsmdSamePitchRepeatMinIntervalMs,
  collectChordOsmdMusicXmlAttacks,
  countMusicXmlParts,
  musicXmlIgnoresOctave,
  collectChordOsmdMusicXmlLyrics,
  collectChordOsmdScoreLyricEvents,
  consumeChordOsmdMidi,
  createChordOsmdRemainingCounts,
  earTrainingOsmdUsesScoreTargets,
  findFirstIncompleteChordOsmdTarget,
  hasChordOsmdJudgmentWindowExpired,
  CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
  pickEarliestChordOsmdTargetIndex,
  pickNearestChordOsmdTargetIndex,
  isPhraseTimeInChordOsmdJudgmentWindow,
  isPhraseTimeInChordOsmdVoicingHintWindow,
  isChordOsmdNonTargetVoice,
  joinScoreLyricVerseTexts,
  normalizeChordOsmdMusicXml,
  osmdBattlePhraseXml,
  readBetweenStaffDistanceStaffHeightsFromMusicXml,
  resolveActiveScoreLyricTextAtTime,
  resolveEarTrainingOsmdTargetsFromScore,
  chordOsmdHammerLeadBeats,
  chordOsmdHammerLeadSec,
  findLastChordOsmdTargetOnBeatInMeasure,
  findLastChordOsmdTargetInParrySpan,
  isChordOsmdTargetInParrySpan,
  resolveChordOsmdParrySpanEndSec,
  resolveChordOsmdParrySpanFinishBeatInMeasure,
  resolveChordOsmdParrySpanFinishMeasure,
  resolveChordOsmdParrySpanState,
  resolveChordOsmdBeatInMeasure,
  toChordOsmdParrySpanAnchor,
} from '@/utils/earTrainingChordOsmd';

const chord = (overrides: Partial<EarTrainingPhraseChord> & { id: string; order_index: number }): EarTrainingPhraseChord => ({
  phrase_id: 'phrase-1',
  chord_name: 'C',
  measure_number: 1,
  beat_offset: 1,
  duration_beats: 1,
  start_time_sec: null,
  end_time_sec: null,
  voicing: ['C4'],
  voicing_staves: [1],
  ...overrides,
});

const phrase = (chords: EarTrainingPhraseChord[]): EarTrainingPhrase => ({
  id: 'phrase-1',
  stage_id: 'stage-1',
  order_index: 0,
  audio_url: '/phrase.mp3',
  loop_duration_sec: 8,
  audio_duration_sec: 8,
  note_count: chords.length,
  chords,
});

describe('buildChordOsmdRhythmTargets', () => {
  it('start_time_sec=0 の1拍目を 0 秒ターゲットとして保持する', () => {
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 't0', order_index: 0, chord_name: 'Dm7', start_time_sec: 0, voicing: ['D3'] }),
      ]),
      120,
      4,
    );

    expect(targets).toHaveLength(1);
    expect(targets[0].targetTimeSec).toBe(0);
    expect(targets[0].measureNumber).toBe(1);
    expect(targets[0].midiCounts).toEqual([{ midi: 50, count: 1 }]);
  });

  it('同じタイミングの複数行を1ターゲットにまとめ、MIDI重複数も保持する', () => {
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 'a', order_index: 0, chord_name: 'C', start_time_sec: 1, voicing: ['C4', 'E4'] }),
        chord({ id: 'b', order_index: 1, chord_name: 'G', start_time_sec: 1, voicing: ['C4', 'G4'] }),
      ]),
      120,
      4,
    );

    expect(targets).toHaveLength(1);
    expect(targets[0].label).toBe('C / G');
    expect(targets[0].midiCounts).toEqual([
      { midi: 60, count: 2 },
      { midi: 64, count: 1 },
      { midi: 67, count: 1 },
    ]);
  });

  it('同じ小節・拍の和音は秒タイミングに微小差があっても1ターゲットにまとめる', () => {
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 'a', order_index: 0, chord_name: 'C', measure_number: 1, beat_offset: 1, start_time_sec: 0, voicing: ['C4'] }),
        chord({ id: 'b', order_index: 1, chord_name: 'C', measure_number: 1, beat_offset: 1, start_time_sec: 0.002, voicing: ['E4', 'G4'] }),
      ]),
      120,
      4,
    );

    expect(targets).toHaveLength(1);
    expect(targets[0].midiCounts).toEqual([
      { midi: 60, count: 1 },
      { midi: 64, count: 1 },
      { midi: 67, count: 1 },
    ]);
  });

  it('beat_offset のフォールバックは MusicXML 風の1始まりで計算する', () => {
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 'b1', order_index: 0, measure_number: 2, beat_offset: 1, start_time_sec: null }),
        chord({ id: 'b4', order_index: 1, measure_number: 2, beat_offset: 4, start_time_sec: null }),
      ]),
      120,
      4,
    );

    expect(targets.map(target => target.targetTimeSec)).toEqual([2, 3.5]);
  });

  it('fromScore=true のとき MusicXML アタックから1音=1ターゲットを生成する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration></note>
<note><rest/><duration>2</duration></note>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration></note>
<note><rest/><duration>2</duration></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({
          id: 'listen',
          order_index: 0,
          chord_name: '—',
          measure_number: 1,
          beat_offset: 1,
          voicing: [],
          input_disabled: true,
        }),
        chord({
          id: 'answer',
          order_index: 1,
          chord_name: 'C/G',
          measure_number: 1,
          beat_offset: 1,
          voicing: ['C4', 'G4'],
        }),
      ]),
      100,
      4,
      attacks,
      true,
    );

    expect(targets).toHaveLength(2);
    expect(targets[0].targetTimeSec).toBeCloseTo(0);
    expect(targets[0].midiCounts).toEqual([{ midi: 60, count: 1 }]);
    expect(targets[1].targetTimeSec).toBeCloseTo(1.2);
    expect(targets[1].midiCounts).toEqual([{ midi: 67, count: 1 }]);
    expect(targets.every(target => target.label === 'C/G')).toBe(true);
  });

  it('fromScore=true かつ MIDI があるとき欠落音は MusicXML から残し時刻は MIDI を正本にする（両手同時発音）', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions><staves>2</staves></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><staff>1</staff></note>
<backup><duration>1</duration></backup>
<note><pitch><step>E</step><octave>3</octave></pitch><duration>1</duration><staff>2</staff></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const midiNotes = [{ midi: 52, startSec: 0.05 }];
    const built = buildChordOsmdRhythmTargetsWithMeta(
      phrase([]),
      120,
      4,
      attacks,
      true,
      0,
      midiNotes,
      false,
      xml,
      null,
      0,
    );

    expect(built.timingSource).toBe('midi_merged_xml');
    expect(built.targets).toHaveLength(2);
    expect(built.targets.map(target => target.midiCounts[0]?.midi).sort((a, b) => a - b)).toEqual([52, 60]);
    expect(built.targets.find(target => target.midiCounts[0]?.midi === 52)?.targetTimeSec).toBeCloseTo(0.05, 3);
    expect(new Set(built.targets.map(target => target.id)).size).toBe(2);
  });

  it('fromScore=true の同一拍 RH/LH 別アタックは id が衝突せず runtime Map で両方保持できる', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>8</divisions><staves>2</staves></attributes>
<note><pitch><step>A</step><alter>-1</alter><octave>4</octave></pitch><duration>8</duration><voice>1</voice><staff>1</staff></note>
<note><chord/><pitch><step>D</step><alter>-1</alter><octave>5</octave></pitch><duration>8</duration><voice>1</voice><staff>1</staff></note>
<note><chord/><pitch><step>F</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><staff>1</staff></note>
<backup><duration>8</duration></backup>
<note><pitch><step>B</step><alter>-1</alter><octave>3</octave></pitch><duration>8</duration><voice>2</voice><staff>2</staff></note>
<note><chord/><pitch><step>E</step><alter>-1</alter><octave>4</octave></pitch><duration>8</duration><voice>2</voice><staff>2</staff></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const targets = buildChordOsmdRhythmTargets(
      {
        id: 'phrase-score-only',
        stage_id: 'stage-1',
        order_index: 0,
        audio_url: '/phrase.mp3',
        loop_duration_sec: 8,
        audio_duration_sec: 8,
        note_count: 0,
      },
      240,
      4,
      attacks,
      true,
    );

    expect(targets).toHaveLength(2);
    expect(new Set(targets.map(target => target.id)).size).toBe(2);
    expect(targets[0].targetTimeSec).toBeCloseTo(targets[1].targetTimeSec);
    expect(targets[0].midiCounts.map(item => item.midi).sort((a, b) => a - b)).toEqual([68, 73, 77]);
    expect(targets[1].midiCounts.map(item => item.midi).sort((a, b) => a - b)).toEqual([58, 63]);

    const runtime = new Map<string, ReturnType<typeof createChordOsmdRemainingCounts>>();
    for (const target of targets) {
      runtime.set(target.id, createChordOsmdRemainingCounts(target));
    }
    expect(runtime.size).toBe(2);
    expect(runtime.get(targets[0].id)?.get(68)).toBe(1);
    expect(runtime.get(targets[1].id)?.get(58)).toBe(1);
  });

  it('fromScore=true の和音アタックは1ターゲットにまとめ、全構成音が必要', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration></note>
<note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({
          id: 'answer',
          order_index: 0,
          chord_name: 'C',
          measure_number: 1,
          beat_offset: 1,
          voicing: ['C4'],
        }),
      ]),
      120,
      4,
      attacks,
      true,
    );

    expect(targets).toHaveLength(1);
    expect(targets[0].midiCounts).toEqual([
      { midi: 60, count: 1 },
      { midi: 64, count: 1 },
      { midi: 67, count: 1 },
    ]);
    const remaining = createChordOsmdRemainingCounts(targets[0]);
    const afterC = consumeChordOsmdMidi(remaining, 60);
    const afterE = afterC ? consumeChordOsmdMidi(afterC, 64) : null;
    const afterG = afterE ? consumeChordOsmdMidi(afterE, 67) : null;
    expect(afterG ? chordOsmdTargetIsComplete(afterG) : false).toBe(true);
  });

  it('fromScore=true でも聴く小節（input_disabled）のアタックはターゲット化しない', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({
          id: 'listen',
          order_index: 0,
          chord_name: '—',
          measure_number: 1,
          beat_offset: 1,
          voicing: [],
          input_disabled: true,
        }),
      ]),
      120,
      4,
      attacks,
      true,
    );

    expect(targets).toHaveLength(0);
  });

  it('fromScore=true で phrase.chords が空のとき MusicXML の全アタックをターゲット化する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const targets = buildChordOsmdRhythmTargets(
      {
        id: 'phrase-score-only',
        stage_id: 'stage-1',
        order_index: 0,
        audio_url: '/phrase.mp3',
        loop_duration_sec: 8,
        audio_duration_sec: 8,
        note_count: 0,
      },
      120,
      4,
      attacks,
      true,
    );

    expect(attacks.length).toBeGreaterThan(0);
    expect(targets).toHaveLength(attacks.length);
    expect(targets[0].label).toBe('—');
  });

  it('fromScore=false のとき従来どおり phrase.chords の拍1ターゲットのみ', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>2</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration></note>
<note><rest/><duration>2</duration></note>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({
          id: 'answer',
          order_index: 0,
          chord_name: 'C/G',
          measure_number: 1,
          beat_offset: 1,
          voicing: ['C4', 'G4'],
        }),
      ]),
      100,
      4,
      attacks,
      false,
    );

    expect(targets).toHaveLength(1);
    expect(targets[0].targetTimeSec).toBe(0);
    expect(targets[0].midiCounts).toEqual([{ midi: 60, count: 1 }]);
  });

  it('transposeOffset を渡すと DB 由来ラベルを移調する', () => {
    const targets = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 'a', order_index: 0, chord_name: 'C7', start_time_sec: 0, voicing: ['C4', 'E4', 'G4'] }),
        chord({ id: 'b', order_index: 1, chord_name: 'C/E', measure_number: 2, beat_offset: 1, voicing: ['E3', 'G3'] }),
      ]),
      120,
      4,
      null,
      false,
      2,
    );
    expect(targets[0]?.label).toBe('D7');
    expect(targets[1]?.label).toBe('D/F#');
  });
});

describe('Chord OSMD target consumption', () => {
  it('完全一致のMIDIだけを消費し、必要数が0になると完了扱いにする', () => {
    const [target] = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 'a', order_index: 0, voicing: ['C4', 'C4'] }),
      ]),
      120,
      4,
    );
    const first = createChordOsmdRemainingCounts(target);
    const second = consumeChordOsmdMidi(first, 60);
    const third = second ? consumeChordOsmdMidi(second, 60) : null;

    expect(consumeChordOsmdMidi(first, 72)).toBeNull();
    expect(second ? chordOsmdTargetIsComplete(second) : true).toBe(false);
    expect(third ? chordOsmdTargetIsComplete(third) : false).toBe(true);
  });

  it('allowPitchClass でオクターブ違いの入力を消費できる', () => {
    const remaining = new Map([[60, 1]]);
    expect(consumeChordOsmdMidi(remaining, 72, true)).toEqual(new Map([[60, 0]]));
    expect(consumeChordOsmdMidi(remaining, 72, false)).toBeNull();
  });

  it('allowPitchClass で voice 入力時は 1 音だけ消費し、全音が揃うまで未完了', () => {
    const remaining = new Map([[60, 1], [64, 1], [67, 1]]);
    const afterC = consumeChordOsmdMidi(remaining, 72, true);
    expect(afterC).toEqual(new Map([[60, 0], [64, 1], [67, 1]]));
    expect(afterC ? chordOsmdTargetIsComplete(afterC) : false).toBe(false);

    const afterE = afterC ? consumeChordOsmdMidi(afterC, 64, true) : null;
    expect(afterE).toEqual(new Map([[60, 0], [64, 0], [67, 1]]));
    expect(afterE ? chordOsmdTargetIsComplete(afterE) : false).toBe(false);

    const afterG = afterE ? consumeChordOsmdMidi(afterE, 67, true) : null;
    expect(afterG).toEqual(new Map([[60, 0], [64, 0], [67, 0]]));
    expect(afterG ? chordOsmdTargetIsComplete(afterG) : false).toBe(true);
  });

  it('sustain 再適用は early 窓 0 ではターゲット前の入力を受け付けない', () => {
    expect(isPhraseTimeInChordOsmdJudgmentWindow(0.9, 1.0, 0, 0.25, 0.25)).toBe(false);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(1.0, 1.0, 0, 0.25, 0.25)).toBe(true);
  });

  it('pickNearestChordOsmdTargetIndex は採点窓に到着猶予を加算しない', () => {
    const judgedTimes = [1.0];
    const withinWindow = pickNearestChordOsmdTargetIndex(
      1,
      1.24,
      (i) => judgedTimes[i] ?? 0,
      () => true,
      0.25,
      0.25,
    );
    const outsideWindow = pickNearestChordOsmdTargetIndex(
      1,
      1.45,
      (i) => judgedTimes[i] ?? 0,
      () => true,
      0.25,
      0.25,
    );
    expect(withinWindow).toBe(0);
    expect(outsideWindow).toBeNull();
  });

  it('hasChordOsmdJudgmentWindowExpired は到着猶予だけミス確定に使う', () => {
    expect(hasChordOsmdJudgmentWindowExpired(1.45, 1.0, 0.25, 0)).toBe(true);
    expect(hasChordOsmdJudgmentWindowExpired(1.45, 1.0, 0.25, 0.25)).toBe(false);
    expect(hasChordOsmdJudgmentWindowExpired(1.51, 1.0, 0.25, 0.25)).toBe(true);
  });

  it('同音連打待ちマスクは判定窓前でも直前正解と次の単音が同じなら立つ', () => {
    const judgedTimes = [1.0, 2.0];
    const resolveRuntime = (index: number) => {
      if (index === 0) {
        return { completed: true, failed: false, remainingCounts: new Map<number, number>() };
      }
      if (index === 1) {
        return { completed: false, failed: false, remainingCounts: new Map([[67, 1]]) };
      }
      return null;
    };
    const resolveTargetMidis = (index: number) => (index === 0 || index === 1 ? [67] : []);
    const phraseTimeSec = 1.8;

    const candidates = collectChordOsmdExpectedPitchCandidates(
      2,
      phraseTimeSec,
      (index) => judgedTimes[index] ?? 0,
      resolveRuntime,
      0.25,
      0.25,
      resolveTargetMidis,
    );
    expect(candidates.repeatPitchClassMask).toBe(1 << 7);
    expect(isChordOsmdWaitingForSamePitchRepeat(
      2,
      phraseTimeSec,
      (index) => judgedTimes[index] ?? 0,
      resolveRuntime,
      resolveTargetMidis,
    )).toBe(true);
    expect(resolveChordOsmdSamePitchRepeatMinIntervalMs(
      2,
      phraseTimeSec,
      (index) => judgedTimes[index] ?? 0,
      resolveRuntime,
      resolveTargetMidis,
    )).toBeCloseTo(500, 1);
  });

  it('同音連打待ちマスクは判定窓の隙間でも前ノート完了後は維持する', () => {
    const judgedTimes = [1.0, 2.0];
    const resolveRuntime = (index: number) => {
      if (index === 0) {
        return { completed: true, failed: false, remainingCounts: new Map<number, number>() };
      }
      if (index === 1) {
        return { completed: false, failed: false, remainingCounts: new Map([[67, 1]]) };
      }
      return null;
    };
    const resolveTargetMidis = (index: number) => (index === 0 || index === 1 ? [67] : []);
    const phraseTimeSec = 1.5;

    const candidates = collectChordOsmdExpectedPitchCandidates(
      2,
      phraseTimeSec,
      (index) => judgedTimes[index] ?? 0,
      resolveRuntime,
      0.25,
      0.25,
      resolveTargetMidis,
    );
    expect(candidates.repeatPitchClassMask).toBe(1 << 7);
    expect(candidates.midis).toContain(67);
    expect(isChordOsmdWaitingForSamePitchRepeat(
      2,
      phraseTimeSec,
      (index) => judgedTimes[index] ?? 0,
      resolveRuntime,
      resolveTargetMidis,
    )).toBe(true);
  });

  it('同音連打待ちマスクは直前ミスでも譜面上の同音連打なら立つ', () => {
    const resolveTargetMidis = (index: number) => (index === 0 || index === 1 ? [67] : []);
    const failedPrevious = (index: number) => {
      if (index === 0) {
        return { completed: false, failed: true, remainingCounts: new Map([[67, 1]]) };
      }
      if (index === 1) {
        return { completed: false, failed: false, remainingCounts: new Map([[67, 1]]) };
      }
      return null;
    };
    expect(collectChordOsmdExpectedPitchCandidates(
      2,
      1.8,
      (index) => [1.0, 2.0][index] ?? 0,
      failedPrevious,
      0.25,
      0.25,
      resolveTargetMidis,
    ).repeatPitchClassMask).toBe(1 << 7);
    expect(collectChordOsmdExpectedPitchCandidates(
      2,
      1.5,
      (index) => [1.0, 2.0][index] ?? 0,
      failedPrevious,
      0.25,
      0.25,
      resolveTargetMidis,
    ).repeatPitchClassMask).toBe(0);
  });

  it('同音連打待ちマスクは和音・別音のとき立たない', () => {
    const resolveTargetMidis = (index: number) => {
      if (index === 0) return [67, 71];
      if (index === 1) return [67];
      if (index === 2) return [67];
      return [60];
    };
    const chordPrevious = (index: number) => {
      if (index === 0) {
        return { completed: true, failed: false, remainingCounts: new Map<number, number>() };
      }
      if (index === 1) {
        return { completed: false, failed: false, remainingCounts: new Map([[67, 1]]) };
      }
      return null;
    };
    expect(collectChordOsmdExpectedPitchCandidates(
      2,
      1.5,
      (index) => [1.0, 2.0][index] ?? 0,
      chordPrevious,
      0.25,
      0.25,
      resolveTargetMidis,
    ).repeatPitchClassMask).toBe(0);

    const differentPitch = (index: number) => {
      if (index === 0) {
        return { completed: true, failed: false, remainingCounts: new Map<number, number>() };
      }
      if (index === 1) {
        return { completed: false, failed: false, remainingCounts: new Map([[60, 1]]) };
      }
      return null;
    };
    expect(collectChordOsmdExpectedPitchCandidates(
      2,
      1.5,
      (index) => [1.0, 2.0][index] ?? 0,
      differentPitch,
      0.25,
      0.25,
      (index) => (index === 0 ? [67] : [60]),
    ).repeatPitchClassMask).toBe(0);
  });

  it('collectChordOsmdExpectedPitchCandidates は判定窓内の未消費 MIDI だけを返す', () => {
    const candidates = collectChordOsmdExpectedPitchCandidates(
      3,
      1.1,
      (index) => [1.0, 1.12, 1.24][index] ?? 0,
      (index) => {
        if (index === 0) {
          return { completed: true, failed: false, remainingCounts: new Map([[60, 1]]) };
        }
        if (index === 1) {
          return { completed: false, failed: false, remainingCounts: new Map([[62, 1]]) };
        }
        return { completed: false, failed: false, remainingCounts: new Map([[64, 1]]) };
      },
      0.25,
      0.25,
    );
    expect(candidates.pitchClassMask).toBe((1 << 2) | (1 << 4));
    expect(candidates.midis).toEqual([62, 64]);
  });

  it('同じタイミングの和音は1音だけでは完了しない', () => {
    const [target] = buildChordOsmdRhythmTargets(
      phrase([
        chord({ id: 'a', order_index: 0, start_time_sec: 0, voicing: ['C4'] }),
        chord({ id: 'b', order_index: 1, start_time_sec: 0, voicing: ['E4'] }),
        chord({ id: 'c', order_index: 2, start_time_sec: 0, voicing: ['G4'] }),
      ]),
      120,
      4,
    );
    const first = createChordOsmdRemainingCounts(target);
    const afterC = consumeChordOsmdMidi(first, 60);
    const afterE = afterC ? consumeChordOsmdMidi(afterC, 64) : null;
    const afterG = afterE ? consumeChordOsmdMidi(afterE, 67) : null;

    expect(afterC ? chordOsmdTargetIsComplete(afterC) : true).toBe(false);
    expect(afterE ? chordOsmdTargetIsComplete(afterE) : true).toBe(false);
    expect(afterG ? chordOsmdTargetIsComplete(afterG) : false).toBe(true);
  });
});

describe('chordOsmdRankForAccuracy', () => {
  it('OSMDの正答率を耳コピランクに変換する', () => {
    expect(chordOsmdRankForAccuracy(1)).toBe('Perfect');
    expect(chordOsmdRankForAccuracy(0.85)).toBe('Great');
    expect(chordOsmdRankForAccuracy(0.4)).toBe('Good');
    expect(chordOsmdRankForAccuracy(0.39)).toBe('Fail');
  });
});

describe('chordOsmdNoteHitRatio', () => {
  const targetA = {
    id: 'a',
    label: 'C',
    orderIndex: 0,
    targetTimeSec: 0,
    measureNumber: 1,
    midiCounts: [{ midi: 60, count: 1 }, { midi: 64, count: 1 }],
  };
  const targetB = {
    id: 'b',
    label: 'G',
    orderIndex: 1,
    targetTimeSec: 1,
    measureNumber: 1,
    midiCounts: [{ midi: 67, count: 2 }],
  };

  it('全ノート消化で 100% を返す', () => {
    const runtime = new Map([
      ['a', { remainingCounts: new Map<number, number>() }],
      ['b', { remainingCounts: new Map<number, number>() }],
    ]);
    expect(chordOsmdNoteHitRatio([targetA, targetB], runtime)).toBe(1);
  });

  it('一部のみ consume した割合を返す', () => {
    let remainingA = createChordOsmdRemainingCounts(targetA);
    remainingA = consumeChordOsmdMidi(remainingA, 60) ?? remainingA;
    const runtime = new Map([
      ['a', { remainingCounts: remainingA }],
      ['b', { remainingCounts: createChordOsmdRemainingCounts(targetB) }],
    ]);
    expect(chordOsmdNoteHitRatio([targetA, targetB], runtime)).toBeCloseTo(1 / 4, 5);
  });

  it('failed ターゲットの remaining も未弾きとして計上する', () => {
    const runtime = new Map([
      ['a', { remainingCounts: createChordOsmdRemainingCounts(targetA) }],
      ['b', { remainingCounts: createChordOsmdRemainingCounts(targetB) }],
    ]);
    expect(chordOsmdNoteHitRatio([targetA, targetB], runtime)).toBe(0);
  });

  it('期待ノート数 0 のとき 1 を返す', () => {
    const emptyTarget = {
      ...targetA,
      id: 'empty',
      midiCounts: [] as const,
    };
    expect(chordOsmdNoteHitRatio([emptyTarget], new Map())).toBe(1);
  });
});

describe('normalizeChordOsmdMusicXml', () => {
  it('2段譜でstaffを交互に持つ単一voiceを、休符付きの2voice表記へ正規化する', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
      </attributes>
      <harmony><root><root-step>D</root-step></root><kind text="m7">minor-seventh</kind></harmony>
      <note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>2</staff></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
      <note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>2</staff></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>
    </measure>
  </part>
</score-partwise>`;

    const normalized = normalizeChordOsmdMusicXml(xml);
    const doc = new DOMParser().parseFromString(normalized, 'application/xml');
    const notes = Array.from(doc.getElementsByTagName('note'));
    const rests = notes.filter(noteElement => noteElement.getElementsByTagName('rest').length > 0);
    const pitches = notes.filter(noteElement => noteElement.getElementsByTagName('pitch').length > 0);

    expect(doc.getElementsByTagName('backup')).toHaveLength(1);
    expect(rests).toHaveLength(4);
    expect(pitches).toHaveLength(4);
    expect(Array.from(doc.getElementsByTagName('voice')).map(element => element.textContent)).toEqual([
      '1',
      '1',
      '1',
      '1',
      '2',
      '2',
      '2',
      '2',
    ]);
    expect(doc.getElementsByTagName('harmony')).toHaveLength(1);
  });

  it('backup を含む小節は voice 正規化の対象外のため変更しない（harmony があっても同様）', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1"><measure number="1">
  <attributes><divisions>1</divisions></attributes>
  <harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>
  <note><rest/><duration>4</duration><voice>1</voice></note>
  <backup><duration>4</duration></backup>
  <note><rest/><duration>4</duration><voice>2</voice></note>
</measure></part></score-partwise>`;

    expect(normalizeChordOsmdMusicXml(xml)).toBe(xml);
  });

  it('backup を含むが harmony が無い MusicXML は変更しない', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1"><measure number="1"><note><rest/><duration>4</duration><voice>1</voice></note><backup><duration>4</duration></backup><note><rest/><duration>4</duration><voice>2</voice></note></measure></part></score-partwise>`;

    expect(normalizeChordOsmdMusicXml(xml)).toBe(xml);
  });
});

const miniChordOsmdScorePartwise = (measureInner: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1"><measure number="1">
${measureInner}
</measure></part></score-partwise>`;

describe('collectChordOsmdMusicXmlLyrics', () => {
  it('歌詞が無ければ空配列', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>`);
    expect(collectChordOsmdMusicXmlLyrics(xml, 120, 4)).toEqual([]);
  });

  it('1番のみ抽出し 2番は無視、拍に応じた targetTimeSec（120BPM・4/4）', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><lyric><text>いち</text></lyric></note>
<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><lyric number="2"><text>に</text></lyric></note>
<note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><lyric><text>さん</text></lyric></note>`);
    expect(collectChordOsmdMusicXmlLyrics(xml, 120, 4)).toEqual([
      { targetTimeSec: 0, measureNumber: 1, text: 'いち' },
      { targetTimeSec: 1, measureNumber: 1, text: 'さん' },
    ]);
  });

  it('同一歌詞が連続するクラスタでは 1 イベントのみ', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><lyric><text>Hi</text></lyric></note>
<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><lyric><text>Hi</text></lyric></note>`);
    expect(collectChordOsmdMusicXmlLyrics(xml, 120, 4)).toEqual([
      { targetTimeSec: 0, measureNumber: 1, text: 'Hi' },
    ]);
  });

  it('和音構成音にだけ歌詞が付く場合も拾う', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><lyric><text>CE</text></lyric></note>`);
    expect(collectChordOsmdMusicXmlLyrics(xml, 120, 4)).toEqual([
      { targetTimeSec: 0, measureNumber: 1, text: 'CE' },
    ]);
  });

  it('`<text>` 内改行と `<el/>` を歌詞改行として保持する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><lyric number="1"><text xml:space="preserve">Line1
Line2</text></lyric></note>
<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><lyric><text>Top</text><el/><text>Bottom</text></lyric></note>`);
    expect(collectChordOsmdMusicXmlLyrics(xml, 120, 4)).toEqual([
      { targetTimeSec: 0, measureNumber: 1, text: 'Line1\nLine2' },
      { targetTimeSec: 0.5, measureNumber: 1, text: 'Top\nBottom' },
    ]);
  });
});

describe('joinScoreLyricVerseTexts', () => {
  it('verse 番号順に改行結合する', () => {
    expect(joinScoreLyricVerseTexts([
      { verseNumber: 3, text: 'Voicing' },
      { verseNumber: 1, text: 'Ab6' },
      { verseNumber: 2, text: 'Ab Major Pentatonic' },
    ])).toBe('Ab6\nAb Major Pentatonic\nVoicing');
  });
});

describe('resolveActiveScoreLyricTextAtTime', () => {
  it('同一時刻の全 verse を改行結合する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>
<lyric number="1"><text>line1</text></lyric><lyric number="2"><text>line2</text></lyric></note>`);
    const events = collectChordOsmdScoreLyricEvents(xml, 120, 4);
    expect(resolveActiveScoreLyricTextAtTime(events, 0, (t) => t)).toBe('line1\nline2');
    expect(resolveActiveScoreLyricTextAtTime(events, -1, (t) => t)).toBe('');
  });
});

describe('collectChordOsmdScoreLyricEvents', () => {
  it('全 verse を beatStartInMeasure 付きで収集する（変更時は全 verse スナップショット）', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><lyric><text>v1</text></lyric></note>
<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><lyric number="2"><text>v2</text></lyric></note>
<note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><lyric number="5"><text>overlay</text></lyric></note>`);
    expect(collectChordOsmdScoreLyricEvents(xml, 120, 4)).toEqual([
      {
        targetTimeSec: 0,
        measureNumber: 1,
        beatStartInMeasure: 1,
        verseNumber: 1,
        text: 'v1',
      },
      {
        targetTimeSec: 0.5,
        measureNumber: 1,
        beatStartInMeasure: 2,
        verseNumber: 1,
        text: 'v1',
      },
      {
        targetTimeSec: 0.5,
        measureNumber: 1,
        beatStartInMeasure: 2,
        verseNumber: 2,
        text: 'v2',
      },
      {
        targetTimeSec: 1,
        measureNumber: 1,
        beatStartInMeasure: 3,
        verseNumber: 1,
        text: 'v1',
      },
      {
        targetTimeSec: 1,
        measureNumber: 1,
        beatStartInMeasure: 3,
        verseNumber: 2,
        text: 'v2',
      },
      {
        targetTimeSec: 1,
        measureNumber: 1,
        beatStartInMeasure: 3,
        verseNumber: 5,
        text: 'overlay',
      },
    ]);
  });

  it('1 行目だけ変わり 2 行目が同じテキストでもスナップショットに含める（Donna Lee Bb7 回帰）', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1">
<measure number="1">
<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
<note><rest/><duration>4</duration><voice>1</voice><type>half</type></note>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>quarter</type>
<lyric number="1"><text>F7(alt)</text></lyric><lyric number="2"><text>4th Voicing</text></lyric></note>
</measure>
<measure number="2">
<note><pitch><step>D</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice><type>whole</type>
<lyric number="1"><text>Bb7(mixo)</text></lyric><lyric number="2"><text>4th Voicing</text></lyric></note>
</measure>
</part></score-partwise>`;
    const events = collectChordOsmdScoreLyricEvents(xml, 120, 4);
    const bb7Time = 2;
    const bb7Batch = events.filter((event) => Math.abs(event.targetTimeSec - bb7Time) < 1e-9);
    expect(bb7Batch.map((event) => event.verseNumber).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(bb7Batch.find((event) => event.verseNumber === 1)?.text).toBe('Bb7(mixo)');
    expect(bb7Batch.find((event) => event.verseNumber === 2)?.text).toBe('4th Voicing');
    expect(resolveActiveScoreLyricTextAtTime(events, bb7Time, (t) => t)).toBe('Bb7(mixo)\n4th Voicing');
  });

  it('3 行目 verse が無い新イベントでは上の行だけ残す（Donna Lee Ab6→F7）', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1">
<measure number="1">
<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
<note><pitch><step>G</step><alter>-1</alter><octave>4</octave></pitch><duration>8</duration><voice>1</voice><type>quarter</type>
<lyric number="1"><text>Ab6</text></lyric><lyric number="2"><text>Ab Pentatonic</text></lyric><lyric number="3"><text>Voicing</text></lyric></note>
</measure>
<measure number="2">
<note><pitch><step>F</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice><type>quarter</type>
<lyric number="1"><text>F7(alt)</text></lyric><lyric number="2"><text>4th Voicing</text></lyric></note>
</measure>
</part></score-partwise>`;
    const events = collectChordOsmdScoreLyricEvents(xml, 120, 4);
    const f7Time = 2;
    const f7Batch = events.filter((event) => Math.abs(event.targetTimeSec - f7Time) < 1e-9);
    expect(f7Batch.map((event) => event.verseNumber).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(resolveActiveScoreLyricTextAtTime(events, f7Time, (t) => t)).toBe('F7(alt)\n4th Voicing');
  });

  it('空白 lyric でその verse を消す', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>
<lyric number="1"><text>Top</text></lyric><lyric number="2"><text>Bottom</text></lyric><lyric number="3"><text>Extra</text></lyric></note>
<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration>
<lyric number="1"><text>Next</text></lyric><lyric number="3"><text></text></lyric></note>`);
    const events = collectChordOsmdScoreLyricEvents(xml, 120, 4);
    expect(resolveActiveScoreLyricTextAtTime(events, 0.5, (t) => t)).toBe('Next\nBottom');
  });

  it('休符ノートに付いた歌詞も収集する（Donna Lee Broken Chord）', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1">
<measure number="1">
<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
<note><rest/><duration>8</duration><voice>1</voice><type>quarter</type>
<lyric number="1"><text>Bbm7</text></lyric><lyric number="2"><text>Broken Chord</text></lyric></note>
</measure>
</part></score-partwise>`;
    const events = collectChordOsmdScoreLyricEvents(xml, 120, 4);
    expect(events.some((event) => event.text === 'Broken Chord')).toBe(true);
    expect(resolveActiveScoreLyricTextAtTime(events, 0, (t) => t)).toBe('Bbm7\nBroken Chord');
  });
});

describe('readBetweenStaffDistanceStaffHeightsFromMusicXml', () => {
  it('2 段目 staff-layout の staff-distance を staff 高さ単位に換算する', () => {
    const xml = `<?xml version="1.0"?><score-partwise><part><measure>
      <print><staff-layout number="2"><staff-distance>98</staff-distance></staff-layout></print>
    </measure></part></score-partwise>`;
    expect(readBetweenStaffDistanceStaffHeightsFromMusicXml(xml)).toBeCloseTo(2.45, 5);
  });
});

describe('stripLyricsFromMusicXml', () => {
  it('歌詞のみ除去し direction words は譜面表示用に残す', () => {
    const xml = `<?xml version="1.0"?><score-partwise><part><measure>
      <direction placement="below"><direction-type><words>Ab6</words></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><lyric number="1"><text>Ab6</text></lyric></note>
    </measure></part></score-partwise>`;
    const stripped = stripLyricsFromMusicXml(xml);
    expect(stripped).not.toContain('<lyric');
    expect(stripped).toContain('<words>Ab6</words>');
    expect(stripped).toContain('<pitch>');
  });
});

describe('collectChordOsmdMusicXmlAttacks — tie handling', () => {
  it('タイ続きノート（`<tie type="stop"/>`）はアタックに含めず、先頭のみアタックする', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><tie type="start"/></note>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><tie type="stop"/></note>`);

    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(1);
    expect(attacks[0].measureNumber).toBe(1);
    expect(attacks[0].beatStartInMeasure).toBeCloseTo(1);
    expect(attacks[0].midis).toEqual([60]);
  });

  it('`<notations><tied type="stop"/></notations>` のみでもタイ続きとして除外する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><notations><tied type="stop"/></notations></note>`);

    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(1);
    expect(attacks[0].beatStartInMeasure).toBeCloseTo(1);
    expect(attacks[0].midis).toEqual([60]);
  });

  it('和音で一部のみタイ続きなら、その構成音だけ MIDI から除外する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><tie type="stop"/></note>
<note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration></note>`);

    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(1);
    expect(attacks[0].beatStartInMeasure).toBeCloseTo(1);
    expect([...attacks[0].midis].sort((a, b) => a - b)).toEqual([60, 67]);
  });

  it('クラスタ先頭がタイ続きで続く構成音のみなら、その構成音だけのアタックとする', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><tie type="stop"/></note>
<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration></note>`);

    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(1);
    expect(attacks[0].midis).toEqual([64]);
  });
});

describe('voice 4 guide notes', () => {
  it('isChordOsmdNonTargetVoice は voice 4 のみ true', () => {
    expect(isChordOsmdNonTargetVoice(4)).toBe(true);
    expect(isChordOsmdNonTargetVoice(1)).toBe(false);
    expect(isChordOsmdNonTargetVoice(null)).toBe(false);
  });

  it('voice 4 のみの譜面は attacks / targets に含めない', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>4</voice></note>
<note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><voice>4</voice></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(0);

    const targets = buildChordOsmdRhythmTargets(
      {
        id: 'phrase-guide-only',
        stage_id: 'stage-1',
        order_index: 0,
        audio_url: '/phrase.mp3',
        loop_duration_sec: 8,
        audio_duration_sec: 8,
        note_count: 0,
      },
      120,
      4,
      attacks,
      true,
    );
    expect(targets).toHaveLength(0);
  });

  it('同小節で voice 1 と voice 4 が混在すると voice 1 のみ target', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>2</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
<backup><duration>2</duration></backup>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>4</voice></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(1);
    expect(attacks[0].midis).toEqual([60]);

    const targets = buildChordOsmdRhythmTargets(
      phrase([]),
      120,
      4,
      attacks,
      true,
    );
    expect(targets).toHaveLength(1);
    expect(targets[0].midiCounts).toEqual([{ midi: 60, count: 1 }]);
  });

  it('targetVoice:1 指定時は voice 1 のみ収集し voice 2/3 を除外する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>2</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
<note><chord/><pitch><step>E</step><alter>-1</alter><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
<backup><duration>2</duration></backup>
<note><pitch><step>G</step><octave>3</octave></pitch><duration>2</duration><voice>2</voice></note>
<backup><duration>2</duration></backup>
<note><pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch><duration>2</duration><voice>3</voice></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml, { targetVoice: 1 });
    expect(attacks).toHaveLength(1);
    expect(attacks[0].midis).toEqual([60, 63]);
  });

  it('targetVoice 未指定時は従来どおり voice 2 も収集する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>2</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
<backup><duration>2</duration></backup>
<note><pitch><step>G</step><octave>3</octave></pitch><duration>2</duration><voice>2</voice></note>`);
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(2);
  });

  it('applyChordOsmdGuideNoteColors は voice 4 の pitch 音符に薄い色を付与する', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>4</voice></note>`);
    const colored = applyChordOsmdGuideNoteColors(xml);
    expect(colored).toContain(`color="${CHORD_OSMD_GUIDE_NOTE_COLOR}"`);
    expect(colored.match(/color="/g)?.length).toBe(1);
    expect(colored.trimStart().startsWith('<?xml')).toBe(true);
  });

  it('applyChordOsmdGuideNoteColors は DOCTYPE 始まりでも OSMD 用に XML 宣言を付与する', () => {
    const xml = `<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><part id="P1"><measure number="1">
<attributes><divisions>1</divisions></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>4</voice></note>
</measure></part></score-partwise>`;
    const colored = applyChordOsmdGuideNoteColors(xml);
    expect(colored.trimStart().startsWith('<?xml')).toBe(true);
    expect(colored).not.toContain('<!DOCTYPE');
    expect(colored).toContain(`color="${CHORD_OSMD_GUIDE_NOTE_COLOR}"`);
  });

  it('voice 4 pitch がある小節の voice 1 rest は非表示にし、演奏小節の voice 1 は残す', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1"><part id="P1">
<measure number="1">
<attributes><divisions>1</divisions></attributes>
<note><rest/><duration>4</duration><voice>1</voice></note>
<backup><duration>4</duration></backup>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>4</voice></note>
</measure>
<measure number="2">
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
<note><rest/><duration>3</duration><voice>1</voice></note>
<backup><duration>4</duration></backup>
<note print-object="no"><rest/><duration>4</duration><voice>4</voice></note>
</measure>
</part></score-partwise>`;
    const display = applyChordOsmdGuideNoteColors(xml);
    const doc = new DOMParser().parseFromString(display, 'application/xml');
    const measures = Array.from(doc.getElementsByTagName('measure'));
    const measureNotes = (measure: Element): Element[] =>
      Array.from(measure.children).filter((el) => el.localName === 'note');

    const listenNotes = measureNotes(measures[0]);
    expect(listenNotes[0].getAttribute('print-object')).toBe('no');
    expect(listenNotes[0].getElementsByTagName('duration')[0]?.textContent).toBe('4');
    expect(listenNotes[1].getAttribute('color')).toBe(CHORD_OSMD_GUIDE_NOTE_COLOR);

    const playNotes = measureNotes(measures[1]);
    expect(playNotes[0].getAttribute('print-object')).toBeNull();
    expect(playNotes[1].getAttribute('print-object')).toBeNull();
    expect(playNotes[2].getAttribute('print-object')).toBe('no');
  });

  it('voice 4 を含む交互 staff 小節は staff 正規化で voice を潰さない', () => {
    const xml = miniChordOsmdScorePartwise(`<attributes><divisions>1</divisions><staves>2</staves></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>
<note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>4</voice><staff>1</staff></note>
<note><pitch><step>E</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><staff>2</staff></note>`);
    const normalized = normalizeChordOsmdMusicXml(xml);
    expect(normalized).toContain('<voice>4</voice>');
    expect(normalized).not.toContain('<backup>');
  });
});

describe('earTrainingOsmdUsesScoreTargets', () => {
  it('chord_osmd かつ未指定なら MusicXML 譜面ベース判定を使う', () => {
    expect(earTrainingOsmdUsesScoreTargets({ mode: 'chord_osmd', osmd_targets_from_score: undefined })).toBe(true);
  });

  it('chord_osmd で明示 true なら MusicXML 譜面ベース判定を使う', () => {
    expect(earTrainingOsmdUsesScoreTargets({ mode: 'chord_osmd', osmd_targets_from_score: true })).toBe(true);
  });

  it('chord_osmd で明示 false なら従来の chords タイミングに戻す', () => {
    expect(earTrainingOsmdUsesScoreTargets({ mode: 'chord_osmd', osmd_targets_from_score: false })).toBe(false);
  });

  it('chord_osmd 以外では false 扱い', () => {
    expect(earTrainingOsmdUsesScoreTargets({ mode: 'phrase', osmd_targets_from_score: undefined })).toBe(false);
  });
});

describe('collectChordOsmdMusicXmlAttacks accidentals', () => {
  const fMajorHeader = `
    <attributes>
      <divisions>1</divisions>
      <key><fifths>-1</fifths></key>
      <time><beats>4</beats><beat-type>4</beat-type></time>
    </attributes>`;

  it('Bb の MusicXML spelling を A# ではなく Bb として保持する', () => {
    const xml = `
      <score-partwise><part><measure number="1">
        ${fMajorHeader}
        <note>
          <pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch>
          <duration>1</duration>
          <type>quarter</type>
        </note>
      </measure></part></score-partwise>`;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks[0].midis).toEqual([70]);
    expect(attacks[0].spellings).toEqual(['Bb']);
  });

  it('`<accidental>natural</accidental>` のみ（`<alter>` なし）を B♮ として解釈する', () => {
    const xml = `
      <score-partwise><part><measure number="1">
        ${fMajorHeader}
        <note>
          <pitch><step>B</step><octave>4</octave></pitch>
          <duration>1</duration>
          <type>quarter</type>
          <accidental>natural</accidental>
        </note>
      </measure></part></score-partwise>`;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks).toHaveLength(1);
    expect(attacks[0].midis).toEqual([71]);
  });

  it('`<accidental>double-sharp</accidental>` のみを解釈する', () => {
    const xml = `
      <score-partwise><part><measure number="1">
        ${fMajorHeader}
        <note>
          <pitch><step>F</step><octave>4</octave></pitch>
          <duration>1</duration>
          <type>quarter</type>
          <accidental>double-sharp</accidental>
        </note>
      </measure></part></score-partwise>`;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks[0].midis).toEqual([67]);
  });

  it('`<accidental>flat-flat</accidental>` のみを解釈する', () => {
    const xml = `
      <score-partwise><part><measure number="1">
        ${fMajorHeader}
        <note>
          <pitch><step>B</step><octave>4</octave></pitch>
          <duration>1</duration>
          <type>quarter</type>
          <accidental>flat-flat</accidental>
        </note>
      </measure></part></score-partwise>`;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks[0].midis).toEqual([69]);
  });

  it('F major: `<step>B</step>` のみ（alter/accidental なし）は B♮ = MIDI 71', () => {
    const xml = `
      <score-partwise><part><measure number="1">
        ${fMajorHeader}
        <note>
          <pitch><step>B</step><octave>4</octave></pitch>
          <duration>1</duration>
          <type>quarter</type>
        </note>
      </measure></part></score-partwise>`;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks[0].midis).toEqual([71]);
  });

  it('Eb major: `<step>A</step>` のみ（alter/accidental なし）は A♮ = MIDI 69', () => {
    const ebMajorHeader = `
    <attributes>
      <divisions>1</divisions>
      <key><fifths>-3</fifths></key>
      <time><beats>4</beats><beat-type>4</beat-type></time>
    </attributes>`;
    const xml = `
      <score-partwise><part><measure number="1">
        ${ebMajorHeader}
        <note>
          <pitch><step>A</step><octave>4</octave></pitch>
          <duration>1</duration>
          <type>quarter</type>
        </note>
      </measure></part></score-partwise>`;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    expect(attacks[0].midis).toEqual([69]);
  });

  it('fifths -7..7 の全キーで、調号対象 step を natural として置いたとき自然音 MIDI になる', () => {
    const sharpSteps = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
    const flatSteps = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

    for (let fifths = -7; fifths <= 7; fifths += 1) {
      const stepsToTest = fifths > 0
        ? sharpSteps.slice(0, fifths)
        : fifths < 0
          ? flatSteps.slice(0, Math.abs(fifths))
          : [];

      for (const step of stepsToTest) {
        const header = `
    <attributes>
      <divisions>1</divisions>
      <key><fifths>${fifths}</fifths></key>
    </attributes>`;
        const xml = `
      <score-partwise><part><measure number="1">
        ${header}
        <note>
          <pitch><step>${step}</step><octave>4</octave></pitch>
          <duration>1</duration>
        </note>
      </measure></part></score-partwise>`;
        const attacks = collectChordOsmdMusicXmlAttacks(xml);
        const expectedMidi = Note.midi(`${step}4`);
        expect(expectedMidi, `fifths=${fifths} step=${step}`).not.toBeNull();
        expect(attacks[0]?.midis, `fifths=${fifths} step=${step}`).toEqual([expectedMidi]);
      }
    }
  });
});

describe('ensureMusicXmlDeclaration', () => {
  it('DOCTYPE 付き Finale 出力から DOCTYPE を除去し XML 宣言を残す', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><part id="P1"><measure number="1"><note><rest/></note></measure></part></score-partwise>`;
    const prepared = ensureMusicXmlDeclaration(xml);
    expect(prepared.trimStart().startsWith('<?xml')).toBe(true);
    expect(prepared).not.toContain('<!DOCTYPE');
    expect(prepared).toContain('<score-partwise');
  });

  it('DOCTYPE のみ始まりでも XML 宣言を付与して DOCTYPE を除去する', () => {
    const xml = `<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><part id="P1"><measure number="1"><note><rest/></note></measure></part></score-partwise>`;
    const prepared = ensureMusicXmlDeclaration(xml);
    expect(prepared.trimStart().startsWith('<?xml')).toBe(true);
    expect(prepared).not.toContain('<!DOCTYPE');
  });

  it('stripMusicXmlDoctype は DOCTYPE 行だけを落とす', () => {
    const xml = `<?xml version="1.0"?>\n<!DOCTYPE score-partwise PUBLIC "x" "y">\n<score-partwise/>`;
    expect(stripMusicXmlDoctype(xml)).toBe('<?xml version="1.0"?>\n<score-partwise/>');
  });
});

describe('mq-b4-5-1-1 Ch5 Q1 theme MusicXML', () => {
  const themePath = 'public/sozai/mq-b4-5-1-1.musicxml';

  it('原譜から OSMD 判定ターゲット 80 個を生成する（84 pitch のうちタイ続き等 4 音除外）', () => {
    const raw = readFileSync(themePath, 'utf8');
    expect(raw).not.toContain('<!DOCTYPE');
    const prepared = ensureMusicXmlDeclaration(normalizeChordOsmdMusicXml(raw));
    expect(prepared).not.toContain('<!DOCTYPE');
    const attacks = collectChordOsmdMusicXmlAttacks(prepared);
    const phrase: EarTrainingPhrase = {
      id: 'mq-b4-5-1-1-ph',
      stage_id: 'mq-b4-5-1-1-osmd',
      order_index: 0,
      audio_url: 'https://jazzify-cdn.com/sozai/mq-b4-5-1-1.mp3',
      loop_duration_sec: 60,
      audio_duration_sec: 60,
      note_count: 0,
    };
    const targets = buildChordOsmdRhythmTargets(phrase, 100, 4, attacks, true, 0, null, true, prepared);
    expect(attacks).toHaveLength(80);
    expect(targets).toHaveLength(80);
    expect(targets[0]?.measureNumber).toBe(2);
  });
});

describe('bluesy licks bundled MusicXML', () => {
  const phrase1Path = 'public/sozai/bluesy-licks/bluesy-licks-01-240_loop4_ci.musicxml';

  it('正規化後も OSMD 判定ターゲットが生成される', () => {
    const raw = readFileSync(phrase1Path, 'utf8');
    const normalized = normalizeChordOsmdMusicXml(raw);
    const attacks = collectChordOsmdMusicXmlAttacks(normalized);
    const phrase: EarTrainingPhrase = {
      id: 'x',
      stage_id: 'y',
      order_index: 0,
      audio_url: 'u',
      loop_duration_sec: 66,
      audio_duration_sec: 66,
      note_count: 0,
    };
    const targets = buildChordOsmdRhythmTargets(phrase, 120, 4, attacks, true);
    expect(attacks.length).toBeGreaterThan(0);
    expect(targets.length).toBeGreaterThan(0);
  });

  it('フレーズ2の B♮（accidental のみ）を 71 として収集する', () => {
    const phrase2Path = 'public/sozai/bluesy-licks/bluesy-licks-02-160_loop4_ci.musicxml';
    const raw = readFileSync(phrase2Path, 'utf8');
    const normalized = normalizeChordOsmdMusicXml(raw);
    const attacks = collectChordOsmdMusicXmlAttacks(normalized);
    expect(attacks.some(attack => attack.midis.includes(71))).toBe(true);
  });
});

describe('chordOsmdBeatToTargetTimeSec swing', () => {
  it('裏拍8分（拍内0.5）を2/3拍位置にずらす', () => {
    const even = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, false);
    const swing = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, true);
    expect(even).toBeCloseTo(0.25, 5);
    expect(swing).toBeCloseTo((60 / 120) * CHORD_OSMD_SWING_LONG_EIGHTH_RATIO, 5);
    expect(swing).toBeGreaterThan(even);
  });

  it('表拍はスイングでも変わらない', () => {
    const even = chordOsmdBeatToTargetTimeSec(1, 1, 120, 4, false);
    const swing = chordOsmdBeatToTargetTimeSec(1, 1, 120, 4, true);
    expect(swing).toBeCloseTo(even, 5);
  });

  it('16分を含む拍では裏拍0.5をスイングしない', () => {
    const straightKeys = new Set(['1:0']);
    const even = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, false);
    const guarded = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, true, straightKeys);
    expect(guarded).toBeCloseTo(even, 5);
  });

  it('別パートの三連符は左手裏拍のスイングを止めない', () => {
    const straightKeys = new Set(['1:0', '0:1:1:0']);
    const even = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, false);
    const left = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, true, straightKeys, { partIndex: 1, staff: 1 });
    const right = chordOsmdBeatToTargetTimeSec(1, 1.5, 120, 4, true, straightKeys, { partIndex: 0, staff: 1 });
    expect(left).toBeGreaterThan(even);
    expect(right).toBeCloseTo(even, 5);
  });
});

describe('resolveEarTrainingOsmdTargetsFromScore', () => {
  it('chord_osmd 未指定時は true を返す', () => {
    expect(resolveEarTrainingOsmdTargetsFromScore({ mode: 'chord_osmd', osmd_targets_from_score: undefined })).toBe(true);
  });

  it('chord_osmd 明示 false は false を返す', () => {
    expect(resolveEarTrainingOsmdTargetsFromScore({ mode: 'chord_osmd', osmd_targets_from_score: false })).toBe(false);
  });

  it('phrase モードでは undefined を維持', () => {
    expect(resolveEarTrainingOsmdTargetsFromScore({ mode: 'phrase', osmd_targets_from_score: undefined })).toBeUndefined();
  });
});

describe('findFirstIncompleteChordOsmdTarget', () => {
  it('最初の未完成ターゲットを返す', () => {
    const targets = [
      { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: 0, midiCounts: [] },
      { id: 'b', label: 'B', measureNumber: 2, targetTimeSec: 1, midiCounts: [] },
    ];
    const incomplete = new Set(['b']);
    expect(findFirstIncompleteChordOsmdTarget(targets, id => incomplete.has(id))?.id).toBe('b');
  });

  it('全完了時は null', () => {
    const targets = [
      { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: 0, midiCounts: [] },
    ];
    expect(findFirstIncompleteChordOsmdTarget(targets, () => false)).toBeNull();
  });
});

describe('areAllChordOsmdTargetsCompleted', () => {
  it('全ターゲット完了時のみ true', () => {
    const targets = [
      { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: 0, midiCounts: [] },
      { id: 'b', label: 'B', measureNumber: 2, targetTimeSec: 1, midiCounts: [] },
    ];
    const completed = new Set(['a']);
    expect(areAllChordOsmdTargetsCompleted(targets, id => completed.has(id))).toBe(false);
    completed.add('b');
    expect(areAllChordOsmdTargetsCompleted(targets, id => completed.has(id))).toBe(true);
  });
});

describe('chord osmd symmetric judgment window', () => {
  it('精密モードと同じ ±250ms 窓で入力を受け付ける', () => {
    expect(isPhraseTimeInChordOsmdJudgmentWindow(0.25, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(0.251, 0)).toBe(false);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(-0.25, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(-0.251, 0)).toBe(false);
  });

  it('遅れミスはターゲット+250ms超過で確定', () => {
    expect(hasChordOsmdJudgmentWindowExpired(0.25, 0)).toBe(false);
    expect(hasChordOsmdJudgmentWindowExpired(0.251, 0)).toBe(true);
  });

  it('音声入力の到着猶予でミス確定を遅延できる', () => {
    expect(hasChordOsmdJudgmentWindowExpired(0.5, 0, 0.25, 0.25)).toBe(false);
    expect(hasChordOsmdJudgmentWindowExpired(0.501, 0, 0.25, 0.25)).toBe(true);
  });
});

describe('isPhraseTimeInChordOsmdVoicingHintWindow', () => {
  it('ジャストから100msの間だけ点灯する', () => {
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(0, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(0.1, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(0.101, 0)).toBe(false);
  });

  it('ジャストより手前では点灯しない', () => {
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(-0.001, 0)).toBe(false);
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(-0.1, 0)).toBe(false);
  });

  it('判定窓には干渉しない（窓内でもヒントは消えている）', () => {
    expect(isPhraseTimeInChordOsmdJudgmentWindow(-0.1, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(-0.1, 0)).toBe(false);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(0.15, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(0.15, 0)).toBe(false);
  });

  it('練習速度で伸ばした長さを受け取れる', () => {
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(0.05, 0, 0.06)).toBe(true);
    expect(isPhraseTimeInChordOsmdVoicingHintWindow(-0.01, 0, 0.06)).toBe(false);
  });
});

describe('chordOsmdHammerLeadSec', () => {
  it('1小節・4/4 なら4拍前', () => {
    expect(chordOsmdHammerLeadBeats(4, 1)).toBe(4);
    expect(chordOsmdHammerLeadSec(120, 4, 1)).toBeCloseTo(2, 5);
  });

  it('1小節・3/4 なら3拍前', () => {
    expect(chordOsmdHammerLeadBeats(3, 1)).toBe(3);
    expect(chordOsmdHammerLeadSec(120, 3, 1)).toBeCloseTo(1.5, 5);
  });

  it('2小節・4/4 なら8拍前', () => {
    expect(chordOsmdHammerLeadBeats(4, 2)).toBe(8);
    expect(chordOsmdHammerLeadSec(120, 4, 2)).toBeCloseTo(4, 5);
  });
});

describe('chord osmd parry span finish', () => {
  const BPM = 120;
  const BEATS = 4;
  const beat = (measure: number, beatInMeasure: number, beatsPerMeasure = BEATS): number => (
    ((measure - 1) * beatsPerMeasure + (beatInMeasure - 1)) * (60 / BPM)
  );

  const targets = [
    { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: beat(1, 1), orderIndex: 0, midiCounts: [] },
    { id: 'b', label: 'B', measureNumber: 1, targetTimeSec: beat(1, 2), orderIndex: 1, midiCounts: [] },
    { id: 'c', label: 'C', measureNumber: 2, targetTimeSec: beat(2, 1), orderIndex: 2, midiCounts: [] },
    { id: 'd', label: 'D', measureNumber: 2, targetTimeSec: beat(2, 1) + 0.25, orderIndex: 3, midiCounts: [] },
    { id: 'e', label: 'E', measureNumber: 2, targetTimeSec: beat(2, 2), orderIndex: 4, midiCounts: [] },
  ];

  it('finish 小節はアンカー小節 + n', () => {
    expect(resolveChordOsmdParrySpanFinishMeasure(1, 1)).toBe(2);
    expect(resolveChordOsmdParrySpanFinishMeasure(3, 2)).toBe(5);
  });

  it('ヒット拍 K → finish 拍 max(1, K-1)', () => {
    expect(resolveChordOsmdParrySpanFinishBeatInMeasure(1)).toBe(1);
    expect(resolveChordOsmdParrySpanFinishBeatInMeasure(2)).toBe(1);
    expect(resolveChordOsmdParrySpanFinishBeatInMeasure(3)).toBe(2);
    expect(resolveChordOsmdParrySpanFinishBeatInMeasure(4)).toBe(3);
  });

  it('2拍目ヒット・1小節スパンでは次小節1拍目最後が finish', () => {
    const anchor = toChordOsmdParrySpanAnchor(targets[1]);
    expect(resolveChordOsmdBeatInMeasure(1, targets[1].targetTimeSec, BPM, BEATS)).toBe(2);
    expect(resolveChordOsmdParrySpanFinishBeatInMeasure(2)).toBe(1);

    const first = resolveChordOsmdParrySpanState(
      targets, targets[1], null, 1, BPM, BEATS, false,
    );
    expect(first.isFinish).toBe(false);
    expect(first.extendVisualSlow).toBe(false);
    expect(first.finishTarget?.id).toBe('d');

    const mid = resolveChordOsmdParrySpanState(
      targets, targets[2], first.anchor, 1, BPM, BEATS, false,
    );
    expect(mid.isFinish).toBe(false);
    expect(mid.extendVisualSlow).toBe(true);

    const finish = resolveChordOsmdParrySpanState(
      targets, targets[3], mid.anchor, 1, BPM, BEATS, false,
    );
    expect(finish.isFinish).toBe(true);
    expect(finish.extendVisualSlow).toBe(false);
  });

  it('同一拍に複数音がある場合は区間内最後の音が finish', () => {
    const anchor = toChordOsmdParrySpanAnchor(targets[1]);
    const finish = findLastChordOsmdTargetInParrySpan(targets, anchor, 1, BPM, BEATS, false);
    expect(finish?.id).toBe('d');
    expect(findLastChordOsmdTargetOnBeatInMeasure(targets, 2, 1, BPM, BEATS)?.id).toBe('d');
  });

  it('3拍目ヒット・1小節スパンでは次小節2拍目いっぱいまでが区間', () => {
    const beat3Targets = [
      { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: beat(1, 3), orderIndex: 0, midiCounts: [] },
      { id: 'b', label: 'B', measureNumber: 2, targetTimeSec: beat(2, 1), orderIndex: 1, midiCounts: [] },
      { id: 'c', label: 'C', measureNumber: 2, targetTimeSec: beat(2, 2), orderIndex: 2, midiCounts: [] },
      { id: 'd', label: 'D', measureNumber: 2, targetTimeSec: beat(2, 3), orderIndex: 3, midiCounts: [] },
    ];
    const anchor = toChordOsmdParrySpanAnchor(beat3Targets[0]);
    expect(resolveChordOsmdParrySpanFinishBeatInMeasure(3)).toBe(2);
    const spanEndSec = resolveChordOsmdParrySpanEndSec(anchor, 1, BPM, BEATS, false);
    expect(findLastChordOsmdTargetInParrySpan(beat3Targets, anchor, 1, BPM, BEATS, false)?.id).toBe('c');
    expect(isChordOsmdTargetInParrySpan(beat3Targets[3], anchor, spanEndSec)).toBe(false);
    expect(
      resolveChordOsmdParrySpanState(beat3Targets, beat3Targets[2], anchor, 1, BPM, BEATS, false).isFinish,
    ).toBe(true);
  });

  it('区間内にアンカーだけのときアンカーが finish', () => {
    const sparse = [
      { id: 'solo', label: 'S', measureNumber: 1, targetTimeSec: beat(1, 1), orderIndex: 0, midiCounts: [] },
    ];
    const state = resolveChordOsmdParrySpanState(sparse, sparse[0], null, 1, BPM, BEATS, false);
    expect(state.isFinish).toBe(true);
    expect(state.finishTarget?.id).toBe('solo');
  });

  it('3/4 でも finish 拍と区間終端が正しい', () => {
    const BEATS34 = 3;
    const beat34 = (measure: number, beatInMeasure: number): number => beat(measure, beatInMeasure, BEATS34);
    const targets34 = [
      { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: beat34(1, 3), orderIndex: 0, midiCounts: [] },
      { id: 'b', label: 'B', measureNumber: 2, targetTimeSec: beat34(2, 1), orderIndex: 1, midiCounts: [] },
      { id: 'c', label: 'C', measureNumber: 2, targetTimeSec: beat34(2, 2), orderIndex: 2, midiCounts: [] },
      { id: 'd', label: 'D', measureNumber: 2, targetTimeSec: beat34(2, 3), orderIndex: 3, midiCounts: [] },
    ];
    const anchor = toChordOsmdParrySpanAnchor(targets34[0]);
    const spanEndSec = resolveChordOsmdParrySpanEndSec(anchor, 1, BPM, BEATS34, false);
    expect(spanEndSec).toBeCloseTo(beat34(2, 3), 5);
    expect(findLastChordOsmdTargetInParrySpan(targets34, anchor, 1, BPM, BEATS34, false)?.id).toBe('c');
  });

  it('2小節スパンではアンカーから2小節後の finish 拍末尾まで', () => {
    const targets2 = [
      { id: 'a', label: 'A', measureNumber: 1, targetTimeSec: beat(1, 1), orderIndex: 0, midiCounts: [] },
      { id: 'b', label: 'B', measureNumber: 1, targetTimeSec: beat(1, 2), orderIndex: 1, midiCounts: [] },
      { id: 'c', label: 'C', measureNumber: 2, targetTimeSec: beat(2, 1), orderIndex: 2, midiCounts: [] },
      { id: 'd', label: 'D', measureNumber: 3, targetTimeSec: beat(3, 1), orderIndex: 3, midiCounts: [] },
      { id: 'e', label: 'E', measureNumber: 3, targetTimeSec: beat(3, 1) + 0.25, orderIndex: 4, midiCounts: [] },
    ];
    const first = resolveChordOsmdParrySpanState(
      targets2, targets2[0], null, 2, BPM, BEATS, false,
    );
    expect(first.finishTarget?.id).toBe('e');

    const finish = resolveChordOsmdParrySpanState(
      targets2, targets2[4], toChordOsmdParrySpanAnchor(targets2[0]), 2, BPM, BEATS, false,
    );
    expect(finish.isFinish).toBe(true);
  });
});

describe('pickEarliestChordOsmdTargetIndex', () => {
  it('同音連打で遅れた入力を次のノーツではなく最古の pending に当てる', () => {
    const judgedTimes = [0, 0.25, 0.5, 0.75];
    const canMatch = [false, true, true, false];
    expect(pickEarliestChordOsmdTargetIndex(
      judgedTimes.length,
      0.38,
      (index) => judgedTimes[index] ?? 0,
      (index) => canMatch[index] ?? false,
    )).toBe(1);
    expect(pickNearestChordOsmdTargetIndex(
      judgedTimes.length,
      0.38,
      (index) => judgedTimes[index] ?? 0,
      (index) => canMatch[index] ?? false,
    )).toBe(2);
  });

  it('窓外の候補は選ばず、完了済みは飛ばす', () => {
    const judgedTimes = [0, 0.25, 0.5];
    const canMatch = [false, false, true];
    expect(pickEarliestChordOsmdTargetIndex(
      judgedTimes.length,
      0.05,
      (index) => judgedTimes[index] ?? 0,
      (index) => canMatch[index] ?? false,
    )).toBeNull();
    expect(pickEarliestChordOsmdTargetIndex(
      judgedTimes.length,
      0.55,
      (index) => judgedTimes[index] ?? 0,
      (index) => canMatch[index] ?? false,
    )).toBe(2);
  });

  it('遅い側は +250ms で閉じる（到着猶予は加算しない）', () => {
    const judgedTimes = [1.0];
    expect(pickEarliestChordOsmdTargetIndex(
      1,
      1.24,
      (index) => judgedTimes[index] ?? 0,
      () => true,
    )).toBe(0);
    expect(pickEarliestChordOsmdTargetIndex(
      1,
      1.26,
      (index) => judgedTimes[index] ?? 0,
      () => true,
    )).toBeNull();
  });
});

describe('pickNearestChordOsmdTargetIndex', () => {
  it('窓内の複数候補から判定点に最も近い index を選ぶ', () => {
    const judgedTimes = [0, 0.5];
    const canMatch = [true, true];
    expect(pickNearestChordOsmdTargetIndex(
      judgedTimes.length,
      0.48,
      (index) => judgedTimes[index],
      (index) => canMatch[index],
    )).toBe(1);
  });

  it('窓外の候補は選ばない', () => {
    const judgedTimes = [0, 1];
    const canMatch = [true, true];
    expect(pickNearestChordOsmdTargetIndex(
      judgedTimes.length,
      0.05,
      (index) => judgedTimes[index],
      (index) => canMatch[index],
    )).toBe(0);
  });

  it('canMatchTarget が false の候補は無視する', () => {
    const judgedTimes = [0, 0.1];
    const canMatch = [false, true];
    expect(pickNearestChordOsmdTargetIndex(
      judgedTimes.length,
      0.08,
      (index) => judgedTimes[index],
      (index) => canMatch[index],
    )).toBe(1);
  });
});

describe('countMusicXmlParts', () => {
  it('counts part elements and ignores score-part', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"/></part-list>
  <part id="P1"><measure number="1"/></part>
</score-partwise>`;
    expect(countMusicXmlParts(xml)).toBe(1);
    expect(countMusicXmlParts(xml.replace('</score-partwise>', '<part id="P2"></part></score-partwise>'))).toBe(2);
    expect(countMusicXmlParts('<score-partwise><parsererror/></score-partwise>')).toBeNull();
  });
});

describe('musicXmlIgnoresOctave', () => {
  const singlePartXml = (inner: string) => `<?xml version="1.0"?>
<score-partwise>
  <part-list><score-part id="P1"/></part-list>
  <part id="P1"><measure number="1">${inner}</measure></part>
</score-partwise>`;

  it('単譜表 1 パートだけオクターブを無視する', () => {
    expect(musicXmlIgnoresOctave(singlePartXml('<attributes><staves>1</staves></attributes>'))).toBe(true);
  });

  it('大譜表 1 パートはオクターブ一致を要求する', () => {
    expect(musicXmlIgnoresOctave(singlePartXml('<attributes><staves>2</staves></attributes>'))).toBe(false);
  });

  it('2 パートはオクターブ一致を要求する', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise>
  <part id="P1"><measure number="1"/></part>
  <part id="P2"><measure number="1"/></part>
</score-partwise>`;
    expect(musicXmlIgnoresOctave(xml)).toBe(false);
  });

  it('パース失敗時はオクターブ一致を要求する', () => {
    expect(musicXmlIgnoresOctave('<score-partwise><parsererror/></score-partwise>')).toBe(false);
  });
});

describe('CHORD_OSMD judgment window constants', () => {
  it('early 250ms / late 250ms', () => {
    expect(CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC).toBe(0.25);
    expect(CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC).toBe(0.25);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(0.24, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(0.26, 0)).toBe(false);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(-0.24, 0)).toBe(true);
    expect(isPhraseTimeInChordOsmdJudgmentWindow(-0.26, 0)).toBe(false);
  });
});

describe('osmdBattlePhraseXml', () => {
  it('第2フレーズの原譜9〜10小節目をパートごとに1〜2として扱う', () => {
    const measures = '<measure number="9"/><measure number="10"/>';
    const xml = '<score-partwise><part id="P1">' + measures + '</part><part id="P2">' + measures + '</part></score-partwise>';
    const parsed = new DOMParser().parseFromString(osmdBattlePhraseXml(xml), 'application/xml');
    expect(Array.from(parsed.querySelectorAll('measure'), node => node.getAttribute('number')))
      .toEqual(['1', '2', '1', '2']);
  });
});
