import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createDeferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const importedTargets: string[] = [];

const mockAuthInit = vi.fn<[], Promise<void>>();
const mockEnsureCountry = vi.fn<[], Promise<void>>();
const mockIsIOSWebView = vi.fn<[], boolean>();
const mockGetIOSMode = vi.fn<[], string | null>();

const TARGET_MODULES: ReadonlyArray<readonly [string, string]> = [
  ['@/routes/ProtectedAppRoute', 'ProtectedAppRoute'],
  ['@/components/fantasy/FantasyMain', 'FantasyMain'],
  ['@/components/fantasy/FantasyGameScreen', 'FantasyGameScreen'],
  ['@/components/survival/SurvivalMain', 'SurvivalMain'],
  ['@/components/survival/tutorial/SurvivalTutorialMain', 'SurvivalTutorialMain'],
  ['@/components/earTraining/EarTrainingMain', 'EarTrainingMain'],
  ['@/components/earTraining/tutorial/EarTrainingTutorialMain', 'EarTrainingTutorialMain'],
  ['@/components/earTraining/tutorial/EarTrainingTimingAdjustmentMain', 'EarTrainingTimingAdjustmentMain'],
  ['@/components/balloonRush/BalloonRushMain', 'BalloonRushMain'],
  ['@/components/defense/DefenseMain', 'DefenseMain'],
  ['@/components/defense/tutorial/DefenseTutorialMain', 'DefenseTutorialMain'],
  ['@/components/videoLesson/VideoLessonMain', 'VideoLessonMain'],
  ['@/components/lesson/LessonDetailPage', 'LessonDetailPage'],
  ['@/components/dashboard/Dashboard', 'Dashboard'],
] as const;

const flushAsync = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10));
};

describe('appAuthBootstrap & IosWebViewShell prefetch', () => {
  beforeEach(() => {
    vi.resetModules();
    importedTargets.length = 0;
    mockAuthInit.mockReset();
    mockEnsureCountry.mockReset();
    mockIsIOSWebView.mockReset();
    mockGetIOSMode.mockReset();
    mockIsIOSWebView.mockReturnValue(false);
    mockGetIOSMode.mockReturnValue(null);
    window.location.hash = '';

    vi.doMock('@/utils/iosbridge', () => ({
      isIOSWebView: () => mockIsIOSWebView(),
      getIOSMode: () => mockGetIOSMode(),
      getIOSParam: () => null,
    }));

    vi.doMock('@/stores/authStore', () => ({
      useAuthStore: {
        getState: () => ({
          init: mockAuthInit,
        }),
      },
    }));

    vi.doMock('@/stores/geoStore', () => ({
      useGeoStore: {
        getState: () => ({
          ensureCountry: mockEnsureCountry,
        }),
      },
    }));

    for (const [modulePath, label] of TARGET_MODULES) {
      vi.doMock(modulePath, () => {
        importedTargets.push(label);
        return { default: () => null };
      });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('iOS WebView では ensureCountry の完了を待たずに authStore.init 完了で resolve し、geo エラーも握りつぶす', async () => {
    mockIsIOSWebView.mockReturnValue(true);
    const geoDeferred = createDeferred<void>();
    const authDeferred = createDeferred<void>();
    mockEnsureCountry.mockReturnValue(geoDeferred.promise);
    mockAuthInit.mockReturnValue(authDeferred.promise);

    const { bootstrapAppAuth } = await import('@/routes/appAuthBootstrap');

    let settled = false;
    const bootstrapPromise = bootstrapAppAuth().then(() => {
      settled = true;
    });

    await vi.waitFor(() => {
      expect(mockAuthInit).toHaveBeenCalledTimes(1);
      expect(mockEnsureCountry).toHaveBeenCalledTimes(1);
    });
    expect(settled).toBe(false);

    authDeferred.resolve();
    await bootstrapPromise;
    expect(settled).toBe(true);

    // 後から geo が reject しても未処理拒否にならないこと
    geoDeferred.reject(new Error('Geo API failed'));
    await flushAsync();
  });

  it('通常 Web では authStore.init 完了で resolve し ensureCountry はバックグラウンドで開始する', async () => {
    mockIsIOSWebView.mockReturnValue(false);
    const geoDeferred = createDeferred<void>();
    const authDeferred = createDeferred<void>();
    mockEnsureCountry.mockReturnValue(geoDeferred.promise);
    mockAuthInit.mockReturnValue(authDeferred.promise);

    const { bootstrapAppAuth } = await import('@/routes/appAuthBootstrap');

    let settled = false;
    const bootstrapPromise = bootstrapAppAuth().then(() => {
      settled = true;
    });

    await vi.waitFor(() => {
      expect(mockAuthInit).toHaveBeenCalledTimes(1);
      expect(mockEnsureCountry).toHaveBeenCalledTimes(1);
    });

    authDeferred.resolve();
    await bootstrapPromise;
    expect(settled).toBe(true);

    geoDeferred.resolve();
    await flushAsync();
  });

  it('authStore.init が 5000ms 以内に完了しない場合はタイムアウトする', async () => {
    vi.useFakeTimers();
    mockIsIOSWebView.mockReturnValue(true);
    const neverResolvingAuth = createDeferred<void>();
    mockAuthInit.mockReturnValue(neverResolvingAuth.promise);
    mockEnsureCountry.mockResolvedValue(undefined);

    const { bootstrapAppAuth } = await import('@/routes/appAuthBootstrap');

    const bootstrapPromise = bootstrapAppAuth();
    const rejectionExpectation = expect(bootstrapPromise).rejects.toThrow('Auth init timeout');
    await vi.advanceTimersByTimeAsync(5000);
    await rejectionExpectation;
  });

  it('iOS WebView では prefetchProtectedAppRoute が idle 遅延なしで ProtectedAppRoute と対象ゲームを即座にプリフェッチする', async () => {
    const requestIdleSpy = vi.fn();
    vi.stubGlobal('requestIdleCallback', requestIdleSpy);
    mockIsIOSWebView.mockReturnValue(true);
    mockGetIOSMode.mockReturnValue('fantasy');

    const { prefetchProtectedAppRoute } = await import('@/routes/appAuthBootstrap');
    prefetchProtectedAppRoute();

    expect(requestIdleSpy).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(importedTargets).toContain('ProtectedAppRoute');
      expect(importedTargets).toContain('FantasyMain');
      expect(importedTargets).toContain('FantasyGameScreen');
    });
  });

  it('通常 Web では prefetchProtectedAppRoute が requestIdleCallback 経由で shell チャンクを遅延プリフェッチする', async () => {
    let idleCallback: (() => void) | null = null;
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => {
      idleCallback = cb;
      return 1;
    });
    mockIsIOSWebView.mockReturnValue(false);
    mockGetIOSMode.mockReturnValue('fantasy');

    const { prefetchProtectedAppRoute } = await import('@/routes/appAuthBootstrap');
    prefetchProtectedAppRoute();
    await flushAsync();

    expect(importedTargets).toEqual([]);
    expect(idleCallback).not.toBeNull();

    idleCallback?.();
    await vi.waitFor(() => {
      expect(importedTargets).toEqual(['ProtectedAppRoute', 'Dashboard']);
    });
  });

  it.each([
    { mode: 'fantasy', hash: '', expected: ['FantasyMain', 'FantasyGameScreen'] },
    { mode: 'survival', hash: '', expected: ['SurvivalMain'] },
    { mode: 'demo-lp', hash: '', expected: ['SurvivalMain'] },
    { mode: 'ear-training-lesson', hash: '', expected: ['EarTrainingMain'] },
    { mode: 'lesson-detail', hash: '', expected: ['LessonDetailPage'] },
    { mode: 'web-page', hash: '#defense-lesson?stageId=st-1', expected: ['DefenseMain'] },
    { mode: 'web-page', hash: '#defense-tutorial-lesson?lessonId=l1', expected: ['DefenseTutorialMain'] },
    { mode: 'web-page', hash: '#survival-lesson?lessonId=l1', expected: ['SurvivalMain'] },
    { mode: null, hash: '#survival-tutorial-lesson', expected: ['SurvivalTutorialMain'] },
    { mode: 'web-page', hash: '#balloon-rush-lesson?lessonId=l1', expected: ['BalloonRushMain'] },
    { mode: 'web-page', hash: '#video-lesson?lessonId=l1', expected: ['VideoLessonMain'] },
    { mode: 'web-page', hash: '#ear-training-lesson?stageId=s1', expected: ['EarTrainingMain'] },
    { mode: 'web-page', hash: '#ear-training-tutorial-lesson', expected: ['EarTrainingTutorialMain'] },
    { mode: 'web-page', hash: '#ear-training-timing-adjustment', expected: ['EarTrainingTimingAdjustmentMain'] },
    { mode: 'web-page', hash: '#fantasy?stageId=f1', expected: ['FantasyMain', 'FantasyGameScreen'] },
    { mode: 'unknown-mode', hash: '#unknown', expected: [] },
  ])('prefetchIosWebViewTargetModules: mode=$mode hash=$hash -> $expected', async ({ mode, hash, expected }) => {
    mockIsIOSWebView.mockReturnValue(true);
    mockGetIOSMode.mockReturnValue(mode);
    window.location.hash = hash;

    const { prefetchIosWebViewTargetModules } = await import('@/routes/IosWebViewShell');
    prefetchIosWebViewTargetModules();

    if (expected.length === 0) {
      await flushAsync();
      expect(importedTargets).toEqual([]);
      return;
    }

    await vi.waitFor(() => {
      expect(importedTargets).toEqual(expected);
    });
  });
});
