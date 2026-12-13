// Reproduces the 160 BPM, 50-pattern synthetic piano benchmark.
// Usage: node scripts/benchmark-voice-input.mjs [detector-bundle.js] [--gate] [--diagnose-gate] [--diagnose-model] [--gate-counterfactual] [--stress|--transfer|--holdout|--bleed|--expressive-test]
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
const diagnoseGate = args.includes('--diagnose-gate');
const diagnoseModel = args.includes('--diagnose-model');
const counterfactualGate = args.includes('--gate-counterfactual');
if (counterfactualGate && !gate) throw new Error('--gate-counterfactual requires --gate');
if (diagnoseGate && !gate) throw new Error('--diagnose-gate requires --gate');
const stress = args.includes('--stress');
const transfer = args.includes('--transfer');
const holdout = args.includes('--holdout');
const bleed = args.includes('--bleed');
const expressive = args.includes('--expressive-test');
if ([stress, transfer, holdout, bleed, expressive].filter(Boolean).length > 1) throw new Error('fixture modes cannot be combined');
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

function render(notes, [db, lowPass, snr, sustain, initialSeed = 12345], isHold, sampleLength = 8500, reflection = [0.19, -0.14, 0.10], velocities = null) {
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
    const gain = (velocities ? velocities[k % velocities.length] : 1) * 10 ** (db / 20) / Math.sqrt(energy / step);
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
const groups = stress || holdout || bleed ? [] : transfer ? [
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

// Fixed sequences and three acoustic trials held apart from the existing normal,
// hold, stress and transfer sets. All timing remains on the 48 kHz input stream.
if (holdout) {
  const sequences = [
    [49,50,52,53,55,56,58,59,61,62,64,65,67,68,70,71],
    [73,72,70,69,67,66,64,63,61,60,58,57,55,54,52,51],
    [54,54,54,56,56,56,56,53,53,53,55,55,55,55,55,55],
    [81,81,79,81,81,79,79,81,77,77,77,79,77,79,79,77],
    [50,69,52,74,55,71,48,76,53,72,57,79,51,67,58,74],
    [82,61,79,58,75,54,80,60,77,56,73,52,78,59,74,55],
    [43,55,43,55,46,58,46,58,49,61,49,61,52,64,52,64],
    [84,72,84,72,81,69,81,69,78,66,78,66,75,63,75,63],
    [40,42,45,41,44,47,43,46,49,45,48,51,47,50,53,49],
    [88,86,83,87,84,81,85,82,79,83,80,77,81,78,75,79],
    [58,61,59,62,60,63,61,64,62,65,63,66,64,67,65,68],
    [71,68,70,67,69,66,68,65,67,64,66,63,65,62,64,61],
  ];
  const trials = [
    { params: [-65,0.045,7,3100,19217], reflection: [0.12,-0.08,0.06], velocity: [0.65,1,0.8,0.5,1.05,0.7] },
    { params: [-61,0.07,6,4200,31847], reflection: [0.24,-0.12,0.08], velocity: [1,0.55,0.7,0.9,0.6] },
    { params: [-67,0.055,9,3500,47213], reflection: [0.08,-0.16,0.11], velocity: [0.75,0.9,0.55,1,0.65,0.85,0.6] },
  ];
  for (const [trial, { params, reflection, velocity }] of trials.entries()) {
    const signals = sequences.map((notes, id) => render(notes,
      [...params.slice(0, 4), params[4] + id * 149], true, 8500, reflection, velocity));
    groups.push([`holdout-positive-${trial + 1}`, sequences, [[`trial${trial + 1}`]], false, signals]);
    const noise = filteredNoise(120000, 0.00025, params[4] + 11);
    const taps = filteredNoise(120000, 0.00012, params[4] + 29);
    for (let tap = 0; tap < 7; tap++) for (let j = 0; j < 300; j++) {
      taps[25000 + tap * 10000 + j] += 0.0015 * Math.exp(-j / 40) * Math.sin(j * (1.2 + 0.07 * trial));
    }
    const long = render([55 + trial * 7], [-59,0.06,8,42000,params[4] + 43], true, 60000, reflection);
    groups.push([`holdout-negative-${trial + 1}`, [[], [], [55 + trial * 7]], [[`trial${trial + 1}`]], false, [noise, taps, long]]);
  }
}

if (bleed) {
  // Same-bank synthetic piano accompaniment, aligned with target onsets.
  // It is not a recording through a speaker, microphone, or room.
  const target = [72,74,76,77,79,81,83,84,83,81,79,77,76,74,72,71];
  const accompaniment = [48,55,60,64,50,57,62,65,52,59,64,67,48,55,60,64];
  for (const db of [-70, -64, -58]) {
    const source = render(accompaniment, [db,0.055,9,3400,4242], true);
    const mixed = render(target, [-62,0.06,8,3500,8391], true);
    for (let i = 0; i < mixed.length; i++) mixed[i] += source[i] || 0;
    groups.push([`bleed-only-${db}db`, [[]], [[`bleed${db}`]], false, [source]]);
    groups.push([`bleed-mixed-${db}db`, [target], [[`bleed${db}`]], false, [mixed]]);
  }
}

if (expressive) {
  // Synthetic held-envelope harmonic tones and slides, not recorded instruments.
  // Endpoint-only labels are a fixture convention, not a rule for live slides.
  groups.length = 0;
  const passage = [60,62,64,65,67,69,71,72,71,69,67,65,64,62,60,59];
  const single = [69];
  function tone(notes, style, glide = 0, vibrato = 0, clicks = false) {
    const a = new Float32Array(120000);
    let phase = 0;
    for (let i=24000;i<a.length-4800;i++) {
      const elapsed=i-24000, index=Math.min(notes.length-1, Math.floor(elapsed/4500));
      const within=elapsed-index*4500, target=notes[index], prev=index ? notes[index-1] : target;
      const mix=glide ? Math.min(1, within/glide) : 1;
      let pitch=prev + (target-prev)*mix;
      if (style==='scoop' && index===0) pitch=target-3*(1-Math.min(1,elapsed/3000));
      pitch+=vibrato * Math.sin(2*Math.PI*5.5*elapsed/48000);
      phase+=2*Math.PI*440*2**((pitch-69)/12)/48000;
      const envelope=Math.min(1,elapsed/960) * Math.min(1,(a.length-4800-i)/1200);
      const harmonic = style==='wind' ? Math.sin(phase)+.30*Math.sin(2*phase)+.12*Math.sin(3*phase) : Math.sin(phase)+.48*Math.sin(2*phase)+.26*Math.sin(3*phase)+.12*Math.sin(4*phase);
      a[i]=0.008*envelope*harmonic;
    }
    if (clicks) for(let tap=0;tap<7;tap++) for(let j=0;j<300;j++) a[25000+tap*10000+j] += .0015*Math.exp(-j/40)*Math.sin(j*1.3);
    return a;
  }
  const variants=[
    ['wind-legato',passage,tone(passage,'wind')],
    ['string-slide',passage,tone(passage,'string',1440)],
    ['string-long-glide',[60,67],tone([60,67],'string',3600)],
    ['vibrato-sustained',single,tone(single,'wind',0,.3)],
    ['wide-vibrato-sustained',single,tone(single,'wind',0,.6)],
    ['scoop-sustained',single,tone(single,'scoop')],
    ['sustained-click',single,tone(single,'wind',0,0,true)],
  ];
  const alternations = [
    [60,62,60,62,60,62,60,62,60,62,60,62,60,62,60,62],
    [72,71,72,71,72,71,72,71,72,71,72,71,72,71,72,71],
    [60,64,67,64,60,64,67,64,60,64,67,64,60,64,67,64],
    [48,60,48,60,50,62,50,62,52,64,52,64,55,67,55,67],
  ];
  for(const [idx,seq] of alternations.entries()) {
    variants.push([`fresh-wind-${idx}`,seq,tone(seq,'wind',0,.15)]);
    variants.push([`fresh-string-${idx}`,seq,tone(seq,'string',1440,.15)]);
  }
  for (const [label,notes,signal] of variants) groups.push([`expressive-${label}`,[notes],[['synth']],false,[signal]]);
}
function latencySummary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const round = (value) => Math.round(value * 1000) / 1000;
  const middle = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    median: sorted.length ? round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2) : null,
    p95: sorted.length ? round(sorted[Math.ceil(0.95 * sorted.length) - 1]) : null,
    within93_75ms: sorted.filter((ms) => ms <= 93.75 + 1e-9).length,
  };
}

const overall = { total: 0, ok: 0, extra: 0, withDetail: 0 };
const gateOverall = { total: 0, ok: 0, extra: 0 };
const gateDiagnosisOverall = { acceptedRegular: 0, acceptedClear: 0, missingOrInvalid: 0, belowRegular: 0, belowClear: 0 };
function classifyGate(detail, clearAttack) {
  if (!Number.isFinite(detail) || detail > 0) return 'missingOrInvalid';
  if (detail < (clearAttack ? -62.6 : -51.6)) return clearAttack ? 'belowClear' : 'belowRegular';
  return clearAttack ? 'acceptedClear' : 'acceptedRegular';
}
if (expressive) console.log('Expressive fixtures: synthetic constant-envelope harmonic tones, 30 ms and 75 ms slides, vibrato and a 62.5 ms scoop; no instrument or device recordings. Slides use endpoint-only labels; matching and latency reference transition starts, not endpoint arrival; the 75 ms glide has only ~14 ms after arrival in the match window, and late intended notes can count as extras.');
if (bleed) console.log('Bleed fixture: same-bank synthetic piano notes aligned with target; not a speaker, microphone or room recording.');
if (counterfactualGate) console.log('Counterfactual applies absolute clear-attack floors -62.6, -64.6, -66.6 dB; -66.6 is below the Swift cap (-66). These are not production thresholds. nearClear counts independently matched events below -62.6, not guaranteed net new matches.');
if (gate) console.log('Gate approximation: iOS speaker, sensitivity 3, output 0.7, held peak below threshold; not a real-device measurement.');
console.log('Delivery latency: frame.emit minus expected onset in input-stream time; excludes device, capture, scheduling and inference wall-clock latency.');
console.log(`Bundle: ${bundle}\n${expressive ? 'Synthetic sustained harmonic tones (piano detection model)' : 'Synthetic piano samples'}; 160 BPM; sensitivity 3\nMatch window: -0.27 to +0.95 sixteenth notes (-25.3125 to +89.0625 ms), end exclusive\nRows: group parameters pattern matched withDetail extra [misses/extras]; withDetail counts matched onsets with a defined callback detail`);
for (const [name, sets, cases, isHold, signals] of groups) {
  const summary = { total: 0, ok: 0, extra: 0, withDetail: 0 };
  const gateSummary = { total: 0, ok: 0, extra: 0 };
  const gateDiagnosis = { acceptedRegular: 0, acceptedClear: 0, missingOrInvalid: 0, belowRegular: 0, belowClear: 0 };
  const latencies = [];
  const gatedLatencies = [];
  const missedProb = { atLeast90:0, from75ToBelow90:0, from50ToBelow75:0, positiveBelow50:0, zeroOrNoFrames:0 };
  const alt = Object.fromEntries([0, 2, 4].map((margin) => [margin, {ok:0, extra:0, nearClear:0}]));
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
    const peakProbs = diagnoseModel ? new Float32Array(notes.length) : null;
    for (let i = 0; i < signal.length; i += 480) {
      for (const frame of detector.push(signal.subarray(i, i + 480))) {
        const time = (frame.t - 0.5) / 0.09375;
        if (peakProbs) for (let k = 0; k < notes.length; k++) if (time >= k - 0.27 && time < k + 0.95) peakProbs[k] = Math.max(peakProbs[k], frame.probs[notes[k] - 21] ?? 0);
        api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
        api.stepPolyOnsetTracker(tracker, levels, thresholds, config,
          (midi, detail, clearAttack) => {
            onsets.push([time, midi, detail, frame.emit, clearAttack]);
            if (gate && Number.isFinite(detail) && detail <= 0 && detail >= (clearAttack ? -62.6 : -51.6)) {
              gatedOnsets.push([time, midi, frame.emit]);
            }
          }, () => {}, 0, frame);
      }
    }
    const rawOnsetsForAlt = onsets.slice();
    let good = 0;
    let withDetail = 0;
    const details = [];
    for (const [k, midi] of notes.entries()) {
      const index = onsets.findIndex(([time, found]) => midi === found && time >= k - 0.27 && time < k + 0.95);
      if (index < 0) { if (peakProbs) { const p=peakProbs[k]; missedProb[p>=0.9?'atLeast90':p>=0.75?'from75ToBelow90':p>=0.5?'from50ToBelow75':p>0?'positiveBelow50':'zeroOrNoFrames']++; } details.push(`-${k}/${midi}`); continue; }
      const [, , detail, emit, clearAttack] = onsets.splice(index, 1)[0];
      if (diagnoseGate) gateDiagnosis[classifyGate(detail, clearAttack)]++;
      if (Number.isFinite(emit)) latencies.push((emit - (0.5 + k * 0.09375)) * 1000);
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
      if (counterfactualGate) for (const margin of [0, 2, 4]) {
        const events = rawOnsetsForAlt.filter(([, , d, , clear]) => Number.isFinite(d) && d <= 0 && d >= (clear ? -62.6 - margin : -51.6));
        for (const [k, midi] of notes.entries()) {
          const ix = events.findIndex(([t, n]) => n === midi && t >= k - 0.27 && t < k + 0.95);
          if (ix >= 0) { const [, , d, , clear] = events.splice(ix, 1)[0]; alt[margin].ok++; if (clear && d < -62.6) alt[margin].nearClear++; }
        }
        alt[margin].extra += events.length;
      }
      let gatedGood = 0;
      for (const [k, midi] of notes.entries()) {
        const index = gatedOnsets.findIndex(([time, found]) => midi === found && time >= k - 0.27 && time < k + 0.95);
        if (index >= 0) {
          const [, , emit] = gatedOnsets.splice(index, 1)[0];
          if (Number.isFinite(emit)) gatedLatencies.push((emit - (0.5 + k * 0.09375)) * 1000);
          gatedGood++;
        }
      }
      gateSummary.total += notes.length;
      gateSummary.ok += gatedGood;
      gateSummary.extra += gatedOnsets.length;
    }
  }
  for (const key of Object.keys(overall)) overall[key] += summary[key];
  console.log(`${name} summary: ${JSON.stringify(summary)}`);
  if (diagnoseModel) console.log(`${name} raw misses: peak target-model probability within matching window, exclusive bins (not tracker diagnosis): ${JSON.stringify(missedProb)}`);
  console.log(`${name} delivery latency (ms, matched onsets): ${JSON.stringify(latencySummary(latencies))}`);
  if (gate) {
    for (const key of Object.keys(gateOverall)) gateOverall[key] += gateSummary[key];
    console.log(`${name} gate summary: ${JSON.stringify(gateSummary)}`);
    if (counterfactualGate) console.log(`${name} counterfactual clear floor only (diagnostic, independent matching): ${JSON.stringify(alt)}`);
    console.log(`${name} gate delivery latency (ms, matched onsets): ${JSON.stringify(latencySummary(gatedLatencies))}`);
    if (diagnoseGate) {
      for (const key of Object.keys(gateDiagnosisOverall)) gateDiagnosisOverall[key] += gateDiagnosis[key];
      console.log(`${name} gate diagnosis (raw matched events; independent matching): ${JSON.stringify(gateDiagnosis)}`);
    }
  }
}
console.log(`overall: ${JSON.stringify(overall)}`);
if (gate) console.log(`gate overall: ${JSON.stringify(gateOverall)}`);
if (diagnoseGate) console.log(`gate diagnosis overall (raw matched events; independent matching): ${JSON.stringify(gateDiagnosisOverall)}`);
