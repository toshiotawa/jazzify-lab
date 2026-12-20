/**
 * Single Source of Truth for Apple App Store IAP / ASSN v2 billing state
 * mapping, transaction claim validation, and client_sync decision logic.
 *
 * Shared directly by `supabase/functions/apple-webhook/index.ts` (Deno) and
 * Vitest suites so production Edge Function logic is tested verbatim.
 */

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

export interface AppleTransactionInfo extends Record<string, unknown> {
  transactionId?: string;
  originalTransactionId?: string;
  appAccountToken?: string;
  bundleId?: string;
  productId?: string;
  expiresDate?: number;
  revocationDate?: number;
  signedDate?: number;
  environment?: string;
  offerType?: number;
  offerDiscountType?: string;
}

export interface AppleRenewalInfo extends Record<string, unknown> {
  originalTransactionId?: string;
  autoRenewProductId?: string;
  autoRenewStatus?: number;
  productId?: string;
  gracePeriodExpiresDate?: number;
  signedDate?: number;
  environment?: string;
}

export interface AppleNotificationData {
  bundleId?: string;
  environment?: string;
  signedTransactionInfo?: string;
  signedRenewalInfo?: string;
}

export interface AppleNotificationPayload extends Record<string, unknown> {
  notificationType: string;
  subtype?: string;
  notificationUUID?: string;
  signedDate?: number;
  data?: AppleNotificationData;
}

export const APPLE_DEFAULT_BUNDLE_ID = 'jp.jazzify.app';

/** App Store の月額サブスク Product ID（iOS Config.iapMonthlyProductID と一致させる） */
export const APPLE_MONTHLY_PRODUCT_ID = 'jp.jazzify.premium.monthly';

/** App Store の年額サブスク Product ID（iOS Config.iapYearlyProductID と一致させる） */
export const APPLE_YEARLY_PRODUCT_ID = 'jp.jazzify.premium.yearly';

/** App Store のプレミアム＋コーチング上位プラン Product ID */
export const APPLE_COACHING_PRODUCT_ID = 'jp.jazzify.coaching.monthly';

export const ALLOWED_APPLE_PRODUCT_IDS: ReadonlySet<string> = new Set([
  APPLE_MONTHLY_PRODUCT_ID,
  APPLE_YEARLY_PRODUCT_ID,
  APPLE_COACHING_PRODUCT_ID,
]);

export const ACTIVE_APPLE_ENTITLEMENT_LIST: readonly AppleEntitlementState[] = [
  'active',
  'payment_issue_with_access',
  'cancelled_but_active_until_end',
];

const ACTIVE_ENTITLEMENT_STATES = new Set<string>(ACTIVE_APPLE_ENTITLEMENT_LIST);

/**
 * Entitlement states that represent an ongoing/in-recovery subscription on
 * another provider and must block cross-provider mirroring / duplicate billing.
 */
export const BLOCKING_ENTITLEMENT_LIST: readonly AppleEntitlementState[] = [
  'active',
  'payment_issue_with_access',
  'payment_issue_no_access',
  'cancelled_but_active_until_end',
];

const BLOCKING_ENTITLEMENT_STATES = new Set<string>(BLOCKING_ENTITLEMENT_LIST);

const COACHING_EXPIRE_ON_NON_COACHING_NOTIFICATION_TYPES = new Set<string>([
  'SUBSCRIBED',
  'DID_RENEW',
  'EXPIRED',
  'REFUND',
  'REVOKE',
  'GRACE_PERIOD_EXPIRED',
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeUuidString(value: string): string | null {
  const lower = value.trim().toLowerCase();
  return UUID_RE.test(lower) ? lower : null;
}

export function isAllowedAppleProductId(productId: string | undefined): productId is string {
  return typeof productId === 'string' && ALLOWED_APPLE_PRODUCT_IDS.has(productId);
}

export function isAppleCoachingProduct(productId: string | undefined): boolean {
  return productId === APPLE_COACHING_PRODUCT_ID;
}

export function planCodeForAppleProduct(productId: string | undefined): string | null {
  if (!productId) return null;
  if (productId === APPLE_YEARLY_PRODUCT_ID) return 'core_yearly';
  if (productId === APPLE_MONTHLY_PRODUCT_ID || productId === APPLE_COACHING_PRODUCT_ID) {
    return 'core_monthly';
  }
  return null;
}

export function isAppleActiveEntitlementState(
  entitlementState: string | null | undefined,
): boolean {
  return entitlementState != null && ACTIVE_ENTITLEMENT_STATES.has(entitlementState);
}

export function isBlockingEntitlementState(
  entitlementState: string | null | undefined,
): boolean {
  return entitlementState != null && BLOCKING_ENTITLEMENT_STATES.has(entitlementState);
}

export interface ExistingAppleSubscriptionSnapshot {
  provider?: string | null;
  provider_subscription_id?: string | null;
  entitlement_state?: string | null;
  status?: string | null;
  plan_code?: string | null;
  provider_product_id?: string | null;
  current_period_ends_at?: string | null;
  pending_cancel_effective_at?: string | null;
  trial_used?: boolean | null;
  trial_used_at?: string | null;
}

export interface ExistingAppleCoachingSnapshot {
  provider?: string | null;
  provider_subscription_id?: string | null;
  entitlement_state?: string | null;
  status?: string | null;
  current_period_ends_at?: string | null;
  pending_cancel_effective_at?: string | null;
}

/**
 * Returns true if the user already has a non-expired subscription (including
 * payment_issue_no_access / billing retry) on a non-Apple provider such as
 * Stripe or Lemon Squeezy.
 */
export function shouldSkipAppleMirrorForExistingProvider(
  existing: Pick<ExistingAppleSubscriptionSnapshot, 'provider' | 'entitlement_state'> | null | undefined,
): boolean {
  if (!existing?.provider || existing.provider === 'apple' || existing.provider === 'none') {
    return false;
  }
  return isBlockingEntitlementState(existing.entitlement_state);
}

export function resolveAllowedAppleEnvironments(rawEnv: string | undefined): Set<string> {
  if (!rawEnv || rawEnv.trim().length === 0) {
    return new Set(['Production', 'Sandbox']);
  }
  const parsed = rawEnv
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part === 'Production' || part === 'Sandbox');
  return parsed.length > 0 ? new Set(parsed) : new Set(['Production', 'Sandbox']);
}

export type VerifiedTransactionValidationResult =
  | {
      ok: true;
      originalTransactionId: string;
      productId: string;
      appAccountToken: string | null;
      expiresDateMs: number | undefined;
      isFreeTrial: boolean;
      environment: string | null;
    }
  | {
      ok: false;
      statusCode: 400 | 403 | 409;
      error: string;
    };

export function validateVerifiedAppleTransaction(
  tx: AppleTransactionInfo,
  options: {
    expectedBundleId: string;
    allowedEnvironments: ReadonlySet<string>;
    forClientSync: boolean;
    authUserId?: string;
    nowMs?: number;
  },
): VerifiedTransactionValidationResult {
  const nowMs = options.nowMs ?? Date.now();

  if (typeof tx.bundleId !== 'string' || tx.bundleId !== options.expectedBundleId) {
    return { ok: false, statusCode: 403, error: 'bundle_id_mismatch' };
  }

  const environment = typeof tx.environment === 'string' ? tx.environment : null;
  if (environment !== null) {
    if (environment === 'Xcode' || !options.allowedEnvironments.has(environment)) {
      return { ok: false, statusCode: 403, error: 'disallowed_apple_environment' };
    }
  } else if (options.forClientSync) {
    return { ok: false, statusCode: 400, error: 'missing_apple_environment' };
  }

  const originalTransactionId =
    typeof tx.originalTransactionId === 'string' && tx.originalTransactionId.trim().length > 0
      ? tx.originalTransactionId.trim()
      : null;
  if (!originalTransactionId) {
    return { ok: false, statusCode: 400, error: 'missing_original_transaction_id' };
  }

  const productId =
    typeof tx.productId === 'string' && tx.productId.trim().length > 0
      ? tx.productId.trim()
      : undefined;
  if (!isAllowedAppleProductId(productId)) {
    return { ok: false, statusCode: 400, error: 'unknown_apple_product_id' };
  }

  const appAccountToken =
    typeof tx.appAccountToken === 'string' && tx.appAccountToken.trim().length > 0
      ? normalizeUuidString(tx.appAccountToken)
      : null;
  if (typeof tx.appAccountToken === 'string' && tx.appAccountToken.trim().length > 0 && !appAccountToken) {
    return { ok: false, statusCode: 400, error: 'invalid_app_account_token' };
  }

  const expiresDateMs =
    typeof tx.expiresDate === 'number' && Number.isFinite(tx.expiresDate)
      ? tx.expiresDate
      : undefined;

  if (options.forClientSync) {
    if (options.authUserId && appAccountToken && appAccountToken !== options.authUserId) {
      return { ok: false, statusCode: 403, error: 'app_account_token_mismatch' };
    }
    if (tx.revocationDate !== undefined && tx.revocationDate !== null) {
      return { ok: false, statusCode: 409, error: 'transaction_revoked' };
    }
    if (expiresDateMs === undefined || expiresDateMs <= nowMs) {
      return { ok: false, statusCode: 409, error: 'transaction_expired' };
    }
  }

  return {
    ok: true,
    originalTransactionId,
    productId,
    appAccountToken,
    expiresDateMs,
    isFreeTrial: isAppleFreeTrialOffer(tx),
    environment,
  };
}

export type AppleClientSyncDecision =
  | {
      action: 'conflict';
      reason: 'active_other_provider' | 'active_other_provider_coaching';
    }
  | { action: 'skip'; reason: 'higher_tier_active' }
  | {
      action: 'sync';
      planCode: string;
      status: string;
      entitlementState: AppleEntitlementState;
      trialUsed: boolean;
      trialBecameUsed: boolean;
      syncCoaching: boolean;
      clearCoachingPendingCancel: boolean;
      expireAppleCoaching: boolean;
    };

function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Decides how to mirror a cryptographically verified, non-expired StoreKit 2
 * transaction sent by the iOS client (`client_sync` on purchase or restore).
 *
 * Unlike the legacy implementation, this never short-circuits before syncing
 * `coaching_subscriptions` when `subscriptions` already has an Apple row —
 * so restorePurchases always repairs missing/stale coaching entitlements.
 */
export function decideAppleClientSync(
  existing: ExistingAppleSubscriptionSnapshot | null | undefined,
  existingOtherProviderCoaching: ExistingAppleCoachingSnapshot | null | undefined,
  verified: {
    originalTransactionId: string;
    productId: string;
    expiresDateMs: number;
    isFreeTrial: boolean;
  },
): AppleClientSyncDecision {
  if (shouldSkipAppleMirrorForExistingProvider(existing)) {
    return { action: 'conflict', reason: 'active_other_provider' };
  }

  const incomingIsCoaching = isAppleCoachingProduct(verified.productId);
  if (
    incomingIsCoaching &&
    existingOtherProviderCoaching &&
    existingOtherProviderCoaching.provider !== 'apple' &&
    isBlockingEntitlementState(existingOtherProviderCoaching.entitlement_state)
  ) {
    return { action: 'conflict', reason: 'active_other_provider_coaching' };
  }

  const planCode = planCodeForAppleProduct(verified.productId) ?? 'core_monthly';
  const existingPeriodEndMs = parseIsoMs(existing?.current_period_ends_at);
  const sameSubscription =
    existing?.provider === 'apple' &&
    existing.provider_subscription_id === verified.originalTransactionId;
  const samePeriod =
    existingPeriodEndMs !== null && Math.abs(existingPeriodEndMs - verified.expiresDateMs) < 1000;

  if (
    existing &&
    existing.provider === 'apple' &&
    isAppleActiveEntitlementState(existing.entitlement_state)
  ) {
    const existingIsCoaching = isAppleCoachingProduct(existing.provider_product_id ?? undefined);
    // Avoid overwriting an active higher-tier Apple coaching entitlement with a
    // stale lower-tier transaction from the same or older billing period.
    if (
      existingIsCoaching &&
      !incomingIsCoaching &&
      (existingPeriodEndMs === null || verified.expiresDateMs <= existingPeriodEndMs + 1000)
    ) {
      return { action: 'skip', reason: 'higher_tier_active' };
    }
  }

  const existingTrialUsed = existing?.trial_used === true;
  const nextTrialUsed = nextAppleTrialUsed(existingTrialUsed, verified.isFreeTrial);
  const trialBecameUsed = appleTrialBecameUsed(existingTrialUsed, nextTrialUsed);

  // Preserve server-known cancellation / grace state when re-syncing the exact
  // same active period and product (StoreKit Transaction JWS lacks autoRenewStatus).
  const preserveNonActiveStatus =
    sameSubscription &&
    samePeriod &&
    existing?.provider_product_id === verified.productId &&
    (existing.entitlement_state === 'cancelled_but_active_until_end' ||
      existing.entitlement_state === 'payment_issue_with_access');

  const status = preserveNonActiveStatus
    ? (existing?.status ?? (verified.isFreeTrial ? 'trial' : 'active'))
    : verified.isFreeTrial
      ? 'trial'
      : 'active';
  const entitlementState: AppleEntitlementState = preserveNonActiveStatus
    ? (existing?.entitlement_state as AppleEntitlementState)
    : 'active';

  const movedToNewPeriodOnLowerTier =
    !incomingIsCoaching &&
    existing?.provider === 'apple' &&
    isAppleCoachingProduct(existing.provider_product_id ?? undefined) &&
    existingPeriodEndMs !== null &&
    verified.expiresDateMs > existingPeriodEndMs + 1000;

  return {
    action: 'sync',
    planCode,
    status,
    entitlementState,
    trialUsed: nextTrialUsed,
    trialBecameUsed,
    syncCoaching: incomingIsCoaching,
    clearCoachingPendingCancel: !preserveNonActiveStatus && incomingIsCoaching,
    expireAppleCoaching: movedToNewPeriodOnLowerTier,
  };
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
  if (mappedEntitlementState === 'expired' || mappedEntitlementState === 'payment_issue_no_access') {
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
 * Maps an Apple App Store Server Notifications v2 event to Jazzify DB status
 * and entitlement_state according to Apple's official ASSN v2 specification.
 *
 * Returns `null` for non-entitlement / informational notifications (such as
 * `TEST`, `CONSUMPTION_REQUEST`, `PRICE_INCREASE`, `REFUND_DECLINED`, or unknown
 * future types) so they never accidentally reactivate expired subscriptions.
 */
export function mapAppleNotification(
  notificationType: string,
  subtype: string | undefined,
  expiresDateMs: number | undefined,
  isFreeTrial: boolean,
  nowMs: number = Date.now(),
): AppleSubscriptionStateMapping | null {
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
      if (subtype === 'GRACE_PERIOD') {
        return { status: 'grace', entitlementState: 'payment_issue_with_access' };
      }
      return { status: 'billing_retry', entitlementState: 'payment_issue_no_access' };
    case 'GRACE_PERIOD_EXPIRED':
      return { status: 'billing_retry', entitlementState: 'payment_issue_no_access' };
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
      return null;
    case 'REVOKE':
    case 'REFUND':
      return { status: 'expired', entitlementState: 'expired' };
    case 'REFUND_REVERSED':
      if (expiresDateMs === undefined || periodStillActive) {
        return { status: 'active', entitlementState: 'active' };
      }
      return { status: 'expired', entitlementState: 'expired' };
    case 'OFFER_REDEEMED':
      if (isFreeTrial) {
        return { status: 'trial', entitlementState: 'active', trialUsed: true };
      }
      return { status: 'active', entitlementState: 'active' };
    case 'DID_CHANGE_RENEWAL_PREF':
      if (subtype === 'UPGRADE') {
        if (isFreeTrial) {
          return { status: 'trial', entitlementState: 'active', trialUsed: true };
        }
        return { status: 'active', entitlementState: 'active' };
      }
      return null;
    case 'RENEWAL_EXTENDED':
    case 'RENEWAL_EXTENSION':
      if (expiresDateMs === undefined || periodStillActive) {
        return { status: 'active', entitlementState: 'active' };
      }
      return null;
    default:
      return null;
  }
}

/**
 * During a billing grace period (`DID_FAIL_TO_RENEW` + `GRACE_PERIOD`), Apple
 * keeps `transactionInfo.expiresDate` at the original expiration while setting
 * `renewalInfo.gracePeriodExpiresDate` to the grace end timestamp.
 */
export function effectiveApplePeriodEndMs(
  mapped: AppleSubscriptionStateMapping,
  transactionInfo: Pick<AppleTransactionInfo, 'expiresDate'> | undefined,
  renewalInfo: Pick<AppleRenewalInfo, 'gracePeriodExpiresDate'> | undefined,
): number | undefined {
  if (
    mapped.status === 'grace' &&
    typeof renewalInfo?.gracePeriodExpiresDate === 'number' &&
    Number.isFinite(renewalInfo.gracePeriodExpiresDate)
  ) {
    return renewalInfo.gracePeriodExpiresDate;
  }
  return typeof transactionInfo?.expiresDate === 'number' &&
    Number.isFinite(transactionInfo.expiresDate)
    ? transactionInfo.expiresDate
    : undefined;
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

export function rankForAppleSubscription(
  entitlementState: AppleEntitlementState,
): 'free' | 'standard' {
  if (
    entitlementState === 'active' ||
    entitlementState === 'payment_issue_with_access' ||
    entitlementState === 'cancelled_but_active_until_end'
  ) {
    return 'standard';
  }
  return 'free';
}
