import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOICE_OUTPUT_ROUTE,
  OSMD_VOICE_SPEAKER_ACCOMPANIMENT_DUCK,
  normalizeVoiceOutputRoute,
  resolveOsmdVoiceAccompanimentVolume,
} from '@/utils/voiceOutputRoute';

describe('voiceOutputRoute', () => {
  it('defaults unknown values to speaker', () => {
    expect(normalizeVoiceOutputRoute(undefined)).toBe(DEFAULT_VOICE_OUTPUT_ROUTE);
    expect(normalizeVoiceOutputRoute('bluetooth')).toBe('speaker');
    expect(normalizeVoiceOutputRoute('headphones')).toBe('headphones');
  });

  it('ducks OSMD accompaniment only for microphone speaker playback', () => {
    expect(resolveOsmdVoiceAccompanimentVolume(0.7, 0.8, 'voice', 'speaker'))
      .toBeCloseTo(0.7 * 0.8 * OSMD_VOICE_SPEAKER_ACCOMPANIMENT_DUCK, 8);
    expect(resolveOsmdVoiceAccompanimentVolume(0.7, 0.8, 'voice', 'headphones'))
      .toBeCloseTo(0.56, 8);
    expect(resolveOsmdVoiceAccompanimentVolume(0.7, 0.8, 'midi', 'speaker'))
      .toBeCloseTo(0.56, 8);
  });
});
