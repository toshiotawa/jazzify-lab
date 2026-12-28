import { describe, expect, it } from 'vitest';
import {
  GROUPS,
  SCALES,
  fingeringMask,
  soundingMidis,
} from '../rules';
import { createKeyInput } from '../input';
import { createRun, currentNote, guideTone, judge, phraseNotes } from '../session';
import { stageLayout } from '../presentation';
import layout from '../art/layout.json';

const labels = (id: keyof typeof SCALES): string[] => SCALES[id].notes.map((note) => note.label);

describe('運指レインボウの音階', () => {
  it('12キーの上昇音と調号を持つ', () => {
    expect(labels('C')).toEqual(['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6']);
    expect(labels('F')).toEqual(['F4', 'G4', 'A4', 'B♭4', 'C5', 'D5', 'E5', 'F5']);
    expect(labels('Bb')).toEqual(['B♭4', 'C5', 'D5', 'E♭5', 'F5', 'G5', 'A5', 'B♭5']);
    expect(labels('Eb')).toEqual(['E♭5', 'F5', 'G5', 'A♭5', 'B♭5', 'C6', 'D6', 'E♭6']);
    expect(labels('Ab')).toEqual(['A♭4', 'B♭4', 'C5', 'D♭5', 'E♭5', 'F5', 'G5', 'A♭5']);
    expect(labels('Db')).toEqual(['D♭5', 'E♭5', 'F5', 'G♭5', 'A♭5', 'B♭5', 'C6', 'D♭6']);
    expect(labels('Gb')).toEqual(['G♭4', 'A♭4', 'B♭4', 'C♭5', 'D♭5', 'E♭5', 'F5', 'G♭5']);
    expect(labels('B')).toEqual(['B4', 'C♯5', 'D♯5', 'E5', 'F♯5', 'G♯5', 'A♯5', 'B5']);
    expect(labels('E')).toEqual(['E5', 'F♯5', 'G♯5', 'A5', 'B5', 'C♯6', 'D♯6', 'E6']);
    expect(labels('A')).toEqual(['A4', 'B4', 'C♯5', 'D5', 'E5', 'F♯5', 'G♯5', 'A5']);
    expect(labels('D')).toEqual(['D5', 'E5', 'F♯5', 'G5', 'A5', 'B5', 'C♯6', 'D6']);
    expect(labels('G')).toEqual(['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F♯5', 'G5']);
    expect(SCALES.C.fifths).toBe(0);
    expect(SCALES.F.fifths).toBe(-1);
    expect(SCALES.Gb.fifths).toBe(-6);
    expect(SCALES.B.fifths).toBe(5);
    expect(SCALES.Gb.notes[3]?.midi).toBe(71);
  });

  it('中音域の標準運指だけを使う', () => {
    expect(SCALES.F.notes[0]?.keys).toEqual(['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyJ', 'Semicolon']);
    expect(SCALES.C.notes[0]?.keys).toEqual(['KeyF', 'Semicolon']);
    expect(SCALES.C.notes[1]?.keys).toEqual(['Space', 'KeyD', 'KeyS', 'KeyJ', 'KeyK', 'KeyL']);
    expect(SCALES.C.notes[2]?.keys).toEqual(['Space', 'KeyF', 'KeyD', 'KeyS', 'KeyJ', 'KeyK', 'Semicolon']);
    expect(SCALES.Bb.notes[0]?.keys).toEqual(['Space', 'KeyF', 'KeyJ', 'Semicolon']);
    expect(SCALES.Eb.notes[7]?.keys).toEqual([
      'Space', 'KeyF', 'KeyD', 'KeyS', 'KeyA', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon',
    ]);
    expect(SCALES.E.notes[7]?.keys).toEqual(['Space', 'KeyF', 'KeyD', 'KeyJ', 'KeyK', 'Semicolon']);
    expect(SCALES.Eb.notes[6]?.keys).toEqual(['Space', 'KeyD', 'KeyS', 'Semicolon']);
    expect(soundingMidis(['C'])).toEqual([72, 74, 76, 77, 79, 81, 83, 84]);
  });
});

describe('運指レインボウの進行', () => {
  it('上昇で7色、主音でキラキラし、下降は右からかかる', () => {
    const run = createRun(['C']);
    const play = (id: number): ReturnType<typeof judge> => judge(run, fingeringMask(SCALES.C.notes[id]?.keys ?? []));
    expect(phraseNotes(run).map((note) => note.label)).toEqual(['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6']);
    expect(play(0).colors).toBe(1);
    judge(run, 0);
    play(1);
    judge(run, 0);
    play(2);
    judge(run, 0);
    play(3);
    judge(run, 0);
    play(4);
    judge(run, 0);
    play(5);
    judge(run, 0);
    const seventh = play(6);
    expect(seventh).toMatchObject({ matched: true, colors: 7, sparkle: false, rainbowDone: false, fromRight: false });
    judge(run, 0);
    const top = play(7);
    expect(top).toMatchObject({ matched: true, colors: 7, sparkle: true, rainbowDone: true });
    expect(run.score).toBe(1);
    expect(run.direction).toBe('down');
    expect(phraseNotes(run).map((note) => note.label)).toEqual(['B5', 'A5', 'G5', 'F5', 'E5', 'D5', 'C5']);
    judge(run, 0);
    const down = play(6);
    expect(down.fromRight).toBe(true);
    expect(down.colors).toBe(1);
  });

  it('同じCが続くときはキィを離してから押し直す', () => {
    const run = createRun(['C']);
    const c = fingeringMask(SCALES.C.notes[0]?.keys ?? []);
    for (const index of [0, 1, 2, 3, 4, 5, 6, 7]) {
      judge(run, fingeringMask(SCALES.C.notes[index]?.keys ?? []));
      judge(run, 0);
    }
    for (const index of [6, 5, 4, 3, 2, 1]) {
      judge(run, fingeringMask(SCALES.C.notes[index]?.keys ?? []));
      judge(run, 0);
    }
    const last = judge(run, c);
    expect(last.rainbowDone).toBe(true);
    expect(run.score).toBe(2);
    expect(currentNote(run).label).toBe('C5');
    expect(judge(run, 0).matched).toBe(false);
    expect(judge(run, c).matched).toBe(true);
    expect(run.score).toBe(2);
  });

  it('トレーニングは組のキーを順に回す', () => {
    const run = createRun(GROUPS.cfbbeb);
    const finishScale = (): void => {
      const up = phraseNotes(run);
      for (const note of up) {
        judge(run, fingeringMask(note.keys));
        judge(run, 0);
      }
      const down = phraseNotes(run);
      for (const note of down) {
        judge(run, fingeringMask(note.keys));
        judge(run, 0);
      }
    };
    finishScale();
    expect(currentNote(run).label).toBe('F4');
    finishScale();
    expect(currentNote(run).label).toBe('B♭4');
    expect(run.score).toBe(4);
  });
});

describe('運指レインボウの入力', () => {
  const cMask = fingeringMask(['KeyF', 'Semicolon']);
  const has = (mask: number, key: 'KeyF' | 'KeyJ' | 'Semicolon'): boolean =>
    (mask & fingeringMask([key])) !== 0;

  it('必要なキィは離しても残り、間違ったキィは指を離すと消える', () => {
    const input = createKeyInput();
    input.setTarget(cMask);
    input.pressCode('KeyF', false);
    input.releaseCode('KeyF');
    expect(has(input.mask(), 'KeyF')).toBe(true);
    input.pressCode('KeyJ', false);
    expect(has(input.mask(), 'KeyJ')).toBe(true);
    input.releaseCode('KeyJ');
    expect(has(input.mask(), 'KeyJ')).toBe(false);
    expect(has(input.mask(), 'KeyF')).toBe(true);
    input.pressCode('Semicolon', false);
    expect(input.mask()).toBe(cMask);
  });

  it('正解で全部離れ、置いたままの指は押し直すまで数えない', () => {
    const input = createKeyInput();
    input.setTarget(cMask);
    input.pressCode('KeyF', false);
    input.pressCode('Semicolon', false);
    expect(input.mask()).toBe(cMask);
    input.releaseAll();
    input.setTarget(cMask);
    expect(input.mask()).toBe(0);
    input.pressCode('KeyF', true);
    input.pressCode('Semicolon', true);
    expect(input.mask()).toBe(0);
    input.releaseCode('KeyF');
    input.releaseCode('Semicolon');
    input.pressCode('KeyF', false);
    input.pressCode('Semicolon', false);
    expect(input.mask()).toBe(cMask);
  });

  it('画面のキィは指ごとに押し、複数の指を離すと外れる', () => {
    const input = createKeyInput();
    input.setTarget(cMask);
    input.pointerDown(1, 'KeyF');
    input.pointerDown(2, 'Semicolon');
    expect(input.mask()).toBe(cMask);
    input.pointerUp(1);
    expect(has(input.mask(), 'KeyF')).toBe(true);
    input.releaseAll();
    expect(input.mask()).toBe(0);
    input.pointerUp(2);
    input.pointerDown(3, 'KeyF');
    expect(has(input.mask(), 'KeyF')).toBe(true);
    input.clear();
    expect(input.mask()).toBe(0);
  });
});

describe('運指レインボウのガイド', () => {
  it('次に押すキィ、押せているキィ、離すキィ、正解を分ける', () => {
    const target = fingeringMask(['KeyF', 'Semicolon']);
    const mask = fingeringMask(['KeyF', 'KeyJ']);
    expect(guideTone(target, mask, 'Semicolon', false)).toBe('guide');
    expect(guideTone(target, mask, 'KeyF', false)).toBe('held');
    expect(guideTone(target, mask, 'KeyJ', false)).toBe('release');
    expect(guideTone(target, mask, 'KeyD', false)).toBe('idle');
    expect(guideTone(target, fingeringMask(['KeyF', 'Semicolon']), 'KeyF', true)).toBe('matched');
    expect(guideTone(target, fingeringMask(['KeyF', 'Semicolon']), 'Semicolon', true)).toBe('matched');
  });
});

describe('運指レインボウの配置', () => {
  it('AはSの右上にあり、虹は譜面の下に出る', () => {
    expect(layout.keys.KeyA.cx).toBeGreaterThan(layout.keys.KeyS.cx);
    expect(layout.keys.KeyA.cy).toBeLessThan(layout.keys.KeyS.cy);
    expect(layout.keys.KeyS.cy).toBeLessThan(layout.keys.KeyD.cy);
    expect(layout.keys.Space.w).toBeGreaterThan(160);
    const landscape = stageLayout(1280, 720);
    expect(landscape.rainbow.y - landscape.rainbow.radius).toBeGreaterThanOrEqual(
      landscape.staff.y + landscape.staff.height,
    );
    const portrait = stageLayout(390, 844);
    expect(portrait.rainbow.y - portrait.rainbow.radius).toBeGreaterThanOrEqual(
      portrait.staff.y + portrait.staff.height,
    );
    expect(portrait.flute.width).toBeGreaterThan(portrait.staff.width);
  });
});
