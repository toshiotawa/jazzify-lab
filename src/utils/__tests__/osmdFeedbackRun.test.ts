import { describe, expect, it, vi } from 'vitest';
import { buildChordOsmdRhythmTargetsWithMeta } from '../earTrainingCanonicalPhraseNotes';
import { buildChordOsmdRhythmTargets, collectChordOsmdMusicXmlAttacks } from '../earTrainingChordOsmd';
import { OsmdFeedbackRun } from '../osmdFeedbackRun';

const score = () => ({
  bind: vi.fn(), hit: vi.fn(), pulse: vi.fn(), stop: vi.fn(), reset: vi.fn(),
});

function setup() {
  const targets = [0, 0, 0.125, 0.25].map((targetTimeSec, orderIndex) => ({
    id: String(orderIndex), orderIndex, label: '', targetTimeSec, measureNumber: 2,
    midiCounts: [{ midi: 60, count: 1 }],
    feedbackAttack: {
      measureNumber: 2, beatStartInMeasure: 1 + targetTimeSec * 2,
      staff: orderIndex === 1 ? 2 as const : 1 as const, partIndex: 0,
      voice: 2, midis: [60],
    },
  }));
  const states = targets.map(() => ({ completed: false, failed: false }));
  const runtime = new Map(targets.map(({ id }, i) => [id, states[i]]));
  const run = new OsmdFeedbackRun(targets, runtime, t => t / 2 + 0.5);
  const view = score();
  run.attach(view);
  return { run, states, view };
}

describe('OSMD feedback during one judgment run', () => {
  it('keeps XML positions while grouping calibrated onsets and limiting fast pulses', () => {
    const { run, view } = setup();
    expect(view.bind.mock.calls[0][0][1]).toEqual({
      id: '1', measureNumber: 2, beatStartInMeasure: 1, staff: 2, partIndex: 0, voice: 2, count: 1,
    });
    run.tick(0.49);
    expect(view.pulse).not.toHaveBeenCalled();
    run.tick(0.5);
    run.tick(0.51);
    expect(view.pulse.mock.calls).toEqual([['0', 62.5], ['1', 62.5]]);
  });

  it('uses judgment state for early hits, failed targets and redraws', () => {
    const { run, states, view } = setup();
    run.hit('0');
    expect(view.hit).not.toHaveBeenCalled();
    states[0].completed = true;
    states[1].failed = true;
    run.hit('0');
    expect(view.hit).toHaveBeenCalledWith('0');
    run.tick(0.5);
    expect(view.pulse).not.toHaveBeenCalled();
    const next = score();
    run.attach(next);
    expect(view.reset).toHaveBeenCalledOnce();
    expect(next.hit.mock.calls).toEqual([['0']]);
    run.tick(0.5625);
    expect(next.pulse.mock.calls).toEqual([['2', 62.5]]);
    run.attach(null);
    run.hit('0');
    expect(next.hit).toHaveBeenCalledOnce();
  });

  it('skips missed onsets on resume and never repeats a pulse after a backward seek', () => {
    const { run, view } = setup();
    run.tick(0.49);
    run.stop();
    run.tick(0.6);
    expect(view.pulse).not.toHaveBeenCalled();
    run.tick(0.625);
    run.tick(0.49);
    run.tick(0.625);
    expect(view.pulse).toHaveBeenCalledOnce();
    expect(view.pulse).toHaveBeenCalledWith('3', expect.closeTo(100));
  });
});

describe('OSMD feedback source attacks', () => {
  const phrase = {
    id: 'p', stage_id: 's', order_index: 0, audio_url: '', loop_duration_sec: 2,
    audio_duration_sec: 2, note_count: 2, chords: [],
  };
  const note = (staff: number, voice: number, tie = '') =>
    `<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>
     ${tie}<voice>${voice}</voice><staff>${staff}</staff></note>`;
  const xml = `<score-partwise><part id="P1"><measure number="1">
    <attributes><divisions>2</divisions><staves>2</staves></attributes>
    ${note(1, 1)}<note><rest/><duration>1</duration></note>
    ${note(1, 4)}${note(1, 1, '<tie type="stop"/>')}
    <backup><duration>4</duration></backup>
    ${note(2, 2)}
    </measure></part></score-partwise>`;

  it('keeps both unison staves despite MIDI offsets, omitting guide notes and tie stops', () => {
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const built = buildChordOsmdRhythmTargetsWithMeta(
      phrase, 120, 4, attacks, true, 0, [{ midi: 60, startSec: 0.05 }], true, xml,
    );
    expect(built.targets).toHaveLength(2);
    expect(built.targets.some(t => t.targetTimeSec === 0.05)).toBe(true);
    expect(built.targets.map(t => t.feedbackAttack)).toEqual(expect.arrayContaining([
      expect.objectContaining({ staff: 1, voice: 1, beatStartInMeasure: 1 }),
      expect.objectContaining({ staff: 2, voice: 2, beatStartInMeasure: 1 }),
    ]));
  });

  it('declines ambiguous MIDI matches and leaves the judgment data unchanged', () => {
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const midi = [{ midi: 60, startSec: 0 }];
    const ambiguous = buildChordOsmdRhythmTargets(phrase, 120, 4, attacks, false, 0, midi);
    const unique = buildChordOsmdRhythmTargets(phrase, 120, 4, attacks.slice(0, 1), false, 0, midi);
    expect(ambiguous[0].feedbackAttack).toBeUndefined();
    expect(unique[0]).toEqual({ ...ambiguous[0], feedbackAttack: attacks[0] });
  });
});
