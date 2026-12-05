import {
  recordCoachingDayTaskClear,
  recordCoachingSlideEmbeddedTaskClear,
} from '@/platform/supabaseCoachingHub';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import {
  coachingReturnHash,
  isCoachingTaskReturn,
  resolveCoachingSlideEmbeddedReturn,
  type CoachingSlideEmbeddedReturnContext,
} from '@/utils/coachingTaskLaunch';

export const resolveCoachingTaskIdFromLocation = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  return isCoachingTaskReturn(window.location.search, window.location.hash);
};

export const resolveCoachingSlideEmbeddedFromLocation =
  (): CoachingSlideEmbeddedReturnContext | null => {
    if (typeof window === 'undefined') {
      return null;
    }
    return resolveCoachingSlideEmbeddedReturn(window.location.search, window.location.hash);
  };

export const isCoachingGameplayContext = (): boolean =>
  resolveCoachingSlideEmbeddedFromLocation() !== null ||
  resolveCoachingTaskIdFromLocation() !== null;

export const reportCoachingTaskClearIfNeeded = async (rank: string): Promise<boolean> => {
  const embedded = resolveCoachingSlideEmbeddedFromLocation();
  if (embedded) {
    await recordCoachingSlideEmbeddedTaskClear(
      embedded.slideId,
      embedded.blockId,
      embedded.coachingTaskId,
      rank,
    );
    return true;
  }
  const taskId = resolveCoachingTaskIdFromLocation();
  if (!taskId) {
    return false;
  }
  await recordCoachingDayTaskClear(taskId, rank);
  return true;
};

export const navigateAfterCoachingTaskClear = (): void => {
  const embedded = resolveCoachingSlideEmbeddedFromLocation();
  window.location.hash = coachingReturnHash(embedded);
};

export const shouldReturnToCoachingHub = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = getAppRouteSearchParams(window.location);
  const returnTo = params.get('returnTo');
  return (
    returnTo === 'coaching' ||
    returnTo === 'coaching-slide' ||
    isCoachingGameplayContext()
  );
};

export const exitGameplayToCoachingOr = (fallback: () => void): void => {
  if (shouldReturnToCoachingHub()) {
    navigateAfterCoachingTaskClear();
    return;
  }
  fallback();
};