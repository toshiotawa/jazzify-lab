import { getSupabaseClient, clearSupabaseCache } from '@/platform/supabaseClient';

interface CoachingEntitlementLookup {
  failed: boolean;
  entitlementState: string | null;
}

export const fetchOwnCoachingEntitlementState = async (): Promise<CoachingEntitlementLookup> => {
  const { data, error } = await getSupabaseClient().rpc('fetch_own_coaching_entitlement');
  if (error || typeof data !== 'string') {
    return { failed: true, entitlementState: null };
  }
  return { failed: false, entitlementState: data };
};

const isForceClearResult = (value: unknown): value is { ok: boolean } => {
  if (typeof value !== 'object' || value === null || !('ok' in value)) {
    return false;
  }
  return typeof value.ok === 'boolean';
};

export const forceClearCoachingLesson = async (
  targetUserId: string,
  lessonId: string,
): Promise<void> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('force_clear_coaching_lesson', {
    p_target_user_id: targetUserId,
    p_lesson_id: lessonId,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!isForceClearResult(data) || data.ok !== true) {
    throw new Error('not allowed');
  }
  clearSupabaseCache();
};
