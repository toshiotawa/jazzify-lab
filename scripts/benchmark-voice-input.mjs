// Reproduces the 160 BPM, 50-pattern synthetic piano benchmark.
// Usage: node scripts/benchmark-voice-input.mjs [detector-bundle.js]
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { unpackModel } from '../ios/Jazzify/Resources/pitchplease/engine/models.js';
import { parseWeights, createResampler } from '../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const resources = resolve(root, 'ios/Jazzify/Resources');
const engine = resolve(resources, 'pitchplease/engine');
const bundle = resolve(process.argv[2] ?? `${engine}/enhanced-detector.js`);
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

function render(notes, [db, lowPass, snr, sustain, initialSeed = 12345], isHold) {
  const data = bank.indexOf('smpl') + 8;
  const headers = bank.lastIndexOf('shdr') + 8;
  const step = 4500;
  const signal = new Float32Array(48000 + step * notes.length);
  const sample = new Float32Array(8500);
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
      signal[i] += 0.19 * signal[i - 841] - 0.14 * signal[i - 1673] + 0.10 * signal[i - 2134];
    }
  }
  return signal;
}

const groups = [
  ['normal', normal, [[-62,0.06,10,3200],[-65,0.04,6,4000],[-55,0.1,10,3200]], false],
  ['hold', hold, [[-59,0.08,9,3500,9321],[-63,0.055,7,3700,333]], true],
];
const overall = { total: 0, ok: 0, extra: 0, withDetail: 0 };
console.log(`Bundle: ${bundle}\nSynthetic piano samples; 160 BPM; sensitivity 3\nMatch window: -0.27 to +0.95 sixteenth notes (-25.3125 to +89.0625 ms), end exclusive\nRows: group parameters pattern matched withDetail extra [misses/extras]; withDetail counts matched onsets with a defined callback detail`);
for (const [name, sets, cases, isHold] of groups) {
  const summary = { total: 0, ok: 0, extra: 0, withDetail: 0 };
  for (const params of cases) for (const [id, notes] of sets.entries()) {
    const signal = render(notes, params, isHold);
    const detector = api.createEnhancedPitchPleaseDetector(parsed, { wasmModule, createResampler, initialSensitivity: 3 });
    const tracker = api.createPolyOnsetTracker();
    const { thresholds, config } = api.scalePolyOnsetForSensitivity(3);
    const levels = new Float32Array(128);
    const onsets = [];
    for (let i = 0; i < signal.length; i += 480) {
      for (const frame of detector.push(signal.subarray(i, i + 480))) {
        const time = (frame.t - 0.5) / 0.09375;
        api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
        api.stepPolyOnsetTracker(tracker, levels, thresholds, config,
          (midi, detail) => onsets.push([time, midi, detail]), () => {}, 0, frame);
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
  }
  for (const key of Object.keys(overall)) overall[key] += summary[key];
  console.log(`${name} summary: ${JSON.stringify(summary)}`);
}
console.log(`overall: ${JSON.stringify(overall)}`);
