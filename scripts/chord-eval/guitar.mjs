// Optional CC BY 3.0 samples from nbrosowsky/tonejs-instruments.
// Run this file explicitly to download. Never fetch when scoring.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rate } from '../mono-pitch-eval/fixtures.mjs';
import { sha } from '../mono-pitch-eval/score.mjs';

const dir = new URL('../../.build-derived/chord/guitar/', import.meta.url);
const repository = 'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5';
const banks = JSON.parse(readFileSync(new URL('./guitar-sources.json', import.meta.url)));
const file = (instrument, key) => new URL(instrument + '-' + key + '.mp3', dir);
const keys = { E2: 40, A2: 45, C3: 48, Ds3: 51, Fs3: 54, A3: 57, C4: 60, Ds4: 63, Fs4: 66, A4: 69, C5: 72 };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(dir, { recursive: true });
  for (const [instrument, bank] of Object.entries(banks)) {
    for (const [key, hash] of Object.entries(bank)) {
      const dest = file(instrument, key);
      if (!existsSync(dest)) {
        const response = await fetch(repository + '/samples/guitar-' + instrument + '/' + key + '.mp3');
        assert.ok(response.ok, key + ' HTTP ' + response.status);
        const bytes = new Uint8Array(await response.arrayBuffer());
        assert.equal(sha(bytes), hash);
        writeFileSync(dest, bytes, { flag: 'wx' });
      }
      assert.equal(sha(readFileSync(dest)), hash);
    }
  }
}

export function guitarBank(instrument) {
  return Object.entries(banks[instrument]).map(([key, hash]) => {
    const source = file(instrument, key);
    assert.equal(sha(readFileSync(source)), hash);
    const bytes = execFileSync('ffmpeg', ['-v', 'error', '-i', fileURLToPath(source),
      '-t', '1.5', '-ar', String(rate), '-ac', '1', '-f', 'f32le', 'pipe:1']);
    const clip = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    // Remove only silent MP3 priming (27-53 ms). Leave 3 ms before the first audible sample.
    const peak = clip.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
    const start = clip.findIndex((x) => Math.abs(x) >= peak * 0.02);
    assert.ok(start >= 0 && start < rate / 10 && peak > 0);
    return { midi: keys[key], clip: clip.subarray(Math.max(0, start - 144)) };
  });
}
