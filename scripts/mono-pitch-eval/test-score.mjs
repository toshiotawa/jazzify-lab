import assert from 'node:assert/strict';
import test from 'node:test';
import { monoFixtures, rate } from './fixtures.mjs';
import { checkMono, score } from './score.mjs';

const input = monoFixtures().next().value;
const on = (note, sample, onset = sample) => ({ type: 'noteOn', note, sample, onset });

test('each phrase has 16 non-overlapping 160 BPM sixteenths and exactly two separate pairs', () => {
  let count = 0;
  for (const fixture of monoFixtures()) {
    if (fixture.kind !== 'phrase') continue;
    count++;
    const { expected, repeats } = fixture;
    assert.equal(expected.length, 16);
    assert.equal(repeats.length, 2);
    assert.ok(repeats[1] - repeats[0] > 1);
    for (const [i, note] of expected.entries()) {
      assert.equal(note.end - note.start, rate * 60 / 160 / 4);
      if (i) assert.equal(expected[i - 1].end, note.start);
      assert.equal(note.midi === expected[i - 1]?.midi, repeats.includes(i));
    }
  }
  assert.equal(count, 30);
});

test('one notification per hit, octave equivalence, no credit from backdating or a wrong pitch class', () => {
  const [a, b, c, d] = input.expected;
  const scored = score(input, [
    on(a.midi + 12, a.start), on(a.midi, a.start + 5), on(b.midi, b.end, b.start),
    on(c.midi, c.end - 1), on(d.midi + 1, d.start), { type: 'noteOff', note: d.midi, sample: d.start },
  ]);
  assert.deepEqual(scored.matched.map((event) => event.i), [0, 2]);
  assert.equal(scored.extra, 3);
  assert.equal(scored.misses, 14);
  assert.equal(scored.seconds, 0);
  assert.equal(scored.pairs, 0);
  const complete = score(input, input.expected.map(({ midi, start }) => on(midi - 12, start)));
  assert.equal(complete.pairs, 2);
  assert.equal(complete.seconds, 2);
  assert.equal(complete.correct, 16);
  assert.equal(complete.extra, 0);
});

test('reject a single 14/16 phrase or new extras even with perfect aggregate recall elsewhere', () => {
  const rows = [{ ...input, correct: 16, extra: 0 }, { ...input, id: 'another', correct: 16, extra: 1 }];
  assert.equal(checkMono([{ ...rows[0], correct: 14 }, { ...rows[1], extra: 0 }], rows).length, 1);
  assert.equal(checkMono([{ ...rows[0], extra: 1 }, { ...rows[1], extra: 0 }], rows).length, 1);
  assert.equal(checkMono([{ ...rows[0], correct: 15 }, rows[1]], rows).length, 0);
  assert.throws(() => checkMono(rows.slice(1), rows));
});

test('all silence events are extras and chord scoring is octave-sensitive', () => {
  assert.equal(score({ kind: 'control', expected: [], repeats: [] }, [on(64, 0)]).extra, 1);
  const first = input.expected[0];
  assert.equal(score({ ...input, kind: 'chord' }, [on(first.midi + 12, first.start)]).correct, 0);
});
