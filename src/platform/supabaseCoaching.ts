import { getSupabaseClient, clearSupabaseCache } from '@/platform/supabaseClient';
import { requireUserId } from '@/platform/authHelpers';
import { isActiveCoachingEntitlement } from '@/utils/coachingAccess';

interface CoachingEntitlementLookup {
  failed: boolean;
  entitlementState: string | null;
}

export const fetchOwnCoachingEntitlementState = async (): Promise<CoachingEntitlementLookup> => {
  const supabase = getSupabaseClient();
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('coaching_subscriptions')
    .select('entitlement_state')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    return { failed: true, entitlementState: null };
  }

  const rows = data ?? [];
  const active = rows.find((row) => isActiveCoachingEntitlement(row.entitlement_state));
  return {
    failed: false,
    entitlementState: active?.entitlement_state ?? null,
  };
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
