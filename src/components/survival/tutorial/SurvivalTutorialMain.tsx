import React, { useCallback, useMemo, useRef } from 'react';

import { useAuthStore } from '@/stores/authStore';
import { updateLessonRequirementProgress } from '@/platform/supabaseLessonRequirements';
import type { ClearConditions } from '@/types';

import { getAppRouteSearchParams } from '@/utils/appPaths';

import { buildReturnFromAssignmentHash } from '@/utils/lessonNavigation';
import {
  exitGameplayToCoachingOr,
  reportCoachingTaskClearIfNeeded,
} from '@/utils/coachingTaskClearBridge';
import { recordAssignmentStartFireAndForget } from '@/utils/analytics/assignmentStarts';
import { SurvivalLessonTutorialExperience } from './SurvivalLessonTutorialExperience';

function parseRouteParams(): Record<string, string> {
  return Object.fromEntries(getAppRouteSearchParams(window.location));
}

const SurvivalTutorialMain: React.FC = () => {
  const profile = useAuthStore((s) => s.profile);
  const params = useMemo(() => parseRouteParams(), []);

  const lessonId = params.lessonId ?? '';
  const lessonSongId = params.lessonSongId ?? '';
  const scriptId = params.scriptId ?? 'onboarding-v1';
  const clearedThisSessionRef = useRef(false);
  const assignmentStartRecordedRef = useRef(false);
  const clearConditions: ClearConditions = useMemo(() => {
    try {
      return JSON.parse(params.clearConditions ?? '{"count":1,"rank":"S"}') as ClearConditions;
    } catch {
      return { count: 1, rank: 'S' };
    }
  }, [params.clearConditions]);

  const handleTutorialCompleted = useCallback(async () => {
    try {
      const coachingCleared = await reportCoachingTaskClearIfNeeded(clearConditions.rank ?? 'S');
      if (coachingCleared) {
        clearedThisSessionRef.current = true;
        return;
      }
      if (!profile || !lessonId || !lessonSongId) return;
      const completed = await updateLessonRequirementProgress(
        lessonId,
        lessonSongId,
        clearConditions.rank ?? 'S',
        clearConditions,
        { sourceType: 'survival', lessonSongId },
      );
      if (completed) {
        clearedThisSessionRef.current = true;
      }
    } catch {
      /* ignore */
    }
  }, [profile, lessonId, lessonSongId, clearConditions]);

  const handleExit = useCallback(() => {
    exitGameplayToCoachingOr(() => {
      window.location.hash = buildReturnFromAssignmentHash({
        lessonId: lessonId || null,
        justClearedLessonSongId: clearedThisSessionRef.current ? lessonSongId : undefined,
      });
    });
  }, [lessonId, lessonSongId]);

  const handlePlayable = useCallback(() => {
    if (assignmentStartRecordedRef.current || !profile?.id || !lessonId || !lessonSongId) {
      return;
    }
    assignmentStartRecordedRef.current = true;
    recordAssignmentStartFireAndForget(profile.id, {
      lessonId,
      lessonSongId,
      isPractice: false,
    });
  }, [profile?.id, lessonId, lessonSongId]);

  return (
    <SurvivalLessonTutorialExperience
      scriptId={scriptId}
      embeddedFullHeight
      showSkip={false}
      onPlayable={handlePlayable}
      onLessonTutorialCompleted={handleTutorialCompleted}
      onExit={handleExit}
    />
  );
};

export default SurvivalTutorialMain;
