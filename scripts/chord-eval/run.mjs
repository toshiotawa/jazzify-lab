#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildSync } from 'esbuild';
import { unpackModel } from '../../ios/Jazzify/Resources/pitchplease/engine/models.js';
import { parseWeights, createResampler } from '../../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js';
import { sha } from '../mono-pitch-eval/score.mjs';
import { fixtures } from './fixtures.mjs';
import { checkRegression, score, summarize } from './score.mjs';

const { values: options } = parseArgs({ options: {
  'held-out': { type: 'boolean' }, recorded: { type: 'boolean' }, level: { type: 'string', default: '3' },
  before: { type: 'boolean' }, gate: { type: 'boolean' },
} });
const split = options['held-out'] ? 'held-out' : 'dev';
const level = Number(options.level);
assert.ok(Number.isInteger(level) && level >= 1 && level <= 5);
assert.ok(!options.before || !options.gate, 'First run --before, then --gate');
const reference = '16ee4afda97986b3d6ad2233c6ad041750799ab7';
const root = fileURLToPath(new URL('../../', import.meta.url));
const suite = split + (options.recorded ? '-recorded' : '-local');
const directory = join(root, '.build-derived/chord', suite + '-' + level);
mkdirSync(directory, { recursive: true });
const iosBase = 'ios/Jazzify/Resources/pitchplease';
const source = (path) => options.before
  ? execFileSync('git', ['show', reference + ':' + path], { cwd: root })
  : readFileSync(join(root, path));

// Build from the real TypeScript sources and independently load the shipped iOS bundle.
// The three Web source files are self-contained apart from relative imports.
for (const name of ['enhancedPitchPleaseDetector', 'adaptiveCochlearPreprocessor', 'polyPitchActiveSet']) {
  writeFileSync(join(directory, name + '.ts'), source('src/utils/pitchInput/' + name + '.ts'));
}
const web = join(directory, 'web.mjs');
buildSync({
  stdin: { resolveDir: directory, contents: `
    export { createEnhancedPitchPleaseDetector } from './enhancedPitchPleaseDetector';
    export { createPolyOnsetTracker, stepPolyOnsetTracker, scalePolyOnsetForSensitivity,
      fillLevelsFromPitchPleaseProbs } from './polyPitchActiveSet';` },
  bundle: true, platform: 'browser', format: 'esm', outfile: web,
});
const ios = join(directory, 'ios.mjs');
writeFileSync(ios, source(iosBase + '/engine/enhanced-detector.js'));
const model = source(iosBase + '/models/piano.bin');
const wasm = source(iosBase + '/engine/incport.wasm');
const { manifest, weights } = unpackModel(model.buffer.slice(model.byteOffset, model.byteOffset + model.length), 'piano');
const parsed = parseWeights(manifest, weights);
const wasmModule = new WebAssembly.Module(wasm);
const platforms = { web: await import(pathToFileURL(web)), ios: await import(pathToFileURL(ios)) };

function detect(api, pcm) {
  const detector = api.createEnhancedPitchPleaseDetector(parsed, { wasmModule, createResampler, initialSensitivity: level });
  const tracker = api.createPolyOnsetTracker();
  const { thresholds, config } = api.scalePolyOnsetForSensitivity(level);
  const levels = new Float32Array(128);
  const events = [];
  for (let i = 0; i < pcm.length; i += 480) {
    const sample = i + 480;
    for (const frame of detector.push(pcm.subarray(i, sample))) {
      api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
      api.stepPolyOnsetTracker(tracker, levels, thresholds, config,
        (note, db = null, clear = false) => events.push({ type: 'noteOn', note, sample, db, clear }),
        (note) => events.push({ type: 'noteOff', note, sample }), 0, frame);
    }
  }
  return events;
}

const inputs = [];
const rows = [];
for (const { id, family, chords, pcm } of fixtures(split, options.recorded)) {
  assert.ok(pcm.length % 480 === 0 && pcm.every((x) => Math.abs(x) <= 1), id);
  inputs.push([id, chords, sha(pcm)]);
  const events = detect(platforms.web, pcm);
  assert.deepEqual(detect(platforms.ios, pcm), events, 'Event parity ' + id);
  rows.push({ id, family, chords, events, ...score(chords, events) });
}
assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
const inputHash = sha(JSON.stringify(inputs));
const frozen = JSON.parse(readFileSync(new URL('./inputs.json', import.meta.url)));
assert.equal(inputHash, frozen[suite], 'PCM or labels changed');
const signature = { reference, suite, level, inputHash, model: sha(model), wasm: sha(wasm) };
const summary = summarize(rows.filter((row) => !row.control));
const controls = summarize(rows.filter((row) => row.control));
const report = { signature, summary, controls, rows };
writeFileSync(join(directory, options.before ? 'before.json' : 'after.json'), JSON.stringify(report) + '\n');
process.stdout.write(suite + ' UI' + level + ' Web = iOS ' + inputHash + '\n');
for (const [family, subset] of Object.entries(Object.groupBy(rows, (row) => row.family))) {
  process.stdout.write(family + ' ' + JSON.stringify(summarize(subset)) + '\n');
}
process.stdout.write('chords ' + JSON.stringify(summary) + '\ncontrols ' + JSON.stringify(controls) + '\n');
if (options.gate) {
  const baseline = JSON.parse(readFileSync(join(directory, 'before.json')));
  assert.deepEqual(signature, baseline.signature);
  checkRegression(rows, baseline.rows);
}
