import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isPestoIsolatedPath } from '@/utils/pitchInput/pestoIsolation';
import ToastContainer from '@/components/ui/ToastContainer';
import LoadingScreen from '@/components/ui/LoadingScreen';
import { EnvironmentBadge } from '@/components/ui/EnvironmentBadge';
import {
  isAppPath,
  isLandingPath,
  normalizePathname,
} from '@/utils/appPaths';
import { useGaPageViews } from '@/hooks/useGaPageViews';
import { useGameStore } from '@/stores/gameStore';
import { useAppStylesheets } from '@/hooks/useAppStylesheets';
import {
  resolveAppRouteKind,
  type AppRouteKind,
} from '@/routes/routeKinds';
import {
  getPreloadedRouteModule,
  loadRouteModule,
} from '@/routes/appRouteLoader';

interface LoadedRouteModule {
  kind: AppRouteKind;
  Component: React.ComponentType<{ authReady?: boolean }>;
}

const buildLoadedRoute = (kind: AppRouteKind): LoadedRouteModule | null => {
  const module = getPreloadedRouteModule(kind);
  if (!module) {
    return null;
  }
  return { kind, Component: module.default };
};

const PageFallback: React.FC = () => <LoadingScreen compact />;

const App: React.FC = () => {
  const location = useLocation();
  useGaPageViews();
  const voiceEchoCancellation = useGameStore((state) => state.voiceEchoCancellation);
  useEffect(() => {
    if (!voiceEchoCancellation) {
      return undefined;
    }
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices) {
      return undefined;
    }
    let cancelled = false;
    let baselineIds: string | null = null;
    const readAudioInputIds = async (): Promise<string> => {
      if (!mediaDevices.enumerateDevices) {
        return '';
      }
      const devices = await mediaDevices.enumerateDevices();
      return devices
        .filter((device) => device.kind === 'audioinput')
        .map((device) => device.deviceId)
        .sort()
        .join('|');
    };
    void readAudioInputIds().then((ids) => {
      if (!cancelled) {
        baselineIds = ids;
      }
    });
    const handleDeviceChange = () => {
      void readAudioInputIds().then((ids) => {
        if (cancelled) {
          return;
        }
        if (baselineIds === null) {
          baselineIds = ids;
          return;
        }
        if (ids !== baselineIds) {
          useGameStore.getState().setVoiceEchoCancellation(false);
        }
      });
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      cancelled = true;
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [voiceEchoCancellation]);
  const [authReady, setAuthReady] = useState(false);
  const authBootstrapStartedRef = useRef(false);
  const pathname = normalizePathname(location.pathname);
  const isQaRoute = import.meta.env.DEV && pathname.startsWith('/__qa');
  const [QaHarnessComponent, setQaHarnessComponent] = useState<React.ComponentType | null>(null);
  // Document headers change at the game boundary; SPA navigation cannot apply them.
  const documentIsolatedPath = useRef(isPestoIsolatedPath(window.location.pathname));
  const needsDocumentNavigation = documentIsolatedPath.current !== isPestoIsolatedPath(pathname);
  useEffect(() => {
    if (needsDocumentNavigation) {
      window.location.replace(location.pathname + location.search + location.hash);
    }
  }, [needsDocumentNavigation, location.pathname, location.search, location.hash]);
  const routeKind = useMemo(() => resolveAppRouteKind(pathname), [pathname]);
  const [loadedRoute, setLoadedRoute] = useState<LoadedRouteModule | null>(() =>
    buildLoadedRoute(routeKind),
  );
  const shouldLoadAppAssets = isAppPath(pathname);
  useAppStylesheets(shouldLoadAppAssets);

  useEffect(() => {
    if (!import.meta.env.DEV || !isQaRoute) {
      setQaHarnessComponent(null);
      return undefined;
    }
    let cancelled = false;
    void import('@/qa/QaHarness').then((module) => {
      if (!cancelled) {
        setQaHarnessComponent(() => module.default);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isQaRoute]);

  useEffect(() => {
    if (isQaRoute) {
      return undefined;
    }
    const cached = buildLoadedRoute(routeKind);
    if (cached) {
      setLoadedRoute(cached);
      return;
    }

    let cancelled = false;
    setLoadedRoute(null);
    void loadRouteModule(routeKind).then((module) => {
      if (!cancelled) {
        setLoadedRoute({ kind: routeKind, Component: module.default });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [routeKind, isQaRoute]);

  useEffect(() => {
    if (isQaRoute || routeKind !== 'app' || authReady || authBootstrapStartedRef.current) {
      return;
    }
    authBootstrapStartedRef.current = true;

    const initializeAuth = async () => {
      try {
        const { bootstrapAppAuth, prefetchProtectedAppRoute } = await import('@/routes/appAuthBootstrap');
        prefetchProtectedAppRoute();
        await bootstrapAppAuth();
      } catch (e) {
        console.warn('⚠️ App: 認証初期化タイムアウトまたはエラー、続行します', e);
      }
      setAuthReady(true);
    };
    void initializeAuth();
  }, [authReady, routeKind, isQaRoute]);

  useEffect(() => {
    if (isLandingPath(pathname)) {
      return;
    }
    void import('@/app-extra.css');
  }, [pathname]);

  useEffect(() => {
    if (isQaRoute) {
      return;
    }
    if (pathname.startsWith('/login') || pathname === '/signup') {
      void import('@/routes/appAuthBootstrap').then(({ prefetchProtectedAppRoute }) => {
        prefetchProtectedAppRoute();
      });
    }
  }, [isQaRoute, pathname]);

  if (needsDocumentNavigation) return <PageFallback />;

  if (location.pathname.length > 1 && location.pathname.endsWith('/')) {
    return (
      <Navigate
        to={normalizePathname(location.pathname) + location.search + location.hash}
        replace
      />
    );
  }

  const routeElement = (() => {
    if (import.meta.env.DEV && isQaRoute) {
      return QaHarnessComponent ? <QaHarnessComponent /> : <PageFallback />;
    }
    if (!loadedRoute || loadedRoute.kind !== routeKind) {
      return <PageFallback />;
    }
    const { Component } = loadedRoute;
    if (routeKind === 'app') {
      return <Component authReady={authReady} />;
    }
    return <Component />;
  })();

  return (
    <>
      {routeElement}
      <ToastContainer />
      <EnvironmentBadge />
    </>
  );
};

export default App;
