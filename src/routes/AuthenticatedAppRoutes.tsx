import React, { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import LoadingScreen from '@/components/ui/LoadingScreen';
import { useAuthStore } from '@/stores/authStore';
import { navigateToDashboardPath } from '@/utils/appNavigation';

const PhraseLibrary = React.lazy(() => import('@/components/phraseLibrary/PhraseLibrary'));
const ProtectedAppRoute = React.lazy(() => import('@/routes/ProtectedAppRoute'));
const AuthModal = React.lazy(() => import('@/components/auth/AuthModal'));

const PageFallback: React.FC = () => <LoadingScreen compact />;

interface AuthenticatedAppRoutesProps {
  authReady?: boolean;
}

const AuthenticatedAppRoutes: React.FC<AuthenticatedAppRoutesProps> = ({ authReady = false }) => {
  const userId = useAuthStore(state => state.session?.user.id);
  React.useEffect(() => {
    if (!authReady || !userId) return;
    let active = true;
    const sync = () => {
      void import('@/components/phraseLibrary/highScore').then(({ syncRemoteHighScores }) => {
        if (active) return syncRemoteHighScores(userId);
      }).catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync();
    };
    sync();
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authReady, userId]);

  const protectedElement = authReady ? (
    <ProtectedAppRoute />
  ) : (
    <PageFallback />
  );

  return (
    <Suspense fallback={<PageFallback />}>
      {authReady && <AuthModal />}
      <Routes>
        <Route path="/main/play/phrases/:phrase?" element={authReady ? <PhraseLibrary /> : <PageFallback />} />
        <Route path="/main" element={protectedElement} />
        <Route path="/main/*" element={protectedElement} />
        <Route path="*" element={<Navigate to={navigateToDashboardPath()} replace />} />
      </Routes>
    </Suspense>
  );
};

export default AuthenticatedAppRoutes;
