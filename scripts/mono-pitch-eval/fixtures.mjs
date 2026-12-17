import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// All times, including the match windows, are integer 48 kHz source positions.
export const rate = 48_000;
const step = rate * 60 / (160 * 4);
const lead = rate / 2;
const bank = readFileSync(new URL('../../ios/Jazzify/Resources/FuchsMoehrFeltPianoLite.sf2', import.meta.url));
const data = bank.indexOf('smpl') + 8;
const headers = bank.lastIndexOf('shdr') + 8;

const melodies = {
  scale:  [60, 62, 64, 64, 65, 67, 69, 71, 72, 71, 69, 69, 67, 65, 64, 62],
  bass:   [48, 48, 52, 55, 58, 57, 55, 53, 50, 53, 57, 60, 60, 57, 53, 50],
  chroma: [60, 61, 62, 63, 64, 64, 65, 66, 67, 68, 69, 70, 71, 72, 71, 71],
  treble: [72, 76, 79, 83, 83, 84, 81, 77, 74, 77, 81, 84, 86, 86, 83, 79],
  turns:  [64, 65, 64, 62, 62, 60, 62, 60, 59, 59, 60, 62, 60, 64, 67, 64],
  leaps:  [55, 62, 62, 71, 76, 72, 67, 60, 57, 64, 69, 72, 76, 76, 71, 64],
};
// Nominal dBFS per note, one-pole low pass coefficient, key-down and release
// times in samples, SNR, early reflection gains. No alignment to detector hops.
const profiles = {
  dry:    { db: -24, lp: 1,    down: 2880, tail: 600,  snr: Infinity, taps: [] },
  room:   { db: -34, lp: 0.3,  down: 3500, tail: 850,  snr: 23, taps: [0.19, -0.14, 0.10] },
  quiet:  { db: -46, lp: 0.08, down: 3200, tail: 850,  snr: 16, taps: [0.13, -0.09, 0.06] },
  legato: { db: -30, lp: 0.4,  down: 4250, tail: 1050, snr: 25, taps: [0.21, -0.15, 0.11] },
};
const transfer = { db: -40, lp: 0.15, down: 3750, tail: 900, snr: 19, taps: [-0.08, 0.16, 0.09] };

export function addPiano(pcm, start, midi, { db, lp, down, tail }, velocity = 1) {
  const key = Math.round(midi / 3) * 3;
  const header = headers + 46 * ((key - 21) / 3);
  assert.equal(bank.toString('ascii', header, header + 4), 'f' + key + 'L');
  assert.equal(bank.readUInt32LE(header + 36), rate);
  assert.equal(bank[header + 40], key);
  const offset = bank.readUInt32LE(header + 20);
  const ratio = 2 ** ((midi - key) / 12);
  const length = Math.min(pcm.length - start, down + 8 * tail);
  assert.ok(offset + Math.ceil(length * ratio) < bank.readUInt32LE(header + 24));
  const sample = new Float32Array(length);
  let filtered = 0;
  let energy = 0;
  for (let i = 0; i < length; i++) {
    const pos = i * ratio;
    const j = data + 2 * (offset + Math.floor(pos));
    const a = bank.readInt16LE(j);
    const b = bank.readInt16LE(j + 2);
    filtered += lp * (a + (pos % 1) * (b - a) - filtered);
    sample[i] = filtered * Math.exp(-Math.max(0, i - down) / tail);
    if (i < step) energy += sample[i] ** 2;
  }
  const gain = velocity * 10 ** (db / 20) / Math.sqrt(energy / step);
  for (let i = 0; i < length; i++) pcm[start + i] += gain * sample[i];
}

export function addRoom(pcm, taps, delays = [841, 1673, 2134]) {
  // Walk backwards so each tap uses the dry waveform.
  for (let i = pcm.length - 1; i >= 0; i--) {
    for (let j = 0; j < taps.length; j++) {
      if (i >= delays[j]) pcm[i] += taps[j] * pcm[i - delays[j]];
    }
  }
}

export function addNoise(pcm, db, seed, lowPass = 1) {
  const gain = 10 ** (db / 20) * Math.sqrt(3 * (2 - lowPass) / lowPass);
  let state = 0;
  for (let i = 0; i < pcm.length; i++) {
    seed = (seed * 16807) % 2147483647;
    state += lowPass * (seed / 1073741823.5 - 1 - state);
    pcm[i] += gain * state;
  }
}

export function phrase(id, notes, profile, seed, render = addPiano, offset = 0) {
  assert.equal(notes.length, 16);
  const repeats = notes.flatMap((midi, i) => midi === notes[i - 1] ? [i] : []);
  assert.ok(repeats.length === 2 && repeats[1] - repeats[0] > 1, id);
  const pcm = new Float32Array(2 * lead + 16 * step);
  const expected = notes.map((midi, i) => {
    const start = lead + offset + i * step;
    const velocity = profile === profiles.dry ? 1 : 0.94 + 0.22 * Math.sin(3.45 * i + seed);
    render(pcm, start, midi, profile, velocity);
    return { midi, start, end: start + step };
  });
  addRoom(pcm, profile.taps);
  addNoise(pcm, profile.db - profile.snr, seed);
  return { id, kind: 'phrase', pcm, expected, repeats };
}

function control(id, midi, render) {
  const pcm = new Float32Array(rate * 3);
  render(pcm);
  const expected = midi === null ? [] : [{ midi, start: lead, end: lead + step }];
  return { id, kind: 'control', pcm, expected, repeats: [] };
}

export function* monoFixtures() {
  let seed = 1747;
  for (const [name, notes] of Object.entries(melodies)) {
    for (const [condition, profile] of Object.entries(profiles)) {
      yield phrase(name + '-' + condition, notes, profile, seed += 137);
    }
  }
  // Different keys, reversed order, new velocity and room profile.
  for (const [i, [name, notes]] of Object.entries(melodies).entries()) {
    const shift = [3, 2, -3, -2, 5, -4][i];
    yield phrase(name + '-transfer', notes.map((midi) => midi + shift).reverse(), transfer, seed += 193);
  }
  yield control('silence', null, () => {});
  yield control('white-noise', null, (pcm) => addNoise(pcm, -38, 103));
  yield control('filtered-noise-clicks', null, (pcm) => {
    addNoise(pcm, -44, 731, 0.045);
    for (let i = lead; i < pcm.length - step; i += step) {
      for (let j = 0; j < 240; j++) pcm[i + j] += 0.07 * Math.exp(-j / 38) * Math.sin(j * 1.73);
    }
  });
  // Original recordings at their native pitch, without loop points or key repeats.
  for (const midi of [48, 60, 72, 84]) {
    yield control('decay-' + midi, midi, (pcm) => {
      addPiano(pcm, lead, midi, { db: -24, lp: 1, down: 2 * rate, tail: 1700 });
    });
  }
  yield control('harmonics', 57, (pcm) => {
    for (let i = lead; i < pcm.length; i++) {
      const t = (i - lead) / rate;
      const p = 2 * Math.PI * 220 * t;
      pcm[i] = 0.08 * (1 - Math.exp(-400 * t)) * (Math.sin(p) * Math.exp(-3 * t)
        + 0.9 * Math.sin(2 * p) * Math.exp(-1.5 * t) + 0.55 * Math.sin(3 * p) * Math.exp(-2 * t));
    }
  });
  yield control('pedal-reflections', 65, (pcm) => {
    addPiano(pcm, lead, 65, { db: -28, lp: 0.5, down: 36000, tail: 11000 });
    addRoom(pcm, [0.28, -0.21, 0.17, 0.11, -0.08], [971, 2187, 4207, 6361, 9199]);
    addNoise(pcm, -63, 9311);
  });
  yield control('sustain-beats', 69, (pcm) => {
    for (let i = lead; i < pcm.length; i++) {
      const t = (i - lead) / rate;
      pcm[i] = 0.05 * (Math.sin(2 * Math.PI * 440 * t) + 0.83 * Math.sin(2 * Math.PI * 444 * t));
    }
  });
}

export function* chordFixtures() {
  // Real simultaneous keys, including octave doublings. Score by exact MIDI.
  const chords = [[48, 55, 64], [53, 57, 60], [55, 59, 62, 65], [60, 64, 67, 71],
    [50, 57, 62, 65], [57, 60, 64, 69], [62, 66, 69], [65, 69, 72, 76]];
  for (const [i, notes] of chords.entries()) {
    const pcm = new Float32Array(rate * 2);
    const expected = notes.map((midi) => {
      addPiano(pcm, lead, midi, { ...profiles.room, down: 26400, tail: 2400 });
      return { midi, start: lead, end: lead + rate / 4 };
    });
    if (i % 2) addRoom(pcm, profiles.room.taps);
    addNoise(pcm, -64, 5527 + i);
    yield { id: 'chord-' + notes.join('-'), kind: 'chord', pcm, expected, repeats: [] };
  }
}

// Additional stress cases kept separate from the original 40 frozen inputs.
// In particular, a stationary hum can have excellent periodicity without a strike.
export function* supplementalFixtures() {
  for (const gain of [0.002, 0.006, 0.02]) {
    yield control('fan-' + gain, null, (pcm) => {
      // Same coloured noise and fan harmonics as enhancedPitchPleaseDetector.test.ts.
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let seed = 12345;
      for (let i = 0; i < pcm.length; i++) {
        seed = seed * 16807 % 2147483647;
        const w = seed / 1073741823.5 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        pcm[i] = gain * ((b0 + b1 + b2 + w * 0.1848) * 0.22
          + 0.25 * Math.sin(2 * Math.PI * 120 * i / rate) + 0.15 * Math.sin(2 * Math.PI * 240 * i / rate));
      }
    });
  }
  for (const hz of [50, 60, 100, 120]) {
    yield control('hum-' + hz, null, (pcm) => {
      addNoise(pcm, -62, 4400 + hz);
      for (let i = 0; i < pcm.length; i++) {
        const phase = 2 * Math.PI * hz * i / rate;
        pcm[i] += 0.004 * Math.sin(phase) + 0.0016 * Math.sin(2 * phase);
      }
    });
  }
  for (const midi of [42, 45, 51, 54, 57, 63, 66, 69, 75, 78, 81, 87]) {
    yield control('tail-' + midi, midi, (pcm) => {
      addPiano(pcm, lead, midi, { db: -31, lp: 0.6, down: rate * 1.5, tail: 2000 });
      addRoom(pcm, [0.2, -0.1, 0.1], [315, 1433, 3321]);
      addNoise(pcm, -63, 5161 + midi);
    });
  }
  const lines = [
    [50, 52, 52, 54, 55, 57, 59, 61, 62, 61, 57, 57, 54, 55, 54, 52],
    [57, 66, 64, 64, 61, 59, 57, 60, 61, 63, 66, 68, 68, 66, 62, 59],
    [67, 66, 67, 71, 71, 70, 72, 70, 72, 74, 76, 74, 74, 77, 74, 72],
    [76, 76, 73, 72, 69, 66, 65, 66, 69, 70, 74, 72, 69, 69, 70, 67],
  ];
  let seed = 65401;
  for (const [i, notes] of lines.entries()) {
    for (const db of [-25, -35, -45]) {
      yield phrase('line-' + i + '-' + -db, notes, {
        db, lp: 0.3, down: 3600, tail: 900, snr: 20, taps: [0.16, 0.10, -0.17],
      }, seed += 301);
    }
  }
}

// Sensitivity probes. Render them independently of level and use the same
// per-attack deadline as for a sixteenth, including the tail in FP scoring.
export function* noiseFixtures() {
  for (const hz of [50, 60]) {
    for (const db of [-44, -64]) {
      yield control('vent-' + hz + '-' + -db, null, (pcm) => {
        addNoise(pcm, db - 4, 4153 + hz, 0.023);
        for (let i = 0; i < pcm.length; i++) {
          const t = i / rate;
          const p = 2 * Math.PI * hz * t + 0.16 * Math.sin(4 * t);
          const gain = 10 ** (db / 20) * (1 + 0.24 * Math.sin(7 * t));
          pcm[i] += gain * (Math.sin(p) + 0.69 * Math.sin(2 * p) + 0.35 * Math.sin(3 * p));
        }
      });
    }
  }
  for (const midi of [46, 59, 68, 79]) {
    // No new key: recording opens in the middle of an already decaying note.
    yield control('open-tail-' + midi, null, (pcm) => {
      const wet = new Float32Array(pcm.length + lead);
      addPiano(wet, 0, midi, { db: -36, lp: 0.42, down: 8500, tail: 17_000 });
      addRoom(wet, [0.32, -0.28, 0.19, 0.16, -0.11], [1543, 3601, 5581, 8837, 11939]);
      pcm.set(wet.subarray(lead));
      addNoise(pcm, -72, 5077 + midi, 0.4);
    });
    yield control('hall-' + midi, midi, (pcm) => {
      addPiano(pcm, lead, midi, { db: -39, lp: 0.55, down: 13500, tail: 10900 });
      addRoom(pcm, [0.31, -0.21, 0.23, 0.16, -0.14, 0.1], [811, 2635, 5207, 8989, 12449, 19009]);
      addNoise(pcm, -69, 10111 + midi, 0.21);
    });
  }
  // The original -46 dBFS "quiet" cases are far above even level 5's
  // raw floor. Use isolated notes around the actual floor to catch a clamp.
  for (const midi of [51, 60, 67, 76]) {
    for (const db of [-62, -64, -66, -68]) {
      const pcm = new Float32Array(rate);
      const start = rate / 4 + 137;
      addPiano(pcm, start, midi, { db, lp: 0.23, down: 5600, tail: 1200 });
      addNoise(pcm, -84, 3277 + midi, 0.37);
      yield { id: 'faint-' + midi + '-' + -db, kind: 'probe', pcm, repeats: [],
        expected: [{ midi, start, end: start + step }] };
    }
  }
}

// Vary key release and sub-hop alignment independently of the note grid.
// Low SNR can lower the periodicity of a genuine second strike.
export function* stressFixtures() {
  const lines = [
    [51, 53, 55, 55, 57, 59, 60, 63, 65, 63, 62, 62, 60, 57, 55, 53],
    [60, 58, 60, 62, 62, 63, 65, 60, 67, 65, 63, 62, 60, 60, 65, 67],
    [64, 64, 68, 66, 60, 62, 63, 65, 62, 66, 68, 70, 70, 73, 74, 71],
    [72, 68, 67, 67, 65, 71, 74, 78, 74, 71, 69, 65, 65, 64, 67, 72],
    [75, 77, 75, 72, 70, 70, 68, 72, 73, 70, 70, 68, 65, 63, 65, 68],
    [55, 52, 55, 59, 55, 54, 54, 57, 55, 52, 50, 48, 48, 50, 52, 54],
  ];
  for (const [i, notes] of lines.entries()) {
    for (const snr of [11, 15, 19, 23]) {
      const profile = {
        db: -23 - (i * 13 + snr * 7) % 32, snr, lp: 0.05 + ((i * 11 + snr * 13) % 60) / 100,
        down: 2750 + (i * 17 + snr * 777) % 1087, tail: 850, taps: [0.13, -0.19, 0.15],
      };
      yield phrase('vary-' + i + '-' + snr, notes, profile, 11129 + snr * 137 + i * 313,
        undefined, (i * 17 + snr * 881) % 240);
    }
  }

  // A repeat after a rest can be softer than the previous key. Let each
  // release ring out and keep the same 93.75 ms notification deadline.
  const spaced = [
    [60, 67, 69, 57, 57, 64, 64, 68],
    [50, 50, 54, 56, 60, 61, 65, 65],
    [74, 72, 70, 70, 75, 72, 72, 67],
  ];
  const startsMs = [300, 510, 845, 1100, 1350, 1850, 2520, 3100];
  const levels = [-25, -32, -28, -35, -29, -32, -35, -26];
  for (const [i, notes] of spaced.entries()) {
    for (const floor of [-80, -59, -47]) {
      const pcm = new Float32Array(4 * rate);
      const expected = notes.map((midi, j) => {
        const start = startsMs[j] * rate / 1000 + 37 * i;
        addPiano(pcm, start, midi, { db: levels[j], lp: 0.34, down: 3900, tail: 660 });
        return { midi, start, end: start + step };
      });
      const repeats = notes.flatMap((midi, j) => midi === notes[j - 1] ? [j] : []);
      addRoom(pcm, [0.15, -0.12, 0.16]);
      addNoise(pcm, floor, 5623 + i);
      yield { id: 'spaced-' + i + '-' + -floor, kind: 'spaced', pcm, expected, repeats };
    }
  }

  // One sustained strike. Closely spaced partials can cause a deep dip and
  // recovery without a new key, especially in the lower register.
  for (const midi of [48, 52, 59, 66, 74, 81]) {
    for (const detune of [1.7, 3.4, 5.1, 6.8]) {
      const pcm = new Float32Array(rate * 2);
      const start = rate / 4 + 119;
      const frequency = 440 * 2 ** ((midi - 69) / 12);
      for (let i = start; i < pcm.length; i++) {
        const t = (i - start) / rate;
        const p = 2 * Math.PI * frequency * t;
        const q = 2 * Math.PI * (frequency + detune) * t;
        pcm[i] = 0.012 * (Math.sin(p) + 0.85 * Math.sin(q) + 0.2 * Math.sin(2 * p))
          * Math.exp(-1.9 * t) * Math.min(t * 250, 1);
      }
      yield { id: 'beat-' + midi + '-' + detune, kind: 'control', pcm, repeats: [],
        expected: [{ midi, start, end: start + step }] };
    }
  }
}
