import { describe, expect, it } from 'vitest';
import { PestoPeriodicity } from '../pestoPeriodicity';

const tone = (midi: number, level: number, count = 4800): Float32Array => {
  const omega = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) / 48_000;
  return Float32Array.from({ length: count }, (_, i) =>
    level * (Math.sin(omega * i) + 0.5 * Math.sin(2 * omega * i) + 0.2 * Math.sin(3 * omega * i)));
};

describe('PestoPeriodicity', () => {
  it.each([45, 48, 60, 69, 77, 86])('resolves a quiet harmonic note at MIDI %i', (midi) => {
    const estimator = new PestoPeriodicity();
    const samples = tone(midi, 0.002);
    const original = samples.slice();
    for (let i = 0; i < samples.length; i += 240) estimator.push(samples.subarray(i, i + 240));
    expect(Math.abs(estimator.midi - midi)).toBeLessThan(0.2);
    expect(estimator.clarity).toBeGreaterThan(0.9);
    expect(samples).toEqual(original);
  });

  it('matches a continuous stream after restoring 3976 samples at a non-multiple of six', () => {
    const audio = tone(64, 0.05, 7200);
    audio.set(tone(75, 0.003, 3600), 3600);
    const continuous = new PestoPeriodicity();
    const restored = new PestoPeriodicity();
    for (let i = 0; i < 4800; i += 240) continuous.push(audio.subarray(i, i + 240));
    restored.push(tone(42, 0.8));
    restored.reset();
    restored.push(audio.subarray(4800 - 3976, 4800));
    for (let i = 4800; i < audio.length; i += 240) {
      const hop = audio.subarray(i, i + 240);
      continuous.push(hop);
      restored.push(hop);
      expect(restored.midi).toBeCloseTo(continuous.midi, 8);
      expect(restored.clarity).toBeCloseTo(continuous.clarity, 8);
    }
  });

  it('forgets old peaks through silence, non-finite input and reset', () => {
    const estimator = new PestoPeriodicity();
    const sound = tone(67, 0.1);
    estimator.push(sound);
    estimator.push(new Float32Array(2400));
    expect(estimator.clarity).toBe(0);
    estimator.push(sound);
    estimator.push(new Float32Array(240).fill(Number.NaN));
    expect(estimator.midi).toBe(0);
    estimator.push(sound);
    expect(estimator.clarity).toBeGreaterThan(0.9);
    estimator.reset();
    expect(estimator.midi).toBe(0);
    expect(estimator.clarity).toBe(0);
  });
});
