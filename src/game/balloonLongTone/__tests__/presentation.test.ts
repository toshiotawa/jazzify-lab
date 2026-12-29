import { describe, expect, it } from 'vitest';
import { balloonCopy, balloonLocale, formatShare } from '../copy';
import {
  BALLOON_BODY,
  balloonRing,
  isStableSample,
  lowerQuality,
  nextCombo,
  nextRainbow,
  parseQuality,
  playfield,
  skyStage,
  stageLayout,
} from '../presentation';
import { canSkipMicTest, emptyMicHold, heardNoteLabel, meterLevel, nextMicHold } from '../mic';
import { nearestPianoSample, pianoNoteName, pianoPlaybackRate, pianoSampleMidis, pianoSamplesForSounding } from '../piano';
import { applyCombo, createRun, sampleRun } from '../session';
import { centsFromTarget, instruments, parseNote, targets } from '../rules';
import { drawStaff } from '../staff';

describe('風船ロングトーンの演出判定', () => {
  it('今の音程が15セント以内なら虹色になり、外れた状態が0.2秒続くと戻る', () => {
    expect(isStableSample(15, true)).toBe(true);
    expect(isStableSample(15.1, true)).toBe(false);
    expect(isStableSample(0, false)).toBe(false);
    expect(nextRainbow(false, 0, true, 0.03)).toEqual({ rainbow: true, offFor: 0 });
    expect(nextRainbow(true, 0, false, 0.1)).toEqual({ rainbow: true, offFor: 0.1 });
    expect(nextRainbow(true, 0.1, false, 0.1)).toEqual({ rainbow: false, offFor: 0.2 });
    expect(nextRainbow(true, 0.1, true, 0.03)).toEqual({ rainbow: true, offFor: 0 });
  });

  it('連続成功で空が進み、しぼみ切るとコンボが戻る', () => {
    expect(skyStage(0)).toBe('dawn');
    expect(skyStage(2)).toBe('day');
    expect(skyStage(4)).toBe('sunset');
    expect(skyStage(7)).toBe('night');
    expect(nextCombo(3, true, false)).toBe(4);
    expect(nextCombo(3, false, true)).toBe(0);
    expect(nextCombo(3, false, false)).toBe(3);
  });

  it('画質指定を読み、重いときは一段下げる', () => {
    expect(parseQuality('high')).toBe('high');
    expect(parseQuality('ultra')).toBeNull();
    expect(lowerQuality('high')).toBe('standard');
    expect(lowerQuality('standard')).toBe('low');
    expect(lowerQuality('low')).toBe('low');
  });

  it('縦画面では譜面と風船をリールの中央に置く', () => {
    const field = playfield(1080, 1920);
    expect(field.y).toBeCloseTo(1920 * 0.22);
    expect(field.y + field.height).toBeCloseTo(1920 * 0.69);
    expect(field.x + field.width).toBeCloseTo(1080 * 0.86);
    expect(1080 - (field.x + field.width)).toBeCloseTo(1080 * 0.14);
  });

  it('譜面と最大の風船の輪は重ならず、輪は満杯の風船を囲む', () => {
    const screens = [
      [390, 844],
      [844, 390],
      [1280, 800],
    ] as const;
    for (const [width, height] of screens) {
      const layout = stageLayout(width, height);
      const ring = balloonRing(layout.balloonY, layout.balloonHeight);
      const balloonTop = ring.y - ring.radius;
      const balloonBottom = ring.y + ring.radius;
      const balloonLeft = layout.balloonX - ring.radius;
      const balloonRight = layout.balloonX + ring.radius;
      const staff = layout.staff;
      const overlaps = staff.x < balloonRight && staff.x + staff.width > balloonLeft
        && staff.y < balloonBottom && staff.y + staff.height > balloonTop;
      expect(overlaps).toBe(false);
      expect(staff.y).toBeGreaterThanOrEqual(0);
      expect(staff.y + staff.height).toBeLessThan(balloonTop);
      const bodyHalfW = layout.balloonHeight * 0.78 * BALLOON_BODY.halfWidth;
      const bodyHalfH = layout.balloonHeight * BALLOON_BODY.halfHeight;
      expect(ring.radius).toBeGreaterThan(Math.max(bodyHalfW, bodyHalfH));
      expect(ring.y - bodyHalfH).toBeGreaterThan(ring.y - ring.radius);
      expect(ring.y + bodyHalfH).toBeLessThan(ring.y + ring.radius);
      if (height >= width) {
        expect(staff.y).toBeGreaterThanOrEqual(height * 0.22);
        expect(balloonBottom).toBeLessThanOrEqual(height * 0.69 + 1);
      }
    }
  });

  it('デモの鍵盤分を除いても譜面と風船は重ならない', () => {
    const screens = [
      [390, 844],
      [844, 390],
      [1280, 800],
    ] as const;
    for (const [width, height] of screens) {
      const layout = stageLayout(width, height, 88);
      const ring = balloonRing(layout.balloonY, layout.balloonHeight);
      const balloonTop = ring.y - ring.radius;
      const balloonBottom = ring.y + ring.radius;
      const staff = layout.staff;
      const overlaps = staff.x < layout.balloonX + ring.radius && staff.x + staff.width > layout.balloonX - ring.radius
        && staff.y < balloonBottom && staff.y + staff.height > balloonTop;
      expect(overlaps).toBe(false);
      expect(balloonBottom).toBeLessThanOrEqual(height - 88);
    }
  });

  it('オクターブ許容時のズレは最も近いオクターブで測る', () => {
    expect(centsFromTarget(60, 60, 0, false)).toBe(0);
    expect(centsFromTarget(60.15, 60, 0, false)).toBeCloseTo(15);
    expect(centsFromTarget(72.1, 60, 0, true)).toBeCloseTo(10);
    expect(centsFromTarget(72.1, 60, 0, false)).toBeCloseTo(1210);
    expect(centsFromTarget(null, 60, 0, true)).toBeNull();
  });

  it('正解を保つと進み、外れるとしぼんでコンボが切れる', () => {
    const note = parseNote('C4');
    if (!note) throw new Error('C4');
    const run = createRun(note, 0, 3);
    let combo = 2;
    for (let i = 0; i < 30; i++) {
      const result = sampleRun(run, 60, 0.1, 0, false);
      combo = applyCombo(combo, result);
      expect(result.correct).toBe(true);
      expect(result.rainbow).toBe(true);
    }
    expect(run.progress).toBe(3);
    expect(combo).toBe(3);

    const inflating = createRun(note, 0, 3);
    const first = sampleRun(inflating, 60, 0.1, 0, false);
    expect(first.rainbow).toBe(true);

    const fading = createRun(note, 0, 3);
    sampleRun(fading, 60, 0.4, 0, false);
    const silent = sampleRun(fading, null, 0.8, 0, false);
    expect(silent.deflated).toBe(true);
    expect(applyCombo(4, silent)).toBe(0);
  });

  it('20セントずれると虹色にならず、聴いている間は進みが変わらない', () => {
    const note = parseNote('C4');
    if (!note) throw new Error('C4');
    const off = createRun(note, 0, 3);
    const result = sampleRun(off, 60.2, 0.1, 0, false);
    expect(result.correct).toBe(true);
    expect(result.rainbow).toBe(false);

    const held = createRun(note, 0, 3);
    sampleRun(held, 60, 0.4, 0, false);
    const before = held.progress;
    const frozen = sampleRun(held, 60, 0.5, 0, false, true);
    expect(held.progress).toBe(before);
    expect(frozen.completed).toBe(false);
    expect(frozen.rainbow).toBe(true);
  });

  it('ブラウザの第一言語で日英を切り替え、文言の項目が揃う', () => {
    expect(balloonLocale('ja-JP')).toBe('ja');
    expect(balloonLocale('en-US')).toBe('en');
    expect(balloonLocale('fr')).toBe('en');
    const ja = balloonCopy('ja');
    const en = balloonCopy('en');
    expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(ja.instruments).sort()).toEqual(Object.keys(en.instruments).sort());
    expect(Object.keys(ja.transposeLabels).sort()).toEqual(Object.keys(en.transposeLabels).sort());
    expect(en.instruments.flute).toBe('Flute');
    expect(en.promoHref).toBe('https://en.jazzify.jp/?utm_source=balloon_demo&utm_medium=web&utm_campaign=balloon_long_tone');
    expect(ja.promoHref).toBe('https://jazzify.jp/?utm_source=balloon_demo&utm_medium=web&utm_campaign=balloon_long_tone');
    expect(formatShare(en, 3)).toContain('3');
  });

  it('ピアノは近いサンプルを選び、再生速度で高さを合わせる', () => {
    expect(pianoNoteName(60)).toBe('C4');
    expect(pianoNoteName(61)).toBe('Db4');
    expect(pianoSampleMidis()).toContain(60);
    expect(nearestPianoSample(61)).toBe(60);
    expect(pianoPlaybackRate(61, 60)).toBeCloseTo(2 ** (1 / 12));
  });

  it('出題する実音に必要なピアノ音源だけを選ぶ', () => {
    expect(pianoSamplesForSounding([60, 62, 64, 65, 67])).toEqual([60, 63, 66]);
    expect(pianoSamplesForSounding([58, 60, 62, 63, 65])).toEqual([57, 60, 63, 66]);
  });

  it('同じ音が200ms続くとマイクテストに合格し、その後は維持する', () => {
    let hold = emptyMicHold();
    hold = nextMicHold(hold, 67.1, 80);
    expect(hold.passed).toBe(false);
    hold = nextMicHold(hold, 67.2, 80);
    expect(hold.passed).toBe(false);
    hold = nextMicHold(hold, 66.9, 40);
    expect(hold).toEqual({ midi: 67, heldMs: 200, passed: true });
    expect(nextMicHold(hold, null, 80)).toEqual(hold);
    expect(heardNoteLabel(67, 'ja')).toBe('G4 ソ');
    expect(heardNoteLabel(67, 'en')).toBe('G4');
    expect(meterLevel(0)).toBe(0);
    expect(meterLevel(0.12)).toBe(10);
  });

  it('デモのドレミファソは楽器の出しやすい音域で、低音楽器は所定の音部記号になる', () => {
    const flute = instruments.find((item) => item.id === 'flute');
    const trombone = instruments.find((item) => item.id === 'trombone');
    const tuba = instruments.find((item) => item.id === 'tuba');
    const bassClarinet = instruments.find((item) => item.id === 'bass_clarinet_bb');
    const baritone = instruments.find((item) => item.id === 'baritone_sax');
    const cello = instruments.find((item) => item.id === 'cello');
    const bassoon = instruments.find((item) => item.id === 'bassoon');
    if (!flute || !trombone || !tuba || !bassClarinet || !baritone || !cello || !bassoon) {
      throw new Error('instrument');
    }
    expect(targets(flute, 'demo').map((note) => note.label)).toEqual(['C5', 'D5', 'E5', 'F5', 'G5']);
    expect(targets(trombone, 'demo').map((note) => note.label)).toEqual(['C3', 'D3', 'E3', 'F3', 'G3']);
    expect(targets(tuba, 'demo').map((note) => note.label)).toEqual(['C2', 'D2', 'E2', 'F2', 'G2']);
    expect(targets(bassClarinet, 'demo').map((note) => note.label)).toEqual(['C4', 'D4', 'E4', 'F4', 'G4']);
    expect(targets(baritone, 'demo').map((note) => note.label)).toEqual(['C4', 'D4', 'E4', 'F4', 'G4']);

    const drawnClef = (instrument: (typeof instruments)[number]): 'bass' | 'treble' => {
      const note = targets(instrument, 'demo')[0];
      if (!note) throw new Error(instrument.id);
      const host = document.createElement('div');
      drawStaff(host, note, instrument);
      return host.querySelector('circle') ? 'bass' : 'treble';
    };
    expect(drawnClef(flute)).toBe('treble');
    expect(drawnClef(trombone)).toBe('bass');
    expect(drawnClef(tuba)).toBe('bass');
    expect(drawnClef(cello)).toBe('bass');
    expect(drawnClef(bassoon)).toBe('bass');
    expect(drawnClef(bassClarinet)).toBe('treble');
    expect(drawnClef(baritone)).toBe('treble');
  });

  it('マイクが生きていて合格済みならリトライ時のテストを省略する', () => {
    expect(canSkipMicTest(true, true)).toBe(true);
    expect(canSkipMicTest(true, false)).toBe(false);
    expect(canSkipMicTest(false, true)).toBe(false);
  });
});
