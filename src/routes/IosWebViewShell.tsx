import React from 'react';
import LoadingScreen from '@/components/ui/LoadingScreen';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import { getIOSMode, getIOSParam, isIOSWebView } from '@/utils/iosbridge';

const loadFantasyMain = () => import('@/components/fantasy/FantasyMain');
const loadFantasyGameScreen = () => import('@/components/fantasy/FantasyGameScreen');
const loadSurvivalMain = () => import('@/components/survival/SurvivalMain');
const loadSurvivalTutorialMain = () =>
  import('@/components/survival/tutorial/SurvivalTutorialMain');
const loadEarTrainingMain = () => import('@/components/earTraining/EarTrainingMain');
const loadEarTrainingTutorialMain = () =>
  import('@/components/earTraining/tutorial/EarTrainingTutorialMain');
const loadEarTrainingTimingAdjustmentMain = () =>
  import('@/components/earTraining/tutorial/EarTrainingTimingAdjustmentMain');
const loadBalloonRushMain = () => import('@/components/balloonRush/BalloonRushMain');
const loadDefenseMain = () => import('@/components/defense/DefenseMain');
const loadDefenseTutorialMain = () =>
  import('@/components/defense/tutorial/DefenseTutorialMain');
const loadVideoLessonMain = () => import('@/components/videoLesson/VideoLessonMain');
const loadLessonDetailPage = () => import('@/components/lesson/LessonDetailPage');

type ModuleLoader = () => Promise<unknown>;

const resolveHashBase = (hash: string): string => hash.split('?')[0].replace('#', '');

const resolveHashModuleLoaders = (hashBase: string): readonly ModuleLoader[] => {
  switch (hashBase) {
    case 'survival-lesson':
    case 'survival':
      return [loadSurvivalMain];
    case 'survival-tutorial-lesson':
      return [loadSurvivalTutorialMain];
    case 'balloon-rush-lesson':
      return [loadBalloonRushMain];
    case 'video-lesson':
      return [loadVideoLessonMain];
    case 'ear-training-lesson':
      return [loadEarTrainingMain];
    case 'ear-training-tutorial-lesson':
      return [loadEarTrainingTutorialMain];
    case 'ear-training-timing-adjustment':
      return [loadEarTrainingTimingAdjustmentMain];
    case 'fantasy':
      return [loadFantasyMain, loadFantasyGameScreen];
    case 'defense-tutorial-lesson':
      return [loadDefenseTutorialMain];
    case 'defense-lesson':
      return [loadDefenseMain];
    default:
      return [];
  }
};

const resolveIosTargetModuleLoaders = (
  iosMode: string | null,
  hash: string,
): readonly ModuleLoader[] => {
  const effectiveMode = iosMode ?? 'web-page';
  switch (effectiveMode) {
    case 'demo-lp':
    case 'survival':
      return [loadSurvivalMain];
    case 'fantasy':
      return [loadFantasyMain, loadFantasyGameScreen];
    case 'ear-training-lesson':
      return [loadEarTrainingMain];
    case 'lesson-detail':
      return [loadLessonDetailPage];
    case 'web-page':
      return resolveHashModuleLoaders(resolveHashBase(hash));
    default:
      return [];
  }
};

/** iOS WebView 起動時に現在のモード/ハッシュに対応する遅延チャンクを先行プリフェッチする */
export const prefetchIosWebViewTargetModules = (): void => {
  if (!isIOSWebView()) {
    return;
  }
  const hash = typeof window !== 'undefined' ? window.location.hash : '';
  const loaders = resolveIosTargetModuleLoaders(getIOSMode(), hash);
  for (const loadModule of loaders) {
    void loadModule().catch(() => {});
  }
};

const LazyFantasyMain = React.lazy(loadFantasyMain);
const LazySurvivalMain = React.lazy(loadSurvivalMain);
const LazySurvivalTutorialMain = React.lazy(loadSurvivalTutorialMain);
const LazyEarTrainingMain = React.lazy(loadEarTrainingMain);
const LazyEarTrainingTutorialMain = React.lazy(loadEarTrainingTutorialMain);
const LazyEarTrainingTimingAdjustmentMain = React.lazy(loadEarTrainingTimingAdjustmentMain);
const LazyBalloonRushMain = React.lazy(loadBalloonRushMain);
const LazyDefenseMain = React.lazy(loadDefenseMain);
const LazyDefenseTutorialMain = React.lazy(loadDefenseTutorialMain);
const LazyVideoLessonMain = React.lazy(loadVideoLessonMain);
const LazyLessonDetailPage = React.lazy(loadLessonDetailPage);

const IosWebViewShell: React.FC = () => {
  if (!isIOSWebView()) {
    return null;
  }

  const resolveHashRoute = (): React.ReactNode => {
    const hashBase = resolveHashBase(window.location.hash);
    switch (hashBase) {
      case 'survival-lesson':
        return <LazySurvivalMain lessonMode />;
      case 'survival-tutorial-lesson':
        return <LazySurvivalTutorialMain />;
      case 'balloon-rush-lesson':
        return (
          <React.Suspense fallback={<LoadingScreen />}>
            <LazyBalloonRushMain />
          </React.Suspense>
        );
      case 'video-lesson':
        return (
          <React.Suspense fallback={<LoadingScreen />}>
            <LazyVideoLessonMain />
          </React.Suspense>
        );
      case 'ear-training-lesson':
        return <LazyEarTrainingMain />;
      case 'ear-training-tutorial-lesson':
        return <LazyEarTrainingTutorialMain />;
      case 'ear-training-timing-adjustment':
        return <LazyEarTrainingTimingAdjustmentMain />;
      case 'fantasy':
        return <LazyFantasyMain />;
      case 'survival':
        return <LazySurvivalMain />;
      case 'defense-tutorial-lesson':
        return (
          <React.Suspense fallback={<LoadingScreen />}>
            <LazyDefenseTutorialMain />
          </React.Suspense>
        );
      case 'defense-lesson':
        return (
          <React.Suspense fallback={<LoadingScreen />}>
            <LazyDefenseMain />
          </React.Suspense>
        );
      default:
        return <LoadingScreen />;
    }
  };

  const iosMode = getIOSMode();
  const effectiveMode = iosMode ?? 'web-page';
  let iosContent: React.ReactNode;

  switch (effectiveMode) {
    case 'demo-lp':
      iosContent = (
        <React.Suspense fallback={<LoadingScreen />}>
          <LazySurvivalMain demoMode />
        </React.Suspense>
      );
      break;
    case 'fantasy': {
      const stageParam = getIOSParam('stage');
      iosContent = (
        <React.Suspense fallback={<LoadingScreen />}>
          <LazyFantasyMain initialStage={stageParam ?? undefined} />
        </React.Suspense>
      );
      break;
    }
    case 'survival':
      iosContent = (
        <React.Suspense fallback={<LoadingScreen />}>
          <LazySurvivalMain />
        </React.Suspense>
      );
      break;
    case 'ear-training-lesson':
      iosContent = (
        <React.Suspense fallback={<LoadingScreen />}>
          <LazyEarTrainingMain />
        </React.Suspense>
      );
      break;
    case 'lesson-detail':
      iosContent = (
        <React.Suspense fallback={<LoadingScreen />}>
          <LazyLessonDetailPage />
        </React.Suspense>
      );
      break;
    case 'web-page':
      iosContent = (
        <React.Suspense fallback={<LoadingScreen />}>
          {resolveHashRoute()}
        </React.Suspense>
      );
      break;
    default:
      iosContent = <LoadingScreen />;
      break;
  }

  return (
    <ErrorBoundary>
      <div className="game-container relative w-full h-screen overflow-hidden bg-gradient-game text-white font-sans antialiased">
        {iosContent}
      </div>
    </ErrorBoundary>
  );
};

export default IosWebViewShell;
