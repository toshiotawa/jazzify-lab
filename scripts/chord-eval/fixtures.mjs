// All positions are 48 kHz samples. The detector receives PCM only.
import assert from 'node:assert/strict';
import { addNoise, addPiano, addRoom, rate } from '../mono-pitch-eval/fixtures.mjs';
import { decode, recordedFixtures } from '../mono-pitch-eval/recorded.mjs';
import { guitarBank } from './guitar.mjs';

// The two splits have separate voicings, registers, change sequences, rooms,
// timing offsets, velocity patterns and (for recorded guitar) instruments.
const piano = [
  [
    ['shell-Dm7', [50, 53, 60]], ['open-C', [48, 55, 64]], ['inversion-F', [57, 60, 65]],
    ['close-Cmaj7', [60, 64, 67, 71]], ['drop2-G7', [50, 55, 59, 65]],
    ['rootless-Dm9', [53, 57, 60, 64]], ['rootless-G13', [53, 57, 59, 64]],
    ['rootless-Cmaj9', [52, 55, 59, 62]], ['altered-G7', [47, 53, 56, 63]],
    ['low-Ebmaj7', [39, 43, 46, 50]], ['octave-Am7', [45, 52, 55, 60, 69]],
    ['open-Fmaj9', [41, 48, 57, 64, 67]], ['close-Dm9', [50, 53, 57, 60, 64]],
    ['sharp11-C', [48, 55, 59, 64, 66]], ['Fm11', [41, 48, 51, 56, 60, 70]],
    ['Bb13', [46, 53, 56, 62, 67, 72]],
  ],
  [
    ['shell-Bb7', [46, 56, 62]], ['open-Eb', [51, 58, 67]], ['inversion-Cm', [55, 60, 63]],
    ['close-Em7', [64, 67, 71, 74]], ['drop2-Fmaj7', [57, 64, 65, 72]],
    ['rootless-Am9', [55, 59, 60, 64]], ['rootless-D13', [54, 59, 60, 64]],
    ['rootless-Gmaj9', [54, 57, 59, 62]], ['altered-Db7', [47, 53, 57, 62]],
    ['low-Gm7', [31, 38, 41, 46]], ['octave-Fmaj7', [41, 53, 57, 60, 64]],
    ['open-Ebmaj9', [39, 46, 55, 62, 65]], ['close-Ab9', [56, 60, 63, 66, 70]],
    ['sharp11-D', [50, 57, 61, 66, 68]], ['Bm11', [47, 54, 57, 62, 64, 73]],
    ['E13', [40, 50, 56, 61, 66, 71]],
  ],
];
const guitar = [
  [
    ['shell-G7', [43, 53, 59]], ['Cmaj7', [48, 52, 55, 59, 64]],
    ['Em7', [40, 47, 52, 55, 62, 64]], ['Dm9', [50, 53, 60, 64]],
    ['G13', [43, 53, 59, 64]], ['Am7', [45, 52, 55, 60, 64]],
    ['Fmaj7', [41, 52, 57, 60]], ['A7sharp9', [45, 49, 55, 60]],
  ],
  [
    ['shell-F7', [41, 51, 57]], ['Gmaj7', [43, 50, 54, 59, 62]],
    ['Em9', [40, 47, 52, 55, 62, 66]], ['Bbmaj9', [46, 50, 57, 60]],
    ['A13', [45, 55, 61, 66]], ['Bm7', [47, 54, 57, 62, 66]],
    ['C6', [48, 52, 57, 60]], ['E7sharp9', [52, 56, 62, 67]],
  ],
];
const changes = [
  [[5, 6, 7, 8], [0, 4, 3, 2], [1, 1, 2, 2], [11, 15, 13, 14]],
  [[5, 6, 7, 4], [2, 0, 3, 1], [4, 4, 0, 0], [13, 12, 14, 11]],
];

function grandBank() {
  return Array.from({ length: 12 }, (_, i) => ({
    midi: 48 + i * 3, clip: decode(['C', 'Ds', 'Fs', 'A'][i % 4] + (3 + Math.floor(i / 4)) + '.mp3', 1.5),
  }));
}

function addSample(pcm, start, midi, { db, down, tail, lp }, velocity, bank) {
  const source = bank.reduce((a, b) => Math.abs(a.midi - midi) <= Math.abs(b.midi - midi) ? a : b);
  const ratio = 2 ** ((midi - source.midi) / 12);
  const length = Math.min(down + 8 * tail, pcm.length - start, Math.floor((source.clip.length - 1) / ratio));
  assert.ok(length >= down, midi + ' sample too short');
  const strike = new Float32Array(length);
  let energy = 0;
  let low = 0;
  for (let i = 0; i < length; i++) {
    const p = i * ratio;
    const k = Math.floor(p);
    low += lp * (source.clip[k] + (p - k) * (source.clip[k + 1] - source.clip[k]) - low);
    strike[i] = low * Math.exp(-Math.max(0, i - down) / tail);
    if (i < 4500) energy += strike[i] ** 2;
  }
  const gain = velocity * 10 ** (db / 20) / Math.sqrt(energy / 4500);
  for (let i = 0; i < length; i++) pcm[start + i] += gain * strike[i];
}

function render({ id, family, sequence, split, seed, bank, clip, step = 0, roll = 0, db, snr, lp, wet }) {
  const lead = 14_400 + seed % 477;
  const chords = sequence.map((notes, index) => {
    const start = lead + index * step;
    const keys = roll < 0 ? notes.toReversed() : notes;
    return { start, voices: keys.map((midi, j) => ({ midi, start: start + j * Math.abs(roll) })) };
  });
  const last = chords.at(-1).voices.at(-1).start;
  const pcm = new Float32Array(Math.ceil((last + (step ? 33600 : 52800)) / 480) * 480);
  for (const [index, chord] of chords.entries()) {
    const down = step ? Math.round(step * (0.70 + 0.05 * split)) : 22560;
    const tail = step ? Math.round(step * 0.13) : 2350;
    for (const [j, voice] of chord.voices.entries()) {
      const velocity = 0.8 + 0.28 * Math.sin(seed + j * 3.26 + index * 1.39);
      const play = bank ? addSample : addPiano;
      play(pcm, voice.start, voice.midi, { db, down, tail, lp }, velocity, bank);
    }
  }
  if (wet) {
    addRoom(pcm, split ? [-0.22, 0.19, 0.15, -0.11, 0.08, 0.04] : [0.24, -0.2, 0.14, 0.10, -0.07, 0.05],
      split ? [571, 2017, 3893, 6187, 9419, 15073] : [977, 1641, 2771, 4433, 8117, 12779]);
  }
  if (clip) {
    const offset = (seed * 97) % (clip.length - pcm.length);
    let energy = 0;
    for (let i = 0; i < pcm.length; i++) energy += clip[i + offset] ** 2;
    const gain = 10 ** ((db - snr) / 20) / Math.sqrt(energy / pcm.length);
    for (let i = 0; i < pcm.length; i++) pcm[i] += clip[i + offset] * gain;
  } else {
    addNoise(pcm, db - snr, seed, split ? 0.38 : 0.19);
  }
  return { id, family, pcm, chords };
}

function* negatives(split) {
  for (const family of ['silence', 'noise', 'clicks', 'fan']) {
    const pcm = new Float32Array(rate * 2);
    if (family !== 'silence') addNoise(pcm, family === 'noise' ? -36 : -52, 7427 + split * 37, split ? 0.18 : 0.35);
    if (family === 'fan') {
      for (let i = 0; i < pcm.length; i++) {
        const p = 2 * Math.PI * (split ? 60 : 50) * i / rate;
        pcm[i] += 0.006 * Math.sin(p) + 0.003 * Math.sin(2 * p);
      }
    }
    if (family === 'clicks') {
      for (let i = 9600; i < pcm.length - 288; i += 4907 + split * 1382) {
        for (let j = 0; j < 288; j++) pcm[i + j] += 0.04 * Math.sin(j * (split ? 0.62 : 1.71)) * Math.exp(-j / 45);
      }
    }
    yield { id: family, family, pcm, chords: [] };
  }
}

export function* fixtures(splitName, recorded) {
  const split = Number(splitName === 'held-out');
  let seed = split ? 15527 : 113;
  const variants = recorded ? [
    ['grand', piano[split].filter(([, notes]) => notes[0] >= 46), grandBank()],
    ['guitar', guitar[split], guitarBank(split ? 'electric' : 'acoustic')],
  ] : [['felt', piano[split], null]];
  const rooms = recorded ? [decode(split ? 'AirConditioner_2.wav' : 'AirConditioner_1.wav', 8),
    decode(split ? 'Babble_1.wav' : 'Babble_6.wav', 8)] : [];
  for (const [instrument, shapes, bank] of variants) {
    const strum = instrument === 'guitar' ? (split ? -411 : 337) : 0;
    const profiles = [
      ['dry', -23 - split, 48, 1, strum],
      ['room', -37 - split, 17 - split, 0.29, strum],
      ['quiet', -56 - split, 11 + split, 0.1, strum],
      ['roll', -34, 22, 0.44, split ? -1337 : 1041],
      ['arpeggio', -32, 23, 0.36, split ? 3793 : -3103],
    ];
    for (const [name, notes] of shapes) {
      for (const [style, db, snr, lp, roll] of profiles) {
        const family = instrument + '-' + style;
        yield render({ id: family + '-' + name, family, sequence: [notes], split, seed: seed += 157,
          bank, clip: style === 'dry' ? null : rooms[seed % 2], db, snr, lp, roll, wet: style !== 'dry' });
      }
    }
    const lines = instrument === 'felt' ? changes[split] : instrument === 'guitar' ? [[3, 4, 1, 0], [5, 5, 6, 7]] : [];
    for (const [i, line] of lines.entries()) {
      for (const step of [4500, 9000, split ? 12291 : 14327]) {
        const family = instrument + '-change';
        yield render({ id: family + '-' + i + '-' + step, family, sequence: line.map((index) => shapes[index][1]),
          split, seed: seed += 193, step, bank, clip: rooms[i % 2], db: -33, snr: 21, lp: 0.31, wet: true });
      }
    }
    const controls = split ? [42, 47, 53, 56, 61, 66, 70, 74] : [40, 45, 51, 55, 60, 64, 69, 72];
    for (const key of controls) {
      const family = 'single-' + instrument;
      yield render({ id: family + '-' + key, family, sequence: [[key]], split, seed: seed += 127,
        bank, db: -30, snr: 28, lp: 0.63, wet: true });
    }
  }
  if (recorded) {
    for (const { kind, id, pcm } of recordedFixtures(split ? 'held-out' : 'recorded')) {
      if (kind === 'control') yield { id, family: 'room-control', pcm, chords: [] };
    }
  } else {
    yield* negatives(split);
  }
}
