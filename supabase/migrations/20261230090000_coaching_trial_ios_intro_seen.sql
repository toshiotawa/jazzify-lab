-- App intro slides are tracked separately from the Web coaching intro.
-- Older apps keep calling intro_seen; new iOS builds record ios_intro_seen.

alter table public.coaching_trial_progress
  add column if not exists ios_intro_seen_at timestamptz;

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

  if p_event is distinct from 'intro_seen'
    and p_event is distinct from 'completed'
    and p_event is distinct from 'ios_intro_seen' then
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
  elsif p_event = 'ios_intro_seen' then
    update public.coaching_trial_progress
      set ios_intro_seen_at = coalesce(ios_intro_seen_at, now()),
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
    'completed_at', v_row.completed_at,
    'ios_intro_seen_at', v_row.ios_intro_seen_at
  );
end;
$$;

revoke all on function public.record_coaching_trial_event(text) from public, anon;
grant execute on function public.record_coaching_trial_event(text) to authenticated;
