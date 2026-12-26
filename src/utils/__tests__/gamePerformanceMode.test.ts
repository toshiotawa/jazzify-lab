import {
  isRecordingLightweightPerformanceMode,
  normalizePerformanceMode,
} from '@/utils/gamePerformanceMode';

describe('gamePerformanceMode', () => {
  it('normalizePerformanceMode', () => {
    expect(normalizePerformanceMode('lightweight')).toBe('lightweight');
    expect(normalizePerformanceMode('ultra_light')).toBe('ultra_light');
    expect(normalizePerformanceMode('bogus')).toBe('standard');
  });

  it('isRecordingLightweightPerformanceMode', () => {
    expect(isRecordingLightweightPerformanceMode('standard')).toBe(false);
    expect(isRecordingLightweightPerformanceMode('lightweight')).toBe(true);
    expect(isRecordingLightweightPerformanceMode('ultra_light')).toBe(true);
  });
});