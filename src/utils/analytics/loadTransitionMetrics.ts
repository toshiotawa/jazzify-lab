/** 開発・計測用: フルスクリーンロード UI の表示回数を追跡 */

export interface LoadTransitionSample {
  label: string;
  atMs: number;
}

const MAX_SAMPLES = 64;
const samples: LoadTransitionSample[] = [];
let htmlDocumentLoadCount = 0;

const isBrowser = (): boolean => typeof window !== 'undefined';

export const isLoadTransitionMetricsEnabled = (): boolean => {
  if (import.meta.env.DEV) {
    return true;
  }
  if (!isBrowser()) {
    return false;
  }
  try {
    return window.localStorage.getItem('jazzifyLoadMetrics') === '1';
  } catch {
    return false;
  }
};

export const resetLoadTransitionMetrics = (): void => {
  samples.length = 0;
  htmlDocumentLoadCount = 0;
};

export const recordHtmlDocumentLoad = (): void => {
  if (!isLoadTransitionMetricsEnabled()) return;
  htmlDocumentLoadCount += 1;
};

export const recordLoadingScreenShown = (label: string): void => {
  if (!isLoadTransitionMetricsEnabled() || !isBrowser()) return;
  if (samples.length >= MAX_SAMPLES) {
    samples.shift();
  }
  samples.push({ label, atMs: performance.now() });
};

export const getLoadTransitionMetrics = (): {
  loadingScreenShows: readonly LoadTransitionSample[];
  htmlDocumentLoads: number;
} => ({
  loadingScreenShows: [...samples],
  htmlDocumentLoads: htmlDocumentLoadCount,
});

if (isBrowser() && isLoadTransitionMetricsEnabled()) {
  recordHtmlDocumentLoad();
  const w = window as Window & {
    __jazzifyLoadMetrics?: {
      reset: typeof resetLoadTransitionMetrics;
      get: typeof getLoadTransitionMetrics;
    };
  };
  w.__jazzifyLoadMetrics = {
    reset: resetLoadTransitionMetrics,
    get: getLoadTransitionMetrics,
  };
}