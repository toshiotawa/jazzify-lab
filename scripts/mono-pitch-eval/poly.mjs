#!/usr/bin/env node
// Compare the two shipped PitchPlease implementations on identical chords.
// The existing 50-pattern benchmark remains an independent regression check.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { unpackModel } from '../../ios/Jazzify/Resources/pitchplease/engine/models.js';
import { parseWeights, createResampler } from '../../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js';
import { chordFixtures } from './fixtures.mjs';
import { score, sha, summarize } from './score.mjs';

const root = new URL('../../', import.meta.url);
const base = new URL('ios/Jazzify/Resources/pitchplease/', root);
const directory = new URL('.build-derived/mono/poly/', root);
mkdirSync(directory, { recursive: true });
const web = new URL('web.mjs', directory);
const ios = new URL('engine/enhanced-detector.js', base);
buildSync({
  stdin: {
    resolveDir: fileURLToPath(new URL('src/utils/pitchInput/', root)),
    contents: `
      export { createEnhancedPitchPleaseDetector } from './enhancedPitchPleaseDetector';
      export { createPolyOnsetTracker, fillLevelsFromPitchPleaseProbs,
        scalePolyOnsetForSensitivity, stepPolyOnsetTracker } from './polyPitchActiveSet';`,
  },
  bundle: true, platform: 'browser', format: 'esm', outfile: fileURLToPath(web),
});
const model = readFileSync(new URL('models/piano.bin', base));
const { manifest, weights } = unpackModel(model.buffer.slice(model.byteOffset, model.byteOffset + model.length), 'piano');
const parsed = parseWeights(manifest, weights);
const wasmModule = new WebAssembly.Module(readFileSync(new URL('engine/incport.wasm', base)));
const report = {};
for (const [platform, bundle] of Object.entries({ web, ios })) {
  const api = await import(bundle);
  const rows = [];
  for (const fixture of chordFixtures()) {
    const { id, pcm, expected } = fixture;
    const detector = api.createEnhancedPitchPleaseDetector(parsed, { wasmModule, createResampler, initialSensitivity: 3 });
    const tracker = api.createPolyOnsetTracker();
    const { thresholds, config } = api.scalePolyOnsetForSensitivity(3);
    const levels = new Float32Array(128);
    const events = [];
    for (let start = 0; start < pcm.length; start += 480) {
      for (const frame of detector.push(pcm.subarray(start, start + 480))) {
        api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
        api.stepPolyOnsetTracker(tracker, levels, thresholds, config,
          (note) => events.push({ type: 'noteOn', note, sample: start + 480 }),
          (note) => events.push({ type: 'noteOff', note, sample: start + 480 }), 0, frame);
      }
    }
    rows.push({ id, expected, pcmSha256: sha(pcm), events, ...score(fixture, events) });
  }
  const summary = summarize(rows);
  process.stdout.write(platform + ' chords ' + JSON.stringify(summary) + '\n');
  const benchmark = {};
  for (const suite of ['normal', 'stress', 'transfer']) {
    const log = execFileSync(process.execPath, ['scripts/benchmark-voice-input.mjs', fileURLToPath(bundle),
      '--gate', ...(suite === 'normal' ? [] : ['--' + suite])], { cwd: root, encoding: 'utf8' });
    writeFileSync(new URL(platform + '-' + suite + '.log', directory), log);
    benchmark[suite] = {
      overall: JSON.parse(log.match(/^overall: (.*)$/m)[1]),
      gate: JSON.parse(log.match(/^gate overall: (.*)$/m)[1]),
      rowsSha256: sha(log.replace(/^Bundle: .*$/m, '')),
    };
    process.stdout.write(platform + ' ' + suite + ' ' + JSON.stringify(benchmark[suite]) + '\n');
  }
  report[platform] = { summary, chordsSha256: sha(JSON.stringify(rows)), benchmark };
  writeFileSync(new URL(platform + '-chords.json', directory), JSON.stringify(rows, null, 2) + '\n');
}
writeFileSync(new URL('results.json', directory), JSON.stringify(report, null, 2) + '\n');
assert.deepEqual(report.web, report.ios);
if (process.argv.includes('--gate')) {
  assert.deepEqual(report, JSON.parse(readFileSync(new URL('./baseline.json', import.meta.url))).poly);
}
