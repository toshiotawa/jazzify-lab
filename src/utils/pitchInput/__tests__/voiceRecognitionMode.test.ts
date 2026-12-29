import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOICE_RECOGNITION_MODE,
  normalizeVoiceRecognitionMode,
} from '@/utils/pitchInput/voiceRecognitionMode';

describe('voiceRecognitionMode', () => {
  it('defaults to chord and only treats single as PESTO', () => {
    expect(DEFAULT_VOICE_RECOGNITION_MODE).toBe('chord');
    expect(normalizeVoiceRecognitionMode(undefined)).toBe('chord');
    expect(normalizeVoiceRecognitionMode('pesto')).toBe('chord');
    expect(normalizeVoiceRecognitionMode('effetune')).toBe('chord');
    expect(normalizeVoiceRecognitionMode('single')).toBe('single');
    expect(normalizeVoiceRecognitionMode('chord')).toBe('chord');
  });
});
