import React, { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import LoadingScreen from '@/components/ui/LoadingScreen';
import { navigateToDashboardPath } from '@/utils/appNavigation';

const PhraseLibrary = React.lazy(() => import('@/components/phraseLibrary/PhraseLibrary'));
const ProtectedAppRoute = React.lazy(() => import('@/routes/ProtectedAppRoute'));
const AuthModal = React.lazy(() => import('@/components/auth/AuthModal'));

const PageFallback: React.FC = () => <LoadingScreen compact />;

interface AuthenticatedAppRoutesProps {
  authReady?: boolean;
}

const AuthenticatedAppRoutes: React.FC<AuthenticatedAppRoutesProps> = ({ authReady = false }) => {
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
