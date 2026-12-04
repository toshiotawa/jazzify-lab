import { recordCoachingDayTaskClear } from '@/platform/supabaseCoachingHub';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { coachingReturnHash, isCoachingTaskReturn } from '@/utils/coachingTaskLaunch';

export const resolveCoachingTaskIdFromLocation = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  return isCoachingTaskReturn(window.location.search, window.location.hash);
};

export const reportCoachingTaskClearIfNeeded = async (rank: string): Promise<boolean> => {
  const taskId = resolveCoachingTaskIdFromLocation();
  if (!taskId) {
    return false;
  }
  await recordCoachingDayTaskClear(taskId, rank);
  return true;
};

export const navigateAfterCoachingTaskClear = (): void => {
  window.location.hash = coachingReturnHash();
};

export const shouldReturnToCoachingHub = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = getAppRouteSearchParams(window.location);
  return params.get('returnTo') === 'coaching' || resolveCoachingTaskIdFromLocation() !== null;
};

export const exitGameplayToCoachingOr = (fallback: () => void): void => {
  if (shouldReturnToCoachingHub()) {
    navigateAfterCoachingTaskClear();
    return;
  }
  fallback();
};