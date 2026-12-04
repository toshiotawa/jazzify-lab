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

export const isActiveCoachingEntitlement = (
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
  if (input.rank === 'coaching') return true;
  return isActiveCoachingEntitlement(input.coachingEntitlementState);
};

/** @deprecated Lesson-embedded coaching catalog; use canAccessCoaching for the dedicated page. */
export const canViewCoachingCourses = (input: {
  isAdmin?: boolean | null;
  country?: string | null;
  rank?: string | null;
  coachingEntitlementState?: string | null;
}): boolean => canAccessCoaching(input);

export const isMissingCoachingOnlyColumn = (message: string | null | undefined): boolean =>
  typeof message === 'string' && message.includes('coaching_only');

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
