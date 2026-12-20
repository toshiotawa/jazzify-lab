export type AppleEntitlementState =
  | 'active'
  | 'payment_issue_with_access'
  | 'payment_issue_no_access'
  | 'cancelled_but_active_until_end'
  | 'expired';

export interface AppleSubscriptionStateMapping {
  status: string;
  entitlementState: AppleEntitlementState;
  trialUsed?: boolean;
}

export interface AppleTransactionInfo {
  offerDiscountType?: string;
}

/** App Store の月額サブスク Product ID（iOS Config.iapMonthlyProductID と一致させる） */
export const APPLE_MONTHLY_PRODUCT_ID = 'jp.jazzify.premium.monthly';

/** App Store の年額サブスク Product ID（iOS Config.iapYearlyProductID と一致させる） */
export const APPLE_YEARLY_PRODUCT_ID = 'jp.jazzify.premium.yearly';

/** App Store のプレミアム＋コーチング上位プラン Product ID */
export const APPLE_COACHING_PRODUCT_ID = 'jp.jazzify.coaching.monthly';

const ACTIVE_ENTITLEMENT_STATES = new Set<string>([
  'active',
  'payment_issue_with_access',
  'cancelled_but_active_until_end',
]);

const COACHING_EXPIRE_ON_NON_COACHING_NOTIFICATION_TYPES = new Set<string>([
  'SUBSCRIBED',
  'DID_RENEW',
  'EXPIRED',
  'REFUND',
  'REVOKE',
]);

export function isAppleCoachingProduct(productId: string | undefined): boolean {
  return productId === APPLE_COACHING_PRODUCT_ID;
}

export function planCodeForAppleProduct(productId: string | undefined): string | null {
  if (!productId) return null;
  if (productId === APPLE_YEARLY_PRODUCT_ID) return 'core_yearly';
  if (productId === APPLE_MONTHLY_PRODUCT_ID || productId === APPLE_COACHING_PRODUCT_ID) {
    return 'core_monthly';
  }
  return 'core_monthly';
}

export function isAppleActiveEntitlementState(
  entitlementState: string | null | undefined,
): boolean {
  return entitlementState != null && ACTIVE_ENTITLEMENT_STATES.has(entitlementState);
}

export interface ExistingAppleSubscriptionSnapshot {
  provider?: string | null;
  entitlement_state?: string | null;
  provider_product_id?: string | null;
}

export function shouldSkipAppleMirrorForExistingProvider(
  existing: Pick<ExistingAppleSubscriptionSnapshot, 'provider' | 'entitlement_state'> | null | undefined,
): boolean {
  if (!existing?.provider || existing.provider === 'apple' || existing.provider === 'none') {
    return false;
  }
  return isAppleActiveEntitlementState(existing.entitlement_state);
}

export type AppleClientSyncDecision =
  | { action: 'skip'; reason: 'active_other_provider' | 'subscription_row_exists' }
  | { action: 'upsert'; planCode: string; syncCoaching: boolean };

export function decideAppleClientSync(
  existing: ExistingAppleSubscriptionSnapshot | null | undefined,
  incomingProductId: string | undefined,
): AppleClientSyncDecision {
  if (shouldSkipAppleMirrorForExistingProvider(existing)) {
    return { action: 'skip', reason: 'active_other_provider' };
  }

  const incomingIsCoaching = isAppleCoachingProduct(incomingProductId);
  const planCode = planCodeForAppleProduct(incomingProductId) ?? 'core_monthly';

  if (
    existing &&
    existing.provider === 'apple' &&
    isAppleActiveEntitlementState(existing.entitlement_state)
  ) {
    const existingIsCoaching = isAppleCoachingProduct(existing.provider_product_id ?? undefined);
    if (existingIsCoaching && !incomingIsCoaching) {
      return { action: 'skip', reason: 'subscription_row_exists' };
    }
    if (!incomingProductId) {
      return { action: 'skip', reason: 'subscription_row_exists' };
    }
    if (existing.provider_product_id === incomingProductId) {
      return { action: 'skip', reason: 'subscription_row_exists' };
    }
  }

  return { action: 'upsert', planCode, syncCoaching: incomingIsCoaching };
}

export function shouldExpireAppleCoachingOnNotification(
  notificationType: string,
  productId: string | undefined,
  mappedEntitlementState: AppleEntitlementState,
): boolean {
  if (isAppleCoachingProduct(productId)) {
    return false;
  }
  if (notificationType === 'DID_CHANGE_RENEWAL_PREF') {
    return false;
  }
  if (mappedEntitlementState === 'expired') {
    return true;
  }
  return (
    typeof productId === 'string' &&
    productId.length > 0 &&
    COACHING_EXPIRE_ON_NON_COACHING_NOTIFICATION_TYPES.has(notificationType)
  );
}

export function isAppleFreeTrialOffer(transactionInfo: AppleTransactionInfo | undefined): boolean {
  return transactionInfo?.offerDiscountType === 'FREE_TRIAL';
}

/**
 * Apple Server Notification から DB の status / entitlement_state / trial_used を導出する。
 */
export function mapAppleNotification(
  notificationType: string,
  subtype: string | undefined,
  expiresDateMs: number | undefined,
  isFreeTrial: boolean,
  nowMs: number = Date.now(),
): AppleSubscriptionStateMapping {
  const periodEndMs = expiresDateMs ?? 0;
  const periodStillActive = expiresDateMs !== undefined && periodEndMs > nowMs;

  switch (notificationType) {
    case 'SUBSCRIBED':
      if (subtype === 'INITIAL_BUY' && isFreeTrial) {
        return { status: 'trial', entitlementState: 'active', trialUsed: true };
      }
      return { status: 'active', entitlementState: 'active' };
    case 'DID_RENEW':
      return { status: 'active', entitlementState: 'active' };
    case 'DID_FAIL_TO_RENEW':
      return { status: 'billing_retry', entitlementState: 'payment_issue_no_access' };
    case 'GRACE_PERIOD_STARTED':
      return { status: 'grace', entitlementState: 'active' };
    case 'EXPIRED':
      return { status: 'expired', entitlementState: 'expired' };
    case 'DID_CHANGE_RENEWAL_STATUS':
      if (subtype === 'AUTO_RENEW_DISABLED') {
        if (expiresDateMs === undefined || periodStillActive) {
          return { status: 'canceled', entitlementState: 'cancelled_but_active_until_end' };
        }
        return { status: 'canceled', entitlementState: 'expired' };
      }
      if (subtype === 'AUTO_RENEW_ENABLED') {
        return { status: 'active', entitlementState: 'active' };
      }
      return { status: 'active', entitlementState: 'active' };
    case 'REVOKE':
    case 'REFUND':
      return { status: 'expired', entitlementState: 'expired' };
    case 'OFFER_REDEEMED':
      return { status: 'trial', entitlementState: 'active', trialUsed: true };
    case 'DID_CHANGE_RENEWAL_PREF':
      if (subtype === 'UPGRADE' && isFreeTrial) {
        return { status: 'trial', entitlementState: 'active', trialUsed: true };
      }
      return { status: 'active', entitlementState: 'active' };
    default:
      return { status: 'active', entitlementState: 'active' };
  }
}

/** trial_used は履歴であり、true → false には戻さない（単調）。 */
export function nextAppleTrialUsed(
  existingTrialUsed: boolean,
  mappedTrialUsed: boolean | undefined,
): boolean {
  if (existingTrialUsed) {
    return true;
  }
  return mappedTrialUsed === true;
}

export function appleTrialBecameUsed(
  existingTrialUsed: boolean,
  nextTrialUsed: boolean,
): boolean {
  return nextTrialUsed && !existingTrialUsed;
}

export function rankForAppleSubscription(entitlementState: AppleEntitlementState): 'free' | 'standard' {
  if (
    entitlementState === 'active' ||
    entitlementState === 'payment_issue_with_access' ||
    entitlementState === 'cancelled_but_active_until_end'
  ) {
    return 'standard';
  }
  return 'free';
}
