import {
  APPLE_COACHING_PRODUCT_ID,
  APPLE_MONTHLY_PRODUCT_ID,
  APPLE_YEARLY_PRODUCT_ID,
  appleTrialBecameUsed,
  decideAppleClientSync,
  isAppleActiveEntitlementState,
  isAppleCoachingProduct,
  isAppleFreeTrialOffer,
  mapAppleNotification,
  nextAppleTrialUsed,
  planCodeForAppleProduct,
  rankForAppleSubscription,
  shouldExpireAppleCoachingOnNotification,
  shouldSkipAppleMirrorForExistingProvider,
} from './appleSubscriptionMapping';

describe('isAppleFreeTrialOffer', () => {
  it('returns true for FREE_TRIAL', () => {
    expect(isAppleFreeTrialOffer({ offerDiscountType: 'FREE_TRIAL' })).toBe(true);
  });

  it('returns false for other offers or missing info', () => {
    expect(isAppleFreeTrialOffer({ offerDiscountType: 'PAY_AS_YOU_GO' })).toBe(false);
    expect(isAppleFreeTrialOffer({})).toBe(false);
    expect(isAppleFreeTrialOffer(undefined)).toBe(false);
  });
});

describe('mapAppleNotification', () => {
  const now = Date.now();
  const futureMs = now + 7 * 24 * 60 * 60 * 1000;
  const pastMs = now - 24 * 60 * 60 * 1000;

  it('maps INITIAL_BUY + FREE_TRIAL to trial/active with trialUsed', () => {
    expect(mapAppleNotification('SUBSCRIBED', 'INITIAL_BUY', futureMs, true, now)).toEqual({
      status: 'trial',
      entitlementState: 'active',
      trialUsed: true,
    });
  });

  it('maps INITIAL_BUY without free trial to active/active', () => {
    expect(mapAppleNotification('SUBSCRIBED', 'INITIAL_BUY', futureMs, false, now)).toEqual({
      status: 'active',
      entitlementState: 'active',
    });
  });

  it('maps OFFER_REDEEMED to trial/active with trialUsed', () => {
    expect(mapAppleNotification('OFFER_REDEEMED', undefined, futureMs, false, now)).toEqual({
      status: 'trial',
      entitlementState: 'active',
      trialUsed: true,
    });
  });

  it('maps AUTO_RENEW_DISABLED with active period to canceled/cancelled_but_active_until_end', () => {
    expect(
      mapAppleNotification('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED', futureMs, false, now),
    ).toEqual({
      status: 'canceled',
      entitlementState: 'cancelled_but_active_until_end',
    });
  });

  it('maps AUTO_RENEW_DISABLED with expired period to canceled/expired', () => {
    expect(
      mapAppleNotification('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED', pastMs, false, now),
    ).toEqual({
      status: 'canceled',
      entitlementState: 'expired',
    });
  });

  it('maps EXPIRED to expired/expired', () => {
    expect(mapAppleNotification('EXPIRED', 'VOLUNTARY', pastMs, false, now)).toEqual({
      status: 'expired',
      entitlementState: 'expired',
    });
  });
});

describe('nextAppleTrialUsed', () => {
  it('never reverts trial_used from true to false', () => {
    expect(nextAppleTrialUsed(true, false)).toBe(true);
    expect(nextAppleTrialUsed(true, undefined)).toBe(true);
  });

  it('sets true when mapped trialUsed is true', () => {
    expect(nextAppleTrialUsed(false, true)).toBe(true);
  });

  it('stays false when mapped trialUsed is undefined', () => {
    expect(nextAppleTrialUsed(false, undefined)).toBe(false);
  });
});

describe('appleTrialBecameUsed', () => {
  it('detects first-time trial usage', () => {
    expect(appleTrialBecameUsed(false, true)).toBe(true);
    expect(appleTrialBecameUsed(true, true)).toBe(false);
    expect(appleTrialBecameUsed(false, false)).toBe(false);
  });
});

describe('rankForAppleSubscription', () => {
  it('keeps standard for active entitlements including cancelled grace', () => {
    expect(rankForAppleSubscription('active')).toBe('standard');
    expect(rankForAppleSubscription('payment_issue_with_access')).toBe('standard');
    expect(rankForAppleSubscription('cancelled_but_active_until_end')).toBe('standard');
  });

  it('downgrades to free when expired or no access', () => {
    expect(rankForAppleSubscription('expired')).toBe('free');
    expect(rankForAppleSubscription('payment_issue_no_access')).toBe('free');
  });
});

describe('apple product helpers', () => {
  it('maps product IDs to plan codes and detects coaching product', () => {
    expect(planCodeForAppleProduct(APPLE_MONTHLY_PRODUCT_ID)).toBe('core_monthly');
    expect(planCodeForAppleProduct(APPLE_YEARLY_PRODUCT_ID)).toBe('core_yearly');
    expect(planCodeForAppleProduct(APPLE_COACHING_PRODUCT_ID)).toBe('core_monthly');
    expect(planCodeForAppleProduct(undefined)).toBeNull();

    expect(isAppleCoachingProduct(APPLE_COACHING_PRODUCT_ID)).toBe(true);
    expect(isAppleCoachingProduct(APPLE_MONTHLY_PRODUCT_ID)).toBe(false);
    expect(isAppleCoachingProduct(APPLE_YEARLY_PRODUCT_ID)).toBe(false);
    expect(isAppleCoachingProduct(undefined)).toBe(false);
  });

  it('recognizes active entitlement states matching cross-provider guards', () => {
    expect(isAppleActiveEntitlementState('active')).toBe(true);
    expect(isAppleActiveEntitlementState('payment_issue_with_access')).toBe(true);
    expect(isAppleActiveEntitlementState('cancelled_but_active_until_end')).toBe(true);
    expect(isAppleActiveEntitlementState('payment_issue_no_access')).toBe(false);
    expect(isAppleActiveEntitlementState('expired')).toBe(false);
    expect(isAppleActiveEntitlementState(null)).toBe(false);
  });
});

describe('shouldSkipAppleMirrorForExistingProvider', () => {
  it('skips when another provider holds an active-like subscription', () => {
    expect(
      shouldSkipAppleMirrorForExistingProvider({ provider: 'stripe', entitlement_state: 'active' }),
    ).toBe(true);
    expect(
      shouldSkipAppleMirrorForExistingProvider({
        provider: 'lemon',
        entitlement_state: 'payment_issue_with_access',
      }),
    ).toBe(true);
    expect(
      shouldSkipAppleMirrorForExistingProvider({
        provider: 'stripe',
        entitlement_state: 'cancelled_but_active_until_end',
      }),
    ).toBe(true);
  });

  it('allows mirroring for expired non-apple, apple, none, or missing rows', () => {
    expect(
      shouldSkipAppleMirrorForExistingProvider({ provider: 'stripe', entitlement_state: 'expired' }),
    ).toBe(false);
    expect(
      shouldSkipAppleMirrorForExistingProvider({ provider: 'apple', entitlement_state: 'active' }),
    ).toBe(false);
    expect(
      shouldSkipAppleMirrorForExistingProvider({ provider: 'none', entitlement_state: 'active' }),
    ).toBe(false);
    expect(shouldSkipAppleMirrorForExistingProvider(null)).toBe(false);
  });
});

describe('decideAppleClientSync', () => {
  it('skips active other-provider subscriptions', () => {
    expect(
      decideAppleClientSync(
        { provider: 'stripe', entitlement_state: 'active', provider_product_id: null },
        APPLE_COACHING_PRODUCT_ID,
      ),
    ).toEqual({ action: 'skip', reason: 'active_other_provider' });
  });

  it('prevents downgrading active apple coaching to premium or re-syncing identical active product', () => {
    expect(
      decideAppleClientSync(
        {
          provider: 'apple',
          entitlement_state: 'active',
          provider_product_id: APPLE_COACHING_PRODUCT_ID,
        },
        APPLE_MONTHLY_PRODUCT_ID,
      ),
    ).toEqual({ action: 'skip', reason: 'subscription_row_exists' });

    expect(
      decideAppleClientSync(
        {
          provider: 'apple',
          entitlement_state: 'active',
          provider_product_id: APPLE_MONTHLY_PRODUCT_ID,
        },
        APPLE_MONTHLY_PRODUCT_ID,
      ),
    ).toEqual({ action: 'skip', reason: 'subscription_row_exists' });
  });

  it('allows new purchase, re-subscribe from expired, and upgrade from premium to coaching', () => {
    expect(decideAppleClientSync(null, APPLE_MONTHLY_PRODUCT_ID)).toEqual({
      action: 'upsert',
      planCode: 'core_monthly',
      syncCoaching: false,
    });

    expect(
      decideAppleClientSync(
        {
          provider: 'stripe',
          entitlement_state: 'expired',
          provider_product_id: null,
        },
        APPLE_YEARLY_PRODUCT_ID,
      ),
    ).toEqual({
      action: 'upsert',
      planCode: 'core_yearly',
      syncCoaching: false,
    });

    expect(
      decideAppleClientSync(
        {
          provider: 'apple',
          entitlement_state: 'active',
          provider_product_id: APPLE_MONTHLY_PRODUCT_ID,
        },
        APPLE_COACHING_PRODUCT_ID,
      ),
    ).toEqual({
      action: 'upsert',
      planCode: 'core_monthly',
      syncCoaching: true,
    });
  });
});

describe('shouldExpireAppleCoachingOnNotification', () => {
  it('expires coaching on non-coaching renewal/subscription/termination notifications', () => {
    expect(
      shouldExpireAppleCoachingOnNotification('DID_RENEW', APPLE_MONTHLY_PRODUCT_ID, 'active'),
    ).toBe(true);
    expect(
      shouldExpireAppleCoachingOnNotification('SUBSCRIBED', APPLE_YEARLY_PRODUCT_ID, 'active'),
    ).toBe(true);
    expect(shouldExpireAppleCoachingOnNotification('EXPIRED', undefined, 'expired')).toBe(true);
    expect(
      shouldExpireAppleCoachingOnNotification('REFUND', APPLE_MONTHLY_PRODUCT_ID, 'expired'),
    ).toBe(true);
    expect(
      shouldExpireAppleCoachingOnNotification('REVOKE', APPLE_MONTHLY_PRODUCT_ID, 'expired'),
    ).toBe(true);
  });

  it('does not expire coaching for coaching product, renewal pref changes, or missing product active renewal', () => {
    expect(
      shouldExpireAppleCoachingOnNotification('DID_RENEW', APPLE_COACHING_PRODUCT_ID, 'active'),
    ).toBe(false);
    expect(
      shouldExpireAppleCoachingOnNotification(
        'DID_CHANGE_RENEWAL_PREF',
        APPLE_MONTHLY_PRODUCT_ID,
        'active',
      ),
    ).toBe(false);
    expect(shouldExpireAppleCoachingOnNotification('DID_RENEW', undefined, 'active')).toBe(false);
  });
});
