import { getSupabaseClient, clearSupabaseCache } from '@/platform/supabaseClient';
import { requireUserId } from '@/platform/authHelpers';
import { isActiveCoachingEntitlement } from '@/utils/coachingAccess';

interface CoachingEntitlementLookup {
  failed: boolean;
  entitlementState: string | null;
}

interface AdminLessonRequirementProgressRow {
  lesson_song_id: string | null;
  is_completed: boolean;
  clear_source: string;
}

export const fetchOwnCoachingEntitlementState = async (): Promise<CoachingEntitlementLookup> => {
  const supabase = getSupabaseClient();
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('coaching_subscriptions')
    .select('entitlement_state')
    .eq('user_id', userId)
    .limit(5);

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

export const forceClearLessonRequirement = async (
  targetUserId: string,
  lessonSongId: string,
): Promise<void> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('force_clear_lesson_requirement', {
    p_target_user_id: targetUserId,
    p_lesson_song_id: lessonSongId,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!isForceClearResult(data) || data.ok !== true) {
    throw new Error('not allowed');
  }
  clearSupabaseCache();
};

export const fetchAdminLessonRequirementProgress = async (
  targetUserId: string,
  lessonId: string,
): Promise<AdminLessonRequirementProgressRow[]> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('admin_lesson_requirement_progress', {
    p_target_user_id: targetUserId,
    p_lesson_id: lessonId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as AdminLessonRequirementProgressRow[];
};
