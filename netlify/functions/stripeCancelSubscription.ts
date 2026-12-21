import type { Handler } from '@netlify/functions';
import Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  STRIPE_SUBSCRIPTION_EXPAND,
  authenticateRequest,
  billingCorsHeaders,
  buildPreservedPhaseItemDiscounts,
  extractActiveScheduleId,
  extractPreservedPhaseItemDiscounts,
  extractSubscriptionItemsByKind,
  getStripeClient,
  getUserStripeCoachingSubscription,
  getUserStripeSubscription,
  mirrorStripeSubscription,
  parseStripeBillingProduct,
  resolveBundleCoachingRemovalForSubscription,
  resolvePreservedScheduleDiscounts,
  resolveStripePriceByLookupKey,
  retrieveExpandedStripeSubscription,
  stripeLookupKeyForPlan,
  type StripeBillingProductParam,
  type StripeSubscriptionItemInfo,
} from './lib/stripeBilling';
import { scheduleStripePlanChange } from './stripeChangePlan';

interface StripeCancelContext {
  supabase: SupabaseClient;
  stripe: Stripe;
  userId: string;
  product: StripeBillingProductParam;
}

export const scheduleBundleCoachingRemoval = async (
  stripe: Stripe,
  current: Stripe.Subscription,
  premiumItem: StripeSubscriptionItemInfo,
  coachingItem: StripeSubscriptionItemInfo,
): Promise<string> => {
  const schedule = await stripe.subscriptionSchedules.create({ from_subscription: current.id });
  const currentPhase = schedule.current_phase;
  const phaseStart = currentPhase?.start_date ?? current.current_period_start;
  const phaseEnd = currentPhase?.end_date ?? current.current_period_end;
  const firstPhaseTrialEnd = schedule.phases?.[0]?.trial_end;
  const trialEndCandidate = firstPhaseTrialEnd ?? current.trial_end;
  const trialEnd =
    typeof trialEndCandidate === 'number' && trialEndCandidate > phaseStart
      ? trialEndCandidate
      : undefined;

  try {
    const { currentPhaseDiscounts, nextPhaseDiscounts, couponAppliesToProducts } =
      await resolvePreservedScheduleDiscounts(stripe, schedule, current, phaseEnd, [
        premiumItem.productId,
      ]);
    const {
      currentPhaseItemDiscounts: premiumCurrentItemDiscounts,
      nextPhaseItemDiscounts: premiumNextItemDiscounts,
    } = buildPreservedPhaseItemDiscounts(
      schedule,
      current,
      premiumItem.priceId,
      phaseEnd,
      premiumItem.productId,
      { couponAppliesToProducts },
    );
    const coachingItemDiscounts = extractPreservedPhaseItemDiscounts(schedule, coachingItem.priceId);

    await stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: 'release',
      phases: [
        {
          start_date: phaseStart,
          end_date: phaseEnd,
          items: [
            {
              price: premiumItem.priceId,
              quantity: premiumItem.quantity,
              ...(premiumCurrentItemDiscounts.length > 0
                ? { discounts: premiumCurrentItemDiscounts }
                : {}),
            },
            {
              price: coachingItem.priceId,
              quantity: coachingItem.quantity,
              ...(coachingItemDiscounts.length > 0 ? { discounts: coachingItemDiscounts } : {}),
            },
          ],
          proration_behavior: 'none',
          ...(trialEnd ? { trial_end: trialEnd } : {}),
          ...(currentPhaseDiscounts.length > 0 ? { discounts: currentPhaseDiscounts } : {}),
        },
        {
          start_date: phaseEnd,
          items: [
            {
              price: premiumItem.priceId,
              quantity: premiumItem.quantity,
              ...(premiumNextItemDiscounts.length > 0
                ? { discounts: premiumNextItemDiscounts }
                : {}),
            },
          ],
          iterations: 1,
          proration_behavior: 'none',
          ...(nextPhaseDiscounts.length > 0 ? { discounts: nextPhaseDiscounts } : {}),
        },
      ],
    });
  } catch (error) {
    await stripe.subscriptionSchedules.release(schedule.id).catch(() => undefined);
    throw error;
  }

  return new Date(phaseEnd * 1000).toISOString();
};

export const cancelStripeSubscriptionWithScheduleRelease = async (
  ctx: StripeCancelContext,
  current: Stripe.Subscription,
): Promise<Stripe.Subscription> => {
  const { supabase, stripe, userId, product } = ctx;

  let preserveBundleCoachingCancel = false;
  if (product === 'premium') {
    const activeScheduleId = extractActiveScheduleId(current);
    if (activeScheduleId) {
      const bundleRemoval = await resolveBundleCoachingRemovalForSubscription(stripe, current);
      preserveBundleCoachingCancel = bundleRemoval.scheduled;
      await stripe.subscriptionSchedules.release(activeScheduleId);
      await supabase.from('subscription_events').insert({
        user_id: userId,
        provider: 'stripe',
        event_type: preserveBundleCoachingCancel
          ? 'coaching_pending_cancel_preserved'
          : 'pending_plan_cancelled',
        provider_event_id: null,
        payload: {
          provider_subscription_id: current.id,
          reason: 'subscription_cancel_scheduled',
        },
        processing_status: 'processed',
        processed_at: new Date().toISOString(),
        livemode: current.livemode,
      });
    }
  }

  const nextMetadata: Stripe.MetadataParam | undefined = preserveBundleCoachingCancel
    ? { ...(current.metadata ?? {}), bundle_coaching_cancelled: 'true' }
    : undefined;

  const updated = await stripe.subscriptions.update(current.id, {
    cancel_at_period_end: true,
    ...(nextMetadata ? { metadata: nextMetadata } : {}),
    expand: [...STRIPE_SUBSCRIPTION_EXPAND],
  });
  await mirrorStripeSubscription(supabase, updated, { stripe });
  await supabase.from('subscription_events').insert({
    user_id: userId,
    provider: 'stripe',
    event_type:
      product === 'coaching' ? 'coaching_pending_cancel_scheduled' : 'pending_cancel_scheduled',
    provider_event_id: null,
    payload: {
      provider_subscription_id: updated.id,
      product,
      pending_cancel_effective_at: new Date(updated.current_period_end * 1000).toISOString(),
    },
    processing_status: 'processed',
    processed_at: new Date().toISOString(),
    livemode: updated.livemode,
  });

  return updated;
};

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: billingCorsHeaders };
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    const product = parseStripeBillingProduct(event.body);
    if (product === 'invalid') {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid product' }),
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
    const row =
      product === 'coaching'
        ? await getUserStripeCoachingSubscription(supabase, userId)
        : await getUserStripeSubscription(supabase, userId);
    if (!row?.provider_subscription_id) {
      return {
        statusCode: 404,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Stripe subscription not found' }),
      };
    }
    if (row.entitlement_state !== 'active' || row.pending_cancel_status != null) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Cancellation is not available in the current state' }),
      };
    }

    const stripe = getStripeClient();
    const current = await retrieveExpandedStripeSubscription(stripe, row.provider_subscription_id);
    if (current.status !== 'active' && current.status !== 'trialing') {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: 'Cancellation is not available for this Stripe subscription',
        }),
      };
    }
    if (current.cancel_at_period_end) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Cancellation already scheduled', scheduled: true }),
      };
    }

    const {
      premium: premiumItem,
      coaching: coachingItem,
      coachingPlan: coachingPlanItem,
    } = extractSubscriptionItemsByKind(current);
    const isSingleCoachingPlanDowngrade = product === 'coaching' && coachingPlanItem !== null;
    const isBundledCoachingCancel =
      product === 'coaching' && premiumItem !== null && coachingItem !== null;

    if (isSingleCoachingPlanDowngrade) {
      if (extractActiveScheduleId(current)) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Cancellation already scheduled', scheduled: true }),
        };
      }
      const billingCurrency = coachingPlanItem.currency === 'USD' ? 'USD' : 'JPY';
      const premiumPrice = await resolveStripePriceByLookupKey(
        stripe,
        stripeLookupKeyForPlan('premium', 'monthly', billingCurrency),
      );
      const targetProductId =
        typeof premiumPrice.product === 'string'
          ? premiumPrice.product
          : (premiumPrice.product?.id ?? null);
      await scheduleStripePlanChange(stripe, current, premiumPrice.id, targetProductId);
      const effectiveAt = new Date(current.current_period_end * 1000).toISOString();
      const refreshed = await retrieveExpandedStripeSubscription(stripe, current.id);
      await mirrorStripeSubscription(supabase, refreshed, { stripe });
      await supabase.from('subscription_events').insert({
        user_id: userId,
        provider: 'stripe',
        event_type: 'coaching_pending_cancel_scheduled',
        provider_event_id: null,
        payload: {
          provider_subscription_id: refreshed.id,
          product: 'coaching',
          bundled: false,
          single_coaching_plan: true,
          downgrade_to: 'core_monthly',
          pending_cancel_effective_at: effectiveAt,
        },
        processing_status: 'processed',
        processed_at: new Date().toISOString(),
        livemode: refreshed.livemode,
      });

      return {
        statusCode: 200,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          ok: true,
          scheduled: true,
          effective_at: effectiveAt,
        }),
      };
    }

    if (isBundledCoachingCancel) {
      if (extractActiveScheduleId(current)) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Cancellation already scheduled', scheduled: true }),
        };
      }
      const effectiveAt = await scheduleBundleCoachingRemoval(
        stripe,
        current,
        premiumItem,
        coachingItem,
      );
      const refreshed = await retrieveExpandedStripeSubscription(stripe, current.id);
      await mirrorStripeSubscription(supabase, refreshed, { stripe });
      await supabase.from('subscription_events').insert({
        user_id: userId,
        provider: 'stripe',
        event_type: 'coaching_pending_cancel_scheduled',
        provider_event_id: null,
        payload: {
          provider_subscription_id: refreshed.id,
          product: 'coaching',
          bundled: true,
          pending_cancel_effective_at: effectiveAt,
        },
        processing_status: 'processed',
        processed_at: new Date().toISOString(),
        livemode: refreshed.livemode,
      });

      return {
        statusCode: 200,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          ok: true,
          scheduled: true,
          effective_at: effectiveAt,
        }),
      };
    }

    const updated = await cancelStripeSubscriptionWithScheduleRelease(
      { supabase, stripe, userId, product },
      current,
    );

    return {
      statusCode: 200,
      headers: billingCorsHeaders,
      body: JSON.stringify({
        ok: true,
        scheduled: true,
        effective_at: new Date(updated.current_period_end * 1000).toISOString(),
      }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Internal server error' }),
    };
  }
};