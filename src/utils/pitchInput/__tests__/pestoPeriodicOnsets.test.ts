import { describe, expect, it } from 'vitest';
import { PitchAttackEnvelope } from '../pitchAttackEnvelope';
import {
  PitchOnsetTracker, scaleOnsetConfigForSensitivity, type PitchFrame, type PitchInputEvent,
} from '../pitchOnsetTracker';
import { PestoPeriodicity } from '../pestoPeriodicity';

const quiet: PitchFrame = {
  prediction: 64.2, confidence: 0.08, volume: 0.01, rawLevelDb: -50,
  periodicity: { midi: 64.1, clarity: 0.97, upperHarmonicsDominate: false },
};
const rest: PitchFrame = {
  prediction: 0, confidence: 0, volume: 0, rawLevelDb: -120,
  periodicity: { midi: 0, clarity: 0, upperHarmonicsDominate: false },
};

describe('unshifted PESTO onsets', () => {
  it('keeps a short peak until the period settles in a changing background', () => {
    for (const upper of [false, true]) {
      const meter = new PestoPeriodicity();
      meter.push(Float32Array.from({ length: 4800 }, (_, i) => {
        const phase = 2 * Math.PI * 220 * i / 48_000;
        return 0.004 * (upper
          ? 0.35 * Math.sin(phase) + Math.sin(3 * phase) + 0.8 * Math.sin(4 * phase)
          : Math.sin(phase) + 0.5 * Math.sin(2 * phase));
      }));
      expect(meter.midi).toBeCloseTo(57, 1);
      expect(meter.upperHarmonicsDominate).toBe(upper);
      for (const peak of [-46, -49]) {
        const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(9, undefined, 'mono10'));
        const events: PitchInputEvent[] = [];
        for (let i = 0; i < 16; i++) {
          events.push(...tracker.processFrame({ ...rest, rawLevelDb: i % 2 ? -61 : -59 }, i));
        }
        for (const [i, rawLevelDb] of [-55, peak, -50].entries()) {
          events.push(...tracker.processFrame({ ...rest, rawLevelDb }, 16 + i));
        }
        for (let i = 19; i < 34; i++) {
          events.push(...tracker.processFrame({ ...quiet, prediction: 57, periodicity: meter }, i));
        }
        expect(events).toEqual(!upper && peak === -46
          ? [{ type: 'noteOn', note: 57, frameIndex: 23, onsetFrameIndex: 20 }] : []);
      }
      meter.reset();
      expect(meter.upperHarmonicsDominate).toBe(false);
    }
  });

  it('detects progressively softer keys without substituting a lower sensitivity', () => {
    for (const level of [5, 7, 8, 9, 10]) {
      for (const [rawLevelDb, minimum] of [[-67, 7], [-69, 8], [-71, 9], [-73, 10], [-75, 11]]) {
        const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(level, undefined, 'mono10'));
        const events = tracker.processFrame(rest, 0);
        for (let i = 1; i <= 4; i++) events.push(...tracker.processFrame({ ...quiet, rawLevelDb }, i));
        expect(events).toEqual(level >= minimum
          ? [{ type: 'noteOn', note: 64, frameIndex: 4, onsetFrameIndex: 1 }] : []);
      }
    }
  });

  it('rejects short confident clicks but retains sustained model-only input', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(10, undefined, 'mono10'));
    const burst = { ...rest, prediction: 40, confidence: 0.97, volume: 0.02, rawLevelDb: -52 };
    expect(tracker.processFrame(rest, 0)).toEqual([]);
    for (let i = 1; i <= 3; i++) expect(tracker.processFrame(burst, i)).toEqual([]);
    expect(tracker.processFrame(rest, 4)).toEqual([]);
    for (let i = 5; i < 12; i++) expect(tracker.processFrame(burst, i)).toEqual([]);
    expect(tracker.processFrame(burst, 12)).toEqual([
      { type: 'noteOn', note: 40, frameIndex: 12, onsetFrameIndex: 9 },
    ]);
    tracker.reset();
    expect(tracker.processFrame(rest, 0)).toEqual([]);
    for (let i = 1; i <= 20; i++) expect(tracker.processFrame({ ...rest, rawLevelDb: -52 }, i)).toEqual([]);
    // No recent attack. Require a full 60 ms before restoring a model-only pitch.
    for (let i = 21; i < 32; i++) expect(tracker.processFrame(burst, i)).toEqual([]);
    expect(tracker.processFrame(burst, 32)).toEqual([
      { type: 'noteOn', note: 40, frameIndex: 32, onsetFrameIndex: 29 },
    ]);
  });

  it('never borrows pitch stability from a slowly recovering tail or across a gap', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(10, undefined, 'mono10'));
    for (let i = 0; i < 24; i++) {
      expect(tracker.processFrame({ ...quiet, rawLevelDb: -77 + Math.min(i, 8) * 1.5 }, i)).toEqual([]);
    }
    for (const i of [24, 25, 26]) expect(tracker.processFrame(quiet, i)).toEqual([]);
    for (let i = 30; i < 50; i++) expect(tracker.processFrame(quiet, i)).toEqual([]);
  });

  it('rejects a glide rounded to one semitone', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(10, undefined, 'mono10'));
    expect(tracker.processFrame(rest, 23)).toEqual([]);
    for (let i = 24; i < 32; i++) {
      const periodicity = { midi: 63.6 + (i - 24) * 0.11, clarity: 0.91, upperHarmonicsDominate: false };
      expect(tracker.processFrame({ ...quiet, periodicity }, i)).toEqual([]);
    }
  });

  it('requires dip and recovery before accepting a noisy repeated period', () => {
    const config = scaleOnsetConfigForSensitivity(8, undefined, 'mono10');
    const noisy = { ...quiet, periodicity: { midi: 64.1, clarity: 0.77, upperHarmonicsDominate: false } };
    for (const dip of [false, true]) {
      const tracker = new PitchOnsetTracker(config);
      tracker.processFrame(rest, 0);
      for (let i = 1; i <= 14; i++) tracker.processFrame(quiet, i);
      expect(tracker.getCurrentNote()).toEqual(64);
      const events = tracker.processFrame({ ...noisy, rawLevelDb: dip ? -60 : -50 }, 15);
      for (let i = 16; i <= 24; i++) events.push(...tracker.processFrame(noisy, i));
      expect(events.filter((e) => e.type === 'noteOn')).toEqual(dip
        ? [{ type: 'noteOn', note: 64, frameIndex: 23, onsetFrameIndex: 16 }] : []);
    }
  });

  it('does not compare a softer re-attack after a rest to the previous peak', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(8, undefined, 'mono10'));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i <= 90; i++) {
      const key = { ...quiet, rawLevelDb: i < 80 ? -35 : -49 };
      events.push(...tracker.processFrame((i >= 1 && i <= 18) || i >= 80 ? key : { ...rest, rawLevelDb: -60 }, i));
    }
    expect(events).toEqual([
      { type: 'noteOn', note: 64, frameIndex: 4, onsetFrameIndex: 1 },
      { type: 'noteOff', note: 64, frameIndex: 22 },
      { type: 'noteOn', note: 64, frameIndex: 83, onsetFrameIndex: 80 },
    ]);
  });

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
        ...quiet, prediction: midi, periodicity: { midi, clarity: 0.99, upperHarmonicsDominate: false }, rawLevelDb,
      }, i + 1));
    }
    expect(events).toEqual([
      { type: 'noteOn', note: 64, frameIndex: 4, onsetFrameIndex: 1 },
      { type: 'noteOff', note: 64, frameIndex: 64 },
    ]);
  });

  it('rejects slow recovery from a deep beat between two ringing strings', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(10, undefined, 'mono10'));
    const meter = new PestoPeriodicity();
    const envelope = new PitchAttackEnvelope();
    const frequency = 440 * 2 ** ((48 - 69) / 12);
    const pcm = Float32Array.from({ length: 48_000 }, (_, i) => {
      const t = Math.max(0, i - 12_119) / 48_000;
      const p = 2 * Math.PI * frequency * t;
      const q = 2 * Math.PI * (frequency + 6.8) * t;
      return 0.012 * (Math.sin(p) + 0.85 * Math.sin(q) + 0.2 * Math.sin(2 * p))
        * Math.exp(-1.9 * t) * Math.min(t * 250, 1);
    });
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < pcm.length; i += 240) {
      const chunk = pcm.subarray(i, i + 240);
      meter.push(chunk);
      envelope.pushSamples(chunk);
      events.push(...tracker.processFrame({
        ...quiet, prediction: 48, periodicity: meter, rawLevelDb: envelope.computeBroadbandDb(),
      }, i / 240));
    }
    expect(events.filter((e) => e.type === 'noteOn').map((e) => e.note)).toEqual([48]);
  });

  it('uses additive periodic expected assist for guided 5ms input while keeping shifted modes on confidence gates', () => {
    const guided = new PitchOnsetTracker();
    guided.setExpectedPitchCandidates(1 << 4, [64], 1 << 4);
    const shifted = new PitchOnsetTracker({ frameDurationMs: 10 });
    expect(guided.processFrame(rest, 0)).toEqual([]);
    expect(shifted.processFrame(rest, 0)).toEqual([]);
    const guidedNotes: number[] = [];
    for (let i = 1; i <= 12; i++) {
      for (const event of guided.processFrame(quiet, i)) {
        if (event.type === 'noteOn') guidedNotes.push(event.note);
      }
      expect(shifted.processFrame(quiet, i)).toEqual([]);
    }
    expect(guidedNotes).toEqual([64]);
  });
});
