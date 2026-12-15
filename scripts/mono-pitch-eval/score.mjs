import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Windows are disjoint for a given key. Never credit a late, backdated event.
export function score({ kind, expected, repeats }, events) {
  const remaining = events.filter((event) => event.type === 'noteOn');
  const matched = [];
  const missed = [];
  for (const [i, { midi, start, end }] of expected.entries()) {
    const j = remaining.findIndex(({ note, sample }) =>
      (kind === 'chord' ? note === midi : note % 12 === midi % 12) && sample >= start && sample < end);
    if (j < 0) missed.push(i);
    else matched.push({ i, ...remaining.splice(j, 1)[0] });
  }
  return {
    total: expected.length, correct: matched.length, extra: remaining.length, misses: missed.length,
    seconds: repeats.filter((i) => !missed.includes(i)).length,
    pairs: repeats.filter((i) => !missed.includes(i) && !missed.includes(i - 1)).length,
    matched, missed, extras: remaining,
  };
}

export function summarize(rows) {
  const sum = (field) => rows.reduce((n, row) => n + row[field], 0);
  return {
    cases: rows.length, total: sum('total'), correct: sum('correct'), extra: sum('extra'),
    misses: sum('misses'), pairs: sum('pairs'), seconds: sum('seconds'),
    minCorrect: Math.min(...rows.map((row) => row.correct)),
  };
}

export function fixtureHash({ id, kind, pcmSha256, expected, repeats }) {
  return sha(JSON.stringify({ id, kind, pcmSha256, expected, repeats }));
}

export function checkMono(rows, baseline) {
  assert.deepEqual(rows.map(fixtureHash), baseline.map(fixtureHash), 'Fixtures must match the frozen baseline');
  const failures = [];
  for (const [i, row] of rows.entries()) {
    if (row.kind === 'phrase' && row.correct < 15) failures.push(row.id + ' below 15/16');
    if (row.kind === 'control' && row.correct < baseline[i].correct) failures.push(row.id + ' lost attack');
    if (row.extra > baseline[i].extra) failures.push(row.id + ' new false positives');
  }
  return failures;
}

// Require the same PCM and labels at both levels. Compare each case so an
// improvement on one recording cannot hide new false positives on another.
export function checkSensitivity(rows, sameLevel, recommended) {
  const failures = checkMono(rows, sameLevel);
  assert.deepEqual(rows.map(fixtureHash), recommended.map(fixtureHash), 'Mismatched level 5 inputs');
  for (const [i, row] of rows.entries()) {
    if (row.extra > recommended[i].extra && row.extra <= sameLevel[i].extra) {
      failures.push(row.id + ' more false positives than level 5');
    }
    if ((row.kind === 'probe' || row.kind === 'spaced') && row.correct < sameLevel[i].correct) {
      failures.push(row.id + ' lost attack');
    }
    if (row.pairs < sameLevel[i].pairs) failures.push(row.id + ' lost repeat pair');
  }
  return failures;
}
