import { describe, expect, it } from 'vitest';
import { DEFAULT_POLY_ONSET_CONFIG } from '@/utils/pitchInput/polyPitchActiveSet';
import {
  applyPolyOnsetInstrumentFamily,
  resolvePolyOnsetInstrumentFamily,
} from '@/utils/pitchInput/polyOnsetInstrumentFamily';

describe('polyOnsetInstrumentFamily', () => {
  it('maps notation instruments onto piano, sustained, and plucked families', () => {
    expect(resolvePolyOnsetInstrumentFamily('piano')).toBe('piano');
    expect(resolvePolyOnsetInstrumentFamily('flute')).toBe('sustained');
    expect(resolvePolyOnsetInstrumentFamily('violin')).toBe('sustained');
    expect(resolvePolyOnsetInstrumentFamily('trumpet_bb')).toBe('sustained');
    expect(resolvePolyOnsetInstrumentFamily('guitar')).toBe('plucked');
    expect(resolvePolyOnsetInstrumentFamily('electric_bass')).toBe('plucked');
  });

  it('keeps the piano config unchanged and tightens sustained repeats', () => {
    expect(applyPolyOnsetInstrumentFamily(DEFAULT_POLY_ONSET_CONFIG, 'piano'))
      .toBe(DEFAULT_POLY_ONSET_CONFIG);
    const sustained = applyPolyOnsetInstrumentFamily(DEFAULT_POLY_ONSET_CONFIG, 'sustained');
    expect(sustained.allowPartialRepeat).toBe(false);
    expect(sustained.requireClearRepeat).toBe(true);
    expect(sustained.repeatMinFrames).toBeGreaterThan(DEFAULT_POLY_ONSET_CONFIG.repeatMinFrames);
    expect(sustained.repeatDipLevel).toBeLessThan(DEFAULT_POLY_ONSET_CONFIG.repeatDipLevel);
  });
});
