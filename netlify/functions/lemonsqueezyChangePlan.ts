import {
  currencyForVariantId,
  noTrialVariantForPlanCode,
} from './lib/lemonPlanCatalog';
import {
  assertSubscriptionActionAllowed,
  isPendingCancelScheduled,
  targetPlanCodeForChange,
} from './lib/lemonSubscriptionGuard';
import {
  authenticateRequest,
  billingCorsHeaders,
  fetchLemonSubscription,
  getUserLemonSubscription,
} from './lib/lemonNetlifyCommon';
import {
  claimLegacyLemonOperation,
  releaseLegacyLemonOperation,
} from './lib/billingMigration';

interface NetlifyEvent {
  httpMethod: string;
  headers: Record<string, string | undefined>;
  body: string | null;
}

const parseTarget = (body: string | null): 'monthly' | 'yearly' | null => {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as { target?: unknown };
    if (parsed.target === 'monthly' || parsed.target === 'yearly') {
      return parsed.target;
    }
    return null;
  } catch {
    return null;
  }
};

const resolveEffectiveAt = (
  renewsAt: string | null,
  endsAt: string | null,
  fallback: string | null,
): string | null => renewsAt ?? endsAt ?? fallback;

export const handler = async (event: NetlifyEvent) => {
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
    const target = parseTarget(event.body);
    if (!target) {
      return {
        statusCode: 400,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Invalid target. Use monthly.' }),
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
    const subscriptionRow = await getUserLemonSubscription(supabase, userId);
    if (!subscriptionRow?.provider_subscription_id) {
      return {
        statusCode: 404,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Lemon subscription not found' }),
      };
    }

    const nextPlanCode = targetPlanCodeForChange(subscriptionRow.plan_code, target);
    if (nextPlanCode === subscriptionRow.plan_code) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Already on the requested plan' }),
      };
    }
    if (subscriptionRow.pending_status !== null) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Plan change already scheduled', scheduled: true }),
      };
    }
    if (isPendingCancelScheduled(subscriptionRow.pending_cancel_status)) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: 'Cancellation already scheduled', scheduled: true }),
      };
    }

    const subscriptionId = subscriptionRow.provider_subscription_id;
    const opClaim = await claimLegacyLemonOperation(supabase, userId, subscriptionId, 'change_plan');
    if (!opClaim.allowed) {
      return {
        statusCode: 409,
        headers: billingCorsHeaders,
        body: JSON.stringify({ error: opClaim.reason ?? 'Plan change is blocked for this subscription' }),
      };
    }

    try {
      const lemonSub = await fetchLemonSubscription(subscriptionId);
      if (!lemonSub) {
        return {
          statusCode: 502,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Failed to fetch subscription from Lemon Squeezy' }),
        };
      }

      const attrs = lemonSub.data.attributes;
      const guard = assertSubscriptionActionAllowed(
        {
          status: String(attrs.status ?? ''),
          cancelled: attrs.cancelled === true,
          ends_at: attrs.ends_at ?? null,
        },
        subscriptionRow.entitlement_state,
        'change_plan',
        Date.now(),
        { pendingCancelScheduled: false },
      );
      if (!guard.allowed) {
        return {
          statusCode: 403,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: guard.reason ?? 'Plan change not allowed' }),
        };
      }

      const effectiveAt = resolveEffectiveAt(
        attrs.renews_at ?? null,
        attrs.ends_at ?? null,
        subscriptionRow.current_period_ends_at,
      );
      if (!effectiveAt) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Cannot determine next renewal date' }),
        };
      }

      const fromVariantId = attrs.variant_id != null ? String(attrs.variant_id) : null;
      const billingCurrency = currencyForVariantId(fromVariantId) ?? 'JPY';
      const pendingProviderVariantId = noTrialVariantForPlanCode(nextPlanCode, billingCurrency);

      const { data: updatedRows, error: updateError } = await supabase
        .from('subscriptions')
        .update({
          pending_plan_code: nextPlanCode,
          pending_provider_variant_id: pendingProviderVariantId,
          pending_from_provider_variant_id: fromVariantId,
          pending_plan_effective_at: effectiveAt,
          pending_effective_at_snapshot: effectiveAt,
          pending_status: 'scheduled',
          pending_locked_at: null,
          pending_failed_reason: null,
          pending_attempts: 0,
        })
        .eq('user_id', userId)
        .eq('provider', 'lemon')
        .eq('provider_subscription_id', subscriptionId)
        .is('pending_status', null)
        .select('user_id');

      if (updateError) {
        return {
          statusCode: 500,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Failed to record scheduled plan change' }),
        };
      }
      if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
        return {
          statusCode: 409,
          headers: billingCorsHeaders,
          body: JSON.stringify({ error: 'Subscription state changed; please refresh and retry' }),
        };
      }

      await supabase.from('subscription_events').insert({
        user_id: userId,
        provider: 'lemon',
        event_type: 'pending_plan_scheduled',
        provider_event_id: subscriptionId,
        payload: {
          pending_plan_code: nextPlanCode,
          pending_provider_variant_id: pendingProviderVariantId,
          pending_from_provider_variant_id: fromVariantId,
          pending_plan_effective_at: effectiveAt,
        },
      });

      return {
        statusCode: 200,
        headers: billingCorsHeaders,
        body: JSON.stringify({ ok: true, scheduled: true, effective_at: effectiveAt }),
      };
    } finally {
      await releaseLegacyLemonOperation(supabase, userId, subscriptionId, 'change_plan');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return {
      statusCode: 500,
      headers: billingCorsHeaders,
      body: JSON.stringify({ error: 'Internal server error', details: message }),
    };
  }
};
