const JAPAN_COUNTRY_CODES = new Set(['JP', 'JPN', 'JAPAN']);

const COACHING_ACTIVE_ENTITLEMENT_STATES = [
  'active',
  'payment_issue_with_access',
  'cancelled_but_active_until_end',
] as const;

type CoachingActiveEntitlementState = (typeof COACHING_ACTIVE_ENTITLEMENT_STATES)[number];

export const isJapanResidentCountry = (country: string | null | undefined): boolean => {
  const normalized = country?.trim().toUpperCase();
  if (!normalized) return false;
  return JAPAN_COUNTRY_CODES.has(normalized);
};

/**
 * Coaching checkout requires both a Japan profile country and a Japan geo header.
 * English UI does not block this. Premium checkout keeps using isJapanStripeEligible.
 */
export const isJapanCoachingPurchaseEligible = (input: {
  country?: string | null;
  geoCountry?: string | null;
}): boolean => isJapanResidentCountry(input.country) && isJapanResidentCountry(input.geoCountry);

const isActiveCoachingEntitlement = (
  entitlementState: string | null | undefined,
): entitlementState is CoachingActiveEntitlementState =>
  entitlementState === 'active' ||
  entitlementState === 'payment_issue_with_access' ||
  entitlementState === 'cancelled_but_active_until_end';

export const canAccessCoaching = (input: {
  isAdmin?: boolean | null;
  rank?: string | null;
  coachingEntitlementState?: string | null;
}): boolean => {
  if (input.isAdmin === true) return true;
  if (input.coachingEntitlementState == null) return input.rank === 'coaching';
  return isActiveCoachingEntitlement(input.coachingEntitlementState);
};

export type CoachingSlideAudience = 'admins_only' | 'subscribers';

/** コース個別設定（NULL は全体設定を継承）→ 全体設定 → 'admins_only' の順で有効な公開範囲を決める。 */
export const resolveCourseEffectiveAudience = (input: {
  courseAudience?: CoachingSlideAudience | null;
  globalAudience?: CoachingSlideAudience | null;
}): CoachingSlideAudience => input.courseAudience ?? input.globalAudience ?? 'admins_only';

/** 公開中コースのうち 1 件でも有効 audience が `subscribers` なら `subscribers`。 */
export const resolveCatalogEffectiveAudience = (input: {
  courses: ReadonlyArray<{
    isPublished: boolean;
    audience?: CoachingSlideAudience | null;
  }>;
  globalAudience?: CoachingSlideAudience | null;
}): CoachingSlideAudience =>
  input.courses.some(
    (course) =>
      course.isPublished &&
      resolveCourseEffectiveAudience({
        courseAudience: course.audience,
        globalAudience: input.globalAudience,
      }) === 'subscribers',
  )
    ? 'subscribers'
    : 'admins_only';

/** コーチングへの遷移。`admins_only` のあいだは管理者だけ。`subscribers` で現状の公開に戻す。 */
export const canShowCoachingMenu = (input: {
  isAdmin?: boolean | null;
  audience?: CoachingSlideAudience | null;
}): boolean => {
  if (input.isAdmin === true) return true;
  return input.audience === 'subscribers';
};

/** 起動時モーダル。DB の enabled が true で、コーチングを開けるときだけ出す。 */
export const shouldShowCoachingLaunchModal = (input: {
  enabled: boolean;
  canOpenCoaching: boolean;
  alreadyShown: boolean;
}): boolean => input.enabled && input.canOpenCoaching && !input.alreadyShown;

/** @deprecated Lesson-embedded coaching catalog; use canAccessCoaching for the dedicated page. */
export const canViewCoachingCourses = (input: {
  isAdmin?: boolean | null;
  country?: string | null;
  rank?: string | null;
  coachingEntitlementState?: string | null;
}): boolean => canAccessCoaching(input);

export const isMissingCoachingOnlyColumn = (message: string | null | undefined): boolean =>
  typeof message === 'string' && message.includes('coaching_only');

interface PostgrestErrorLike {
  code?: string | null;
  message?: string | null;
}

export const isMissingSlideAudienceColumn = (error: PostgrestErrorLike | null | undefined): boolean =>
  !!error &&
  (error.code === '42703' ||
    (typeof error.message === 'string' && error.message.includes('audience')));

export const isMissingRpcFunction = (
  error: PostgrestErrorLike | null | undefined,
  functionName: string,
): boolean =>
  !!error &&
  (error.code === 'PGRST202' ||
    error.code === '42883' ||
    (typeof error.message === 'string' && error.message.includes(functionName)));

export const partitionCoachingCourses = <T extends { coaching_only?: boolean | null }>(
  courses: readonly T[],
): { coaching: T[]; regular: T[] } => {
  const coaching: T[] = [];
  const regular: T[] = [];
  for (const course of courses) {
    if (course.coaching_only === true) {
      coaching.push(course);
    } else {
      regular.push(course);
    }
  }
  return { coaching, regular };
};

export const shouldShowForceClear = (input: {
  coachingOnly: boolean;
  alreadyCompleted: boolean;
}): boolean => input.coachingOnly && !input.alreadyCompleted;
