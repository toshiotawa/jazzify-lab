import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRegression, score, summarize } from './score.mjs';

const on = (note, sample) => ({ type: 'noteOn', note, sample });
const off = (note, sample) => ({ type: 'noteOff', note, sample });
const chord = (start, notes = [60, 64, 67], roll = 0) => ({
  start, voices: notes.map((midi, i) => ({ midi, start: start + i * roll })),
});
const result = (chords, events) => summarize([score(chords, events)]);

test('only exact MIDI, delivered before both deadlines, counts', () => {
  const events = [on(72, 200), on(64, 12099), { ...on(67, 12100), t: 100 }];
  const s = result([chord(100)], events);
  assert.equal(s.hits, 1);
  assert.equal(s.extra, 2);
  assert.equal(s.exact, 0);
  const next = result([chord(0), chord(4500)], [on(60, 4500)]);
  assert.equal(next.hits, 1);
  assert.equal(next.p50, 0);
});

test('a rolled key has its own start and the latency clock uses the last key for readiness', () => {
  const line = [chord(200, [60, 64, 67], 2000)];
  const s = result(line, [on(60, 2600), on(64, 4600), on(67, 9000)]);
  assert.equal(s.exact, 1);
  assert.equal(s.p50, 50);
  assert.equal(s.p95, 100);
  assert.equal(s.fast, 2);
  assert.equal(s.ready50, 100);
  assert.equal(result(line, [on(67, 2800)]).extra, 1);
});

test('all attacks without overlap, a pre-roll event and a late duplicate cannot be exact', () => {
  const line = [chord(100)];
  const good = [on(60, 200), on(64, 300), on(67, 500)];
  const disjoint = result(line, [good[0], off(60, 250), ...good.slice(1)]);
  assert.equal(disjoint.complete, 1);
  assert.equal(disjoint.exact, 0);
  const s = result(line, [on(72, 0), off(72, 50), ...good, off(60, 8000), on(60, 15000)]);
  assert.equal(s.extra, 2);
  assert.equal(s.exact, 0);
});

test('sustaining the previous chord does not give free credit on repeated keys', () => {
  const chords = [chord(0), chord(9000, [60, 65, 69])];
  const events = [on(60, 900), on(64, 1000), on(67, 2000), on(65, 9800), on(69, 10100)];
  const s = result(chords, events);
  assert.equal(s.hits, 5);
  assert.equal(s.exact, 1);
});

test('control gate catches a false chord even if another case improved', () => {
  const clean = score([], []);
  const noisy = score([], [on(57, 100), on(69, 200), on(71, 200)]);
  assert.equal(noisy.falseChords, 1);
  assert.equal(noisy.extras.length, 3);
  assert.throws(() => checkRegression([clean, noisy], [noisy, clean]), /control false positives/);
  assert.throws(() => score([], [on(60, 1), on(60, 2)]), /Duplicate/);
  assert.throws(() => score([], [off(60, 1)]), /Unpaired/);
});
