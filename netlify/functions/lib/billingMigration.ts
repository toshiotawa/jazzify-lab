/**
 * Helpers for Lemon Squeezy -> Stripe migration mapping, atomic row-locked
 * mirror writes, migration-trialing protection, and legacy operation blocking.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';

export type MigrationVerificationStatus =
  | 'pending'
  | 'verified'
  | 'mismatch'
  | 'action_required'
  | 'cutover_completed';

export type RenewalStatus = 'unknown' | 'active' | 'stopped';

export interface BillingMigrationMappingRow {
  id: string;
  user_id: string;
  legacy_store: 'lemon';
  legacy_subscription_id: string;
  legacy_customer_id: string | null;
  stripe_account_id: string | null;
  stripe_customer_id: string;
  stripe_subscription_id: string;
  livemode: boolean;
  migration_method: 'manual_ops' | 'lemon_migration_hub';
  legacy_paid_through_at: string | null;
  legacy_renewal_stopped_at: string | null;
  legacy_renewal_status: RenewalStatus;
  stripe_renewal_status: RenewalStatus;
  verification_status: MigrationVerificationStatus;
  verified_at: string | null;
  cutover_at: string | null;
  verified_product_ids: string[];
  active_op_provider: 'lemon' | 'stripe' | null;
  active_op_name: string | null;
  active_op_locked_at: string | null;
}

export interface NextInvoicePreviewSnapshot {
  currency: 'JPY' | 'USD';
  amountMinor: number;
  periodStart: string | null;
  periodEnd: string | null;
  fetchedAt: string;
}

export type AtomicMirrorResult =
  | { kind: 'applied'; mappingId: string | null; beforeProvider: string | null }
  | { kind: 'ignored'; reason: string; mappingId: string | null }
  | { kind: 'conflict'; reason: string };

const MAPPING_COLUMNS =
  'id, user_id, legacy_store, legacy_subscription_id, legacy_customer_id, stripe_account_id, stripe_customer_id, stripe_subscription_id, livemode, migration_method, legacy_paid_through_at, legacy_renewal_stopped_at, legacy_renewal_status, stripe_renewal_status, verification_status, verified_at, cutover_at, verified_product_ids, active_op_provider, active_op_name, active_op_locked_at';

const toMappingRow = (data: Record<string, unknown>): BillingMigrationMappingRow => ({
  id: String(data.id),
  user_id: String(data.user_id),
  legacy_store: 'lemon',
  legacy_subscription_id: String(data.legacy_subscription_id),
  legacy_customer_id: typeof data.legacy_customer_id === 'string' ? data.legacy_customer_id : null,
  stripe_account_id: typeof data.stripe_account_id === 'string' ? data.stripe_account_id : null,
  stripe_customer_id: String(data.stripe_customer_id),
  stripe_subscription_id: String(data.stripe_subscription_id),
  livemode: data.livemode === true,
  migration_method:
    data.migration_method === 'lemon_migration_hub' ? 'lemon_migration_hub' : 'manual_ops',
  legacy_paid_through_at:
    typeof data.legacy_paid_through_at === 'string' ? data.legacy_paid_through_at : null,
  legacy_renewal_stopped_at:
    typeof data.legacy_renewal_stopped_at === 'string' ? data.legacy_renewal_stopped_at : null,
  legacy_renewal_status:
    data.legacy_renewal_status === 'active' || data.legacy_renewal_status === 'stopped'
      ? data.legacy_renewal_status
      : 'unknown',
  stripe_renewal_status:
    data.stripe_renewal_status === 'active' || data.stripe_renewal_status === 'stopped'
      ? data.stripe_renewal_status
      : 'unknown',
  verification_status:
    data.verification_status === 'verified' ||
    data.verification_status === 'mismatch' ||
    data.verification_status === 'action_required' ||
    data.verification_status === 'cutover_completed'
      ? data.verification_status
      : 'pending',
  verified_at: typeof data.verified_at === 'string' ? data.verified_at : null,
  cutover_at: typeof data.cutover_at === 'string' ? data.cutover_at : null,
  verified_product_ids: Array.isArray(data.verified_product_ids)
    ? data.verified_product_ids.filter((v): v is string => typeof v === 'string')
    : [],
  active_op_provider:
    data.active_op_provider === 'lemon' || data.active_op_provider === 'stripe'
      ? data.active_op_provider
      : null,
  active_op_name: typeof data.active_op_name === 'string' ? data.active_op_name : null,
  active_op_locked_at:
    typeof data.active_op_locked_at === 'string' ? data.active_op_locked_at : null,
});

export async function fetchMigrationMappingByStripeSubId(
  supabase: SupabaseClient,
  stripeSubscriptionId: string,
): Promise<BillingMigrationMappingRow | null> {
  const { data, error } = await supabase
    .from('billing_migration_mappings')
    .select(MAPPING_COLUMNS)
    .eq('stripe_subscription_id', stripeSubscriptionId)
    .maybeSingle();
  if (error) throw new Error(`Stripe migration mapping lookup failed: ${error.message}`);
  if (!data) return null;
  return toMappingRow(data as Record<string, unknown>);
}

export async function fetchMigrationMappingByLegacySubId(
  supabase: SupabaseClient,
  legacySubscriptionId: string,
): Promise<BillingMigrationMappingRow | null> {
  const { data, error } = await supabase
    .from('billing_migration_mappings')
    .select(MAPPING_COLUMNS)
    .eq('legacy_store', 'lemon')
    .eq('legacy_subscription_id', legacySubscriptionId)
    .maybeSingle();
  if (error || !data) return null;
  return toMappingRow(data as Record<string, unknown>);
}

export async function fetchMigrationMappingForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<BillingMigrationMappingRow | null> {
  const { data, error } = await supabase
    .from('billing_migration_mappings')
    .select(MAPPING_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return toMappingRow(data as Record<string, unknown>);
}

/**
 * Any legacy Lemon contract registered in billing_migration_mappings must not be
 * resumed, changed, cancelled through legacy cron, or opened in the legacy portal.
 */
export function shouldBlockLegacyLemonAction(
  mapping: Pick<BillingMigrationMappingRow, 'verification_status'> | null,
): boolean {
  return mapping !== null;
}

/** Stripe retains trial timestamps after a paid Lemon bridge ends. */
export function isMigrationBridgeTrial(
  subscription: Pick<Stripe.Subscription, 'id' | 'status' | 'livemode' | 'trial_start' | 'trial_end'>,
  mapping: Pick<
    BillingMigrationMappingRow,
    'stripe_subscription_id' | 'livemode' | 'legacy_paid_through_at' | 'cutover_at'
  > | null,
): boolean {
  if (!mapping || mapping.stripe_subscription_id !== subscription.id ||
      mapping.livemode !== subscription.livemode) return false;
  const { trial_start: start, trial_end: end } = subscription;
  if (start == null && end == null) return subscription.status === 'trialing';

  // A subsequent trial on this same subscription can be a real free trial.
  const paidThrough = Math.floor(Date.parse(mapping.legacy_paid_through_at ?? '') / 1000);
  if (Number.isFinite(paidThrough)) {
    return start != null ? start < paidThrough : end != null && end <= paidThrough;
  }
  // Older mappings may lack a paid-through date. Exclude clearly later starts.
  const cutover = Math.floor(Date.parse(mapping.cutover_at ?? '') / 1000);
  return start == null || !Number.isFinite(cutover) || start <= cutover;
}

export interface MigrationStripeVerificationResult {
  ok: boolean;
  reasons: string[];
  verifiedProductIds: string[];
}

export function verifyStripeSubscriptionAgainstMapping(
  subscription: Pick<
    Stripe.Subscription,
    'id' | 'livemode' | 'customer' | 'metadata' | 'items' | 'trial_end' | 'cancel_at_period_end' | 'status'
  >,
  mapping: BillingMigrationMappingRow,
  expectedLivemode: boolean,
): MigrationStripeVerificationResult {
  const reasons: string[] = [];
  const customerId =
    typeof subscription.customer === 'string'
      ? subscription.customer
      : (subscription.customer?.id ?? null);

  if (subscription.id !== mapping.stripe_subscription_id) {
    reasons.push('subscription_id_mismatch');
  }
  if (subscription.livemode !== expectedLivemode || mapping.livemode !== expectedLivemode) {
    reasons.push('livemode_mismatch');
  }
  if (customerId !== mapping.stripe_customer_id) {
    reasons.push('customer_id_mismatch');
  }
  const metaUserId = subscription.metadata?.user_id ?? subscription.metadata?.supabase_user_id;
  if (metaUserId && metaUserId !== mapping.user_id) {
    reasons.push('metadata_user_id_mismatch');
  }
  if (subscription.items.data.length === 0) {
    reasons.push('no_subscription_items');
  }

  const productIds: string[] = [];
  for (const item of subscription.items.data) {
    const product = item.price?.product;
    const pid = typeof product === 'string' ? product : (product?.id ?? null);
    if (pid) productIds.push(pid);
    if ((item.quantity ?? 1) !== 1) {
      reasons.push('unexpected_item_quantity');
    }
  }

  if (
    mapping.verified_product_ids.length > 0 &&
    productIds.some((pid) => !mapping.verified_product_ids.includes(pid))
  ) {
    reasons.push('unverified_product_id');
  }

  if (
    subscription.status === 'trialing' &&
    mapping.legacy_paid_through_at &&
    typeof subscription.trial_end === 'number'
  ) {
    const paidThroughSec = Math.floor(Date.parse(mapping.legacy_paid_through_at) / 1000);
    if (Number.isFinite(paidThroughSec) && subscription.trial_end !== paidThroughSec) {
      reasons.push('trial_end_paid_through_mismatch');
    }
  }

  return { ok: reasons.length === 0, reasons, verifiedProductIds: productIds };
}

export function isLegacyPaidThroughStillActive(
  mapping: Pick<BillingMigrationMappingRow, 'legacy_paid_through_at'> | null,
  nowMs: number = Date.now(),
): boolean {
  if (!mapping?.legacy_paid_through_at) return false;
  const ms = Date.parse(mapping.legacy_paid_through_at);
  return Number.isFinite(ms) && ms > nowMs;
}

export function deriveStripeRenewalStatus(
  subscription: Pick<Stripe.Subscription, 'status' | 'cancel_at_period_end'>,
): RenewalStatus {
  if (
    subscription.status === 'canceled' ||
    subscription.status === 'incomplete_expired' ||
    subscription.cancel_at_period_end
  ) {
    return 'stopped';
  }
  if (
    subscription.status === 'active' ||
    subscription.status === 'trialing' ||
    subscription.status === 'past_due'
  ) {
    return 'active';
  }
  return 'unknown';
}

export async function claimLegacyLemonOperation(
  supabase: SupabaseClient,
  userId: string,
  legacySubscriptionId: string,
  operation: string,
): Promise<{ allowed: boolean; reason?: string; mappingId?: string | null }> {
  const { data, error } = await supabase.rpc('claim_legacy_lemon_operation', {
    p_user_id: userId,
    p_legacy_subscription_id: legacySubscriptionId,
    p_operation: operation,
  });
  if (error || !data || typeof data !== 'object') {
    return { allowed: false, reason: error?.message ?? 'claim_rpc_failed' };
  }
  const record = data as Record<string, unknown>;
  return {
    allowed: record.allowed === true,
    reason: typeof record.reason === 'string' ? record.reason : undefined,
    mappingId: typeof record.mapping_id === 'string' ? record.mapping_id : null,
  };
}

export async function releaseLegacyLemonOperation(
  supabase: SupabaseClient,
  userId: string,
  legacySubscriptionId: string,
  operation: string,
): Promise<void> {
  await supabase.rpc('release_legacy_lemon_operation', {
    p_user_id: userId,
    p_legacy_subscription_id: legacySubscriptionId,
    p_operation: operation,
  });
}

export async function insertMigrationAuditLog(
  supabase: SupabaseClient,
  entry: {
    mappingId?: string | null;
    userId?: string | null;
    action: string;
    source: string;
    providerEventId?: string | null;
    reason?: string | null;
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
    result: 'applied' | 'ignored' | 'conflict' | 'failed' | 'alert';
  },
): Promise<void> {
  const { error } = await supabase.from('billing_migration_audit_logs').insert({
    mapping_id: entry.mappingId ?? null,
    user_id: entry.userId ?? null,
    action: entry.action,
    source: entry.source,
    provider_event_id: entry.providerEventId ?? null,
    reason: entry.reason ?? null,
    before_state: entry.beforeState ?? null,
    after_state: entry.afterState ?? null,
    result: entry.result,
  });
  if (error) throw new Error('Failed to persist migration audit log');
}

export async function applySubscriptionMirrorAtomic(
  supabase: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<AtomicMirrorResult> {
  const { data, error } = await supabase.rpc('apply_billing_subscription_mirror', {
    p_payload: payload,
  });
  if (error) {
    throw new Error(`Atomic mirror RPC failed: ${error.message}`);
  }
  const record = (data ?? {}) as Record<string, unknown>;
  const kind = record.kind;
  if (kind === 'conflict') {
    return {
      kind: 'conflict',
      reason: typeof record.reason === 'string' ? record.reason : 'conflict',
    };
  }
  if (kind === 'ignored') {
    return {
      kind: 'ignored',
      reason: typeof record.reason === 'string' ? record.reason : 'ignored',
      mappingId: typeof record.mapping_id === 'string' ? record.mapping_id : null,
    };
  }
  return {
    kind: 'applied',
    mappingId: typeof record.mapping_id === 'string' ? record.mapping_id : null,
    beforeProvider: typeof record.before_provider === 'string' ? record.before_provider : null,
  };
}
