import { describe, expect, it } from 'vitest';
import {
  getLoadTransitionMetrics,
  isLoadTransitionMetricsEnabled,
  recordLoadingScreenShown,
  resetLoadTransitionMetrics,
} from '@/utils/analytics/loadTransitionMetrics';

describe('loadTransitionMetrics', () => {
  it('records loading screen labels when enabled', () => {
    if (!isLoadTransitionMetricsEnabled()) {
      expect(isLoadTransitionMetricsEnabled()).toBe(false);
      return;
    }
    resetLoadTransitionMetrics();
    recordLoadingScreenShown('test-label');
    const { loadingScreenShows } = getLoadTransitionMetrics();
    expect(loadingScreenShows).toHaveLength(1);
    expect(loadingScreenShows[0]?.label).toBe('test-label');
  });
});