-- Free coaching trial progress, shared by Web and iOS.
-- Subscriber day tasks stay in coaching_day_tasks; this table is only for the
-- one-day free experience (intro slides + day-1 battle).

create table public.coaching_trial_progress (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  intro_seen_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.coaching_trial_progress enable row level security;

revoke all on public.coaching_trial_progress from public, anon, authenticated;
grant select on public.coaching_trial_progress to authenticated;
grant all on public.coaching_trial_progress to service_role;

create policy coaching_trial_progress_select_own
  on public.coaching_trial_progress
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.record_coaching_trial_event(p_event text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.coaching_trial_progress%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  if p_event is distinct from 'intro_seen' and p_event is distinct from 'completed' then
    raise exception 'invalid coaching trial event: %', p_event;
  end if;

  insert into public.coaching_trial_progress (user_id)
  values (v_uid)
  on conflict (user_id) do nothing;

  if p_event = 'intro_seen' then
    update public.coaching_trial_progress
      set intro_seen_at = coalesce(intro_seen_at, now()),
          updated_at = now()
      where user_id = v_uid;
  else
    update public.coaching_trial_progress
      set completed_at = coalesce(completed_at, now()),
          intro_seen_at = coalesce(intro_seen_at, now()),
          updated_at = now()
      where user_id = v_uid;
  end if;

  select * into v_row
  from public.coaching_trial_progress
  where user_id = v_uid;

  return jsonb_build_object(
    'intro_seen_at', v_row.intro_seen_at,
    'completed_at', v_row.completed_at
  );
end;
$$;

revoke all on function public.record_coaching_trial_event(text) from public, anon;
grant execute on function public.record_coaching_trial_event(text) to authenticated;
