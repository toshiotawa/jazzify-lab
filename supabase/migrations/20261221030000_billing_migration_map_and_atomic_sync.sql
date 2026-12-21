-- Billing migration mapping, audit logs, invoice preview snapshots, and atomic user-row-locked sync RPCs.
-- All tables and RPCs are service_role-only (zero anon/authenticated access).
-- Existing behavior is unchanged when billing_migration_mappings is empty.

-- 1. Next invoice preview snapshot columns on public.subscriptions (all nullable; 0 = genuine 0, NULL = unknown).
alter table public.subscriptions
  add column if not exists next_invoice_currency text,
  add column if not exists next_invoice_amount_minor bigint,
  add column if not exists next_invoice_period_start timestamptz,
  add column if not exists next_invoice_period_end timestamptz,
  add column if not exists next_invoice_fetched_at timestamptz;

alter table public.subscriptions
  drop constraint if exists subscriptions_next_invoice_currency_check;

alter table public.subscriptions
  add constraint subscriptions_next_invoice_currency_check
  check (next_invoice_currency is null or next_invoice_currency in ('JPY', 'USD'));

-- 2. Private (service_role-only) mapping table linking legacy Lemon contracts to Stripe contracts.
create table if not exists public.billing_migration_mappings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  legacy_store text not null check (legacy_store in ('lemon')),
  legacy_subscription_id text not null check (char_length(trim(legacy_subscription_id)) > 0),
  legacy_customer_id text,
  stripe_account_id text,
  stripe_customer_id text not null check (char_length(trim(stripe_customer_id)) > 0),
  stripe_subscription_id text not null check (char_length(trim(stripe_subscription_id)) > 0),
  livemode boolean not null,
  migration_method text not null check (migration_method in ('manual_ops', 'lemon_migration_hub')),
  legacy_paid_through_at timestamptz,
  legacy_renewal_stopped_at timestamptz,
  legacy_renewal_status text not null default 'unknown'
    check (legacy_renewal_status in ('unknown', 'active', 'stopped')),
  stripe_renewal_status text not null default 'unknown'
    check (stripe_renewal_status in ('unknown', 'active', 'stopped')),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'mismatch', 'action_required', 'cutover_completed')),
  verified_at timestamptz,
  cutover_at timestamptz,
  verified_product_ids text[] not null default '{}'::text[],
  active_op_provider text check (active_op_provider is null or active_op_provider in ('lemon', 'stripe')),
  active_op_name text,
  active_op_locked_at timestamptz,
  last_reconciled_at timestamptz,
  last_reconcile_summary jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_migration_mappings_legacy_unique unique (legacy_store, legacy_subscription_id),
  constraint billing_migration_mappings_stripe_unique unique (stripe_subscription_id)
);

create index if not exists billing_migration_mappings_user_idx
  on public.billing_migration_mappings (user_id);

create index if not exists billing_migration_mappings_status_idx
  on public.billing_migration_mappings (verification_status, livemode);

alter table public.billing_migration_mappings enable row level security;

revoke all on table public.billing_migration_mappings from public, anon, authenticated;
grant select, insert, update, delete on table public.billing_migration_mappings to service_role;

drop trigger if exists billing_migration_mappings_updated_at on public.billing_migration_mappings;
create trigger billing_migration_mappings_updated_at
  before update on public.billing_migration_mappings
  for each row execute function public.update_billing_tables_updated_at();

-- 3. Audit trail for migration transitions, ignored/conflict events, admin resyncs, and dual-renewal alerts.
create table if not exists public.billing_migration_audit_logs (
  id bigint generated always as identity primary key,
  mapping_id uuid references public.billing_migration_mappings(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  source text not null,
  provider_event_id text,
  reason text,
  before_state jsonb,
  after_state jsonb,
  result text not null check (result in ('applied', 'ignored', 'conflict', 'failed', 'alert')),
  created_at timestamptz not null default now()
);

create index if not exists billing_migration_audit_logs_user_created_idx
  on public.billing_migration_audit_logs (user_id, created_at desc);

create index if not exists billing_migration_audit_logs_mapping_created_idx
  on public.billing_migration_audit_logs (mapping_id, created_at desc);

alter table public.billing_migration_audit_logs enable row level security;

revoke all on table public.billing_migration_audit_logs from public, anon, authenticated;
grant select, insert on table public.billing_migration_audit_logs to service_role;

-- 4. Atomic claim / release for legacy Lemon API operations (blocks migrated/cutover rows and prevents races).
create or replace function public.claim_legacy_lemon_operation(
  p_user_id uuid,
  p_legacy_subscription_id text,
  p_operation text,
  p_lock_timeout_seconds integer default 900
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sub public.subscriptions%rowtype;
  v_map public.billing_migration_mappings%rowtype;
  v_now timestamptz := now();
  v_has_map boolean := false;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'user_not_found');
  end if;

  select * into v_sub
  from public.subscriptions
  where user_id = p_user_id
  for update;

  if not found or v_sub.provider <> 'lemon' or v_sub.provider_subscription_id is distinct from p_legacy_subscription_id then
    return jsonb_build_object('allowed', false, 'reason', 'subscription_mismatch');
  end if;

  select * into v_map
  from public.billing_migration_mappings
  where user_id = p_user_id
    and legacy_store = 'lemon'
    and legacy_subscription_id = p_legacy_subscription_id
  for update;
  v_has_map := found;

  if v_has_map then
    if v_map.verification_status in ('pending', 'verified', 'action_required', 'cutover_completed', 'mismatch') then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'legacy_contract_mapped_for_migration',
        'mapping_id', v_map.id,
        'verification_status', v_map.verification_status
      );
    end if;
    if v_map.active_op_provider is not null
       and v_map.active_op_locked_at is not null
       and v_map.active_op_locked_at > v_now - make_interval(secs => greatest(p_lock_timeout_seconds, 60)) then
      return jsonb_build_object('allowed', false, 'reason', 'operation_in_progress');
    end if;
    update public.billing_migration_mappings
    set active_op_provider = 'lemon',
        active_op_name = p_operation,
        active_op_locked_at = v_now,
        updated_at = v_now
    where id = v_map.id;
  end if;

  return jsonb_build_object('allowed', true, 'mapping_id', case when v_has_map then v_map.id else null end);
end;
$$;

revoke all on function public.claim_legacy_lemon_operation(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.claim_legacy_lemon_operation(uuid, text, text, integer) to service_role;

create or replace function public.release_legacy_lemon_operation(
  p_user_id uuid,
  p_legacy_subscription_id text,
  p_operation text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from public.profiles where id = p_user_id for update;
  update public.billing_migration_mappings
  set active_op_provider = null,
      active_op_name = null,
      active_op_locked_at = null,
      updated_at = now()
  where user_id = p_user_id
    and legacy_store = 'lemon'
    and legacy_subscription_id = p_legacy_subscription_id
    and active_op_provider = 'lemon'
    and (p_operation is null or active_op_name = p_operation);
end;
$$;

revoke all on function public.release_legacy_lemon_operation(uuid, text, text) from public, anon, authenticated;
grant execute on function public.release_legacy_lemon_operation(uuid, text, text) to service_role;

-- 5. Atomic user-row-locked subscription mirror RPC shared by Lemon & Stripe webhooks/ops/admin resync.
-- Expected p_payload shape:
-- {
--   "user_id": uuid,
--   "provider": "stripe" | "lemon",
--   "provider_subscription_id": text,
--   "source": text,
--   "provider_event_id": text | null,
--   "expected_provider": text | null,
--   "expected_provider_subscription_id": text | null,
--   "expected_provider_updated_at": timestamptz | null,
--   "incoming_provider_updated_at": timestamptz | null,
--   "allow_cutover_from_lemon": boolean,
--   "subscription_upsert": jsonb,          -- columns for public.subscriptions
--   "profile_update": jsonb | null,        -- columns for public.profiles
--   "coaching_upsert": jsonb | null,       -- columns for public.coaching_subscriptions
--   "expire_bundled_coaching_sub_id": text | null,
--   "mapping_patch": jsonb | null,         -- optional updates to billing_migration_mappings
--   "audit": jsonb | null                  -- optional { action, reason, result, after_state }
-- }
create or replace function public.apply_billing_subscription_mirror(
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (p_payload->>'user_id')::uuid;
  v_provider text := p_payload->>'provider';
  v_sub_id text := p_payload->>'provider_subscription_id';
  v_source text := coalesce(p_payload->>'source', 'unknown');
  v_provider_event_id text := p_payload->>'provider_event_id';
  v_expected_provider text := p_payload->>'expected_provider';
  v_expected_sub_id text := p_payload->>'expected_provider_subscription_id';
  v_expected_updated_at timestamptz := nullif(p_payload->>'expected_provider_updated_at', '')::timestamptz;
  v_incoming_updated_at timestamptz := nullif(p_payload->>'incoming_provider_updated_at', '')::timestamptz;
  v_allow_cutover boolean := coalesce((p_payload->>'allow_cutover_from_lemon')::boolean, false);
  v_sub jsonb := p_payload->'subscription_upsert';
  v_profile jsonb := p_payload->'profile_update';
  v_coaching jsonb := p_payload->'coaching_upsert';
  v_expire_coaching_sub_id text := nullif(p_payload->>'expire_bundled_coaching_sub_id', '');
  v_map_patch jsonb := p_payload->'mapping_patch';
  v_audit jsonb := p_payload->'audit';
  v_existing public.subscriptions%rowtype;
  v_has_existing boolean := false;
  v_map public.billing_migration_mappings%rowtype;
  v_has_map boolean := false;
  v_now timestamptz := now();
  v_before jsonb := null;
  v_after jsonb := null;
  v_is_blocking boolean := false;
begin
  if v_user_id is null or v_provider not in ('stripe', 'lemon') then
    return jsonb_build_object('kind', 'ignored', 'reason', 'invalid_payload');
  end if;

  -- Shared row lock for BOTH Lemon and Stripe writes.
  perform 1 from public.profiles where id = v_user_id for update;
  if not found then
    return jsonb_build_object('kind', 'ignored', 'reason', 'user_not_found');
  end if;

  select * into v_existing
  from public.subscriptions
  where user_id = v_user_id
  for update;
  v_has_existing := found;

  if v_has_existing then
    v_before := jsonb_build_object(
      'provider', v_existing.provider,
      'provider_subscription_id', v_existing.provider_subscription_id,
      'plan_code', v_existing.plan_code,
      'status', v_existing.status,
      'entitlement_state', v_existing.entitlement_state,
      'current_period_ends_at', v_existing.current_period_ends_at,
      'provider_updated_at', v_existing.provider_updated_at
    );
    v_is_blocking := v_existing.entitlement_state in ('active', 'payment_issue_with_access', 'cancelled_but_active_until_end')
      or v_existing.status = 'billing_retry'
      or (v_existing.provider = 'apple' and v_existing.entitlement_state = 'payment_issue_no_access');
  end if;

  -- Check migration mapping for this user.
  select * into v_map
  from public.billing_migration_mappings
  where user_id = v_user_id
    and (
      (v_provider = 'lemon' and legacy_store = 'lemon' and legacy_subscription_id = v_sub_id)
      or (v_provider = 'stripe' and stripe_subscription_id = v_sub_id)
      or (v_has_existing and legacy_store = 'lemon' and legacy_subscription_id = v_existing.provider_subscription_id)
      or (v_has_existing and stripe_subscription_id = v_existing.provider_subscription_id)
    )
  order by created_at desc
  limit 1
  for update;
  v_has_map := found;

  -- Block concurrent conflict when caller specified expected state.
  if v_expected_provider is not null and (not v_has_existing or v_existing.provider is distinct from v_expected_provider) then
    return jsonb_build_object('kind', 'conflict', 'reason', 'provider_changed');
  end if;
  if v_expected_sub_id is not null and (not v_has_existing or v_existing.provider_subscription_id is distinct from v_expected_sub_id) then
    return jsonb_build_object('kind', 'conflict', 'reason', 'subscription_id_changed');
  end if;
  if v_expected_updated_at is not null and v_has_existing and v_existing.provider_updated_at is distinct from v_expected_updated_at then
    return jsonb_build_object('kind', 'conflict', 'reason', 'provider_updated_at_changed');
  end if;

  -- Never overwrite a different active provider (especially Apple or another Stripe sub).
  if v_provider = 'lemon' then
    -- Any mapping that already cut over or points to a Stripe sub: never let Lemon write entitlement or reactivate.
    if v_has_map and (
      v_map.verification_status = 'cutover_completed'
      or (v_has_existing and v_existing.provider = 'stripe' and v_existing.provider_subscription_id = v_map.stripe_subscription_id)
    ) then
      insert into public.billing_migration_audit_logs (mapping_id, user_id, action, source, provider_event_id, reason, before_state, result)
      values (v_map.id, v_user_id, 'lemon_event_blocked_after_cutover', v_source, v_provider_event_id, 'legacy_contract_already_handed_over', v_before, 'ignored');
      return jsonb_build_object('kind', 'ignored', 'reason', 'legacy_contract_already_handed_over', 'mapping_id', v_map.id);
    end if;

    -- Do not overwrite non-lemon provider even if expired once another provider holds the row.
    if v_has_existing and v_existing.provider not in ('lemon', 'none') then
      insert into public.billing_migration_audit_logs (mapping_id, user_id, action, source, provider_event_id, reason, before_state, result)
      values (case when v_has_map then v_map.id else null end, v_user_id, 'lemon_cross_provider_blocked', v_source, v_provider_event_id, 'different_provider_owns_subscription', v_before, 'ignored');
      return jsonb_build_object('kind', 'ignored', 'reason', 'active_different_provider_exists');
    end if;

    if v_has_existing and v_incoming_updated_at is not null and v_existing.provider_updated_at is not null
       and v_incoming_updated_at < v_existing.provider_updated_at then
      return jsonb_build_object('kind', 'ignored', 'reason', 'stale_provider_update');
    end if;

    -- Block cutover overwrite if a Lemon API operation is actively running on this mapping.
    if v_has_map and v_map.active_op_provider = 'lemon'
       and v_map.active_op_locked_at is not null
       and v_map.active_op_locked_at > v_now - interval '15 minutes'
       and v_source <> 'lemon_op' then
      return jsonb_build_object('kind', 'conflict', 'reason', 'lemon_operation_in_progress');
    end if;
  elsif v_provider = 'stripe' then
    if v_has_existing and v_existing.provider = 'stripe'
       and v_existing.provider_subscription_id is not null
       and v_existing.provider_subscription_id is distinct from v_sub_id
       and v_is_blocking then
      return jsonb_build_object('kind', 'ignored', 'reason', 'active_different_provider_exists');
    end if;

    if v_has_existing and v_existing.provider not in ('stripe', 'none') then
      if v_existing.provider = 'apple' and v_is_blocking then
        return jsonb_build_object('kind', 'ignored', 'reason', 'active_different_provider_exists');
      end if;
      if v_existing.provider = 'lemon' and v_is_blocking then
        if not (
          v_allow_cutover
          and v_has_map
          and v_map.legacy_store = 'lemon'
          and v_map.legacy_subscription_id = v_existing.provider_subscription_id
          and v_map.stripe_subscription_id = v_sub_id
          and v_map.verification_status in ('verified', 'cutover_completed')
        ) then
          return jsonb_build_object('kind', 'ignored', 'reason', 'active_different_provider_exists');
        end if;
        if v_map.active_op_provider = 'lemon'
           and v_map.active_op_locked_at is not null
           and v_map.active_op_locked_at > v_now - interval '15 minutes' then
          return jsonb_build_object('kind', 'conflict', 'reason', 'lemon_operation_in_progress');
        end if;
      end if;
    end if;
  end if;

  -- Upsert public.subscriptions if subscription_upsert is provided.
  if v_sub is not null and jsonb_typeof(v_sub) = 'object' then
    insert into public.subscriptions (
      user_id,
      provider,
      provider_customer_id,
      provider_subscription_id,
      provider_product_id,
      provider_price_id,
      provider_price_lookup_key,
      provider_variant_id,
      plan_code,
      status,
      entitlement_state,
      trial_used,
      trial_used_at,
      current_period_starts_at,
      current_period_ends_at,
      pending_plan_code,
      pending_plan_effective_at,
      pending_provider_variant_id,
      pending_from_provider_variant_id,
      pending_effective_at_snapshot,
      pending_status,
      pending_locked_at,
      pending_failed_reason,
      pending_attempts,
      pending_cancel_effective_at,
      pending_cancel_effective_at_snapshot,
      pending_cancel_status,
      pending_cancel_locked_at,
      pending_cancel_failed_reason,
      pending_cancel_attempts,
      last_pending_cancel_applied_at,
      billing_currency,
      billing_interval,
      provider_status,
      provider_updated_at,
      next_invoice_currency,
      next_invoice_amount_minor,
      next_invoice_period_start,
      next_invoice_period_end,
      next_invoice_fetched_at,
      updated_at
    )
    values (
      v_user_id,
      v_sub->>'provider',
      v_sub->>'provider_customer_id',
      v_sub->>'provider_subscription_id',
      v_sub->>'provider_product_id',
      v_sub->>'provider_price_id',
      v_sub->>'provider_price_lookup_key',
      v_sub->>'provider_variant_id',
      coalesce(v_sub->>'plan_code', 'unknown'),
      coalesce(v_sub->>'status', 'expired'),
      coalesce(v_sub->>'entitlement_state', 'expired'),
      coalesce((v_sub->>'trial_used')::boolean, false),
      nullif(v_sub->>'trial_used_at', '')::timestamptz,
      nullif(v_sub->>'current_period_starts_at', '')::timestamptz,
      nullif(v_sub->>'current_period_ends_at', '')::timestamptz,
      v_sub->>'pending_plan_code',
      nullif(v_sub->>'pending_plan_effective_at', '')::timestamptz,
      v_sub->>'pending_provider_variant_id',
      v_sub->>'pending_from_provider_variant_id',
      nullif(v_sub->>'pending_effective_at_snapshot', '')::timestamptz,
      v_sub->>'pending_status',
      nullif(v_sub->>'pending_locked_at', '')::timestamptz,
      v_sub->>'pending_failed_reason',
      coalesce((v_sub->>'pending_attempts')::integer, 0),
      nullif(v_sub->>'pending_cancel_effective_at', '')::timestamptz,
      nullif(v_sub->>'pending_cancel_effective_at_snapshot', '')::timestamptz,
      v_sub->>'pending_cancel_status',
      nullif(v_sub->>'pending_cancel_locked_at', '')::timestamptz,
      v_sub->>'pending_cancel_failed_reason',
      coalesce((v_sub->>'pending_cancel_attempts')::integer, 0),
      nullif(v_sub->>'last_pending_cancel_applied_at', '')::timestamptz,
      v_sub->>'billing_currency',
      v_sub->>'billing_interval',
      v_sub->>'provider_status',
      nullif(v_sub->>'provider_updated_at', '')::timestamptz,
      v_sub->>'next_invoice_currency',
      case when v_sub ? 'next_invoice_amount_minor' and jsonb_typeof(v_sub->'next_invoice_amount_minor') = 'number'
           then (v_sub->>'next_invoice_amount_minor')::bigint
           else null end,
      nullif(v_sub->>'next_invoice_period_start', '')::timestamptz,
      nullif(v_sub->>'next_invoice_period_end', '')::timestamptz,
      nullif(v_sub->>'next_invoice_fetched_at', '')::timestamptz,
      v_now
    )
    on conflict (user_id) do update set
      provider = excluded.provider,
      provider_customer_id = coalesce(excluded.provider_customer_id, public.subscriptions.provider_customer_id),
      provider_subscription_id = excluded.provider_subscription_id,
      provider_product_id = case when v_sub ? 'provider_product_id' then excluded.provider_product_id else public.subscriptions.provider_product_id end,
      provider_price_id = case when v_sub ? 'provider_price_id' then excluded.provider_price_id else public.subscriptions.provider_price_id end,
      provider_price_lookup_key = case when v_sub ? 'provider_price_lookup_key' then excluded.provider_price_lookup_key else public.subscriptions.provider_price_lookup_key end,
      provider_variant_id = case when v_sub ? 'provider_variant_id' then excluded.provider_variant_id else public.subscriptions.provider_variant_id end,
      plan_code = excluded.plan_code,
      status = excluded.status,
      entitlement_state = excluded.entitlement_state,
      trial_used = public.subscriptions.trial_used or excluded.trial_used,
      trial_used_at = coalesce(public.subscriptions.trial_used_at, excluded.trial_used_at),
      current_period_starts_at = case when v_sub ? 'current_period_starts_at' then excluded.current_period_starts_at else public.subscriptions.current_period_starts_at end,
      current_period_ends_at = excluded.current_period_ends_at,
      pending_plan_code = case when v_sub ? 'pending_plan_code' then excluded.pending_plan_code else public.subscriptions.pending_plan_code end,
      pending_plan_effective_at = case when v_sub ? 'pending_plan_effective_at' then excluded.pending_plan_effective_at else public.subscriptions.pending_plan_effective_at end,
      pending_provider_variant_id = case when v_sub ? 'pending_provider_variant_id' then excluded.pending_provider_variant_id else public.subscriptions.pending_provider_variant_id end,
      pending_from_provider_variant_id = case when v_sub ? 'pending_from_provider_variant_id' then excluded.pending_from_provider_variant_id else public.subscriptions.pending_from_provider_variant_id end,
      pending_effective_at_snapshot = case when v_sub ? 'pending_effective_at_snapshot' then excluded.pending_effective_at_snapshot else public.subscriptions.pending_effective_at_snapshot end,
      pending_status = case when v_sub ? 'pending_status' then excluded.pending_status else public.subscriptions.pending_status end,
      pending_locked_at = case when v_sub ? 'pending_locked_at' then excluded.pending_locked_at else public.subscriptions.pending_locked_at end,
      pending_failed_reason = case when v_sub ? 'pending_failed_reason' then excluded.pending_failed_reason else public.subscriptions.pending_failed_reason end,
      pending_attempts = case when v_sub ? 'pending_attempts' then excluded.pending_attempts else public.subscriptions.pending_attempts end,
      pending_cancel_effective_at = case when v_sub ? 'pending_cancel_effective_at' then excluded.pending_cancel_effective_at else public.subscriptions.pending_cancel_effective_at end,
      pending_cancel_effective_at_snapshot = case when v_sub ? 'pending_cancel_effective_at_snapshot' then excluded.pending_cancel_effective_at_snapshot else public.subscriptions.pending_cancel_effective_at_snapshot end,
      pending_cancel_status = case when v_sub ? 'pending_cancel_status' then excluded.pending_cancel_status else public.subscriptions.pending_cancel_status end,
      pending_cancel_locked_at = case when v_sub ? 'pending_cancel_locked_at' then excluded.pending_cancel_locked_at else public.subscriptions.pending_cancel_locked_at end,
      pending_cancel_failed_reason = case when v_sub ? 'pending_cancel_failed_reason' then excluded.pending_cancel_failed_reason else public.subscriptions.pending_cancel_failed_reason end,
      pending_cancel_attempts = case when v_sub ? 'pending_cancel_attempts' then excluded.pending_cancel_attempts else public.subscriptions.pending_cancel_attempts end,
      last_pending_cancel_applied_at = case when v_sub ? 'last_pending_cancel_applied_at' then excluded.last_pending_cancel_applied_at else public.subscriptions.last_pending_cancel_applied_at end,
      billing_currency = case when v_sub ? 'billing_currency' then excluded.billing_currency else public.subscriptions.billing_currency end,
      billing_interval = case when v_sub ? 'billing_interval' then excluded.billing_interval else public.subscriptions.billing_interval end,
      provider_status = case when v_sub ? 'provider_status' then excluded.provider_status else public.subscriptions.provider_status end,
      provider_updated_at = excluded.provider_updated_at,
      next_invoice_currency = case when v_sub ? 'next_invoice_currency' then excluded.next_invoice_currency else public.subscriptions.next_invoice_currency end,
      next_invoice_amount_minor = case when v_sub ? 'next_invoice_amount_minor' then excluded.next_invoice_amount_minor else public.subscriptions.next_invoice_amount_minor end,
      next_invoice_period_start = case when v_sub ? 'next_invoice_period_start' then excluded.next_invoice_period_start else public.subscriptions.next_invoice_period_start end,
      next_invoice_period_end = case when v_sub ? 'next_invoice_period_end' then excluded.next_invoice_period_end else public.subscriptions.next_invoice_period_end end,
      next_invoice_fetched_at = case when v_sub ? 'next_invoice_fetched_at' then excluded.next_invoice_fetched_at else public.subscriptions.next_invoice_fetched_at end,
      updated_at = v_now;

    v_after := jsonb_build_object(
      'provider', v_sub->>'provider',
      'provider_subscription_id', v_sub->>'provider_subscription_id',
      'plan_code', v_sub->>'plan_code',
      'status', v_sub->>'status',
      'entitlement_state', v_sub->>'entitlement_state',
      'current_period_ends_at', v_sub->>'current_period_ends_at',
      'provider_updated_at', v_sub->>'provider_updated_at'
    );
  end if;

  -- Update derived public.profiles fields atomically in the same transaction.
  if v_profile is not null and jsonb_typeof(v_profile) = 'object' then
    update public.profiles
    set
      rank = case when v_profile ? 'rank' then v_profile->>'rank' else rank end,
      stripe_customer_id = case when v_profile ? 'stripe_customer_id' then v_profile->>'stripe_customer_id' else stripe_customer_id end,
      stripe_trial_start = case when v_profile ? 'stripe_trial_start' then nullif(v_profile->>'stripe_trial_start', '')::timestamptz else stripe_trial_start end,
      stripe_trial_end = case when v_profile ? 'stripe_trial_end' then nullif(v_profile->>'stripe_trial_end', '')::timestamptz else stripe_trial_end end,
      lemon_customer_id = case when v_profile ? 'lemon_customer_id' then v_profile->>'lemon_customer_id' else lemon_customer_id end,
      lemon_subscription_id = case when v_profile ? 'lemon_subscription_id' then v_profile->>'lemon_subscription_id' else lemon_subscription_id end,
      lemon_subscription_status = case when v_profile ? 'lemon_subscription_status' then v_profile->>'lemon_subscription_status' else lemon_subscription_status end,
      lemon_trial_used = case when v_profile ? 'lemon_trial_used' then (lemon_trial_used or coalesce((v_profile->>'lemon_trial_used')::boolean, false)) else lemon_trial_used end,
      lemon_trial_used_at = case when v_profile ? 'lemon_trial_used_at' then coalesce(lemon_trial_used_at, nullif(v_profile->>'lemon_trial_used_at', '')::timestamptz) else lemon_trial_used_at end
    where id = v_user_id;
  end if;

  -- Upsert public.coaching_subscriptions atomically if provided.
  if v_coaching is not null and jsonb_typeof(v_coaching) = 'object' then
    insert into public.coaching_subscriptions (
      user_id,
      provider,
      provider_customer_id,
      provider_subscription_id,
      provider_product_id,
      provider_price_id,
      provider_price_lookup_key,
      status,
      entitlement_state,
      billing_currency,
      billing_interval,
      current_period_starts_at,
      current_period_ends_at,
      pending_cancel_effective_at,
      pending_cancel_status,
      livemode,
      last_verified_at,
      provider_updated_at
    )
    values (
      v_user_id,
      v_coaching->>'provider',
      v_coaching->>'provider_customer_id',
      v_coaching->>'provider_subscription_id',
      v_coaching->>'provider_product_id',
      v_coaching->>'provider_price_id',
      v_coaching->>'provider_price_lookup_key',
      v_coaching->>'status',
      v_coaching->>'entitlement_state',
      v_coaching->>'billing_currency',
      v_coaching->>'billing_interval',
      nullif(v_coaching->>'current_period_starts_at', '')::timestamptz,
      nullif(v_coaching->>'current_period_ends_at', '')::timestamptz,
      nullif(v_coaching->>'pending_cancel_effective_at', '')::timestamptz,
      v_coaching->>'pending_cancel_status',
      (v_coaching->>'livemode')::boolean,
      nullif(v_coaching->>'last_verified_at', '')::timestamptz,
      nullif(v_coaching->>'provider_updated_at', '')::timestamptz
    )
    on conflict (provider, provider_subscription_id) do update set
      user_id = excluded.user_id,
      provider_customer_id = excluded.provider_customer_id,
      provider_product_id = excluded.provider_product_id,
      provider_price_id = excluded.provider_price_id,
      provider_price_lookup_key = excluded.provider_price_lookup_key,
      status = excluded.status,
      entitlement_state = excluded.entitlement_state,
      billing_currency = excluded.billing_currency,
      billing_interval = excluded.billing_interval,
      current_period_starts_at = excluded.current_period_starts_at,
      current_period_ends_at = excluded.current_period_ends_at,
      pending_cancel_effective_at = excluded.pending_cancel_effective_at,
      pending_cancel_status = excluded.pending_cancel_status,
      livemode = excluded.livemode,
      last_verified_at = excluded.last_verified_at,
      provider_updated_at = excluded.provider_updated_at;
  elsif v_expire_coaching_sub_id is not null then
    update public.coaching_subscriptions
    set status = 'expired',
        entitlement_state = 'expired',
        pending_cancel_effective_at = null,
        pending_cancel_status = null,
        last_verified_at = v_now,
        provider_updated_at = v_now
    where provider = 'stripe'
      and provider_subscription_id = v_expire_coaching_sub_id
      and entitlement_state <> 'expired';
  end if;

  -- Update mapping state atomically if provided.
  if v_has_map and v_map_patch is not null and jsonb_typeof(v_map_patch) = 'object' then
    update public.billing_migration_mappings
    set
      verification_status = case when v_map_patch ? 'verification_status' then v_map_patch->>'verification_status' else verification_status end,
      cutover_at = case when v_map_patch ? 'cutover_at' then nullif(v_map_patch->>'cutover_at', '')::timestamptz else cutover_at end,
      stripe_renewal_status = case when v_map_patch ? 'stripe_renewal_status' then v_map_patch->>'stripe_renewal_status' else stripe_renewal_status end,
      legacy_renewal_status = case when v_map_patch ? 'legacy_renewal_status' then v_map_patch->>'legacy_renewal_status' else legacy_renewal_status end,
      legacy_renewal_stopped_at = case when v_map_patch ? 'legacy_renewal_stopped_at' then nullif(v_map_patch->>'legacy_renewal_stopped_at', '')::timestamptz else legacy_renewal_stopped_at end,
      last_reconciled_at = case when v_map_patch ? 'last_reconciled_at' then nullif(v_map_patch->>'last_reconciled_at', '')::timestamptz else last_reconciled_at end,
      updated_at = v_now
    where id = v_map.id;
  end if;

  -- Append migration audit log if requested or when a mapped contract changed state.
  if v_audit is not null and jsonb_typeof(v_audit) = 'object' then
    insert into public.billing_migration_audit_logs (
      mapping_id, user_id, action, source, provider_event_id, reason, before_state, after_state, result
    ) values (
      case when v_has_map then v_map.id else null end,
      v_user_id,
      coalesce(v_audit->>'action', 'mirror_applied'),
      v_source,
      v_provider_event_id,
      v_audit->>'reason',
      v_before,
      coalesce(v_audit->'after_state', v_after),
      coalesce(v_audit->>'result', 'applied')
    );
  end if;

  return jsonb_build_object(
    'kind', 'applied',
    'mapping_id', case when v_has_map then v_map.id else null end,
    'before_provider', case when v_has_existing then v_existing.provider else null end
  );
end;
$$;

revoke all on function public.apply_billing_subscription_mirror(jsonb) from public, anon, authenticated;
grant execute on function public.apply_billing_subscription_mirror(jsonb) to service_role;
