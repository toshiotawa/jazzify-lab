import { describe, expect, it } from 'vitest';
import { PitchAttackEnvelope } from '../pitchAttackEnvelope';
import { PitchOnsetTracker, type PitchFrame, type PitchInputEvent } from '../pitchOnsetTracker';
import { PestoPeriodicity } from '../pestoPeriodicity';

const quiet: PitchFrame = {
  prediction: 64.2, confidence: 0.08, volume: 0.01, rawLevelDb: -50,
  periodicity: { midi: 64.1, clarity: 0.97 },
};
const rest: PitchFrame = {
  prediction: 0, confidence: 0, volume: 0, rawLevelDb: -120,
  periodicity: { midi: 0, clarity: 0 },
};

describe('unshifted PESTO onsets', () => {
  it('matches Swift timing for quiet 160 BPM sixteenths with a repeated key and octave-biased model', () => {
    const tracker = new PitchOnsetTracker({ legatoReturnGuardMs: 100, repeatRetriggerGuardMs: 80 });
    const envelope = new PitchAttackEnvelope();
    const meter = new PestoPeriodicity();
    const notes = [64, 64, 66];
    const pcm = new Float32Array(19_200);
    for (const [index, midi] of notes.entries()) {
      const omega = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) / 48_000;
      for (let i = 0; i < 4500; i++) {
        const phase = omega * i;
        const wave = Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase);
        pcm[2400 + index * 4500 + i] = 0.004 * wave * Math.min(1, i / 200) * Math.exp(-Math.max(0, i - 3000) / 550);
      }
    }

    const events: PitchInputEvent[] = [];
    for (let t = 0; t < pcm.length; t += 240) {
      const chunk = pcm.subarray(t, t + 240);
      envelope.pushSamples(chunk);
      meter.push(chunk);
      const attackMidi = tracker.getAttackReferenceNote();
      const midi = notes[Math.floor((t - 2400) / 4500)] ?? 0;
      events.push(...tracker.processFrame({
        prediction: midi ? midi + 12 : 0, confidence: midi ? 0.08 : 0, volume: midi ? 0.01 : 0,
        attackMidi, attackDb: envelope.computeAttackDb(attackMidi),
        rawLevelDb: envelope.computeBroadbandDb(), periodicity: meter,
      }, t / 240));
    }

    expect(events).toEqual([
      { type: 'noteOn', note: 64, frameIndex: 14, onsetFrameIndex: 11 },
      { type: 'noteOff', note: 64, frameIndex: 35 },
      { type: 'noteOn', note: 64, frameIndex: 35, onsetFrameIndex: 31 },
      { type: 'noteOff', note: 64, frameIndex: 52 },
      { type: 'noteOn', note: 66, frameIndex: 52, onsetFrameIndex: 49 },
      { type: 'noteOff', note: 66, frameIndex: 68 },
    ]);
  });

  it('does not emit from the period alone or an invalid fourth observation', () => {
    for (const invalid of [
      { prediction: 0 }, { prediction: 127.5 }, { prediction: Number.NaN },
      { confidence: 0 }, { confidence: Number.NaN }, { volume: -1 }, { volume: Infinity },
    ]) {
      const tracker = new PitchOnsetTracker();
      expect(tracker.processFrame(rest, 0)).toEqual([]);
      for (let i = 1; i <= 3; i++) expect(tracker.processFrame(quiet, i)).toEqual([]);
      expect(tracker.processFrame({ ...quiet, ...invalid }, 4)).toEqual([]);
      for (let i = 5; i <= 20; i++) {
        expect(tracker.processFrame({ ...quiet, prediction: 61, confidence: 0.99 }, i)).toEqual([]);
      }
    }
  });

  it('ignores stationary weak hum until a real attack and never backdates into the hum', () => {
    const tracker = new PitchOnsetTracker();
    for (let i = 0; i < 200; i++) expect(tracker.processFrame(quiet, i)).toEqual([]);
    const louder = { ...quiet, rawLevelDb: -42 };
    for (let i = 200; i < 203; i++) expect(tracker.processFrame(louder, i)).toEqual([]);
    expect(tracker.processFrame(louder, 203)).toEqual([
      { type: 'noteOn', note: 64, frameIndex: 203, onsetFrameIndex: 200 },
    ]);
  });

  it('requires consecutive observations after gaps and reset', () => {
    const tracker = new PitchOnsetTracker();
    expect(tracker.processFrame(rest, 0)).toEqual([]);
    for (const i of [1, 2, 3, 7, 8, 9]) expect(tracker.processFrame(quiet, i)).toEqual([]);
    expect(tracker.processFrame(rest, 11)).toEqual([]);
    for (const i of [12, 13, 14]) expect(tracker.processFrame(quiet, i)).toEqual([]);
    expect(tracker.processFrame(quiet, 15)).toEqual([
      { type: 'noteOn', note: 64, frameIndex: 15, onsetFrameIndex: 12 },
    ]);
    tracker.reset();
    expect(tracker.processFrame(quiet, 16)).toEqual([]);
  });

  it('does not count beating, a decaying harmonic or sub-floor noise as another attack', () => {
    const tracker = new PitchOnsetTracker();
    const events = tracker.processFrame(rest, 0);
    for (let i = 0; i < 100; i++) {
      const midi = i >= 30 ? 76 : 64;
      const rawLevelDb = i >= 60 ? -70 : -37 + 6 * Math.cos(i * Math.PI / 5);
      events.push(...tracker.processFrame({
        ...quiet, prediction: midi, periodicity: { midi, clarity: 0.99 }, rawLevelDb,
      }, i + 1));
    }
    expect(events).toEqual([
      { type: 'noteOn', note: 64, frameIndex: 4, onsetFrameIndex: 1 },
      { type: 'noteOff', note: 64, frameIndex: 64 },
    ]);
  });

  it('keeps guided input and shifted modes on their existing confidence gates', () => {
    const guided = new PitchOnsetTracker();
    guided.setExpectedPitchCandidates(1 << 4, [64], 1 << 4);
    const shifted = new PitchOnsetTracker({ frameDurationMs: 10 });
    expect(guided.processFrame(rest, 0)).toEqual([]);
    expect(shifted.processFrame(rest, 0)).toEqual([]);
    for (let i = 1; i <= 12; i++) {
      expect(guided.processFrame(quiet, i)).toEqual([]);
      expect(shifted.processFrame(quiet, i)).toEqual([]);
    }
  });
});
