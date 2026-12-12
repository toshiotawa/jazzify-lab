// Reproduces the 160 BPM, 50-pattern synthetic piano benchmark.
// Usage: node scripts/benchmark-voice-input.mjs [detector-bundle.js] [--gate] [--stress|--transfer]
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unpackModel } from '../ios/Jazzify/Resources/pitchplease/engine/models.js';
import { parseWeights, createResampler } from '../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const resources = resolve(root, 'ios/Jazzify/Resources');
const engine = resolve(resources, 'pitchplease/engine');
const args = process.argv.slice(2);
const gate = args.includes('--gate');
const stress = args.includes('--stress');
const transfer = args.includes('--transfer');
if (stress && transfer) throw new Error('--stress and --transfer cannot be combined');
const bundle = resolve(args.find((arg) => !arg.startsWith('--')) ?? `${engine}/enhanced-detector.js`);
const api = await import(pathToFileURL(bundle).href);
const bank = readFileSync(resolve(resources, 'FuchsMoehrFeltPianoLite.sf2'));
const model = readFileSync(resolve(resources, 'pitchplease/models/piano.bin'));
const { manifest, weights } = unpackModel(model.buffer.slice(model.byteOffset, model.byteOffset + model.byteLength), 'piano');
const parsed = parseWeights(manifest, weights);
const wasmModule = new WebAssembly.Module(readFileSync(resolve(engine, 'incport.wasm')));

const normal = [
  [60,60,60,60,62,62,62,62,67,67,67,67,69,69,69,69],
  [60,62,64,65,67,69,71,72,71,69,67,65,64,62,60,59],
  [72,76,79,83,84,83,79,76,74,77,81,84,86,84,81,77],
  [60,61,62,63,64,65,66,67,68,69,70,71,72,71,70,69],
  [60,62,60,62,64,65,64,65,67,69,67,69,71,72,71,72],
  [48,50,52,53,55,57,59,60,59,57,55,53,52,50,48,47],
  [65,69,72,76,79,76,72,69,64,67,71,74,77,74,71,67],
  [67,67,67,67,64,64,64,64,60,60,60,60,72,72,72,72],
  [72,71,70,69,68,67,66,65,64,63,62,61,60,59,58,57],
  [55,60,64,67,72,76,79,83,86,83,79,76,72,67,64,60],
];
const hold = [
  [62,62,62,62,65,65,65,65,69,69,69,69,74,74,74,74],
  [63,65,66,68,69,70,72,73,75,77,75,73,72,70,68,67],
  [53,55,57,58,60,62,64,65,64,62,60,58,57,55,53,52],
  [72,73,72,71,70,69,70,71,72,74,75,74,72,71,69,67],
  [60,72,60,72,62,74,62,74,64,76,64,76,67,79,67,79],
  [59,62,65,68,71,74,77,80,83,80,77,74,71,68,65,62],
  [76,76,76,76,72,72,72,72,69,69,69,69,65,65,65,65],
  [58,60,61,60,58,57,55,57,58,62,65,67,69,71,72,74],
  [69,67,65,64,62,60,59,57,55,53,52,50,48,47,45,43],
  [60,60,62,62,64,64,65,65,67,67,69,69,71,71,72,72],
];

function render(notes, [db, lowPass, snr, sustain, initialSeed = 12345], isHold, sampleLength = 8500, reflection = [0.19, -0.14, 0.10]) {
  const data = bank.indexOf('smpl') + 8;
  const headers = bank.lastIndexOf('shdr') + 8;
  const step = 4500;
  const signal = new Float32Array(Math.max(48000 + step * notes.length, 48000 + sampleLength));
  const sample = new Float32Array(sampleLength);
  for (const [k, midi] of notes.entries()) {
    const key = Math.round(midi / 3) * 3;
    const header = headers + 46 * ((key - 21) / 3);
    if (bank.toString('ascii', header, header + 4) !== `f${key}L` || bank.readUInt32LE(header + 36) !== 48000) {
      throw new Error(`Unexpected soundfont sample header for MIDI ${key}`);
    }
    const start = data + bank.readUInt32LE(header + 20) * 2;
    const ratio = 2 ** ((midi - key) / 12);
    let filtered = 0;
    let energy = 0;
    for (let i = 0; i < sample.length; i++) {
      const pos = i * ratio;
      const index = Math.floor(pos);
      const f = pos - index;
      const a = bank.readInt16LE(start + index * 2);
      const b = bank.readInt16LE(start + index * 2 + 2);
      filtered += lowPass * (a + f * (b - a) - filtered);
      sample[i] = filtered * Math.exp(-Math.max(0, i - sustain) / 850);
      energy += sample[i] ** 2;
    }
    const gain = 10 ** (db / 20) / Math.sqrt(energy / step);
    for (let i = 0; i < sample.length; i++) {
      signal[24000 + k * step + i] += isHold
        ? (0.9 + 0.25 * Math.sin(3.45 * k)) * gain * sample[i]
        : gain * sample[i];
    }
  }
  const noiseGain = 10 ** ((db - snr) / 20);
  let seed = initialSeed;
  for (let i = 0; i < signal.length; i++) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 1073741823.5 - 1) * 1.6 + 0.3 * Math.sin(2 * Math.PI * 120 * i / 48000);
    signal[i] += noiseGain * noise;
  }
  if (isHold) {
    for (let i = signal.length - 1; i >= 2200; i--) {
      signal[i] += reflection[0] * signal[i - 841] + reflection[1] * signal[i - 1673] + reflection[2] * signal[i - 2134];
    }
  }
  return signal;
}

function filteredNoise(length, amplitude, initialSeed) {
  const result = new Float32Array(length);
  let state = 0;
  let seed = initialSeed;
  for (let i = 0; i < length; i++) {
    seed = (seed * 16807) % 2147483647;
    state += 0.045 * (seed / 1073741823.5 - 1 - state);
    result[i] = amplitude * (state + 0.12 * Math.sin(2 * Math.PI * 83 * i / 48000));
  }
  return result;
}

function resample(signal, fromRate, toRate) {
  const result = new Float32Array(Math.round(signal.length * toRate / fromRate));
  for (let i = 0; i < result.length; i++) {
    const position = i * fromRate / toRate;
    const index = Math.floor(position);
    const fraction = position - index;
    result[i] = signal[index] * (1 - fraction) + signal[Math.min(index + 1, signal.length - 1)] * fraction;
  }
  return result;
}

const stressNotes = [
  [45,48,52,55,54,50,47,43,46,49,53,56,52,48,45,41],
  [77,79,82,80,83,85,81,78,75,77,80,82,84,81,78,74],
  [57,57,64,57,62,62,69,62,66,65,66,65,73,73,70,68],
];
const groups = stress ? [] : transfer ? [
  ['transfer-normal', normal.map((notes) => notes.map((note) => note + 2)), [[-64,0.05,8,3600,24681]], false],
  ['transfer-hold', hold.map((notes) => notes.map((note) => note - 3)), [[-62,0.06,8,3700,13579]], true],
] : [
  ['normal', normal, [[-62,0.06,10,3200],[-65,0.04,6,4000],[-55,0.1,10,3200]], false],
  ['hold', hold, [[-59,0.08,9,3500,9321],[-63,0.055,7,3700,333]], true],
];
if (stress) {
  const noise = filteredNoise(120000, 0.00035, 24731);
  for (let tap = 0; tap < 6; tap++) for (let j = 0; j < 240; j++) {
    noise[26000 + tap * 9000 + j] += 0.002 * Math.exp(-j / 45) * Math.sin(j * 1.73);
  }
  const signals = stressNotes.map((notes, id) => {
    const signal = render(notes, [-66,0.035,8,3800,8147 + id], true);
    const addedNoise = filteredNoise(signal.length, 0.00011, 5003 + id);
    for (let i = 0; i < signal.length; i++) signal[i] += addedNoise[i];
    return [notes, signal];
  });
  const single = render([60], [-57,0.08,10,40000,6421], true, 48000);
  for (let i = 0; i < single.length; i++) single[i] += noise[i];
  signals.push([[], noise], [[60], single]);
  for (const [mode, convert] of [['48k', (signal) => signal],
    ['44.1k-roundtrip', (signal) => resample(resample(signal, 48000, 44100), 44100, 48000)]]) {
    for (const [label, cases] of [['stress', signals.slice(0, 3)], ['negative', signals.slice(3)]]) {
      groups.push([`${label}-${mode}`, cases.map(([notes]) => notes), [[mode]], false, cases.map(([, signal]) => convert(signal))]);
    }
  }
}
const overall = { total: 0, ok: 0, extra: 0, withDetail: 0 };
const gateOverall = { total: 0, ok: 0, extra: 0 };
if (gate) console.log('Gate approximation: iOS speaker, sensitivity 3, output 0.7, held peak below threshold; not a real-device measurement.');
console.log(`Bundle: ${bundle}\nSynthetic piano samples; 160 BPM; sensitivity 3\nMatch window: -0.27 to +0.95 sixteenth notes (-25.3125 to +89.0625 ms), end exclusive\nRows: group parameters pattern matched withDetail extra [misses/extras]; withDetail counts matched onsets with a defined callback detail`);
for (const [name, sets, cases, isHold, signals] of groups) {
  const summary = { total: 0, ok: 0, extra: 0, withDetail: 0 };
  const gateSummary = { total: 0, ok: 0, extra: 0 };
  for (const params of cases) for (const [id, notes] of sets.entries()) {
    const signal = signals ? signals[id] : transfer
      ? render(notes, [...params.slice(0, 4), params[4] + id * 137], isHold, 8500, [0.15, -0.11, 0.08])
      : render(notes, params, isHold);
    const detector = api.createEnhancedPitchPleaseDetector(parsed, { wasmModule, createResampler, initialSensitivity: 3 });
    const tracker = api.createPolyOnsetTracker();
    const { thresholds, config } = api.scalePolyOnsetForSensitivity(3);
    const levels = new Float32Array(128);
    const onsets = [];
    const gatedOnsets = [];
    for (let i = 0; i < signal.length; i += 480) {
      for (const frame of detector.push(signal.subarray(i, i + 480))) {
        const time = (frame.t - 0.5) / 0.09375;
        api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
        api.stepPolyOnsetTracker(tracker, levels, thresholds, config,
          (midi, detail, clearAttack) => {
            onsets.push([time, midi, detail]);
            if (gate && Number.isFinite(detail) && detail <= 0 && detail >= (clearAttack ? -62.6 : -51.6)) {
              gatedOnsets.push([time, midi]);
            }
          }, () => {}, 0, frame);
      }
    }
    let good = 0;
    let withDetail = 0;
    const details = [];
    for (const [k, midi] of notes.entries()) {
      const index = onsets.findIndex(([time, found]) => midi === found && time >= k - 0.27 && time < k + 0.95);
      if (index < 0) { details.push(`-${k}/${midi}`); continue; }
      const [, , detail] = onsets.splice(index, 1)[0];
      good++;
      if (detail !== undefined) withDetail++;
    }
    for (const [time, midi] of onsets) details.push(`+${time.toFixed(1)}/${midi}`);
    console.log(`${name} ${params.join('/')} ${id} ${good} ${withDetail} ${onsets.length} ${details.join(' ')}`);
    summary.total += notes.length;
    summary.ok += good;
    summary.withDetail += withDetail;
    summary.extra += onsets.length;
    if (gate) {
      let gatedGood = 0;
      for (const [k, midi] of notes.entries()) {
        const index = gatedOnsets.findIndex(([time, found]) => midi === found && time >= k - 0.27 && time < k + 0.95);
        if (index >= 0) { gatedOnsets.splice(index, 1); gatedGood++; }
      }
      gateSummary.total += notes.length;
      gateSummary.ok += gatedGood;
      gateSummary.extra += gatedOnsets.length;
    }
  }
  for (const key of Object.keys(overall)) overall[key] += summary[key];
  console.log(`${name} summary: ${JSON.stringify(summary)}`);
  if (gate) {
    for (const key of Object.keys(gateOverall)) gateOverall[key] += gateSummary[key];
    console.log(`${name} gate summary: ${JSON.stringify(gateSummary)}`);
  }
}
console.log(`overall: ${JSON.stringify(overall)}`);
if (gate) console.log(`gate overall: ${JSON.stringify(gateOverall)}`);
