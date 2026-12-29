export type VoiceRecognitionMode = 'single' | 'chord';

export const DEFAULT_VOICE_RECOGNITION_MODE: VoiceRecognitionMode = 'chord';

export const normalizeVoiceRecognitionMode = (value: unknown): VoiceRecognitionMode => (
  value === 'single' ? 'single' : 'chord'
);
