import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';

export type LegacyMembershipRank =
  | 'free'
  | 'standard'
  | 'standard_global'
  | 'premium'
  | 'platinum'
  | 'black'
  | 'coaching';

export type MembershipTier = 'free' | 'premium';

export const normalizeMembershipTier = (
  rank: string | null | undefined,
): MembershipTier => {
  if (!rank) {
    return 'free';
  }

  return rank === 'free' ? 'free' : 'premium';
};

export const isPremiumTier = (rank: string | null | undefined): boolean => (
  normalizeMembershipTier(rank) === 'premium'
);

export const getMembershipLabel = (
  rank: string | null | undefined,
  locale: AppLocale,
): string => {
  if (rank === 'coaching') {
    return translate(locale, 'common', 'membership.coaching');
  }
  const tier = normalizeMembershipTier(rank);
  return translate(locale, 'common', tier === 'premium' ? 'membership.premium' : 'membership.free');
};
