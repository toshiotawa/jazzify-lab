#!/usr/bin/env node
// Run after run.mjs --before and --gate. Filter the same delivery timestamps
// through the pure Swift policy, with no AVAudioSession or WKWebView dependency.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { sha } from '../mono-pitch-eval/score.mjs';
import { fixtures } from './fixtures.mjs';
import { score, summarize } from './score.mjs';

const { values } = parseArgs({ options: {
  'held-out': { type: 'boolean' }, recorded: { type: 'boolean' }, gate: { type: 'boolean' },
} });
const root = fileURLToPath(new URL('../../', import.meta.url));
const split = values['held-out'] ? 'held-out' : 'dev';
const suite = split + (values.recorded ? '-recorded' : '-local');
const rootDir = join(root, '.build-derived/chord');
const dir = join(rootDir, 'speaker', suite);
mkdirSync(dir, { recursive: true });
const audio = join(root, 'ios/Jazzify/Audio');
const policy = readFileSync(join(audio, 'VoiceSpeakerBleedControl.swift'), 'utf8');
const boundary = policy.indexOf('final class VoiceSpeakerBleedCoordinator');
assert.ok(boundary > 0);
const swift = join(dir, 'VoicePolicy.swift');
writeFileSync(swift, policy.slice(0, boundary));
const binary = join(dir, 'gate');
execFileSync('swiftc', ['-O', '-module-cache-path', join(rootDir, 'ModuleCache'), swift,
  join(audio, 'PolyPitchPleaseSensitivity.swift'), join(root, 'scripts/chord-eval/main.swift'), '-o', binary]);

const inputs = [];
const chunks = new Map();
for (const { id, chords, pcm } of fixtures(split, values.recorded)) {
  inputs.push([id, chords, sha(pcm)]);
  const rms = [];
  for (let start = 0; start < pcm.length; start += 480) {
    let sum = 0;
    for (let i = start; i < start + 480; i++) sum += pcm[i] * pcm[i];
    rms.push(Math.sqrt(sum / 480));
  }
  chunks.set(id, rms);
}
const inputHash = sha(JSON.stringify(inputs));
assert.equal(inputHash, JSON.parse(readFileSync(new URL('./inputs.json', import.meta.url)))[suite]);

for (const sensitivity of [3, 5]) {
  const directory = join(rootDir, suite + '-' + sensitivity);
  const [before, after] = ['before', 'after'].map((version) => {
    const { signature, rows } = JSON.parse(readFileSync(join(directory, version + '.json')));
    assert.equal(signature.inputHash, inputHash);
    assert.equal(signature.level, sensitivity);
    assert.deepEqual(rows.map((r) => r.id), [...chunks.keys()]);
    const input = rows.map(({ id, events }) => ({ rms: chunks.get(id), events, sensitivity }));
    const selected = JSON.parse(execFileSync(binary, [], { input: JSON.stringify(input) }));
    assert.equal(selected.length, rows.length);
    const filtered = rows.map(({ id, events, chords }, i) => {
      const delivered = selected[i].map((k) => events[k]);
      return { id, ...score(chords, delivered) };
    });
    const chords = summarize(filtered.filter((r) => !r.control));
    const controls = summarize(filtered.filter((r) => r.control));
    const result = { signature, chords, controls, filtered };
    writeFileSync(join(directory, 'speaker-' + version + '.json'), JSON.stringify(result) + '\n');
    process.stdout.write(suite + ' UI' + sensitivity + ' ' + version + ' speaker ' + JSON.stringify(chords)
      + ' controls ' + JSON.stringify(controls) + '\n');
    return result;
  });
  assert.deepEqual(after.signature, before.signature);
  if (!values.gate) continue;
  for (const key of ['hits', 'fast', 'exact', 'complete']) {
    assert.ok(after.chords[key] >= before.chords[key], 'Speaker regression ' + key);
  }
  assert.ok(after.chords.extra <= before.chords.extra, 'Speaker extras');
  for (const [i, row] of after.filtered.entries()) {
    if (!row.control) continue;
    const original = before.filtered[i];
    assert.ok(row.extras.length <= original.extras.length && row.falseChords <= original.falseChords,
      'New speaker control errors ' + row.id);
    assert.ok(summarize([row]).hits >= summarize([original]).hits, 'Speaker single ' + row.id);
  }
}
