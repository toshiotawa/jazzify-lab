#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addPiano, rate } from './fixtures.mjs';
import { score, summarize } from './score.mjs';
import { selectSensitivity } from './sensitivity.mjs';
import { createReplay } from './worker.mjs';

// Run this file unchanged in each checkout. Both use the production replay
// config (gitFile = null), including pitchStableFrames and fastResponse.
const { values } = parseArgs({ options: {
  level: { type: 'string' }, 'ui-level': { type: 'string' },
} });
const setting = selectSensitivity(Object.keys(values).length ? values : { 'ui-level': '3' });
const dir = fileURLToPath(new URL('../../.build-derived/mono/mkl-repeats/', import.meta.url));
mkdirSync(dir, { recursive: true });
const replay = await createReplay(dir, null);
process.stdout.write(`${replay.runtime} model=${replay.modelSha256} ${setting.inputScale}=${setting.input}\n`);

function fixture(midi, bpm, mode) {
  const step = rate * 60 / (bpm * 4);
  const lead = rate / 2;
  const pcm = new Float32Array(lead * 2 + 4 * step);
  const notes = Array.from({ length: 4 }, (_, i) => ({
    midi, start: lead + step * i, end: lead + step * (i + 1),
  }));
  // Identical four-note guidance even when the player holds a single key
  // or makes only unpitched clicks. Score only the actual piano attacks.
  const guidance = { notes, repeats: [1, 2, 3] };
  const profile = { db: -26, lp: 0.5, down: Math.round(0.9 * step), tail: 900 };
  const id = `${midi === 60 ? 'C4' : 'G4'}-${bpm}-${mode}`;
  const base = { id, pcm, guidance, kind: 'control', expected: [], repeats: [] };
  if (mode === 'hold') {
    addPiano(pcm, lead, midi, { ...profile, down: step * 4 });
    return { ...base, expected: [notes[0]] };
  }
  if (mode === 'click') {
    for (const { start } of notes) {
      pcm[start] = 0.3;
      pcm[start + 1] = -0.3;
    }
    return base;
  }
  for (const [i, { start }] of notes.entries()) {
    const velocity = mode === 'strong-weak' && i % 2 === 1 ? 0.4 : 1;
    addPiano(pcm, start, midi, profile, velocity);
  }
  return { ...base, kind: 'phrase', expected: notes, repeats: guidance.repeats };
}

function print(label, rows) {
  const { correct, total, extra, seconds } = summarize(rows);
  // Estimate delivery delay from the actual worker message, never the
  // backdated audioContextTime. Report latency only on matched events.
  const delays = rows.flatMap(({ expected, matched }) =>
    matched.map(({ i, sample }) => (sample - expected[i].start) * 1000 / rate));
  const repeatCount = rows.reduce((sum, row) => sum + row.repeats.length, 0);
  const mean = delays.length ? (delays.reduce((a, b) => a + b) / delays.length).toFixed(2) : '-';
  const max = delays.length ? Math.max(...delays) : '-';
  process.stdout.write(`${label.padEnd(21)} correct=${correct}/${total} repeats=${seconds}/${repeatCount} extra=${extra} meanMs=${mean} maxMs=${max}\n`);
}

const rows = [];
for (const bpm of [160, 200, 240]) {
  for (const midi of [60, 67]) {
    for (const mode of ['equal', 'strong-weak', 'hold', 'click']) {
      const input = fixture(midi, bpm, mode);
      assert.ok(input.pcm.every((x) => Math.abs(x) <= 1), input.id);
      const { events } = await replay.run(input.pcm, setting.input, setting.inputScale, input.guidance);
      const row = { ...input, ...score(input, events) };
      rows.push(row);
      print(input.id, [row]);
    }
  }
}
print('Four-note runs', rows.filter((row) => row.kind === 'phrase'));
print('Controls', rows.filter((row) => row.kind === 'control'));
