import type { Handler } from '@netlify/functions';
import Stripe from 'stripe';
import {
  STRIPE_SUBSCRIPTION_EXPAND,
  assertUsdPriceEligibleForManagedPayments,
  authenticateRequest,
  billingCorsHeaders,
  extractActiveScheduleId,
  extractPreservedPhaseItemDiscounts,
  extractSubscriptionItemsByKind,
  getStripeClient,
  getUserStripeSubscription,
  mirrorStripeSubscription,
  resolvePreservedScheduleDiscounts,
  resolveStripePriceByLookupKey,
  retrieveExpandedStripeSubscription,
  stripeCoachingPlanLookupKeyForCurrency,
  stripeLookupKeyForPlan,
  stripePlanCodeForLookupKey,
  userHasCurrentCoaching,
} from './lib/stripeBilling';

type ChangePlanBody = { target?: unknown };

export type StripeChangePlanTarget = 'monthly' | 'yearly' | 'coaching_monthly';

const parseTarget = (body: string | null): StripeChangePlanTarget | null => {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as ChangePlanBody;
    if (
      parsed.target === 'monthly' ||
      parsed.target === 'yearly' ||
      parsed.target === 'coaching_monthly'
    ) {
      return parsed.target;
    }
    return null;
  } catch {
    return null;
  }
};

const isStripePaymentFailureError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { type?: unknown; statusCode?: unknown; code?: unknown };
  if (record.type === 'StripeCardError' || record.type === 'card_error') return true;
  if (record.statusCode === 402) return true;
  return (
    record.code === 'card_declined' ||
    record.code === 'payment_intent_authentication_failure' ||
    record.code === 'insufficient_funds'
  );
};

export const scheduleStripePlanChange = async (
  stripe: Stripe,
  current: Stripe.Subscription,
  targetPriceId: string,
  targetProductId?: string | null,
): Promise<void> => {
  const schedule = await stripe.subscriptionSchedules.create({ from_subscription: current.id });
  const currentPhase = schedule.current_phase;
  const phaseStart = currentPhase?.start_date ?? current.current_period_start;
  const phaseEnd = currentPhase?.end_date ?? current.current_period_end;
  const currentItem = current.items.data[0] ?? null;
  const currentPriceId = currentItem?.price.id ?? null;
  if (!currentItem || !currentPriceId) {
    throw new Error('Subscription item not found');
  }
  const quantity = currentItem.quantity ?? 1;
  const firstPhaseTrialEnd = schedule.phases?.[0]?.trial_end;
  const trialEndCandidate = firstPhaseTrialEnd ?? current.trial_end;
  const trialEnd =
    typeof trialEndCandidate === 'number' && trialEndCandidate > phaseStart
      ? trialEndCandidate
      : undefined;

  try {
    const { currentPhaseDiscounts, nextPhaseDiscounts } = await resolvePreservedScheduleDiscounts(
      stripe,
      schedule,
      current,
      phaseEnd,
      targetProductId ? [targetProductId] : [],
    );
    const currentItemDiscounts = extractPreservedPhaseItemDiscounts(schedule, currentPriceId);

    await stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: 'release',
      phases: [
        {
          start_date: phaseStart,
          end_date: phaseEnd,
          items: [
            {
              price: currentPriceId,
              quantity,
              ...(currentItemDiscounts.length > 0 ? { discounts: currentItemDiscounts } : {}),
            },
          ],
          proration_behavior: 'none',
          ...(trialEnd ? { trial_end: trialEnd } : {}),
          ...(currentPhaseDiscounts.length > 0 ? { discounts: currentPhaseDiscounts } : {}),
        },
        {
          start_date: phaseEnd,
          items: [{ price: targetPriceId, quantity }],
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
    const target = parseTarget(event.body);
    if (!target) {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid target. Use monthly or coaching_monthly.' }),
      };
    }
    if (target === 'yearly') {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Switching to the yearly plan is no longer available' }),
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
    const row = await getUserStripeSubscription(supabase, userId);
    if (!row?.provider_subscription_id) {
      return {
        statusCode: 404,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Stripe subscription not found' }),
      };
    }
    if (
      row.entitlement_state !== 'active' ||
      row.pending_cancel_status != null ||
      row.pending_status != null
    ) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Plan change is not available in the current state' }),
      };
    }
    const stripe = getStripeClient();
    const current = await retrieveExpandedStripeSubscription(stripe, row.provider_subscription_id);
    if (
      (current.status !== 'active' && current.status !== 'trialing') ||
      current.cancel_at_period_end
    ) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: 'Plan change is not available for this Stripe subscription',
        }),
      };
    }
    const {
      premium: premiumItem,
      coaching: bundledCoachingItem,
      coachingPlan: coachingPlanItem,
    } = extractSubscriptionItemsByKind(current);
    if (bundledCoachingItem) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: 'Plan change is not available while coaching is bundled with this subscription',
        }),
      };
    }
    if (extractActiveScheduleId(current)) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Plan change already scheduled', scheduled: true }),
      };
    }

    const billingCurrency = row.billing_currency === 'USD' ? 'USD' : 'JPY';

    if (target === 'coaching_monthly') {
      if (row.plan_code !== 'core_monthly' || !premiumItem || coachingPlanItem) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'Immediate coaching upgrade is only available for active monthly Premium plans',
          }),
        };
      }
      if (current.status !== 'active') {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'Immediate coaching upgrade requires an active paid Premium subscription',
          }),
        };
      }
      if (current.items.data.length !== 1) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'Plan change is not available for multi-item subscriptions',
          }),
        };
      }
      if (await userHasCurrentCoaching(supabase, userId)) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Coaching subscription is already active' }),
        };
      }

      const coachingPrice = await resolveStripePriceByLookupKey(
        stripe,
        stripeCoachingPlanLookupKeyForCurrency(billingCurrency),
      );
      if (billingCurrency === 'USD') {
        assertUsdPriceEligibleForManagedPayments(coachingPrice);
      }

      let updated: Stripe.Subscription;
      try {
        updated = await stripe.subscriptions.update(current.id, {
          items: [{ id: premiumItem.itemId, price: coachingPrice.id }],
          proration_behavior: 'always_invoice',
          payment_behavior: 'error_if_incomplete',
          expand: [...STRIPE_SUBSCRIPTION_EXPAND],
        });
      } catch (upgradeError) {
        if (isStripePaymentFailureError(upgradeError)) {
          return {
            statusCode: 402,
            headers: billingCorsHeaders,
            body: JSON.stringify({
              error:
                'Immediate payment for the prorated upgrade failed. Please update your payment method and try again.',
              error_code: 'payment_failed',
            }),
          };
        }
        throw upgradeError;
      }

      await mirrorStripeSubscription(supabase, updated, { stripe });
      await supabase.from('subscription_events').insert({
        user_id: userId,
        provider: 'stripe',
        event_type: 'plan_upgraded_to_coaching',
        provider_event_id: null,
        payload: {
          provider_subscription_id: updated.id,
          from_plan_code: row.plan_code,
          to_plan_code: stripePlanCodeForLookupKey(coachingPrice.lookup_key ?? null),
          to_price_lookup_key: coachingPrice.lookup_key,
          proration_behavior: 'always_invoice',
        },
        processing_status: 'processed',
        processed_at: new Date().toISOString(),
        livemode: updated.livemode,
      });

      return {
        statusCode: 200,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          ok: true,
          upgraded: true,
          plan_code: stripePlanCodeForLookupKey(coachingPrice.lookup_key ?? null),
        }),
      };
    }

    if (row.plan_code === 'core_monthly') {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Already on the requested plan' }),
      };
    }

    const price = await resolveStripePriceByLookupKey(
      stripe,
      stripeLookupKeyForPlan('premium', target, billingCurrency),
    );

    const targetProductId =
      typeof price.product === 'string' ? price.product : (price.product?.id ?? null);
    await scheduleStripePlanChange(stripe, current, price.id, targetProductId);

    const refreshed = await retrieveExpandedStripeSubscription(stripe, current.id);
    await mirrorStripeSubscription(supabase, refreshed, { stripe });
    await supabase.from('subscription_events').insert({
      user_id: userId,
      provider: 'stripe',
      event_type: 'pending_plan_scheduled',
      provider_event_id: null,
      payload: {
        provider_subscription_id: current.id,
        pending_plan_code: stripePlanCodeForLookupKey(price.lookup_key ?? null),
        pending_price_lookup_key: price.lookup_key,
        pending_plan_effective_at: new Date(current.current_period_end * 1000).toISOString(),
      },
      processing_status: 'processed',
      processed_at: new Date().toISOString(),
      livemode: refreshed.livemode,
    });

    return {
      statusCode: 200,
      headers: billingCorsHeaders,
      body: JSON.stringify({ ok: true, scheduled: true }),
    };
  } catch {
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Internal server error' }),
    };
  }
};