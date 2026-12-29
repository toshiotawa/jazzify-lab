#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addPiano, rate } from './fixtures.mjs';
import { score } from './score.mjs';
import { selectSensitivity } from './sensitivity.mjs';
import { createReplay } from './worker.mjs';

// Guided mono replay of detuned singing and the neighbouring semitone.
// Accept cases should become the expected note. Reject cases must not.
const setting = selectSensitivity({ 'ui-level': '3' });
const dir = fileURLToPath(new URL('../../.build-derived/mono/voice-tolerance/', import.meta.url));
mkdirSync(dir, { recursive: true });
const replay = await createReplay(dir, null);
process.stdout.write(`${replay.runtime} model=${replay.modelSha256} ${setting.inputScale}=${setting.input}\n`);

const midiHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function blank(seconds) {
  return new Float32Array(Math.ceil((rate * seconds) / 240) * 240);
}

function resonator(freq, bw) {
  const r = Math.exp(-Math.PI * bw / rate);
  const c = 2 * r * Math.cos(2 * Math.PI * freq / rate);
  return { r, c, y1: 0, y2: 0 };
}

function stepRes(filter, x) {
  const y = x + filter.c * filter.y1 - filter.r * filter.r * filter.y2;
  filter.y2 = filter.y1;
  filter.y1 = y;
  return y;
}

// Formant pulse plus a strong fundamental so PESTO tracks the intended cents.
function addVoice(pcm, start, end, midiAt) {
  const f1 = resonator(730, 80);
  const f2 = resonator(1090, 90);
  const f3 = resonator(2440, 120);
  let phase = 0;
  for (let i = start; i < end && i < pcm.length; i += 1) {
    const t = (i - start) / rate;
    phase += midiHz(midiAt(t)) / rate;
    const pulse = phase >= 1 ? 1 : 0;
    if (phase >= 1) phase -= 1;
    const source = pulse - 0.08;
    const sample = 0.7 * stepRes(f1, source) + 0.35 * stepRes(f2, source)
      + 0.15 * stepRes(f3, source) + 8 * Math.sin(2 * Math.PI * phase);
    pcm[i] += 0.012 * Math.min(1, t / 0.05) * Math.min(1, (end - i) / (0.04 * rate)) * sample;
  }
}

function guided(id, pcm, notes, kind) {
  return {
    id,
    pcm,
    kind,
    expected: notes,
    repeats: [],
    guidance: { notes, repeats: [] },
  };
}

function noteWindow(midi, start, end) {
  return { midi, start, end };
}

const lead = rate / 2;
const hold = Math.round(rate * 0.7);
const cases = [];

function voiceCase(id, midi, cents, vibratoCents = 0, scoop = false) {
  const pcm = blank(1.6);
  const start = lead;
  const end = lead + hold;
  addVoice(pcm, start, end, (t) => {
    const scoopCents = scoop ? -90 * Math.max(0, 1 - t / 0.18) : 0;
    const vibrato = vibratoCents === 0 ? 0 : vibratoCents * Math.sin(2 * Math.PI * 5.5 * t);
    return midi + (cents + scoopCents + vibrato) / 100;
  });
  cases.push(guided(id, pcm, [noteWindow(midi, start, end)], 'accept'));
}

for (const [name, midi] of [['C4', 60], ['G4', 67], ['Bb4', 70]]) {
  voiceCase(`voice-${name}-0`, midi, 0);
  voiceCase(`voice-${name}-m70`, midi, -70);
  voiceCase(`voice-${name}-m60`, midi, -60);
  voiceCase(`voice-${name}-p60`, midi, 60);
  voiceCase(`voice-${name}-vib50`, midi, 0, 50);
  voiceCase(`voice-${name}-vib100`, midi, 0, 100);
  voiceCase(`voice-${name}-scoop`, midi, 0, 0, true);
}

function pianoCase(id, playedMidi, expectedMidi, kind) {
  const pcm = blank(1.6);
  const start = lead;
  const end = lead + hold;
  addPiano(pcm, start, playedMidi, { db: -26, lp: 0.5, down: Math.round(0.55 * rate), tail: 900 });
  cases.push(guided(id, pcm, [noteWindow(expectedMidi, start, end)], kind));
}

pianoCase('piano-Cs4-expect-C4', 61, 60, 'reject');
pianoCase('piano-B3-expect-C4', 59, 60, 'reject');
pianoCase('piano-C4-p20-expect-C4', 60.2, 60, 'accept');
pianoCase('piano-C4-m20-expect-C4', 59.8, 60, 'accept');
pianoCase('piano-Cs4-m20-expect-C4', 60.8, 60, 'reject');
pianoCase('piano-B3-p20-expect-C4', 59.2, 60, 'reject');
pianoCase('piano-Gs4-expect-G4', 68, 67, 'reject');
pianoCase('piano-Fs4-expect-G4', 66, 67, 'reject');

{
  const pcm = blank(2.2);
  const firstStart = lead;
  const split = lead + hold;
  const end = split + hold;
  addVoice(pcm, firstStart, end, () => 66.35);
  cases.push(guided(
    'voice-hold-G4-then-Gs4',
    pcm,
    [noteWindow(67, firstStart, split), noteWindow(68, split, end)],
    'semitone-step',
  ));
}

function predictionRange(modelFrames) {
  const preds = [];
  for (let i = 0; i < modelFrames.length; i += 3) {
    if (modelFrames[i] > 0 && modelFrames[i + 1] >= 0.3) preds.push(modelFrames[i]);
  }
  preds.sort((a, b) => a - b);
  if (preds.length === 0) return '-';
  return `${preds[0].toFixed(2)}/${preds[Math.floor(preds.length / 2)].toFixed(2)}/${preds[preds.length - 1].toFixed(2)}`;
}

const rows = [];
for (const input of cases) {
  assert.ok(input.pcm.every((x) => Math.abs(x) <= 1), input.id);
  const { events, modelFrames } = await replay.run(input.pcm, setting.input, setting.inputScale, input.guidance);
  const result = score(input, events);
  const ons = events.filter((event) => event.type === 'noteOn');
  rows.push({ input, result, ons });
  const notes = ons.map((event) => event.note).join(',') || '-';
  process.stdout.write(
    `${input.id.padEnd(28)} kind=${input.kind.padEnd(13)} correct=${result.correct}/${result.total} extra=${result.extra} notes=${notes} pred=${predictionRange(modelFrames)}\n`,
  );
}

const accept = rows.filter((row) => row.input.kind === 'accept');
const reject = rows.filter((row) => row.input.kind === 'reject');
const step = rows.filter((row) => row.input.kind === 'semitone-step');
const acceptHits = accept.reduce((sum, row) => sum + row.result.correct, 0);
const acceptTotal = accept.reduce((sum, row) => sum + row.result.total, 0);
const rejectHits = reject.reduce((sum, row) => sum + row.result.correct, 0);
const extras = rows.reduce((sum, row) => sum + row.result.extra, 0);
const stepPremature = step.reduce((sum, row) => {
  const second = row.input.expected[1];
  return sum + row.ons.filter((event) => event.note % 12 === second.midi % 12 && event.sample < second.start).length;
}, 0);
process.stdout.write(`Accept  correct=${acceptHits}/${acceptTotal}\n`);
process.stdout.write(`Reject  falseAccept=${rejectHits}/${reject.length}\n`);
process.stdout.write(`Extra   ${extras}\n`);
process.stdout.write(`Step    premature=${stepPremature}\n`);
