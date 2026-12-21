import type { Handler } from '@netlify/functions';
import type Stripe from 'stripe';
import {
  authenticateRequest,
  billingCorsHeaders,
  extractActiveScheduleId,
  extractSubscriptionItemsByKind,
  getStripeClient,
  getUserStripeCoachingSubscription,
  getUserStripeSubscription,
  mirrorStripeSubscription,
  parseStripeBillingProduct,
  resolveBundleCoachingRemovalForSubscription,
  resolveStripePriceByLookupKey,
  retrieveExpandedStripeSubscription,
  stripeLookupKeyForPlan,
  STRIPE_SUBSCRIPTION_EXPAND,
} from './lib/stripeBilling';
import { scheduleBundleCoachingRemoval } from './stripeCancelSubscription';
import { scheduleStripePlanChange } from './stripeChangePlan';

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

    const stripe = getStripeClient();
    const current = await retrieveExpandedStripeSubscription(stripe, row.provider_subscription_id);
    if (current.status !== 'active' && current.status !== 'trialing') {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Resume is not available for this Stripe subscription' }),
      };
    }
    const {
      premium: premiumItem,
      coaching: coachingItem,
      coachingPlan: coachingPlanItem,
    } = extractSubscriptionItemsByKind(current);
    const isSingleCoachingPlan = product === 'coaching' && coachingPlanItem !== null;
    const isBundledCoaching =
      product === 'coaching' && premiumItem !== null && coachingItem !== null;

    if (isSingleCoachingPlan || isBundledCoaching) {
      if (current.cancel_at_period_end) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'Resume your Premium subscription to keep coaching active',
          }),
        };
      }
      const activeScheduleId = extractActiveScheduleId(current);
      const bundleRemoval = await resolveBundleCoachingRemovalForSubscription(stripe, current);
      if (!activeScheduleId || !bundleRemoval.scheduled) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Subscription is not scheduled to cancel' }),
        };
      }

      await stripe.subscriptionSchedules.release(activeScheduleId);
      const refreshed = await retrieveExpandedStripeSubscription(stripe, current.id);
      await mirrorStripeSubscription(supabase, refreshed, { stripe });
      await supabase.from('subscription_events').insert({
        user_id: userId,
        provider: 'stripe',
        event_type: 'coaching_pending_cancel_cleared',
        provider_event_id: null,
        payload: {
          provider_subscription_id: refreshed.id,
          product: 'coaching',
          bundled: isBundledCoaching,
          single_coaching_plan: isSingleCoachingPlan,
          reason: 'user_resume_before_period_end',
        },
        processing_status: 'processed',
        processed_at: new Date().toISOString(),
        livemode: refreshed.livemode,
      });

      return {
        statusCode: 200,
        headers: billingCorsHeaders,
        body: JSON.stringify({ ok: true, cleared_scheduled_cancel: true }),
      };
    }

    if (!current.cancel_at_period_end) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Subscription is not scheduled to cancel' }),
      };
    }

    const shouldRestoreBundleCoachingRemoval =
      product === 'premium' &&
      premiumItem !== null &&
      coachingItem !== null &&
      current.metadata?.bundle_coaching_cancelled === 'true';
    const shouldRestoreSingleCoachingDowngrade =
      product === 'premium' &&
      coachingPlanItem !== null &&
      current.metadata?.bundle_coaching_cancelled === 'true';

    let updated: Stripe.Subscription = await stripe.subscriptions.update(current.id, {
      cancel_at_period_end: false,
      ...(shouldRestoreBundleCoachingRemoval || shouldRestoreSingleCoachingDowngrade
        ? { metadata: { ...(current.metadata ?? {}), bundle_coaching_cancelled: '' } }
        : {}),
      expand: [...STRIPE_SUBSCRIPTION_EXPAND],
    });

    if (shouldRestoreBundleCoachingRemoval && premiumItem && coachingItem) {
      await scheduleBundleCoachingRemoval(stripe, updated, premiumItem, coachingItem);
      updated = await retrieveExpandedStripeSubscription(stripe, current.id);
    } else if (shouldRestoreSingleCoachingDowngrade && coachingPlanItem) {
      const billingCurrency = coachingPlanItem.currency === 'USD' ? 'USD' : 'JPY';
      const premiumPrice = await resolveStripePriceByLookupKey(
        stripe,
        stripeLookupKeyForPlan('premium', 'monthly', billingCurrency),
      );
      const targetProductId =
        typeof premiumPrice.product === 'string'
          ? premiumPrice.product
          : (premiumPrice.product?.id ?? null);
      await scheduleStripePlanChange(stripe, updated, premiumPrice.id, targetProductId);
      updated = await retrieveExpandedStripeSubscription(stripe, current.id);
    }

    await mirrorStripeSubscription(supabase, updated, { stripe });
    await supabase.from('subscription_events').insert({
      user_id: userId,
      provider: 'stripe',
      event_type:
        product === 'coaching' ? 'coaching_pending_cancel_cleared' : 'pending_cancel_cleared',
      provider_event_id: null,
      payload: {
        provider_subscription_id: updated.id,
        product,
        reason: 'user_resume_before_period_end',
      },
      processing_status: 'processed',
      processed_at: new Date().toISOString(),
      livemode: updated.livemode,
    });

    return {
      statusCode: 200,
      headers: billingCorsHeaders,
      body: JSON.stringify({ ok: true, cleared_scheduled_cancel: true }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Internal server error' }),
    };
  }
};