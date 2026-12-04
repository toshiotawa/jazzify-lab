-- Block clearing coaching days/tasks before their scheduled_date (user timezone).
-- Reset mistaken future-day completion for the admin test account.

create or replace function public.coaching_user_local_today(p_user_id uuid)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
begin
  select coalesce(
    nullif(btrim(p.timezone), ''),
    case upper(coalesce(p.country, ''))
      when 'JP' then 'Asia/Tokyo'
      when 'US' then 'America/New_York'
      when 'GB' then 'Europe/London'
      when 'AU' then 'Australia/Sydney'
      when 'KR' then 'Asia/Seoul'
      when 'TW' then 'Asia/Taipei'
      when 'DE' then 'Europe/Berlin'
      when 'FR' then 'Europe/Paris'
      else 'Asia/Tokyo'
    end
  )
    into v_tz
  from public.profiles p
  where p.id = p_user_id;

  v_tz := coalesce(nullif(v_tz, ''), 'Asia/Tokyo');

  begin
    return (pg_catalog.now() at time zone v_tz)::date;
  exception
    when others then
      return (pg_catalog.now() at time zone 'Asia/Tokyo')::date;
  end;
end;
$$;

create or replace function public.coaching_day_is_reachable(p_day_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.coaching_days d
    where d.id = p_day_id
      and d.user_id = p_user_id
      and d.scheduled_date <= public.coaching_user_local_today(p_user_id)
  );
$$;

revoke all on function public.coaching_user_local_today(uuid) from public;
revoke all on function public.coaching_day_is_reachable(uuid, uuid) from public;
grant execute on function public.coaching_user_local_today(uuid) to authenticated, service_role;
grant execute on function public.coaching_day_is_reachable(uuid, uuid) to authenticated, service_role;

create or replace function public.record_coaching_day_task_clear(
  p_task_id uuid,
  p_rank text default 'good',
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_task public.coaching_day_tasks%rowtype;
  v_is_admin boolean;
  v_note text;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select t.*
    into v_task
  from public.coaching_day_tasks t
  where t.id = p_task_id;

  if v_task.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select p.is_admin into v_is_admin from public.profiles p where p.id = v_caller;

  if v_task.user_id <> v_caller and coalesce(v_is_admin, false) is not true then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_day_is_reachable(v_task.day_id, v_task.user_id) then
    raise exception 'day not yet available' using errcode = '22023';
  end if;

  v_note := btrim(coalesce(p_metadata ->> 'note', ''));

  if v_task.is_completed is not true then
    update public.coaching_day_tasks
    set
      is_completed = true,
      completed_at = pg_catalog.now(),
      clear_source = 'play',
      best_rank = coalesce(nullif(btrim(p_rank), ''), best_rank),
      completion_note = case when v_note <> '' then v_note else completion_note end,
      updated_at = pg_catalog.now()
    where id = p_task_id;
  elsif v_note <> '' and v_task.completion_note = '' then
    update public.coaching_day_tasks
    set
      completion_note = v_note,
      updated_at = pg_catalog.now()
    where id = p_task_id;
  end if;

  perform public.coaching_refresh_day_completion(v_task.day_id);

  return jsonb_build_object('ok', true, 'task_id', p_task_id);
end;
$$;

create or replace function public.force_clear_coaching_day(
  p_target_user_id uuid,
  p_day_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_day public.coaching_days%rowtype;
  v_is_admin boolean;
begin
  if v_caller is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select d.* into v_day from public.coaching_days d where d.id = p_day_id;
  if v_day.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select p.is_admin into v_is_admin from public.profiles p where p.id = v_caller;

  if v_day.user_id <> p_target_user_id then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  if coalesce(v_is_admin, false) is not true and p_target_user_id <> v_caller then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.caller_can_read_coaching() and coalesce(v_is_admin, false) is not true then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_day_is_reachable(p_day_id, p_target_user_id) then
    raise exception 'day not yet available' using errcode = '22023';
  end if;

  update public.coaching_day_tasks t
  set
    is_completed = true,
    completed_at = pg_catalog.now(),
    clear_source = 'force',
    updated_at = pg_catalog.now()
  where t.day_id = p_day_id
    and t.user_id = p_target_user_id
    and t.is_required is true
    and t.is_completed is not true;

  update public.coaching_days d
  set
    is_completed = true,
    completed_at = pg_catalog.now(),
    clear_source = 'force',
    cleared_by = v_caller,
    updated_at = pg_catalog.now()
  where d.id = p_day_id;

  return jsonb_build_object('ok', true, 'day_id', p_day_id);
end;
$$;

create or replace function public.submit_coaching_slide_quiz(
  p_slide_id uuid,
  p_answers jsonb,
  p_coaching_task_id uuid default null,
  p_mark_cleared boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_slide public.coaching_slides%rowtype;
  v_results jsonb := '[]'::jsonb;
  v_total_count integer := 0;
  v_correct_count integer := 0;
  v_all_correct boolean := true;
  v_should_clear boolean := false;
  v_i integer;
  v_q jsonb;
  v_qid text;
  v_expected text;
  v_given text;
  v_correct boolean;
  v_task public.coaching_day_tasks%rowtype;
begin
  if v_caller is null or not public.coaching_slide_catalog_visible_to_caller() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if not public.coaching_slide_is_unlocked_for_user(v_caller, p_slide_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_coaching_task_id is not null then
    select t.*
      into v_task
    from public.coaching_day_tasks t
    where t.id = p_coaching_task_id;

    if v_task.id is null
      or v_task.user_id <> v_caller
      or v_task.slide_id is distinct from p_slide_id then
      raise exception 'invalid request' using errcode = '22023';
    end if;

    if not public.coaching_day_is_reachable(v_task.day_id, v_caller) then
      raise exception 'day not yet available' using errcode = '22023';
    end if;
  end if;

  select s.* into v_slide from public.coaching_slides s where s.id = p_slide_id and s.is_published is true;
  if v_slide.id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  v_total_count := coalesce(jsonb_array_length(v_slide.quiz_questions), 0);

  for v_i in 0 .. v_total_count - 1 loop
    v_q := v_slide.quiz_questions -> v_i;
    v_qid := v_q ->> 'id';
    v_expected := v_q ->> 'correct_option_id';
    v_given := coalesce(p_answers, '{}'::jsonb) ->> v_qid;
    v_correct := v_expected is not null and v_given = v_expected;
    if v_correct then
      v_correct_count := v_correct_count + 1;
    else
      v_all_correct := false;
    end if;
    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'question_id', v_qid,
        'correct', v_correct,
        'correct_option_id', case when v_correct then null else v_expected end
      )
    );
  end loop;

  v_should_clear := v_all_correct or coalesce(p_mark_cleared, false) is true;

  insert into public.coaching_user_slide_progress (
    user_id,
    slide_id,
    attempt_count,
    last_correct_count,
    last_total_count,
    updated_at
  )
  values (
    v_caller,
    p_slide_id,
    1,
    v_correct_count,
    v_total_count,
    pg_catalog.now()
  )
  on conflict (user_id, slide_id) do update
  set attempt_count = public.coaching_user_slide_progress.attempt_count + 1,
      last_correct_count = excluded.last_correct_count,
      last_total_count = excluded.last_total_count,
      updated_at = pg_catalog.now();

  if v_should_clear then
    update public.coaching_user_slide_progress
    set is_cleared = true,
        cleared_at = coalesce(cleared_at, pg_catalog.now()),
        updated_at = pg_catalog.now()
    where user_id = v_caller and slide_id = p_slide_id;

    if p_coaching_task_id is not null and v_task.id is not null then
      perform public.record_coaching_day_task_clear(
        p_coaching_task_id,
        case when v_all_correct then 'S' else 'good' end,
        jsonb_build_object('correct_count', v_correct_count, 'total_count', v_total_count)
      );
    end if;
  end if;

  return jsonb_build_object(
    'all_correct', v_all_correct,
    'correct_count', v_correct_count,
    'total_count', v_total_count,
    'cleared', v_should_clear,
    'results', v_results
  );
end;
$$;

do $reset$
declare
  v_user uuid;
  v_cycle uuid;
  v_today date;
  v_future_day uuid;
begin
  select u.id
    into v_user
  from auth.users u
  where lower(u.email) = 'toshiotawa@me.com'
  limit 1;

  if v_user is null then
    raise notice 'toshiotawa@me.com was not found; skipped future-day reset';
    return;
  end if;

  v_today := public.coaching_user_local_today(v_user);

  select c.id
    into v_cycle
  from public.coaching_cycles c
  where c.user_id = v_user
    and c.title = 'テスト用コーチング'
  order by c.cycle_number desc
  limit 1;

  if v_cycle is null then
    raise notice 'test coaching cycle was not found; skipped future-day reset';
    return;
  end if;

  select d.id
    into v_future_day
  from public.coaching_days d
  where d.cycle_id = v_cycle
    and d.scheduled_date > v_today
  order by d.day_number
  limit 1;

  if v_future_day is null then
    return;
  end if;

  update public.coaching_day_tasks t
  set
    is_completed = false,
    completed_at = null,
    clear_source = null,
    best_rank = null,
    completion_note = '',
    updated_at = pg_catalog.now()
  where t.day_id = v_future_day
    and t.user_id = v_user;

  update public.coaching_days d
  set
    is_completed = false,
    completed_at = null,
    clear_source = null,
    cleared_by = null,
    updated_at = pg_catalog.now()
  where d.id = v_future_day
    and d.user_id = v_user;
end;
$reset$;