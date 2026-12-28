import { canAccessCoaching } from '@/utils/coachingAccess';

export type CoachingTodayCardKind =
  | 'subscribed'
  | 'trial_before'
  | 'trial_done'
  | 'archive'
  | 'open';

interface CoachingTrialEligibilityInput {
  isAdmin?: boolean | null;
  rank?: string | null;
  coachingEntitlementState?: string | null;
  isPremiumMember: boolean;
  archive: boolean;
}

interface CoachingTodayCardPresentation {
  kind: CoachingTodayCardKind;
  showIntro: boolean;
}

interface CoachingTodayCardPresentationInput {
  entitlementFailed: boolean;
  canOpenCoaching: boolean;
  archiveLoaded: boolean;
  archive: boolean;
  progressLoaded: boolean;
  completedAt: string | null;
  introSeenAt: string | null;
  isAdmin?: boolean | null;
  rank?: string | null;
  coachingEntitlementState?: string | null;
  isPremiumMember: boolean;
}

const isCoachingTrialEligible = (input: CoachingTrialEligibilityInput): boolean => {
  if (input.archive) {
    return false;
  }
  return !canAccessCoaching({
    isAdmin: input.isAdmin,
    rank: input.rank,
    coachingEntitlementState: input.coachingEntitlementState,
  });
};

const shouldShowCoachingIntroSlides = (input: {
  eligible: boolean;
  isPremiumMember: boolean;
  introSeenAt: string | null;
}): boolean => input.eligible && !input.isPremiumMember && input.introSeenAt == null;

const resolveCoachingTodayCardKind = (input: {
  canOpenCoaching: boolean;
  archive: boolean;
  completedAt: string | null;
}): CoachingTodayCardKind => {
  if (input.canOpenCoaching) {
    return 'subscribed';
  }
  if (input.archive) {
    return 'archive';
  }
  if (input.completedAt != null) {
    return 'trial_done';
  }
  return 'trial_before';
};

export const resolveCoachingTodayCardPresentation = (
  input: CoachingTodayCardPresentationInput,
): CoachingTodayCardPresentation => {
  if (input.entitlementFailed) {
    return { kind: 'open', showIntro: false };
  }
  if (input.canOpenCoaching) {
    return { kind: 'subscribed', showIntro: false };
  }
  if (!input.archiveLoaded || !input.progressLoaded) {
    return {
      kind: input.completedAt != null ? 'trial_done' : 'open',
      showIntro: false,
    };
  }
  return {
    kind: resolveCoachingTodayCardKind({
      canOpenCoaching: false,
      archive: input.archive,
      completedAt: input.completedAt,
    }),
    showIntro: shouldShowCoachingIntroSlides({
      eligible: isCoachingTrialEligible({
        isAdmin: input.isAdmin,
        rank: input.rank,
        coachingEntitlementState: input.coachingEntitlementState,
        isPremiumMember: input.isPremiumMember,
        archive: input.archive,
      }),
      isPremiumMember: input.isPremiumMember,
      introSeenAt: input.introSeenAt,
    }),
  };
};
