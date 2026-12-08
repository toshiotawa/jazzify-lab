import {
  canShowCoachingMenu,
  shouldShowCoachingLaunchModal,
  canViewCoachingCourses,
  isMissingCoachingOnlyColumn,
  isMissingRpcFunction,
  isMissingSlideAudienceColumn,  isJapanCoachingPurchaseEligible,
  isJapanResidentCountry,
  partitionCoachingCourses,
  resolveCatalogEffectiveAudience,
  resolveCourseEffectiveAudience,
  shouldShowForceClear,
} from '@/utils/coachingAccess';
import { isJapanCoachingPurchaseEligible as isServerJapanCoachingPurchaseEligible } from '../../netlify/functions/lib/stripeBilling';

describe('coaching Japan access', () => {
  it('accepts JP country codes and rejects empty or overseas countries', () => {
    expect(isJapanResidentCountry('jp')).toBe(true);
    expect(isJapanResidentCountry(' JPN ')).toBe(true);
    expect(isJapanResidentCountry('Japan')).toBe(true);
    expect(isJapanResidentCountry('')).toBe(false);
    expect(isJapanResidentCountry(null)).toBe(false);
    expect(isJapanResidentCountry('US')).toBe(false);
  });

  it('requires both profile country and purchase geo to be Japan', () => {
    expect(isJapanCoachingPurchaseEligible({ country: 'JP', geoCountry: 'JP' })).toBe(true);
    expect(isJapanCoachingPurchaseEligible({ country: 'Japan', geoCountry: 'jpn' })).toBe(true);
    expect(isJapanCoachingPurchaseEligible({ country: 'JP', geoCountry: 'US' })).toBe(false);
    expect(isJapanCoachingPurchaseEligible({ country: 'US', geoCountry: 'JP' })).toBe(false);
    expect(isJapanCoachingPurchaseEligible({ country: 'JP', geoCountry: null })).toBe(false);
    expect(isJapanCoachingPurchaseEligible({ country: null, geoCountry: 'JP' })).toBe(false);
    expect(isJapanCoachingPurchaseEligible({})).toBe(false);
  });

  it('matches the checkout helper', () => {
    const samples = [
      { country: 'JP', geoCountry: 'JP' },
      { country: 'JP', geoCountry: 'US' },
      { country: null, geoCountry: 'JP' },
      { country: 'JAPAN', geoCountry: 'jp' },
    ];
    for (const sample of samples) {
      expect(isServerJapanCoachingPurchaseEligible(sample)).toBe(
        isJapanCoachingPurchaseEligible(sample),
      );
    }
  });

  it('lets members with coaching rank or an active add-on access coaching globally', () => {
    expect(
      canViewCoachingCourses({
        country: 'JP',
        rank: 'premium',
        coachingEntitlementState: 'active',
      }),
    ).toBe(true);
    expect(
      canViewCoachingCourses({
        country: 'US',
        rank: 'coaching',
        coachingEntitlementState: null,
      }),
    ).toBe(true);
    expect(
      canViewCoachingCourses({
        country: 'US',
        rank: 'premium',
        coachingEntitlementState: 'active',
      }),
    ).toBe(true);
    expect(
      canViewCoachingCourses({
        country: 'JP',
        rank: 'premium',
        coachingEntitlementState: 'expired',
      }),
    ).toBe(false);
  });

  it('shows the launch modal only when the database flag is on and coaching can open', () => {
    expect(
      shouldShowCoachingLaunchModal({
        enabled: true,
        canOpenCoaching: true,
        alreadyShown: false,
      }),
    ).toBe(true);
    expect(
      shouldShowCoachingLaunchModal({
        enabled: false,
        canOpenCoaching: true,
        alreadyShown: false,
      }),
    ).toBe(false);
    expect(
      shouldShowCoachingLaunchModal({
        enabled: true,
        canOpenCoaching: false,
        alreadyShown: false,
      }),
    ).toBe(false);
    expect(
      shouldShowCoachingLaunchModal({
        enabled: true,
        canOpenCoaching: true,
        alreadyShown: true,
      }),
    ).toBe(false);
  });

  it('shows the coaching menu only to admins until the audience is opened', () => {
    expect(canShowCoachingMenu({ isAdmin: true, audience: 'admins_only' })).toBe(true);
    expect(canShowCoachingMenu({ isAdmin: false, audience: 'admins_only' })).toBe(false);
    expect(canShowCoachingMenu({ isAdmin: false, audience: null })).toBe(false);
    expect(canShowCoachingMenu({ isAdmin: false, audience: 'subscribers' })).toBe(true);
  });

  it('resolves per-course audience with inheritance from the global setting', () => {
    expect(resolveCourseEffectiveAudience({ courseAudience: null, globalAudience: 'subscribers' })).toBe(
      'subscribers',
    );
    expect(resolveCourseEffectiveAudience({ globalAudience: 'subscribers' })).toBe('subscribers');
    expect(resolveCourseEffectiveAudience({ courseAudience: null, globalAudience: null })).toBe(
      'admins_only',
    );
    expect(resolveCourseEffectiveAudience({})).toBe('admins_only');
    expect(
      resolveCourseEffectiveAudience({ courseAudience: 'subscribers', globalAudience: 'admins_only' }),
    ).toBe('subscribers');
    expect(
      resolveCourseEffectiveAudience({ courseAudience: 'admins_only', globalAudience: 'subscribers' }),
    ).toBe('admins_only');
  });

  it('opens the catalog gate only when a published course is effectively for subscribers', () => {
    expect(
      resolveCatalogEffectiveAudience({
        courses: [
          { isPublished: true, audience: null },
          { isPublished: true, audience: null },
        ],
        globalAudience: 'admins_only',
      }),
    ).toBe('admins_only');
    expect(
      resolveCatalogEffectiveAudience({
        courses: [{ isPublished: true, audience: null }],
        globalAudience: 'subscribers',
      }),
    ).toBe('subscribers');
    expect(
      resolveCatalogEffectiveAudience({
        courses: [
          { isPublished: true, audience: 'subscribers' },
          { isPublished: true, audience: null },
        ],
        globalAudience: 'admins_only',
      }),
    ).toBe('subscribers');
    expect(
      resolveCatalogEffectiveAudience({
        courses: [{ isPublished: false, audience: 'subscribers' }],
        globalAudience: 'admins_only',
      }),
    ).toBe('admins_only');
    expect(
      resolveCatalogEffectiveAudience({
        courses: [
          { isPublished: true, audience: 'admins_only' },
          { isPublished: true, audience: 'admins_only' },
        ],
        globalAudience: 'subscribers',
      }),
    ).toBe('admins_only');
    expect(resolveCatalogEffectiveAudience({ courses: [], globalAudience: 'subscribers' })).toBe(
      'admins_only',
    );
  });

  it('lets admins view coaching courses from any country', () => {
    expect(canViewCoachingCourses({ isAdmin: true, country: 'US', rank: 'free' })).toBe(true);
    expect(canViewCoachingCourses({ isAdmin: true, country: null })).toBe(true);
  });

  it('splits coaching courses out of the regular audience list', () => {
    const courses = [
      { id: 'a', coaching_only: false },
      { id: 'b', coaching_only: true },
      { id: 'c' },
    ];
    expect(partitionCoachingCourses(courses)).toEqual({
      coaching: [{ id: 'b', coaching_only: true }],
      regular: [{ id: 'a', coaching_only: false }, { id: 'c' }],
    });
  });

  it('detects a missing coaching_only column from the database error', () => {
    expect(isMissingCoachingOnlyColumn('column courses.coaching_only does not exist')).toBe(true);
    expect(isMissingCoachingOnlyColumn('permission denied')).toBe(false);
    expect(isMissingCoachingOnlyColumn(null)).toBe(false);
  });

  it('detects a missing audience column and missing RPC errors narrowly', () => {
    expect(isMissingSlideAudienceColumn({ code: '42703', message: 'x' })).toBe(true);
    expect(
      isMissingSlideAudienceColumn({ message: 'column coaching_slide_courses.audience does not exist' }),
    ).toBe(true);
    expect(isMissingSlideAudienceColumn({ code: '500', message: 'timeout' })).toBe(false);
    expect(isMissingSlideAudienceColumn(null)).toBe(false);
    expect(isMissingRpcFunction({ code: 'PGRST202' }, 'fn_x')).toBe(true);
    expect(isMissingRpcFunction({ code: '42883' }, 'fn_x')).toBe(true);
    expect(isMissingRpcFunction({ message: 'Could not find the function public.fn_x' }, 'fn_x')).toBe(true);
    expect(isMissingRpcFunction({ code: '57014', message: 'statement timeout' }, 'fn_x')).toBe(false);
    expect(isMissingRpcFunction(null, 'fn_x')).toBe(false);
  });

  it('shows force clear only on an incomplete coaching lesson', () => {
    expect(shouldShowForceClear({ coachingOnly: true, alreadyCompleted: false })).toBe(true);
    expect(shouldShowForceClear({ coachingOnly: true, alreadyCompleted: true })).toBe(false);
    expect(shouldShowForceClear({ coachingOnly: false, alreadyCompleted: false })).toBe(false);
  });
});
