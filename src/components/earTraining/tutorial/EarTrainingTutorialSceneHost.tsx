import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { AppLocale } from '@/i18n/locales';
import { translate } from '@/i18n';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

import type { SurvivalCharacterRow } from '@/platform/supabaseSurvival';
import type { EarTrainingStage } from '@/types';

import { resolveTutorialContentStage } from './buildTutorialStageFromContent';
import { dialogueRequiresTapBeforeOsmd } from './earTrainingTutorialDialogueAdvance';
import { EarTrainingTutorialDialogueScene } from './EarTrainingTutorialDialogueScene';
import {
  resolveTutorialOsmdDrumLoopUrl,
  type EarTrainingTutorialOsmdSceneResult,
  type EarTrainingTutorialScene,
  type EarTrainingTutorialScriptPayload,
} from './earTrainingTutorialScriptTypes';
import type { EarTrainingTutorialBindings } from './earTrainingTutorialBindings';
import type { EarTrainingTutorialTimingReturnContext } from './earTrainingTutorialSceneConfig';

const EarTrainingChordVoicingScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingChordVoicingScreen'),
);
const EarTrainingChordQuizScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingChordQuizScreen'),
);
const EarTrainingChordOSMDScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingChordOSMDScreen'),
);
const EarTrainingAdlibScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingAdlibScreen'),
);
const EarTrainingPhrasePairAdlibScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingPhrasePairAdlibScreen'),
);
const EarTrainingAdlibCallResponseScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingAdlibCallResponseScreen'),
);

interface EarTrainingTutorialSceneHostProps {
  script: EarTrainingTutorialScriptPayload;
  scene: EarTrainingTutorialScene;
  sceneIndex: number;
  enemy: SurvivalCharacterRow | null;
  bindings: EarTrainingTutorialBindings;
  isEnglishCopy: boolean;
  timingReturnContext?: EarTrainingTutorialTimingReturnContext;
  onSceneComplete: (result?: EarTrainingTutorialOsmdSceneResult) => void;
}

export const EarTrainingTutorialSceneHost: React.FC<EarTrainingTutorialSceneHostProps> = ({
  script,
  scene,
  sceneIndex,
  enemy,
  bindings,
  isEnglishCopy,
  timingReturnContext,
  onSceneComplete,
}) => {
  const completedRef = useRef(false);

  const completeOnce = useCallback((result?: EarTrainingTutorialOsmdSceneResult) => {
    if (completedRef.current) {
      return;
    }
    completedRef.current = true;
    bindings.setCharacterText('');
    onSceneComplete(result);
  }, [bindings, onSceneComplete]);

  useEffect(() => {
    completedRef.current = false;
    bindings.setCharacterText('');
  }, [bindings]);

  const drumLoopUrl = script.audioTracks?.drum_loop?.url ?? '';

  const stage: EarTrainingStage | null = useMemo(() => {
    if (scene.type === 'dialogue_only' || scene.type === 'finish') {
      return null;
    }
    const built = resolveTutorialContentStage(script.content, scene.contentRef, isEnglishCopy);
    if (bindings.ui.keyboardHintsDefault) {
      built.show_keyboard_hints_in_battle = true;
    }
    return built;
  }, [bindings.ui.keyboardHintsDefault, scene, script.content]);

  if (scene.type === 'dialogue_only') {
    const nextScene = script.scenes[sceneIndex + 1] ?? null;
    const requireTapOnLastLine = dialogueRequiresTapBeforeOsmd(nextScene);
    return (
      <EarTrainingTutorialDialogueScene
        scene={scene}
        bindings={bindings}
        drumLoopUrl={drumLoopUrl}
        requireTapOnLastLine={requireTapOnLastLine}
        onComplete={completeOnce}
      />
    );
  }

  if (scene.type === 'finish') {
    return null;
  }

  if (!stage) {
    return null;
  }

  if (scene.type === 'chord_voicing_self_paced') {
    return (
      <React.Suspense fallback={null}>
        <EarTrainingChordVoicingScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
          }}
        />
      </React.Suspense>
    );
  }

  if (scene.type === 'chord_quiz') {
    return (
      <React.Suspense fallback={null}>
        <EarTrainingChordQuizScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
          }}
        />
      </React.Suspense>
    );
  }

  if (scene.type === 'chord_osmd') {
    const osmdDrumLoopUrl = resolveTutorialOsmdDrumLoopUrl(script.content, scene.contentRef);
    return (
      <React.Suspense fallback={null}>
        <EarTrainingChordOSMDScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
            drumLoopUrl: osmdDrumLoopUrl,
            timingReturnContext,
          }}
        />
      </React.Suspense>
    );
  }

  if (scene.type === 'adlib_call_response') {
    const osmdDrumLoopUrl = resolveTutorialOsmdDrumLoopUrl(script.content, scene.contentRef);
    return (
      <React.Suspense fallback={null}>
        <EarTrainingAdlibCallResponseScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
            drumLoopUrl: osmdDrumLoopUrl,
            timingReturnContext,
          }}
        />
      </React.Suspense>
    );
  }

  if (scene.type === 'adlib') {
    return (
      <React.Suspense fallback={null}>
        <EarTrainingAdlibScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
          }}
        />
      </React.Suspense>
    );
  }

  if (scene.type === 'phrase_pair_adlib') {
    return (
      <React.Suspense fallback={null}>
        <EarTrainingPhrasePairAdlibScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
          }}
        />
      </React.Suspense>
    );
  }

  if (scene.type === 'composite') {
    return (
      <React.Suspense fallback={null}>
        <EarTrainingChordVoicingScreen
          stage={stage}
          enemy={enemy}
          lessonContext={null}
          initialPracticeMode={false}
          onLessonStageClear={async () => undefined}
          onBack={() => bindings.onExit()}
          tutorial={{
            scene,
            bindings,
            onSceneComplete: completeOnce,
          }}
        />
      </React.Suspense>
    );
  }

  return null;
};

export const showTutorialFinishCta = (
  script: EarTrainingTutorialScriptPayload,
  scene: EarTrainingTutorialScene,
): boolean => scene.type === 'finish' && (script.finish?.showCta ?? true);

export const tutorialFinishCtaLabel = (isEnglishCopyOrLocale: boolean | AppLocale): string => {
  const locale: AppLocale = typeof isEnglishCopyOrLocale === 'boolean'
    ? resolveFallbackAppLocale(isEnglishCopyOrLocale)
    : isEnglishCopyOrLocale;
  return translate(locale, 'game', 'tutorial.complete');
};
