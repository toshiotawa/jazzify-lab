#!/usr/bin/env node
// Unlabelled audio is a replay/parity check only. Counting every detection in a
// music mix as correct or as a false positive would both be misleading.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rate } from './fixtures.mjs';
import { sha } from './score.mjs';
import { createReplay } from './worker.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const before = process.argv.includes('--before');
const base = join(root, '.build-derived/mono', before ? 'before' : 'after');
const output = join(base, 'recordings');
mkdirSync(output, { recursive: true });
const manifest = JSON.parse(readFileSync(join(base, 'results.json')));
const gitFile = (path) => execFileSync('git', ['show', manifest.baselineCommit + ':' + relative(root, path)], { cwd: root });
const replay = await createReplay(output, before ? gitFile : null);
assert.equal(replay.modelSha256, manifest.modelSha256);
const tracks = execFileSync('git', ['ls-files', '-z', '--', 'scripts/parker-audio-tmp/*.mp3'], { cwd: root })
  .toString().split('\0').filter(Boolean);
assert.ok(tracks.length > 0);
const rows = [];
const inputs = [];
for (const path of ['ios/Jazzify/Resources/drumstick-count.mp3', 'ios/Jazzify/Resources/DrumLoop.mp3', ...tracks]) {
  const start = path.startsWith('scripts/') ? 10 : 0;
  const bytes = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(start), '-i', path, '-t', '2',
    '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1'], { cwd: root });
  assert.ok(bytes.length && bytes.length <= rate * 2 * 4);
  const pcm = new Float32Array(3 * rate);
  pcm.set(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), rate / 2);
  const { events, modelFrames } = await replay.run(pcm);
  const input = join(output, 'clip-' + rows.length);
  writeFileSync(input + '.pcm', pcm);
  writeFileSync(input + '.f32', modelFrames);
  inputs.push(input);
  rows.push({ path, start, pcmSha256: sha(pcm), web: events });
}
const swift = JSON.parse(execFileSync(join(base, 'swift-replay'), inputs, { maxBuffer: 4_000_000 }));
assert.equal(swift.length, rows.length);
const count = (events) => events.filter((event) => event.type === 'noteOn').length;
let differences = 0;
for (const [index, row] of rows.entries()) {
  row.ios = swift[index];
  if (row.web.length !== row.ios.length || row.web.some((event, i) =>
    Object.keys(event).some((k) => event[k] !== row.ios[i][k]))) differences++;
  process.stdout.write(row.path + ' Web=' + count(row.web) + ' Swift=' + count(row.ios) + '\n');
}
const summary = { clips: rows.length, differences,
  web: rows.reduce((n, row) => n + count(row.web), 0), ios: rows.reduce((n, row) => n + count(row.ios), 0) };
writeFileSync(join(output, 'results.json'), JSON.stringify({ summary, rows }, null, 2) + '\n');
process.stdout.write(JSON.stringify(summary) + '\n');
if (!before) {
  const baseline = JSON.parse(readFileSync(join(base, '../before/recordings/results.json')));
  assert.deepEqual(rows.map((row) => row.pcmSha256), baseline.rows.map((row) => row.pcmSha256));
  assert.equal(differences, 0);
}
