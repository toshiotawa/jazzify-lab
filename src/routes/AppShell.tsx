import React, { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import LoadingScreen from '@/components/ui/LoadingScreen';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import ToastContainer from '@/components/ui/ToastContainer';
import MidiWarningModal from '@/components/ui/MidiWarningModal';
import { cn } from '@/utils/cn';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { isIOSWebView } from '@/utils/iosbridge';
import { useAppInitialization } from '@/hooks/useAppInitialization';
import { useAppIdlePrefetch } from '@/hooks/useAppIdlePrefetch';
import { isFantasyRouteAllowedForLimitedUser } from '@/utils/lessonPlayRouteAccess';
import { getHashBase, useHashMonitor } from '@/hooks/useHashMonitor';
import { dashboardPath } from '@/utils/appNavigation';
import AppHashRedirect from '@/routes/AppHashRedirect';
import GameRoutes from '@/routes/GameRoutes';

const LazyAdminDashboard = React.lazy(() => import('@/components/admin/AdminDashboard'));

const LazyDashboard = React.lazy(() => import('@/components/dashboard/Dashboard'));
const AuthLanding = React.lazy(() => import('@/components/auth/AuthLanding'));
const ProfileWizard = React.lazy(() => import('@/components/auth/ProfileWizard'));
const AccountPage = React.lazy(() => import('@/components/ui/AccountModal'));
const MypagePage = React.lazy(() => import('@/components/ui/MypageModal'));
const CourseListPage = React.lazy(() => import('@/components/lesson/CourseListPage'));
const CoursePage = React.lazy(() => import('@/components/lesson/CoursePage'));
const LessonDetailPage = React.lazy(() => import('@/components/lesson/LessonDetailPage'));
const InformationPage = React.lazy(() => import('@/components/information/InformationPage'));
const AchievementsPage = React.lazy(() => import('@/components/achievements/AchievementsPage'));
const CoachingPage = React.lazy(() => import('@/components/coaching/CoachingPage'));
const CoachingInfoPage = React.lazy(() => import('@/components/coaching/CoachingInfoPage'));
const PricingTable = React.lazy(() => import('@/components/subscription/PricingTable'));
const renderDashboard = (): React.ReactNode => (
  <React.Suspense fallback={<LoadingScreen compact />}>
    <LazyDashboard />
  </React.Suspense>
);

const AppShell: React.FC = () => {
  const location = useLocation();
  const hash = useHashMonitor();
  const { isInitialized, initError, initProgress, retry } = useAppInitialization();
  const { profile, loading: authLoading, user } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const isAdmin = Boolean(profile?.isAdmin);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    geoCountryHint: geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { isPremiumMember } = useBillingAwareMembership(isEnglishCopy ? 'en' : 'ja');
  const isFreeRank = profile?.rank === 'free';
  const forceLogin = hash === '#login';

  useEffect(() => {
    if (isIOSWebView()) return;
    if (window.location.hash === '' || window.location.hash === '#') {
      if (location.pathname === '/main' || location.pathname === '/main/') {
        window.location.replace(dashboardPath());
      }
    }
  }, [location.pathname]);

  useEffect(() => {
    const ensureHeaderVisible = (): void => {
      if (typeof window === 'undefined') return;
      if (location.pathname.startsWith('/main/play/')) return;
      void import('@/stores/gameStore').then(({ useGameStore }) => {
        useGameStore.getState().updateSettings({ showHeader: true });
      });
    };

    ensureHeaderVisible();
    window.addEventListener('hashchange', ensureHeaderVisible);
    return () => window.removeEventListener('hashchange', ensureHeaderVisible);
  }, [location.pathname]);

  useEffect(() => {
    const baseHash = getHashBase(hash);
    if (baseHash !== '#songs' && baseHash !== '#play-lesson' && baseHash !== '#play-mission'
      && baseHash !== '#practice' && baseHash !== '#performance') {
      return;
    }
    window.location.replace(dashboardPath());
  }, [hash]);

  useEffect(() => {
    if (isIOSWebView()) return;
    const baseHash = getHashBase(hash);
    if (!isPremiumMember && !isAdmin) {
      const allowedForLimited = new Set([
        '#dashboard',
        '#account',
        '#pricing',
        '#plan-comparison',
        '#courses',
        '#play',
        '#course',
        '#lesson-detail',
        '#information',
        '#achievements',
        '#coaching',
        '#coaching-info',
        '#survival',
        '#survival-lesson',
        '#survival-tutorial-lesson',
        '#defense-lesson',
        '#defense-tutorial-lesson',
        '#training',
        '#training-lesson',
        '#balloon-rush-lesson',
        '#ear-training-lesson',
        '#ear-training-tutorial-lesson',
        '#ear-training-timing-adjustment',
        '#video-lesson',
      ]);
      const allowedPathPrefixes = [
        '/main/dashboard',
        '/main/account',
        '/main/pricing',
        '/main/plan-comparison',
        '/main/lessons',
        '/main/courses',
        '/main/courses/',
        '/main/information',
        '/main/achievements',
        '/main/coaching',
        '/main/coaching-info',
        '/main/play',
        '/main/play/code-run',
        '/main/play/phrase-defense',
        '/main/play/training',
        '/main/play/survival',
        '/main/play/survival-lesson',
        '/main/play/survival-tutorial',
        '/main/play/defense',
        '/main/play/defense-tutorial',
        '/main/play/balloon-rush',
        '/main/play/ear-training',
        '/main/play/ear-training-tutorial',
        '/main/play/ear-training-timing-adjustment',
        '/main/play/video-lesson',
        '/main/play/lesson',
      ];
      const pathAllowed = allowedPathPrefixes.some((prefix) =>
        location.pathname === prefix || location.pathname.startsWith(prefix),
      );
      const fantasyLessonContextAllowed = baseHash === '#fantasy'
        && isFantasyRouteAllowedForLimitedUser({ search: location.search, hash });
      const fantasyPathLessonContextAllowed = location.pathname.startsWith('/main/play/fantasy')
        && isFantasyRouteAllowedForLimitedUser({ search: location.search, hash });
      if (!allowedForLimited.has(baseHash) && !pathAllowed && !fantasyLessonContextAllowed && !fantasyPathLessonContextAllowed) {
        window.location.replace(dashboardPath());
      }
    }
  }, [hash, isAdmin, isPremiumMember, location.pathname]);

  useAppIdlePrefetch({
    hash,
    pathname: location.pathname,
    isInitialized,
    user,
    profile,
    isPremiumMember,
  });

  if (!isInitialized) {
    return (
      <LoadingScreen
        progress={initProgress}
        message={
          initProgress < 0.3 ? (isEnglishCopy ? 'Initializing system...' : 'システムを初期化中...') :
          initProgress < 0.7 ? (isEnglishCopy ? 'Checking browser features...' : 'ブラウザ機能をチェック中...') :
          initProgress < 1.0 ? (isEnglishCopy ? 'Finishing preparation...' : '準備を完了中...') :
          (isEnglishCopy ? 'Almost ready...' : 'まもなく完了...')
        }
        error={initError}
        onRetry={retry}
      />
    );
  }

  if (authLoading) return <LoadingScreen compact />;

  if (!user || forceLogin) {
    return (
      <React.Suspense fallback={<LoadingScreen compact />}>
        <AuthLanding mode="login" />
        <ToastContainer />
      </React.Suspense>
    );
  }

  const adminHashBase = getHashBase(hash);
  if (adminHashBase.startsWith('#admin-')) {
    if (!isAdmin) {
      return <Navigate to="/main/dashboard" replace />;
    }
    return (
      <ErrorBoundary>
        <React.Suspense fallback={<LoadingScreen compact />}>
          <LazyAdminDashboard />
          <ToastContainer />
        </React.Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AppHashRedirect />
      <React.Suspense fallback={<LoadingScreen compact />}>
        <div
          className={cn(
            'game-container',
            'relative w-full h-screen overflow-hidden',
            'bg-gradient-game text-white',
            'font-sans antialiased',
          )}
        >
          {user && <ProfileWizard />}
          <MidiWarningModal />
          <Routes>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={renderDashboard()} />
            <Route path="lessons" element={<Navigate to="/main/courses" replace />} />
            <Route
              path="lessons/:lessonId"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <LessonDetailPage />
                </React.Suspense>
              }
            />
            <Route
              path="courses"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <CourseListPage />
                </React.Suspense>
              }
            />
            <Route
              path="courses/:courseId"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <CoursePage />
                </React.Suspense>
              }
            />
            <Route
              path="information"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <InformationPage />
                </React.Suspense>
              }
            />
            <Route
              path="achievements"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <AchievementsPage />
                </React.Suspense>
              }
            />
            <Route
              path="coaching"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <CoachingPage />
                </React.Suspense>
              }
            />
            <Route
              path="coaching-info"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <CoachingInfoPage />
                </React.Suspense>
              }
            />
            <Route
              path="pricing"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <PricingTable />
                </React.Suspense>
              }
            />
            <Route
              path="plan-comparison"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <PricingTable mode="view" />
                </React.Suspense>
              }
            />
            <Route
              path="account"
              element={
                <React.Suspense fallback={<LoadingScreen compact />}>
                  <AccountPage />
                </React.Suspense>
              }
            />
            <Route
              path="mypage"
              element={
                isFreeRank ? (
                  <Navigate to="/main/dashboard" replace />
                ) : (
                  <React.Suspense fallback={<LoadingScreen compact />}>
                    <MypagePage />
                  </React.Suspense>
                )
              }
            />
            <Route
              path="play/*"
              element={
                <GameRoutes
                  isPremiumMember={isPremiumMember}
                  renderDashboard={renderDashboard}
                />
              }
            />
            <Route path="*" element={<Navigate to="/main/dashboard" replace />} />
          </Routes>
          <ToastContainer />
        </div>
      </React.Suspense>
    </ErrorBoundary>
  );
};

export default AppShell;
