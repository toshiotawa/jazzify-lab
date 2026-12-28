import { describe, expect, it } from 'vitest';
import { resolveCoachingTodayCardPresentation } from '@/utils/coachingTrial';

const freeUser = {
  entitlementFailed: false,
  canOpenCoaching: false,
  archiveLoaded: true,
  archive: false,
  progressLoaded: true,
  completedAt: null,
  introSeenAt: null,
  isAdmin: false,
  rank: 'free',
  coachingEntitlementState: null,
  isPremiumMember: false,
};

describe('coachingTrial', () => {
  it('lets never-subscribed free users take the trial and see intro slides once', () => {
    expect(resolveCoachingTodayCardPresentation(freeUser)).toEqual({
      kind: 'trial_before',
      showIntro: true,
    });
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        introSeenAt: '2026-12-28T00:00:00Z',
      }),
    ).toEqual({ kind: 'trial_before', showIntro: false });
  });

  it('blocks coaching subscribers, premium members, and archive users from intro slides', () => {
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        canOpenCoaching: true,
        rank: 'coaching',
        coachingEntitlementState: 'active',
        isPremiumMember: true,
      }),
    ).toEqual({ kind: 'subscribed', showIntro: false });
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        isPremiumMember: true,
        rank: 'premium',
      }),
    ).toEqual({ kind: 'trial_before', showIntro: false });
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        archive: true,
        coachingEntitlementState: 'expired',
      }),
    ).toEqual({ kind: 'archive', showIntro: false });
  });

  it('resolves the completed trial card', () => {
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        completedAt: '2026-12-28T00:00:00Z',
        introSeenAt: '2026-12-28T00:00:00Z',
      }),
    ).toEqual({ kind: 'trial_done', showIntro: false });
  });

  it('does not force intro slides or a trial-before card when a required fetch fails', () => {
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        entitlementFailed: true,
      }),
    ).toEqual({ kind: 'open', showIntro: false });
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        archiveLoaded: false,
      }),
    ).toEqual({ kind: 'open', showIntro: false });
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        progressLoaded: false,
      }),
    ).toEqual({ kind: 'open', showIntro: false });
  });

  it('keeps a completed trial visible from a local pending stamp after a progress fetch failure', () => {
    expect(
      resolveCoachingTodayCardPresentation({
        ...freeUser,
        progressLoaded: false,
        completedAt: 'pending',
        introSeenAt: 'pending',
      }),
    ).toEqual({ kind: 'trial_done', showIntro: false });
  });
});
