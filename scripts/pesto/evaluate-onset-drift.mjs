#!/usr/bin/env node
// Offline-only replay: both trackers consume identical raw model outputs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import * as ort from 'onnxruntime-web';
import { makeCondition, rangeFor } from './multi-instrument-metrics.mjs';

const [manifestPath, outputPath, mode = '0'] = process.argv.slice(2);
assert.ok(['0', '12', '24'].includes(mode), 'Expected concert shift 0, 12 or 24');
const shift = Number(mode), factor = 2 ** (shift / 12);
if (!manifestPath || !outputPath) throw Error('Usage: node evaluate-onset-drift.mjs manifest.json report.json [0|12|24]');
const root = new URL('../../', import.meta.url);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const loadTs = async (source) => {
  const result = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputText).toString('base64'));
};
const candidateSource = await readFile(new URL('src/utils/pitchInput/pitchOnsetTracker.ts', root), 'utf8');
// Historical tracker (PR #1111) used only to reconstruct the cf144d2 baseline below.
const historicalCommit = 'f92333ab3feb120a6c123c8c602b428b36fdd9fb';
// Drift reference: the intended tracker on master (PR #1167 merge). Update this pin when an
// intended detector change lands on master, so later PRs are compared against current master.
const referenceCommit = 'bad3bfeecccddc6c6357dea5b8fe341f6ebf67b3';
const trackerPath = 'src/utils/pitchInput/pitchOnsetTracker.ts';
const showTracker = (commit) => execFileSync('git', ['show', commit + ':' + trackerPath], { cwd: root, encoding: 'utf8' });
const historicalSource = process.env.PESTO_HISTORICAL_TRACKER
  ? await readFile(process.env.PESTO_HISTORICAL_TRACKER, 'utf8')
  : showTracker(historicalCommit);
const referenceSource = process.env.PESTO_REFERENCE_TRACKER
  ? await readFile(process.env.PESTO_REFERENCE_TRACKER, 'utf8')
  : showTracker(referenceCommit);
assert.equal(createHash('sha1').update('blob ' + Buffer.byteLength(referenceSource) + '\0').update(referenceSource).digest('hex'),
  'e7a763cdb3c22b2fcbe330c9b3447f08f56399c5', 'Reference must match the master tracker at bad3bfee');
const guard = '        quantized !== this.currentNote\r\n        && !pitchMatch(frame.prediction, this.currentNote, this.config.centsTolerance)';
assert.equal(historicalSource.split(guard).length, 2, 'Expected the precise same-MIDI guard once');
const baselineSource = historicalSource.replace(guard, '        !pitchMatch(frame.prediction, this.currentNote, this.config.centsTolerance)');
const baselineBytes = Buffer.from(baselineSource);
const baselineBlob = createHash('sha1').update('blob ' + baselineBytes.length + '\0').update(baselineBytes).digest('hex');
assert.equal(baselineBlob, '0a3b786295c3c8d5709bdf0f59372bd802a8214c', 'Baseline must match cf144d2 exactly');
const [baselineModule, referenceModule, candidateModule, envelopeModule, decimation, restoration] = await Promise.all([
  loadTs(baselineSource), loadTs(referenceSource), loadTs(candidateSource),
  loadTs(await readFile(new URL('src/utils/pitchInput/pitchAttackEnvelope.ts', root), 'utf8')),
  loadTs(await readFile(new URL('src/utils/pitchInput/pestoDecimator.ts', root), 'utf8')),
  loadTs(await readFile(new URL('src/utils/pitchInput/pitchShiftRestore.ts', root), 'utf8')),
]);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
assert.equal(manifest.version, 1);
assert.equal(manifest.sampleRate, 48000);
assert.ok(manifest.cases.length > 0);
assert.equal(new Set(manifest.cases.map((item) => item.id)).size, manifest.cases.length);
const conditions = ['clean', 'quiet-24dB', 'noise20dB', 'twoTapEcho', 'short100ms', 'short200ms'];
const model = await readFile(new URL('dist/models/pesto/pesto-mir1k-g7-48000-240-refill-compact-v2.onnx', root));
const modelSha256 = sha(model);
assert.equal(modelSha256, 'c50ca16a07297ddc2b788403268a43736cceb792ec599746da7d5486bca974b8');
ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
const audio = new Float32Array(240), cache = new Float32Array(3976);
const audioTensor = new ort.Tensor('float32', audio, [1, 240]);
const cacheTensor = new ort.Tensor('float32', cache, [1, 3976]);
const trials = [], regressions = [];
let frameCount = 0;
let retimedOnsets = 0;
const metrics = (events, midi) => {
  const correct = events.filter(([note]) => note === midi);
  return { noteOns: events.length, wrongNoteOns: events.length - correct.length,
    duplicateCorrectOns: Math.max(0, correct.length - 1), firstCorrectMs: correct[0]?.[1] ?? null };
};
try {
  for (const item of manifest.cases) {
    assert.ok(Number.isInteger(item.midi) && item.midi > 0 && item.midi < 128);
    const bytes = await readFile(resolve(dirname(manifestPath), item.file));
    assert.equal(sha(bytes), item.pcmSha256, 'PCM checksum: ' + item.id);
    assert.equal(bytes.length % 4, 0);
    const pcm = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    assert.ok(pcm.length >= 28800 && pcm.every(Number.isFinite), 'Invalid PCM');
    for (const condition of conditions) {
      const input = makeCondition(pcm, condition);
      // At +0 retain the historical same-note comparison. In low modes isolate concert restoration.
      const previous = shift === 0 ? baselineModule : referenceModule;
      const config = { frameDurationMs: 5 * factor, allowImmediateFirstFrame: factor === 1 };
      const trackers = [new previous.PitchOnsetTracker(config), new candidateModule.PitchOnsetTracker(config), new referenceModule.PitchOnsetTracker(config)];
      const decimator = decimation.createPestoDecimatorState(factor);
      let observation = 0;
      const envelopes = trackers.map(() => new envelopeModule.PitchAttackEnvelope());
      const events = [[], [], []];
      // A shared clean-energy mask and the default free-play start thresholds.
      const gates = { audible: 0, correctPitch: 0, correctAndLoud: 0, correctAndConfident: 0, all: 0 };
      cache.fill(0);
      for (let start = 0; start + 240 <= input.audio.length; start += 240) {
        const raw = input.audio.subarray(start, start + 240);
        for (const envelope of envelopes) envelope.pushSamples(raw);
        const modelInput = decimation.feedPestoDecimator(raw, decimator);
        if (!modelInput) continue;
        audio.set(modelInput);
        observation += 1;
        const output = await session.run({ audio: audioTensor, cache: cacheTensor });
        try {
          assert.equal(output.cache_out.data.length, 3976);
          cache.set(output.cache_out.data);
          const frame = {};
          for (const name of ['prediction', 'confidence', 'volume']) {
            assert.equal(output[name].data.length, 1);
            frame[name] = Number(output[name].data[0]);
            assert.ok(Number.isFinite(frame[name]), 'Nonfinite ' + name);
          }
          frameCount += 1;
          if (observation <= 4) continue;
          const concert = restoration.restoreConcertMidi(frame.prediction, shift) ?? 0;
          // Previous worker fell back to the raw prediction after a failed restoration.
          const oldConcert = frame.prediction - shift;
          const previousPitch = frame.prediction > 0 && frame.prediction < 128 && oldConcert > 0
            ? oldConcert : frame.prediction;
          if ((start + 240) / 48000 <= input.duration) {
            const energy = input.clean.subarray(start + 240 - 240 * factor, start + 240).reduce((sum, x) => sum + x * x, 0) / (240 * factor);
            if (energy > 1e-6) {
              gates.audible += 1;
              if (Math.round(concert) === item.midi) {
                gates.correctPitch += 1;
                const config = candidateModule.DEFAULT_ONSET_CONFIG;
                const loud = 10 * Math.log10(Math.max(frame.volume, 1e-12)) > config.onsetLevelDb;
                const confident = frame.confidence >= config.minConfidence;
                if (loud) gates.correctAndLoud += 1;
                if (confident) gates.correctAndConfident += 1;
                if (loud && confident) gates.all += 1;
              }
            }
          }
          for (let variant = 0; variant < trackers.length; variant += 1) {
            const tracker = trackers[variant];
            const attackMidi = tracker.getAttackReferenceNote();
            const attackDb = envelopes[variant].computeAttackDb(attackMidi);
            for (const event of tracker.processFrame({ ...frame, prediction: variant === 0 ? previousPitch : concert, attackMidi, attackDb }, observation)) {
              if (event.type === 'noteOn') events[variant].push([event.note, event.frameIndex * 5 * factor, event.onsetFrameIndex * 5 * factor]);
            }
          }
        } finally { for (const tensor of Object.values(output)) tensor.dispose(); }
      }
      // The timing fix may move onset timestamps forward, but must preserve every note and notification time.
      const candidateEvents = events[1], referenceEvents = events[2];
      assert.equal(candidateEvents.length, referenceEvents.length, item.id);
      for (let i = 0; i < referenceEvents.length; i += 1) {
        const [note, notified, onset] = candidateEvents[i];
        const [oldNote, oldNotified, oldOnset] = referenceEvents[i];
        assert.equal(note, oldNote, item.id);
        assert.equal(notified, oldNotified, item.id);
        assert.ok(onset >= oldOnset && onset <= notified, item.id);
        if (onset !== oldOnset) retimedOnsets += 1;
      }
      const before = metrics(events[0], item.midi), after = metrics(events[1], item.midi);
      let missReason = null;
      if (after.firstCorrectMs === null) {
        if (!gates.audible) missReason = 'no-active-reference';
        else if (!gates.correctPitch) missReason = 'no-correct-raw-pitch';
        else if (gates.all) missReason = 'eligible-frame-without-notification';
        else if (!gates.correctAndLoud && !gates.correctAndConfident) missReason = 'level-and-confidence';
        else if (!gates.correctAndLoud) missReason = 'level';
        else if (!gates.correctAndConfident) missReason = 'confidence';
        else missReason = 'gates-passed-on-different-frames';
      }
      const trial = { gates, missReason, id: item.id, family: item.family, instrument: item.instrument, midi: item.midi,
        range: rangeFor(item.midi), velocity: item.velocity, condition,
        conditionPcmSha256: sha(new Uint8Array(input.audio.buffer)), before, after,
        baselineEvents: events[0], candidateEvents, referenceEvents };
      if (before.firstCorrectMs !== null && (after.firstCorrectMs === null || after.firstCorrectMs > before.firstCorrectMs)) {
        regressions.push({ id: item.id, condition, reason: 'first-correct-note-lost-or-delayed', before, after });
      }
      if (after.wrongNoteOns > before.wrongNoteOns) {
        regressions.push({ id: item.id, condition, reason: 'more-nominally-wrong-notifications', before, after });
      }
      trials.push(trial);
    }
    process.stderr.write('Replayed ' + item.id + '\n');
  }
} finally { audioTensor.dispose(); cacheTensor.dispose(); await session.release(); }
const totals = (rows, side) => ({ trials: rows.length,
  correctTrials: rows.filter((row) => row[side].firstCorrectMs !== null).length,
  ...Object.fromEntries(['noteOns', 'wrongNoteOns', 'duplicateCorrectOns'].map((field) => [
    field, rows.reduce((sum, row) => sum + row[side][field], 0),
  ])) });
const summary = { before: totals(trials, 'before'), after: totals(trials, 'after') };
const missed = (rows) => {
  const counts = {};
  for (const row of rows) if (row.missReason) counts[row.missReason] = (counts[row.missReason] ?? 0) + 1;
  return counts;
};
const groups = {};
for (const dimension of ['family', 'instrument', 'range', 'condition', 'velocity']) {
  groups[dimension] = {};
  for (const value of new Set(trials.map((row) => String(row[dimension])))) {
    const rows = trials.filter((row) => String(row[dimension]) === value);
    groups[dimension][value] = { before: totals(rows, 'before'), after: totals(rows, 'after'), misses: missed(rows) };
  }
}
const report = {
  version: 3, referenceCommit, retimedOnsets, eventColumns: ['midi', 'notificationMs', 'onsetMs'], modelSha256, shiftSemitones: shift,
  baselineCommit: shift === 0 ? 'cf144d2dd6534dc86979b44e76de2676a4e20b68' : historicalCommit,
  baselineTrackerSha256: sha(shift === 0 ? baselineSource : referenceSource), candidateSourceSha256: sha(candidateSource), frameCount,
  runtime: 'onnxruntime-web ' + ort.env.versions.web + '; single-thread WASM',
  protocol: 'same raw prediction/confidence/volume; separate actual TS trackers and envelopes; default sensitivity 5; 5ms source chunks; 5/10/20ms observations; four cold-start model frames; no expected/repeat masks',
  limitations: [
    'Nominal sample MIDI is not manually annotated framewise F0.',
    'Extra correct-note notifications in single-note clips are a diagnostic proxy, not onset precision.',
    'Existing inspected source groups, not a fresh blind test or live-microphone evaluation.',
    'No raw pitch or model-weight change; this comparison evaluates event handling only.',
  ],
  misses: missed(trials), decoder: manifest.decoder, fixtures: manifest.cases, summary, groups, regressions, trials,
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
const brief = JSON.stringify({ shiftSemitones: shift, frameCount, retimedOnsets, summary, misses: missed(trials), family: groups.family, regressions }, null, 2);
process.stdout.write(brief + '\n');
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, '### Same-note drift replay\n\n~~~json\n' + brief + '\n~~~\n');
if (regressions.length) process.exitCode = 1;
