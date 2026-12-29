import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  buildBillingResponse,
  buildCoachingBillingStatus,
  isPendingCancelScheduled,
  type BillingInvoicePreview,
  type BillingMigrationState,
} from '../_shared/billingStatusLogic.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',

  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',

  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

async function hasLemonBillingHistory(
  supabase: ReturnType<typeof createClient>,

  userId: string,
): Promise<boolean> {
  const { data: invoiceRow } = await supabase

    .from('billing_invoices')

    .select('id')

    .eq('user_id', userId)

    .eq('provider', 'lemon')

    .limit(1)

    .maybeSingle();

  if (invoiceRow) {
    return true;
  }

  const { data: profile } = await supabase

    .from('profiles')

    .select('lemon_customer_id')

    .eq('id', userId)

    .maybeSingle();

  return profile?.lemon_customer_id != null && profile.lemon_customer_id !== '';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');

    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,

        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',

      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const token = authHeader.replace('Bearer ', '');

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid token' }), {
        status: 401,

        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: subscription, error: subError } = await supabase

      .from('subscriptions')

      .select('*')

      .eq('user_id', user.id)

      .maybeSingle();

    if (subError) {
      return new Response(JSON.stringify({ error: 'Failed to fetch subscription' }), {
        status: 500,

        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const lemonBillingHistory = await hasLemonBillingHistory(supabase, user.id);

    const { data: coachingRow } = await supabase

      .from('coaching_subscriptions')

      .select(
        'provider, provider_subscription_id, provider_price_id, provider_price_lookup_key, status, entitlement_state, current_period_ends_at, pending_cancel_effective_at, pending_cancel_status, billing_currency',
      )

      .eq('user_id', user.id)

      .in('entitlement_state', [
        'active',

        'payment_issue_with_access',

        'payment_issue_no_access',

        'cancelled_but_active_until_end',
      ])

      .order('created_at', { ascending: false })

      .limit(1)

      .maybeSingle();

    const isStripeBundledWithPremium =
      subscription != null &&
      subscription.provider === 'stripe' &&
      coachingRow != null &&
      coachingRow.provider === 'stripe' &&
      typeof subscription.provider_subscription_id === 'string' &&
      subscription.provider_subscription_id.length > 0 &&
      subscription.provider_subscription_id === coachingRow.provider_subscription_id;

    const isAppleBundledWithPremium =
      subscription != null &&
      subscription.provider === 'apple' &&
      coachingRow != null &&
      coachingRow.provider === 'apple';

    const isBundledWithPremium = isStripeBundledWithPremium || isAppleBundledWithPremium;

    const premiumPendingCancelForCoaching =
      subscription != null && isPendingCancelScheduled(subscription.pending_cancel_status ?? null);

    const coachingSubscription = buildCoachingBillingStatus(coachingRow ?? null, {
      isBundledWithPremium,
      premiumPendingCancelScheduled: premiumPendingCancelForCoaching,
    });

    const { data: profileRow } = await supabase

      .from('profiles')

      .select('billing_currency, preferred_locale, country')

      .eq('id', user.id)

      .maybeSingle();

    const billingCurrency: 'JPY' | 'USD' =
      profileRow?.billing_currency === 'USD'
        ? 'USD'
        : profileRow?.billing_currency === 'JPY'
          ? 'JPY'
          : profileRow?.preferred_locale === 'en'
            ? 'USD'
            : 'JPY';

    if (!subscription) {
      const { data: profile } = await supabase

        .from('profiles')

        .select('rank, lemon_subscription_status, lemon_trial_used, lemon_trial_used_at')

        .eq('id', user.id)

        .single();

      const st = profile?.lemon_subscription_status;

      if (st === 'past_due') {
        return new Response(
          JSON.stringify(
            buildBillingResponse(
              'lemon',

              'past_due',

              'payment_issue_with_access',

              'unknown',

              profile?.lemon_trial_used ?? false,

              profile?.lemon_trial_used_at ?? null,

              null,

              null,

              null,

              null,

              false,

              lemonBillingHistory,

              billingCurrency,

              coachingSubscription,

            ),
          ),
          {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }

      const isLemonActive = st === 'active' || st === 'on_trial';

      return new Response(
        JSON.stringify(
          buildBillingResponse(
            isLemonActive ? 'lemon' : 'none',

            isLemonActive ? (st === 'on_trial' ? 'trial' : 'active') : 'expired',

            isLemonActive ? 'active' : 'expired',

            'unknown',

            profile?.lemon_trial_used ?? false,

            profile?.lemon_trial_used_at ?? null,

            null,

            null,

            null,

            null,

            false,

            lemonBillingHistory,

            billingCurrency,

            coachingSubscription,
          ),
        ),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    }

    const pendingCancelScheduled = isPendingCancelScheduled(
      subscription.pending_cancel_status ?? null,
    );

    const subscriptionBillingCurrency: 'JPY' | 'USD' =
      subscription.billing_currency === 'USD'
        ? 'USD'
        : subscription.billing_currency === 'JPY'
          ? 'JPY'
          : billingCurrency;

    let migrationState: BillingMigrationState = null;
    try {
      const { data: mappingRow } = await supabase
        .from('billing_migration_mappings')
        .select('verification_status, legacy_renewal_status, stripe_renewal_status')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (mappingRow) {
        const legacyRenewal =
          mappingRow.legacy_renewal_status === 'active' ||
          mappingRow.legacy_renewal_status === 'stopped'
            ? mappingRow.legacy_renewal_status
            : 'unknown';
        const stripeRenewal =
          mappingRow.stripe_renewal_status === 'active' ||
          mappingRow.stripe_renewal_status === 'stopped'
            ? mappingRow.stripe_renewal_status
            : 'unknown';
        migrationState = {
          is_mapped: true,
          verification_status:
            typeof mappingRow.verification_status === 'string'
              ? mappingRow.verification_status
              : 'pending',
          legacy_renewal_status: legacyRenewal,
          stripe_renewal_status: stripeRenewal,
          double_renewal_risk: legacyRenewal === 'active' && stripeRenewal === 'active',
        };
      }
    } catch {
      // Keep working when migration table is not yet deployed.
      migrationState = null;
    }

    let invoicePreviewOption: { invoicePreview?: BillingInvoicePreview | null } = {};
    if (subscription.provider === 'stripe') {
      const previewCurrency =
        subscription.next_invoice_currency === 'USD' ||
        subscription.next_invoice_currency === 'JPY'
          ? subscription.next_invoice_currency
          : null;
      if (
        previewCurrency &&
        typeof subscription.next_invoice_amount_minor === 'number' &&
        typeof subscription.next_invoice_fetched_at === 'string'
      ) {
        invoicePreviewOption = {
          invoicePreview: {
            currency: previewCurrency,
            amountMinor: subscription.next_invoice_amount_minor,
            periodStart:
              typeof subscription.next_invoice_period_start === 'string'
                ? subscription.next_invoice_period_start
                : null,
            periodEnd:
              typeof subscription.next_invoice_period_end === 'string'
                ? subscription.next_invoice_period_end
                : null,
            fetchedAt: subscription.next_invoice_fetched_at,
          },
        };
      } else {
        // Explicit null hides amount rather than guessing list price for Stripe rows.
        invoicePreviewOption = { invoicePreview: null };
      }
    }

    return new Response(
      JSON.stringify(
        buildBillingResponse(
          subscription.provider,

          subscription.status,

          subscription.entitlement_state,

          subscription.plan_code,

          subscription.trial_used,

          subscription.trial_used_at ?? null,

          subscription.current_period_ends_at,

          subscription.pending_plan_code ?? null,

          subscription.pending_plan_effective_at ?? null,

          pendingCancelScheduled ? (subscription.pending_cancel_effective_at ?? null) : null,

          pendingCancelScheduled,

          lemonBillingHistory,

          subscriptionBillingCurrency,

          coachingSubscription,

          false,

          {
            isMappedForMigration: migrationState?.is_mapped === true,
            migrationState,
            ...invoicePreviewOption,
          },
        ),
      ),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  } catch (_err) {
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,

      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
