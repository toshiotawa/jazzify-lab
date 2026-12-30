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
          ? [{ type: 'noteOn', note: 57, frameIndex: 23, onsetFrameIndex: 19 }] : []);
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
      { type: 'noteOn', note: 40, frameIndex: 12, onsetFrameIndex: 5 },
    ]);
    tracker.reset();
    expect(tracker.processFrame(rest, 0)).toEqual([]);
    for (let i = 1; i <= 20; i++) expect(tracker.processFrame({ ...rest, rawLevelDb: -52 }, i)).toEqual([]);
    // No recent attack. Require a full 60 ms before restoring a model-only pitch.
    for (let i = 21; i < 32; i++) expect(tracker.processFrame(burst, i)).toEqual([]);
    expect(tracker.processFrame(burst, 32)).toEqual([
      { type: 'noteOn', note: 40, frameIndex: 32, onsetFrameIndex: 21 },
    ]);
  });

  it('does not retrigger a decaying tail bounce as a slow attack', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 8; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -60 }, i));
    }
    for (let i = 8; i < 28; i++) {
      events.push(...tracker.processFrame({
        prediction: 84, confidence: 0.8, volume: 0.05, rawLevelDb: -26,
        periodicity: { midi: 84, clarity: 0.96, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 28; i < 48; i++) {
      events.push(...tracker.processFrame({
        prediction: 84, confidence: 0.04, volume: 0.001, rawLevelDb: -58,
        periodicity: { midi: 84, clarity: 0.9, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 48; i < 72; i++) {
      const bounce = i < 56 ? -58 + (i - 48) * 0.6 : -53;
      events.push(...tracker.processFrame({
        prediction: 84, confidence: 0.05, volume: 0.002, rawLevelDb: bounce,
        periodicity: { midi: 84, clarity: 0.95, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn')).toHaveLength(1);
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

  it('confirms a slow noisy attack from pitch agreement before confidence peaks', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 16; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: i % 2 ? -61 : -59 }, i));
    }
    for (let i = 16; i < 40; i++) {
      const rise = Math.min(1, (i - 16) / 24);
      const rawLevelDb = -58 + rise * 28;
      const confidence = 0.12 + rise * 0.5;
      events.push(...tracker.processFrame({
        prediction: 60.1,
        confidence,
        volume: 0.01,
        rawLevelDb,
        periodicity: { midi: 60.05, clarity: 0.92, upperHarmonicsDominate: false },
      }, i));
    }
    const noteOn = events.find((event) => event.type === 'noteOn');
    expect(noteOn).toEqual(expect.objectContaining({ type: 'noteOn', note: 60 }));
    if (noteOn?.type !== 'noteOn') throw new Error('missing noteOn');
    expect(noteOn.frameIndex - 16).toBeLessThanOrEqual(12);
    expect(noteOn.frameIndex - noteOn.onsetFrameIndex).toBeLessThanOrEqual(20);
    expect(noteOn.onsetFrameIndex).toBeGreaterThanOrEqual(16);
  });

  it('keeps a slow attack with vibrato from waiting for a 10-cent plateau', () => {
    const tracker = new PitchOnsetTracker({
      ...scaleOnsetConfigForSensitivity(3),
      instrumentFamily: 'sustained',
    });
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 36; i++) {
      const vibrato = Math.sin(i * 0.55) * 0.22;
      const rawLevelDb = i < 28 ? -56 + (i - 12) * 1.4 : -34;
      events.push(...tracker.processFrame({
        prediction: 67 + vibrato,
        confidence: i < 20 ? 0.18 + (i - 12) * 0.04 : 0.7,
        volume: 0.01,
        rawLevelDb,
        periodicity: { midi: 67 + vibrato, clarity: 0.88, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([67]);
  });

  it('rejects stationary hum and a spoken glide that never settles', () => {
    const hum = new PitchOnsetTracker();
    for (let i = 0; i < 80; i++) {
      expect(hum.processFrame({
        ...quiet, prediction: 64, confidence: 0.2, rawLevelDb: -50,
      }, i)).toEqual([]);
    }
    const speech = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const speechEvents: PitchInputEvent[] = [];
    for (let i = 0; i < 10; i++) speechEvents.push(...speech.processFrame({ ...rest, rawLevelDb: -60 }, i));
    for (let i = 10; i < 40; i++) {
      const midi = 55 + (i - 10) * 0.18;
      speechEvents.push(...speech.processFrame({
        prediction: midi,
        confidence: 0.55,
        volume: 0.01,
        rawLevelDb: -36,
        periodicity: { midi, clarity: 0.9, upperHarmonicsDominate: false },
      }, i));
    }
    expect(speechEvents.filter((event) => event.type === 'noteOn')).toEqual([]);
  });

  it('does not start a speech-like swell whose level rises only a few dB', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: i % 2 ? -55 : -53 }, i));
    }
    for (let i = 12; i < 40; i++) {
      events.push(...tracker.processFrame({
        prediction: 57.04,
        confidence: 0.22 + (i - 12) * 0.006,
        volume: 0.01,
        rawLevelDb: -50 + (i - 12) * 0.6,
        periodicity: { midi: 57.02, clarity: 0.94, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn')).toEqual([]);
  });

  it('does not start a short high-confidence vowel from pitch agreement alone', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: i % 2 ? -49 : -47 }, i));
    }
    for (let i = 12; i < 22; i++) {
      const rise = (i - 12) / 10;
      events.push(...tracker.processFrame({
        prediction: 58.05,
        confidence: 0.88 + rise * 0.12,
        volume: 0.02,
        rawLevelDb: -38 + rise * 6,
        periodicity: { midi: 58.12, clarity: 0.90 + rise * 0.04, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn')).toEqual([]);
  });

  it('caps corroborated onset backdating at 100 ms and does not cross a pitch change', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 8; i++) events.push(...tracker.processFrame({ ...rest, rawLevelDb: -60 }, i));
    for (let i = 8; i < 20; i++) {
      events.push(...tracker.processFrame({
        prediction: 62, confidence: 0.2, volume: 0.01, rawLevelDb: -48,
        periodicity: { midi: 62, clarity: 0.93, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 20; i < 48; i++) {
      events.push(...tracker.processFrame({
        prediction: 64, confidence: 0.2 + (i - 20) * 0.02, volume: 0.02, rawLevelDb: -34,
        periodicity: { midi: 64, clarity: 0.94, upperHarmonicsDominate: false },
      }, i));
    }
    const noteOn = events.find((event) => event.type === 'noteOn' && event.note === 64);
    expect(noteOn?.type).toBe('noteOn');
    if (noteOn?.type !== 'noteOn') throw new Error('missing noteOn');
    expect(noteOn.onsetFrameIndex).toBeGreaterThanOrEqual(20);
    expect(noteOn.frameIndex - noteOn.onsetFrameIndex).toBeLessThanOrEqual(20);
  });

  it('does not start the fast path on a subharmonic octave', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 22; i++) {
      const rise = Math.min(1, (i - 12) / 16);
      events.push(...tracker.processFrame({
        prediction: 84.05,
        confidence: 0.9 + rise * 0.08,
        volume: 0.02,
        rawLevelDb: -52 + rise * 20,
        periodicity: { midi: 72.05, clarity: 0.96, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 22; i < 40; i++) {
      events.push(...tracker.processFrame({
        prediction: 84.02,
        confidence: 0.95,
        volume: 0.02,
        rawLevelDb: -28,
        periodicity: { midi: 84.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([84]);
  });

  it('starts a quiet period while the model is still an uncertain octave high', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 16; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: i % 2 ? -61 : -59 }, i));
    }
    for (let i = 16; i < 40; i++) {
      const rise = Math.min(1, (i - 16) / 8);
      events.push(...tracker.processFrame({
        prediction: 57.05,
        confidence: 0.35 + rise * 0.25,
        volume: 0.02,
        rawLevelDb: -52 + rise * 20,
        periodicity: { midi: 45.12, clarity: 0.96, upperHarmonicsDominate: false },
      }, i));
    }
    const noteOn = events.find((event) => event.type === 'noteOn');
    expect(noteOn).toEqual(expect.objectContaining({ type: 'noteOn', note: 45 }));
    if (noteOn?.type !== 'noteOn') throw new Error('missing noteOn');
    expect(noteOn.frameIndex - 16).toBeLessThanOrEqual(12);
  });

  it('holds a sounding note through a brief adjacent-semitone wobble', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 28; i++) {
      events.push(...tracker.processFrame({
        prediction: 48.02, confidence: 0.95, volume: 0.02, rawLevelDb: -28,
        periodicity: { midi: 48.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 28; i < 34; i++) {
      events.push(...tracker.processFrame({
        prediction: 48.67, confidence: 1, volume: 0.02, rawLevelDb: -26,
        periodicity: { midi: 48.67, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 34; i < 38; i++) {
      events.push(...tracker.processFrame({
        prediction: 49, confidence: 1, volume: 0.02, rawLevelDb: -26,
        periodicity: { midi: 49, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 38; i < 50; i++) {
      events.push(...tracker.processFrame({
        prediction: 48.1, confidence: 1, volume: 0.02, rawLevelDb: -26,
        periodicity: { midi: 48.1, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([48]);
  });

  it('still follows a settled adjacent semitone step', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 28; i++) {
      events.push(...tracker.processFrame({
        prediction: 60.02, confidence: 0.95, volume: 0.02, rawLevelDb: -28,
        periodicity: { midi: 60.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 28; i < 44; i++) {
      events.push(...tracker.processFrame({
        prediction: 61.02, confidence: 0.98, volume: 0.02, rawLevelDb: -27,
        periodicity: { midi: 61.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([60, 61]);
  });

  it('keeps a held note that stays on the rounding boundary', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 28; i++) {
      events.push(...tracker.processFrame({
        prediction: 57.02, confidence: 0.95, volume: 0.02, rawLevelDb: -28,
        periodicity: { midi: 57.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 28; i < 52; i++) {
      events.push(...tracker.processFrame({
        prediction: 57.67, confidence: 1, volume: 0.02, rawLevelDb: -27,
        periodicity: { midi: 57.67, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([57]);
  });

  it('follows an attacked adjacent step that lands 30 cents sharp', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 28; i++) {
      events.push(...tracker.processFrame({
        prediction: 72.02, confidence: 0.95, volume: 0.02, rawLevelDb: -28,
        periodicity: { midi: 72.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 28; i < 32; i++) {
      events.push(...tracker.processFrame({
        prediction: 72.02, confidence: 0.9, volume: 0.02, rawLevelDb: -40,
        periodicity: { midi: 72.02, clarity: 0.9, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 32; i < 48; i++) {
      events.push(...tracker.processFrame({
        prediction: 71.33, confidence: 0.98, volume: 0.02, rawLevelDb: -26,
        periodicity: { midi: 71.33, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([72, 71]);
  });

  it('follows a legato adjacent step once the period leaves the held note', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) {
      events.push(...tracker.processFrame({ ...rest, rawLevelDb: -62 }, i));
    }
    for (let i = 12; i < 28; i++) {
      events.push(...tracker.processFrame({
        prediction: 65.02, confidence: 0.95, volume: 0.02, rawLevelDb: -32,
        periodicity: { midi: 65.02, clarity: 0.97, upperHarmonicsDominate: false },
      }, i));
    }
    for (let i = 28; i < 44; i++) {
      events.push(...tracker.processFrame({
        prediction: 64.67, confidence: 0.98, volume: 0.02, rawLevelDb: -33,
        periodicity: { midi: 64.22, clarity: 0.96, upperHarmonicsDominate: false },
      }, i));
    }
    expect(events.filter((event) => event.type === 'noteOn').map((event) => event.note)).toEqual([65, 64]);
  });

  it('uses the same pitch-consistency evidence on the guided path', () => {
    const tracker = new PitchOnsetTracker(scaleOnsetConfigForSensitivity(3));
    tracker.setExpectedPitchCandidates(1 << 0, [60], 0);
    const events: PitchInputEvent[] = [];
    for (let i = 0; i < 12; i++) events.push(...tracker.processFrame({ ...rest, rawLevelDb: -61 }, i));
    for (let i = 12; i < 36; i++) {
      const rawLevelDb = i < 28 ? -55 + (i - 12) * 1.2 : -34;
      events.push(...tracker.processFrame({
        prediction: 60.08,
        confidence: 0.16 + Math.min(0.4, (i - 12) * 0.02),
        volume: 0.01,
        rawLevelDb,
        periodicity: { midi: 60.04, clarity: 0.93, upperHarmonicsDominate: false },
      }, i));
    }
    const noteOn = events.find((event) => event.type === 'noteOn');
    expect(noteOn).toEqual(expect.objectContaining({ type: 'noteOn', note: 60 }));
    if (noteOn?.type !== 'noteOn') throw new Error('missing guided noteOn');
    expect(noteOn.frameIndex - 12).toBeLessThanOrEqual(12);
  });
});
