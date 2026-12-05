-- Billing bundle checkout_intents extension & billing_campaigns management table.

-- 1. Extend checkout_intents.product_kind to allow 'bundle' (Premium monthly + Coaching monthly).
alter table public.checkout_intents
  drop constraint if exists checkout_intents_product_kind_check;

alter table public.checkout_intents
  add constraint checkout_intents_product_kind_check
  check (product_kind in ('premium', 'coaching', 'bundle'));

-- 2. Billing campaigns table for admin-managed Stripe coupons & copy.
create table if not exists public.billing_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  stripe_coupon_id text not null check (char_length(trim(stripe_coupon_id)) > 0),
  billing_currency text not null default 'JPY'
    check (billing_currency in ('JPY', 'USD', 'ANY')),
  target_plans text[] not null
    check (
      cardinality(target_plans) > 0
      and target_plans <@ array[
        'premium_monthly',
        'premium_yearly',
        'coaching_monthly',
        'bundle_monthly'
      ]::text[]
    ),
  starts_at timestamptz not null,
  ends_at timestamptz,
  is_active boolean not null default false,
  priority integer not null default 0,
  allow_with_trial boolean not null default true,
  badge_text_ja text not null default '',
  badge_text_en text not null default '',
  copy_ja text not null default '',
  copy_en text not null default '',
  discounted_price_label_ja text not null default '',
  discounted_price_label_en text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create index if not exists billing_campaigns_active_window_idx
  on public.billing_campaigns (is_active, priority asc, created_at desc)
  where is_active = true;

alter table public.billing_campaigns enable row level security;

drop policy if exists billing_campaigns_admin_all on public.billing_campaigns;
create policy billing_campaigns_admin_all on public.billing_campaigns
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_admin is true
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.is_admin is true
    )
  );

grant select, insert, update, delete on public.billing_campaigns to authenticated;

drop trigger if exists billing_campaigns_updated_at on public.billing_campaigns;
create trigger billing_campaigns_updated_at
  before update on public.billing_campaigns
  for each row execute function public.update_billing_tables_updated_at();

-- 3. Public RPC returning active campaign display fields without exposing stripe_coupon_id.
create or replace function public.get_active_billing_campaigns()
returns table (
  id uuid,
  name text,
  billing_currency text,
  target_plans text[],
  starts_at timestamptz,
  ends_at timestamptz,
  priority integer,
  allow_with_trial boolean,
  badge_text_ja text,
  badge_text_en text,
  copy_ja text,
  copy_en text,
  discounted_price_label_ja text,
  discounted_price_label_en text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.name,
    c.billing_currency,
    c.target_plans,
    c.starts_at,
    c.ends_at,
    c.priority,
    c.allow_with_trial,
    c.badge_text_ja,
    c.badge_text_en,
    c.copy_ja,
    c.copy_en,
    c.discounted_price_label_ja,
    c.discounted_price_label_en
  from public.billing_campaigns c
  where c.is_active is true
    and c.starts_at <= now()
    and (c.ends_at is null or c.ends_at > now())
  order by c.priority asc, c.created_at desc;
$$;

revoke all on function public.get_active_billing_campaigns() from public;
grant execute on function public.get_active_billing_campaigns() to anon, authenticated, service_role;
