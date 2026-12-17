// Real-room negatives and a different recorded piano. No audio enters source control.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addRoom, phrase, rate } from './fixtures.mjs';
import { sha } from './score.mjs';

const sources = new URL('../../.build-derived/mono/sens/sources/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('recorded-sources.json', import.meta.url)));
const digests = Object.assign({}, ...manifest.map((entry) => entry.sha256));

export function decode(name, seconds) {
  const path = fileURLToPath(new URL(name, sources));
  assert.equal(sha(readFileSync(path)), digests[name], name);
  const raw = name.endsWith('.raw') ? ['-f', 's16le', '-ar', '16000', '-ac', '1'] : [];
  const data = execFileSync('ffmpeg', ['-v', 'error', ...raw, '-i', path, '-t', String(seconds),
    '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1'], { maxBuffer: rate * seconds * 4 + 4096 });
  assert.ok(data.length >= rate * 4 * Math.min(seconds, 2));
  return new Float32Array(data.buffer, data.byteOffset, data.length / 4);
}

function mix(pcm, clip, db, offset = 0) {
  const count = Math.min(pcm.length - offset, clip.length);
  let power = 0;
  for (let i = 0; i < count; i++) power += clip[i] ** 2;
  assert.ok(power > 0);
  const gain = 10 ** (db / 20) / Math.sqrt(power / count);
  for (let i = 0; i < count; i++) pcm[offset + i] += gain * clip[i];
}

// Different instrument and recordings from the development set. Leave the
// natural leading silence of each sample inside the 93.75 ms budget.
function pianoSampler() {
  const bank = new Map();
  return (pcm, start, midi, { db, down, tail }, velocity) => {
    const key = Math.round(midi / 3) * 3;
    const file = ['C', 'Ds', 'Fs', 'A'][key % 12 / 3] + (Math.floor(key / 12) - 1) + '.mp3';
    if (!bank.has(file)) bank.set(file, decode(file, 0.3));
    const sample = bank.get(file);
    const ratio = 2 ** ((midi - key) / 12);
    const strike = new Float32Array(down + 8 * tail);
    for (let i = 0; i < strike.length; i++) {
      const pos = i * ratio;
      const k = Math.floor(pos);
      const value = sample[k] + (pos - k) * (sample[k + 1] - sample[k]);
      strike[i] = velocity * value * Math.exp(-Math.max(0, i - down) / tail);
    }
    mix(pcm, strike, db + 20 * Math.log10(velocity), start);
  };
}

// Keep the final split disjoint by source recording, not just by time offset.
// The note samples are shared, the melodies and room/speech files are not.
const sets = {
  recorded: {
    prefix: 'felt', ids: [1, 6, 1, 1, 4], voices: [0, 1, 10, 100],
    lines: [
      [50, 55, 57, 57, 60, 62, 60, 59, 55, 52, 52, 55, 57, 60, 62, 57],
      [69, 72, 71, 69, 67, 67, 65, 64, 62, 60, 64, 67, 67, 69, 72, 76],
      [72, 76, 76, 74, 70, 69, 67, 65, 62, 65, 67, 70, 70, 69, 67, 65],
      [64, 60, 62, 65, 68, 68, 67, 65, 60, 60, 63, 67, 72, 69, 65, 64],
    ],
  },
  holdout: {
    prefix: 'grand', ids: [7, 8, 2, 4, 9], voices: [1000, 1001, 1002, 1003],
    lines: [
      [48, 51, 54, 54, 57, 55, 53, 51, 54, 56, 56, 60, 57, 54, 51, 48],
      [60, 63, 65, 66, 69, 69, 70, 72, 73, 72, 68, 67, 67, 63, 60, 57],
      [75, 78, 81, 81, 79, 76, 74, 72, 69, 72, 75, 78, 78, 75, 72, 69],
      [57, 60, 63, 67, 67, 72, 69, 66, 60, 63, 63, 67, 70, 66, 63, 60],
    ],
  },
  validation: {
    prefix: 'validation', ids: [10, 2, 6, 5], voices: [25, 125, 225, 325, 425, 525, 625, 725],
    lines: [
      [53, 57, 60, 62, 62, 61, 60, 59, 55, 57, 59, 59, 62, 65, 67, 65],
      [62, 62, 60, 64, 67, 69, 67, 64, 62, 60, 58, 55, 57, 57, 60, 62],
      [70, 68, 68, 65, 63, 65, 68, 70, 73, 75, 73, 72, 72, 68, 65, 63],
      [76, 77, 79, 81, 81, 77, 76, 72, 70, 72, 72, 75, 77, 76, 72, 69],
    ],
  },
  'held-out': {
    prefix: 'held-out', ids: [2, 1, 2, 1], voices: [63, 163, 263, 363, 463, 563, 663, 763],
    lines: [
      [55, 58, 60, 63, 65, 65, 63, 60, 58, 57, 55, 53, 53, 55, 58, 60],
      [64, 67, 67, 71, 74, 72, 71, 69, 67, 65, 65, 62, 60, 62, 65, 64],
      [72, 72, 69, 65, 62, 64, 65, 67, 69, 71, 72, 74, 74, 72, 69, 67],
      [79, 76, 74, 72, 72, 71, 69, 67, 71, 74, 76, 76, 79, 81, 79, 76],
    ],
  },
};

export function* recordedFixtures(suite) {
  const { ids, voices, lines, prefix } = sets[suite];
  const extended = suite === 'validation' || suite === 'held-out';
  const rooms = extended ? ['AirConditioner', 'Babble', 'ShuttingDoor', 'Neighbor']
    : ['AirConditioner', 'Babble', 'Typing', 'ShuttingDoor', 'Neighbor'];
  const clips = rooms.map((name, i) => decode(name + '_' + ids[i] + '.wav', 8));
  for (const [i, clip] of clips.entries()) {
    const pcm = new Float32Array(8 * rate);
    mix(pcm, clip, [-49, -43, -37, -38, -48][i]);
    yield { id: rooms[i] + '-' + ids[i], kind: 'control', pcm, expected: [], repeats: [] };
  }
  const speech = voices.map((v) => 'clnsp' + v + '.wav');
  if (!extended) speech.unshift(suite === 'holdout' ? 'goforward.raw' : 'LDC93S1.wav');
  for (const [i, file] of speech.entries()) {
    const profile = extended ? (i % 4) + 1 : i;
    const pcm = new Float32Array((profile === 0 ? 4 : 7) * rate);
    mix(pcm, decode(file, 6), [-32, -34, -43, -53, -62][profile], rate / 2 + 113);
    addRoom(pcm, [0.18, -0.16, 0.11, 0.08], [1127, 2381, 3677, 4943]);
    mix(pcm, clips[0], [-58, -49, -58, -63, -68][profile]);
    yield { id: 'speech-' + file.split('.')[0], kind: 'control', pcm, expected: [], repeats: [] };
  }
  const render = suite === 'recorded' ? undefined : pianoSampler();
  const final = suite === 'held-out';
  for (const [i, notes] of lines.entries()) {
    const db = [-28, -38, -47, -55][i];
    const fixture = phrase(prefix + '-' + i, notes,
      { db, lp: 0.21, down: 3410 + 101 * i, tail: 789, snr: Infinity, taps: [0.16, 0.08, -0.11] },
      (final ? 4177 : 931) + i * 169, render, final ? 223 - 67 * i : 41 + 59 * i);
    mix(fixture.pcm, clips[final ? i : i % 3], db - (extended ? 17 + i : 22));
    yield fixture;
  }
}
