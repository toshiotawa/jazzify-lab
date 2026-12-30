#!/usr/bin/env node
// Offline onset-latency breakdown. Does not change production detection.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { addPiano, rate } from './fixtures.mjs';
import { createReplay } from './worker.mjs';

const { values: options } = parseArgs({
  options: {
    recordings: { type: 'string' },
    output: { type: 'string' },
    synthetic: { type: 'boolean' },
    'recordings-only': { type: 'boolean' },
  },
});

const root = fileURLToPath(new URL('../../', import.meta.url));
const directory = resolve(root, '.build-derived/mono/onset-latency');
mkdirSync(directory, { recursive: true });
const hop = 240;
const warmup = 4;
const lead = rate / 2;

const bundlePeriodicity = async () => {
  const result = await build({
    stdin: {
      contents: "export { PestoPeriodicity } from './src/utils/pitchInput/pestoPeriodicity';",
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    alias: { '@': join(root, 'src') },
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
};

const { PestoPeriodicity } = await bundlePeriodicity();

const padPcm = (pcm) => {
  const extra = (hop - (pcm.length % hop)) % hop;
  if (extra === 0) return pcm;
  const padded = new Float32Array(pcm.length + extra);
  padded.set(pcm);
  return padded;
};

const rmsDb = (pcm, start, end) => {
  let energy = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) energy += pcm[i] * pcm[i];
  return 10 * Math.log10(Math.max(energy / count, 1e-24));
};

const magnitudeSpectrum = (pcm, end) => {
  const size = 512;
  const start = Math.max(0, end - size);
  const bins = size / 2;
  const mag = new Float64Array(bins);
  for (let k = 1; k < bins; k += 1) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < size; n += 1) {
      const sample = start + n < pcm.length ? pcm[start + n] : 0;
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (size - 1));
      const angle = (2 * Math.PI * k * n) / size;
      re += sample * window * Math.cos(angle);
      im -= sample * window * Math.sin(angle);
    }
    mag[k] = Math.hypot(re, im);
  }
  return mag;
};

const spectralFlux = (previous, current) => {
  if (!previous) return 0;
  let flux = 0;
  for (let i = 1; i < current.length; i += 1) {
    const delta = current[i] - previous[i];
    if (delta > 0) flux += delta;
  }
  return flux;
};

const detectOnsetSample = (pcm) => {
  let previous = -120;
  for (let start = 0; start + hop <= pcm.length; start += hop) {
    const db = rmsDb(pcm, start, start + hop);
    if (db > -60 && db - previous >= 6) return start;
    previous = db;
  }
  for (let start = 0; start + hop <= pcm.length; start += hop) {
    if (rmsDb(pcm, start, start + hop) > -60) return start;
  }
  return 0;
};

const median = (values) => {
  const finite = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (finite.length === 0) return null;
  return finite[Math.floor(finite.length / 2)];
};

const firstMatchMs = (frames, onsetSample, midi, requireConfidence) => {
  let consecutive = 0;
  for (const frame of frames) {
    if (frame.sample <= onsetSample) continue;
    const pitchOk = Math.abs(frame.prediction - midi) <= 0.5;
    const ok = pitchOk && (!requireConfidence || frame.confidence >= 0.5);
    consecutive = ok ? consecutive + 1 : 0;
    if (consecutive === 2) return (frame.sample - onsetSample) / rate * 1000;
  }
  return Infinity;
};

const firstNote = (events, midi, onsetSample) => {
  const hit = events.find((event) => event.type === 'noteOn' && event.note === midi && event.sample > onsetSample);
  if (!hit) return null;
  return {
    confirmMs: (hit.sample - onsetSample) / rate * 1000,
    reportedMs: (hit.onset - onsetSample) / rate * 1000,
  };
};

const observe = (pcm) => {
  const meter = new PestoPeriodicity();
  const frames = [];
  let previousMag = null;
  for (let start = 0; start + hop <= pcm.length; start += hop) {
    const chunk = pcm.subarray(start, start + hop);
    meter.push(chunk);
    const mag = magnitudeSpectrum(pcm, start + hop);
    frames.push({
      sample: start + hop,
      rmsDb: rmsDb(pcm, start, start + hop),
      flux: spectralFlux(previousMag, mag),
      periodMidi: meter.midi,
      periodClarity: meter.clarity,
    });
    previousMag = mag;
  }
  return frames;
};

const mergeTrace = (audioFrames, trace) => {
  const bySample = new Map(audioFrames.map((frame) => [frame.sample, frame]));
  const merged = [];
  for (const [index, frameIndex] of trace.frameIndex.entries()) {
    const sample = frameIndex * hop;
    const audio = bySample.get(sample) ?? {
      sample, rmsDb: -120, flux: 0, periodMidi: 0, periodClarity: 0,
    };
    merged.push({
      ...audio,
      frameIndex,
      prediction: trace.prediction[index],
      confidence: trace.confidence[index],
      volumeDb: trace.volumeDb[index],
      rawLevelDb: trace.rawLevelDb[index],
      event: trace.event[index],
    });
  }
  return merged;
};

const summarizeRows = (rows) => {
  const pick = (key) => median(rows.map((row) => row[key]));
  return {
    cases: rows.length,
    misses: rows.filter((row) => row.miss).length,
    onsetToPitchMs: pick('onsetToPitchMs'),
    pitchToConfirmMs: pick('pitchToConfirmMs'),
    confirmMs: pick('confirmMs'),
    reportedErrorMs: pick('reportedErrorMs'),
    waitAfterPitchMs: pick('waitAfterPitchMs'),
  };
};

const replay = await createReplay(directory, null);
const rows = [];

const evaluate = async (fixture) => {
  const pcm = padPcm(fixture.pcm);
  const onsetSample = fixture.onsetSample ?? detectOnsetSample(pcm);
  const audioFrames = observe(pcm);
  for (const guided of [false, true]) {
    const expected = guided
      ? { notes: [{ midi: fixture.midi, start: onsetSample, end: pcm.length }], repeats: [] }
      : null;
    const { events, frameTrace, diagnostics } = await replay.run(pcm, 3, 'ui5', expected);
    const frames = mergeTrace(audioFrames, frameTrace);
    const onsetToPitchMs = firstMatchMs(frames, onsetSample, fixture.midi, false);
    const onsetToConfidentMs = firstMatchMs(frames, onsetSample, fixture.midi, true);
    const note = firstNote(events, fixture.midi, onsetSample);
    const confirmMs = note?.confirmMs ?? Infinity;
    const reportedMs = note?.reportedMs ?? Infinity;
    rows.push({
      id: fixture.id,
      family: fixture.family,
      source: fixture.source,
      guided,
      midi: fixture.midi,
      onsetSample,
      miss: !note,
      onsetToPitchMs,
      onsetToConfidentMs,
      confirmMs,
      reportedMs,
      reportedErrorMs: Number.isFinite(reportedMs) ? reportedMs : Infinity,
      pitchToConfirmMs: Number.isFinite(confirmMs) && Number.isFinite(onsetToPitchMs)
        ? confirmMs - onsetToPitchMs : Infinity,
      waitAfterPitchMs: Number.isFinite(confirmMs) && Number.isFinite(onsetToPitchMs)
        ? confirmMs - onsetToPitchMs : Infinity,
      inferenceMsP50: diagnostics.inferenceMsP50,
      inferenceMsP95: diagnostics.inferenceMsP95,
      frames,
      events,
    });
    const mode = guided ? 'guided' : 'free';
    const confirm = Number.isFinite(confirmMs) ? confirmMs.toFixed(0) : 'miss';
    const reported = Number.isFinite(reportedMs) ? reportedMs.toFixed(0) : '-';
    process.stdout.write(
      `${fixture.id.padEnd(36)} ${mode.padEnd(6)} pitch=${Number.isFinite(onsetToPitchMs) ? onsetToPitchMs.toFixed(0) : '-'} confirm=${confirm} onset=${reported}\n`,
    );
  }
};

const families = new Set(['piano', 'guitar', 'flute', 'brass', 'vocal', 'piano-family-keyboard']);
if (options.recordings) {
  const manifest = JSON.parse(readFileSync(options.recordings, 'utf8'));
  for (const item of manifest.cases) {
    if (!families.has(item.family)) continue;
    const bytes = readFileSync(resolve(dirname(options.recordings), item.file));
    const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    const padded = new Float32Array(lead + pcm.length);
    padded.set(pcm, lead);
    await evaluate({
      id: item.id,
      family: item.family === 'piano-family-keyboard' ? 'piano' : item.family,
      source: 'recording',
      midi: item.midi,
      pcm: padded,
      onsetSample: lead + detectOnsetSample(pcm),
    });
  }
}

if (!options['recordings-only'] || options.synthetic || !options.recordings) {
  const timbres = {
    flute: [1, 0.25, 0.08, 0.03],
    sax: [0.7, 1, 0.8, 0.6, 0.45, 0.3, 0.2],
    voice: [1, 0.6, 0.35, 0.5, 0.25, 0.1],
  };
  const makeTone = ({ kind, midi, riseMs, vib, noiseDb }) => {
    const pcm = new Float32Array(rate * 1.5);
    const start = lead;
    if (kind === 'piano') {
      addPiano(pcm, start, midi, { db: -26, lp: 0.5, down: 20000, tail: 400 });
    } else {
      const harmonics = timbres[kind];
      const norm = 10 ** (-26 / 20) / Math.sqrt(harmonics.reduce((sum, value) => sum + value * value / 2, 0));
      let phase = 0;
      for (let i = start; i < pcm.length; i += 1) {
        const t = (i - start) / rate;
        phase += 2 * Math.PI * 440 * 2 ** ((midi - 69 + (vib / 100) * Math.sin(2 * Math.PI * 5.5 * t)) / 12) / rate;
        let sample = 0;
        for (let k = 0; k < harmonics.length; k += 1) sample += harmonics[k] * Math.sin((k + 1) * phase + k);
        pcm[i] = norm * Math.sin(Math.PI / 2 * Math.min(1, t * 1000 / riseMs)) ** 2 * sample;
      }
    }
    let seed = 1234;
    const noise = 10 ** (noiseDb / 20) * Math.sqrt(3);
    for (let i = 0; i < pcm.length; i += 1) {
      seed = seed * 16807 % 2147483647;
      pcm[i] += noise * (seed / 1073741823.5 - 1);
    }
    return { pcm, onsetSample: start };
  };

  for (const [kind, midi, family] of [
    ['piano', 60, 'piano'],
    ['flute', 72, 'flute'],
    ['sax', 58, 'brass'],
    ['voice', 60, 'vocal'],
  ]) {
    for (const riseMs of kind === 'piano' ? [0] : [30, 80, 150]) {
      for (const noiseDb of [-70, -50]) {
        const tone = makeTone({ kind, midi, riseMs, vib: kind === 'voice' ? 25 : 0, noiseDb });
        await evaluate({
          id: `${kind}${midi}-rise${riseMs}-n${-noiseDb}`,
          family,
          source: 'synthetic',
          midi,
          ...tone,
        });
      }
    }
  }
}

const grouped = {};
for (const row of rows) {
  const key = `${row.source}:${row.family}:${row.guided ? 'guided' : 'free'}`;
  grouped[key] ??= [];
  grouped[key].push(row);
}
const summary = Object.fromEntries(Object.entries(grouped).map(([key, group]) => [key, summarizeRows(group)]));
const recordingFree = rows.filter((row) => row.source === 'recording' && !row.guided && !row.miss);
const recordingWait = median(recordingFree.map((row) => row.waitAfterPitchMs));
const vocalWait = median(recordingFree.filter((row) => row.family === 'vocal').map((row) => row.waitAfterPitchMs));
const reproduced = recordingFree.some((row) => row.waitAfterPitchMs >= 40)
  || (vocalWait !== null && vocalWait >= 20);

const output = options.output ?? join(directory, 'results.json');
writeFileSync(output, JSON.stringify({
  modelSha256: replay.modelSha256,
  runtime: replay.runtime,
  reproducedWaitAfterPitch: reproduced,
  recordingWaitAfterPitchMs: recordingWait,
  summary,
  rows: rows.map(({ frames, events, ...row }) => ({
    ...row,
    frameCount: frames.length,
    eventCount: events.length,
  })),
}, null, 2) + '\n');
process.stdout.write(JSON.stringify({ output, reproducedWaitAfterPitch: reproduced, recordingWaitAfterPitchMs: recordingWait, summary }, null, 2) + '\n');
if (options.recordings && !reproduced) process.exitCode = 2;
