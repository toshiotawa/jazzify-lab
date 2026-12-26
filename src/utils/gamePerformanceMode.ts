import type { GameSettings } from '@/types';

export type PerformanceMode = GameSettings['performanceMode'];

/** 手動の録画用軽量モード（戦闘 Canvas 描画を間引く）。 */
export const isRecordingLightweightPerformanceMode = (
  mode: PerformanceMode,
): boolean => mode === 'lightweight' || mode === 'ultra_light';

export const normalizePerformanceMode = (value: unknown): PerformanceMode => {
  if (value === 'lightweight' || value === 'ultra_light') {
    return value;
  }
  return 'standard';
};