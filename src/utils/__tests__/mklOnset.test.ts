import { describe, expect, it } from 'vitest';
import { PitchAttackEnvelope } from '../pitchInput/pitchAttackEnvelope';

const samplesPerMs = 48;

const tone = (n: number, hz: number): number => {
  const phase = 2 * Math.PI * hz * n / 48000;
  return Math.sin(phase) + 0.35 * Math.sin(2 * phase)
    + 0.2 * Math.cos(4 * phase) + 0.1 * Math.cos(8 * phase);
};

const repeated = Float32Array.from({ length: 14400 }, (_, i) => {
  const n = i - 989;
  if (n < 0) return 0;
  const offset = n % 4800;
  const level = n < 4800 ? 0.3 : n < 9600 ? 0.02 : 0.12;
  return level * tone(offset, 440) * Math.exp(-offset / 1400);
});

describe('ストリーミング MKL', () => {
  it('持続音に続く弱い同音連打を検出し、推定位置と通知遅延を区別する', () => {
    const envelope = new PitchAttackEnvelope();
    const positions: number[] = [];
    const notifications: number[] = [];
    for (let end = 64; end <= repeated.length; end += 64) {
      envelope.pushSamples(repeated.subarray(end - 64, end));
      const age = envelope.computeMklOnsetAgeMs();
      if (!Number.isFinite(age)) continue;
      const position = end - Math.round(age * samplesPerMs);
      if (positions[positions.length - 1] === position) continue;
      positions.push(position);
      notifications.push(end);
    }
    expect(positions).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      const start = 989 + i * 4800;
      expect(Math.abs(positions[i] - start)).toBeLessThan(4 * samplesPerMs);
      expect(notifications[i] - start).toBeGreaterThan(0);
      expect(notifications[i] - start).toBeLessThan(12 * samplesPerMs);
    }
  });

  it('残響と弱打が重なり全体の電力が下がっても、高域が続けて立ち上がれば再検出する', () => {
    const envelope = new PitchAttackEnvelope();
    const pcm = Float32Array.from({ length: 7500 }, (_, n) => {
      if (n < 960) return 0;
      const attack = Math.min(1, Math.max(0, n - 4560) / 128);
      const phase = n * 2 * Math.PI * 440 / 48000;
      return 0.15 * (1 - attack * 0.5) * Math.sin(phase) + 0.03 * attack * Math.sin(9 * phase);
    });
    envelope.pushSamples(pcm);
    const estimated = pcm.length - envelope.computeMklOnsetAgeMs() * samplesPerMs;
    expect(Math.abs(estimated - 4560)).toBeLessThan(4 * samplesPerMs);
  });

  it('窓を超える一括入力と不定長の入力で端数まで一致する', () => {
    const whole = new PitchAttackEnvelope();
    const split = new PitchAttackEnvelope();
    whole.pushSamples(repeated);
    let offset = 0;
    for (const length of [128, 1, 240, 3751, 1024, 128, 888, 8000, 240]) {
      split.pushSamples(repeated.subarray(offset, offset + length));
      offset += length;
    }
    expect(offset).toBe(repeated.length);
    expect(split.computeMklOnsetAgeMs()).toBe(whole.computeMklOnsetAgeMs());
    expect(split.computeMklOnsetAgeMs()).toBeGreaterThan(75);
    expect(split.computeMklOnsetAgeMs()).toBeLessThan(85);
  });

  it('無音と閾値以下の雑音は候補にしない', () => {
    const envelope = new PitchAttackEnvelope();
    envelope.pushSamples(new Float32Array(123));
    envelope.pushSamples(Float32Array.from({ length: 9600 }, (_, i) => 0.002 * Math.sin(i * i)));
    expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
  });

  it('低音の振幅変調、離鍵、定常雑音で再発音しない', () => {
    let seed = 42;
    const noise = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return 0.02 * (seed / 2 ** 31 - 1);
    };
    for (const hz of [55, 110, 440, 0]) {
      const envelope = new PitchAttackEnvelope();
      const pcm = Float32Array.from({ length: 48000 }, (_, i) => {
        if (i >= 40800) return 0;
        return hz === 0 ? noise() : 0.15 * (1 + 0.45 * Math.sin(i * 38 / 48000)) * tone(i, hz);
      });
      envelope.pushSamples(pcm.subarray(0, 2400));
      envelope.clearMklOnset();
      envelope.pushSamples(pcm.subarray(2400));
      expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
    }
  });

  it('履歴復元時は確認待ちも破棄し、不連続時は端数と不応期も初期化する', () => {
    const envelope = new PitchAttackEnvelope();
    envelope.pushSamples(repeated.subarray(0, 1213));
    envelope.clearMklOnset();
    envelope.pushSamples(repeated.subarray(1213, 2400));
    expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
    envelope.reset();
    envelope.pushSamples(repeated.subarray(600, 1800));
    const age = envelope.computeMklOnsetAgeMs();
    expect(age).toBeLessThan(24);
    envelope.reset();
    expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
    envelope.pushSamples(repeated.subarray(600, 1800));
    expect(envelope.computeMklOnsetAgeMs()).toBe(age);
  });

  it('無効時は過去候補を消し、再開直後の持続音を発音と扱わない', () => {
    const envelope = new PitchAttackEnvelope();
    envelope.pushSamples(repeated);
    expect(envelope.computeMklOnsetAgeMs()).toBeLessThan(100);
    envelope.pushSamples(repeated, false);
    expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
    const held = Float32Array.from({ length: 4800 }, (_, i) => 0.2 * tone(i, 440));
    envelope.pushSamples(held, false);
    envelope.pushSamples(held);
    expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
    envelope.pushSamples(repeated);
    expect(envelope.computeMklOnsetAgeMs()).toBeLessThan(100);
  });

  it('再開時は直前の持続音を基準にし、直後の再打鍵を拾う', () => {
    const envelope = new PitchAttackEnvelope();
    envelope.pushSamples(repeated.subarray(0, 4800), false);
    envelope.pushSamples(repeated.subarray(4800, 7200), false);
    expect(envelope.computeMklOnsetAgeMs()).toBe(Infinity);
    const positions: number[] = [];
    for (let end = 7200; end <= repeated.length; end += 240) {
      envelope.pushSamples(repeated.subarray(end - 240, end));
      const age = envelope.computeMklOnsetAgeMs();
      if (!Number.isFinite(age)) continue;
      const position = end - Math.round(age * samplesPerMs);
      if (positions[positions.length - 1] === position) continue;
      positions.push(position);
    }
    expect(positions.some((position) => Math.abs(position - (989 + 9600)) < 8 * samplesPerMs)).toBe(true);
  });

  it('連打待ちの直前に解析を再開しても、その打鍵を拾う', () => {
    const envelope = new PitchAttackEnvelope();
    const restrike = 989 + 4800;
    envelope.pushSamples(repeated.subarray(0, restrike - 960), false);
    envelope.pushSamples(repeated.subarray(restrike - 960, restrike));
    const positions: number[] = [];
    for (let end = restrike + 240; end <= restrike + 4800; end += 240) {
      envelope.pushSamples(repeated.subarray(end - 240, end));
      const age = envelope.computeMklOnsetAgeMs();
      if (!Number.isFinite(age)) continue;
      const position = end - Math.round(age * samplesPerMs);
      if (positions[positions.length - 1] === position) continue;
      positions.push(position);
    }
    expect(positions.some((position) => Math.abs(position - restrike) < 8 * samplesPerMs)).toBe(true);
  });
});
