#!/usr/bin/env node
/**
 * Read-only reconciliation command for Lemon Squeezy -> Stripe migrations.
 * NEVER creates subscriptions, charges customers, modifies trial_end, or writes customer IDs to Git.
 *
 * Required env vars:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   STRIPE_SECRET_KEY (or STRIPE_LIVE_SECRET_KEY / STRIPE_TEST_SECRET_KEY)
 *   LEMONSQUEEZY_API_KEY
 *
 * Usage:
 *   node scripts/reconcile-stripe-lemon-migrations.mjs
 */

import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stripeKey =
  process.env.STRIPE_SECRET_KEY ||
  process.env.STRIPE_LIVE_SECRET_KEY ||
  process.env.STRIPE_TEST_SECRET_KEY;
const lemonKey = process.env.LEMONSQUEEZY_API_KEY;
const expectedLivemode = process.env.STRIPE_MODE
  ? process.env.STRIPE_MODE === 'live'
  : Boolean(stripeKey && stripeKey.startsWith('sk_live_'));

if (!supabaseUrl || !serviceKey || !stripeKey || !lemonKey) {
  console.error(
    'Missing required env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STRIPE_SECRET_KEY, LEMONSQUEEZY_API_KEY',
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);
const stripe = new Stripe(stripeKey);

const fetchLemonSub = async (subId) => {
  const res = await fetch(`https://api.lemonsqueezy.com/v1/subscriptions/${subId}`, {
    headers: {
      Authorization: `Bearer ${lemonKey}`,
      Accept: 'application/vnd.api+json',
    },
  });
  if (!res.ok) {
    return { error: `lemon_http_${res.status}` };
  }
  const body = await res.json();
  const attrs = body?.data?.attributes ?? {};
  return {
    status: attrs.status ?? null,
    cancelled: attrs.cancelled === true,
    renewsAt: attrs.renews_at ?? null,
    endsAt: attrs.ends_at ?? null,
    variantId: attrs.variant_id != null ? String(attrs.variant_id) : null,
    updatedAt: attrs.updated_at ?? null,
  };
};

const run = async () => {
  const { data: mappings, error } = await supabase
    .from('billing_migration_mappings')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to read billing_migration_mappings:', error.message);
    process.exit(1);
  }

  const report = [];
  for (const map of mappings ?? []) {
    const diffs = [];
    const { data: dbSub } = await supabase
      .from('subscriptions')
      .select('provider, provider_subscription_id, plan_code, status, entitlement_state, current_period_ends_at, billing_currency, billing_interval')
      .eq('user_id', map.user_id)
      .maybeSingle();

    const lemon = await fetchLemonSub(map.legacy_subscription_id);
    if (lemon.error) {
      diffs.push(lemon.error);
    }

    let stripeInfo = null;
    try {
      const sub = await stripe.subscriptions.retrieve(map.stripe_subscription_id, {
        expand: ['items.data.price.product', 'discounts'],
      });
      const item = sub.items.data[0] ?? null;
      const price = item?.price ?? null;
      const product = price?.product;
      const productId = typeof product === 'string' ? product : (product?.id ?? null);
      const customerId = typeof sub.customer === 'string' ? sub.customer : (sub.customer?.id ?? null);

      stripeInfo = {
        status: sub.status,
        livemode: sub.livemode,
        customerMatch: customerId === map.stripe_customer_id,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
        currentPeriodEnd: new Date(sub.current_period_end * 1000).toISOString(),
        currency: price?.currency?.toUpperCase() ?? null,
        unitAmount: price?.unit_amount ?? null,
        interval: price?.recurring?.interval ?? null,
        lookupKey: price?.lookup_key ?? null,
        productId,
        quantity: item?.quantity ?? null,
        discountCount: Array.isArray(sub.discounts) ? sub.discounts.length : 0,
      };

      if (sub.livemode !== expectedLivemode || map.livemode !== expectedLivemode) {
        diffs.push('livemode_mismatch');
      }
      if (!stripeInfo.customerMatch) {
        diffs.push('stripe_customer_id_mismatch');
      }
      const metaUserId = sub.metadata?.user_id ?? sub.metadata?.supabase_user_id;
      if (metaUserId && metaUserId !== map.user_id) {
        diffs.push('stripe_metadata_user_id_mismatch');
      }
      if (sub.items.data.length !== 1 || (item?.quantity ?? 1) !== 1) {
        diffs.push('unexpected_items_or_quantity');
      }
      if (
        sub.status === 'trialing' &&
        map.legacy_paid_through_at &&
        sub.trial_end !== Math.floor(Date.parse(map.legacy_paid_through_at) / 1000)
      ) {
        diffs.push('trial_end_paid_through_mismatch');
      }

      const duplicateSubs = await stripe.subscriptions.list({
        customer: map.stripe_customer_id,
        status: 'all',
        limit: 10,
      });
      const activeDupes = duplicateSubs.data.filter(
        (s) => s.id !== map.stripe_subscription_id && ['active', 'trialing', 'past_due'].includes(s.status),
      );
      if (activeDupes.length > 0) {
        diffs.push(`duplicate_active_stripe_subs:${activeDupes.length}`);
      }
    } catch (err) {
      diffs.push(`stripe_retrieve_failed:${err instanceof Error ? err.message : 'unknown'}`);
    }

    const lemonActiveRenewal =
      !lemon.error && !lemon.cancelled && (lemon.status === 'active' || lemon.status === 'on_trial');
    const stripeActiveRenewal =
      stripeInfo !== null &&
      !stripeInfo.cancelAtPeriodEnd &&
      ['active', 'trialing', 'past_due'].includes(stripeInfo.status);

    if (lemonActiveRenewal && stripeActiveRenewal) {
      diffs.push('DOUBLE_RENEWAL_RISK');
    }

    report.push({
      mappingId: map.id,
      verificationStatus: map.verification_status,
      migrationMethod: map.migration_method,
      dbProvider: dbSub?.provider ?? null,
      dbEntitlement: dbSub?.entitlement_state ?? null,
      lemonRenewalActive: lemonActiveRenewal,
      lemonStatus: lemon.error ? null : lemon.status,
      stripeRenewalActive: stripeActiveRenewal,
      stripe: stripeInfo,
      diffs,
    });
  }

  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), count: report.length, report }, null, 2));
};

run().catch((err) => {
  console.error('Reconciliation failed:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});
