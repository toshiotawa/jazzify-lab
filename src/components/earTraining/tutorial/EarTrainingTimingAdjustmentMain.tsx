import React, { useCallback, useEffect, useMemo, useRef } from 'react';

import { useAuthStore } from '@/stores/authStore';
import { updateLessonRequirementProgress } from '@/platform/supabaseLessonRequirements';
import type { ClearConditions } from '@/types';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { buildReturnFromAssignmentHash } from '@/utils/lessonNavigation';
import {
  COACHING_TRIAL_RETURN_HASH,
  parseEarTrainingTimingAdjustmentReturnHash,
  type EarTrainingTimingAdjustmentEntry,
} from '@/utils/earTrainingTimingAdjustmentLaunch';
import { recordAssignmentStartFireAndForget } from '@/utils/analytics/assignmentStarts';
import { persistCoachingTrialEvent } from '@/platform/coachingTrialProgress';

import { EarTrainingTimingAdjustmentExperience } from './EarTrainingTimingAdjustmentExperience';
import { markAudioUserInteraction } from '@/utils/MidiController';
import { unlockEarTrainingPhraseAudioContext } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import { unlockTutorialAudio } from '@/components/survival/tutorial/tutorialAudioUnlock';
import { useNavigateAppHash } from '@/hooks/useNavigateAppHash';

function parseRouteParams(): Record<string, string> {
  return Object.fromEntries(getAppRouteSearchParams(window.location));
}

const EarTrainingTimingAdjustmentMain: React.FC = () => {
  const profile = useAuthStore((s) => s.profile);
  const navigateAppHash = useNavigateAppHash();
  const params = useMemo(() => parseRouteParams(), []);

  const entry: EarTrainingTimingAdjustmentEntry =
    params.entry === 'settings' ? 'settings' : params.entry === 'trial' ? 'trial' : 'quest';
  const lessonId = params.lessonId ?? '';
  const lessonSongId = params.lessonSongId ?? '';
  const clearedThisSessionRef = useRef(false);
  const assignmentStartRecordedRef = useRef(false);
  const clearConditions: ClearConditions = useMemo(() => {
    try {
      return JSON.parse(params.clearConditions ?? '{"count":1,"rank":"S"}') as ClearConditions;
    } catch {
      return { count: 1, rank: 'S' };
    }
  }, [params.clearConditions]);

  useEffect(() => {
    if (entry !== 'quest' || !profile?.id || !lessonId || !lessonSongId) {
      return;
    }
    if (assignmentStartRecordedRef.current) {
      return;
    }
    assignmentStartRecordedRef.current = true;
    recordAssignmentStartFireAndForget(profile.id, {
      lessonId,
      lessonSongId,
      isPractice: false,
    });
  }, [entry, profile?.id, lessonId, lessonSongId]);

  const handleQuestCompleted = useCallback(async () => {
    if (entry === 'trial') {
      if (!profile?.id) {
        return;
      }
      try {
        await persistCoachingTrialEvent(profile.id, 'completed');
        clearedThisSessionRef.current = true;
      } catch {
        /* keep the return path even if progress cannot be saved */
      }
      return;
    }
    if (entry !== 'quest' || !profile || !lessonId || !lessonSongId) return;
    try {
      const completed = await updateLessonRequirementProgress(
        lessonId,
        lessonSongId,
        clearConditions.rank ?? 'S',
        clearConditions,
        { sourceType: 'ear_training', lessonSongId },
      );
      if (completed) {
        clearedThisSessionRef.current = true;
      }
    } catch {
      /* ignore */
    }
  }, [clearConditions, entry, lessonId, lessonSongId, profile]);

  const handleExit = useCallback(() => {
    markAudioUserInteraction();
    unlockEarTrainingPhraseAudioContext();
    void unlockTutorialAudio();
    if (entry === 'settings') {
      const searchParams = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value) {
          searchParams.set(key, value);
        }
      }
      const returnHash = parseEarTrainingTimingAdjustmentReturnHash(searchParams);
      if (returnHash) {
        navigateAppHash(returnHash);
        return;
      }
    }
    if (entry === 'trial') {
      navigateAppHash(COACHING_TRIAL_RETURN_HASH);
      return;
    }
    window.location.hash = buildReturnFromAssignmentHash({
      lessonId: lessonId || null,
      justClearedLessonSongId: clearedThisSessionRef.current ? lessonSongId : undefined,
    });
  }, [entry, lessonId, lessonSongId, navigateAppHash, params]);

  return (
    <EarTrainingTimingAdjustmentExperience
      entry={entry}
      lessonId={lessonId}
      lessonSongId={lessonSongId}
      embeddedFullHeight
      onQuestCompleted={entry === 'quest' || entry === 'trial' ? handleQuestCompleted : undefined}
      onExit={handleExit}
    />
  );
};

export default EarTrainingTimingAdjustmentMain;
