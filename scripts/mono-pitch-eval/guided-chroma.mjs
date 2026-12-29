#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { addPiano, rate } from './fixtures.mjs';
import { score, summarize } from './score.mjs';
import { selectSensitivity } from './sensitivity.mjs';
import { createReplay } from './worker.mjs';

// Fast piano phrases with changing pitch. Compare guided, unguided, and
// delayed expected-note updates against the same PCM and sensitivity.
const { values } = parseArgs({ options: {
  level: { type: 'string' }, 'ui-level': { type: 'string' },
  out: { type: 'string' },
} });
const setting = selectSensitivity(values.level !== undefined || values['ui-level'] !== undefined
  ? values : { 'ui-level': '3' });
const tempos = [160, 200, 240];
const melodies = {
  scale: [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60, 59],
  chroma: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 71, 70, 69],
  turns: [60, 62, 60, 64, 62, 60, 62, 64, 65, 64, 62, 60, 62, 60, 59, 60],
};
const modes = ['unguided', 'guided', 'lagged'];
const lagMs = 50;
const dir = fileURLToPath(new URL('../../.build-derived/mono/guided-chroma/', import.meta.url));
mkdirSync(dir, { recursive: true });
const replay = await createReplay(dir, null);
process.stdout.write(`${replay.runtime} model=${replay.modelSha256} ${setting.inputScale}=${setting.input}\n`);

function fixture(name, notes, bpm) {
  const step = Math.round(rate * 60 / (bpm * 4));
  const lead = rate / 2;
  const pcm = new Float32Array(Math.ceil((lead * 2 + notes.length * step) / 240) * 240);
  const expected = notes.map((midi, i) => {
    const start = lead + i * step;
    addPiano(pcm, start, midi, { db: -26, lp: 0.5, down: Math.round(0.85 * step), tail: 900 });
    return { midi, start, end: start + step };
  });
  const repeats = notes.flatMap((midi, i) => midi === notes[i - 1] ? [i] : []);
  return {
    id: `${name}-${bpm}`,
    pcm,
    expected,
    repeats,
    guidance: { notes: expected, repeats },
  };
}

function print(label, rows) {
  const { correct, total, extra, seconds } = summarize(rows);
  const delays = rows.flatMap(({ expected, matched }) =>
    matched.map(({ i, sample }) => (sample - expected[i].start) * 1000 / rate));
  const mean = delays.length ? (delays.reduce((a, b) => a + b) / delays.length).toFixed(2) : '-';
  const max = delays.length ? Math.max(...delays).toFixed(2) : '-';
  process.stdout.write(
    `${label.padEnd(22)} correct=${correct}/${total} extra=${extra} repeats=${seconds} meanMs=${mean} maxMs=${max}\n`,
  );
}

const rows = [];
for (const bpm of tempos) {
  for (const [name, notes] of Object.entries(melodies)) {
    const input = fixture(name, notes, bpm);
    assert.ok(input.pcm.every((x) => Math.abs(x) <= 1), input.id);
    for (const mode of modes) {
      const expected = mode === 'unguided' ? null : input.guidance;
      const { events, diagnostics } = await replay.run(
        input.pcm,
        setting.input,
        setting.inputScale,
        expected,
        mode === 'lagged' ? { guidanceLagSamples: Math.round(rate * lagMs / 1000) } : {},
      );
      const row = {
        ...input,
        id: `${input.id}-${mode}`,
        mode,
        ...score(input, events),
        preprocessMsP95: diagnostics.preprocessMsP95,
        queueAgeMsP95: diagnostics.queueAgeMsP95,
        dropRate: diagnostics.dropRate,
      };
      rows.push(row);
      print(row.id, [row]);
    }
  }
}

for (const mode of modes) {
  print(mode, rows.filter((row) => row.mode === mode));
}
print('All phrases', rows);

const preprocess = rows.map((row) => row.preprocessMsP95).sort((a, b) => a - b);
const queue = rows.map((row) => row.queueAgeMsP95).sort((a, b) => a - b);
const p95 = (values) => values[Math.min(values.length - 1, Math.floor(values.length * 0.95))];
process.stdout.write(
  `Replay preprocessMsP95=${p95(preprocess).toFixed(3)} queueAgeMsP95=${p95(queue).toFixed(3)} dropRate=${Math.max(...rows.map((row) => row.dropRate))}\n`,
);

if (values.out) {
  writeFileSync(values.out, JSON.stringify(rows.map((row) => ({
    id: row.id, mode: row.mode, correct: row.correct, total: row.total, extra: row.extra,
    misses: row.missed, preprocessMsP95: row.preprocessMsP95, queueAgeMsP95: row.queueAgeMsP95,
    dropRate: row.dropRate,
  })), null, 2));
}
