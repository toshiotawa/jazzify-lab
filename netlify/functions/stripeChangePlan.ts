import { createHash } from 'node:crypto';
import type { Handler } from '@netlify/functions';
import Stripe from 'stripe';
import {
  fetchMigrationMappingByStripeSubId,
  verifyStripeSubscriptionAgainstMapping,
} from './lib/billingMigration';
import { isKnownStripePriceId } from '../../src/utils/stripePriceCatalog';
import {
  STRIPE_SUBSCRIPTION_EXPAND,
  authenticateRequest,
  billingCorsHeaders,
  extractActiveScheduleId,
  extractPreservedPhaseItemDiscounts,
  extractSubscriptionItemsByKind,
  getStripeClient,
  getUserStripeSubscription,
  mirrorStripeSubscription,
  resolveExpectedStripeLivemode,
  resolvePreservedScheduleDiscounts,
  resolveStripePriceByLookupKey,
  retrieveExpandedStripeSubscription,
  stripeCoachingPlanLookupKeyForCurrency,
  stripeLookupKeyForPlan,
  stripePlanCodeForLookupKey,
  stripePlanCodeForPriceId,
  canonicalLookupKeyForPrice,
  userHasCurrentCoaching,
} from './lib/stripeBilling';

type ChangePlanBody = {
  action?: unknown;
  target?: unknown;
  proration_date?: unknown;
};

export type StripeChangePlanTarget = 'monthly' | 'yearly' | 'coaching_monthly';

const parseRequestBody = (
  body: string | null,
): {
  action: 'preview' | 'confirm';
  target: StripeChangePlanTarget | null;
  prorationDate: number | null;
} => {
  if (!body) {
    return { action: 'confirm', target: null, prorationDate: null };
  }
  try {
    const parsed = JSON.parse(body) as ChangePlanBody;
    const action: 'preview' | 'confirm' = parsed.action === 'preview' ? 'preview' : 'confirm';
    const target: StripeChangePlanTarget | null =
      parsed.target === 'monthly' ||
      parsed.target === 'yearly' ||
      parsed.target === 'coaching_monthly'
        ? parsed.target
        : null;
    const prorationDate =
      typeof parsed.proration_date === 'number' && Number.isInteger(parsed.proration_date) && parsed.proration_date > 0
        ? parsed.proration_date
        : null;
    return { action, target, prorationDate };
  } catch {
    return { action: 'confirm', target: null, prorationDate: null };
  }
};

const PREVIEW_TTL_SECONDS = 600;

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
    const { action, target, prorationDate } = parseRequestBody(event.body);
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
    let verifiedProductIds: readonly string[] | undefined;
    if (current.items.data.some(item => !item.price.lookup_key && !isKnownStripePriceId(item.price.id))) {
      const mapping = await fetchMigrationMappingByStripeSubId(supabase, row.provider_subscription_id);
      if (
        mapping?.verification_status !== 'cutover_completed' ||
        mapping.user_id !== userId ||
        mapping.verified_product_ids.length === 0 ||
        current.items.data.length !== 1 ||
        !verifyStripeSubscriptionAgainstMapping(current, mapping, resolveExpectedStripeLivemode()).ok
      ) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Unable to verify the migrated Stripe subscription' }),
        };
      }
      verifiedProductIds = mapping.verified_product_ids;
    }
    const {
      premium: premiumItem,
      coaching: bundledCoachingItem,
      coachingPlan: coachingPlanItem,
    } = extractSubscriptionItemsByKind(current, { verifiedProductIds });
    if (verifiedProductIds && (
      !premiumItem || premiumItem.planCode !== row.plan_code || premiumItem.currency !== row.billing_currency
    )) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Migrated Stripe plan or currency mismatch' }),
      };
    }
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

    if (target === 'monthly' && billingCurrency === 'JPY') {
      return {
        statusCode: 403,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          error: 'Library-only subscriptions are not available in Japan.',
          error_code: 'japan_library_only_unavailable',
        }),
      };
    }

    if (target === 'coaching_monthly') {
      if (billingCurrency === 'USD') {
        return {
          statusCode: 403,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'The Lesson plan is only available in Japan.',
            error_code: 'overseas_lesson_unavailable',
          }),
        };
      }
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

      if (action === 'preview') {
        const previewProrationDate = Math.floor(Date.now() / 1000);
        const customerId =
          typeof current.customer === 'string' ? current.customer : (current.customer?.id ?? null);
        if (!customerId) {
          return {
            statusCode: 500,
            headers: billingCorsHeaders,
            body: JSON.stringify({ error: 'Stripe customer not found' }),
          };
        }
        const preview = await stripe.invoices.retrieveUpcoming({
          customer: customerId,
          subscription: current.id,
          subscription_items: [{ id: premiumItem.itemId, price: coachingPrice.id }],
          subscription_proration_behavior: 'always_invoice',
          subscription_proration_date: previewProrationDate,
        });
        if (!Number.isSafeInteger(preview.amount_due)) {
          return {
            statusCode: 502,
            headers: billingCorsHeaders,
            body: JSON.stringify({ error: 'Upgrade preview amount unavailable' }),
          };
        }
        const nextRecurringMinor =
          typeof coachingPrice.unit_amount === 'number' ? coachingPrice.unit_amount : null;
        return {
          statusCode: 200,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            ok: true,
            preview: true,
            currency: billingCurrency,
            amount_due_minor: preview.amount_due,
            proration_date: previewProrationDate,
            expires_at: new Date((previewProrationDate + PREVIEW_TTL_SECONDS) * 1000).toISOString(),
            next_billing_date: new Date(current.current_period_end * 1000).toISOString(),
            next_billing_amount_minor: nextRecurringMinor,
          }),
        };
      }

      const nowSec = Math.floor(Date.now() / 1000);
      if (
        prorationDate === null ||
        prorationDate > nowSec ||
        nowSec - prorationDate >= PREVIEW_TTL_SECONDS
      ) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({
            error: 'Upgrade preview has expired. Please review the updated estimate and confirm again.',
            error_code: 'preview_expired',
          }),
        };
      }

      const updateParams: Stripe.SubscriptionUpdateParams = {
        items: [{ id: premiumItem.itemId, price: coachingPrice.id }],
        proration_behavior: 'always_invoice',
        payment_behavior: 'error_if_incomplete',
        proration_date: prorationDate,
        expand: [...STRIPE_SUBSCRIPTION_EXPAND],
      };
      const scope = createHash('sha256')
        .update(JSON.stringify([userId, current.id, prorationDate]))
        .digest('hex');

      let updated: Stripe.Subscription;
      try {
        updated = await stripe.subscriptions.update(current.id, updateParams, {
          idempotencyKey: `upgrade_coaching:${scope}`,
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

      // Stripe mutation succeeded: treat DB mirror errors or ignored results as pending_sync
      // so the client never prompts the user to pay again.
      let syncPending = false;
      try {
        const mirrorResult = await mirrorStripeSubscription(supabase, updated, {
          stripe,
          source: 'stripe_change_plan',
        });
        if (mirrorResult.kind === 'ignored') {
          syncPending = true;
        }
      } catch {
        syncPending = true;
      }

      if (!syncPending) {
        await supabase.from('subscription_events').insert({
          user_id: userId,
          provider: 'stripe',
          event_type: 'plan_upgraded_to_coaching',
          provider_event_id: null,
          payload: {
            provider_subscription_id: updated.id,
            from_plan_code: row.plan_code,
            to_plan_code: stripePlanCodeForPriceId(coachingPrice.id) !== 'unknown'
              ? stripePlanCodeForPriceId(coachingPrice.id)
              : stripePlanCodeForLookupKey(coachingPrice.lookup_key ?? null),
            to_price_lookup_key: canonicalLookupKeyForPrice(
              coachingPrice.id,
              coachingPrice.lookup_key,
            ),
            proration_behavior: 'always_invoice',
            proration_date: prorationDate,
          },
          processing_status: 'processed',
          processed_at: new Date().toISOString(),
          livemode: updated.livemode,
        });
      }

      return {
        statusCode: syncPending ? 202 : 200,
        headers: billingCorsHeaders,
        body: JSON.stringify({
          ok: true,
          upgraded: true,
          pending_sync: syncPending,
          plan_code: stripePlanCodeForPriceId(coachingPrice.id) !== 'unknown'
            ? stripePlanCodeForPriceId(coachingPrice.id)
            : stripePlanCodeForLookupKey(coachingPrice.lookup_key ?? null),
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
        pending_plan_code: stripePlanCodeForPriceId(price.id) !== 'unknown'
          ? stripePlanCodeForPriceId(price.id)
          : stripePlanCodeForLookupKey(price.lookup_key ?? null),
        pending_price_lookup_key: canonicalLookupKeyForPrice(price.id, price.lookup_key),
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
