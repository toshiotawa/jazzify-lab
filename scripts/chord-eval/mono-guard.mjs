// Replay only the decision stage between chord iterations. Inputs come from the
// production Worker via mono-pitch-eval/run.mjs --ui-level 5 (one run per suite).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildSync } from 'esbuild';
import { checkSensitivity, score, sha, summarize } from '../mono-pitch-eval/score.mjs';

const { values: options } = parseArgs({ options: {
  recorded: { type: 'boolean' }, gate: { type: 'boolean' },
} });
const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = join(root, '.build-derived/chord/mono-guard');
mkdirSync(dir, { recursive: true });
const web = join(dir, 'decision.mjs');
buildSync({
  stdin: {
    resolveDir: join(root, 'src/utils/pitchInput'),
    contents: `
      export { PitchOnsetTracker, scaleOnsetConfigForSensitivity } from './pitchOnsetTracker';
      export { PitchAttackEnvelope } from './pitchAttackEnvelope';
      export { PestoPeriodicity } from './pestoPeriodicity';`,
  },
  bundle: true, platform: 'node', format: 'esm', outfile: web,
});
const { PitchOnsetTracker, scaleOnsetConfigForSensitivity, PitchAttackEnvelope, PestoPeriodicity } =
  await import(pathToFileURL(web));

function readFloats(file) {
  const bytes = readFileSync(file);
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
}

function replay(path, row, level, probe) {
  const pcm = readFloats(path + '.pcm');
  assert.equal(sha(pcm), row.pcmSha256);
  const model = readFloats(path + '.f32');
  const hop = 240;
  const warmup = 4;
  assert.equal(model.length, (pcm.length / hop - warmup) * 3);
  const config = scaleOnsetConfigForSensitivity(level);
  if (probe) {
    // Two further 1.7 dB / 0.02 steps beyond L12, without changing the UI or its clamp.
    config.onsetLevelDb -= 3.4;
    config.releaseLevelDb -= 3.4;
    config.minConfidence -= 0.04;
  }
  const tracker = new PitchOnsetTracker({ ...config, repeatRetriggerGuardMs: 80, legatoReturnGuardMs: 100 });
  const envelope = new PitchAttackEnvelope();
  const periodicity = new PestoPeriodicity();
  const events = [];
  for (let sample = hop; sample <= pcm.length; sample += hop) {
    const chunk = pcm.subarray(sample - hop, sample);
    envelope.pushSamples(chunk);
    periodicity.push(chunk);
    const j = (sample / hop - warmup - 1) * 3;
    if (j < 0) continue;
    const attackMidi = tracker.getAttackReferenceNote();
    const frame = {
      prediction: model[j], confidence: model[j + 1], volume: model[j + 2], periodicity,
      attackMidi, attackDb: envelope.computeAttackDb(attackMidi), rawLevelDb: envelope.computeBroadbandDb(),
    };
    for (const event of tracker.processFrame(frame, sample / hop)) {
      const delay = event.type === 'noteOn' ? event.frameIndex - event.onsetFrameIndex : 0;
      events.push({ type: event.type, note: event.note, sample, onset: sample - delay * hop });
    }
  }
  return events;
}

const suites = ['core', 'supplement', 'noise', 'stress'];
if (options.recorded) suites.push('recorded', 'holdout', 'validation', 'held-out');
const matrix = join(root, '.build-derived/mono/sens/matrix/after');
const digests = {};
for (const [label, level, probe] of [['UI3', 3, false], ['UI5', 5, false], ['probe14', 5, true]]) {
  const bin = join(dir, probe ? 'probe' : 'swift');
  if (probe || level === 3) {
    execFileSync('swiftc', ['-O', '-module-cache-path', join(root, '.build-derived/mono/ModuleCache'),
      ...['PitchOnsetTracker', 'PitchAttackEnvelope', 'PestoPeriodicity'].map((name) =>
        join(root, 'ios/Jazzify/Audio', name + '.swift')),
      join(root, 'scripts/mono-pitch-eval/main.swift'), ...(probe ? ['-D', 'ABOVE_UI5'] : []), '-o', bin]);
  }
  for (const suite of suites) {
    const source = join(matrix, 'ui5-5', suite);
    const cached = JSON.parse(readFileSync(join(source, 'results.json')));
    assert.equal(cached.sensitivity.inputScale, 'ui5');
    assert.equal(cached.sensitivity.input, 5);
    assert.deepEqual(cached.parityDifferences, []);
    assert.deepEqual(cached.failures, []);
    const paths = cached.web.map((row) => join(source, row.id));
    const ios = JSON.parse(execFileSync(bin, ['--level', String(level), ...paths], { maxBuffer: 4_000_000 }));
    assert.equal(ios.length, paths.length);
    const rows = cached.web.map((row, i) => {
      const events = replay(paths[i], row, level, probe);
      assert.deepEqual(events, ios[i], label + ' parity ' + row.id);
      if (label === 'UI5') assert.deepEqual(events, row.events, 'Production Worker mismatch ' + row.id);
      return { ...row, events, ...score(row, events) };
    });
    if (level === 5) assert.deepEqual(checkSensitivity(rows, cached.web, cached.web), []);
    const key = label + '/' + suite;
    digests[key] = sha(JSON.stringify([cached.inputsSha256, rows.map((r) => r.events)]));
    for (const [kind, subset] of Object.entries(Object.groupBy(rows, (row) => row.kind))) {
      const summary = summarize(subset);
      if (kind === 'phrase') assert.ok(summary.minCorrect >= 15);
      process.stdout.write(key + ' web=ios ' + kind + ' ' + JSON.stringify(summary) + '\n');
    }
  }
}
const baseline = new URL('./mono-events.json', import.meta.url);
writeFileSync(join(dir, 'digests.json'), JSON.stringify(digests, null, 2) + '\n');
if (options.gate) {
  const expected = JSON.parse(readFileSync(baseline));
  for (const [key, digest] of Object.entries(digests)) assert.equal(digest, expected[key], key);
}
