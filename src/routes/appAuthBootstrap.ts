import { isIOSWebView } from '@/utils/iosbridge';

const AUTH_INIT_TIMEOUT_MS = 5000;

export const bootstrapAppAuth = async (): Promise<void> => {
  const iosWebView = isIOSWebView();
  const [{ useAuthStore }, { useGeoStore }] = await Promise.all([
    import('@/stores/authStore'),
    import('@/stores/geoStore'),
  ]);

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const authInitPromise = Promise.race([
    useAuthStore.getState().init(),
    new Promise<void>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Auth init timeout')), AUTH_INIT_TIMEOUT_MS);
    }),
  ]).finally(() => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  });

  if (iosWebView) {
    // iOS WebView 起動のクリティカルパスから Geo API 待ちを除外する
    try {
      void Promise.resolve(useGeoStore.getState().ensureCountry()).catch(() => {});
    } catch {
      /* ignore background geo lookup failure */
    }
    await authInitPromise;
    return;
  }

  try {
    void Promise.resolve(useGeoStore.getState().ensureCountry()).catch(() => {});
  } catch {
    /* ignore background geo lookup failure */
  }
  await authInitPromise;
};

export const prefetchProtectedAppRoute = (): void => {
  const runPrefetch = (): void => {
    void import('@/routes/ProtectedAppRoute').catch(() => {});
    if (!isIOSWebView()) {
      void import('@/components/dashboard/Dashboard').catch(() => {});
    }
    if (isIOSWebView()) {
      void import('@/routes/IosWebViewShell')
        .then(({ prefetchIosWebViewTargetModules }) => {
          prefetchIosWebViewTargetModules();
        })
        .catch(() => {});
    }
  };

  if (isIOSWebView()) {
    runPrefetch();
    return;
  }

  const idle = typeof requestIdleCallback === 'function'
    ? requestIdleCallback
    : (cb: () => void) => setTimeout(cb, 200);
  idle(runPrefetch);
};
