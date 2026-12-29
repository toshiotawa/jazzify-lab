import type { NotationInstrumentId } from '@/utils/notationInstrument';
import type { PolyOnsetTrackerConfig } from '@/utils/pitchInput/polyPitchActiveSet';

export type PolyOnsetInstrumentFamily = 'piano' | 'sustained' | 'plucked';

const PLUCKED_INSTRUMENT_IDS = new Set<NotationInstrumentId>([
  'guitar',
  'ukulele',
  'electric_bass',
]);

const isPolyOnsetInstrumentFamily = (
  value: unknown,
): value is PolyOnsetInstrumentFamily => (
  value === 'piano' || value === 'sustained' || value === 'plucked'
);

export const normalizePolyOnsetInstrumentFamily = (
  value: unknown,
): PolyOnsetInstrumentFamily => (
  isPolyOnsetInstrumentFamily(value) ? value : 'piano'
);

export const resolvePolyOnsetInstrumentFamily = (
  instrumentId: NotationInstrumentId,
): PolyOnsetInstrumentFamily => {
  if (instrumentId === 'piano') {
    return 'piano';
  }
  if (PLUCKED_INSTRUMENT_IDS.has(instrumentId)) {
    return 'plucked';
  }
  return 'sustained';
};

export const applyPolyOnsetInstrumentFamily = (
  config: PolyOnsetTrackerConfig,
  family: PolyOnsetInstrumentFamily,
): PolyOnsetTrackerConfig => {
  if (family === 'piano') {
    return config;
  }
  if (family === 'plucked') {
    return {
      ...config,
      repeatMinFrames: Math.max(config.repeatMinFrames, 7),
      repeatDipLevel: Math.min(config.repeatDipLevel, 0.55),
      allowPartialRepeat: false,
    };
  }
  return {
    ...config,
    repeatMinFrames: Math.max(config.repeatMinFrames, 10),
    repeatDipLevel: Math.min(config.repeatDipLevel, 0.42),
    allowPartialRepeat: false,
    requireClearRepeat: true,
  };
};
