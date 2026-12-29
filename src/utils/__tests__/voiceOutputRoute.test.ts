import { describe, expect, it } from 'vitest';
import {
  OSMD_VOICE_ACCOMPANIMENT_DUCK,
  resolveOsmdVoiceAccompanimentVolume,
} from '@/utils/voiceOutputRoute';

describe('voiceOutputRoute', () => {
  it('ducks OSMD accompaniment whenever the microphone is used', () => {
    expect(resolveOsmdVoiceAccompanimentVolume(0.7, 0.8, 'voice'))
      .toBeCloseTo(0.7 * 0.8 * OSMD_VOICE_ACCOMPANIMENT_DUCK, 8);
    expect(resolveOsmdVoiceAccompanimentVolume(0.7, 0.8, 'midi'))
      .toBeCloseTo(0.56, 8);
    expect(resolveOsmdVoiceAccompanimentVolume(0.7, 0.8, 'touch'))
      .toBeCloseTo(0.56, 8);
  });
});
