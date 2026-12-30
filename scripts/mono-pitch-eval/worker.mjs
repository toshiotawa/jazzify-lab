import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import * as ort from 'onnxruntime-web';
import { rate } from './fixtures.mjs';
import { sha } from './score.mjs';

const root = new URL('../../', import.meta.url);
const chunk = 240;
const warmup = 4;
// Matches production. Pinned baselines keep the settings they shipped with.
const onsetConfig = { pitchStableFrames: 2, fastResponse: true };
const baselineOnsetConfig = { pitchStableFrames: 4, fastResponse: false };

function candidatesAtSample(expected, sample) {
  const empty = { expectedPitchMask: 0, expectedPitchMidis: [], repeatPitchClassMask: 0 };
  if (!expected?.notes) return empty;
  const midis = [];
  let expectedPitchMask = 0;
  let repeatPitchClassMask = 0;
  for (const [index, note] of expected.notes.entries()) {
    if (sample < note.start || sample >= note.end) continue;
    if (!midis.includes(note.midi)) midis.push(note.midi);
    expectedPitchMask |= 1 << (note.midi % 12);
    if (expected.repeats.includes(index)) repeatPitchClassMask |= 1 << (note.midi % 12);
    const next = expected.notes[index + 1];
    // Production raises the repeat mask after the first accepted strike, before the restrike.
    if (next && next.midi % 12 === note.midi % 12) repeatPitchClassMask |= 1 << (note.midi % 12);
  }
  return { expectedPitchMask, expectedPitchMidis: midis, repeatPitchClassMask };
}

// Run the production Worker sequentially, with the worklet's message format.
// Only the local model is served. Use diagnostics to share the raw observations
// with Swift, which independently computes its own envelope from the same PCM.
export async function createReplay(directory, gitFile) {
  const model = directory + '/compact-v2.onnx';
  execFileSync('python3', ['scripts/pesto/materialize-pesto-model.py', '--output', model], { cwd: root });
  const bytes = readFileSync(model);
  const outfile = directory + '/worker.mjs';
  await build({
    entryPoints: [fileURLToPath(new URL('src/workers/pestoPitchWorker.ts', root))],
    outfile, bundle: true, platform: 'node', format: 'esm', external: ['onnxruntime-web'],
    alias: { '@': fileURLToPath(new URL('src', root)), 'onnxruntime-web/wasm': 'onnxruntime-web' },
    plugins: gitFile ? [{
      name: 'pinned-pesto',
      setup(builder) {
        builder.onLoad({ filter: /\/(pestoPitchWorker|pitchAttackEnvelope|pitchOnsetTracker|pestoPeriodicity)\.ts$/ },
          ({ path }) => ({ contents: gitFile(path), loader: 'ts' }));
      },
    }] : [],
    define: { 'import.meta.env.DEV': 'true' },
  });
  globalThis.fetch = async (url) => {
    assert.equal(url, '/models/pesto/pesto-mir1k-g7-48000-240-refill-compact-v2.onnx');
    return new Response(bytes);
  };
  let sample = 0;
  let generationId = 0;
  let diagnostics;
  let recycled;
  let events;
  const worker = {
    postMessage(message) {
      if (message.type === 'error') throw new Error(message.message);
      if (message.type === 'diagnosticState') diagnostics = message;
      if (message.type === 'noteOn' || message.type === 'noteOff') {
        events.push({ type: message.type, note: message.note, sample, onset: Math.round(message.audioContextTime * rate) });
      }
    },
  };
  const port = { postMessage(message) { if (message.type === 'recycle') recycled(); } };
  globalThis.self = worker;
  await import(pathToFileURL(outfile));
  ort.env.wasm.wasmPaths = new URL('node_modules/onnxruntime-web/dist/', root).href;
  const control = (data) => worker.onmessage({ data, ports: [port] });
  await control({ type: 'connectPort' });
  return {
    modelSha256: sha(bytes), runtime: 'onnxruntime-web ' + ort.env.versions.web + ' WASM',
    async run(pcm, sensitivity = 3, sensitivityScale = 'ui5', expected = null, replayOptions = {}) {
      const guidanceLagSamples = replayOptions.guidanceLagSamples ?? 0;
      generationId++;
      sample = 0;
      events = [];
      diagnostics = undefined;
      const initial = candidatesAtSample(expected, 0);
      await control({
        type: 'init', generationId, pitchEngine: 'pesto', sensitivity, sensitivityScale, shiftSemitones: 0,
        config: gitFile ? baselineOnsetConfig : onsetConfig,
        expectedPitchMask: initial.expectedPitchMask,
        expectedPitchMidis: initial.expectedPitchMidis,
        repeatPitchClassMask: initial.repeatPitchClassMask,
        diagnostics: { deviceLabel: 'offline', sampleRate: rate, requestedEchoCancellation: false, actualEchoCancellation: false },
      });
      let lastCandidates = JSON.stringify(initial);
      assert.equal(pcm.length % chunk, 0);
      for (let start = 0; start < pcm.length; start += chunk) {
        sample = start + chunk;
        const next = candidatesAtSample(expected, Math.max(0, sample - guidanceLagSamples));
        const encoded = JSON.stringify(next);
        if (encoded !== lastCandidates) {
          await control({
            type: 'setExpectedPitchCandidates',
            mask: next.expectedPitchMask,
            midis: next.expectedPitchMidis,
            repeatPitchClassMask: next.repeatPitchClassMask,
          });
          lastCandidates = encoded;
        }
        const samples = pcm.slice(start, sample);
        const rms = samples.reduce((sum, x) => sum + x * x, 0) / chunk;
        await new Promise((resolve) => {
          recycled = resolve;
          port.onmessage({ data: {
            type: 'audioChunk', generationId, sequence: start / chunk, samples,
            sourceStartSample: start, sourceEndSample: sample, sourceEndTimeSec: sample / rate,
            rawRmsDbfs: 10 * Math.log10(Math.max(rms, 1e-24)),
            rawPeak: samples.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0), clipCount: 0,
          } });
        });
      }
      await control({ type: 'dumpDiagnostics' });
      assert.equal(diagnostics.diagnostics.droppedSamples, 0);
      assert.equal(diagnostics.diagnostics.discontinuities, 0);
      const trace = diagnostics.frameTrace;
      assert.equal(trace.frameIndex.length, pcm.length / chunk - warmup);
      const modelFrames = new Float32Array(trace.frameIndex.length * 3);
      for (const [i, frame] of trace.frameIndex.entries()) {
        assert.equal(frame, i + warmup + 1);
        if (!expected) assert.equal(trace.expectedMask[i] | trace.repeatMask[i], 0);
        modelFrames[3 * i] = trace.prediction[i];
        modelFrames[3 * i + 1] = trace.confidence[i];
        modelFrames[3 * i + 2] = 10 ** (trace.volumeDb[i] / 10);
      }
      assert.ok(modelFrames.every(Number.isFinite));
      return { events, modelFrames, diagnostics: diagnostics.diagnostics, frameTrace: trace };
    },
  };
}
