/**
 * Single Source of Truth for billing-status response derivation, bundled next
 * billing amount aggregation, and scheduled-downgrade expiry evaluation.
 *
 * Imported directly by `supabase/functions/billing-status/index.ts` (Deno) and
 * Vitest suites.
 */

export type BillingCapabilities = {
  can_change_plan: boolean;
  can_resume: boolean;
  can_manage_payment: boolean;
  can_cancel_pending_plan_change: boolean;
};

export type BillingInvoicePreview = {
  currency: 'JPY' | 'USD';
  amountMinor: number;
  periodStart: string | null;
  periodEnd: string | null;
  fetchedAt: string;
};

export type BillingMigrationState = {
  is_mapped: boolean;
  verification_status: string;
  legacy_renewal_status: 'unknown' | 'active' | 'stopped';
  stripe_renewal_status: 'unknown' | 'active' | 'stopped';
  double_renewal_risk: boolean;
} | null;

export type CoachingBillingStatus = {
  provider: string;
  status: string;
  entitlement_state: string;
  current_period_ends_at: string | null;
  pending_cancel_effective_at: string | null;
  next_billing_amount_jpy: number | null;
  next_billing_amount_usd: number | null;
  billing_currency: 'JPY' | 'USD';
  is_bundled_with_premium: boolean;
  can_cancel: boolean;
  can_resume: boolean;
  can_manage_payment: boolean;
} | null;

export function isPendingCancelScheduled(status: string | null | undefined): boolean {
  return status === 'scheduled' || status === 'failed';
}

export function deriveBillingCapabilities(
  provider: string,
  entitlementState: string,
  status: string,
  pendingPlanCode: string | null = null,
  pendingCancelScheduled: boolean = false,
  isMappedForMigration: boolean = false,
): BillingCapabilities {
  if (provider !== 'lemon' && provider !== 'stripe') {
    return {
      can_change_plan: false,
      can_resume: false,
      can_manage_payment: false,
      can_cancel_pending_plan_change: false,
    };
  }

  if (provider === 'lemon' && isMappedForMigration) {
    return {
      can_change_plan: false,
      can_resume: false,
      can_manage_payment: false,
      can_cancel_pending_plan_change: false,
    };
  }

  const isActiveEntitlement = entitlementState === 'active';
  const isCancelledGrace = entitlementState === 'cancelled_but_active_until_end';
  const isPastDue = entitlementState === 'payment_issue_with_access' || status === 'past_due';
  const hasPendingPlanChange = pendingPlanCode !== null;

  return {
    can_change_plan: isActiveEntitlement && !hasPendingPlanChange && !pendingCancelScheduled,
    can_resume: (pendingCancelScheduled && entitlementState !== 'expired') || isCancelledGrace,
    can_manage_payment: isActiveEntitlement || isCancelledGrace || isPastDue,
    can_cancel_pending_plan_change:
      isActiveEntitlement && hasPendingPlanChange && !pendingCancelScheduled,
  };
}

function billingAmountUsdForPlanCode(planCode: string): number | null {
  if (planCode === 'core_monthly') return 12.99;
  if (planCode === 'core_yearly') return 99.99;
  if (planCode === 'coaching_plan_monthly') return 39.99;
  return null;
}

function billingAmountJpyForPlanCode(planCode: string): number | null {
  if (planCode === 'core_monthly') return 2980;
  if (planCode === 'core_yearly') return 34800;
  if (planCode === 'coaching_plan_monthly') return 5980;
  return null;
}

function isSingleCoachingPlanLookupKey(lookupKey: unknown): boolean {
  return (
    lookupKey === 'jazzify_coaching_plan_monthly_jpy' ||
    lookupKey === 'jazzify_coaching_plan_monthly_usd'
  );
}

function isSingleCoachingPlanPriceId(priceId: unknown): boolean {
  return (
    priceId === 'price_1UrnlQA1EYnM1hyVNpHifRwh' ||
    priceId === 'price_1UrnlSA1EYnM1hyVnTRRPD6v' ||
    priceId === 'price_1UovFqA1EYnM1hyVLkJwztq4' ||
    priceId === 'price_1UovFsA1EYnM1hyVwcPdggfd'
  );
}

function nextBillingAmountJpy(planCode: string, pendingPlanCode: string | null): number | null {
  const effectivePlanCode = pendingPlanCode ?? planCode;
  return billingAmountJpyForPlanCode(effectivePlanCode);
}

function nextBillingAmountUsd(planCode: string, pendingPlanCode: string | null): number | null {
  const effectivePlanCode = pendingPlanCode ?? planCode;
  return billingAmountUsdForPlanCode(effectivePlanCode);
}

export function isPaidPremiumForCoaching(
  provider: string,
  status: string,
  entitlementState: string,
  pendingCancelScheduled: boolean,
): boolean {
  if (provider !== 'stripe' && provider !== 'lemon') return false;
  return status === 'active' && entitlementState === 'active' && !pendingCancelScheduled;
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Computes effective coaching entitlement_state against the server clock so
 * scheduled downgrades / period-end cancellations expire on time even when an
 * external provider webhook (such as Apple ASSN v2) arrives late.
 */
export function effectiveCoachingEntitlementState(
  row: Record<string, unknown>,
  nowMs: number = Date.now(),
): string {
  const entitlementState =
    typeof row.entitlement_state === 'string' ? row.entitlement_state : 'expired';
  const pendingCancelMs = parseTimestampMs(row.pending_cancel_effective_at);
  const periodEndsMs = parseTimestampMs(row.current_period_ends_at);

  if (
    (entitlementState === 'active' ||
      entitlementState === 'payment_issue_with_access' ||
      entitlementState === 'cancelled_but_active_until_end') &&
    pendingCancelMs !== null &&
    pendingCancelMs <= nowMs
  ) {
    return 'expired';
  }

  if (
    entitlementState === 'cancelled_but_active_until_end' &&
    periodEndsMs !== null &&
    periodEndsMs <= nowMs
  ) {
    return 'expired';
  }

  return entitlementState;
}

export function buildCoachingBillingStatus(
  row: Record<string, unknown> | null,
  options: {
    isBundledWithPremium?: boolean;
    premiumPendingCancelScheduled?: boolean;
    nowMs?: number;
  } = {},
): CoachingBillingStatus {
  if (!row) return null;

  const isBundledWithPremium = options.isBundledWithPremium === true;
  const premiumPendingCancelScheduled = options.premiumPendingCancelScheduled === true;

  const entitlementState = effectiveCoachingEntitlementState(row, options.nowMs ?? Date.now());
  if (entitlementState === 'expired') {
    return null;
  }

  const provider = typeof row.provider === 'string' ? row.provider : 'none';

  const hideNextBilling =
    provider === 'apple' ||
    entitlementState === 'expired' ||
    row.pending_cancel_effective_at != null ||
    entitlementState === 'cancelled_but_active_until_end';

  const currency = row.billing_currency === 'USD' ? 'USD' : 'JPY';
  const status = typeof row.status === 'string' ? row.status : 'expired';
  const pendingCancelStatus =
    typeof row.pending_cancel_status === 'string' ? row.pending_cancel_status : null;
  const pendingCancelScheduled = isPendingCancelScheduled(pendingCancelStatus);

  const caps = deriveBillingCapabilities(
    provider,
    entitlementState,
    status,
    null,
    pendingCancelScheduled,
  );

  const canCancel =
    provider === 'stripe' && entitlementState === 'active' && !pendingCancelScheduled;

  const canResume =
    isBundledWithPremium && premiumPendingCancelScheduled ? false : caps.can_resume;

  return {
    provider,
    status,
    entitlement_state: entitlementState,
    current_period_ends_at:
      entitlementState === 'expired'
        ? null
        : typeof row.current_period_ends_at === 'string'
          ? row.current_period_ends_at
          : null,
    pending_cancel_effective_at:
      typeof row.pending_cancel_effective_at === 'string' ? row.pending_cancel_effective_at : null,
    next_billing_amount_jpy:
      hideNextBilling || currency !== 'JPY'
        ? null
        : 5980,
    next_billing_amount_usd:
      hideNextBilling || currency !== 'USD'
        ? null
        : isSingleCoachingPlanLookupKey(row.provider_price_lookup_key) ||
            isSingleCoachingPlanPriceId(row.provider_price_id)
          ? 39.99
          : 39,
    billing_currency: currency,
    is_bundled_with_premium: isBundledWithPremium,
    can_cancel: canCancel,
    can_resume: canResume,
    can_manage_payment: caps.can_manage_payment,
  };
}

export function buildBillingResponse(
  provider: string,
  status: string,
  entitlementState: string,
  planCode: string,
  trialUsed: boolean,
  trialUsedAt: string | null,
  currentPeriodEndsAt: string | null,
  pendingPlanCode: string | null = null,
  pendingPlanEffectiveAt: string | null = null,
  pendingCancelEffectiveAt: string | null = null,
  pendingCancelScheduled: boolean = false,
  hasLemonBillingHistoryFlag: boolean = false,
  billingCurrency: 'JPY' | 'USD' = 'JPY',
  coachingSubscription: CoachingBillingStatus = null,
  _coachingCountryEligibleDeprecated: boolean = false,
  options?: {
    isMappedForMigration?: boolean;
    migrationState?: BillingMigrationState;
    /** Explicit null means unknown (never fill list price); undefined keeps legacy list-price derivation. */
    invoicePreview?: BillingInvoicePreview | null;
  },
) {
  const isMappedForMigration = options?.isMappedForMigration === true;
  const caps = deriveBillingCapabilities(
    provider,
    entitlementState,
    status,
    pendingPlanCode,
    pendingCancelScheduled,
    isMappedForMigration,
  );

  const hideNextBilling =
    entitlementState === 'expired' ||
    pendingCancelScheduled ||
    entitlementState === 'cancelled_but_active_until_end';

  const hasBundledCoaching = coachingSubscription?.is_bundled_with_premium === true;
  const isSingleCoachingPlan = planCode === 'coaching_plan_monthly';

  let combinedNextBillingJpy: number | null;
  let combinedNextBillingUsd: number | null;
  let resolvedCurrency: 'JPY' | 'USD' = billingCurrency;

  if (options && 'invoicePreview' in options) {
    // Explicit invoice preview contract: preserve 0, keep null when unknown (never fall back to list price).
    const preview = hideNextBilling ? null : (options.invoicePreview ?? null);
    if (preview) {
      resolvedCurrency = preview.currency;
      combinedNextBillingJpy = preview.currency === 'JPY' ? preview.amountMinor : null;
      combinedNextBillingUsd =
        preview.currency === 'USD' ? Number((preview.amountMinor / 100).toFixed(2)) : null;
    } else {
      combinedNextBillingJpy = null;
      combinedNextBillingUsd = null;
    }
  } else {
    const baseNextBillingJpy =
      hideNextBilling || billingCurrency === 'USD'
        ? null
        : nextBillingAmountJpy(planCode, pendingPlanCode);
    const baseNextBillingUsd =
      hideNextBilling || billingCurrency === 'JPY'
        ? null
        : nextBillingAmountUsd(planCode, pendingPlanCode);

    // For single-item coaching_plan_monthly, baseNextBilling already represents the full plan
    // (or core_monthly when downgraded). Only add coaching amount for legacy 2-item bundles.
    const bundledCoachingJpy =
      !isSingleCoachingPlan &&
      hasBundledCoaching &&
      coachingSubscription?.provider === 'stripe' &&
      coachingSubscription.next_billing_amount_jpy != null
        ? coachingSubscription.next_billing_amount_jpy
        : 0;
    const bundledCoachingUsd =
      !isSingleCoachingPlan &&
      hasBundledCoaching &&
      coachingSubscription?.provider === 'stripe' &&
      coachingSubscription.next_billing_amount_usd != null
        ? coachingSubscription.next_billing_amount_usd
        : 0;

    combinedNextBillingJpy =
      baseNextBillingJpy != null ? baseNextBillingJpy + bundledCoachingJpy : null;
    combinedNextBillingUsd =
      baseNextBillingUsd != null
        ? Number((baseNextBillingUsd + bundledCoachingUsd).toFixed(2))
        : null;
  }

  // Unify single coaching_plan_monthly -> core_monthly cancellation into the Coaching section.
  const isSingleCoachingDowngradePending =
    isSingleCoachingPlan && pendingPlanCode === 'core_monthly';

  return {
    provider,
    status,
    entitlement_state: entitlementState,
    plan_code: planCode,
    trial_used: trialUsed,
    trial_used_at: trialUsedAt,
    current_period_ends_at: entitlementState === 'expired' ? null : currentPeriodEndsAt,
    pending_plan_code: pendingPlanCode,
    pending_plan_effective_at: pendingPlanEffectiveAt,
    pending_cancel_effective_at: pendingCancelEffectiveAt,
    next_billing_amount_jpy: combinedNextBillingJpy,
    next_billing_amount_usd: combinedNextBillingUsd,
    billing_currency: resolvedCurrency,
    can_change_plan: caps.can_change_plan && planCode === 'core_yearly' && !hasBundledCoaching,
    can_resume: caps.can_resume,
    can_manage_payment: caps.can_manage_payment,
    can_cancel_pending_plan_change:
      caps.can_cancel_pending_plan_change && !isSingleCoachingDowngradePending,
    has_lemon_billing_history: hasLemonBillingHistoryFlag,
    coaching_subscription: coachingSubscription,
    migration_state: options?.migrationState ?? null,
    can_start_coaching:
      coachingSubscription === null &&
      provider === 'stripe' &&
      planCode === 'core_monthly' &&
      pendingPlanCode === null &&
      isPaidPremiumForCoaching(provider, status, entitlementState, pendingCancelScheduled),
  };
}
