-- Discord diary access is narrower than the coaching UI: admin preview alone
-- is not a learner entitlement. Keep these operations off the user-facing API.
create or replace function public.coaching_discord_learner(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = p_user_id and (
      p.rank::text = 'coaching' or exists (
        select 1 from public.coaching_subscriptions s
        where s.user_id = p.id and (
          s.entitlement_state in ('active', 'payment_issue_with_access')
          or (s.entitlement_state = 'cancelled_but_active_until_end'
            and s.current_period_ends_at > now())
        )
      )
    )
  );
$$;
revoke all on function public.coaching_discord_learner(uuid) from public, anon, authenticated;
grant execute on function public.coaching_discord_learner(uuid) to service_role;

-- No FK to profiles: unlink, relink and account deletion must leave the
-- identity needed to revoke any Discord access which Jazzify issued.
create table public.coaching_discord_role_grants (
  guild_id text not null,
  discord_user_id text not null,
  role_id text not null,
  last_checked_at timestamptz not null default now(),
  primary key (guild_id, discord_user_id, role_id)
);
alter table public.coaching_discord_role_grants enable row level security;
revoke all on public.coaching_discord_role_grants from public, anon, authenticated;
grant select, insert, update, delete on public.coaching_discord_role_grants to service_role;

create or replace function public.coaching_discord_role_work(p_guild text, p_role text)
returns table(discord_user_id text, eligible boolean)
language sql stable security definer set search_path = ''
as $$
  with linked as (
    select m.discord_user_id, count(*) = 1
      and bool_and(public.coaching_discord_learner(m.user_id)) as eligible
    from public.discord_memberships m where m.guild_id = p_guild
    group by m.discord_user_id
  ), tracked as (
    select g.discord_user_id, g.last_checked_at
    from public.coaching_discord_role_grants g
    where g.guild_id = p_guild and g.role_id = p_role
  )
  select coalesce(l.discord_user_id, t.discord_user_id), coalesce(l.eligible, false)
  from linked l full join tracked t using (discord_user_id)
  where (coalesce(l.eligible, false) or t.discord_user_id is not null)
    and (t.last_checked_at is null or t.last_checked_at < now() - interval '4 minutes' or not coalesce(l.eligible, false))
  -- Expiry / unlink before new grants; cap scheduled work.
  order by coalesce(l.eligible, false), t.last_checked_at nulls first, 1
  limit 24;
$$;
revoke all on function public.coaching_discord_role_work(text,text) from public, anon, authenticated;
grant execute on function public.coaching_discord_role_work(text,text) to service_role;

-- Resolve eligibility from the same exact linked account identity immediately
-- before a mutation or post. An ambiguous duplicate link is never eligible.
create or replace function public.coaching_discord_identity_eligible(p_guild text, p_discord_user text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select count(*) = 1 and coalesce(bool_and(public.coaching_discord_learner(m.user_id)), false)
  from public.discord_memberships m where m.guild_id = p_guild and m.discord_user_id = p_discord_user;
$$;
revoke all on function public.coaching_discord_identity_eligible(text,text) from public, anon, authenticated;
grant execute on function public.coaching_discord_identity_eligible(text,text) to service_role;
