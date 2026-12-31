import type { Handler } from '@netlify/functions';

import { resolveSiteUrl } from './utils/resolveSiteUrl';
import { normalizeAppLocale } from '../../src/i18n/locales';

import { readGeoCountryFromHeaders } from './lib/lemonCheckoutDefaults';

import {
  STRIPE_MANAGED_PAYMENTS_API_VERSION,
  StripeDiscountUnavailableError,
  authenticateRequest,
  assertUsdPriceEligibleForManagedPayments,
  billingCorsHeaders,
  buildStripeCheckoutSessionCreateParams,
  createStripeCheckoutSessionOnStripe,
  findActiveBillingCampaign,
  getStripeClient,
  isBlockingEntitlementState,
  resolveCampaignTargetPlan,
  resolveCheckoutRegionDecision,
  resolveStripePriceByLookupKey,
  salesBlockForCheckout,
  shouldApplyCoachingPlanCampaignCoupon,
  stripeCoachingPlanLookupKeyForCurrency,
  stripeLookupKeyForPlan,
  stripePlanCodeForLookupKey,
  userHasCurrentCoaching,
  validateStripeCouponForCheckout,
  type StripePlanTarget,
  type StripeProductKind,
} from './lib/stripeBilling';
import { fetchMigrationMappingForUser } from './lib/billingMigration';
import { isMarketingCampaignActive } from '../../src/utils/marketingCampaignCore';
import { resolveSalesPlan } from '../../src/utils/salesPlan';

type CheckoutRequestBody = {
  product?: unknown;
  plan?: unknown;
};

const parseCheckoutBody = (rawBody: string | null): CheckoutRequestBody | null => {
  if (!rawBody) return {};
  try {
    const parsed = JSON.parse(rawBody) as unknown;
    return typeof parsed === 'object' && parsed !== null ? (parsed as CheckoutRequestBody) : null;
  } catch {
    return null;
  }
};

const isStripeProductKind = (value: unknown): value is StripeProductKind =>
  value === 'premium' ||
  value === 'coaching' ||
  value === 'bundle' ||
  value === 'coaching_plan';

const isStripePlanTarget = (value: unknown): value is StripePlanTarget =>
  value === 'monthly' || value === 'yearly';

const productIdFromPrice = (price: { product: string | { id: string } | null }): string | null =>
  typeof price.product === 'string' ? price.product : (price.product?.id ?? null);

export const handler: Handler = async (event, _context) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: billingCorsHeaders };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,

      headers: billingCorsHeaders,

      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    const siteUrl = resolveSiteUrl(event.headers);

    if (!siteUrl) {
      return {
        statusCode: 500,

        headers: billingCorsHeaders,

        body: JSON.stringify({
          error: 'Site URL is not configured. Please set SITE_URL or DEPLOY_URL.',
        }),
      };
    }

    const body = parseCheckoutBody(event.body);
    if (!body) {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid JSON body' }),
      };
    }

    if (body.product !== undefined && !isStripeProductKind(body.product)) {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid product' }),
      };
    }

    if (body.plan !== undefined && !isStripePlanTarget(body.plan)) {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid plan' }),
      };
    }

    const productKind: StripeProductKind = isStripeProductKind(body.product)
      ? body.product
      : 'premium';
    const planTarget: StripePlanTarget = isStripePlanTarget(body.plan) ? body.plan : 'monthly';

    if (planTarget === 'yearly') {
      return {
        statusCode: 400,

        headers: billingCorsHeaders,

        body: JSON.stringify({
          error: 'Yearly plan is no longer available for new subscriptions',
        }),
      };
    }

    const authHeader = event.headers.authorization || event.headers.Authorization;

    const authResult = await authenticateRequest(authHeader);

    if ('error' in authResult) {
      return {
        statusCode: authResult.statusCode,

        headers: billingCorsHeaders,

        body: JSON.stringify({ error: authResult.error }),
      };
    }

    const { supabase, userId } = authResult;

    const { data: profile, error: profileError } = await supabase

      .from('profiles')

      .select(
        'stripe_customer_id, email, country, rank, lemon_trial_used, stripe_trial_start, billing_currency, preferred_locale',
      )

      .eq('id', userId)

      .single();

    if (profileError) {
      return {
        statusCode: 500,

        headers: billingCorsHeaders,

        body: JSON.stringify({ error: 'Failed to fetch user profile' }),
      };
    }

    const geoCountry = readGeoCountryFromHeaders(event.headers);
    const regionDecision = resolveCheckoutRegionDecision(
      {
        country: profile.country,
        geoCountry,
        billing_currency: profile.billing_currency as string | null,
        preferred_locale: profile.preferred_locale as string | null,
      },
      geoCountry,
      productKind,
    );

    if (regionDecision.action === 'block') {
      return {
        statusCode: 403,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: regionDecision.messageEn,
          error_code: regionDecision.code,
          message_ja: regionDecision.messageJa,
          message_en: regionDecision.messageEn,
        }),
      };
    }

    const checkoutKind = regionDecision.checkoutKind;

    if (checkoutKind === 'ineligible') {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error:
            'Stripe checkout is available only for Japan users. Please use the global checkout.',
        }),
      };
    }

    const isCoachingPlanCheckout = productKind === 'bundle' || productKind === 'coaching_plan';

    if (productKind === 'coaching') {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error:
            'Separate coaching add-on checkout is no longer available. Please upgrade your Premium plan to Coaching.',
        }),
      };
    }

    if (
      checkoutKind === 'japan_jpy' &&
      (productKind === 'premium' || isCoachingPlanCheckout) &&
      process.env.STRIPE_ENABLE_PREMIUM_CHECKOUT === 'false'
    ) {
      return {
        statusCode: 503,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: 'Stripe checkout is temporarily disabled. Please use the standard checkout.',
        }),
      };
    }

    const { data: subscriptionRow, error: subscriptionError } = await supabase

      .from('subscriptions')

      .select('provider, entitlement_state, status, trial_used, pending_cancel_status')

      .eq('user_id', userId)

      .maybeSingle();

    if (subscriptionError) {
      return {
        statusCode: 500,

        headers: billingCorsHeaders,

        body: JSON.stringify({ error: 'Failed to verify existing subscription' }),
      };
    }

    if (
      (productKind === 'premium' || isCoachingPlanCheckout) &&
      subscriptionRow &&
      isBlockingEntitlementState(subscriptionRow.entitlement_state, subscriptionRow.status)
    ) {
      const errorMessage =
        subscriptionRow.provider === 'apple' &&
        (subscriptionRow.entitlement_state === 'payment_issue_no_access' ||
          subscriptionRow.status === 'billing_retry')
          ? 'An Apple subscription is currently in payment recovery or billing retry. Please resolve payment in App Store settings.'
          : 'Premium subscription is already active';
      return {
        statusCode: 409,

        headers: billingCorsHeaders,

        body: JSON.stringify({ error: errorMessage }),
      };
    }

    if (
      (productKind === 'premium' || isCoachingPlanCheckout) &&
      profile.rank &&
      profile.rank !== 'free'
    ) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Premium subscription is already active' }),
      };
    }

    if (isCoachingPlanCheckout && (await userHasCurrentCoaching(supabase, userId))) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Coaching subscription is already active' }),
      };
    }

    const salesPlan = resolveSalesPlan({
      country: profile.country,
      geoCountry,
      billing_currency: profile.billing_currency,
    });
    const salesBlock = salesBlockForCheckout(
      salesPlan,
      isCoachingPlanCheckout ? 'lesson' : 'library',
      checkoutKind === 'global_usd_managed_payments',
    );
    if (salesBlock) {
      return {
        statusCode: 403,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: salesBlock.messageEn,
          error_code: salesBlock.code,
          message_ja: salesBlock.messageJa,
          message_en: salesBlock.messageEn,
        }),
      };
    }

    // Block duplicate Stripe Checkout creation for users with an active migration mapping.
    const migrationMapping = await fetchMigrationMappingForUser(supabase, userId);
    if (
      migrationMapping &&
      migrationMapping.verification_status !== 'cutover_completed'
    ) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: 'Subscription migration is in progress. Please contact support before starting a new plan.',
          error_code: 'migration_in_progress',
        }),
      };
    }

    const stripe = getStripeClient();

    let customerId = profile.stripe_customer_id;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: profile.email ?? undefined,

        metadata: {
          supabase_user_id: userId,
        },
      });

      customerId = customer.id;

      const { error: customerUpdateError } = await supabase

        .from('profiles')

        .update({ stripe_customer_id: customerId })

        .eq('id', userId);

      if (customerUpdateError) {
        return {
          statusCode: 500,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Failed to save Stripe customer' }),
        };
      }
    }

    const checkoutBillingCurrency: 'JPY' | 'USD' =
      checkoutKind === 'global_usd_managed_payments' ? 'USD' : 'JPY';
    const lookupKey = isCoachingPlanCheckout
      ? stripeCoachingPlanLookupKeyForCurrency(checkoutBillingCurrency)
      : stripeLookupKeyForPlan(productKind, planTarget, checkoutBillingCurrency);

    const price = await resolveStripePriceByLookupKey(stripe, lookupKey);

    if (checkoutKind === 'global_usd_managed_payments') {
      assertUsdPriceEligibleForManagedPayments(price);
    }

    const planCode = stripePlanCodeForLookupKey(lookupKey);

    const trialAlreadyUsed =
      subscriptionRow?.trial_used === true ||
      profile.lemon_trial_used === true ||
      profile.stripe_trial_start != null;
    // 7-day trial: Coaching plan only (not standalone Premium). Campaign discount for
    // the first paid month comes from billing_campaigns (target_plans: bundle_monthly).
    const willApplyTrial = isCoachingPlanCheckout && !trialAlreadyUsed;

    const campaignTargetPlan = resolveCampaignTargetPlan(productKind, planTarget);
    // Only Coaching plan monthly lookup keys may receive the Jan 2027 campaign coupon.
    // The Stripe coupon is product-level; applying it to retired add-on prices would zero them.
    const activeCampaign = shouldApplyCoachingPlanCampaignCoupon({
      productKind,
      lookupKey,
    })
      ? await findActiveBillingCampaign(supabase, {
          targetPlan: campaignTargetPlan,
          currency: checkoutBillingCurrency,
          willApplyTrial,
        })
      : null;

    let appliedCouponId: string | null = null;
    let appliedCampaignId: string | null = null;
    let couponFallbackReason: string | null = null;
    if (activeCampaign) {
      const targetProductIds = [productIdFromPrice(price)];
      const validation = await validateStripeCouponForCheckout(
        stripe,
        activeCampaign.stripe_coupon_id,
        checkoutBillingCurrency,
        targetProductIds,
      );
      if (validation.valid) {
        appliedCouponId = validation.couponId;
        appliedCampaignId = activeCampaign.id;
      } else {
        couponFallbackReason = validation.reason;
        // Never silently proceed to full-price checkout when a displayed campaign discount fails validation.
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'The displayed campaign discount is currently unavailable. Please refresh and try again.',
            error_code: 'campaign_discount_unavailable',
            reason: validation.reason,
          }),
        };
      }
    }

    const nowIso = new Date().toISOString();
    const { data: openIntent } = await supabase
      .from('checkout_intents')
      .select('id, provider_checkout_session_id, price_lookup_key, metadata')
      .eq('user_id', userId)
      .eq('provider', 'stripe')
      .eq('product_kind', productKind)
      .eq('status', 'checkout_created')
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const openIntentMeta =
      openIntent?.metadata != null &&
      typeof openIntent.metadata === 'object' &&
      !Array.isArray(openIntent.metadata)
        ? (openIntent.metadata as Record<string, unknown>)
        : {};
    const openIntentSecondaryKey =
      typeof openIntentMeta.coaching_price_lookup_key === 'string'
        ? openIntentMeta.coaching_price_lookup_key
        : null;
    const openIntentCouponId =
      typeof openIntentMeta.applied_coupon_id === 'string'
        ? openIntentMeta.applied_coupon_id
        : null;
    const openIntentTrialApplied = openIntentMeta.trial_applied === true;

    if (
      openIntent?.provider_checkout_session_id &&
      openIntent.price_lookup_key === lookupKey &&
      openIntentSecondaryKey === null &&
      openIntentCouponId === appliedCouponId &&
      openIntentTrialApplied === willApplyTrial
    ) {
      try {
        const existingSession =
          checkoutKind === 'global_usd_managed_payments'
            ? await stripe.checkout.sessions.retrieve(openIntent.provider_checkout_session_id, {
                apiVersion: STRIPE_MANAGED_PAYMENTS_API_VERSION,
              })
            : await stripe.checkout.sessions.retrieve(openIntent.provider_checkout_session_id);
        if (existingSession.status === 'open' && existingSession.url) {
          return {
            statusCode: 200,
            headers: billingCorsHeaders,
            body: JSON.stringify({
              sessionId: existingSession.id,
              url: existingSession.url,
            }),
          };
        }
      } catch {
        // Fall through and create a fresh checkout session when reuse lookup fails.
      }
    }

    const intentMetadata: Record<string, unknown> = {
      trial_applied: willApplyTrial,
      // LP/marketing window for Coaching plan only (bundle_monthly). Coupon IDs live in billing_campaigns.
      coaching_plan_marketing_window:
        isCoachingPlanCheckout &&
        isMarketingCampaignActive(
          checkoutBillingCurrency === 'JPY' ? 'domestic' : 'overseas',
        ),
    };
    if (appliedCampaignId) {
      intentMetadata.campaign_id = appliedCampaignId;
    }
    if (appliedCouponId) {
      intentMetadata.applied_coupon_id = appliedCouponId;
    }
    if (couponFallbackReason) {
      intentMetadata.coupon_fallback_reason = couponFallbackReason;
    }

    const { data: checkoutIntent, error: intentError } = await supabase

      .from('checkout_intents')

      .insert({
        user_id: userId,

        provider: 'stripe',

        product_kind: productKind,

        plan_code: planCode,

        price_lookup_key: lookupKey,

        provider_customer_id: customerId,

        livemode: price.livemode,

        metadata: intentMetadata,
      })

      .select('id')

      .single();

    if (intentError || !checkoutIntent) {
      return {
        statusCode: 500,

        headers: billingCorsHeaders,

        body: JSON.stringify({ error: 'Failed to create checkout intent' }),
      };
    }

    const sessionConfig = buildStripeCheckoutSessionCreateParams({
      customerId,
      userId,
      checkoutIntentId: checkoutIntent.id,
      productKind,
      lookupKey,
      priceId: price.id,
      secondaryPriceId: null,
      secondaryLookupKey: null,
      appliedCouponId,
      campaignId: appliedCampaignId,
      siteUrl,
      trialAlreadyUsed,
      applyTrial: willApplyTrial,
      sessionKind: checkoutKind,
      checkoutLocale: normalizeAppLocale(
        typeof profile.preferred_locale === 'string' ? profile.preferred_locale : null,
      ),
    });

    let discountStrippedForManagedPayments = false;
    let session;
    try {
      session = await createStripeCheckoutSessionOnStripe(stripe, sessionConfig, checkoutKind, {
        onDiscountFallback: () => {
          discountStrippedForManagedPayments = true;
        },
      });
    } catch (createError) {
      const errorDetail =
        createError instanceof Error ? createError.message.slice(0, 240) : 'checkout_create_failed';
      await supabase
        .from('checkout_intents')
        .update({
          status: 'failed',
          metadata: {
            ...intentMetadata,
            create_error: errorDetail,
            failed_at: new Date().toISOString(),
          },
        })
        .eq('id', checkoutIntent.id);
      if (createError instanceof StripeDiscountUnavailableError) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'The displayed campaign discount is currently unavailable for this checkout. Please refresh and try again.',
            error_code: 'campaign_discount_unavailable',
          }),
        };
      }
      throw createError;
    }

    const finalMetadata = discountStrippedForManagedPayments
      ? { ...intentMetadata, managed_payments_discount_stripped: true }
      : intentMetadata;

    const { error: checkoutIntentUpdateError } = await supabase

      .from('checkout_intents')

      .update({
        provider_checkout_session_id: session.id,

        status: 'checkout_created',

        metadata: finalMetadata,
      })

      .eq('id', checkoutIntent.id);

    if (checkoutIntentUpdateError) {
      return {
        statusCode: 500,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Failed to update checkout intent' }),
      };
    }

    return {
      statusCode: 200,

      headers: billingCorsHeaders,

      body: JSON.stringify({
        sessionId: session.id,

        url: session.url,
      }),
    };
  } catch {
    return {
      statusCode: 500,

      headers: billingCorsHeaders,

      body: JSON.stringify({
        error: 'Internal server error',
      }),
    };
  }
};
