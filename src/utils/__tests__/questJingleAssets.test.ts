import { describe, expect, it } from 'vitest';
import {
  RESULT_JINGLE_VOLUME_SCALE,
  resolveResultJingleVolume,
} from '@/utils/questJingleAssets';

describe('resolveResultJingleVolume', () => {
  it('halves the current SE volume for result jingles', () => {
    expect(RESULT_JINGLE_VOLUME_SCALE).toBe(0.5);
    expect(resolveResultJingleVolume(0.8)).toBe(0.4);
    expect(resolveResultJingleVolume(1)).toBe(0.5);
  });

  it('clamps out-of-range SE volume before scaling', () => {
    expect(resolveResultJingleVolume(-0.2)).toBe(0);
    expect(resolveResultJingleVolume(1.4)).toBe(0.5);
  });
});
